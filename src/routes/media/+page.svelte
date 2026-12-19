<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { MediaNode } from '@mimi/api-types';
	import { createApi } from '#lib/api/index.ts';
	import MediaGrid from '#lib/components/media/MediaGrid.svelte';
	import Pager from '#lib/components/media/Pager.svelte';
	import TagSearch from '#lib/components/search/TagSearch.svelte';
	import { detailHref, searchHref } from '#lib/gridURL.ts';
	import { createTagSource } from '#lib/tagSuggest.ts';
	import type { TagQuery } from '#lib/tagQuery.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The chips: a draft of the URL's search. Editing them changes only this; any navigation resets it from the URL.
	let draft = $derived(data.query);

	// One source per page visit, so its caches (namespaces, unknown tags) don't outlive it
	const source = createTagSource(createApi(fetch));

	// The URL holds the search that was run. refreshAll re-runs an unchanged search too; reset: false keeps focus in
	// the search bar and the scroll position.
	const search = (query: TagQuery) =>
		goto(searchHref(page.url, query), { reset: false, refreshAll: true });

	// Keeps the URL's other params (such as count and tags) when changing page
	const pageHref = (offset: number) => {
		const params = new URLSearchParams(page.url.search);
		if (offset > 0) params.set('offset', String(offset));
		else params.delete('offset');
		const query = params.toString();
		return query ? `/media?${query}` : '/media';
	};

	// The detail page's "Back to grid" returns to this page of this search
	const itemHref = (node: MediaNode) => detailHref(node.id, page.url.searchParams);
</script>

<svelte:head>
	<title>Media</title>
</svelte:head>

<h1>Media</h1>

<div class="search">
	<TagSearch bind:value={draft} applied={data.query} onsubmit={search} {source} />
</div>

{#if data.tagsError}
	<section class="notice" role="alert">
		<h2>This search can't be run</h2>
		<p>{data.tagsError}</p>
		<a href={searchHref(page.url, [])}>Clear search</a>
	</section>
{:else if data.total === 0 && data.query.length > 0}
	<section class="notice">
		<h2>No media matches this search</h2>
		<p>Try removing a tag, or negating fewer.</p>
	</section>
{:else}
	<Pager offset={data.offset} count={data.count} total={data.total} href={pageHref} />
	<MediaGrid items={data.items} detailHref={itemHref} />
	<Pager offset={data.offset} count={data.count} total={data.total} href={pageHref} />
{/if}

<style>
	.search {
		max-width: 56rem;
		margin: 0 auto 0.5rem;
	}

	.notice {
		max-width: 40rem;
		margin: 3rem auto;
		padding: 1.5rem;
		border-radius: 6px;
		background: color-mix(in srgb, var(--periwinkle) 45%, transparent);
		color: color-mix(in srgb, var(--navy) 80%, transparent);
		text-align: center;

		& h2 {
			margin: 0 0 0.5rem;
			font-family: var(--lato);
			font-size: 1.125rem;
			color: var(--navy);
		}

		& p {
			margin: 0 0 0.75rem;
			word-break: break-word;
		}

		& a {
			color: var(--sea-blue);
			font-weight: 700;

			&:hover,
			&:focus-visible {
				color: var(--navy);
			}
		}

		&[role='alert'] h2 {
			color: var(--rose);
		}
	}
</style>
