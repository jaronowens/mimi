# Progress: 04-advanced-search

Implements [implementation.md](./implementation.md). Every task ran in the main session, with no subagents.

Times are wall-clock times from the session's timestamps. Token counts are **estimates**: the session can't read its own
per-task usage, so these are approximate totals of each task's tool input and output.

| # | Task | Model | Status | Time | Tokens (est.) |
| --- | --- | --- | --- | --- | --- |
| 1 | `mediaSearch.ts` and its tests (21) | Claude Opus 5.5 (`claude-opus-5-5`) | Done | 1 m 49 s | ~18k |
| 2 | `gridURL.ts`: `GRID_PARAMS`, `searchHref`, `withoutParam`; tests (15, 4 new) | Claude Opus 5.5 | Done | 0 m 22 s | ~6k |
| 3 | `TagSearch`: `dirty` and `blocked`; tests (21, 1 new) | Claude Opus 5.5 | Done | 0 m 58 s | ~14k |
| 4 | `SearchFilters.svelte`, test harness and component tests (17) | Claude Opus 5.5 | Done | 3 m 25 s | ~40k |
| 5 | Styling | Claude Opus 5.5 | Done (written with task 4; one fix in task 8) | (in task 4) | — |
| 6 | The `/media` page | Claude Opus 5.5 | Done | 0 m 52 s | ~12k |
| 7 | Clean-up | Claude Opus 5.5 | Done (nothing left; see notes) | 0 m 11 s | ~2k |
| 8 | Verification against the live API | Claude Opus 5.5 | Done | 3 m 21 s | ~60k |
| | **Total** | | | **10 m 58 s** | **~152k** |

## Notes by task

- **Task 2:** `searchHref` now removes every search parameter and writes the search's own after the others, so `count`
  stays first in the URL.
- **Task 3:** Playwright won't click a button with `aria-disabled="true"`, so the blocked test uses Enter. The
  button stays focusable on purpose, so its note is read.
- **Task 4:**
  - Snippets can't declare generics, so the segmented control takes plain strings and the callers cast.
  - The radios are visually hidden, so the tests click their labels.
  - The component tells its own edits from a replacement by comparing content (`sameFilters`), not identity. A
    `$state` parent proxies the object it's given, so the identity check the plan suggested would never match.
  - Styling (task 5) was written along with the markup.
- **Task 6:** decision 7 worked as planned: three writable `$derived` drafts, each bound directly.
- **Task 7:** `tagsError` was already gone with task 6's rewrite. No other page builds `/media` links with a search.
- **Task 8:** one styling bug found and fixed (the drawer at 375 px; see summary.md). This session's
  `.playwright-mcp` files were deleted afterwards. The folder is git-ignored, but `npm run lint` still checks it.

## Checks

- `npm run check`: 0 errors, 0 warnings.
- `npm test`: 185 passing (43 new), none failing.
- `npm run lint`: passes.
