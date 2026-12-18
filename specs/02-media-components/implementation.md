# Implementation plan: 02-media-components

Plan for [spec.md](./spec.md). Written by Claude, 2026-12-18. Track progress in `progress.md` and write the wrap-up to
`summary.md`, both in this folder.

## Design decisions the spec leaves to the implementation

1. **Pure helpers live outside components, so they run in the Node Vitest project.**
   - `src/lib/html.ts`: `escapeHTML(s)`, used for GLightbox's `data-title` and `data-description`.
   - `src/lib/paging.ts`: `MEDIA_PAGE_SIZE = 100`, `parsePaging(searchParams)` (offset and count from the URL, clamped)
     and `pageInfo({ offset, count, total })` (the "x–y of total" numbers and the previous / next offsets, or `null`
     at either end).
   - Clamping in `parsePaging`: a missing, non-numeric or negative `offset` becomes 0; `count` falls back to
     `MEDIA_PAGE_SIZE` and is clamped to 1–500 (the API's maximum).
   - An offset past the end can only be detected after the request. When the API answers no items, `offset > 0` and
     `total > 0`, the load redirects to the last page.
2. **`MediaGrid` builds the details link with a function prop.** `detailHref: (node) => string`, default
   `` `/media/${node.id}` ``. The `/media` page passes one that adds `?from=<offset>`, so the grid doesn't need to know
   about paging.
3. **The lightbox attachment (`src/lib/lightbox.ts`) takes a getter for the items**, so it re-runs when they change:
   `{@attach lightbox(() => items)}`. Reading the items inside the attachment makes Svelte tear it down and re-create
   it on change.
   - **Create and destroy instead of `reload()`.** The spec says `reload()`, but re-creating is simpler with an
     attachment and costs nothing, because no slides exist until a click.
   - **Gallery IDs** come from `$props.id()` in `MediaGrid`.
   - **Closing on navigation** uses a `beforeNavigate` in `MediaGrid` (not in `lightbox.ts`, which has no component
     context) that calls the instance's `close()`.
   - **Loading:** the dynamic `import()` of `glightbox` and its CSS starts when the attachment runs. If the
     attachment is torn down before the import resolves, the instance is never created.
4. **Plyr comes from the `plyr` package through Vite's `?url` imports** (`plyr/dist/plyr.min.js?url` and
   `plyr/dist/plyr.css?url`). These are passed to GLightbox's `plyr.js` and `plyr.css` options, so Vite serves and
   fingerprints them, with no files copied into `static/`.
5. **Rating and reaction** live in their own `MediaRating.svelte`, which `MediaInfo` renders.
   - It takes the current `UserMediaValues` and an `onchange(change)` callback.
   - The detail page makes the `PATCH` call and replaces its `user` data with the row the API answers (no optimistic
     update, as the spec says).
   - Rating is 0–5 plus "clear", which sends `null`. Reaction is like / dislike as toggles: clicking the active one
     sends `null`.
6. **Opening the detail page doesn't count as a view.** The spec doesn't ask for it, and doing it would change data as
   a side effect of browsing. Ratings and reactions are the only writes.
7. **End-to-end checks use the Playwright MCP tools**, as spec 01's verification did. The repo has no Playwright test
   suite, and adding one is out of scope. The spec's "End-to-end (Playwright)" list becomes task 9's checklist.
8. **Test placement** follows `vite.config.ts`. `*.spec.ts` runs in Node: `html`, `paging`. `*.svelte.spec.ts` runs in
   Chromium with `vitest-browser-svelte`: the components, as `Welcome.svelte.spec.ts` does.

## Tasks

Do these in order. Run `npm run check` and `npm test` at the end of each task.

