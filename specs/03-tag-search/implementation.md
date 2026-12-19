# Implementation plan: 03-tag-search

Plan for [spec.md](./spec.md). Written by Claude, 2026-12-19. Track progress in `progress.md` and write the wrap-up to
`summary.md`, both in this folder.

Depends on mimi-api's tag suggestions (`GET /tags?search=`), committed as `4bd70f6` on mimi-api's `tag-suggestions`
branch. That branch is checked out there, so `npm run api` serves the route. If it's merged or switched before this
work starts, check that `GET /tags?search=e` answers objects before task 2.

## Design decisions the spec leaves to the implementation

1. **Pure code lives outside components, so it runs in the Node Vitest project.**
   - `src/lib/tagQuery.ts`: the types and `parseTerm`, `parseItem`, `termText`, `parseQuery`, `serializeQuery`,
     `sameItem`, `termCount`, `MAX_TERMS = 100`, as the spec lists them.
   - `src/lib/tagSuggest.ts`: `mergeSuggestions(text, tags, namespaces)` (pure: builds the final list of 10 from the
     API's answer and the namespace list) and `createTagSource(api)` (the default source, with its caches).
   - `src/lib/gridURL.ts`: the `/media` URL helpers (decision 7).
2. **Normalization copies the API's rule exactly.** `normalizeName` in `../mimi-api/util/tags.ts` is
   `trim()`, `replace(/\s+/g, ' ')`, `toLowerCase()`, `replace(/^([^:]*?) ?: ?/, '$1:')`. `tagQuery.ts` uses the same
   chain, with a comment that points to the API's copy. The term refusals mirror `parseTagTerm` in
   `../mimi-api/util/queryParams.ts`: empty, `-` after the negation, `*`, `*:*`, `:*`, `*:` alone, `*:x:*`, and a
   namespace term whose namespace contains `:`. Errors are returned as `{ error: string }`, not thrown, so the
   component can show them.
3. **`TagSearch` takes one `source` prop, not `suggest` alone** (a small change from the spec). The unknown-tag warning
   needs a second call, so the component takes `source: TagSource`:

   ```ts
   interface TagSource {
   	suggest(text: string): Promise<TagSuggestion[]>;
   	exists(term: TagTerm): Promise<boolean>;
   }
   ```

   This keeps the component free of API and route imports, and tests pass a stub. `createTagSource(api)` is the
   default:
   - `suggest`: `api.tags.suggestTags(text, { count: 10 })`, merged with the cached namespace list.
   - `exists`: for a `tag` term, `api.tags.getTag(name)`, where `404` means unknown. For a `namespace` term, the
     cached namespace list. For a `subtag` term, always `true` (unchecked, as the spec says).
   - Answers are cached in a `Map` for the source's lifetime, one source per page.
   - **Errors other than `404` count as "exists"**, so a network hiccup never marks a good chip as unknown.
4. **API client:** a new `src/lib/api/tags.ts`, added to `createApi` as `tags`:
   - `suggestTags(search, { count?, namespace? })`: `GET /tags`, typed `TagSuggestion[]` (from `@mimi/api-types`).
   - `getTag(name)`: `GET /tags/:name`, `TagDetail`. The name is percent-encoded.
   - `listNamespaces()`: `GET /namespaces`, `NamespaceSummary[]`.
5. **Merging suggestions** (`mergeSuggestions`), for typed text `t` with any leading `-` already removed:
   - The API's tags first, in its order, as `tag` terms with their counts.
   - Then `ns:*` for each namespace that starts with `t`, by `mediaCount` descending, with that count.
   - Then `*:t`, when `t` has no colon and some suggested tag is `x:t`. Its count is the sum of those tags' counts,
     marked as approximate (a media item can have more than one of them).
   - Capped at 10 in all. Tags fill the list first, because they are what users pick most.
   - The component puts the `-` back on whatever is picked.
6. **Stale answers and debounce** live in the component: a 150 ms `setTimeout` per keystroke, and a request counter.
   An answer whose number isn't the latest is dropped. Nothing is sent for empty text, or text that is only `-`.
7. **URL helpers (`gridURL.ts`):**
   - `GRID_PARAMS = ['offset', 'count', 'tags']`, the parameters the grid understands. Spec 04 adds its filters here.
   - `gridSearch(params)`: those parameters only, as a query string (`offset=100&tags=…`), or `''`.
   - `searchHref(url, query)`: the current URL with `tags` set (or removed when the query is empty), `offset` removed,
     and everything else kept.
   - `backHref(from)`: `/media`, plus `from` filtered through `GRID_PARAMS`. An old numeric `from=100` (from spec 02)
     is read as `offset=100`, so existing links keep working.
8. **Draft and URL stay in step through a writable `$derived`.** In `/media/+page.svelte`,
   `let draft = $derived(data.query)`, passed as `bind:value={draft}`. Typing changes the draft, and a new `data`
   (any navigation) resets it. If Svelte won't bind to a `$derived`, fall back to `$state` plus an `$effect.pre` that
   resets it when `data.query` changes. Check this first in task 6.
9. **Submitting** calls `goto(searchHref(page.url, query), { keepFocus: true, invalidateAll: true })`. `invalidateAll`
   makes searching an unchanged query run the search again, and `keepFocus` keeps the cursor in the input.
10. **Loading a bad `tags` param:** `+page.ts` parses `tags` before calling the API. If it doesn't parse, the load
    returns `{ items: [], total: 0, query: [], tagsError }` with no API call, and the page shows the error with a
    "Clear search" link (`searchHref(url, [])`). If the API still answers `400` (the two parsers drifting apart), that
    goes to the error page through `rethrowForLoad` as today. The past-the-end redirect already copies the whole URL,
    so it keeps `tags`.
11. **Combobox details:**
    - Ids come from `$props.id()`.
    - Options are `<li role="option">` with `onmousedown` calling `preventDefault()`, so clicking one doesn't blur the
      input.
    - The list closes on blur and on Escape, and re-opens on typing.
    - A chip's negate control is a `<button aria-pressed>` on the chip's text. A group chip's text is a plain `<span>`.
12. **Unknown-tag warnings** are worked out in an `$effect` over the chips: `source.exists(term)` for each term not
    yet checked. The results are kept in a `Map` keyed by `termText`, without the `-`. A group chip warns if any of
    its terms is unknown, and names which ones in its tooltip.
13. **End-to-end checks use the Playwright MCP tools**, as in spec 02. The repo has no Playwright suite. The spec's
    end-to-end list becomes task 8's checklist. Every check only reads (searching changes nothing), so they run
    against the live API in single-user mode.

## Styling

Full styling, using the hybrid approach: global variables in `src/css/styles.css`, and the rest in each component's
`<style>`, written with CSS nesting as `+layout.svelte` is.

- **New variables** in `:root`, beside the existing colours (`--navy`, `--sea-blue`, `--periwinkle`, `--nimbus`):
  `--rose` (negation and errors, a muted red that reads on `--nimbus`) and `--amber` (the unknown-tag warning). Add
  nothing else global.
- **The box** looks like one text field. It has a white background, a 1px `--periwinkle` border and a 6px radius, and
  holds the chips, then the input, then the Search button. It wraps onto more lines as chips are added. On focus
  within, the border turns `--sea-blue` with a soft ring (`box-shadow`). The input has no border of its own and grows
  to fill the rest of the line (`flex: 1 1 8rem`).
- **Chips** are pills, matching `MediaInfo`'s tag chips but in the palette: a `--periwinkle` background and `--navy`
  text.
  - The namespace part (`creator:`) is lighter weight and slightly muted, so the subtag stands out.
  - Wildcards show `*` in the accent colour.
  - **Negated:** a `--rose` tint background, `--rose` text, and the `-` shown. A strike-through alone was considered,
    but it reads as "removed", not "excluded".
  - **Group:** `|` separators in a muted colour, and a dashed border to mark it as one unit.
  - **Unknown:** a dotted `--amber` underline and a small warning glyph, with the tooltip from the spec.
  - The × button is round and turns `--navy` on hover. Hover and focus changes use the same `125ms ease-in-out`
    transition as the navigation.
  - **Duplicate add:** the existing chip pulses once (a 400 ms outline). The pulse is turned off under
    `prefers-reduced-motion`.
- **The Search button** sits at the end of the box: `--sea-blue` background and white text, `--navy` on hover, with a
  visible `focus-visible` ring. When the draft differs from the URL's query, it shows a small dot, so it's clear the
  search hasn't been run.
- **The dropdown** sits right under the box, full width, white, with a soft shadow and a `--periwinkle` border. Its
  height is capped at 10 rows.
  - The highlighted row has a `--periwinkle` background.
  - Each row shows the name on the left, with the typed part in bold, and the count on the right in a muted,
    tabular-number style.
  - Wildcard rows have a small uppercase kind label ("namespace", "any namespace").
- **Messages** sit under the box in small text: refusals and the 100-term note in `--rose`. Anything that changes
  while typing is in an `aria-live="polite"` region.
- **On the `/media` page**, the search box sits above the top Pager. "No media matches this search" and the bad-URL
  error are centred, muted panels in the same style as the layout's `.error`.
- **Narrow screens:** the box and dropdown are full width, and the Search button shrinks to an icon with an
  `aria-label` below `--medium` (768px).

## Tasks

Do these in order. Run `npm run check`, `npm test` and `npm run lint` at the end of each task.

### 1. `tagQuery.ts`
- Types, normalization (decision 2), `parseTerm`, `parseItem` (` | ` splitting, duplicates removed within a group, a
  one-term group becomes a plain term), `termText`, `parseQuery` (JSON, shape, no empty groups, at most 100 terms),
  `serializeQuery` (an empty query gives `''`), `sameItem`, `termCount`.
- `tagQuery.spec.ts`:
  - Normalization cases that match the API: `Creator : Owler`, `  Elf   Ears `, `series:honkai: star rail` (only the
    first colon changes), and `:)`.
  - Every term kind, with negation.
  - Every refused form, each with its message.
  - `parseItem`: `a | b`, `a|b` (one tag), `a | a`, `a | `, and a refused part.
  - `parseQuery` / `serializeQuery` round trips, including groups. Refusal of non-JSON, a non-array, nested groups,
    empty groups, and 101 terms.

### 2. API client and suggestions
- `src/lib/api/tags.ts` (decision 4), added to `createApi`. `client.spec.ts`-style tests for the three calls (the URL
  built, including a percent-encoded tag name).
- `src/lib/tagSuggest.ts`: `mergeSuggestions` and `createTagSource` (decisions 3 and 5).
- `tagSuggest.spec.ts`, with a stubbed API:
  - The order: tags, then namespaces, then `*:sub`.
  - The cap of 10.
  - `*:sub` only appears when a matching namespaced tag came back.
  - The namespace list is fetched once.
  - `exists`: `404` gives `false`; `500` gives `true`; answers are cached.

### 3. URL helpers and the detail page's back link
- `gridURL.ts` (decision 7), and `gridURL.spec.ts`:
  - Other parameters are kept.
  - `offset` is dropped on a new search.
  - An empty query removes `tags`.
  - `backHref` with a full search, an old numeric `from`, an unknown parameter (dropped), and nothing.
- `/media/+page.svelte`'s `detailHref` carries `from=<gridSearch>`. `/media/[id]/+page.ts` uses `backHref`.

### 4. `TagSearch.svelte` behaviour
- In `src/lib/components/search/`: props from the spec (`value` bindable, `onsubmit`, `placeholder`, `disabled`) and
  `source` (decision 3).
- Chips, typing and keys as the spec describes, the combobox (decision 11), debounce and stale answers (decision 6),
  warnings (decision 12), and the 100-term limit.
- Styles stay minimal in this task. Task 5 does the look.
- `TagSearch.svelte.spec.ts`, with a stub source and fake timers where the debounce matters:
  - Enter adds a chip; Enter in an empty input submits.
  - The Search button adds leftover text, then submits.
  - Backspace removes the last chip.
  - The negate toggle flips `aria-pressed` and the value.
  - A group chip has no negate control.
  - `a | b` adds one group chip, and suggestions are for the last part.
  - A refused term shows its message and keeps the text.
  - Arrow keys, Enter and Tab pick a suggestion, with the `-` put back.
  - A slow, stale answer is ignored.
  - Adding a duplicate leaves one chip.
  - An unknown tag gets the warning.
  - At 100 terms, the input is disabled.

### 5. Styling
- The two new variables in `styles.css`, and the component styles from "Styling".
- Check by eye in task 8 (light background, narrow width, keyboard focus, and `prefers-reduced-motion`). Component
  tests don't cover styling.

### 6. The `/media` page
- First, check decision 8: can `bind:value` take a writable `$derived`? Use the fallback if not, and record which in
  `progress.md`.
- `+page.ts`: parse `tags` (decision 10), pass the serialized query to `listMedia`, and return `query` and `tagsError`.
- `+page.svelte`:
  - `TagSearch` above the top Pager, with `createTagSource(createApi(fetch))` and the submit from decision 9.
  - The empty-result message, and the bad-URL panel with its "Clear search" link.
  - `pageHref` already keeps `tags`, so no change there.

### 7. Clean-up
- Remove `parsePaging`'s use in `/media/[id]/+page.ts` if `backHref` replaces it, and any helper left unused.
- No other page uses `?from=`.

### 8. Verification
1. `npm run check`, `npm test` and `npm run lint` pass.
2. Live API in single-user mode (`npm run api` on mimi-api's `tag-suggestions` branch, and `npm run dev`), checked with
   the Playwright MCP tools:
   - **Searching:**
     - Typing `el` shows suggestions with counts, in the API's order.
     - Enter adds a chip, and nothing is fetched from `/media` until Search.
     - Search updates the URL and the grid, and `total` matches `GET /media` for the same `tags`.
   - **Term kinds:** a negated term, a `creator:*` term and a `*:owler` term each change the results. A group
     (`a | b`) returns the union.
   - **Paging:** next page keeps `tags`; a new search goes back to page one.
   - **Details:** opening an item from page 2 of a search, then "Back to grid", returns to page 2 of the same search.
     An old `/media/1?from=100` link still returns to `offset=100`.
   - **History:** Back and Forward move between searches, and the chips follow.
   - **Bad URL:** `?tags=[` shows the error and "Clear search", with no request to `/media`.
   - **Unknown tag:** typing a tag that doesn't exist and adding it shows the warning, and the search still runs.
   - **Keyboard only:** add, negate, remove and search without a mouse, with focus always visible.
   - **Styling:** screenshots at desktop width and at 375 px, with a negated chip, a group chip, an unknown chip and
     the dropdown open.
3. Read only: nothing in this check changes data.

## Risks and notes

- **Binding to `$derived`** (decision 8) is newer Svelte behaviour. The fallback is known to work, so this only decides
  which form the code takes.
- **`goto` with `invalidateAll`** re-runs the layout's loads too. The layout's `GET /user` check runs on each search.
  That's cheap, but if it shows up in the network log as a problem, use `invalidate` with a dependency key that only
  the `/media` load declares (`depends('app:media')`).
- **Many chips from a pasted URL** each trigger one `GET /tags/:name` check. That's fine up to the 100-term cap, and
  the answers are cached. Checks run in parallel, so a long URL loads its warnings all at once.
- **Approximate `*:sub` counts** (decision 5): summing per-tag counts can double-count media that have two matching
  tags. They're shown with a `~`, rather than adding an API call for an exact number.
- **The spec's suggestion text example** (`elf (212)` and so on) is illustrative. The live data has different counts,
  so check the order, not the numbers.
- **`TagSearch` must not import `$app/*`** (an acceptance criterion). Task 4's tests mount it without SvelteKit, so an
  import like that would show up there as an error.
