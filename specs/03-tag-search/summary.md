# Summary: 03-tag-search

Implements [spec.md](./spec.md) by following [implementation.md](./implementation.md). Progress, times and tokens are
in [progress.md](./progress.md). Built on mimi-api's tag suggestions (spec 21, commit `4bd70f6` on its
`tag-suggestions` branch).

## What was built

- **`src/lib/tagQuery.ts`:** the tag query model, with normalization and term refusals that copy mimi-api's, plus
  ` | ` OR groups, URL parsing (with error messages) and serializing.
- **`src/lib/api/tags.ts`:** `suggestTags`, `getTag` and `listNamespaces`, as `api.tags`.
- **`src/lib/tagSuggest.ts`:**
  - `mergeSuggestions`: the API's tags, then `ns:*` and `*:sub` wildcards, with up to 3 places kept for wildcards.
  - `createTagSource`: the default source. It caches the namespace list and unknown-tag answers, and never marks a
    term unknown because a request failed.
- **`src/lib/gridURL.ts`:** `searchHref` (a new search drops `offset`), `detailHref` and `backHref`. `from` now carries
  the whole grid search, and old numeric `from` links still work.
- **`src/lib/components/search/TagSearch.svelte`:** the reusable search bar. It has no `$app` or route imports.
  - **Chips:** negate by clicking, remove with ×, Backspace on an empty input removes the last one, and a duplicate
    pulses.
  - **Groups** are typed as `a | b`, and suggestions are for the part being typed.
  - **Suggestions:** debounced, with stale answers dropped. Arrow keys, Enter and Tab pick one, with the `-` kept.
  - **Warnings:** unknown tags get an amber warning.
  - **Limits:** at 100 terms the input is disabled with a note.
  - **Accessibility:** it follows the ARIA combobox pattern.
  - **Unsaved search:** a dot on the Search button when the chips differ from the URL's search.
- **`/media`:**
  - The search bar sits above the pager.
  - The load passes `tags` to `GET /media`.
  - A broken `tags` URL shows an error with "Clear search", and makes no request.
  - "No media matches this search" when a search finds nothing.
- **Styling:** two new variables in `styles.css` (`--rose`, `--amber`), and the full component design from the plan.

## Verification (live API, single-user mode, read only)

- Typing `el` shows the API's suggestions in order, with the match in bold. Enter adds a chip, and nothing reaches
  `/media` until Search.
- `["elf","creator:*"]` gave 50, `["elf","-creator:*"]` gave 8, and `[["elf","*:owler"]]` gave 70. Each matched
  `GET /media`'s `total` for the same `tags`.
- `owler` offers `*:owler` at `~12`; the real count is 12.
- Paging keeps the search (`101–200 of 2767` for `-elf`). A new search from page 2 starts at page 1.
- Details → "Back to grid" returns to page 2 of the same search. `/media/102?from=100` returns to `offset=100`.
- Browser Back restores both the results and the chips.
- `?tags=[` shows "This search can't be run" and "Clear search", with no request to `/media`.
- Keyboard only: Shift+Tab reaches a chip's ×, which shows a 2px focus outline. Enter removes the chip, and focus
  returns to the input.
- Screenshots at 1280 px and 375 px: chips wrap, the Search button becomes an icon, and the dropdown fits.

## Problems found and fixed

- **No room for wildcards.** The API answers 10 tags and the list holds 10, so `ns:*` and `*:sub` would never show.
  Up to 3 places are now kept for them.
- **False "unknown" warnings when `GET /namespaces` fails.** The first draft would have cached every namespace as
  unknown. A failed load now counts as "exists" and isn't cached.
- **Handler order.** `oninput` could read `text` before `bind:value` updated it. The handler now sets `text` from the
  event itself.
- **SvelteKit 3 differences:** read-only `page.url` and `searchParams` types; `goto` options renamed (`reset`,
  `refreshAll`).
- **Dropdown position** was offset by a guess at the message line's height. The box and the dropdown now share a
  positioned wrapper.
- **Chip spacing.** Markup whitespace put a space between `-` and the tag name. Chip labels are now built from a list
  of styled parts.
- **Test matchers:** `toHaveAttribute` takes no regex, and `toHaveTextContent` with a string compares the whole text.
  The affected assertions read the element directly.

## Known issues, not fixed

- **Namespace suggestion counts don't match tag counts.** `creator:*` shows 1,325, from `GET /namespaces`'
  `mediaCount`, which counts every media item, including unmounted ones. Tag suggestions count media with a file only
  (spec 21). Fixing it belongs in mimi-api: `GET /namespaces` could count media with a file, or gain an option to.
- **`.playwright-mcp` isn't in `.prettierignore`.** Verification runs leave files there that make `npm run lint` fail.
  Adding `/.playwright-mcp/` to `.prettierignore` would stop that.
- **The header navigation overflows at 375 px** (`+layout.svelte`, `.main-navigation`), so the page scrolls sideways
  on phones. This was already there, and is part of the layout styling in progress.
- **Not checked:** whether `refreshAll` also re-runs the layout's `GET /user` on each search. The plan expected it to.
  It's harmless, but worth a look in the network panel.
- **A one-term group from a URL** (`[["*:alfie"]]`) is kept as a group, so it round-trips unchanged, but its chip has
  no negate control. This is by design and rare.
