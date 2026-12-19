<script lang="ts">
	import { pageInfo } from '#lib/paging.ts';

	interface Props {
		offset: number;
		count: number;
		total: number;
		/** The link for the page starting at an offset. */
		href: (offset: number) => string;
	}

	let { offset, count, total, href }: Props = $props();

	const info = $derived(pageInfo({ offset, count, total }));
</script>

<!-- Links, not buttons: client-side routing, and the back button returns to the previous page -->
<nav class="pager" aria-label="Pages">
	{#if info.prev !== null}
		<a href={href(info.prev)} rel="prev">Previous</a>
	{:else}
		<span class="disabled">Previous</span>
	{/if}
	<span class="position">
		{#if info.total > 0}{info.first}–{info.last} of {info.total}{:else}No items{/if}
	</span>
	{#if info.next !== null}
		<a href={href(info.next)} rel="next">Next</a>
	{:else}
		<span class="disabled">Next</span>
	{/if}
</nav>

<style>
	.pager {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		margin: 1rem 0;
	}

	.disabled {
		color: #888;
	}
</style>
