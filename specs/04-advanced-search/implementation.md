# Implementation plan: 04-advanced-search

Plan for [spec.md](./spec.md). Written by Claude, 2026-12-19. Track progress in `progress.md` and write the wrap-up to
`summary.md`, both in this folder.

Depends on mimi-api spec 22 (`GET /status` reports `hydrus: { online, checkedAt } | null`), committed as `e43f572` on
mimi-api's `main`. `@mimi/api-types` points at that working copy, so `ServerStatus.hydrus` is already typed. Every
other parameter used here is in `GET /media` today.

## Design decisions the spec leaves to the implementation

1. **Pure code lives outside components**, as in spec 03, so it runs in the Node Vitest project:
   - `src/lib/mediaSearch.ts`: the types, `parseSearch`, `searchParams`, `sameSearch`, `filterCount`,
     `describeFilters`, `toSavedQuery`, and the range helpers (decision 3).
   - `src/lib/gridURL.ts`: the URL helpers, widened (decision 6).
   - `tagQuery.ts` is unchanged. `mediaSearch.ts` calls its `parseQuery` and `serializeQuery` for `tags`.
2. **Parsing copies mimi-api's `util/queryParams.ts`.** Each check and message mirrors the API's, with a comment
   pointing at the function it copies:
   - `splitList`: no empty items (`a,,b`, `a,`, `,a`).
   - `parseRangeList`: `N`, `N-M`, `N-`, and `none` where allowed; whole numbers only; `rating` at most 5; minimum not
     above maximum.
   - `reaction`: only `like`, `dislike`, `none`.
   - `isVideo`: only `true` or `false`.
   - `extension`: the supported list from `../mimi-api/util/fileTypes.ts` (`jpg jpeg png webp gif mp4 webm`), case
     ignored, `jpeg` stored as `jpg`.
   - `fileSource`: `local` or `hydrus`.
   - `sort`: the seven values.
   - `name`: kept as given, but an empty value is "not set", not an error.

   On top of the API's rules:
   - **A repeated parameter** (`rating=4&rating=5`) is an error, as the API gives `400` for it. Read with
     `params.getAll(name)`.
   - **Parameters it doesn't know** are ignored. `gridSearch` already drops them from links.

   `parseSearch` returns `{ value: MediaSearch, errors: SearchError[] }`, where
   `SearchError = { param: string; message: string }`. The `tags` error from spec 03 joins this list, so the page has
   one error path instead of two. Repeated items in a list are dropped, keeping the first.
3. **Ranges are stored as the API's `RangeItem[]`.** The panel needs a simpler view of them, from two helpers:
   - `asSimpleRange(items, allowNone)`: `{ min?: number; max?: number; none: boolean } | null`. It answers `null` when
     the list can't be shown as one range plus an optional `none` (that is "Custom").
   - `fromSimpleRange({ min, max, none }, lowest)`: back to `RangeItem[]`, or `undefined` for "no filter". Min only
     gives `{ min, max: null }`. Max only gives `{ min: lowest, max }`, with `lowest = 0`. Equal min and max give one
     value.
   - These are pure and unit-tested, so the panel's mapping rules (spec, "Rating" and "Counters") are tested without
     a browser.
