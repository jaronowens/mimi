<script lang="ts">
	import type { MediaNode } from '@mimi/api-types';
	import { hasFile } from '#lib/media.ts';
	import MediaThumb from './MediaThumb.svelte';

	interface Props {
		items: MediaNode[];
		/** The detail page link for an item, given its index in `items`. */
		detailHref?: (node: MediaNode, index: number) => string;
	}

	let { items, detailHref = (node) => `/media/${node.id}` }: Props = $props();
</script>

<div class="grid">
	{#each items as node, index (node.id)}
		{#if hasFile(node)}
			<a class="item" href={detailHref(node, index)}><MediaThumb {node} /></a>
		{:else}
			<div class="item"><MediaThumb {node} /></div>
		{/if}
	{/each}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
	}

	.item {
		display: block;
	}
</style>
