<script lang="ts">
	import type { MediaNode } from '@mimi/api-types';
	import { hasFile } from '#lib/media.ts';

	let { node }: { node: MediaNode } = $props();
</script>

<div class="view">
	{#if !hasFile(node)}
		<p class="none">This item has no file.</p>
	{:else if node.isVideo}
		<!-- Media in the collection has no caption files to offer -->
		<!-- svelte-ignore a11y_media_has_caption -->
		<video src={node.imageURL} controls playsinline preload="metadata"></video>
	{:else}
		<img src={node.imageURL} alt={node.name} />
	{/if}
</div>

<style>
	.view {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 0;
	}

	img,
	video {
		max-width: 100%;
		max-height: 80vh;
		object-fit: contain;
		display: block;
	}

	.none {
		color: #888;
	}
</style>
