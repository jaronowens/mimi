<script lang="ts">
	import type { MediaNode } from '@mimi/api-types';
	import { hasFile } from '#lib/media.ts';

	let { node }: { node: MediaNode } = $props();

	let video: HTMLVideoElement | undefined = $state();

	// The API has no thumbnails for videos, so a video shows its first frame (preload="metadata") and plays on hover
	const play = () => {
		// play() rejects if the pointer leaves (pause) before it starts; that's expected
		video?.play().catch(() => {});
	};
	const stop = () => {
		if (!video) return;
		video.pause();
		video.currentTime = 0;
	};
</script>

<div class="thumb">
	{#if !hasFile(node)}
		<div class="placeholder">
			<span>No file</span>
			{#if node.name}<span class="name">{node.name}</span>{/if}
		</div>
	{:else if node.isVideo}
		<video
			bind:this={video}
			src={node.imageURL}
			muted
			loop
			playsinline
			preload="metadata"
			onpointerenter={play}
			onpointerleave={stop}
		></video>
		<svg class="video-icon" viewBox="0 0 24 24" aria-label="Video" role="img">
			<path d="M8 5v14l11-7z" />
		</svg>
	{:else}
		<img src={node.previewURL} alt={node.name} loading="lazy" />
	{/if}
</div>

<style>
	.thumb {
		position: relative;
		aspect-ratio: 1;
		border-radius: 4px;
		overflow: hidden;
		background: #2224;
	}

	img,
	video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.placeholder {
		height: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		color: #888;
		font-size: 0.875rem;
		padding: 0.5rem;
		text-align: center;
	}

	.name {
		word-break: break-all;
	}

	.video-icon {
		position: absolute;
		top: 0.4rem;
		right: 0.4rem;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0.2rem;
		border-radius: 50%;
		fill: white;
		background: #0009;
		pointer-events: none;
	}
</style>
