<script lang="ts">
	import type { MediaNode } from '@mimi/api-types';
	import { beforeNavigate } from '$app/navigation';
	import { hasFile } from '#lib/media.ts';
	import { escapeHTML } from '#lib/html.ts';
	import { createLightbox } from '#lib/lightbox.ts';
	import MediaThumb from './MediaThumb.svelte';

	interface Props {
		items: MediaNode[];
		/** Open items in a lightbox. Without it, items link to their detail page. */
		lightbox?: boolean;
		/** The detail page link for an item. */
		detailHref?: (node: MediaNode) => string;
	}

	let { items, lightbox = true, detailHref = (node) => `/media/${node.id}` }: Props = $props();

	// Unique per grid, so two grids on one page are two galleries
	const galleryID = $props.id();
	const lb = createLightbox(galleryID);

	// The lightbox lives in <body>, outside the page: close it before leaving (for example by its "Open details" link)
	beforeNavigate(lb.close);

	// GLightbox inserts the title and description as HTML
	const description = (node: MediaNode) =>
		`<a class="lightbox-details" href="${escapeHTML(detailHref(node))}">Open details</a>`;
</script>

<div class="grid" {@attach lightbox ? lb.attach(() => items) : undefined}>
	{#each items as node (node.id)}
		{#if !hasFile(node)}
			<div class="item"><MediaThumb {node} /></div>
		{:else if lightbox}
			<a
				class="item glightbox"
				href={node.imageURL}
				data-gallery={galleryID}
				data-type={node.isVideo ? 'video' : 'image'}
				data-title={escapeHTML(node.name)}
				data-description={description(node)}
			>
				<MediaThumb {node} />
			</a>
		{:else}
			<a class="item" href={detailHref(node)}><MediaThumb {node} /></a>
		{/if}
	{/each}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
		gap: 0.75rem;
	}

	.item {
		display: block;
	}
</style>
