> Drafted by Claude (2026-12-19) from [the search bar idea](../ideas/search-bar.md) and a planning discussion. Status:
> draft; all questions answered (2026-12-19), see the end. Depends on a mimi-api change (tag suggestions with counts, see
> "Dependency: tag suggestions in mimi-api"), which is done first.

The `/media` grid shows every item, in `id` order, with no way to narrow it. `GET /media` already takes a `tags`
query that handles AND, OR groups, negation and namespace wildcards. This spec adds a tag search bar that writes that
query: chips for each term, autocomplete, and a Search button. The bar is a reusable component, because other pages
will take the same query: the tag ranker narrows its matchup pool with the `GET /media` filters (`GET /rank/matchup`),
and saved searches store the same `tags` array.

The other filters and sorts (rating, reaction, file type, `sort=rank` and so on) are a separate spec, 04 (Advanced
Search), built on the model this spec sets up. The tag ranker moves to spec 05.

## Core model

**The URL holds the query that was run; the search bar edits a draft.**

- The bar holds a **draft**: the chips on screen. Adding, removing or negating a chip changes only the draft. Nothing
  is fetched.
- **Search** (the button, or Enter in an empty input) writes the draft into the URL's `tags` param and navigates. The
  `/media` load function reads the URL and passes the query to `GET /media`. The bar never fetches media itself.
- When the URL changes for any other reason (Back, the Pager, a pasted link), the draft is reset to the URL's query.

Why the URL:
- Back, bookmarks, reloads and the Pager work without extra code. `pageHref` already keeps the URL's other params.
- Filtering in the browser isn't an option: paging happens on the server, so the browser only ever has one page.
- The query is the same `tags` array that `POST /search` stores and `GET /rank/matchup` takes, so other pages reuse it
  as is.

**The component knows nothing about routes.** `TagSearch` takes the draft as a bindable value and reports a submitted
query through a callback. `/media` connects it to the URL; the tag ranker will connect it to its matchup request.

## The tag query (`src/lib/tagQuery.ts`)

Pure functions, no UI. They mirror the API's own parser (`../mimi-api/util/queryParams.ts`, `parseTagQuery`) so that
anything the bar builds is valid, and anything the API accepts can be shown.

```ts
type TagTerm = { kind: 'tag' | 'namespace' | 'subtag'; name: string; negated: boolean };
type TagItem = TagTerm | TagTerm[]; // an array is an OR group
type TagQuery = TagItem[]; // ANDed
```

- **`parseTerm(text)`**: one term as typed. A leading `-` negates. The rest is normalized like a stored tag name:
  trimmed, whitespace collapsed, lowercased, whitespace around the first colon removed (so `Creator : Owler` is
  `creator:owler`). Then `ns:*` is a namespace term and `*:sub` a subtag term; anything else is an exact tag. It
  refuses, with a message, what the API refuses: an empty term, `--x`, `*`, `*:*`, `:*`, `*:x:*`, and a namespace
  containing `:`.
- **`parseItem(text)`**: one chip's worth of typed text. Text containing ` | ` (a bar with a space on each side) is an
  OR group: it is split there and each part goes through `parseTerm`; any refused part refuses the whole item.
  Repeated terms within a group are dropped, and a group left with one term becomes a plain term. A bar without spaces
  (`a|b`) is part of a tag name, since tag names may contain `|`.
- **`termText(term)`**: the inverse of `parseTerm`, as shown on a chip and written in the URL (`-creator:*`).
- **`parseQuery(param)`**: the URL's `tags` param (a JSON array) to a `TagQuery`, or an error. Rules as in the API: an
  array of strings and one-level arrays of strings; no empty groups; at most 100 terms in all.
- **`serializeQuery(query)`**: a `TagQuery` to the JSON string. An empty query serializes to nothing (the param is
  removed).
- **`sameQuery(a, b)`**, **`termCount(query)`**: for duplicate checks and the 100-term limit.

The API's normalization is the source of truth. The client copy exists so chips de-duplicate and so bad input is
caught while typing, not as a `400` after Search.

## The search bar (`src/lib/components/search/TagSearch.svelte`)

