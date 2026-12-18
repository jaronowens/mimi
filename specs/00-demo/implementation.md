# Implementation Plan: `/demo` route + `MediaDemo` component

Spec: [`specs/demo.md`](specs/demo.md)

This plan builds the `/demo` page and compares each piece to how you'd do it in React/Gatsby.

## Context

- **Stack:** Svelte 5 (runes mode) + SvelteKit 3.
  - Components use `$props()` / `$state()` instead of the older `export let`.
  - Shared code is imported with `#lib/...`, a Node subpath import set up in `package.json`. Older SvelteKit tutorials use the `$lib` alias instead.
- **Backend:** Express at `http://localhost:3000`. `GET /media` returns a JSON **array** (15 entries at time of writing, not the 16 in the spec). Each entry has `id`, `name`, `width`, `height`, `extension`, `is_video`, `imageURL`, `previewURL`, and a few other fields. The page renders however many entries come back.
- **CORS** is open (`Access-Control-Allow-Origin: *`), so the browser can call the API directly.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Where to fetch | Universal `load` in `+page.ts` | Shows SvelteKit's hybrid model: it runs on the server on the first visit and in the browser on client navigation |
| Entry count | Render whatever the API returns | Don't assume a count |
| Video handling | `<video autoplay muted loop playsinline>` | Behaves like a GIF; an `<img>` tag can't play a webm |
| API URL | `PUBLIC_API_URL` in `.env`, declared in `src/env.ts` | Models how config should work; SvelteKit 3's explicit env system |

## Files

```
.env                               # PUBLIC_API_URL=http://localhost:3000  (git-ignored)
.env.example                       # committed template of the same
src/env.ts                         # declares + validates env vars (SvelteKit 3)
src/lib/types.ts                   # Media type
src/lib/components/MediaDemo.svelte
src/routes/demo/+page.ts           # load function: fetches /media
src/routes/demo/+page.svelte       # renders the grid of MediaDemo nodes
```

---

## 1. Environment variable: `.env` + `src/env.ts`

```ts
// src/env.ts
import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	PUBLIC_API_URL: {
		public: true,
		description: 'Base URL of the Express backend',
		schema: (value) => {
			if (!value) throw new Error('PUBLIC_API_URL is required (see .env.example)');
			return new URL(value).origin; // validates the URL and strips any trailing slash
		}
	}
});
```

Use it with `import { PUBLIC_API_URL } from '$app/env/public';`.

SvelteKit 3 asks you to **declare** every env var in `src/env.ts`:

- `public: true` means the variable may be sent to the browser and is imported from `$app/env/public`. Leaving it `false` makes it server-only, imported from `$app/env/private`. SvelteKit raises a build error if client code imports the private module.
- `static: true` inlines the value at build time. The default reads it when the app starts.
- `schema` validates the value when the app starts, so a missing or bad URL fails right away instead of showing up as a confusing fetch error later.

The older SvelteKit 2 modules (`$env/static/public` etc.) still work but are deprecated.

> **vs Gatsby:** Gatsby reads `.env.development` / `.env.production`. Only variables prefixed with `GATSBY_` reach the browser, through `process.env.GATSBY_API_URL`, and they're inlined at build time. Nothing checks them, so a typo just gives you `undefined`. In SvelteKit:
> - Public vs private is an explicit flag, not a naming prefix.
> - Values are typed imports, not `process.env` lookups.
> - Values are validated.
> - Values can be read at runtime instead of baked into the build.

`.env` is already git-ignored. `.env.example` is committed so anyone cloning the repo knows what to set.

## 2. Types: `src/lib/types.ts`

`Media` is an interface that matches the API response. SvelteKit also **generates** types for each route (`./$types`). That means the `data` prop in `+page.svelte` gets its type automatically from whatever `load` returns, with no manual wiring.

> **vs Gatsby:** Gatsby can generate types from the GraphQL schema with `graphqlTypegen`, but it's opt-in and tied to GraphQL. SvelteKit's route types are always on and work with any data source.

## 3. Route folder: `src/routes/demo/`

