<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { Matchup, MediaNode, TagKinds } from '@mimi/api-types';
	import { ApiError, createApi } from '#lib/api/index.ts';
	import MediaSourcePicker from '#lib/components/search/MediaSourcePicker.svelte';
	import RankSide from '#lib/components/rank/RankSide.svelte';
	import { withoutParam } from '#lib/gridURL.ts';
	import { createLightbox } from '#lib/lightbox.ts';
	import { sourceParams, sourceQuery, type MediaSource } from '#lib/mediaSource.ts';
	import {
		NO_TAG_KINDS,
		UndoStack,
		buildChips,
		counterChanges,
		emptyTally,
		keyAction,
		type Answer,
		type ShownMatchup
	} from '#lib/rank.ts';
	import { loadPredictions, savePool, savePredictions } from '#lib/rankPrefs.svelte.ts';
	import { session } from '#lib/session.svelte.ts';
	import { createTagSource } from '#lib/tagSuggest.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const api = createApi(fetch);
	const tagSource = createTagSource(api);

	// Settings are per user; single-user mode is `default`
	const user = $derived(
		session.state.status === 'signedIn' ? session.state.user.username : 'default'
	);

	/* --- The matchup on screen, reset from the load on every navigation --- */

	let current = $derived<ShownMatchup | null>(data.matchup);
	let noPair = $derived(data.noPair);

	// One visit's undo stack and tally. Applying a new pool is a new visit.
	const stack = new UndoStack();
	let tally = $state(emptyTally());
	$effect(() => {
		void data.source;
		stack.clear();
		tally = emptyTally();
	});

	// The pool in the URL is the remembered one: Rankings in the header comes back to it
	$effect(() => {
		if (data.errors.length === 0) savePool(user, data.source);
	});

	/* --- Tag kinds and predictions --- */

	let kinds = $state<TagKinds>(NO_TAG_KINDS);
	let affinities = $state<Map<string, number>>(new Map());
	let predictions = $state(false);
	$effect(() => {
		predictions = loadPredictions(user);
	});

	const loadKinds = () =>
		api.rank.getTagKinds().then(
			(result) => (kinds = result),
			() => {} // the italics are a hint; the ranker works without them
		);
	const loadAffinities = () =>
		api.rank.listTags({ order: 'affinity', count: 1000 }).then(
			(tags) => (affinities = new Map(tags.map((tag) => [tag.name, tag.affinity]))),
			() => {}
		);

	$effect(() => {
		loadKinds();
	});
	// Affinities are only fetched while predictions show
	$effect(() => {
		if (predictions) loadAffinities();
	});

	const togglePredictions = () => {
		predictions = !predictions;
		savePredictions(user, predictions);
	};

	const chipsFor = (side: MediaNode, other: MediaNode) =>
		buildChips(side, other, { kinds, affinities, predictions });

	/* --- Answering --- */

	let busy = $state(false);
	let error = $state('');
	let note = $state('');
	let flash = $state<{ left: 'win' | 'draw' | null; right: 'win' | 'draw' | null }>({
		left: null,
		right: null
	});
	const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

	const poolParams = () => ({ ...sourceParams(data.source), include: 'rank' });

	async function nextMatchup(): Promise<void> {
		try {
			current = await api.rank.getMatchup(poolParams());
			noPair = false;
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				current = null;
				noPair = true;
			} else throw e;
		}
	}

	async function answer(result: Answer): Promise<void> {
		if (busy || !current) return;
		busy = true;
		error = '';
		note = '';
		const shown = current;
		try {
			if (result === 'skip') {
				tally.skipped++;
			} else {
				const comparison = await api.rank.recordComparison({
					left: shown.left.id,
					right: shown.right.id,
					result
				});
				stack.push({ comparisonID: comparison.id, matchup: shown });
				tally.compared++;
				flash = {
					left: result === 'left' ? 'win' : result === 'draw' ? 'draw' : null,
					right: result === 'right' ? 'win' : result === 'draw' ? 'draw' : null
				};
			}
			// The comparison is stored, so matchmaking sees it; the rest runs alongside
			const counters = api.media.updateUserMedia(counterChanges(shown, result)).catch(() => {
				note = 'Counted the answer, but not the views.';
			});
			await Promise.all([
				counters,
				result === 'skip' ? undefined : pause(150),
				nextMatchup(),
				predictions ? loadAffinities() : undefined
			]);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			flash = { left: null, right: null };
			busy = false;
		}
	}

	async function undo(): Promise<void> {
		if (busy) return;
		busy = true;
		error = '';
		note = '';
		try {
			const removed = await api.rank.undoLatest();
			tally.undone++;
			let restored = stack.undo(removed);
			if (!restored) {
				// Undone past this visit: show the pair again, without a probability
				const [left, right] = await Promise.all(
					[removed.left, removed.right].map((id) => api.media.getMedia(id, { include: 'rank' }))
				);
				restored = { left, right, winProbability: null };
			}
			current = restored;
			noPair = false;
			if (predictions) await loadAffinities();
			note = `Undid that ${removed.result === 'draw' ? 'draw' : 'pick'}.`;
		} catch (e) {
			if (e instanceof ApiError && e.status === 404) note = 'Nothing to undo.';
			else error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	/* --- The lightbox and keys --- */

	const galleryID = $props.id();
	const lb = createLightbox(galleryID);
	beforeNavigate(lb.close);
	let leftLink = $state<HTMLAnchorElement>();

	let filtersOpen = $state(false);

	function onkeydown(event: KeyboardEvent): void {
		const action = keyAction(event, {
			lightboxOpen: document.body.classList.contains('glightbox-open'),
			dialogOpen: filtersOpen
		});
		if (action === null) return;
		event.preventDefault();
		if (action === 'undo') undo();
		else if (action === 'open') leftLink?.click();
		else answer(action);
	}

	/* --- The pool --- */

	const applyPool = (source: MediaSource) => {
		const query = sourceQuery(source);
		goto(query ? `/rank?${query}` : '/rank', { refreshAll: true });
	};

	const modelHref = $derived(page.url.search ? `/rank/model${page.url.search}` : '/rank/model');
	const probability = (m: Pick<Matchup, 'winProbability'> | ShownMatchup) =>
		m.winProbability === null ? null : Math.round(m.winProbability * 100);
</script>

<svelte:head>
	<title>Rankings</title>
</svelte:head>

<svelte:window {onkeydown} />

<div class="ranker">
	<header class="top">
		<h1>Rankings</h1>
		<a class="model-link" href={modelHref}>Model</a>
	</header>

	<MediaSourcePicker
		source={data.source}
		onapply={applyPool}
		{tagSource}
		hydrus={data.hydrus != null}
		hydrusOffline={data.hydrus?.online === false}
		bind:open={filtersOpen}
	/>

	{#if data.errors.length > 0}
		<section class="notice" role="alert">
			<h2>This pool can't be used</h2>
			<ul class="errors">
				{#each data.errors as e (e.param)}
					<li>
						<span>{e.message}</span>
						<a href={withoutParam(page.url, e.param)}>Remove this filter</a>
					</li>
				{/each}
			</ul>
			<a href="/rank">Use all media</a>
		</section>
	{:else if noPair || !current}
		<section class="notice">
			<h2>This pool can't make a pair</h2>
			<p>
				It needs at least two images with three or more content tags, differing by at least one
				content tag on each side.
			</p>
			<button type="button" class="text-button" onclick={() => (filtersOpen = true)}>
				Change the filters
			</button>
		</section>
	{:else}
		<div class="pair" {@attach lb.attach(() => current)}>
			<RankSide
				node={current.left}
				chips={chipsFor(current.left, current.right)}
				{predictions}
				flash={flash.left}
				{galleryID}
				label="Left"
				bind:link={leftLink}
			/>
			<RankSide
				node={current.right}
				chips={chipsFor(current.right, current.left)}
				{predictions}
				flash={flash.right}
				{galleryID}
				label="Right"
			/>
		</div>

		<div class="controls">
			<div class="answers">
				<button type="button" onclick={() => answer('left')} disabled={busy}>
					<kbd aria-hidden="true">←</kbd> Left wins
				</button>
				<button type="button" onclick={() => answer('draw')} disabled={busy}>
					<kbd aria-hidden="true">↑</kbd> Draw
				</button>
				<button type="button" onclick={() => answer('skip')} disabled={busy}>
					<kbd aria-hidden="true">↓</kbd> Skip
				</button>
				<button type="button" onclick={() => answer('right')} disabled={busy}>
					Right wins <kbd aria-hidden="true">→</kbd>
				</button>
				<button type="button" class="undo" onclick={undo} disabled={busy}>
					<kbd aria-hidden="true">⌫</kbd> Undo
				</button>
			</div>
			<div class="status">
				<label class="switch">
					<input type="checkbox" role="switch" checked={predictions} onchange={togglePredictions} />
					Show predictions
				</label>
				{#if predictions}
					{@const p = probability(current)}
					<span>{p === null ? 'Left: —' : `Left: ${p}%`}</span>
				{/if}
				<span>
					{tally.compared} compared · {tally.skipped} skipped · {tally.undone} undone
				</span>
			</div>
		</div>
	{/if}

	<p class="message" class:error={error !== ''} role="status">{error || note}</p>
</div>

<style>
	.ranker {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr) auto auto;
		gap: 0.75rem;
		height: calc(100dvh - 7rem);
		min-height: 32rem;
	}

	.top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		max-width: 56rem;
		width: 100%;
		margin: 0 auto;

		& h1 {
			margin: 0;
		}
	}

	.model-link {
		color: var(--sea-blue);
		font-weight: 700;

		&:hover,
		&:focus-visible {
			color: var(--navy);
		}
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
		min-height: 0;
	}

	.controls {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
	}

	.answers {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;

		& button {
			min-width: 7.5rem;
			padding: 0.5rem 0.875rem;
			border: 1px solid var(--periwinkle);
			border-radius: 6px;
			background: #fff;
			color: var(--navy);
			font: inherit;
			font-weight: 700;
			cursor: pointer;
			transition:
				border-color 125ms ease-in-out,
				background-color 125ms ease-in-out;

			&:hover:not(:disabled) {
				border-color: var(--sea-blue);
				background: color-mix(in srgb, var(--periwinkle) 35%, #fff);
			}

			&:focus-visible {
				outline: 2px solid var(--sea-blue);
				outline-offset: 2px;
			}

			&:disabled {
				cursor: progress;
				opacity: 0.6;
			}
		}

		& .undo {
			min-width: 0;
			font-weight: 400;
		}
	}

	kbd {
		padding: 0 0.25rem;
		border: 1px solid var(--periwinkle);
		border-radius: 3px;
		font-family: var(--mono, ui-monospace, monospace);
		font-size: 0.75rem;
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 0.25rem 1rem;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
	}

	.switch {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		cursor: pointer;
	}

	.message {
		min-height: 1.25rem;
		margin: 0;
		text-align: center;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;

		&.error {
			color: var(--rose);
			font-weight: 700;
		}
	}

	.notice {
		align-self: start;
		max-width: 40rem;
		margin: 2rem auto;
		padding: 1.5rem;
		border-radius: 6px;
		background: color-mix(in srgb, var(--periwinkle) 45%, transparent);
		color: color-mix(in srgb, var(--navy) 80%, transparent);
		text-align: center;

		& h2 {
			margin: 0 0 0.5rem;
			font-family: var(--lato);
			font-size: 1.125rem;
			color: var(--navy);
		}

		& p {
			margin: 0 0 0.75rem;
		}

		& a,
		& .text-button {
			color: var(--sea-blue);
			font-weight: 700;

			&:hover,
			&:focus-visible {
				color: var(--navy);
			}
		}

		&[role='alert'] h2 {
			color: var(--rose);
		}
	}

	.text-button {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}

	.errors {
		margin: 0 0 1rem;
		padding: 0;
		list-style: none;

		& li {
			display: flex;
			flex-wrap: wrap;
			justify-content: center;
			gap: 0.25rem 0.75rem;
			margin-bottom: 0.5rem;
		}
	}

	@media (pointer: coarse) {
		kbd {
			display: none;
		}
	}

	@media (max-width: 700px) {
		.ranker {
			height: auto;
		}

		.pair {
			grid-template-columns: 1fr;

			& :global(.image) {
				max-height: 45vh;
			}
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.answers button {
			transition: none;
		}
	}
</style>
