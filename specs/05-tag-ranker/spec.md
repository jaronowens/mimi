> Drafted by Claude (2026-12-19) from the throwaway prototype (`../mimi-api/etc/tag-ranker.html`), mimi-api's
> [spec 15](../../../mimi-api/specs/15-tag-ranking/claude-spec.md) and `routes/rank.ts`, and a planning discussion
> (the ranker is a core feature, not an app). Status: all questions answered (2026-12-19); implemented 2026-12-19, see [summary.md](./summary.md).

mimi-api learns which tags a user likes from comparisons: it shows two images, the user picks one (or calls a draw),
and a skill-rating model updates an **affinity** per tag. Rank scores built from those affinities power
`sort=rank` on `/media`. Until now the only way to compare was a throwaway HTML page. This spec builds the comparison
screen into the front end, with a second page for looking after the model.

**The ranker is a core feature, not an app.** It writes data other features read (the `/rank` tables, and the core
`views`, `chances` and `picks` counters), so it's an ordinary route in the navigation, not something installed through
`/user/apps`. No app framework is built here.

## Core model

**The ranker has three parts, sorted by when you need them.**

| Part | What it holds | Where |
| ---- | ------------- | ----- |
| **Pool** | Which media the matchups come from | `/rank`, in the URL |
| **Comparison** | The pair, the answers, undo, the session tally | `/rank` |
| **Model** | Affinities, exclusions, rebuild, agreement with ratings, history | `/rank/model` |

The rule: what you need **while comparing** goes on `/rank`; what you look at or change **between sessions** goes on
`/rank/model`. Changing exclusions rebuilds every affinity, so it doesn't belong next to the pair.

## The pool: a media source

**A media source is a `GET /media` query.** That is already how `GET /rank/matchup` takes its pool (the `/media`
filters, plus `search=<saved search id>`), it fits in a URL, and the same value will later feed Session and Discover.

```ts
// src/lib/mediaSource.ts
type MediaSource = { kind: 'search'; search: MediaSearch }; // later: 'saved' and 'collection' (see Left out)
```

- In this spec the only kind is `search`: spec 04's `MediaSearch`, edited with `TagSearch` and `SearchFilters`. Saved
  searches and collections can't be made in the front end yet, and the user has none; see question 1.
- `sourceParams(source)` gives the query parameters; `parseSource(params)` reads them back with `parseSearch`, errors
  included. For `kind: 'search'` they are `searchParams` and `parseSearch` minus `sort`, which the pool ignores.
- **`MediaSourcePicker.svelte`** (`src/lib/components/search/`) wraps `TagSearch` and `SearchFilters` around a
  bindable draft and calls `onapply(source)`. Like those components it imports nothing from `$app/*` or
  `src/routes`. It hides the `sort` and `type` sections by default (`sections` prop), since `/rank/matchup` ignores
  `sort` and never picks videos. A summary line shows the applied pool ("All media" when empty).
- **The last applied pool is remembered** in `localStorage` (as its query string), and the header's Rankings link goes
  to it. Applying an empty pool ("All media") clears it.

## `/rank`: the comparison screen

**URL:** `/rank?<pool parameters>`, the same parameters and parsing as `/media` without `sort`. Applying a new pool
navigates; the load reads the URL. A pool parameter that doesn't parse is shown as an error, as on `/media`.

**Load** (`+page.ts`): parses the pool, then fetches the first matchup (`GET /rank/matchup?…&include=rank`). Later
matchups are fetched in the page, not by navigation. A `409` is not an error page: the screen shows "This pool can't
make a pair. It needs at least two images with three or more tags that aren't excluded." with the picker open.

**The pair.** Two panels side by side, stacked below 700 px, each with:

- the image, fitted to the panel. Clicking or tapping it opens it full size in the lightbox the grid uses, with
  the two sides as one gallery. It never records an answer, so a mis-tap can't.
- the file name, and with **Show predictions** on, the rank score (`—` when `null`).
- tag chips: struck through when the tag is on both sides ("On both: cancels out of this comparison"), italic when
  excluded. With **Show predictions** on, they're also tinted blue or red by affinity (from
  `GET /rank/tags?order=affinity&count=1000`, fetched once and after each answer). Shared tags sort last. The rest sort
  by affinity, highest first, with predictions on, and alphabetically with them off, so the order gives nothing
  away.

The answer buttons sit under the pair on every screen size; the keys are a shortcut for them.