4. **Serialized form is canonical.** `searchParams(search)` writes:
   - the parameters in a fixed order: `tags`, `rating`, `reaction`, `isVideo`, `extension`, `fileSource`, `name`,
     `picks`, `views`, `chances`, `sort`;
   - ranges as `N`, `N-M` or `N-`;
   - list items in the order given (not sorted, so a URL's order survives a round trip);
   - no empty filters, no `sort=id`, and no reaction list holding all three values.

   `sameSearch` compares the two `searchParams` strings.
5. **`filterCount`** counts set filters: each of the nine filter parameters counts once. Tags and sort don't count.
   **`describeFilters`** builds the summary line. Every part is a short phrase:
   - Rating: `Rating 4+`, `Rating 2–4`, `Rating 4`, `Unrated`, `Rating 4+ or unrated`, or `Rating: 1, 4` for Custom.
   - Reaction: `Liked`, `Liked or no reaction`.
   - Type: `Images`, `Videos`, `.gif`, `Images · .gif`.
   - Source: `Local only`, `Hydrus only`.
   - Name: `Name contains "cat"`.
   - Counters: `Picks 5+`, `Views 0–3`.
   - Sort: `Sorted by picks`, `Newest first`.

   The parts are joined with ` · `.
6. **URL helpers (`gridURL.ts`):**
   - `GRID_PARAMS` gains the ten new parameter names. `gridSearch`, `detailHref` and `backHref` need no other change.
   - `searchHref(url, search: MediaSearch)`: replaces every search parameter (tags, filters, sort) with
     `searchParams(search)`, removes `offset`, and keeps the rest (`count`).
   - **New `withoutParam(url, name)`** builds the "Remove this filter" link. It also drops `offset`.
   - `/media/+page.svelte`'s `pageHref` keeps working, since it copies the whole URL.
7. **The page holds three writable `$derived` values, not one object.**
   - Spec 03 showed that `bind:value` accepts a writable `$derived` (progress.md, task 6). But binding
     `draft.tags` would mutate a property of a plain object returned by `$derived`, which isn't reactive.
   - So `+page.svelte` keeps three: `draftTags = $derived(data.search.tags)`, `draftFilters = $derived(data.search.filters)`
     and `draftSort = $derived(data.search.sort)`.
   - They're combined into a `MediaSearch` when submitting and for `sameSearch`.
   - **`SearchFilters` never mutates `filters` in place.** Each change assigns a new object
     (`filters = { ...filters, rating }`), so the binding fires.
8. **Invalid input** (spec, "Invalid input"):
   - Each range field keeps its own text state. The draft only changes when the input is valid.
   - The component works out `invalid` as a `$derived` over its field states, and writes it to the bindable prop
     with an `$effect`.
   - `/media` passes `blocked={filtersInvalid ? 'Fix the filters first.' : undefined}` to `TagSearch`.
   - Reset filters clears both the draft and the field states.
9. **Field state is reset from the draft when the draft is replaced from outside** (navigation, Reset).
   - The component remembers the last `filters` object it wrote. If the bound `filters` is a different object, it
     re-reads every field from it.
   - This is the same idea as the page's `$derived` draft, one level down. It stops a half-typed counter from
     surviving a Back navigation.
10. **The `<dialog>` and inline shells:**
    - The body is one `{#snippet body()}`. Drawer mode renders `<dialog bind:this onclose>{@render body()}</dialog>`;
      inline mode renders `<section aria-labelledby>{@render body()}</section>`.
    - An `$effect` on `open` calls `showModal()` / `close()`, and the dialog's `close` event sets `open = false`
      (Escape included).
    - Focus returns to the Filters button on its own: `showModal` remembers the opener, as long as the page's button
      opened it. The page owns the button, so the component doesn't need a reference to it.
    - Clicking the backdrop closes the panel. That's a click on the `<dialog>` element itself, outside its content box.
11. **Slide-in motion:** CSS only. `dialog[open]` animates `translate` from `100%` with `@starting-style`, plus
    `transition-behavior: allow-discrete` for closing. Off under `prefers-reduced-motion`. No Svelte transitions,
    because `showModal`'s top layer and Svelte's `transition:` don't mix well.
12. **Hydrus flag:**
    - `+page.ts` calls `api.status.getStatus()` alongside `listMedia` with `Promise.allSettled`. A failure gives
      `hydrus: undefined`, never an error page.
    - The page passes `hydrus={status?.hydrus != null || search.filters.fileSource !== undefined}`.
    - It also passes `hydrusOffline={status?.hydrus?.online === false}`, for the section's note. That's one more prop
      than the spec lists, kept optional.
    - `/status` answers before the database is ready, so it never adds a `503` wait.
13. **Load and errors (`+page.ts`):**
    - `parseSearch` first. With any errors, the load returns `{ items: [], total: 0, search, errors }` and makes no
      request, as spec 03 did for `tags`.
    - Otherwise `listMedia({ offset, count, ...searchParams(search) })`. `Query` takes string values, so
      `searchParams` returns a `Record<string, string>`.
    - The past-the-end redirect is unchanged.
    - The `tagsError` field is replaced by `errors`. The bad-URL notice lists each error with its "Remove this filter"
      link (`withoutParam`) and keeps "Clear search" (`searchHref(url, emptySearch)`).
14. **`TagSearch` changes** (spec, "The `/media` page"): `applied?: TagQuery` becomes `dirty?: boolean`, and
    `blocked?: string` is added.
    - When `blocked` is set, `submit()` returns early, the button is `aria-disabled` (still focusable, so the note is
      read), and the message shows in the existing message line.
    - Its tests that used `applied` switch to `dirty`.
15. **Section ids** are `'sort' | 'rating' | 'reaction' | 'type' | 'source' | 'name' | 'counters'`, exported as
    `Section` and `ALL_SECTIONS`. A hidden section's filters are left alone: hiding isn't clearing.
16. **End-to-end checks use the Playwright MCP tools**, as in specs 02 and 03. The repo has no Playwright suite. Every
    check only reads data, so they run against the live API in single-user mode. Follow the memory note on weak PINs:
    none are needed here, since nothing logs in.

## Styling

Full styling, using the hybrid approach: no new global variables unless one is clearly shared. Component styles go in
`<style>` with CSS nesting.

- **Filters button:** on the search bar's row, after the box. Styled as a secondary button: white, a `--periwinkle`
  border, `--navy` text and a filter glyph. The badge is a small `--sea-blue` pill with white tabular numbers. Hover
  and focus match the Search button's transition (`125ms ease-in-out`).
- **Drawer:**
  - Right-aligned, full height, `min(22rem, 100vw)` wide, `--nimbus` background, a left border in `--periwinkle`, and
    a soft shadow.
  - The backdrop is `color-mix(in srgb, var(--navy) 25%, transparent)`.
  - The header holds the title and a round × close button. The body scrolls. The footer is sticky, with Reset filters
    (text button) on the left and Apply (primary, `--sea-blue`) on the right.
  - Below 640px the drawer fills the screen.
- **Sections:**
  - Each `fieldset` has no border, with a thin `--periwinkle` rule between sections. Legends use the label style
    (small caps weight, `--navy` at 80%).
  - The segmented controls are joined pill buttons over visually hidden radios. The checked one is `--sea-blue` with
    white text.
  - Selects and number inputs match the search box: white, 1px `--periwinkle` border, 6px radius, and a `--sea-blue`
    focus ring.
  - Counters is a `<details>` with a styled `<summary>`.
  - Hint text is small and muted. Errors are `--rose`, and the invalid field gets a `--rose` border.
  - "Custom" values show as a muted chip with a Change text button.
- **Inline mode:** the same sections without the drawer chrome. It's a card with a `--periwinkle` border and 6px
  radius. Above `--medium`, the sections flow in two columns (CSS grid, `auto-fill`, `minmax(16rem, 1fr)`).
- **Summary line:** small, muted text under the bar, as a text button (underline on hover) that opens the panel. Its
  parts are separated by ` · `.
- **The blocked note** reuses `TagSearch`'s message line in `--rose`.

## Tasks

Do these in order. Run `npm run check`, `npm test` and `npm run lint` at the end of each task.

### 1. `mediaSearch.ts`
- Types (`MediaSearch`, `MediaFilters`, `RangeItem`, `MediaSort`, `Extension`, `SearchError`, `Section`), an
  `emptySearch`, and decisions 2 to 5: `parseSearch`, `searchParams`, `sameSearch`, `filterCount`, `describeFilters`,
  `asSimpleRange`, `fromSimpleRange`, `toSavedQuery`.
- `mediaSearch.spec.ts`:
  - Every parameter's accepted forms and refusals (empty item, bad range, min above max, `rating=6`, `none` on picks,
    `isVideo=yes`, `extension=bmp`, `sort=random`), each with its message.
  - A repeated parameter is an error; an unknown one is ignored; `tags` errors appear in the same list.
  - `jpeg` becomes `jpg`; repeated list items are dropped.
  - `searchParams`: the fixed order; empty filters, `sort=id` and all three reactions are left out.
  - Round trips, including multi-range and `none` values.
  - `asSimpleRange` / `fromSimpleRange`: every mapping in the spec's Rating and Counters rules, and `null` for Custom.
  - `filterCount` and `describeFilters` for each section, Custom values and the sort.
  - `toSavedQuery` matches `SavedQuery`'s shape (tags as an array, the rest as strings).

