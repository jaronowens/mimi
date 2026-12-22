<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { Agreement, MediaNode, TagAffinityView } from '@mimi/api-types';
	import { createApi } from '#lib/api/index.ts';
	import type { AffinityOrder } from '#lib/api/rank.ts';
	import ExclusionsEditor from '#lib/components/rank/ExclusionsEditor.svelte';
	import { searchHref } from '#lib/gridURL.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const api = createApi(fetch);

	// The pool the ranker was showing comes along in the URL, so "Back to ranking" returns to it
	const backHref = $derived(page.url.search ? `/rank${page.url.search}` : '/rank');

	let error = $state('');
	let note = $state('');
	const fail = (e: unknown) => (error = e instanceof Error ? e.message : String(e));

	/* --- Affinities --- */

	const ORDERS: { value: AffinityOrder; label: string }[] = [
		{ value: 'confident', label: 'Most confident' },
		{ value: 'affinity', label: 'Highest affinity' },
		{ value: 'uncertain', label: 'Least certain' }
	];
	let order = $state<AffinityOrder>('confident');
	let reverse = $state(false);
	let count = $state(50);
	let tags = $derived<TagAffinityView[]>(data.tags);

	async function loadTags(): Promise<void> {
		try {
			tags = await api.rank.listTags({ order, count, reverse });
		} catch (e) {
			fail(e);
		}
	}

	const tagHref = (name: string) =>
		searchHref(
			{ pathname: '/media', search: '' },
			{ tags: [{ kind: 'tag', name, negated: false }], filters: {}, sort: 'id' }
		);
	const fixed = (n: number) => n.toFixed(2);

	/* --- Exclusions and rebuild --- */

	// The editor handles only the caller's `excluded` rules for now; Save keeps their content and identity rules as
	// they are, except where an exclusion now names the same pattern.
	const exclusions = $derived(
		data.tagKinds.rules.filter((rule) => rule.kind === 'excluded').map((rule) => rule.pattern)
	);

	let saving = $state(false);
	let rebuilding = $state(false);

	async function saveExclusions(patterns: string[]): Promise<void> {
		saving = true;
		error = '';
		try {
			const others = data.tagKinds.rules.filter(
				(rule) => rule.kind !== 'excluded' && !patterns.includes(rule.pattern)
			);
			await api.rank.putTagKinds([
				...others,
				...patterns.map((pattern) => ({ pattern, kind: 'excluded' as const }))
			]);
			await invalidateAll();
			await loadTags();
			note = 'Saved. Every affinity was rebuilt without the excluded tags.';
		} catch (e) {
			fail(e);
		} finally {
			saving = false;
		}
	}

	async function rebuild(): Promise<void> {
		rebuilding = true;
		error = '';
		try {
			await api.rank.rebuild();
			await loadTags();
			note = 'Rebuilt from every comparison.';
		} catch (e) {
			fail(e);
		} finally {
			rebuilding = false;
		}
	}

	const suggest = (text: string) =>
		api.tags.suggestTags(text, { count: 8 }).then((list) => list.map((tag) => tag.name));

	/* --- Agreement --- */

	let agreement = $state<Agreement | null>(null);
	let checking = $state(false);

	async function checkAgreement(): Promise<void> {
		checking = true;
		error = '';
		try {
			agreement = await api.rank.getAgreement(5);
			fetchNodes([...agreement.aboveModel, ...agreement.belowModel].map((item) => item.mediaID));
		} catch (e) {
			fail(e);
		} finally {
			checking = false;
		}
	}

	const reading = (correlation: number | null): string =>
		correlation === null
			? 'Not enough rated media yet (needs 10).'
			: correlation >= 0.5
				? 'Your tags predict your ratings well.'
				: correlation >= 0.2
					? 'Your tags predict your ratings somewhat.'
					: 'Your tags don’t predict your ratings yet.';

	/* --- Thumbnails for history and agreement: fetched after the page shows, six at a time --- */

	let nodes = $state<Record<number, MediaNode | 'failed'>>({});

	async function fetchNodes(ids: number[]): Promise<void> {
		const wanted = [...new Set(ids)].filter((id) => !(id in nodes));
		let next = 0;
		const worker = async () => {
			while (next < wanted.length) {
				const id = wanted[next++];
				try {
					nodes[id] = await api.media.getMedia(id);
				} catch {
					nodes[id] = 'failed';
				}
			}
		};
		await Promise.all(Array.from({ length: Math.min(6, wanted.length) }, worker));
	}

	$effect(() => {
		fetchNodes(data.comparisons.flatMap((c) => [c.left, c.right]));
	});

	const SYMBOL = { left: '>', right: '<', draw: '=' } as const;
	const RESULT_TEXT = { left: 'beat', right: 'lost to', draw: 'drew with' } as const;
