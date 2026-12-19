# Summary: 04-advanced-search

Implements [spec.md](./spec.md) by following [implementation.md](./implementation.md). Progress, times and tokens are
in [progress.md](./progress.md). Built on mimi-api spec 22 (`GET /status` reports `hydrus`, commit `e43f572`).

## What was built

- **`src/lib/mediaSearch.ts`:** the whole search (tags, filters, sort) as one model.
  - `parseSearch` copies mimi-api's parameter rules and messages. Each bad parameter gives its own error, and a
    repeated parameter is an error. Unknown parameters are ignored.
  - `searchParams` writes one canonical URL: a fixed order, with no empty filters, no `sort=id`, and no reaction list
    holding all three values.
  - Also `sameSearch`, `filterCount`, `describeFilters` (the summary line), `toSavedQuery` (ready for saved searches),
    and the `asSimpleRange` / `fromSimpleRange` helpers behind the panel's From/To and Min/Max fields.
- **`src/lib/gridURL.ts`:**
  - `GRID_PARAMS` covers every search parameter, so paging, "Back to grid" and browser Back keep the whole search.
  - `searchHref` takes a `MediaSearch`.
  - `withoutParam` builds the "Remove this filter" link.
- **`TagSearch`:** `applied` is replaced by `dirty`. The new `blocked` prop stops Search with a note while chips stay
  editable.
- **`src/lib/components/search/SearchFilters.svelte`:** the panel.
  - **Sections:** Sort, Rating (From/To/Unrated), Reaction, Type (kind plus a file type list that narrows to fit),
    File source (with the offline note), File name, and Counters (collapsed until one is set).
  - **Custom values:** a value the fields can't show appears as "Custom" with a Change button. It's never rewritten.
  - **Invalid input:** never reaches the draft, and sets `invalid`.
  - **Two shells:** a slide-out `<dialog>` with a CSS-only slide-in (off under reduced motion), or `inline` on the
    page.
  - **`sections`:** chooses and orders the sections. Hiding one doesn't clear its filter.
- **`/media`:**
  - **Load:** parses the whole search, and asks `/status` for the Hydrus flag in parallel. A failure there never breaks
    the page.
  - **Bad URLs:** list each error, with Remove this filter and Clear search links, and make no `/media` request.
  - **Search row:** a Filters button with a badge counting the applied filters, and a summary line under the bar that
    opens the panel.
  - **Drafts:** three writable `$derived` values (tags, filters, sort). Search and Apply run the same draft. The
    unsaved dot and the "Fix the filters first." block cover both.
- **Tests:** 43 new, including a test wrapper (`src/lib/test/SearchFiltersHarness.svelte`) that exposes the panel's
  bound values.

## Verification (live API, single-user mode, Hydrus online, read only)

- **The worked example:** Rating From 4, Liked, Images, sorted by Picks, then Apply.
  - The URL is `?rating=4-&reaction=like&isVideo=false&sort=picks`.
  - The page shows 104 items, the same total `GET /media` gives for those parameters.
  - Badge 3, summary "Rating 4+ · Liked · Images · Sorted by picks", and focus returns to the Filters button.
- **Combining:** a tag search from page 2 kept the filters and dropped `offset`.
- **Details:** the details link carried the whole search, and "Back to grid" returned to it.
- **Bad URL:** `?rating=7&reaction=like` showed "rating: 7 is above the maximum of 5". Remove this filter pointed at
  `?reaction=like`, and no `/media` request was made.
- **Custom value:** `?rating=1,4` showed "Custom: 1, 4".
- **Invalid input:** Picks Min 5 / Max 2 showed the error, disabled Apply, and blocked the bar's Search (the URL didn't
  change).
- **Applying a fix:** Max 8 then Apply gave `?rating=1%2C4&picks=5-8`, 1 item, the same as the API. Browser Back
  reset the summary, the Custom value and the half-filled Picks fields.
- **Source and sort:** `?fileSource=hydrus&sort=newest` gave 2,155 items with the newest first, the same as the API.
- **Keyboard:** Enter on Filters opens the panel with focus inside. Escape closes it and returns focus to the button.
- **Screenshots:** 1280 px and 375 px, with the drawer open and closed.

## Problems found and fixed

- **The drawer sat about 15 px off the left edge at 375 px.** `width: 100vw` counts the scrollbar, but the drawer is
  pinned to the right edge of the space without it. It now uses `100%`, which fits exactly (0–360 px at 375 px wide,
  heading at 20 px).
- **Telling the panel's own edits from a replacement.** The plan compared object identity, but a `$state` parent
  proxies what it's given, so identity never matches. The panel compares content (`sameFilters`) instead.
- **Snippet generics** aren't supported, so the segmented control is typed with strings.
- **Test tooling:** Playwright won't click an `aria-disabled` button or a visually hidden radio. The tests use Enter and
  the radio labels.

## Known issues, not fixed

- **The badge's `textContent` reads "3filters applied"** because Prettier wrapped the markup. Screen readers get "3
  filters applied", since the accessible name was checked. Only the raw text lacks the space.
- **`.playwright-mcp` isn't in `.prettierignore`** (also noted in spec 03). `npm run lint` fails while browser
  verification files are there. They were deleted after this session.
- **The header navigation still overflows at 375 px** (spec 03's known issue), so the page scrolls sideways on phones.
- **Not checked live:** the "Hydrus is offline" note, which needs Hydrus stopped, and inline mode, which no page uses
  yet. Both are covered by component tests.
- **Left for mimi-api** (spec, "Left out"): ascending sorts and a pick rate sort next, plus a rank score filter before
  the tag ranker.