Props:
- `value: TagQuery` (bindable): the draft.
- `onsubmit: (query: TagQuery) => void`.
- `source: TagSource`: where suggestions come from (`suggest(text)`) and how unknown tags are checked
  (`exists(term)`). Passed in, so the component can be tested without the API and other pages can narrow it. (Drafted
  as a `suggest` function alone; the warning needs the second call. See implementation.md, decision 3.)
- `placeholder?`, `disabled?`.

Layout: one bordered box that looks like a text input, holding the chips and then the text input, with the Search
button at the end.

### Chips

- One chip per `TagItem`, in query order. Negated terms are styled differently (struck through or red, with the
  leading `-` shown). Namespace and subtag wildcards show their `*`.
- An OR group is one chip with its terms joined by `|`: `sfw | -nsfw`.
- Each chip has an **×** that removes it. Clicking a single term's text **negates** it (flips `negated`), with
  `aria-pressed` showing the state. Group chips have no negate toggle: the API has no "NOT (a OR b)", and rewriting
  the group as separate `-a` and `-b` chips would change the query behind the user's back.
- To edit a chip, remove it and type it again (Backspace on an empty input removes the last one). A group is edited
  the same way.
- **Backspace** in an empty input removes the last chip.
- Adding a term that is already in the query does nothing; the existing chip briefly highlights.
- A chip whose term matches no tag gets a warning style and a tooltip ("No tag `elf2` exists"). It still searches:
  this is a hint, not an error. Exact tags are checked with `GET /tags/:name` (`404` means unknown); namespace terms
  against the cached `GET /namespaces`; subtag terms aren't checked.

### Typing and keys

- Typing shows suggestions for the text so far (see "Autocomplete").
- **Enter** with text in the input: adds the highlighted suggestion if one is highlighted, otherwise the typed text, as
  a chip. With the input empty: submits.
- **Search button**: adds any text left in the input as a chip first, then submits. Typed text is never silently
  dropped.
- **Up / Down** move through suggestions; **Escape** closes them; **Tab** accepts the highlighted one.
- **OR groups** are typed with ` | ` between terms: `sfw | -nsfw`, then Enter, adds one group chip. While the input
  holds a ` | `, suggestions are for the text after the last one, and accepting a suggestion replaces that part of
  the input (keeping the earlier parts) instead of adding a chip. Enter with no suggestion highlighted adds the group.
- Text `parseItem` refuses is not added: the input shows the message and keeps the text.
- At 100 terms, the input is disabled with a note.

### Accessibility

The input follows the ARIA combobox pattern (`role="combobox"`, `aria-expanded`, `aria-controls` pointing at a
`role="listbox"`, `aria-activedescendant` for the highlighted option). Chip buttons have labels ("Remove elf",
"Negate elf").

## Autocomplete

### What's suggested

For the typed text (with any leading `-` set aside and put back on the chosen suggestion):

1. **Tags** that contain the text, best first: tags that start with it, then tags whose subtag starts with it (typing
   `owler` finds `creator:owler`), then the rest. Within each, by how many media have the tag, then by name. The
   server does this ordering.
2. **Namespace wildcards**: when the text matches a namespace (`crea`), `creator:*` with its `mediaCount` from
   `GET /namespaces`.
3. **Subtag wildcard**: when the text has no colon and some tag in a namespace has it as a subtag, `*:owler`.

Up to 10 suggestions. Each shows its name, a kind label for wildcards, and a media count when known. Requests are
debounced (150 ms), and an answer for older text is dropped.

```ts
type TagSuggestion = { term: TagTerm; count: number };
```

### Where suggestions come from

The default source (`src/lib/tagSuggest.ts`) combines two API calls:

- **Tags:** `GET /tags?search=<text>&count=10`, the new mimi-api route (see below), asked per keystroke (debounced).
  The server does the matching and ordering, so the client shows its answer in order.
- **Wildcards:** `GET /namespaces`, fetched once per session and matched locally, for `ns:*` suggestions with their
  `mediaCount`. The `*:sub` suggestion is offered when the tag answer includes a namespaced tag whose subtag equals the
  typed text.

Tag suggestions come first, then wildcards, up to 10 in all. The text sent is the typed text with any leading `-`
removed; wildcard syntax (`*`) is never sent to the route.

## Dependency: tag suggestions in mimi-api