</script>

{#snippet thumb(id: number)}
	{@const node = nodes[id]}
	<a class="thumb" href={`/media/${id}`}>
		{#if node && node !== 'failed' && node.isVideo}
			<!-- The API has no thumbnails for videos: show the first frame, as MediaThumb does -->
			<video
				src={node.previewURL}
				muted
				playsinline
				preload="metadata"
				aria-label={node.name ?? `Media ${id}`}
			></video>
		{:else if node && node !== 'failed'}
			<img src={node.previewURL} alt={node.name ?? `Media ${id}`} loading="lazy" />
		{:else}
			<span>#{id}</span>
		{/if}
	</a>
{/snippet}

<svelte:head>
	<title>Ranking model</title>
</svelte:head>

<header class="top">
	<h1>Ranking model</h1>
	<a href={backHref}>Back to ranking</a>
</header>

<p class="message" class:error={error !== ''} role="status">{error || note}</p>

<div class="cards">
	<section class="card affinities">
		<h2>Tag affinities</h2>
		<div class="controls">
			<label>
				Order
				<select bind:value={order} onchange={loadTags}>
					{#each ORDERS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</label>
			<label><input type="checkbox" bind:checked={reverse} onchange={loadTags} /> Reverse</label>
			<label>
				Show
				<select bind:value={count} onchange={loadTags}>
					{#each [25, 50, 100, 250] as n (n)}<option value={n}>{n}</option>{/each}
				</select>
			</label>
		</div>
		{#if tags.length === 0}
			<p class="hint">No affinities yet. They appear once you've compared a few pairs.</p>
		{:else}
			<table>
				<thead>
					<tr>
						<th scope="col">Tag</th>
						<th scope="col" class="num">Affinity</th>
						<th scope="col" class="num" title="Uncertainty">σ</th>
						<th scope="col" class="num" title="Affinity − 3σ: orders Most confident">Lower</th>
						<th scope="col" class="num" title="Comparisons that changed it">n</th>
					</tr>
				</thead>
				<tbody>
					{#each tags as tag (tag.name)}
						<tr>
							<td><a href={tagHref(tag.name)}>{tag.name}</a></td>
							<td class="num" class:positive={tag.affinity > 0} class:negative={tag.affinity < 0}>
								{fixed(tag.affinity)}
							</td>
							<td class="num">{fixed(tag.sigma)}</td>
							<td class="num">{fixed(tag.lowerBound)}</td>
							<td class="num">{tag.comparisons}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>

	<div class="side">
		<section class="card">
			<h2>Exclusions</h2>
			<p class="hint">
				Excluded tags take no part in comparisons, matchups or rank scores. <code>meta:</code> and
				<code>page:</code> tags are excluded by default.
			</p>
			<ExclusionsEditor
				patterns={exclusions}
				namespaces={data.namespaces}
				{suggest}
				onsave={saveExclusions}
				{saving}
			/>
		</section>

		<section class="card">
			<h2>Rebuild</h2>
			<p class="hint">
				Replays every comparison with the tags media has now. Worth doing after retagging.
			</p>
			<button type="button" class="button" onclick={rebuild} disabled={rebuilding}>
				{rebuilding ? 'Rebuilding…' : 'Rebuild'}
			</button>
		</section>

		<section class="card">
			<h2>Agreement with your ratings</h2>
			<p class="hint">Whether the media your tags favor is the media you rate highly.</p>
			<button type="button" class="button" onclick={checkAgreement} disabled={checking}>
				{checking ? 'Checking…' : 'Check'}
			</button>
			{#if agreement}
				<p class="reading">
					{reading(agreement.correlation)}
					<span class="hint">
						{agreement.items} rated items{#if agreement.correlation !== null}, correlation {fixed(
								agreement.correlation
							)}{/if}.
					</span>
				</p>
				{#each [{ title: 'Rated higher than their tags predict', list: agreement.aboveModel }, { title: 'Rated lower than their tags predict', list: agreement.belowModel }] as group (group.title)}
					{#if group.list.length > 0}
						<h3>{group.title}</h3>
						<ul class="thumbs">
							{#each group.list as item (item.mediaID)}
								<li>
									{@render thumb(item.mediaID)}
									<span class="caption">★{item.rating} · {fixed(item.rankScore)}</span>
								</li>
							{/each}
						</ul>
					{/if}
				{/each}
			{/if}
		</section>
	</div>

	<section class="card history">
		<h2>Recent comparisons</h2>
		{#if data.comparisons.length === 0}
			<p class="hint">No comparisons yet.</p>
		{:else}
			<ol class="pairs">
				{#each data.comparisons as c (c.id)}
					<li>
						{@render thumb(c.left)}
						<span class="result" title={`Left ${RESULT_TEXT[c.result]} right`}>
							{SYMBOL[c.result]}<span class="visually-hidden">{RESULT_TEXT[c.result]}</span>
						</span>
						{@render thumb(c.right)}
						<time datetime={new Date(c.createdAt).toISOString()}>
							{new Date(c.createdAt).toLocaleString(undefined, {
								dateStyle: 'short',
								timeStyle: 'short'
							})}
						</time>
					</li>
				{/each}
			</ol>
		{/if}
	</section>
</div>

<style>
	.top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;

		& h1 {
			margin: 0;
		}

		& a {
			color: var(--sea-blue);
			font-weight: 700;
		}
	}

	.message {
		min-height: 1.25rem;
		margin: 0.25rem 0 0.75rem;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;

		&.error {
			color: var(--rose);
			font-weight: 700;
		}
	}

	.cards {
		display: grid;
		gap: 1rem;
	}

	@media (min-width: 900px) {
		.cards {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
			align-items: start;
		}

		.history {
			grid-column: 1 / -1;
		}
	}

	.side {
		display: grid;
		gap: 1rem;
	}

	.card {
		padding: 1rem;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: var(--nimbus);

		& h2 {
			margin: 0 0 0.5rem;
			font-family: var(--lato);
			font-size: 1.125rem;
			color: var(--navy);
		}

		& h3 {
			margin: 0.75rem 0 0.25rem;
			font-size: 0.875rem;
			color: color-mix(in srgb, var(--navy) 80%, transparent);
		}
	}

	.hint {
		margin: 0 0 0.5rem;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		margin-bottom: 0.5rem;
		font-size: 0.875rem;

		& select {
			margin-left: 0.25rem;
			padding: 0.25rem;
			border: 1px solid var(--periwinkle);
			border-radius: 6px;
			background: #fff;
			font: inherit;
		}
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;

		& th,
		& td {
			padding: 0.25rem 0.375rem;
			border-bottom: 1px solid var(--periwinkle);
			text-align: left;
		}

		& .num {
			text-align: right;
			font-variant-numeric: tabular-nums;
		}

		& a {
			color: var(--navy);
			word-break: break-word;
		}

		& .positive {
			color: var(--sea-blue);
		}

		& .negative {
			color: var(--rose);
		}
	}

	.button {
		padding: 0.375rem 0.875rem;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: #fff;
		color: var(--navy);
		font: inherit;
		font-weight: 700;
		cursor: pointer;

		&:hover:not(:disabled) {
			border-color: var(--sea-blue);
		}

		&:disabled {
			opacity: 0.6;
			cursor: progress;
		}
	}

	.reading {
		margin: 0.5rem 0 0;
		font-weight: 700;
		color: var(--navy);

		& .hint {
			display: block;
			margin: 0;
			font-weight: 400;
		}
	}

	.thumbs,
	.pairs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.thumbs li {
		display: grid;
		justify-items: center;
		gap: 0.125rem;
	}

	.caption {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
	}

	.pairs li {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.25rem 0.5rem;
		border-radius: 6px;
		background: #fff;

		& time {
			font-size: 0.75rem;
			color: color-mix(in srgb, var(--navy) 60%, transparent);
		}
	}

	.thumb {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 4rem;
		height: 4rem;
		border-radius: 4px;
		background: var(--periwinkle);
		color: var(--navy);
		font-size: 0.75rem;
		overflow: hidden;

		& img,
		& video {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}
	}

	.result {
		font-weight: 700;
		font-size: 1.125rem;
		color: var(--navy);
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
</style>
