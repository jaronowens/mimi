> Drafted by Claude (2026-12-18) from a review of the old Gatsby/React media components
> (`../image-collection/src/components/Media/`) and a planning discussion. Status: all questions answered (2026-12-18),
> see the end.

Mimi needs a set of media components before its feature pages: a grid of thumbnails, a lightbox for quick browsing,
and a detail page for one item. The old front end had these as `Media`, `MediaRender`, `MediaDetail`, `MediaList` and
`MediaViewer`. Their split was sound, but the lightbox wiring (Fancybox) was not, and this spec replaces it with
GLightbox. The tag ranker port, previously next, moves to spec 03.

## What goes wrong in the old components

These are the problems this spec is meant to avoid, not a port list.

- **Hidden full-size media for every item.** `Media` rendered a hidden `MediaDetail` per item for Fancybox's inline
  content, and `MediaDetail` rendered `MediaRender` without `thumbnail`, so every grid item loaded its full image or
  video on page load.
- **One lightbox per item.** Each item had its own Fancybox wrapper, so the lightbox couldn't step between items. The
  wrapper rebound on every render (`useEffect` with no dependencies).
- **A stray lightbox.** `MediaList` called `GLightbox()` on every render without using or destroying it.
- **Numeric IDs as DOM IDs.** `data-src="#123"` isn't a valid selector.
- **`MediaRender` bugs:** a missing `)` in the thumbnail's `url(...)`, nothing rendered for video formats other than
  mp4 and webm, video thumbnails that load the whole video, a leftover `console.log`.
- **Paging** sliced an array in the browser with no bounds checks.

## Core model

**The lightbox is for looking; the detail page is for doing.** The lightbox shows the media and a short caption, and
links to the detail page. Everything else (metadata, the info panel, actions) lives on `/media/[id]`, in plain Svelte.

Why not put the info panel in the lightbox:
- GLightbox owns the arrow keys, Escape and focus while open, which would fight with menus and inputs (such as a future
  tag editor).
- A lightbox has no URL: it can't be linked or bookmarked, and the back button doesn't close it.
- Mounting Svelte components into slides that a third-party library creates and destroys is glue code we can avoid.

**GLightbox runs in its default mode.** It reads `.glightbox` links from the grid, so there is no hidden DOM: it builds
a slide only when it is shown (plus the preloaded neighbour). Nothing is rendered for the lightbox until a click.

## Components (`src/lib/components/media/`)

| Component | Replaces | Role |
|---|---|---|
| `MediaThumb.svelte` | `MediaRender` (thumbnail) | One grid cell's media: `previewURL` for images, a video for videos, a placeholder when the node has no file. |
| `MediaView.svelte` | `MediaRender` (full) | The full image, or a `<video controls>`. Used by the detail page. |
| `MediaInfo.svelte` | `MediaDetail` | The info panel: metadata, and the actions (see "Actions"). No media of its own. |
| `MediaGrid.svelte` | `MediaList` | A grid of `MediaThumb`s, each wrapped in a lightbox link. Owns the one lightbox for the grid. No paging of its own. |
| `Pager.svelte` | `MediaList`'s pager | Previous / next (and "x–y of total") from `offset`, `count` and `total`. Writes the URL's search params. |
| `MediaViewer.svelte` | `MediaViewer` | `MediaView` beside `MediaInfo`, with an optional `controls` snippet. |

The old `Media` wrapper (and its `fancybox` flag) and `vendor/Fancybox` go away. `MediaDemo.svelte` and the `/demo`
route are replaced by the new grid page (see "Routes").

### `MediaThumb`

- Props: `node: MediaNode`.
- Uses `hasFile` (`#lib/media.ts`) to narrow the node. With no file, it shows a placeholder with the node's name, if
  any.
- Images: `<img src={previewURL} loading="lazy">`, square and `object-fit: cover`, as `MediaDemo` does now.
- Videos: the API has no thumbnails for videos (`previewURL` equals `imageURL`), so use
  `<video src={imageURL} muted playsinline preload="metadata">`: the browser fetches only enough to show a first frame.
  It plays (muted) while hovered and stops when the pointer leaves.
- Videos are marked with a small icon, so they can be told apart from images.

### `MediaGrid`

- Props: `items: MediaNode[]`, `lightbox = true`.
- Each item is `<a href={imageURL} class="glightbox" data-gallery={galleryID} ...>` around a `MediaThumb`, with:
  - `data-type`: `image` or `video`, from `isVideo`.
  - `data-title`: the name.
  - `data-description`: an "Open details" link to `/media/{id}`.
- Items with no file aren't wrapped in a link and aren't in the gallery.
- `galleryID` is unique per grid instance, so two grids on one page don't merge into one gallery.
- With `lightbox = false`, each item links to `/media/{id}` instead.
- Middle-click or open-in-new-tab on an item opens the raw file, as a plain link would.

### The lightbox (`src/lib/lightbox.ts`)