Today `GET /tags` returns every tag name as a `string[]`, with no filter, no limit and no counts, and `GET /tags/:name`
gives one tag's count. Autocomplete needs counts to put the most-used tags first, and the full list grows with the
Hydrus mirror. So this spec is built on a new mimi-api feature, specified and implemented in mimi-api first (its own
spec there: [specs/21-tag-suggestions](../../../mimi-api/specs/21-tag-suggestions/spec.md), all questions answered).
What the front end needs from it:

- **`GET /tags?search=<text>&count=<n>`** answers `[{ name, count }]`.
- **Matching:** `text` is normalized like a tag name, then matched as a substring of the tag name, case-insensitively.
  Without `search`, `GET /tags` keeps today's behaviour (every name, as `string[]`). An empty `search` gets `400`, so
  the front end never sends one: no request while the box is blank or holds only `-`.
- **Order:** tags whose name starts with the text, then tags whose subtag (the part after the first colon) starts
  with it, then the rest. Within each, by `count` descending, then by name.
- **`count`:** default 10, at most 100. Malformed values get `400`, like other routes.
- **`count` in each result:** how many media items **with a file** have the tag (what `GET /media` can return), so
  the number matches what a search finds. Tags with a count of 0 aren't suggested.
- **`namespace`** combines with `search` (`?namespace=creator&search=ow`), so a page can narrow suggestions to one
  namespace.
- A new response type in `@mimi/api-types` (for example `TagSuggestion { name, count }`).
- The same authentication as the other `/tags` routes.

The route has to be a query on `GET /tags`, not a path like `/tags/suggest`: that path is already
`GET /tags/:tagName` for a tag named `suggest`.

## The `/media` page

- **Load (`+page.ts`)**: reads `tags` from the URL, parses it with `parseQuery`, and passes the serialized query to
  `listMedia` with `offset` and `count`. With no `tags`, nothing changes from today.
- **Bad `tags` in the URL** (hand-edited, or from an older version): the page shows the error above an empty grid, with
  a "Clear search" link. It does not quietly drop the filter and show everything.
- **Page (`+page.svelte`)**: `TagSearch` sits above the top Pager. Its `onsubmit` builds a new URL from the current
  one: sets (or removes) `tags`, **removes `offset`** (a new search starts at page one), keeps `count`, and calls
  `goto`. Searching with an unchanged query still reloads (it re-runs the search).
- **Results line**: with a tag query, the Pager's "x–y of total" is enough; with zero results, the grid shows "No media
  matches this search."
- **Detail page back link**: today the details link carries only `?from=<offset>`, so "Back to grid" loses the search.
  It changes to carry the grid's whole search string: `?from=<encoded "offset=100&tags=[...]">`. The detail page
  builds `/media?<from>`, keeping only the params the grid understands (`offset`, `count`, `tags`, and later spec 04's
  filters), so `from` can't send the user anywhere but `/media`.

## Worked example

The user wants images of elves by any artist in the `creator` namespace, that aren't marked nsfw.

1. On `/media`, they type `elf`. Suggestions show `elf (212)`, `elf ears (40)`, `character:elf_queen (3)`. Enter adds
   the highlighted `elf` chip. Nothing is fetched yet.
2. They type `-nsfw`. The suggestions are for `nsfw`; Enter adds `nsfw` back with its `-`, as a negated chip.
3. They type `crea`. Suggestions include `creator:*  namespace (1,204)`. Tab accepts it as a `creator:*` chip.
4. Draft: `["elf", "-nsfw", "creator:*"]`. They press Search.
5. The page navigates to `/media?tags=["elf","-nsfw","creator:*"]` (URL-encoded). The load parses it and calls
   `GET /media?offset=0&count=100&tags=...`. The grid shows the first 100 of 340, and the Pager says "1–100 of 340".
6. Next page: the Pager's link keeps `tags` and sets `offset=100`. The draft is reset from the URL, so it still
   shows the three chips.
7. They open item 812's details. The link is `/media/812?from=offset%3D100%26tags%3D...`. "Back to grid" returns to
   page two of the same search.
