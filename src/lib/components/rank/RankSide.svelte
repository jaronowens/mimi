<!--
	One side of a tag-ranker matchup (specs/05-tag-ranker): the image, which opens in the page's lightbox and never
	answers, its name, its rank score with predictions on, and its tags as chips.
-->
<script lang="ts">
	import type { MediaNode } from '@mimi/api-types';
	import { chipTint, type Chip } from '#lib/rank.ts';
	import { escapeHTML } from '#lib/html.ts';

	interface Props {
		node: MediaNode;
		chips: Chip[];
		/** Show predictions: the rank score here, and the chips' tint (the chips carry their affinity only then). */
		predictions: boolean;
		/** Briefly marks the side after an answer. */
		flash?: 'win' | 'draw' | null;
		/** The lightbox gallery the image link belongs to. */
		galleryID: string;
		/** "Left" or "Right", for the region's name. */
		label: string;
		/** The image link, so the page can open the lightbox from a key. */
		link?: HTMLAnchorElement;
	}

	let {
		node,
		chips,
		predictions,
		flash = null,
		galleryID,
		label,
		link = $bindable()
	}: Props = $props();

	const score = $derived(
		node.rankScore === null || node.rankScore === undefined ? '—' : node.rankScore.toFixed(2)
	);

	/* A chip's background: blue for liked tags, rose for disliked ones, stronger the further from neutral. */
	function tint(chip: Chip): string | undefined {
		if (chip.state !== 'normal' || chip.affinity === undefined || chip.affinity === 0)
			return undefined;
		const color = chip.affinity > 0 ? 'var(--sea-blue)' : 'var(--rose)';
		const percent = Math.round(chipTint(chip.affinity) * 100);
		return `color-mix(in srgb, ${color} ${percent}%, var(--periwinkle))`;
	}

	const chipTitle = (chip: Chip): string | undefined =>
		chip.state === 'shared'
			? 'On both: cancels out of this comparison'
			: chip.state === 'excluded'
				? 'Excluded from ranking'
				: chip.affinity !== undefined
					? `Affinity ${chip.affinity.toFixed(2)}`
					: undefined;
</script>

<section class="side" class:win={flash === 'win'} class:draw={flash === 'draw'} aria-label={label}>
	<a
		bind:this={link}
		class="image glightbox"
		href={node.imageURL}
		data-gallery={galleryID}
		data-type="image"
		data-title={escapeHTML(node.name ?? '')}
		title="Open full size"
	>
		<img src={node.imageURL} alt={node.name ?? `Media ${node.id}`} />
	</a>
	<div class="info">
		<p class="name">
			<span title={node.name}>{node.name ?? `#${node.id}`}</span>
			{#if predictions}<span class="score">Rank score {score}</span>{/if}
		</p>
		<ul class="chips" aria-label="Tags">
			{#each chips as chip (chip.name)}
				<li
					class="chip"
					class:shared={chip.state === 'shared'}
					class:excluded={chip.state === 'excluded'}
					style:background={tint(chip)}
					title={chipTitle(chip)}
				>
					{chip.name}{#if chip.state !== 'normal'}<span class="visually-hidden">
							{chip.state === 'shared' ? ' (on both)' : ' (excluded)'}
						</span>{/if}
				</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	/* Relative, so the visually hidden chip labels are clipped with the panel rather than widening the page */
	.side {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		min-height: 0;
		border: 3px solid transparent;
		border-radius: 8px;
		background: var(--nimbus);
		overflow: hidden;
		transition: border-color 125ms ease-in-out;

		&.win {
			border-color: var(--sea-blue);
		}

		&.draw {
			border-color: var(--periwinkle);
		}
	}

	.image {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 0;
		cursor: zoom-in;

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: -4px;
		}

		& img {
			max-width: 100%;
			max-height: 100%;
			object-fit: contain;
		}
	}

	.info {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.375rem;
		max-height: 30vh;
		padding: 0.5rem 0.625rem 0.625rem;
		overflow: auto;
	}

	.name {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		margin: 0;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.8125rem;

		& span:first-child {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}

	.score {
		flex: none;
		font-variant-numeric: tabular-nums;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.chip {
		padding: 0.0625rem 0.5rem;
		border-radius: 999px;
		background: var(--periwinkle);
		color: var(--navy);
		font-size: 0.75rem;

		&.shared {
			opacity: 0.35;
			text-decoration: line-through;
		}

		&.excluded {
			opacity: 0.35;
			font-style: italic;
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

	@media (prefers-reduced-motion: reduce) {
		.side {
			transition: none;
		}
	}
</style>
