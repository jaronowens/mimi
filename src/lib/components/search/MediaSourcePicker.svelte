<!--
	Picks a media source (specs/05-tag-ranker, "The pool: a media source"): the tag bar and the filters panel around a
	draft, as on /media, with a summary of the applied source. Nothing runs until Search or Apply, which call `onapply`
	with the draft. Knows nothing about routes or the API: the page decides what applying means.
-->
<script lang="ts">
	import type { Section } from '#lib/mediaSearch.ts';
	import { ALL_SECTIONS, filterCount } from '#lib/mediaSearch.ts';
	import {
		describeSource,
		emptySource,
		isEmptySource,
		sameSource,
		searchSource,
		type MediaSource
	} from '#lib/mediaSource.ts';
	import type { TagSource } from '#lib/tagSuggest.ts';
	import SearchFilters from './SearchFilters.svelte';
	import TagSearch from './TagSearch.svelte';

	/** By default a pool hides Sort (a pool has no order) and Type (the ranker never picks videos). */
	const POOL_SECTIONS: readonly Section[] = ALL_SECTIONS.filter(
		(section) => section !== 'sort' && section !== 'type'
	);

	interface Props {
		/** The applied source. The draft resets to it whenever it changes. */
		source: MediaSource;
		/** Runs the draft (Search, Apply), or "All media". */
		onapply: (source: MediaSource) => void;
		/** Where the tag bar's suggestions come from. */
		tagSource: TagSource;
		/** Which filter sections to show. */
		sections?: readonly Section[];
		/** Whether to show the Source section (a Hydrus connection exists). */
		hydrus?: boolean;
		hydrusOffline?: boolean;
		/** Whether the filters drawer is open. Bindable, so a page can open it, or know it's open. */
		open?: boolean;
		placeholder?: string;
	}

	let {
		source,
		onapply,
		tagSource,
		sections = POOL_SECTIONS,
		hydrus = false,
		hydrusOffline = false,
		open = $bindable(false),
		placeholder = 'Narrow by tag'
	}: Props = $props();

	// The draft, reset from the applied source when it changes. Two values, not one object, so each binding is reactive.
	let draftTags = $derived(source.search.tags);
	let draftFilters = $derived(source.search.filters);
	let invalid = $state(false);

	const draft = (): MediaSource =>
		searchSource({ tags: draftTags, filters: draftFilters, sort: 'id' });

	const dirty = $derived(!sameSource(draft(), source));
	const summary = $derived(describeSource(source));
	const appliedCount = $derived(filterCount(source.search.filters));
	const showSource = $derived(
		hydrus ||
			source.search.filters.fileSource !== undefined ||
			draftFilters.fileSource !== undefined
	);

	const apply = () => onapply(draft());
	const useAll = () => onapply(emptySource());
</script>

<div class="picker">
	<div class="row">
		<div class="tags">
			<TagSearch
				bind:value={draftTags}
				{dirty}
				blocked={invalid ? 'Fix the filters first.' : undefined}
				onsubmit={apply}
				source={tagSource}
				{placeholder}
			/>
		</div>
		<button
			type="button"
			class="filters-button"
			aria-haspopup="dialog"
			aria-expanded={open}
			onclick={() => (open = true)}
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
	<p class="summary">
		<span class="visually-hidden">Pool:</span>
		<button type="button" class="link" onclick={() => (open = true)}>{summary}</button>
		{#if !isEmptySource(source)}
			<span aria-hidden="true">·</span>
			<button type="button" class="link" onclick={useAll}>Use all media</button>
		{/if}
	</p>
</div>

<SearchFilters
	bind:filters={draftFilters}
	bind:open
	bind:invalid
	onapply={apply}
	{sections}
	hydrus={showSource}
	{hydrusOffline}
/>

<style>
	.picker {
		max-width: 56rem;
		margin: 0 auto;
	}

	.row {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
	}

	.tags {
		flex: 1;
		min-width: 0;
	}

	/* As /media's: secondary to Search, white, bordered, the same height as the search box */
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

	/* The applied pool, as a quiet line that opens the panel */
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.375rem;
		margin: 0.125rem 0 0;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;
	}

	.link {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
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
</style>
