<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { MediaNode } from '@mimi/api-types';
	import { createApi } from '#lib/api/index.ts';
	import MediaGrid from '#lib/components/media/MediaGrid.svelte';
	import Pager from '#lib/components/media/Pager.svelte';
	import SearchFilters from '#lib/components/search/SearchFilters.svelte';
	import TagSearch from '#lib/components/search/TagSearch.svelte';
	import { detailHref, searchHref, withoutParam } from '#lib/gridURL.ts';
	import {
		describeFilters,
		emptySearch,
		filterCount,
		sameSearch,
		type MediaSearch
	} from '#lib/mediaSearch.ts';
	import { createTagSource } from '#lib/tagSuggest.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The draft of the URL's search, in three parts: the chips, the panel's filters, and the sort. Editing them changes
	// only these; any navigation resets them from the URL. Three values, not one object, so each binding is reactive.
	let draftTags = $derived(data.search.tags);
	let draftFilters = $derived(data.search.filters);
	let draftSort = $derived(data.search.sort);
	const draft = (): MediaSearch => ({ tags: draftTags, filters: draftFilters, sort: draftSort });

	let filtersOpen = $state(false);
	let filtersInvalid = $state(false);

	const dirty = $derived(!sameSearch(draft(), data.search));
	const applied = $derived(describeFilters(data.search.filters, data.search.sort));
	const appliedCount = $derived(filterCount(data.search.filters));
	// Show Source when a Hydrus connection exists, or the search already has a source (so it can be removed)
	const showSource = $derived(
		data.hydrus != null ||
			data.search.filters.fileSource !== undefined ||
			draftFilters.fileSource !== undefined
	);
	const hasSearch = $derived(!sameSearch(data.search, emptySearch()));

	// One source per page visit, so its caches (namespaces, unknown tags) don't outlive it
	const source = createTagSource(createApi(fetch));

	// The URL holds the search that was run. refreshAll re-runs an unchanged search too; reset: false keeps focus in
	// the search bar and the scroll position.
	const search = () => goto(searchHref(page.url, draft()), { reset: false, refreshAll: true });

	// Keeps the URL's other params (such as count and the search) when changing page
	const pageHref = (offset: number) => {
		const params = new URLSearchParams(page.url.search);
		if (offset > 0) params.set('offset', String(offset));
		else params.delete('offset');
		const query = params.toString();
		return query ? `/media?${query}` : '/media';
	};

	// The detail page's "Back to grid" returns to this search, and its arrows step through it from the item's place
	const itemHref = (node: MediaNode, index: number) =>
		detailHref(node.id, page.url.searchParams, data.offset + index);
</script>

<svelte:head>
	<title>Media</title>
</svelte:head>

<h1>Media</h1>

<div class="search">
	<div class="search-row">
		<div class="tags">
			<TagSearch
				bind:value={draftTags}
				{dirty}
				blocked={filtersInvalid ? 'Fix the filters first.' : undefined}
				onsubmit={search}
				{source}
			/>
		</div>
		<button
			type="button"
			class="filters-button"
			aria-haspopup="dialog"
			aria-expanded={filtersOpen}
			onclick={() => (filtersOpen = true)}
		>
			<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M6 10h8M8.5 15h3" /></svg>
			<span class="filters-label">Filters</span>
			{#if appliedCount > 0}
				<span class="badge">
					{appliedCount}<span class="visually-hidden">
						{appliedCount === 1 ? 'filter' : 'filters'} applied
					</span>
				</span>
			{/if}
		</button>
	</div>
	{#if applied}
		<button type="button" class="summary" onclick={() => (filtersOpen = true)}>
			<span class="visually-hidden">Applied filters:</span>
			{applied}
		</button>
	{/if}
</div>

<SearchFilters
	bind:filters={draftFilters}
	bind:sort={draftSort}
	bind:open={filtersOpen}
	bind:invalid={filtersInvalid}
	onapply={search}
	hydrus={showSource}
	hydrusOffline={data.hydrus?.online === false}
/>

{#if data.errors.length > 0}
	<section class="notice" role="alert">
		<h2>This search can't be run</h2>
		<ul class="errors">
			{#each data.errors as error (error.param)}
				<li>
					<span>{error.message}</span>
					<a href={withoutParam(page.url, error.param)}>Remove this filter</a>
				</li>
			{/each}
		</ul>
		<a href={searchHref(page.url, emptySearch())}>Clear search</a>
	</section>
{:else if data.total === 0 && hasSearch}
	<section class="notice">
		<h2>No media matches this search</h2>
		<p>Try removing a tag or a filter.</p>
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

	.search-row {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
	}

	.tags {
		flex: 1;
		min-width: 0;
	}

	/* Secondary to Search: white, bordered, the same height as the search box */
	.filters-button {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		height: 2.75rem;
		padding: 0 0.875rem;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: #fff;
		color: var(--navy);
		font-family: var(--lato);
		font-size: 0.8125rem;
		font-weight: 700;
		letter-spacing: 0.6px;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			border-color 125ms ease-in-out,
			background-color 125ms ease-in-out;

		& svg {
			width: 1rem;
			height: 1rem;
			fill: none;
			stroke: currentColor;
			stroke-width: 2;
			stroke-linecap: round;
		}

		&:hover {
			border-color: var(--sea-blue);
			background: color-mix(in srgb, var(--periwinkle) 35%, #fff);
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	.badge {
		min-width: 1.25rem;
		padding: 0.0625rem 0.375rem;
		border-radius: 999px;
		background: var(--sea-blue);
		color: #fff;
		font-family: var(--sans);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0;
		text-align: center;
	}

	/* The applied filters, as a quiet line that opens the panel */
	.summary {
		display: block;
		margin: 0.125rem 0 0;
		padding: 0;
		border: 0;
		background: none;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font: inherit;
		font-size: 0.875rem;
		text-align: left;
		cursor: pointer;

		&:hover {
			color: var(--navy);
			text-decoration: underline;
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	.errors {
		margin: 0 0 1rem;
		padding: 0;
		list-style: none;

		& li {
			display: flex;
			flex-wrap: wrap;
			justify-content: center;
			gap: 0.25rem 0.75rem;
			margin-bottom: 0.5rem;
			word-break: break-word;
		}
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@media (max-width: 768px) {
		.filters-button {
			padding: 0 0.625rem;
		}

		.filters-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.filters-button {
			transition: none;
		}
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
