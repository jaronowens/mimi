> Drafted by Claude (2026-12-19) from [the search bar idea](../ideas/search-bar.md), the "Out of scope" section of
> [spec 03](../03-tag-search/spec.md), and a planning discussion. Status: draft; all questions
> answered (2026-12-19), see the end.

Spec 03 added a tag search bar to `/media` and set up the model: the URL holds the search that was run, and the bar
edits a draft. `GET /media` takes many more parameters than `tags`: rating, reaction, file type, file source, the
counters, and a sort. This spec adds an **Advanced Search** panel that slides out next to the grid and edits them, on
the same model.

## Core model

**One search is tags, filters and a sort, all held in the URL. The panel edits the same draft as the tag bar.**

Spec 03's draft was a `TagQuery`. This spec widens it to a whole search:

```ts
type MediaSearch = {
	tags: TagQuery;
	filters: MediaFilters;
	sort: MediaSort; // 'id' when not given
};
```

- The tag bar edits `draft.tags`; the panel edits `draft.filters` and `draft.sort`. Neither fetches anything.
- **Search** (the bar's button, or Enter in its empty input) and **Apply** (the panel's button) do the same thing: write
  the whole draft into the URL and navigate, starting from page one. The `/media` load reads the URL and passes it to
  `GET /media`.
- When the URL changes for any other reason (Back, the Pager, a pasted link), the whole draft is reset from the URL.
- The "unsaved search" dot spec 03 put on the Search button now compares the whole draft with the URL's search, so an
  edit in the panel shows on the bar too.

**What belongs in the search.** A parameter belongs if a saved search's `query` can hold it (`POST /search`) and it
means something to a person browsing. So `offset`, `count`, `include` and `apps` stay out: they are request options,
not part of what is being looked for. A nice result: saving a search later is sending `toSavedQuery(search)` as it is.