A Svelte attachment, used on the grid's container as `{@attach lightbox(galleryID)}`:

- **Loading.** It imports `glightbox` and its CSS with dynamic `import()`, so neither is in the initial bundle. The
  import happens when the grid mounts, not on click: GLightbox needs to bind its click handlers before the first
  click. (SSR is off app-wide, so `window` is always available.)
- **One instance per grid**, created with `selector: '.glightbox[data-gallery="<galleryID>"]'`.
- **Staying in step.** When `items` changes (a new page), the attachment re-runs and calls `reload()`, so the gallery
  matches the grid.
- **Clean-up.** On teardown, it calls `destroy()`.
- **Navigation.** The "Open details" link is a normal link, which SvelteKit routes client-side. A `beforeNavigate`
  hook closes the lightbox, so it doesn't stay open over the next page.
- **Escaping.** `data-title` and `data-description` are read as HTML by GLightbox, so names are escaped with a small
  helper. Never interpolate raw file names into them.

## Routes

- **`/media`**: the grid page. It loads `GET /media?offset=&count=` from the URL's search params (defaults 0 and `MEDIA_PAGE_SIZE`, 100),
  through `createApi(fetch).media.listMedia`, and shows `Pager` above and below a `MediaGrid`. Out-of-range params are
  clamped, not sent as-is.
- **`/media/[id]`**: the detail page. It loads `GET /media/:id?include=user` and shows `MediaViewer`. `404` shows the
  error page, via `rethrowForLoad`. A "Back to grid" link returns to `/media` at the offset the item was
  opened from (carried as a `from` search param on the details link).
- `/demo` and `MediaDemo.svelte` are removed; the home page links to `/media` instead.

## API client additions (`src/lib/api/media.ts`)

- `getMedia(id, query?)`: `GET /media/:id`, typed `MediaDetail`.
- `updateUserMedia(changes)`: `PATCH /user/media`, for rating and reaction.

## `MediaInfo`

- Shows: name, extension, dimensions (when not null), source, file source (local or Hydrus), and tags as chips.
- From `MediaDetail` it also shows: the files behind the item (`files`) and when it last synced with Hydrus.
- With `?include=user`: rating, reaction, views, picks.
- Actions: rating, reaction, open the original file (a new tab), and copy the hash. An action that changes data updates the page from the API's answer, not optimistically.

## Dependencies

- Reinstall `glightbox` (`^3.3.1`). It was removed when it seemed to break `npm run check`. Part of the plan is
  reinstalling it, running `npm run check`, and fixing whatever it reports (for example, a type declaration for the CSS
  import), not removing it.
- Install `plyr`. GLightbox plays lightbox videos with Plyr and fetches it from `cdn.plyr.io` by default; its `plyr.js`
  and `plyr.css` options point at local copies instead.

## Testing

- Unit (Vitest): the escaping helper; the pager's offset, count and clamping logic.
- Component (Vitest browser mode, as the API client specs did): `MediaThumb` for an image, a video and a node with no
  file; `MediaInfo` for a node with and without `user` data.
- End-to-end (Playwright), against the live API with the `mimi-testing` Hydrus files where useful:
  - Opening an item shows the lightbox; next and previous move through the grid; Escape closes it.
  - Before any click, the page has no lightbox DOM and no requests for full-size images.
  - Changing page, then opening an item, shows an item from the new page.
  - "Open details" goes to `/media/[id]` and the lightbox is gone.
  - A video plays in the lightbox.
- `npm run check` passes with GLightbox installed.

## Out of scope

- Search and tag filters on the grid page (the `GET /media` filters exist; a filter UI is its own spec).
- A context menu on grid thumbnails (right-click or long-press). It's a likely follow-up, and should reuse `MediaInfo`'s
  list of actions, but isn't needed for v1.
- Lightbox navigation past the end of the current grid page.
- Previous / next on the detail page.
- Tag editing and delete in `MediaInfo`.
- Unmounted media (`GET /media/unmounted`) and the deleted-media list.

## Questions (all answered 2026-12-18)

1. **Which actions go in `MediaInfo` for v1?** Rating and reaction (`PATCH /user/media`), open the original file, and
   copy the hash. Tag editing (its own design) and delete (destructive) wait for a later spec.
2. **Plyr from a CDN, or local?** Local: install `plyr` and point GLightbox's `plyr.js` and `plyr.css` options at local
   copies, so the app needs no internet access and calls no third party.
3. **Video thumbnails in the grid:** a still first frame (`preload="metadata"`) that plays muted on hover and stops
   when the pointer leaves. No autoplay.
4. **Should the lightbox go past the end of the current grid page?** No: it stops at the page boundary in v1.
5. **Detail page navigation:** no previous / next in v1. A "Back to grid" link returns to the grid with its `offset`.
6. **Page size:** 100 to start, possibly 50 later. Keep it in one constant (`MEDIA_PAGE_SIZE`), so it's a one-line
   change.