### 2. URL helpers
- `gridURL.ts` (decision 6): `GRID_PARAMS`, `searchHref` taking a `MediaSearch`, and `withoutParam`.
- `gridURL.spec.ts`: update the `searchHref` tests to pass a `MediaSearch`. New cases:
  - filters and sort are written and replaced, and `count` is kept;
  - `withoutParam` drops one parameter and `offset`;
  - `detailHref` and `backHref` carry a filter and a sort.

### 3. `TagSearch` changes
- Decision 14: `dirty` and `blocked`.
- `TagSearch.svelte.spec.ts`:
  - The two `applied` tests become `dirty` tests.
  - New: with `blocked`, the button and Enter-in-empty don't call `onsubmit`, the message shows, and chips can still
    be added.

### 4. `SearchFilters.svelte` behaviour
- In `src/lib/components/search/`: the props from the spec, plus `hydrusOffline` (decision 12).
- The sections, the Custom display with Change, the Type narrowing, invalid input (decision 8), field resets
  (decision 9), Reset filters, and both shells (decision 10).
- Minimal styles in this task; task 5 does the look.
- `SearchFilters.svelte.spec.ts`:
  - Each section writes the right filter, by checking the bound value after an interaction.
  - Rating From/To/Unrated and counter Min/Max mappings (a few cases; the rest are unit-tested in task 1).
  - Custom shown for `rating: [1, 4]`, and Change replaces it.
  - Choosing Videos resets a `gif` extension to Any and lists only `mp4 webm`.
  - Max below Min: the error shows, `invalid` is `true`, Apply is disabled, and the draft keeps its last valid value.
    Fixing it clears all three.
  - Reset filters clears filters and sort and doesn't call `onapply`.
  - `sections` hides sections without clearing their filters.
  - The Source section is hidden when `hydrus` is false, and shows the offline note when `hydrusOffline`.
  - Drawer mode: `open` opens the dialog, Escape closes it and sets `open` to false, and Apply calls `onapply` and
    closes it.
  - Inline mode renders no `<dialog>`, and Apply calls `onapply`.
  - Replacing the bound `filters` from outside resets a half-typed field.

