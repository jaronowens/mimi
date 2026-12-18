> Drafted by Claude (2026-12-17) from a planning discussion: build a shared API client and auth foundation before
> the first feature page (the tag ranker port, see `../mimi-api/specs/15-tag-ranking`). Status: complete; all questions
> answered (2026-12-17), see the end.

Mimi talks to `mimi-api`, which can run in single-user or multi-user mode (see `CLAUDE.md` and
`../mimi-api/specs/11-user-profiles`). The only API call so far is the raw `fetch` in `src/routes/demo/+page.ts`. Before
any feature page is built, the app needs one shared way to call the API, so that the first feature page doesn't
quietly set the pattern for the rest.

## Core model

**The server decides the mode, and the client reacts to responses.** The client never tries to work out single-user or
multi-user mode on its own. `resolveUser` (`../mimi-api/service/userService.ts`) already settles it: in single-user
mode every request acts as `default` and any `Authorization` header is ignored; in multi-user mode a missing or bad token
gets `401`. So a single startup check, `GET /user` sent with the stored token (if any), tells the client everything:

| Response | Meaning | Session state |
|---|---|---|
| `200`, no token stored | single-user mode | signed in as `default`, `mode: 'single'` |
| `200`, token stored | multi-user mode, token valid | signed in, `mode: 'multi'` |
| `401` | multi-user mode, no token or a bad or expired one | signed out: clear token, go to `/login?next=…` |
| `503` with `Retry-After` | database is starting | wait and retry (see below) |
| `503` without `Retry-After` | database failed to start | fatal error screen |

**The rule for where code goes:** pages and components never call `fetch` with `PUBLIC_API_URL` themselves. Every API
call goes through the client in `src/lib/api/`, and feature pages only ever see typed data (from `@mimi/api-types`) or
an `ApiError`.

## Rendering and token storage

- SSR is turned off for the whole app: `export const ssr = false;` in a new `src/routes/+layout.ts`. Mimi becomes a
  client-rendered app; universal `+page.ts` loads keep working and simply run only in the browser.
- The token is kept in `localStorage` under one key (`mimi.token`).
- Why: the API only reads `Authorization: Bearer`, never cookies. Keeping SSR would mean an httpOnly cookie on the
  SvelteKit origin plus a SvelteKit route that relays every API call, which is a second server layer that a local
  media app doesn't need. Static media, thumbnails and `GET /hydrus/files/:hash` need no token, so `<img>` and `<video>`
  are unaffected.

## The client (`src/lib/api/`)

### Core: `client.ts`

`createApi(fetch)` returns a client bound to the `fetch` it is given (a load function's `fetch`, or the global one in
components). It has generic typed methods:

```ts
get<T>(path: string, query?: Record<string, string | number | boolean | undefined>): Promise<T>
post<T>(path: string, body?: unknown): Promise<T>
put<T>(path: string, body?: unknown): Promise<T>
del<T>(path: string): Promise<T>
```

Every request:
1. Builds the URL from `PUBLIC_API_URL` (`$app/env/public`) and `path`, adding `query` while skipping `undefined` values.
2. Adds `Authorization: Bearer <token>` if a token is stored, and `Content-Type: application/json` when there is a body.
3. Parses the response:
   - `204` (or an empty body) resolves to `undefined`.
   - `2xx` resolves to the parsed JSON as `T`.
   - Anything else throws an `ApiError` (see `errors.ts`).
4. Applies the 503 and 401 rules below.

### Errors: `errors.ts`

```ts
class ApiError extends Error {
  status: number;        // HTTP status, or 0 for a network failure (API not running)
  retryAfter?: number;   // seconds, from Retry-After
  body?: ApiErrorBody;   // the API's { error, stack? } body, typed from @mimi/api-types' ApiError
}
```

The message is the body's `error` string when there is one. `@mimi/api-types` also exports a type named `ApiError`, so
import that one under an alias (`import type { ApiError as ApiErrorBody }`).

### 503: database starting