The folder path is the URL, so `routes/demo/+page.svelte` serves `/demo`.

> **vs Gatsby:** This is the same idea as `src/pages/demo.js`. SvelteKit uses a *folder* per route with `+`-prefixed special files inside it (`+page.svelte`, `+page.ts`, `+layout.svelte`, `+error.svelte`, `+page.server.ts`). That keeps a route's UI, data loading and error handling next to each other.

## 4. Data loading: `src/routes/demo/+page.ts`

```ts
export const load: PageLoad = async ({ fetch }) => {
	const res = await fetch(`${PUBLIC_API_URL}/media`);
	if (!res.ok) error(res.status, 'Could not load media from the API');
	return { media: (await res.json()) as Media[] };
};
```

> **vs Gatsby:** This is the biggest difference in the model.
>
> - **Gatsby** gets data at **build time** through GraphQL (page queries, `useStaticQuery`, `sourceNodes` in `gatsby-node.js`) and bakes it into static HTML. For live data at runtime you'd use `useEffect` + `fetch` + `useState`, which shows a loading flash and only renders on the client.
> - **SvelteKit** runs `load` **per request**, so data is always fresh:
>   - On the first visit it runs on the server, so the HTML arrives already filled in.
>   - On client-side navigation it runs in the browser.
>
>   You don't need a GraphQL layer, a loading state or `useEffect`. The closest equivalent is Next.js `getServerSideProps`, or Gatsby's later `getServerData`.
> - **Use the `fetch` argument, not the global `fetch`.** SvelteKit records the server-side response and reuses it in the browser during hydration, so the request isn't made twice.
> - `error()` stops the load and renders SvelteKit's error page with that status. It's the equivalent of an error boundary, but for data loading.
>
> There are two kinds of load file:
> - `+page.ts` ("universal") runs on both the server and the client.
> - `+page.server.ts` runs only on the server. Use it for secrets, database access, or to keep the backend URL out of the browser. Once auth reaches the Express backend, you'll probably move to this.

## 5. Page: `src/routes/demo/+page.svelte`

```svelte
<script lang="ts">
	let { data }: PageProps = $props();
</script>

{#each data.media as item (item.id)}
	<MediaDemo imageURL={item.imageURL} isVideo={...} />
{/each}
```

It also has a responsive CSS grid in a `<style>` block.

> **vs React:**
> - `{#each list as item (item.id)}` is `list.map(item => <X key={item.id} />)`. The `(item.id)` is the key.
> - The page gets its data as a `data` prop, which is like Gatsby passing GraphQL results as `props.data`.
> - `<style>` inside a `.svelte` file is **automatically scoped** to that component, like CSS Modules but built in. You don't need styled-components or `.module.css` files.

## 6. Component: `src/lib/components/MediaDemo.svelte`

```svelte
<script lang="ts">
	let { imageURL, isVideo = false, alt = '' } = $props();
</script>

{#if isVideo}
	<video src={imageURL} autoplay muted loop playsinline></video>
{:else}
	<img src={imageURL} {alt} loading="lazy" />
{/if}
```

An entry is treated as video if `is_video` is truthy or the extension is `webm`/`mp4`. The page works this out from the API fields, so the component stays simple and only takes a URL plus a flag.

> **vs React:**
> - `$props()` with destructuring and defaults replaces `function MediaDemo({ imageURL, isVideo = false })`.
> - `{#if}{:else}` replaces a JSX ternary.
> - `{alt}` is shorthand for `alt={alt}`.
> - Svelte has **no virtual DOM**. The compiler turns the component into direct DOM updates. That's why there's no `useState`/`useMemo`: `$state` and `$derived` are reactive without dependency arrays.
> - Gatsby users often reach for `gatsby-plugin-image`. SvelteKit has no built-in equivalent for remote images, so a plain `<img loading="lazy">` is the normal choice.

## Verification

1. `npm run check`: svelte-check type-checks the whole project.
2. `npm run dev`, then open `http://localhost:5173/demo` with the Express server running. Every entry from `/media` should render.
3. Manual acceptance by the user, per the spec.