**Answers.**

| Answer | Key | Sends |
| ------ | --- | ----- |
| Left wins | ← or A | `POST /rank/comparisons` `result: 'left'`, then counters |
| Right wins | → or D | `result: 'right'`, then counters |
| Draw | ↑ or W | `result: 'draw'`, then counters |
| Skip | ↓ or S | counters only (spec 15, decision 5) |
| Undo | Backspace or R | `DELETE /rank/comparisons/latest` |
| Open both | O | the lightbox, on the left image, with the right one slide away |

- Keys are ignored while focus is in a text field or select, with Ctrl, Alt or Meta held, on a held key's repeats,
  and while the lightbox or the filters drawer is open. The lightbox uses ← and → itself, to move between the two
  images, so looking back at the left image must not answer "left wins".
- **Counters** go through `PATCH /user/media` (`mediaApi.updateUserMedia`) after each answer, as spec 15's Counters
  section says: `views` +1 and `chances` +1 for both, `picks` +1 for a winner. Always on (the prototype's toggle is
  dropped). Undo doesn't take counters back; counters only go up.
- The chosen side flashes for 150 ms, then the next matchup loads. Answers are ignored while one is in flight.
- If the comparison was stored but the counters failed, the error is shown and the ranker moves on: the comparison is
  what matters.

**Undo.** The page keeps a stack of this visit's answered matchups (`{ matchup, result }`). Undo calls the API, which
removes the newest comparison anywhere and answers with it:

- If it matches the top of the stack, that matchup comes back as it was, **win probability included**. Undo restores
  the affinities exactly (spec 15's acceptance), so the stored probability is still right.
- Otherwise (an undo past this visit, or from another tab), the pair is fetched with `GET /media/:id?include=rank`
  and shown with no probability.
- Skips aren't on the API's undo list, so undo always goes back to the last comparison, skipping past skips. The
  stack drops skipped entries on the way.
- `404` shows "Nothing to undo."

**Show predictions** is one toggle, off by default and kept in `localStorage`. It shows what the model expects: the
win probability ("Left: 62%"), each side's rank score, and the affinity tint and order of the chips. Seeing any of
them can sway the answer, so all stay hidden until the user asks. Struck-through and excluded chips always show: they describe the comparison, not a
prediction. Affinities are only fetched while it's on.

**Session tally:** "12 compared · 3 skipped · 1 undone" for this visit, kept in memory.

## `/rank/model`: the model page

Linked from `/rank` ("Model") and back. Sections:

- **Tag affinities**: `GET /rank/tags` as a table (tag, affinity, σ, lower bound, comparisons), with the three orders
  (Most confident, Highest affinity, Least certain), Reverse, and a count (25, 50, 100, 250). Names link to
  `/media?tags=…`.
- **Exclusions**: the patterns as removable chips, an input with autocomplete from tag suggestions, and namespace
  suggestions from `GET /namespaces` ("`meta:` · 94 tags"). Patterns ending in `:` exclude a namespace. **Save** sends
  `PUT /rank/exclusions`, which rebuilds; the button says so ("Save and rebuild"). No defaults are written for the
  user, but while the list is empty a note suggests the namespaces that usually describe the file rather than its
  content (`source:`, `meta:`, `rating:`, `collection:`, `page:`, each only if `GET /namespaces` has it), one click
  each to add to the draft. Saving is still the user's call.
- **Rebuild**: `POST /rank/rebuild`, with a note on when it's needed (after retagging media).
- **Agreement with ratings**: `GET /rank/agreement?count=5` on request (Check). Correlation with a plain reading
  ("Your tags predict your ratings well / somewhat / not yet"), and the two lists as thumbnails linking to
  `/media/:id`.
- **Recent comparisons**: `GET /rank/comparisons?count=20`, as pairs of thumbnails with `>`, `<` or `=` and the time.

The agreement lists and history only have media IDs, so their thumbnails are fetched with `GET /media/:id`, at most
30 requests. A failed one shows the ID instead.

## API client

A `rankApi` in `src/lib/api/rank.ts`, on the shared client, with types from `@mimi/api-types`: `getMatchup(query)`,
`recordComparison(body)`, `listComparisons(count)`, `undoLatest()`, `listTags(query)`, `getExclusions()`,
`putExclusions(patterns)`, `rebuild()`, `getAgreement(count)`. Plus `listNamespaces()` on `tagsApi` if it isn't there.

## Navigation

The header's "Rankings" link goes to `/rank` with the remembered pool, if any.

## Worked example

The user wants to teach the model about media they already like, leaving out the namespaces that are noise.

1. They open **Rankings**. `/rank` loads with an empty pool and shows a pair: 7 tags on the left, 5 on the right.
   `source:imported` is on both, so it's struck through on each side.
2. They press → three times and ↑ once. Each answer posts a comparison and bumps the counters; the tally reads
   "4 compared".
3. They misjudged the last one and press Backspace. The API removes it; it matches the top of the stack, so the same
   pair comes back with its probability. They press ← instead.
4. They open the picker, set Reaction to Liked and Rating 3+, and apply. The URL becomes
   `/rank?rating=3-&reaction=like`, and the next matchup comes from that pool.
5. On `/rank/model`, `source:imported` and `meta:highres` sit near the top of the affinity table. They click the
   `source:` and `meta:` namespace suggestions, then Save and rebuild. The table now shows only content tags.
6. Back on `/rank`, the same pool is still in the URL, and the chips show `source:` and `meta:` tags in italics.

## Acceptance criteria

- The header's Rankings link opens `/rank`, which shows a matchup from the URL's pool; the URL alone reproduces the
  pool, and a bad parameter is shown as an error.
- Left, right, draw and skip, by button and key, send what the Answers table says, and counters follow spec 15.
- Undo within a visit restores the pair with its probability; past the visit, the pair without one; nothing to undo
  shows a message.
- A `409` shows the "can't make a pair" state, not an error page.
- Chips always show shared and excluded tags. Win probability, rank scores, affinity tint and affinity order appear
  only with Show predictions on, which is off by default and kept between visits; with it off, chips sort
  alphabetically.
- The last applied pool is remembered, and the Rankings link returns to it; "All media" clears it.
- Below 700 px the panels stack, the buttons stay, and tapping an image opens the viewer without answering.
- `/rank/model` shows affinities in each order, saves exclusions (which rebuilds), rebuilds on request, and shows
  agreement and recent comparisons.
- `MediaSourcePicker` imports nothing from `$app/*` or `src/routes`, and `mediaSource.ts` round-trips:
  `parseSource(sourceParams(s))` gives `s` back.
- `npm test`, `npm run check` and `npm run lint` pass.

## Left out

- **Saved searches and collections as sources.** The picker's model has room for them (`kind: 'saved'`,
  `kind: 'collection'`). Saved searches need a front-end way to save one first. Collections need a mimi-api change:
  `GET /media` (and so `/rank/matchup`) has no `collection=<id>` filter.