8. They click the `nsfw` chip's text to un-negate it and press Search: the URL changes to `tags=["elf","nsfw",
   "creator:*"]` with no `offset`, and the grid starts from page one.
9. Later, the tag ranker (spec 05) puts the same `TagSearch` above its matchup, with an `onsubmit` that serializes the
   query into `GET /rank/matchup?tags=...`.

## Testing

- **Unit (Vitest), `tagQuery.ts`**: `parseItem` splitting on ` | ` (not on a bare `|`), duplicates in a group, a one-term group; normalization cases matching the API's (`Creator : Owler`, double spaces,
  uppercase); every kind of term and its refusals; round-tripping `parseQuery` / `serializeQuery`, including OR groups;
  the 100-term limit; duplicates.
- **Unit, `tagSuggest.ts`** with a stubbed API: tags first then wildcards, the 10-item cap, the leading `-` stripped
  before sending and put back on the result, `*:sub` offered only when a matching namespaced tag came back.
- **Component (Vitest browser mode)**, `TagSearch` with a stub `suggest`: Enter adds a chip; Enter in an empty input
  submits; the Search button adds leftover text then submits; typing `a | b` adds one group chip, with suggestions for the last part; group chips have no negate toggle; Backspace removes the last chip; the negate toggle;
  refused input shows its message; arrow keys and Tab pick a suggestion; a stale suggestion answer is ignored.
- **End-to-end (Playwright)**, against the live API:
  - A tag search narrows the grid, and `total` matches `GET /media` with the same `tags`.
  - Paging keeps the search; a new search resets to page one.
  - Detail page → Back to grid returns to the same page of the same search.
  - Back / Forward move between searches and the chips follow.
  - A malformed `tags` URL shows the error and the "Clear search" link.
  - A negated term and a `ns:*` term each change the results as expected.

## Acceptance criteria

- `/media` has a tag search bar; searching updates the URL and the grid, and the URL alone reproduces the search.
- Chips can be added (typed or from suggestions), removed and negated; nothing is fetched until Search.
- Namespace (`ns:*`) and subtag (`*:sub`) wildcards can be typed and are suggested.
- OR groups in a URL are shown as one chip and survive a round trip unchanged.
- Paging, the detail page's back link, and browser Back all keep the search.
- `TagSearch` has no imports from `$app/*` or `src/routes`, so another page can use it.
- `npm test`, `npm run check` and `npm run lint` pass.

## Out of scope

- **Advanced Search (spec 04)**: rating, reaction, file type, file source, domain, the counters, `sort` (including
  `sort=rank`), in a slide-out panel. It adds params to the same URL. API gaps raised during planning (a pick-rate
  sort, a rank score filter, ascending sorts, random sort, finding untagged media, and image / animation / video
  needing more than one `extension`) belong there.
- **The tag ranker (spec 05)**, which reuses `TagSearch`.
- **Saving a search** (`POST /search`) and running saved searches. The query shape is ready for it.
- Searching by file name (`name`) from the same bar.
- A global search bar in the layout.

## Questions and answers (all answered 2026-12-19)

1. ~~**Autocomplete source.**~~ **Answered (2026-12-19):** add `GET /tags?search=<text>&count=<n>`, returning
   `[{ name, count }]`, to mimi-api first, and build this spec on it. No fallback that matches locally against the full
   tag list. Counts are what let suggestions put the most-used tags first. See "Dependency: tag suggestions in
   mimi-api".
2. ~~**Creating OR groups.**~~ **Answered (2026-12-19):** type the terms with ` | ` between them (`sfw | -nsfw`) and
   press Enter to add one group chip. Editing a group means removing it and retyping. A richer editor (dragging a chip
   onto another) can wait.
3. ~~**Negating a group.**~~ **Answered (2026-12-19):** group chips have no negate toggle. The API has no
   "NOT (a OR b)" (it equals `-a AND -b`), and the bar won't rewrite a group into separate chips behind the user's
   back.
4. ~~**Editing a chip.**~~ **Answered (2026-12-19):** clicking a chip's text negates it. To change a chip's text,
   remove it and retype it (Backspace on an empty input removes the last chip).
5. ~~**Unknown tags.**~~ **Answered (2026-12-19):** warn, and still search. A tag that doesn't exist yet is harmless
   to search for, and a saved search may name a tag that will exist later.
6. ~~**Bad `tags` in the URL.**~~ **Answered (2026-12-19):** show the error with a "Clear search" link, so a broken
   link never looks like a search that worked.
