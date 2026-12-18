<script lang="ts">
	import MediaDemo from '#lib/components/MediaDemo.svelte';
	import { hasFile } from '#lib/media.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// GET /media only returns media with a file (local or loaned from Hydrus); the filter narrows the type
	const media = $derived(data.media.filter(hasFile));
</script>

<svelte:head>
	<title>Media demo</title>
</svelte:head>

<h1>Media demo</h1>
<p>{data.media.length} of {data.total} items from <code>/media</code></p>

<div class="grid">
	{#each media as item (item.id)}
		<MediaDemo imageURL={item.imageURL} previewURL={item.previewURL} isVideo={item.isVideo} alt={item.name} />
	{/each}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 1rem;
	}
</style>