- **A rank score filter** for the pool ("score above 0"): a mimi-api change, not needed to compare.
- **Videos**, ratings as evidence, a discovery sort: out of scope in spec 15 too.
- **Rating or reacting from the comparison screen.** The viewer may already allow it; nothing extra is added.
- Showing a matchup's history ("you've seen this one 4 times").

## Questions and answers (all answered 2026-12-19)

1. ~~**Saved searches and collections now, or later?**~~ **Answered (2026-12-19):** later (see Left out). Neither
   exists yet, and nothing in the front end can make one. The `MediaSource` type leaves room.
2. ~~**Should the pool be remembered between visits?**~~ **Answered (2026-12-19):** yes, in `localStorage`; the
   header link goes to it, and "All media" clears it.
3. ~~**Touch and narrow screens.**~~ **Answered (2026-12-19):** buttons under the pair on every screen size, panels
   stacked below 700 px, and tapping an image opens the viewer rather than answering.
4. ~~**Suggest default exclusions?**~~ **Answered (2026-12-19):** no defaults written; while the list is empty,
   `/rank/model` suggests `source:`, `meta:`, `rating:`, `collection:` and `page:`, one click each.
5. ~~**Is `type` worth keeping in the picker for images?**~~ **Answered (2026-12-19):** hidden; the URL still accepts
   `extension=gif`.
6. ~~**Affinity tint without win probability?**~~ **Answered (2026-12-19, raised by the user):** no. One toggle, Show
   predictions, controls both, off by default. Chips sort by affinity with it on, alphabetically with it off.
7. ~~**Does the rank score hide with predictions too?**~~ **Answered (2026-12-19):** yes. It's the same prediction
   in another form, so with predictions off each panel shows only the file name.
