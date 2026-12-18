# Progress: 02-media-components

Implementation of [implementation.md](./implementation.md), 2026-12-18. All tasks were done in the main session by
**Claude Opus 5.5** (`claude-opus-5-5`); no subagents.

Times are wall-clock, from timestamps taken at the start of each task. **Token counts are estimates.** The session has
no per-task token meter, so they're approximated from the size of the files written and the tool output read for each
task, and should be read as rough orders of magnitude.

| # | Task | Model | Status | Time | Tokens (est.) |
|---|---|---|---|---|---|
| 1 | Dependencies and the type check | Opus 5.5 | Done | 0 min 28 s | ~6k |
| 2 | Pure helpers (`html.ts`, `paging.ts`) | Opus 5.5 | Done | 0 min 40 s (with 3) | ~7k |
| 3 | API client (`getMedia`, `updateUserMedia`, `patch`) | Opus 5.5 | Done | (with 2) | ~5k |
| 4 | `MediaThumb` and `MediaView` | Opus 5.5 | Done | 1 min 12 s | ~8k |
| 5 | `MediaInfo` and `MediaRating` | Opus 5.5 | Done | 0 min 56 s | ~9k |
| 6 | Lightbox and `MediaGrid` | Opus 5.5 | Done | 0 min 59 s | ~18k |
| 7 | Routes, `Pager`, `MediaViewer` | Opus 5.5 | Done | 0 min 40 s | ~9k |
| 8 | Clean-up | Opus 5.5 | Done | 0 min 12 s | ~2k |
| 9 | Verification (incl. the Plyr CDN fix) | Opus 5.5 | Done | 3 min 51 s | ~35k |
| | **Total** | | | **8 min 58 s** (00:39:39–00:48:37) | **~99k** |

## Notes by task

### 1. Dependencies and the type check
- Installed `glightbox@^3.3.1` and `plyr@^3.8.5`. npm skipped Plyr's `preinstall` script (`npx only-allow pnpm`), as
  npm's install-scripts policy here blocks it; it isn't needed.
- **The earlier type-check problem didn't reproduce.** `npm run check` passed with GLightbox installed, and with a probe
  file importing it (default import, CSS import). GLightbox's `index.d.ts` uses `export =`, which works under
  SvelteKit's tsconfig. Whatever broke before isn't present now.

### 2–3. Helpers and API client
- `paging.ts` also got `lastPageOffset`, for the past-the-end redirect.
- `client.ts` gained `patch`, with a test.

### 4. `MediaThumb` and `MediaView`
- `vitest-browser-svelte`'s `render` returns a promise in this version: await it to get `container`.
- `MediaView`'s `<video>` has a `svelte-ignore a11y_media_has_caption`: the collection has no caption files.
- Added `src/lib/test/media.ts`: builders for image, video, file-less and detail nodes.

### 6. Lightbox and `MediaGrid`
- **Plyr can't be loaded the way the plan said.** Plyr's package `exports` don't include `dist/plyr.min.js`, so the
  `?url` import fails to resolve. Instead, `lightbox.ts` imports Plyr's ES module and sets `window.Plyr`. GLightbox
  checks for `window.Plyr` before loading Plyr's JS *and* CSS, so it fetches neither; Plyr's CSS is imported directly.
  GLightbox still needs non-empty `plyr.js` and `plyr.css` strings (it logs an error otherwise), so they're
  placeholders.
- Confirmed in GLightbox's source that titles and descriptions are inserted with `innerHTML`, so the escaping is needed.
  It also falls back to an `<img>`'s `alt` as an unescaped title when `data-title` is missing; the grid always sets
  `data-title`.

### 9. Verification
Run against the live API (single-user mode) with the Playwright MCP tools. Everything on the plan's checklist passed:
- `/media` before any click: no `.glightbox-container`, only thumbnail image requests, no full-size images, nothing from
  `cdn.plyr.io`.
- Lightbox: next and previous work; previous is disabled on the first slide, next on the last (100 slides, page bounded);
  Escape and the close button both close it and leave no classes on `<html>` or `<body>`.
- Paging: after Next, the gallery holds the new page's 100 items (the old instance is gone). `?offset=-5`,
  `?offset=abc&count=9999` (clamped to 500) and `?offset=99999` (redirected to `?offset=2800`) all land on valid pages.
- "Open details" from inside the lightbox goes to `/media/101?from=100`, with the lightbox gone; "Back to grid" returns
  to `/media?offset=100`.
- Rating and reaction on item 101: set to 3 and like, survived a reload, then put back to the original 5 and no
  reaction (checked with `GET /user/media/101`). The view count wasn't touched.
- Copy hash put the right hash on the clipboard; Open original has the file URL and `target="_blank"`.
- Video thumbnails play on hover and stop and rewind on leave. A video plays in the lightbox with the bundled Plyr.
- **Bug found and fixed:** Plyr itself requested its icon sprite from `cdn.plyr.io`, and would load
  `cdn.plyr.io/static/blank.mp4` when a player is destroyed. Fixed with GLightbox's `plyr.config`: `iconUrl` points at
  Plyr's own sprite (imported by relative path, since the package doesn't export it) and `blankVideo` is `data:,`.
  Afterwards, a video open-and-close made no requests outside localhost, and the icons render from the local sprite.
- Hydrus media: the live `/media` items are already Hydrus-loaned (`fileSource: 'hydrus'`), so they were covered by the
  checks above; the detail page for a Hydrus video (783) plays it and shows its sync time. Nothing in Hydrus was changed.
- `npm run build` bundles GLightbox's CSS, Plyr's CSS and Plyr's sprite as local assets.
- Final `npm run check`: 0 errors, 0 warnings. `npm test`: 12 files, 70 tests passed.
