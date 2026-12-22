<script lang="ts">
	import type { UserMediaChange } from '@mimi/api-types';
	import { afterNavigate, goto, preloadData } from '$app/navigation';
	import { createApi, ApiError } from '#lib/api/index.ts';
	import MediaViewer from '#lib/components/media/MediaViewer.svelte';
	import { stepHref } from '#lib/gridURL.ts';
	import { hasFile } from '#lib/media.ts';
	import { stepKey, type Neighbour } from '#lib/mediaStep.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Follows the load's data, and is overwritten with the API's answer after a rating or reaction change
	let media = $derived(data.media);
	let saving = $state(false);
	let saveError: string | null = $state(null);

	// Stepping to another item keeps this component, so its error must not carry over
	afterNavigate(() => {
		saveError = null;
	});

	const changeUser = async (change: UserMediaChange) => {
		saving = true;
		saveError = null;
		try {
			const [row] = await createApi(fetch).media.updateUserMedia([change]);
			const { mediaID: _, ...values } = row;
			media = { ...media, user: values };
		} catch (e) {
			// A 401 is handled by the layout (it redirects to log in)
			saveError = e instanceof ApiError ? e.message : 'Saving failed';
		} finally {
			saving = false;
		}
	};

	/* --- Stepping through the search --- */

	const href = (step: Neighbour | null) =>
		step ? stepHref(step.node.id, data.from, step.at) : null;
	const prevHref = $derived(href(data.neighbours?.prev ?? null));
	const nextHref = $derived(href(data.neighbours?.next ?? null));

	// Steps replace the history entry, so the browser's Back returns to the grid rather than through every item seen.
	// The scroll position and focus stay put, so stepping feels like changing slides.
	const step = (target: string | null) => {
		if (target) goto(target, { replace: true, reset: false });
	};

	const onkeydown = (event: KeyboardEvent) => {
		const way = stepKey(event);
		if (way === null) return;
		const target = way === 'prev' ? prevHref : nextHref;
		if (!target) return;
		event.preventDefault();
		step(target);
	};

	// Load the neighbours ahead of time (their data, and an image's file), so a step shows at once
	$effect(() => {
		for (const [target, neighbour] of [
			[prevHref, data.neighbours?.prev],
			[nextHref, data.neighbours?.next]
		] as const) {
			if (!target || !neighbour) continue;
			preloadData(target);
			if (hasFile(neighbour.node) && !neighbour.node.isVideo)
				new Image().src = neighbour.node.imageURL;
		}
	});
</script>

<svelte:head>
	<title>{media.name ?? `Media ${media.id}`}</title>
</svelte:head>

<svelte:window {onkeydown} />

<MediaViewer node={media} onuserchange={changeUser} {saving}>
	{#snippet controls()}
		<div class="nav">
			<a href={data.back}>← Back to grid</a>
			{#if data.neighbours}
				<span class="place">
					{(data.neighbours.at + 1).toLocaleString()} of {data.neighbours.total.toLocaleString()}
				</span>
			{/if}
		</div>
		{#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
	{/snippet}
	{#snippet overlay()}
		{#if prevHref}
			<a
				class="arrow prev"
				href={prevHref}
				aria-label="Previous"
				data-sveltekit-replacestate
				data-sveltekit-reset="false"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
			</a>
		{/if}
		{#if nextHref}
			<a
				class="arrow next"
				href={nextHref}
				aria-label="Next"
				data-sveltekit-replacestate
				data-sveltekit-reset="false"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
			</a>
		{/if}
	{/snippet}
</MediaViewer>

<style>
	.nav {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}

	.place {
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
	}

	.error {
		color: #c33;
		margin: 0;
	}

	/* Over the media's left and right edges, clear of a video's control bar at the bottom */
	.arrow {
		position: absolute;
		top: 50%;
		translate: 0 -50%;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 3rem;
		height: 3rem;
		border-radius: 50%;
		background: color-mix(in srgb, var(--navy) 45%, transparent);
		color: #fff;
		opacity: 0.6;
		transition:
			opacity 125ms ease-in-out,
			background-color 125ms ease-in-out;

		& svg {
			width: 1.5rem;
			height: 1.5rem;
			fill: none;
			stroke: currentColor;
			stroke-width: 2.5;
			stroke-linecap: round;
			stroke-linejoin: round;
		}

		&:hover,
		&:focus-visible {
			opacity: 1;
			background: color-mix(in srgb, var(--navy) 70%, transparent);
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	.prev {
		left: 0.5rem;
	}

	.next {
		right: 0.5rem;
	}
</style>
