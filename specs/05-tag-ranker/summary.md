# Summary: 05-tag-ranker

Implements [spec.md](./spec.md) by following [implementation.md](./implementation.md). Done by Claude in one session
on 2026-12-19, without subagents. No mimi-api changes.

## What was built

- **API client:** `src/lib/api/rank.ts`, a `rankApi` on the shared client for every `/rank` route, added to
  `createApi` as `api.rank`.
- **Media source** (`src/lib/mediaSource.ts`): `MediaSource` (`kind: 'search'` for now), `parseSource`,
  `sourceParams`, `sourceQuery`, `describeSource`, `isEmptySource`, `sameSource`. A pool is a `GET /media` query with
  no sort; `sort` and its errors are dropped.
- **`MediaSourcePicker.svelte`** (`src/lib/components/search/`): the tag bar and the filters drawer around a draft, a
  summary line, and "Use all media". It hides Sort and Type by default and imports nothing from `$app/*`.
- **Ranker logic** (`src/lib/rank.ts`): exclusion matching, chip building (shared last; by affinity with predictions
  on, by name with them off), `chipTint`, `counterChanges`, the `UndoStack` (matched by comparison ID, cap 200), the
  tally, and `keyAction`.
- **Remembered settings** (`src/lib/rankPrefs.svelte.ts`): the last pool and Show predictions, per user, in
  `localStorage`, with `rankHref` for the header link.
- **`/rank`:** `RankSide.svelte` for each side; the load fetches the first matchup and turns a `409` into the no-pair
  state; answers by button or key; counters after each answer; undo; the lightbox as a two-image gallery; Show
  predictions (probability, rank scores, chip tint and order).
- **`/rank/model`:** the affinity table (order, reverse, count, tags linking to `/media`); `ExclusionsEditor.svelte`
  with namespace suggestions while nothing is excluded; Rebuild; agreement with ratings, with thumbnails; recent
  comparisons as thumbnail pairs. Links back and forth keep the pool.
- **Header:** Rankings goes to `/rank` with the remembered pool. Your uncommitted nav wrap change in
  `+layout.svelte` is kept as it was.
- **Spec fixes** (task 8): the full-size view is the lightbox, keys are ignored while it's open (and on held-key
  repeats), and the tint is blue or red, since the palette has no green.

## Tests

232 tests pass (`npm test`, twice in a row), and `npm run check` and `npm run lint` are clean. New test files:
`api/rank.spec.ts`, `mediaSource.spec.ts`, `rank.spec.ts`, `rankKeys.svelte.spec.ts` (focus rules with real elements),
`rankPrefs.svelte.spec.ts`, and component tests for `MediaSourcePicker`, `RankSide` and `ExclusionsEditor`.

## Live verification

Against a copy of the live database made with `VACUUM INTO` (read-only on the original), served by a second mimi-api
on port 3001, with a dev server on 5174, using the Playwright MCP tools. The live database was only read: it still has
404 comparisons and no exclusions. The copy was deleted afterwards and both servers stopped.

- **Answer:** → on pair 1464 vs 466 stored comparison 406 as `right`. Counters went from 466 `views 2, chances 2,
  picks 1` to `3, 3, 2`, and 1464 from `0, 0, 0` to `1, 1, 0`.
- **Undo within the visit:** the same pair came back with its probability (51%). **After a reload:** comparison 406's
  pair came back with "Left: —".
- **Lightbox:** O opened both images as two slides; ← and → inside it recorded nothing; Escape closed it.
- **Predictions:** off by default with no tint, scores or probability; on, all three show, and the chips reorder by
  affinity. The setting survives a reload.
- **Pool:** Rating 3+ and Liked through the drawer gave `/rank?rating=3-&reaction=like`; both sides were rated 5 and
  liked; the header link followed; "Use all media" cleared it.
- **No pair:** `?name=1841.jpg` showed the message, not an error page. **Bad URL:** `?rating=7` showed the error and
  made no matchup request.
- **Model page:** added `source:` and `meta:` from the suggestions and saved; they left the affinity table and show in
  italics on `/rank`. Rebuild and Check agreement worked (2,741 rated items, correlation 0.26, "somewhat").
- **Widths:** no horizontal overflow at 375 px on either page after the fix below.

## Bugs found and fixed

1. **Infinite effect loop on `/rank` (500 error).** `write()` in `rankPrefs` did `version++`, which reads `version`.
   Called from the page's effect that saves the pool, the effect came to depend on what it wrote. Fixed with
   `untrack` and by skipping unchanged writes. A regression test fails without the fix.
2. **Keys ignored with the predictions switch focused.** `keyAction` treated any `input` as a text field, so after
   clicking the switch no key worked. It now only skips inputs that take text. Covered by `rankKeys.svelte.spec.ts`.
3. **Horizontal overflow at 375 px.** Long hash file names widened each side's info block, and the visually hidden
   chip labels, positioned against the page, escaped the panel's clipping. Fixed with `minmax(0, 1fr)` columns and
   `position: relative` on the panel.
4. **Broken video thumbnails on the model page.** Agreement listed `.webm` items, whose `previewURL` is the video
   itself. They now render as a muted first frame, as `MediaThumb` does.
5. **"1 tags"** in the namespace suggestions.
6. **A flaky `SearchFilters` test** ("applies and closes"), already there before this spec: about 2 failures in 3
   runs. A click during the drawer's 200 ms slide-in could land on the backdrop and close it. The test now waits for
   the animation to finish; the picker's tests do the same.

## Known issues, not fixed

- **The drawer's heading says "Filters and sort"** on `/rank`, where Sort is hidden. Cosmetic; `SearchFilters` would
  need a heading prop.
- **Holding a key** is only unit-tested (`event.repeat`); the Playwright tools can't send auto-repeat.
- **The picker repeats `/media`'s search block** (bar, Filters button, summary, styles). `/media` could use
  `MediaSourcePicker` with `sections` set to show everything, but it has a sort, so that's a small refactor left for
  later.
- **More than 1,000 affinities** would leave some chips untinted (the fetch is capped at the API's maximum).
- **The browser logs the `409`** for a no-pair pool as a console error. That's the browser's own network log, not the
  app's.
- **The `glightbox-open` body class** is GLightbox's; if a version changes it, the key guard stops working while the
  lightbox is open.

## Left for later (from the spec)

Saved searches and collections as sources (collections need `collection=<id>` on `GET /media`), a rank score filter,
ascending and pick-rate sorts, videos, and retiring the prototype in mimi-api's `etc/`.
