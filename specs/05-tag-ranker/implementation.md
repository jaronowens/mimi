# Implementation plan: 05-tag-ranker

Plan for [spec.md](./spec.md). Written by Claude, 2026-12-19. Write the wrap-up to `summary.md` in this folder. The
work is done without subagents, so there is no `progress.md`.

No mimi-api changes. Every route used here is on mimi-api's `main` today (spec 15's `/rank` router, spec 21's
`GET /tags?search=`, `GET /namespaces`), and `@mimi/api-types` already has `Matchup`, `Comparison`,
`TagAffinityView`, `RankExclusions` and `Agreement` in `rank.ts`.

## Corrections to the spec

1. **"The existing media viewer, over the page" is the lightbox.** `MediaViewer.svelte` is a page layout (the detail
   page's image and info panel), not an overlay. The overlay the app already has is GLightbox (`src/lib/lightbox.ts`),
   which `MediaGrid` uses. The ranker uses it as a two-slide gallery: clicking a side opens that side, and O opens the
   left with the right one slide away. This changes nothing a user would see described in the spec; the spec's wording
   is fixed in task 8. _(Question A: agreed.)_
2. **Ranker keys are ignored while the lightbox is open.** GLightbox uses ← and → to move between slides. Without this
   rule, looking at the right image and pressing ← to go back to the left would record "left wins". Not in the spec;
   added in task 8.

## Design decisions the spec leaves to the implementation

1. **Pure code lives outside components**, as in specs 03 and 04, so it runs in the Node Vitest project (`server`):
   - `src/lib/mediaSource.ts`: `MediaSource`, `parseSource`, `sourceParams`, `describeSource`.
   - `src/lib/rank.ts`: the ranker's logic with no UI: exclusion matching, chip building, the undo stack and the
     tally, the counter changes for an answer, and the key map.
   - Things that touch `localStorage` go in `src/lib/rankPrefs.ts`, tested in the browser project (`client`) like
     `session.svelte.ts`.
2. **`MediaSource`** is `{ kind: 'search'; search: MediaSearch }`, with `search.sort` always `'id'`:
   - `parseSource(params)` calls `parseSearch`, then drops `sort` from the value and drops any `sort` error, since the
     pool ignores it. It returns `{ value, errors }` like `parseSearch`.
   - `sourceParams(source)` is `searchParams(source.search)` (which already leaves out `sort=id`).
   - `describeSource(source)`: "All media" when empty; otherwise the tag query as text, then `describeFilters`, joined
     with ` · ` (as `/media`'s summary line).
   - `isEmptySource(source)`, for "All media" and for clearing the remembered pool.
3. **Prefs are per user.** Two users can share a browser in multi-user mode, so keys carry the username:
   `mimi.rank.pool.<username>` (the pool's query string) and `mimi.rank.predictions.<username>` (`'1'` or absent).
   Single-user mode uses `default`. `rankPrefs.ts` exports `loadPool(user)`, `savePool(user, source)` (removes the key
   for an empty source), `loadPredictions(user)` and `savePredictions(user, on)`, each wrapped in `try` so a blocked
   `localStorage` never breaks the page. The username comes from `session.state` when signed in.
4. **The header link** reads the remembered pool when the layout renders and links to `/rank?<pool>`. It's `$derived`
   from a small `$state` in `rankPrefs.ts` that `savePool` updates, so applying a pool updates the link at once.
5. **Chips** (`buildChips(side, other, { exclusions, affinities, predictions })` in `rank.ts`) return
   `{ name, state: 'shared' | 'excluded' | 'normal', affinity?: number }[]`:
   - shared: on both sides; excluded: matches a pattern (a trailing `:` matches the namespace prefix, otherwise the
     whole name, as the prototype's `isExcluded`); a tag both shared and excluded shows as shared.
   - Order: normal and excluded first, shared last. Within each group, by affinity (highest first, unknown as 0, then
     name) when `predictions` is on; by name when off.
   - `affinity` is set only when `predictions` is on. The tint itself is CSS: `chipTint(affinity)` returns an opacity
     from 0 to 0.55 at |affinity| ≥ 4, as in the prototype. The palette has no green, so positive affinity tints
     with `--sea-blue` and negative with `--rose` (`color-mix` with transparent at that opacity). The spec's "green
     or red" becomes "blue or red" in task 8.
6. **Answers** (`counterChanges(matchup, result)` in `rank.ts`) return the `UserMediaChange[]` for `PATCH /user/media`:
   `views` +1 and `chances` +1 for both, `picks` +1 for the winner, none for draw or skip.
   The page's `answer(result)`:
   1. Ignored while `busy`. Sets `busy`.
   2. For left, right and draw: `POST /rank/comparisons`. On failure, show the error, clear `busy`, stop.
   3. Then, in parallel: the counters `PATCH` (a failure shows a non-blocking note, "Counted the comparison, but not
      the views"), the 150 ms flash, the next `GET /rank/matchup`, and (with predictions on) the affinities refresh.
   4. Show the new matchup; clear `busy`.

   The next matchup is fetched after the comparison is stored, so matchmaking sees it.
7. **The undo stack** holds `{ comparisonID, matchup }` for comparisons made this visit (skips are never pushed). It's
   capped at 200. Undo:
   - `DELETE /rank/comparisons/latest` gives the removed `Comparison`. If its `id` is the top entry's
     `comparisonID`, pop and show that matchup as it was.
   - Otherwise, clear the stack (it no longer matches the server's order), and fetch both sides with
     `GET /media/:id?include=rank`, shown with no probability.
   - `404`: "Nothing to undo."
   - The tally's `undone` goes up either way. `compared` is not taken back: the tally counts answers given.
   - After undo, the next answer records the shown pair, which is any pair the API accepts.
8. **Keys** (`keyAction(event, { lightboxOpen, dialogOpen })` in `rank.ts`) map to an action or `null`. `null` when
   focus is in an `input`, `textarea`, `select` or `[contenteditable]`, with Ctrl, Alt or Meta, on `event.repeat`
   (holding a key mustn't answer twenty matchups), while the lightbox is open (GLightbox puts `glightbox-open` on
   `<body>`), or while the picker's drawer is open. The page calls `preventDefault` only when it acts.
9. **Loads:**
   - `/rank/+page.ts`: `parseSource(url.searchParams)`. With errors, return them and no matchup (no request). Otherwise
     `GET /rank/matchup?<pool>&include=rank`. A `409` (an `ApiError` with that status) becomes
     `{ matchup: null, noPair: true }`; anything else goes through `rethrowForLoad`. Also returns `hydrus` from
     `/status`, as `/media` does, for the picker's sections.
   - `/rank/model/+page.ts`: in parallel, `GET /rank/tags?order=confident&count=50`, `GET /rank/exclusions`,
     `GET /namespaces`, `GET /rank/comparisons?count=20`. Agreement is fetched on request, not in the load.
   - The model page's thumbnails (history, agreement) are fetched after the page shows, with
     `GET /media/:id?include=rank`, de-duplicated, at most 6 at a time. A failure shows `#<id>`.
10. **Applying a pool** navigates with `goto('/rank?<params>')` and saves it with `savePool`. "All media" is the
    picker's reset followed by Apply; it navigates to `/rank` and removes the key. Navigation resets the undo stack and
    the tally (a new pool is a new visit; the API's undo still works, without probabilities).
11. **The picker** (`MediaSourcePicker.svelte`) holds the draft as `/media` does: `TagSearch` bound to the draft's
    tags, `SearchFilters` in drawer mode bound to its filters, with `sections` defaulting to every section but `sort`
    and `type`. Props: `source` (the applied one), `onapply(source)`, `tagSource`, `hydrus`, `sections`. It shows the
    summary line (`describeSource`) and the unsaved dot through `TagSearch`'s `dirty`. It imports nothing from
    `$app/*` or `src/routes`.
12. **Exclusions editor** (`ExclusionsEditor.svelte`, in `src/lib/components/rank/`):
    - Props: `patterns` (saved), `namespaces` (`NamespaceSummary[]`), `suggest(text)`, `onsave(patterns)`, `saving`.
    - Draft chips with × to remove; an input that adds on Enter, with suggestions from `tagsApi.suggestTags` (the tag
      names) and from `namespaces` (as `ns:`). Duplicates are ignored.
    - While the saved list is empty: the suggestion note for `source:`, `meta:`, `rating:`, `collection:`, `page:`,
      each shown only if `namespaces` has it, with its tag count. Clicking adds it to the draft.
    - "Save and rebuild" is enabled only when the draft differs from the saved list. After a save, the page reloads the
      exclusions (the API normalizes them) and the affinity table.
13. **Affinity table** on the model page: order (Most confident / Highest affinity / Least certain), Reverse, and count
    (25 / 50 / 100 / 250) as local state, refetched on change. Tag names link to `/media?tags=<tag>` through
    `searchHref`. Numbers to two decimals, tabular.
14. **Agreement**: a Check button. The reading is "Your tags predict your ratings well" at ≥ 0.5, "somewhat" at ≥ 0.2,
    "not yet" below, and "Not enough rated media yet (needs 10)" when `correlation` is `null`. The two lists are small
    thumbnail rows linking to `/media/:id`, with the rating and score under each.

## Styling

Hybrid approach, as in spec 04: component `<style>` with CSS nesting, existing palette variables, no new globals
unless clearly shared.

- **`/rank`**: the picker's bar and summary at the top. Below it, the pair fills the remaining height: two panels in a
  grid (`1fr 1fr`), stacked below 700 px with each image at most 45vh tall. Each panel: `--nimbus` background, 8px
  radius, a 3px transparent border that turns `--sea-blue` on a win flash and `--periwinkle` on a draw; the image
  `object-fit: contain`; name and score in small muted text; chips as small pills (shared: struck through at 35%
  opacity; excluded: italic at 35%).
- **Controls**: a centered row of buttons under the pair (Left wins, Draw, Skip, Right wins, Undo), each with its key
  in a `<kbd>`. The `<kbd>`s are hidden on coarse pointers (`@media (pointer: coarse)`). Then the Show predictions
  switch, the probability, and the tally in muted text.
- **The no-pair state** replaces the pair with a centered message and the picker's Filters button.
- **`/rank/model`**: one column of cards (as the drawer's sections), two columns above `--medium`: affinities in one,
  exclusions, rebuild and agreement in the other, history across the bottom.

## Tasks

Do these in order. Run `npm run check`, `npm test` and `npm run lint` at the end of each task.

### 1. API client
- `src/lib/api/rank.ts`: `rankApi(client)` with `getMatchup(query)`, `recordComparison({ left, right, result })`,
  `listComparisons(count?)`, `undoLatest()`, `listTags({ order?, count?, reverse? })`, `getExclusions()`,
  `putExclusions(patterns)`, `rebuild()`, `getAgreement(count?)`. Add it to `createApi`.
- Check the client handles `204` bodies (`PUT /rank/exclusions`, `POST /rank/rebuild`); add that if it doesn't.
- `client.spec.ts` (or a new `rank.spec.ts`): each method's method, path, query and body against a fake fetch; a
  `204` resolves; a `409` from `getMatchup` is an `ApiError` with status 409.

### 2. `mediaSource.ts` and `rankPrefs.ts`
- Decision 2 and decision 3, plus the link state of decision 4.
- `mediaSource.spec.ts`: round trips; `sort` is dropped from value and errors; other errors are kept; `describeSource`
  for empty, tags only, filters only, both.
- `rankPrefs.svelte.spec.ts`: per-user keys; empty source removes the key; a throwing `localStorage` gives defaults.

### 3. `rank.ts`
- Decisions 5 to 8.
- `rank.spec.ts`:
  - Exclusion matching: whole names, namespace prefixes, no partial-name match (`meta` doesn't exclude `metal`).
  - Chips: shared beats excluded; the two orders; `affinity` absent with predictions off; tint clamps.
  - Counter changes for each result and skip.
  - Undo stack: push, pop on matching ID, clear on mismatch, the 200 cap; the tally.
  - Keys: every mapping, and `null` for each suppressing condition, including `repeat` and the lightbox.

### 4. `MediaSourcePicker.svelte`
- Decision 11. Component tests (with a harness like `SearchFiltersHarness.svelte` if bindings need one): Apply gives
  the draft as a `MediaSource`; `sort` and `type` are hidden by default and `sections` overrides it; the summary line;
  the dirty dot; reset then Apply gives an empty source.

### 5. `/rank`
- `RankSide.svelte` (`src/lib/components/rank/`): one panel, given the node, its chips, `predictions` and a flash
  state; the image is a `.glightbox` link in the page's gallery. Component tests: chip states and order follow the
  props; the rank score shows only with predictions; the image link doesn't answer.
- `src/routes/rank/+page.ts` and `+page.svelte`: decisions 6 to 10, the lightbox (correction 1), the toggle, the tally,
  the error and no-pair states.
- The page's own logic is in `rank.ts`, so this task has no page tests; task 7 checks it live.

### 6. `/rank/model`
- `ExclusionsEditor.svelte` with component tests: add, remove, duplicate ignored, the suggestion note only while the
  saved list is empty and only for namespaces that exist, Save enabled only when changed, `onsave` gets the draft.
- `src/routes/rank/model/+page.ts` and `+page.svelte`: decisions 9, 12 to 14; links between `/rank` and `/rank/model`
  (the model link keeps the pool: `/rank/model?<pool>`, and "Back to ranking" returns to it).

### 7. Header link and styling
- `+layout.svelte`: Rankings → `/rank?<remembered pool>` (decision 4).
- The Styling section.

### 8. Spec fixes
- Spec: "media viewer" → the lightbox (correction 1), the key rule for the lightbox (correction 2), and the tint's
  "green or red" → "blue or red" (decision 5).

### 9. Verification
1. `npm run check`, `npm test` and `npm run lint` pass.
2. **Against a scratch copy of the live database**, so comparisons made while testing don't enter the real model
   (question B): copy the live database file to the scratchpad, start mimi-api on it with `DATABASE_PATH` and
   `PORT=3001`, and point `npm run dev` at port 3001. Checked with the Playwright MCP tools:
   - **Answers:** each key and button; `GET /rank/comparisons` shows the new rows; `GET /media/:id?include=user` shows
     views, chances and picks moved as decision 6 says. Note the before and after numbers in `progress.md`.
   - **Undo:** within the visit, the pair returns with its probability; after reloading the page, it returns without;
     with nothing left, the message.
   - **Holding a key** answers once.
   - **Lightbox:** clicking a side opens it; ← and → inside it don't answer; Escape closes it and keys work again.
   - **Predictions:** off by default (no tint, no probability, no scores, chips alphabetical, no `/rank/tags` request);
     on shows all of them; the setting survives a reload.
   - **Pool:** apply Liked + Rating 3+; the URL holds it; the next matchups match it (check both sides' data); the
     header link goes back to it after visiting `/media`; "All media" clears it.
   - **No pair:** a pool that can't make one (a tag on a single item) shows the message, not an error page.
   - **Bad URL:** `?rating=7` shows the error and makes no matchup request.
   - **Model page:** each order and Reverse; add `source:` and `meta:` through the suggestion note, save, and their
     tags leave the table and turn italic on `/rank`; Rebuild; Check agreement; history thumbnails.
   - **Styling:** screenshots of `/rank` at 1280 px and 375 px (predictions on and off), and `/rank/model` at 1280 px.
3. Stop the scratch server and delete the scratch copy afterwards. The live database is only read.

## Risks and notes

- **GLightbox and keys.** The `glightbox-open` class is GLightbox's own; if a version changes it, the lightbox test in
  task 9 catches it. A fallback is to track open and close through GLightbox's `slide_changed`/`close` events.
- **Affinities fetch size.** `GET /rank/tags?count=1000` after each answer, with predictions on. It's local and small
  today; a user with more than 1,000 affinities would see some chips untinted. Noted, not fixed.
- **A Hydrus image that fails to load** (Hydrus offline) shows a broken image; the user can still skip. The `/status`
  offline note isn't repeated here.
- **Counters and undo.** Undo leaves the counters raised, as spec 15 intends. A user undoing many times inflates
  `views` and `chances` slightly.
- **Pool persistence across users** relies on the username from the session; in single-user mode that's `default`,
  so switching to multi-user later keeps `default`'s pool under the same key.
- **The prototype stays** in mimi-api's `etc/` for now. Retiring it is a mimi-api change, left for later.

## Questions (answered 2026-12-19)

A. ~~**Full-size view: the lightbox?**~~ **Answered:** yes, to be tried; revisit if it feels wrong in use. The spec says "the existing media viewer, over the page", but that viewer is the
   detail page's layout, not an overlay. Recommendation: GLightbox, as the grid uses, with the two sides as one
   gallery (correction 1).

B. ~~**Test against a scratch copy of your database?**~~ **Answered:** yes. Verification records comparisons and raises counters. On the live
   database they'd enter your real model and counts. Recommendation: copy the database file to the scratchpad and run
   a second mimi-api on it (port 3001), then delete the copy. The live database is only read for the copy.