- When a response is `503` **with** `Retry-After`, the client waits that many seconds and tries the same request again,
  up to a total wait of 60 seconds (12 retries at the API's 5s). Only `requireDatabase` sets `Retry-After`, and it runs before any route handler, so
  retrying is safe even for `POST` and `PUT`.
- While waiting, the client sets the session's `starting` flag, so the layout can show a "Database is starting…" notice.
  The flag is cleared on the next response that isn't a 503.
- A `503` **without** `Retry-After` (startup failed), or a retry that runs past the cap, throws the `ApiError`.

### 401: signed out partway through a session

- A `401` from any route **except `POST /user/login`** means the token is missing, bad or expired (tokens last 30 days,
  with no refresh). The client clears the token, marks the session signed out, and sends the user to
  `/login?next=<current path and query>`. It still throws the `ApiError`, so the caller stops.
- A `401` from `POST /user/login` means wrong credentials. It is only thrown, so the login form can show it.
- Also covers the mode switch: if another client creates a second user while this one is in single-user mode, the next
  request gets a `401` and the user is sent to log in.

### Resources

Small modules that wrap the core, added as features need them. This spec adds only:

- `user.ts`: `getProfile()` → `UserProfile`, `login(username, pin)` → `LoginResponse`
- `status.ts`: `getStatus()` → `ServerStatus`
- `media.ts`: `listMedia(query?)` → `MediaPage`

`src/lib/api/index.ts` exports `createApi`, `ApiError` and these modules. The existing `src/lib/media.ts` (`hasFile`)
stays where it is: it's a model helper, not an API call.

## Session (`src/lib/session.svelte.ts`)

One module-level reactive store (Svelte 5 runes):

```ts
type Session =
  | { status: 'unknown' }                                   // before the startup check
  | { status: 'signedIn'; mode: 'single' | 'multi'; user: UserProfile }
  | { status: 'signedOut' }
```

…plus the `starting` flag from the 503 handling, and these functions:

- `getToken()`, `setToken(token)`, `clearToken()`, which wrap `localStorage`.
- `check(api)`: the startup check from the core model table.
- `login(api, username, pin)`: calls `POST /user/login`, stores the token, then runs `check` (to fill in `hasPin` and
  the mode).
- `logout(api)`: clears the token and runs `check` again. In multi-user mode that leaves the user signed out; in single-user
  mode it signs them straight back in as `default`. This also fixes a token left over in single-user mode (for example
  one from another database): `check` reports `mode: 'multi'` and shows a logout button until the user logs out, after
  which `check` finds single-user mode. That's accepted rather than adding a mode flag to the API.

## Startup and routing

- The root `src/routes/+layout.ts` (`ssr = false`) runs `session.check` on the first navigation, then reuses the session.
  SvelteKit runs layout and page loads in parallel, so a page's requests may start before the check finishes. That is
  harmless: the client applies the 401 and 503 rules to every request, so pages don't need `await parent()`.
  - Signed out, and the page isn't `/login`: redirect to `/login?next=…`.
  - `503` failure (startup failed or the 60-second retry cap was reached): show the error page (`src/routes/+error.svelte`)
    with the API's message and a **Retry** button that reloads the page.
  - Network failure (status `0`): the same error page, saying the API isn't reachable at `PUBLIC_API_URL`, with **Retry**.
- The startup check uses `GET /user`, not `GET /status`: `/user` is behind `requireDatabase`, so one call covers both the
  database and auth. `/status` is left for a later progress display (thumbnails, Hydrus sync).
- `/login` is the only route that works while signed out. If it's opened while signed in (including in single-user mode),
  it redirects to `next` or `/`.
- `next` is only followed if it is a path on this site: it starts with `/` but not `//`. Anything else goes to `/`.

## Login page (`src/routes/login/`)

- A form with **Username** and **PIN** fields. The PIN field uses `inputmode="numeric"` and `autocomplete="current-password"`.
- On submit it calls `session.login`. On success it goes to `next`; on `400` or `401` it shows the API's error message
  under the form and keeps the username filled in.
- The submit button is disabled while a request is in flight.
- Signing up, setting a PIN and managing users are left to a later spec.

## App shell (`src/routes/+layout.svelte`)

- A slim header: the app name (linking to `/`), and when signed in, the user's `displayName`. In `mode: 'multi'` there
  is also a **Log out** button.
- A "Database is starting…" notice while `session.starting` is true.
- On `/login` the header shows only the app name.
- Styling stays minimal and uses the existing `src/css` partials. Visual design is out of scope.

## Migrating `/demo`

`src/routes/demo/+page.ts` switches to `createApi(fetch).media.listMedia()`, or the equivalent shape from `media.ts`. Its
manual `res.ok` check goes away: errors bubble up as `ApiError`, and the page's error handling turns them into SvelteKit
`error(status, message)`.

## Worked example

The tag ranker is the first feature page. Here is how it would get its data, and what happens in each mode:

1. **Single-user mode, fresh browser.** The user opens `/rank`. The root layout runs `check`: no token is stored, and
   `GET /user` answers `200 { username: 'default', … }`. The session becomes `signedIn` with `mode: 'single'`. The
   ranker's `+page.ts` calls `createApi(fetch).get<…>('/rank/…')` with no token, and the API treats it as `default`.
   The header shows "Default" and no logout button.
2. **API just restarted.** Same as 1, but `GET /user` answers `503`, `Retry-After: 5`. The client sets `starting`, so
   the header shows "Database is starting…". It waits 5s and tries again; the second try gets `200`, `starting` clears
   and the page loads. No page code was involved.
3. **Multi-user mode, first visit.** `GET /user` with no token gets a `401`. The token is cleared (there wasn't one),
   the session is `signedOut`, and the layout redirects to `/login?next=/rank`. The user enters `alice` / `1234`;
   `POST /user/login` answers `200 { token, … }`. The token is stored, `check` runs again (`200`, `mode: 'multi'`), and
   the user lands on `/rank`. Every request from now on carries `Authorization: Bearer <token>`.
4. **Token expires after 30 days, mid-ranking.** A ranker `POST` gets a `401`. The client clears the token and sends
   the user to `/login?next=/rank`. After logging in again they're back on the ranker. (The comparison they had just
   submitted is lost; acceptable for now.)
5. **Wrong PIN.** `POST /user/login` gets `401 { error: 'Invalid username or PIN' }`. The 401 rule doesn't redirect
   for the login route, so the form shows the message.

## Testing

- Unit tests (Vitest, `fetch` mocked) for `client.ts`, covering:
  - URL and query building
  - the `Authorization` header with and without a token
  - `204` handling
  - `ApiError` fields
  - 503 retry: honouring `Retry-After`, the cap, and no retry without the header
  - 401 handling, including the login exception
  - network failure
- Unit tests for `session`, covering:
  - each row of the startup table
  - `login` and `logout` in both modes
  - `next` validation
- Manual checks against the live API in single-user mode: `/demo` loads, and the "starting" notice shows if the page is
  opened just after `npm run api`.
- Multi-user mode is checked manually against a **scratch API server**, never the live database: creating a second user
  switches a database to multi-user mode for good, and the API can't delete users. `mimi-api` now reads its settings
  from the environment (see its README, "Configuration"), so a second server can run next to the live one:
  ```powershell
  # in ../mimi-api
  $env:DATABASE_PATH = "./db/scratch.sqlite3"; $env:DIRECTORIES_FILE = "./scratch-directories.json"; $env:PORT = "3001"; npm start
  ```
  Point the front end at it with `PUBLIC_API_URL=http://localhost:3001`, set a PIN for `default` (`PUT /user`), create a
  second user (`POST /user`), then run through the multi-user acceptance items. Delete the scratch database (and its
  `-wal` and `-shm` files) to start fresh.

## Acceptance

- No file under `src/routes` or `src/lib/components` calls `fetch` with `PUBLIC_API_URL` directly.
- SSR is off app-wide, and `npm run check` and `npm test` pass.
- In single-user mode the app loads with no login screen, the header shows the default user's display name, and there is
  no logout button.
- In multi-user mode (checked on a scratch server) with no token, any page redirects to `/login?next=…`; logging in returns to `next`; a wrong PIN
  shows the API's message; logging out returns to `/login`.
- A `401` partway through a session clears the token and redirects to login.
- While the database is starting, requests wait and retry according to `Retry-After` and the notice is shown; a failed
  startup shows an error page.
- `/demo` works through the new client.
- The unused `src/lib/types.ts` has been removed (done 2026-12-17).

## Out of scope (later specs)

- Signing up, setting or changing a PIN, editing the display name, managing users.
- Any feature pages (the tag ranker is next).
- Typed request bodies or route maps in `@mimi/api-types`. The resource modules type their own arguments for now.
- Visual design of the app shell.
- A real home page: `/` stays the starter page, with a link to `/demo`, until the ranker lands.
- A progress display for background jobs from `GET /status`.

## Questions and answers

1. ~~**A token left over in single-user mode.**~~ **Answered:** accept it. The client shows a logout button until the user
   logs out; logging out clears the token and `check` then finds single-user mode. No mode flag added to the API.
2. ~~**How long to retry a 503.**~~ **Answered:** honour `Retry-After`, cap the total wait at 60 seconds, then show the
   error page with a **Retry** button that reloads.
3. ~~**Should the startup check use `GET /status` instead?**~~ **Answered:** no. `GET /user` covers both the database and
   auth; `/status` is left for a later progress display.
4. ~~**What should the start page show?**~~ **Answered:** leave the starter page, with a link to `/demo`, until the ranker
   lands.
5. ~~**Checking multi-user mode against a real API.**~~ **Answered:** `mimi-api` now reads `DATABASE_PATH` (plus
   `DIRECTORIES_FILE`, `THUMBNAIL_DIR`, `PORT`) from the environment instead of hardcoding them (commit `f6401b5`). Multi-user mode
   is covered by mocked-fetch tests plus a manual check against a scratch server on port 3001 (see Testing).