| `GET /media` parameter | In this spec? |
| ---------------------- | ------------- |
| `tags` | Yes (spec 03's bar) |
| `rating`, `reaction` | Yes |
| `isVideo`, `extension` | Yes, as "Type" |
| `fileSource` | Yes, only while a Hydrus connection exists |
| `name` | Yes |
| `picks`, `views`, `chances` | Yes, under "Counters", collapsed by default |
| `sort` | Yes |
| `domain` | No: domain names aren't available to every user (see "Left out") |
| `hash` | No: a lookup of one item, not a filter |
| `offset`, `count`, `include`, `apps` | No: request options |

**The components know nothing about routes**, as in spec 03. `SearchFilters` takes the draft's filters and sort as
bindable values and a list of sections to show. `/media` connects it to the URL; the tag ranker (spec 05) will connect
it to `GET /rank/matchup`, which ignores `sort` and never picks videos, so it hides those sections.

## The search model (`src/lib/mediaSearch.ts`)

Pure functions, no UI, mirroring the API's parser (`../mimi-api/util/queryParams.ts`) so that anything the panel builds
is valid and anything the API accepts can be shown. `tagQuery.ts` keeps the tag part.

```ts
type RangeItem = { min: number; max: number | null } | 'none'; // as the API's entity/mediaSearch.ts

type MediaFilters = {
	rating?: RangeItem[];              // 0–5; 'none' is unrated
	reaction?: ('like' | 'dislike' | 'none')[];
	isVideo?: boolean;
	extension?: Extension;             // jpg, png, webp, gif, mp4, webm (jpeg is read as jpg)
	fileSource?: 'local' | 'hydrus';
	name?: string;
	picks?: RangeItem[];               // no 'none', no upper limit
	views?: RangeItem[];
	chances?: RangeItem[];
};

type MediaSort = 'id' | 'newest' | 'rating' | 'picks' | 'views' | 'chances' | 'rank';
```

- **`parseSearch(params)`**: the URL's parameters to a `MediaSearch`, plus a list of errors, one per parameter that
  doesn't parse (`{ param: 'rating', message: 'rating: 6 is above the maximum of 5' }`). A parameter with an error is
  left out of the value. Rules as in the API: comma lists with no empty items, `N`, `N-M` and `N-` ranges with the
  minimum not above the maximum, `none` only for `rating`, `rating` at most 5, `isVideo` only `true` or `false`, known
  extensions only. Repeated items are dropped.
- **`searchParams(search)`**: a `MediaSearch` to URL parameters, in a fixed order (`tags`, then the filters in the
  order of the table above, then `sort`). Empty filters and `sort=id` are left out, so the URL stays short and the same
  search always has the same URL.
- **`sameSearch(a, b)`**: for the "unsaved search" dot. Compares the serialized forms, so `rating=4,5` and `rating=5,4`
  are not the same (they're shown in the order given), but `jpeg` and `jpg` are.
- **`filterCount(filters)`**: how many filters are set, for the badge on the Filters button. A sort other than the
  default doesn't count.
- **`describeFilters(filters, sort)`**: the short summary line ("Rating 4+ · Liked · Images · by picks").
- **`toSavedQuery(search)`**: the `SavedQuery` from `@mimi/api-types`. Not used yet; here so saved searches can be
  added without touching the model.

`gridURL.ts`: `GRID_PARAMS` gains every parameter above, so the Pager, the detail page's back link and `backHref`
keep the whole search without other changes. `searchHref` takes a `MediaSearch` instead of a `TagQuery`, and still
removes `offset` and keeps `count`.

## The panel (`src/lib/components/search/SearchFilters.svelte`)

Props:
- `filters: MediaFilters` (bindable), `sort: MediaSort` (bindable): the draft.
- `onapply: () => void`: the same submit as the bar's Search.
- `sections?: Section[]`: which sections to show, in order. Defaults to all.
- `hydrus: boolean`: whether to show the Source section (see "File source").
- `inline?: boolean` (default `false`): show the sections directly on the page instead of in a slide-out.
- `open?: boolean` (bindable, drawer mode only): whether the slide-out is open.
- `invalid?: boolean` (bindable, read only for the page): `true` while any field holds input that can't become a
  filter (a minimum above its maximum). See "Invalid input".

The sections and the footer are the same in both modes; only the shell around them changes. The component renders
one body snippet, either inside a `<dialog>` (drawer) or inside a plain `<section>` (inline).

### Inline mode

- The sections show where the component is placed, always open, with the same heading and footer.
- No dialog, no focus trap, nothing to close: Escape does nothing, and there's no Filters button (the page that places
  it doesn't need one).
- Apply still submits the draft; nothing runs until it (or the page's own submit) is pressed. Reset filters works the
  same.
- Narrow screens: the sections stack in one column. The page decides the width.
- Intended for pages where the filters are the main control, such as the tag ranker's pool picker (spec 05).

### Opening and closing (drawer mode)

- A **Filters** button sits at the end of the search bar's row, with a badge showing `filterCount` of the *applied*
  search when it's above 0. It opens the panel.
- The panel slides in from the right on wide screens (about 22rem wide, over the grid, not pushing it), and covers the
  screen on narrow ones (below 640px). It's a modal dialog (`<dialog>` with `showModal()`): focus moves into it,
  Escape closes it, and focus returns to the Filters button.
- **Closing doesn't discard the draft.** Edits stay, and the dot on the Search button shows the search hasn't been run.
  Search in the bar runs them as well.
- Footer: **Apply** (submits and closes), and **Reset filters** (clears `filters` and `sort` in the draft, not the
  tags; doesn't submit).

### Sections

**Sort.** A select: Default (oldest first), Newest first, Rating, Picks, Views, Chances, Rank score. A note under
Rating: "Unrated last". Under Rank score: "From your tag comparisons. Without any, the order is the default." The API
sorts everything but `id` highest first; see "Left out" for ascending sorts.

**Rating.** Two selects, **From** and **To** (Any, 0 to 5 stars), and an **Unrated** checkbox.
- From 3, To Any → `3-`; From 2, To 4 → `2-4`; From 4, To 4 → `4`; From Any, To 2 → `0-2`. From above To is
  invalid input.
- Unrated adds `none` to the list: From 4 with Unrated → `4-,none`. Unrated alone → `none`.
- Both Any and Unrated unchecked → no filter.
- A URL value the two selects can't show (more than one range, such as `1,4` or `0-1,4-`) is shown as text ("Custom:
  1, 4") with a **Change** button that replaces it with the selects, set to Any. It's never rewritten quietly.

**Reaction.** Three checkboxes: Liked, Disliked, No reaction (`like`, `dislike`, `none`). None checked, or all three,
means no filter (all three are written as no filter).

**Type.** A segmented control, Any / Images / Videos (`isVideo` unset, `false`, `true`), and a **File type** select:
Any, then the extensions that fit the chosen kind (all six for Any; `jpg png webp gif` for Images; `mp4 webm` for
Videos). Choosing a kind that rules out the selected extension resets the extension to Any. GIFs count as images: the
API has no "animation" yet (see "Left out").

**File source.** Any / Local / Hydrus (`fileSource`). Shown only when `hydrus` is true, that is when `GET /status`
answers with a `hydrus` object (a connection is saved, online or not). While Hydrus is offline the section stays, with
a note: "Hydrus is offline, so Hydrus items are hidden." A URL with `fileSource` while there's no connection shows the
section anyway, so the filter can be seen and removed.

**File name.** A text input (`name`): "Part of the file name". Trimmed; empty means no filter. A note that loaned items
are named by their hash.

**Counters** (collapsed by default, opened automatically when one is set). For each of Picks, Views and Chances, **Min**
and **Max** number inputs (whole numbers, 0 or more): Min 5 → `5-`; Min 5, Max 10 → `5-10`; Max 3 → `0-3`. Max below
Min is invalid input. A multi-range URL value is shown as Custom, as for Rating.

### Invalid input

**An invalid draft never runs.** While a field holds input that can't become a filter (a Rating From above To, or a
counter's Max below its Min):
- The field shows its error, linked with `aria-describedby`, and the draft keeps that filter's last valid value.
- `invalid` is `true`. Apply is disabled, and so is the bar's Search (button and Enter), with a note under the bar:
  "Fix the filters first." The page passes this to `TagSearch` (see "The `/media` page").
- Fixing the field, or Reset filters, clears it.

### Accessibility

Each section is a `fieldset` with a `legend`. The segmented controls are radio groups. Errors are linked to their
field with `aria-describedby`. The panel has `aria-labelledby` pointing at its heading ("Filters and sort").

## The `/media` page

- **Load (`+page.ts`)**: `parseSearch(url.searchParams)`, then `GET /media` with the search, `offset` and `count`. It
  also asks `GET /status` (in parallel) for the `hydrus` flag, which the layout doesn't fetch today. If `/status`
  fails, the Source section is hidden unless the URL has `fileSource`; the page still loads.
- **Bad parameters in the URL**: as with spec 03's bad `tags`, the page shows "This search can't be run" with each
  error, and makes no request. Each error has a **Remove this filter** link (the URL without that parameter), and the
  notice keeps the **Clear search** link (no search parameters at all).
- **Summary line**: when the applied search has filters or a sort, a line under the bar describes it
  (`describeFilters`), for example "Rating 4+ · Liked · Images · Sorted by picks". Clicking it opens the panel. It
  describes the applied search, not the draft.
- **No results**: "No media matches this search", with the hint changed to fit: "Try removing a tag or a filter."
- **Page `+page.svelte`**: the draft becomes `$derived(data.search)`, a `MediaSearch`. `TagSearch` binds
  `draft.tags`; `SearchFilters` binds `draft.filters` and `draft.sort`. Both submit with
  `goto(searchHref(page.url, draft), { reset: false, refreshAll: true })`.
- **`TagSearch`** keeps its `TagQuery` props, with two changes to the spec 03 component:
  - Its `applied` prop (for the dot) is replaced by a `dirty: boolean`, so the page decides what counts as unsaved
    (`!sameSearch(draft, data.search)`).
  - A new `blocked?: string`: when set, Search (button and Enter in an empty input) does nothing and the message shows
    under the bar. Chips can still be edited. `/media` passes "Fix the filters first." while the panel is `invalid`.

## Worked example

The user wants their best-liked images from the last batch, most-picked first, without tagging anything new.

1. On `/media` they click **Filters**. The panel slides in.
2. Rating: From 4, To Any. Reaction: Liked. Type: Images. Sort: Picks. The Search button's dot appears; nothing is
   fetched.
3. They press **Apply**. The page goes to `/media?rating=4-&reaction=like&isVideo=false&sort=picks`, and the load calls
   `GET /media?offset=0&count=100&rating=4-&reaction=like&isVideo=false&sort=picks`. The panel closes. The Filters
   badge says 3, and the summary line says "Rating 4+ · Liked · Images · Sorted by picks".
4. They type `elf` in the bar and press Search. The URL keeps the filters and adds `tags=["elf"]`; the grid starts from
   page one.
5. They page to page 2, open an item, and use "Back to grid": the link carried every parameter, so they're back on page
   2 of the same search.
6. They paste a link from a note, `/media?rating=1,4`. The panel shows Rating as "Custom: 1, 4". They press Change,
   set From 1, To 4, and Apply: the URL becomes `rating=1-4`.
7. They edit the URL by hand to `rating=7`. The page shows "This search can't be run: rating: 7 is above the maximum of
   5", with Remove this filter. No request is made.
8. Later, the tag ranker (spec 05) shows `SearchFilters` inline, with `sections={['rating', 'reaction', 'source',
   'name', 'counters']}` (no Sort, no Type, since matchups are images only), and sends the filters to
   `GET /rank/matchup`.

## Testing

- **Unit (Vitest), `mediaSearch.ts`**: every parameter's parse and refusal, matching the API's messages where it
  helps; `searchParams` order and leaving out empty filters and `sort=id`; round trips, including multi-range values;
  `jpeg` read as `jpg`; repeated items dropped; `filterCount`; `describeFilters` for each section and for Custom
  values.
- **Unit, `gridURL.ts`**: the new parameters are kept by `gridSearch`, `detailHref` and `backHref`; `searchHref`
  writes a whole search and drops `offset`.
- **Component (Vitest browser mode), `SearchFilters`**: each section writes the right filter; the rating and counter
  mappings above; Custom shown for multi-range values and replaced by Change; Type narrowing the extension list and
  resetting it; Max below Min blocks Apply; Reset filters leaves tags alone; `sections` hides sections; Escape closes
  and returns focus; `inline` renders the same sections without a `<dialog>`, and Apply still submits.
- **End-to-end (Playwright)**, against the live API, read only:
  - Applying filters changes the URL and the grid, and `total` matches `GET /media` with the same parameters.
  - Tags and filters combine; a new search from page 2 starts at page 1 and keeps the filters.
  - Back to grid and browser Back keep the whole search, and the panel shows it.
  - A bad parameter shows the error and makes no request; Remove this filter fixes it.
  - Closing the panel keeps the draft and shows the dot.

## Acceptance criteria

- `/media` has a Filters button that opens the panel; Apply runs the search, and the URL alone reproduces it.
- Every filter in the table above can be set, shown and cleared, and any value the API accepts in the URL is shown
  without being rewritten.
- Search and Apply run the same draft; editing either part shows the unsaved dot.
- Paging, the detail page's back link and browser Back keep tags, filters and sort.
- `SearchFilters` has no imports from `$app/*` or `src/routes`, `sections` can hide any section, and `inline` shows it
  on the page without the slide-out.
- `npm test`, `npm run check` and `npm run lint` pass.

## Left out

These need mimi-api changes first, and belong in a mimi-api spec of their own (as spec 21 was for spec 03). Spec 04
adds controls for each once the API has it.

- **Animations.** `extension` takes one value, and `isVideo=false` includes GIFs, so "Images / Animations / Videos"
  can't be asked for. Needs `extension` as a comma list (`gif,webp`) or an `isAnimated` field. Animated WebP makes
  the second the more accurate, and the harder.
- **Ascending sorts.** Every sort but `id` is highest first. A `reverse=true` like `GET /rank/tags` has would do.
- **Pick rate sort.** `picks ÷ chances`, the reason `chances` exists (mimi-api spec 14). Needs a rule for items with
  few chances.
- **Rank score filter.** "Score above 0", for "what the model thinks I'll like". The tag ranker will want it too.
- **Random sort.** Needs a seed in the URL so paging doesn't reshuffle.
- **Untagged media.** No tag query can say "has no tags".
- **Domain filter.** Domain names only come from `GET /hydrus/services`, which is for the linked user only (`403`
  otherwise) and calls Hydrus live. Needs names readable by every user.
- **Saving a search** (`POST /search`) and running saved ones. `toSavedQuery` is ready for it.
- **Showing the sorted value on each thumbnail** (the rating, picks or rank score), which needs `include=user,rank`.
  See question 3; it fits a later "grid display options" change.

## Questions and answers (all answered 2026-12-19)

1. ~~**Sort: through the draft, or at once?**~~ **Answered (2026-12-19):** through the draft, like everything else.
   There's one rule ("nothing runs until Search or Apply"), and the unsaved dot always tells the truth.
2. ~~**Where does Sort live?**~~ **Answered (2026-12-19):** in the panel only, shown in the summary line when it isn't
   the default. A select that's always visible can be added if sorting turns out to be used far more than filters.
3. ~~**Show the sorted value on thumbnails?**~~ **Answered (2026-12-19):** not in this spec. It changes `MediaThumb` and
   the grid, and fits a later "grid display options" change. Noted under "Left out".
4. ~~**Which mimi-api gaps first, and before or after spec 04?**~~ **Answered (2026-12-19):** build spec 04 now on
   what the API has. Then one mimi-api spec for **ascending sorts** and **pick rate sort**, with the **rank score
   filter** joining it if spec 05 is next. Animations, random sort, untagged media and domains can wait.
5. ~~**Summary line or chips for active filters?**~~ **Answered (2026-12-19):** a plain summary line of the applied
   search, which opens the panel. Removable chips would only change the draft, which is odd for something that looks
   applied.
6. ~~**Panel on wide screens: overlay or push?**~~ **Answered (2026-12-19):** overlay, since nothing updates until
   Apply anyway.
7. ~~**Showing the panel directly on a page.**~~ **Answered (2026-12-19):** an `inline` prop shows the sections on the
   page with no slide-out. Drawer mode stays a `<dialog>`: the component renders one body and wraps it in either a
   `<dialog>` or a plain `<section>`. See "Inline mode".
