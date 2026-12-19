<!--
	Test wrapper for SearchFilters: binds its draft, `open` and `invalid`, and reports every change through `onstate`, so
	component tests can read the bound values. `replaceWith` swaps the draft from outside, as a navigation would.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import SearchFilters from '#lib/components/search/SearchFilters.svelte';
	import type { MediaFilters, MediaSort, Section } from '#lib/mediaSearch.ts';

	export interface HarnessState {
		filters: MediaFilters;
		sort: MediaSort;
		open: boolean;
		invalid: boolean;
	}

	interface Props {
		filters?: MediaFilters;
		sort?: MediaSort;
		open?: boolean;
		inline?: boolean;
		hydrus?: boolean;
		hydrusOffline?: boolean;
		sections?: readonly Section[];
		onapply?: () => void;
		onstate: (state: HarnessState) => void;
		/** When given, a "Replace" button sets the draft's filters to this. */
		replaceWith?: MediaFilters;
	}

	let {
		filters: initialFilters = {},
		sort: initialSort = 'id',
		open: initialOpen = false,
		onapply = () => {},
		onstate,
		replaceWith,
		...rest
	}: Props = $props();

	// The props are only starting values: the harness owns the draft after that
	let filters = $state(untrack(() => initialFilters));
	let sort = $state(untrack(() => initialSort));
	let open = $state(untrack(() => initialOpen));
	let invalid = $state(false);

	$effect(() => {
		onstate({ filters: $state.snapshot(filters), sort, open, invalid });
	});
</script>

<button type="button" onclick={() => (open = true)}>Open filters</button>
{#if replaceWith}
	<button type="button" onclick={() => (filters = replaceWith)}>Replace</button>
{/if}
<SearchFilters bind:filters bind:sort bind:open bind:invalid {onapply} {...rest} />