### 5. Styling
- The styles from "Styling", in `SearchFilters.svelte`, `TagSearch.svelte` (the blocked note) and the `/media` page.
- Checked by eye in task 8: wide and narrow drawers, inline mode, keyboard focus, `prefers-reduced-motion`.

### 6. The `/media` page
- `+page.ts`: decisions 12 and 13. Return `search`, `errors` and `hydrus`.
- `+page.svelte`:
  - The three drafts (decision 7), with `dirty` and `filtersInvalid`.
  - The Filters button with its badge, and `SearchFilters` in drawer mode with `bind:open`.
  - The summary line under the bar.
  - `TagSearch` gets `dirty` and `blocked`. Both submits call one `search()` that builds the `MediaSearch` and
    `goto(searchHref(page.url, search), { reset: false, refreshAll: true })`.
  - The bad-URL notice lists every error with Remove this filter and keeps Clear search.
  - The no-results hint becomes "Try removing a tag or a filter."
- `/media/[id]` needs no change: `backHref` goes through `GRID_PARAMS`.

### 7. Clean-up
- Remove `tagsError` and anything else left unused by decision 13.
- Check that no other page builds `/media` links by hand.

### 8. Verification
1. `npm run check`, `npm test` and `npm run lint` pass.
2. Live API in single-user mode (`npm run api`, then `npm run dev`), checked with the Playwright MCP tools:
   - **Filters:** rating, reaction, type, file type, name and a counter each change the grid. `total` matches
     `GET /media` with the same parameters. Note the numbers in `progress.md`.
   - **Combined:** tags plus filters plus sort; a new search from page 2 starts at page 1 and keeps the filters.
   - **Sort:** `rating` puts unrated last; `newest` reverses the default order.
   - **Draft:** editing in the panel and closing it shows the dot and changes nothing. Search in the bar then runs it.
   - **Invalid:** Max below Min disables Apply and the bar's Search, with the note.
   - **History:** Back to grid and browser Back keep the whole search, and the panel shows it.
   - **Bad URL:** `?rating=7` shows the error and makes no `/media` request; Remove this filter fixes it.
     `?rating=1,4` shows Custom.
   - **Source:** with the Hydrus connection, the Source section shows. If Hydrus can be stopped, the offline note
     shows. Optional: Hydrus isn't stopped just for this.
   - **Keyboard only:** open the panel, set filters, Apply, and focus returns to the Filters button.
   - **Inline mode:** checked in the component tests only; no page uses it yet.
   - **Styling:** screenshots at 1280 px and 375 px, with the drawer open, a Custom value, an error and the summary
     line.
3. Read only: nothing here changes data.

## Risks and notes

- **The `<dialog>` top layer and Vitest browser mode:** `showModal()` works in Chromium. Focus return can be flaky in
  tests, so the focus-return check lives in task 8, not in a component test.
- **`@starting-style`** needs a recent Chromium, which the Playwright browser is. Older browsers just skip the
  animation.
- **Two parsers for one URL.** `mediaSearch.ts` copies the API's rules. If they drift, the API's `400` still reaches
  the error page through `rethrowForLoad`, as in spec 03. Task 1's tests pin the messages, so a drift shows up when
  mimi-api changes.
- **`fileSource=hydrus` while Hydrus is offline** finds nothing (spec 22). That's correct, and the section's note says
  why.
- **`refreshAll` on every search** re-runs the layout's `GET /user`, as noted in spec 03. It's unchanged here, and is
  still worth a look in the network log.
- **`isVideo=true&extension=jpg` from a URL** is valid to the API (it finds nothing). The Type section shows the kind,
  and lists `jpg` in the file type select as the current value even though it doesn't fit, so the URL is never
  rewritten quietly.
