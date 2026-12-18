# Implementation plan: 01-api-client

Plan for [spec.md](./spec.md). Written by Claude, 2026-12-17. Track progress in `progress.md` and write the wrap-up to
`summary.md`, both in this folder.

## Design decisions the spec leaves to the implementation

These keep the spec's behaviour but decide *where* each part lives, mostly so that each part can be tested on its own.

1. **`client.ts` is pure: no `$app/*` imports, no `localStorage`, no navigation.** `createClient(options)` takes
   everything it needs:
   ```ts
   interface ClientOptions {
     fetch: typeof fetch;
     baseURL: string;
     getToken: () => string | null;
     onUnauthorized: () => void;          // a 401 from anything but POST /user/login
     onStarting: (starting: boolean) => void;
     maxRetryWaitMs?: number;             // default 60_000
     sleep?: (ms: number) => Promise<void>; // injectable for tests
   }
   ```
   This lets `client.spec.ts` run in the Node `server` Vitest project with a mocked `fetch`, with no
   `$app/env/public` resolution or `localStorage` to worry about.
2. **`src/lib/api/index.ts` connects the client to the app.** Its `createApi(fetch)` is the function pages call. It
   passes `PUBLIC_API_URL` as `baseURL`, and fills `getToken`, `onUnauthorized` and `onStarting` from the session
   module. It also attaches the resource modules, so a page writes `createApi(fetch).media.listMedia()`.
3. **The session doesn't navigate either.** `session.svelte.ts` holds state and talks to `localStorage`. Redirects
   happen in two places:
   - **Root `+layout.ts` load** (it reads `url`, so it runs on every navigation). The startup check runs only while
     the status is `'unknown'`. On later navigations the load just routes:
     - signed out and not on `/login`: `redirect(307, '/login?next=…')`
     - signed in and on `/login`: redirect to the validated `next`
   - **Root `+layout.svelte` `$effect`**. When `session.status` becomes `'signedOut'` partway through a session (a
     `401` from the client) and the page isn't `/login`, it calls `goto('/login?next=…', { replace: true })`.
     This works the same for `401`s from loads and from event handlers, which is why the client itself doesn't
     redirect.
4. **Turning errors into SvelteKit errors.** SvelteKit shows any non-`HttpError` thrown in a load as a generic 500, so
   `errors.ts` exports `rethrowForLoad(e): never`:
   - `ApiError` with status `0`: `error(503, 'The API isn't reachable at <baseURL>')`
   - `ApiError` with status `401`: `error(401, 'Signed out')`. `+error.svelte` shows nothing for 401, because the
     `$effect` is already redirecting.
   - other `ApiError`s: `error(status, message)`
   - anything else is rethrown as is

   The root layout load and `/demo` use it. Feature pages will too.
5. **The pure `next` check** (`safeNext(raw): string`) lives in `src/lib/api/next.ts`, so it can be unit-tested in Node.
6. **Test placement** follows the existing Vitest projects in `vite.config.ts`. `*.spec.ts` runs in Node: client,
   errors, `next`. `*.svelte.spec.ts` runs in Chromium: the session, which needs runes and a real `localStorage`. Each
   session test clears `localStorage` in `beforeEach`.

## Tasks

Do these in order. Run `npm run check` and `npm test` at the end of each task.

### 1. Errors and the pure client
- `src/lib/api/errors.ts`: `ApiError` (`status`, `retryAfter?`, `body?`, message taken from `body.error` when present),
  `rethrowForLoad`.
- `src/lib/api/client.ts`: `createClient(options)` with `get`, `post`, `put` and `del`, as in the spec.
  - **URL:** `new URL(path, baseURL)`. Append `query` entries, skipping `undefined` ones; booleans and numbers go
    through `String()`.
  - **Headers:** `Authorization` when `getToken()` returns a token; `Content-Type: application/json` and a
    `JSON.stringify`'d body when a body is given.
  - **Network failure:** a `fetch` rejection becomes `ApiError(0, …)`.
  - **Parsing:** `204`, or an empty body, resolves to `undefined`. A `2xx` resolves to parsed JSON. Anything else
    throws an `ApiError`: it parses the JSON body if it can, and reads `Retry-After` as seconds.
  - **503 loop:** a `503` with `Retry-After` and time left in the 60s budget calls `onStarting(true)`, sleeps, and
    tries again. Any response that isn't a 503 calls `onStarting(false)` if the flag was set. Running out of budget
    (or a 503 without the header) clears the flag and throws.
  - **401:** call `onUnauthorized()` unless the request was `POST /user/login`, then throw.
- `src/lib/api/client.spec.ts`, covering:
  - URL building
  - the auth header with and without a token
  - the JSON body and content type
  - `204` and empty bodies
  - the `ApiError` fields, including the `error` message
  - the network failure → `0` case
  - 503: retries honouring `Retry-After`, the `onStarting(true/false)` sequence, the budget cap, and no retry without
    the header
  - 401: `onUnauthorized` is called, but not for `/user/login`
- `src/lib/api/errors.spec.ts`: each branch of `rethrowForLoad`.

