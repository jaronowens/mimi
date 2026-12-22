<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { MediaDetail, UserMediaChange } from '@mimi/api-types';
	import MediaView from './MediaView.svelte';
	import MediaInfo from './MediaInfo.svelte';

	interface Props {
		node: MediaDetail;
		onuserchange?: (change: UserMediaChange) => void;
		saving?: boolean;
		/** Shown above the info panel, for page controls such as a back link. */
		controls?: Snippet;
		/** Laid over the media, for the previous and next arrows. */
		overlay?: Snippet;
	}

	let { node, onuserchange, saving = false, controls, overlay }: Props = $props();
</script>

<div class="viewer">
	<div class="stage">
		<MediaView {node} />
		{@render overlay?.()}
	</div>
	<div class="side">
		{@render controls?.()}
		<MediaInfo {node} {onuserchange} {saving} />
	</div>
</div>

<style>
	.viewer {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20rem;
		gap: 1.5rem;
		align-items: start;
	}

	.stage {
		position: relative;
		min-width: 0;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	@media (max-width: 800px) {
		.viewer {
			grid-template-columns: 1fr;
		}
	}
</style>
