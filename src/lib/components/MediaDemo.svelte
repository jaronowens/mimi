<script lang="ts">
	interface Props {
		imageURL: string;
		previewURL: string;
		isVideo?: boolean;
		alt?: string;
	}

	let { imageURL, previewURL, isVideo = false, alt = '' }: Props = $props();
</script>

{#if isVideo}
	<video src={imageURL} autoplay muted loop playsinline></video>
{:else}
	<img src={previewURL} {alt} loading="lazy" />
{/if}

<style>
	img,
	video {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		display: block;
		border-radius: 4px;
	}
</style>