### 2. Resource modules and the app wiring
- `src/lib/api/user.ts`: `getProfile()` and `login(username, pin)`.
- `src/lib/api/status.ts`: `getStatus()`.
- `src/lib/api/media.ts`: `listMedia(query?)` → `MediaPage`.
- Each module is `(client) => ({ …methods })`, so feature modules can be added later the same way.
- `src/lib/api/index.ts`: `createApi(fetch)` (see design decision 2), plus re-exports of `ApiError` and `rethrowForLoad`.
  The session import is the only circular-looking edge. Keep it one-way: the session never imports `index.ts`, it is
  given an `api` argument.

### 3. Session
- `src/lib/session.svelte.ts`:
  - a `$state` session (`unknown | signedIn | signedOut`) plus `starting`
  - `getToken`, `setToken` and `clearToken` under the `mimi.token` key
  - `markSignedOut()`, which clears the token and sets the status to `signedOut`; `index.ts` passes it as `onUnauthorized`
  - `check(api)`, following the spec's startup table; it rethrows non-401 errors
  - `login(api, username, pin)` and `logout(api)`
- `src/lib/api/next.ts`: `safeNext`, and `loginPath(url)`, which builds `/login?next=<path+search>`.
- Tests:
  - `src/lib/session.svelte.spec.ts`, using a fake `api` object instead of `fetch`: each row of the startup table,
    `login` storing the token and re-checking, `logout` in both modes, and `markSignedOut`.
  - `src/lib/api/next.spec.ts`: `/rank` is kept; `//evil.com`, `https://…`, empty strings and `rank` all become `/`.

### 4. Root layout load and error page
- `src/routes/+layout.ts`: `export const ssr = false;`, plus the load from design decision 3. It wraps `check` with
  `rethrowForLoad`, so a failed startup becomes the right `error()`.
- `src/routes/+error.svelte`: shows `page.status` and `page.error.message`, with a **Retry** button
  (`location.reload()`). It renders nothing for `401`.

### 5. Login page
- `src/routes/login/+page.svelte`, as in the spec:
  - Username and PIN fields (`inputmode="numeric"`, `autocomplete="current-password"`).
  - Submitting calls `session.login(createApi(fetch), …)`, then `goto(safeNext(…), { replace: true })`.
  - On error, it shows `ApiError.message` and keeps the username.
  - The button is disabled while a request is in flight.
- There is no `+page.ts`: the routing for `/login` happens in the root layout load.

### 6. App shell
- `src/routes/+layout.svelte`:
  - the header (app name, `displayName`, and **Log out** in `mode: 'multi'`)
  - the "Database is starting…" notice
  - the `$effect` from design decision 3
  - on `/login`, only the app name
- **Log out** calls `session.logout(api)`, then `goto('/login')` if the session is now signed out.
- Minimal styles, in `src/css/partials/layout.css` or scoped in the component.

### 7. Migrate `/demo`, and clean up
- `src/routes/demo/+page.ts`: `createApi(fetch).media.listMedia()` inside a `try`, with `rethrowForLoad` in the
  `catch`. Drop the manual `res.ok` check.
- `src/routes/+page.svelte`: add a link to `/demo`. The starter text stays, as agreed.
- Acceptance check by grep: no `PUBLIC_API_URL` in `src/routes` or `src/lib/components`, and no `fetch(` in
  `src/routes` except passing `fetch` to `createApi`.
- `src/lib/types.ts` is already deleted.

### 8. Verification
1. `npm run check` and `npm test` pass.
2. **Single-user mode, live API.** Run `npm run api` and `npm run dev` together, then drive the app with the
   Playwright MCP tools:
   - `/demo` loads, with no login screen.
   - The header shows the default display name and no **Log out**.
   - `/login` redirects to `/`.
   - Opening `/demo` straight after starting the API shows the "starting" notice, then the page.
3. **Multi-user mode, scratch API** (never the live database). From `../mimi-api`, start it with
   `DATABASE_PATH=./db/scratch.sqlite3`, `PORT=3001`, and `DIRECTORIES_FILE` set to a scratch file. Use `[]` if the
   API accepts an empty list; otherwise use a copy of `directories.json`. Then:
   1. Run the front end with `PUBLIC_API_URL=http://localhost:3001`.
   2. Set up the users with `curl`: `PUT /user` `{ pin }` for `default`, then `POST /user` for `alice`.
   3. Check the multi-user acceptance items:
      - a redirect to `/login?next=/demo`
      - a wrong PIN shows the message
      - logging in returns to `/demo`
      - **Log out** is shown and works
      - clearing or corrupting `mimi.token` mid-session leads to a 401 and a redirect
   4. Stop that API server (only the process started here) and delete the scratch database with its `-wal` and `-shm`
      files.
4. **API not running.** Stop the API: the page shows the "not reachable" error with **Retry**.

## Risks and notes
- **SvelteKit 3.3 API details** (`$app/env/public`, `$app/state`, `redirect` and `error` signatures) should be checked
  against the installed `node_modules/@sveltejs/kit` types, not from memory.
- **`goto` inside an `$effect`** has to avoid loops: only redirect when the status is `signedOut` and the path isn't
  `/login`.
- **Retry budget in tests:** inject `sleep` rather than using fake timers, to keep the client tests deterministic and fast.
- **Leftover token in single-user mode:** handled as the spec says, so there's no extra code for it.
