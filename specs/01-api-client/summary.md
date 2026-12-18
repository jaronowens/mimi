# Summary: 01-api-client

Implemented 2026-12-17 by Claude (Opus 5.5), in about 11 minutes and an estimated ~165k tokens (see
[progress.md](./progress.md)).

## What was built

- **`src/lib/api/`**, the one way to call mimi-api:
  - `client.ts`: a pure client (`get`, `post`, `put` and `del`). It adds the Bearer token, parses JSON and `204`s,
    throws a typed `ApiError`, retries `503 + Retry-After` within a 60s budget, and reports 401s, except from
    `POST /user/login`. Its dependencies are passed in, so it's tested in Node.
  - `errors.ts`: `ApiError`, and `rethrowForLoad`, which turns API errors into SvelteKit `error()`s.
  - `user.ts`, `status.ts` and `media.ts`: the first resource modules.
  - `next.ts`: `safeNext`, which only follows return paths on this site, and `loginPath`.
  - `index.ts`: `createApi(fetch)`, which wires the client to `PUBLIC_API_URL` and the session.
- **`src/lib/session.svelte.ts`**: holds the session state and the token in `localStorage` (`mimi.token`), plus
  `check`, `login` and `logout`. The mode is worked out from `GET /user`; the session never navigates.
- **Routes:**
  - `+layout.ts` turns SSR off, runs the startup check, and handles routing for signed-out users and for `/login`.
    Startup failures are returned as data.
  - `+layout.svelte`: the header (display name, plus **Log out** in multi-user mode), the startup error panel with
    **Retry**, and the redirect after a lost session.
  - `+error.svelte`: page errors with **Retry**; blank for 401.
  - `login/+page.svelte`: the login form.
  - `/demo` moved to the new client, and `/` links to it.
- **`app.html`**: the "Database is starting…" notice, which sits outside Svelte so it can show before the first render.
- **Removed:** the unused `src/lib/types.ts`.
- **Tests:** 42 passing. Client, error and `next` tests run in Node; session tests run in Chromium.

## Bugs found and fixed during verification

1. **Startup errors showed SvelteKit's bare fallback page.** An error thrown from the root layout's own load skips
   `+error.svelte`. The load now returns the failure as data, and the layout shows it with **Retry**.
2. **The starting notice could never show during startup.** Nothing renders until the first navigation's loads
   finish, so it moved to `app.html`. It now counts waiting requests, so parallel requests don't hide it early.
3. **The wrong return path after a 401 mid-navigation.** `next` was the page being left; it's now the destination.
4. **The redirect after a 401 could overlap an in-flight navigation.** It now waits for the navigation to settle, and
   **Log out** relies on the same redirect rather than calling `goto` itself.
5. **A deprecated `goto` option.** `replaceState` became `replace` in SvelteKit 3.

A false alarm along the way: Chrome's data-breach password warning (set off by the test PIN `1234`) blocked clicks in
the test browser, and it can't be seen in Playwright snapshots. Use uncommon test credentials for future browser checks.

## Changes from the spec

- The "Database is starting…" notice lives in `app.html`, not the layout (bug 2).
- After logging out, the user goes to `/login?next=<current page>`, not a bare `/login`, so logging back in returns
  them to the same page.

## Still open

- ~~**mimi-api's CORS setup doesn't expose `Retry-After`.**~~ **Fixed 2026-12-17** in `../mimi-api/app.ts`
  (`cors({ exposedHeaders: ['Retry-After'] })`), with a test in `test/integration/status.test.ts`. All 1,236 API tests
  pass, and the live API now sends `Access-Control-Expose-Headers: Retry-After`.
- Minor: `/` has no `<title>`, so it keeps the previous page's title. It's the starter page, which is being left
  as is until the ranker lands.
