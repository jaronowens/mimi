# Progress: 01-api-client

Implementing [implementation.md](./implementation.md). Started 2026-12-17 23:14:50, finished 23:25:41.

Times are wall-clock time from the shell clock. Token counts are **estimates**: Claude Code doesn't give the model a
per-task token meter, so each figure is the approximate input and output for that task's tool calls and reasoning,
rounded. Tasks 4 to 7 were written in one pass and their times are split approximately.

| # | Task | Model | Status | Time | Tokens (est.) |
|---|---|---|---|---|---|
| 1 | Errors and the pure client | Opus 5.5 | done | ~2 min | ~25k |
| 2 | Resource modules and wiring | Opus 5.5 | done | ~1 min | ~6k |
| 3 | Session | Opus 5.5 | done | ~1 min | ~15k |
| 4 | Root layout load and error page | Opus 5.5 | done | ~0.5 min | ~8k |
| 5 | Login page | Opus 5.5 | done | ~0.5 min | ~5k |
| 6 | App shell | Opus 5.5 | done | ~0.5 min | ~6k |
| 7 | Migrate `/demo`, cleanup | Opus 5.5 | done | ~0.5 min | ~4k |
| 8 | Verification (including the fixes it led to) | Opus 5.5 | done | ~7.5 min | ~95k |
| | **Total** | | | **~11 min** | **~165k** |

## Notes

- **Task 1:** the tests passed first time, but `npm run check` found 19 type errors from loose test typings (`unknown`
  catches, mock types widened by an object spread). Fixed with a typed `failure()` helper.
- **Task 4:** `<svelte:head>` can't sit inside `{#if}`. Moved it out.
- **Task 8 led to five code changes, a dev-tool problem, and one finding in mimi-api:**
  1. An error thrown from the root layout's own load skips `+error.svelte` and shows SvelteKit's bare fallback page.
     Startup failures are now returned as `startupError` data and shown by `+layout.svelte`, with **Retry**.
  2. The "Database is starting…" notice could never show at startup, because the layout doesn't render until the
     first navigation's loads finish. It's now a static element in `app.html`, toggled by `setStarting`. That function
     counts waiting requests, so parallel requests don't hide it early (one new test).
  3. After a 401 during a navigation, `next` was the page being left (`/`) instead of its destination (`/demo`).
  4. The redirect after a 401 now waits for the in-flight navigation to settle. The logout button relies on the same
     redirect rather than calling `goto` itself.
  5. `goto`'s `replaceState` option is deprecated in SvelteKit 3; switched to `replace`.
  - **Dev-tool problem:** login clicks appeared to do nothing. The user spotted the cause: Chrome's "password found in
    a data breach" warning (PIN `1234`) was covering the page, and it doesn't show up in Playwright snapshots.
    Re-tested in a fresh browser with uncommon credentials, and everything passed.
  - **Finding in mimi-api, not fixed here:** the API's CORS setup (`app.use(cors())`) doesn't list `Retry-After` in
    `Access-Control-Expose-Headers`, so the browser hides that header from the client. Against the real API, a starting
    database is treated as a failed one. With the header exposed (simulated), retry and the notice work.
- **Verification run:**
  - `npm run check` is clean, and `npm test` passes 42 tests in 6 files.
  - Live API, single-user mode: `/demo` loads, the header shows "Default User" with no logout, and `/login` passes
    straight on to `next`.
  - API down: the error panel shows with **Retry**, and **Retry** recovers once the API is up.
  - Starting database (simulated with request interception): the notice shows, then hides, and the page loads.
  - Multi-user mode: every acceptance item passed on a scratch API (port 3001, throwaway database in the scratchpad,
    since deleted). The live database was never written to.