### 1. Dependencies and the type check
- `npm install glightbox plyr`.
- Run `npm run check`. Find the problem that got GLightbox removed before, and fix it at the cause. Likely suspects:
  - GLightbox's `index.d.ts` default export under the project's module settings.
  - The CSS side-effect import.
  - The `?url` imports, which need `vite/client` types (SvelteKit's `ambient.d.ts` normally includes them).
- Record what it was in `progress.md`.

### 2. Pure helpers
- `src/lib/html.ts` with `escapeHTML`, and `html.spec.ts`: `& < > " '` are escaped, and plain text is unchanged.
- `src/lib/paging.ts` with `MEDIA_PAGE_SIZE`, `parsePaging` and `pageInfo`, and `paging.spec.ts`:
  - Missing, negative, non-numeric and fractional values.
  - Count above 500.
  - The first page, the last page, and a total of 0.

### 3. API client
- `src/lib/api/media.ts`:
  - `getMedia(id, query?)`: `GET /media/:id`, typed `MediaDetail`.
  - `updateUserMedia(changes: UserMediaChange[])`: `PATCH /user/media`, typed `UserMediaData[]`.
- `client.ts` has no `patch` method (spec 01 needed only `get`, `post`, `put` and `del`). Add `patch<T>(path, body)` to
  the `Client` interface and the implementation, with a test in `client.spec.ts` beside the existing method tests.

### 4. `MediaThumb` and `MediaView`
- Put them in `src/lib/components/media/`.
- `MediaThumb` follows the spec:
  - `hasFile` narrowing, with a placeholder for nodes with no file.
  - Images use `previewURL`.
  - Videos use `preload="metadata"`, `muted` and `playsinline`. `pointerenter` plays and `pointerleave` pauses and
    rewinds to 0. A `play()` promise that rejects (for example when the pointer leaves first) is ignored.
  - A video icon (inline SVG).
- `MediaView`: the full `<img>`, or `<video controls>`, sized to fit its container without cropping.
- `MediaThumb.svelte.spec.ts`: an image node, a video node (no `autoplay`, has `preload="metadata"`), and a node with
  no file.

### 5. `MediaInfo` and `MediaRating`
- `MediaInfo` takes `node: MediaDetail` and an optional `onuserchange`.
- It shows the spec's fields:
  - Dimensions only when both are non-null.
  - Tags as chips, or "No tags".
  - The files list with each file's name and source.
  - The Hydrus sync time as a local date, or "Never synced".
- Actions:
  - **Open original:** `<a target="_blank" rel="noopener">` to `imageURL`.
  - **Copy hash:** `navigator.clipboard.writeText`, with a short "Copied" state.
  - `MediaRating`, shown only when `node.user` exists.
- `MediaInfo.svelte.spec.ts`: with and without `user`; no files; never synced.
- `MediaRating.svelte.spec.ts`: clicking a rating, the clear button and the active reaction call `onchange` with the
  right `UserMediaChange`.

### 6. Lightbox and `MediaGrid`
- `src/lib/lightbox.ts`, as described in design decision 3.
  - Options: `selector` scoped to the gallery, `touchNavigation: true`, `loop: false` (it stops at the page boundary),
    and `plyr: { css, js }` from decision 4.
  - It returns the cleanup that calls `destroy()`.
  - It exposes the instance (or a `close()`) to `MediaGrid` for `beforeNavigate`.
- `MediaGrid`:
  - Props: `items`, `lightbox = true`, `detailHref`.
  - It renders the links described in the spec. The caption is `escapeHTML(name)`, and the description is
    `<a href="${escapeHTML(detailHref(node))}">Open details</a>`.
  - Nodes with no file are rendered unlinked. With `lightbox = false`, each item links to `detailHref(node)`.
- `MediaGrid.svelte.spec.ts`:
  - Every item with a file has `class="glightbox"` and the grid's gallery ID.
  - Two grids get different IDs.
  - A name with `<b>` comes out escaped in `data-title`.
  - With `lightbox = false`, the links go to `detailHref`.
  - Opening the lightbox itself is checked in task 9, not here.

### 7. Routes
- **`src/routes/media/+page.ts`:**
  - `parsePaging(url.searchParams)`, then `listMedia({ offset, count })`, inside `try` / `rethrowForLoad`.
  - The past-the-end redirect from decision 1.
  - It returns `{ items, total, offset, count }`.
- **`src/routes/media/+page.svelte`:** a `Pager` above and below a `MediaGrid`, with `detailHref` adding `?from=`.
- **`Pager.svelte`** (in `components/media/`): previous and next are links built from `pageInfo`, not buttons, so
  they work with SvelteKit's client-side routing and the back button.
- **`src/routes/media/[id]/+page.ts`:**
  - A non-numeric `id` is a 404.
  - `getMedia(id, { include: 'user' })`, inside `try` / `rethrowForLoad`.
  - It returns the node and a `back` href: `/media?offset=<from>`, using `parsePaging`'s clamping on `from`, or
    `/media` without it.
- **`src/routes/media/[id]/+page.svelte`:**
  - `MediaViewer` with a "Back to grid" link in its `controls` snippet.
  - Rating changes call `updateUserMedia` and replace the page's `user` data from the answer. Failures show inline.
- **`MediaViewer.svelte`:** `MediaView` beside `MediaInfo`, stacking on narrow screens.

### 8. Clean-up
- Delete `src/routes/demo/` and `src/lib/components/MediaDemo.svelte`.
- On the home page, replace the demo link with a link to `/media`.
- Check that nothing else imports `MediaDemo` or links to `/demo`, for example spec 01's verification steps. Those are
  history and stay as they are.

### 9. Verification
1. `npm run check` and `npm test` pass.
2. Live API in single-user mode: run `npm run api` and `npm run dev`, then use the Playwright MCP tools.
   - **`/media` before any click:**
     - No `.glightbox-container` element is in the DOM.
     - The network log has only `previewURL` image requests and video metadata, and no full-size images.
   - **Lightbox:**
     - Opening an image shows the lightbox. Next and previous move through the grid, and stop at the page's ends.
     - Escape closes it.
   - **Video:** a video plays in the lightbox. Plyr loads from the dev server, and nothing is requested from
     `cdn.plyr.io`.
   - **Paging:**
     - Next page, then open an item: the item is from the new page.
     - Back returns to the previous page.
     - `?offset=-5`, `?offset=abc` and an offset past the end all land on a valid page.
   - **Details:**
     - "Open details" goes to `/media/[id]` and the lightbox is gone.
     - "Back to grid" returns to the same offset.
   - **Detail page:**
     - Setting a rating and reaction shows the API's answer, and survives a reload.
     - Afterwards, put back the item's original rating and reaction, so the live database is left as it was.
     - Copy hash works. Open original opens the file.
   - **Hover:** a video thumbnail plays while hovered and stops on leave.
3. **Hydrus media:** if the live `/media` has no Hydrus-loaned items (`fileSource: 'hydrus'`), open a detail page for
   one from the `mimi-testing` domain by ID, to check `MediaView` and `MediaInfo` with a Hydrus file. Only read; don't
   change anything in Hydrus.

## Risks and notes
- **GLightbox and HTML captions.** I expect it inserts `data-title` and `data-description` as HTML, which is why
  escaping is planned. Confirm this in its source during task 6; if it uses text, the escaping is harmless but should
  be noted.
- **GLightbox's Plyr loader** checks for `window.Plyr` and injects a `<script>` with the given URL. The UMD build
  (`plyr.min.js`) sets `window.Plyr`; the ES build doesn't. Use the UMD file.
- **The 3.3.x versions of GLightbox are old.** If something in it fights SvelteKit (focus handling, how it is torn
  down), record it in `progress.md` rather than working around it silently. A native `<dialog>` is the fallback, which
  would be a spec change.
- **Svelte attachments** (`{@attach}`) need Svelte 5.29 or later. The project has `^5.57.3`.
- **SvelteKit 3 APIs** (`beforeNavigate`, `redirect`, `$app/state`) should be checked against the installed types, as
  in spec 01.
- **`navigator.clipboard`** needs a secure context. `localhost` is one, but a LAN address over plain HTTP isn't, so the
  copy button shows an error there instead of failing silently.
