<!--
	The Advanced Search panel (specs/04-advanced-search): filters and a sort for GET /media, edited as a draft. Nothing
	runs until Apply (`onapply`). Knows nothing about routes or the API. Shown in a slide-out <dialog>, or `inline` on
	the page.
-->
<script lang="ts">
	import {
		ALL_SECTIONS,
		COUNTERS,
		EXTENSIONS,
		IMAGE_EXTENSIONS,
		MAX_RATING,
		SORTS,
		SORT_LABELS,
		VIDEO_EXTENSIONS,
		asSimpleRange,
		fromSimpleRange,
		rangeText,
		sameFilters,
		type Counter,
		type Extension,
		type MediaFilters,
		type MediaSort,
		type RangeItem,
		type ReactionFilter,
		type Section
	} from '#lib/mediaSearch.ts';

	interface Props {
		/** The draft's filters. Replaced, never changed in place, so a binding sees every edit. */
		filters?: MediaFilters;
		/** The draft's sort. */
		sort?: MediaSort;
		/** Runs the draft: the same as the search bar's Search. */
		onapply: () => void;
		/** Which sections to show, in order. Hiding a section doesn't clear its filter. */
		sections?: readonly Section[];
		/** Whether to show the Source section (a Hydrus connection exists, or the search already has a source). */
		hydrus?: boolean;
		/** Hydrus is connected but offline: the Source section says its items are hidden. */
		hydrusOffline?: boolean;
		/** Show the sections on the page instead of in a slide-out. */
		inline?: boolean;
		/** Drawer mode: whether the slide-out is open. */
		open?: boolean;
		/** True while a field holds input that can't become a filter. Read it; don't set it. */
		invalid?: boolean;
	}

	let {
		filters = $bindable({}),
		sort = $bindable('id'),
		onapply,
		sections = ALL_SECTIONS,
		hydrus = false,
		hydrusOffline = false,
		inline = false,
		open = $bindable(false),
		invalid = $bindable(false)
	}: Props = $props();

	const id = $props.id();
	const headingID = `${id}-heading`;
	const fieldID = (name: string) => `${id}-${name}`;

	/* --- Range fields (rating and the counters): text state, so invalid input never reaches the draft --- */

	type RangeKey = 'rating' | Counter;
	const RANGE_KEYS: RangeKey[] = ['rating', ...COUNTERS];

	interface RangeFields {
		min: string;
		max: string;
		none: boolean;
		/** A value the fields can't show (more than one range), shown as text until Change. */
		custom: RangeItem[] | null;
	}

	function readRange(items: RangeItem[] | undefined): RangeFields {
		const simple = asSimpleRange(items);
		if (simple === null) return { min: '', max: '', none: false, custom: items! };
		return {
			min: simple.min?.toString() ?? '',
			max: simple.max?.toString() ?? '',
			none: simple.none,
			custom: null
		};
	}

	const readAll = (from: MediaFilters) =>
		Object.fromEntries(RANGE_KEYS.map((key) => [key, readRange(from[key])])) as Record<
			RangeKey,
			RangeFields
		>;

	let fields = $state(readAll(filters));
	/** The filters this component last wrote, so a replacement from outside can be told apart from its own edits. */
	let lastWritten: MediaFilters = filters;
	let countersOpen = $state(COUNTERS.some((key) => filters[key] !== undefined));

	// The draft was replaced from outside (navigation, a parent's reset): re-read every field from it
	$effect.pre(() => {
		const current = filters;
		if (!sameFilters(current, lastWritten)) {
			lastWritten = current;
			fields = readAll(current);
			if (COUNTERS.some((key) => current[key] !== undefined)) countersOpen = true;
		}
	});

	function rangeError(key: RangeKey): string | null {
		const field = fields[key];
		if (field.custom !== null) return null;
		if ([field.min, field.max].some((v) => v !== '' && !/^\d+$/.test(v))) {
			return 'Use whole numbers of 0 or more.';
		}
		if (field.min !== '' && field.max !== '' && Number(field.min) > Number(field.max)) {
			return key === 'rating' ? 'From is above To.' : 'Min is above Max.';
		}
		return null;
	}

	const errors = $derived(
		Object.fromEntries(RANGE_KEYS.map((key) => [key, rangeError(key)])) as Record<
			RangeKey,
			string | null
		>
	);
	const hasErrors = $derived(RANGE_KEYS.some((key) => errors[key] !== null));

	$effect(() => {
		invalid = hasErrors;
	});

	/* Writes a change into the draft, as a new object, dropping filters set to undefined. */
	function write(patch: Partial<MediaFilters>) {
		const next: MediaFilters = { ...filters, ...patch };
		for (const key of Object.keys(next) as (keyof MediaFilters)[]) {
			if (next[key] === undefined) delete next[key];
		}
		lastWritten = next;
		filters = next;
	}

	/* A range field changed: write it to the draft if it's valid; otherwise the draft keeps its last valid value. */
	function setRange(key: RangeKey, change: Partial<RangeFields>) {
		fields[key] = { ...fields[key], ...change };
		if (rangeError(key) !== null) return;
		const field = fields[key];
		write({
			[key]: fromSimpleRange({
				min: field.min === '' ? undefined : Number(field.min),
				max: field.max === '' ? undefined : Number(field.max),
				none: key === 'rating' && field.none
			})
		});
	}

	/* Replaces a Custom value with the fields, set to Any. */
	function clearCustom(key: RangeKey) {
		fields[key] = { min: '', max: '', none: false, custom: null };
		write({ [key]: undefined });
	}

	/* --- The other sections write straight into the draft --- */

	const REACTIONS: { value: ReactionFilter; label: string }[] = [
		{ value: 'like', label: 'Liked' },
		{ value: 'dislike', label: 'Disliked' },
		{ value: 'none', label: 'No reaction' }
	];

	function toggleReaction(value: ReactionFilter, checked: boolean) {
		const current = new Set(filters.reaction ?? []);
		if (checked) current.add(value);
		else current.delete(value);
		const next = REACTIONS.map((r) => r.value).filter((r) => current.has(r));
		write({ reaction: next.length > 0 ? next : undefined });
	}

	type Kind = 'any' | 'images' | 'videos';
	const kind = $derived<Kind>(
		filters.isVideo === undefined ? 'any' : filters.isVideo ? 'videos' : 'images'
	);
	const kindExtensions = (k: Kind): readonly Extension[] =>
		k === 'any' ? EXTENSIONS : k === 'images' ? IMAGE_EXTENSIONS : VIDEO_EXTENSIONS;

	/* The file types for the chosen kind, plus the current one if a URL set one that doesn't fit. */
	const extensionOptions = $derived.by(() => {
		const list = [...kindExtensions(kind)];
		if (filters.extension !== undefined && !list.includes(filters.extension)) {
			list.push(filters.extension);
		}
		return list;
	});

	function setKind(next: Kind) {
		const extension =
			filters.extension !== undefined && kindExtensions(next).includes(filters.extension)
				? filters.extension
				: undefined;
		write({ isVideo: next === 'any' ? undefined : next === 'videos', extension });
	}

	function reset() {
		lastWritten = {};
		filters = {};
		sort = 'id';
		fields = readAll({});
	}

	function apply() {
		if (hasErrors) return;
		onapply();
		open = false;
	}

	const visible = $derived(sections.filter((section) => section !== 'source' || hydrus));

	/* --- The drawer --- */

	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (inline || !dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	/* A click on the dialog element itself is on the backdrop: the content fills the rest. */
	function onDialogClick(event: MouseEvent) {
		if (event.target === dialog) open = false;
	}

	const RATING_OPTIONS = Array.from({ length: MAX_RATING + 1 }, (_, i) => i);
	const COUNTER_LABELS: Record<Counter, string> = {
		picks: 'Picks',
		views: 'Views',
		chances: 'Chances'
	};
</script>

{#snippet customValue(key: RangeKey)}
	<p class="custom">
		<span class="custom-value">Custom: {fields[key].custom!.map(rangeText).join(', ')}</span>
		<button type="button" class="text-button" onclick={() => clearCustom(key)}>Change</button>
	</p>
{/snippet}

{#snippet fieldError(key: RangeKey)}
	{#if errors[key]}
		<p id={fieldID(`${key}-error`)} class="error">{errors[key]}</p>
	{/if}
{/snippet}

{#snippet sortSection()}
	<fieldset>
		<legend>Sort</legend>
		<label class="stacked">
			<span class="visually-hidden">Sort by</span>
			<select bind:value={sort}>
				{#each SORTS as value (value)}
					<option {value}>{SORT_LABELS[value]}</option>
				{/each}
			</select>
		</label>
		{#if sort === 'rating'}
			<p class="hint">Highest first. Unrated last.</p>
		{:else if sort === 'rank'}
			<p class="hint">From your tag comparisons. Without any, the order is the default.</p>
		{:else if sort !== 'id' && sort !== 'newest'}
			<p class="hint">Highest first.</p>
		{/if}
	</fieldset>
{/snippet}

{#snippet ratingSection()}
	{@const field = fields.rating}
	<fieldset>
		<legend>Rating</legend>
		{#if field.custom}
			{@render customValue('rating')}
		{:else}
			<div class="pair">
				<label>
					<span>From</span>
					<select
						value={field.min}
						aria-invalid={errors.rating !== null}
						aria-describedby={errors.rating ? fieldID('rating-error') : undefined}
						onchange={(e) => setRange('rating', { min: e.currentTarget.value })}
					>
						<option value="">Any</option>
						{#each RATING_OPTIONS as n (n)}<option value={String(n)}>{n} ★</option>{/each}
					</select>
				</label>
				<label>
					<span>To</span>
					<select
						value={field.max}
						aria-invalid={errors.rating !== null}
						aria-describedby={errors.rating ? fieldID('rating-error') : undefined}
						onchange={(e) => setRange('rating', { max: e.currentTarget.value })}
					>
						<option value="">Any</option>
						{#each RATING_OPTIONS as n (n)}<option value={String(n)}>{n} ★</option>{/each}
					</select>
				</label>
			</div>
			<label class="check">
				<input
					type="checkbox"
					checked={field.none}
					onchange={(e) => setRange('rating', { none: e.currentTarget.checked })}
				/>
				<span>Unrated</span>
			</label>
			{@render fieldError('rating')}
		{/if}
	</fieldset>
{/snippet}

{#snippet reactionSection()}
	<fieldset>
		<legend>Reaction</legend>
		<div class="checks">
			{#each REACTIONS as reaction (reaction.value)}
				<label class="check">
					<input
						type="checkbox"
						checked={filters.reaction?.includes(reaction.value) ?? false}
						onchange={(e) => toggleReaction(reaction.value, e.currentTarget.checked)}
					/>
					<span>{reaction.label}</span>
				</label>
			{/each}
		</div>
	</fieldset>
{/snippet}

{#snippet segmented(
	name: string,
	label: string,
	options: { value: string; label: string }[],
	current: string,
	onpick: (value: string) => void
)}
	<div class="segmented" role="radiogroup" aria-label={label}>
		{#each options as option (option.value)}
			<label class:checked={current === option.value}>
				<input
					type="radio"
					class="visually-hidden"
					name={fieldID(name)}
					value={option.value}
					checked={current === option.value}
					onchange={() => onpick(option.value)}
				/>
				<span>{option.label}</span>
			</label>
		{/each}
	</div>
{/snippet}

{#snippet typeSection()}
	<fieldset>
		<legend>Type</legend>
		{@render segmented(
			'kind',
			'Kind',
			[
				{ value: 'any', label: 'Any' },
				{ value: 'images', label: 'Images' },
				{ value: 'videos', label: 'Videos' }
			],
			kind,
			(value) => setKind(value as Kind)
		)}
		<label class="stacked">
			<span>File type</span>
			<select
				value={filters.extension ?? ''}
				onchange={(e) =>
					write({ extension: (e.currentTarget.value || undefined) as Extension | undefined })}
			>
				<option value="">Any</option>
				{#each extensionOptions as extension (extension)}
					<option value={extension}>.{extension}</option>
				{/each}
			</select>
		</label>
		{#if kind === 'images'}<p class="hint">GIFs count as images.</p>{/if}
	</fieldset>
{/snippet}

{#snippet sourceSection()}
	<fieldset>
		<legend>File source</legend>
		{@render segmented(
			'source',
			'File source',
			[
				{ value: 'any', label: 'Any' },
				{ value: 'local', label: 'Local' },
				{ value: 'hydrus', label: 'Hydrus' }
			],
			filters.fileSource ?? 'any',
			(value) => write({ fileSource: value === 'any' ? undefined : (value as 'local' | 'hydrus') })
		)}
		{#if hydrusOffline}
			<p class="hint warning">Hydrus is offline, so Hydrus items are hidden.</p>
		{/if}
	</fieldset>
{/snippet}

{#snippet nameSection()}
	<fieldset>
		<legend>File name</legend>
		<label class="stacked">
			<span class="visually-hidden">Part of the file name</span>
			<input
				type="text"
				placeholder="Part of the file name"
				autocomplete="off"
				spellcheck="false"
				value={filters.name ?? ''}
				oninput={(e) => write({ name: e.currentTarget.value || undefined })}
			/>
		</label>
		<p class="hint">Hydrus items are named by their hash.</p>
	</fieldset>
{/snippet}

{#snippet countersSection()}
	<details class="counters" bind:open={countersOpen}>
		<summary>Counters</summary>
		{#each COUNTERS as key (key)}
			{@const field = fields[key]}
			<fieldset>
				<legend>{COUNTER_LABELS[key]}</legend>
				{#if field.custom}
					{@render customValue(key)}
				{:else}
					<div class="pair">
						<label>
							<span>Min</span>
							<input
								type="number"
								min="0"
								step="1"
								inputmode="numeric"
								value={field.min}
								aria-invalid={errors[key] !== null}
								aria-describedby={errors[key] ? fieldID(`${key}-error`) : undefined}
								oninput={(e) => setRange(key, { min: e.currentTarget.value })}
							/>
						</label>
						<label>
							<span>Max</span>
							<input
								type="number"
								min="0"
								step="1"
								inputmode="numeric"
								value={field.max}
								aria-invalid={errors[key] !== null}
								aria-describedby={errors[key] ? fieldID(`${key}-error`) : undefined}
								oninput={(e) => setRange(key, { max: e.currentTarget.value })}
							/>
						</label>
					</div>
					{@render fieldError(key)}
				{/if}
			</fieldset>
		{/each}
	</details>
{/snippet}

{#snippet body()}
	<header>
		<h2 id={headingID}>Filters and sort</h2>
		{#if !inline}
			<button type="button" class="close" aria-label="Close" onclick={() => (open = false)}>
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
			</button>
		{/if}
	</header>
	<div class="sections">
		{#each visible as section (section)}
			<div class="section">
				{#if section === 'sort'}{@render sortSection()}
				{:else if section === 'rating'}{@render ratingSection()}
				{:else if section === 'reaction'}{@render reactionSection()}
				{:else if section === 'type'}{@render typeSection()}
				{:else if section === 'source'}{@render sourceSection()}
				{:else if section === 'name'}{@render nameSection()}
				{:else if section === 'counters'}{@render countersSection()}
				{/if}
			</div>
		{/each}
	</div>
	<footer>
		<button type="button" class="text-button" onclick={reset}>Reset filters</button>
		<button type="button" class="apply" onclick={apply} disabled={hasErrors}>Apply</button>
	</footer>
{/snippet}

{#if inline}
	<section class="search-filters inline" aria-labelledby={headingID}>
		{@render body()}
	</section>
{:else}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<dialog
		bind:this={dialog}
		class="search-filters drawer"
		aria-labelledby={headingID}
		onclose={() => (open = false)}
		onclick={onDialogClick}
	>
		<div class="drawer-content">{@render body()}</div>
	</dialog>
{/if}

<style>
	.search-filters {
		--filters-transition: 125ms ease-in-out;
		font-family: var(--sans);
		color: var(--navy);
	}

	/* The slide-out: full height on the right, over the grid */
	.drawer {
		position: fixed;
		inset: 0 0 0 auto;
		/* % of the viewport without its scrollbar: 100vw would push the drawer off the left edge */
		width: min(22rem, 100%);
		max-width: 100%;
		height: 100dvh;
		max-height: 100dvh;
		margin: 0;
		padding: 0;
		border: 0;
		border-left: 1px solid var(--periwinkle);
		background: var(--nimbus);
		box-shadow: -8px 0 24px color-mix(in srgb, var(--navy) 18%, transparent);
		translate: 100% 0;
		transition:
			translate 200ms ease-out,
			overlay 200ms allow-discrete,
			display 200ms allow-discrete;

		&[open] {
			translate: 0 0;

			@starting-style {
				translate: 100% 0;
			}
		}

		&::backdrop {
			background: color-mix(in srgb, var(--navy) 25%, transparent);
		}

		@media (max-width: 640px) {
			width: 100%;
			border-left: 0;
		}
	}

	.drawer-content {
		display: flex;
		flex-direction: column;
		height: 100%;
	}

	.drawer .sections {
		flex: 1;
		overflow-y: auto;
	}

	/* On the page: a card, with the sections in columns when there's room */
	.inline {
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: #fff;

		& .sections {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
			column-gap: 1.5rem;
		}
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem 0.5rem;
	}

	h2 {
		margin: 0;
		font-family: var(--lato);
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.4px;
	}

	.close {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		cursor: pointer;
		transition: background-color var(--filters-transition);

		& svg {
			width: 1rem;
			height: 1rem;
			fill: none;
			stroke: currentColor;
			stroke-width: 2;
			stroke-linecap: round;
		}

		&:hover {
			background: var(--periwinkle);
			color: var(--navy);
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	.sections {
		padding: 0 1.25rem;
	}

	.section {
		padding: 0.875rem 0;
		border-bottom: 1px solid var(--periwinkle);
	}

	.inline .section {
		border-bottom: 0;
	}

	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend,
	summary {
		margin-bottom: 0.5rem;
		padding: 0;
		font-family: var(--lato);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.8px;
		text-transform: uppercase;
		color: color-mix(in srgb, var(--navy) 80%, transparent);
	}

	label > span {
		font-size: 0.875rem;
	}

	.stacked {
		display: block;
		margin-top: 0.5rem;

		& > span:not(.visually-hidden) {
			display: block;
			margin-bottom: 0.25rem;
		}
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;

		& label {
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
		}
	}

	select,
	input[type='text'],
	input[type='number'] {
		box-sizing: border-box;
		width: 100%;
		padding: 0.375rem 0.5rem;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: #fff;
		color: var(--navy);
		font: inherit;
		font-size: 0.9375rem;
		transition:
			border-color var(--filters-transition),
			box-shadow var(--filters-transition);

		&:focus {
			outline: none;
			border-color: var(--sea-blue);
			box-shadow: 0 0 0 3px color-mix(in srgb, var(--sea-blue) 25%, transparent);
		}

		&[aria-invalid='true'] {
			border-color: var(--rose);
		}
	}

	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
	}

	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		margin-top: 0.5rem;
		cursor: pointer;

		& input {
			accent-color: var(--sea-blue);
			width: 1rem;
			height: 1rem;
		}
	}

	/* Joined pill buttons over hidden radios */
	.segmented {
		display: inline-flex;
		border: 1px solid var(--periwinkle);
		border-radius: 999px;
		background: #fff;
		overflow: hidden;

		& label {
			position: relative;
			padding: 0.3125rem 0.875rem;
			cursor: pointer;
			transition:
				background-color var(--filters-transition),
				color var(--filters-transition);

			& + label {
				border-left: 1px solid var(--periwinkle);
			}

			&:hover:not(.checked) {
				background: color-mix(in srgb, var(--periwinkle) 50%, transparent);
			}

			&.checked {
				background: var(--sea-blue);
				color: #fff;
			}

			&:has(input:focus-visible) {
				outline: 2px solid var(--navy);
				outline-offset: -2px;
			}
		}
	}

	.hint {
		margin: 0.375rem 0 0;
		font-size: 0.8125rem;
		color: color-mix(in srgb, var(--navy) 60%, transparent);

		&.warning {
			color: var(--amber);
		}
	}

	.error {
		margin: 0.375rem 0 0;
		font-size: 0.8125rem;
		color: var(--rose);
	}

	.custom {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0;
	}

	.custom-value {
		padding: 0.1875rem 0.625rem;
		border-radius: 999px;
		background: var(--periwinkle);
		font-size: 0.875rem;
	}

	.counters {
		& summary {
			margin-bottom: 0;
			cursor: pointer;
		}

		&[open] summary {
			margin-bottom: 0.25rem;
		}

		& fieldset {
			margin-top: 0.75rem;
		}

		& legend {
			font-family: var(--sans);
			font-size: 0.875rem;
			font-weight: 500;
			letter-spacing: 0;
			text-transform: none;
			color: var(--navy);
		}
	}

	footer {
		position: sticky;
		bottom: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.875rem 1.25rem;
		border-top: 1px solid var(--periwinkle);
		background: inherit;
	}

	.drawer footer {
		background: var(--nimbus);
	}

	.inline footer {
		border-top: 1px solid var(--periwinkle);
		background: #fff;
		border-radius: 0 0 6px 6px;
	}

	.text-button {
		padding: 0.25rem 0;
		border: 0;
		background: none;
		color: var(--sea-blue);
		font: inherit;
		font-size: 0.875rem;
		cursor: pointer;

		&:hover {
			color: var(--navy);
			text-decoration: underline;
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	.apply {
		padding: 0.5rem 1.25rem;
		border: 0;
		border-radius: 4px;
		background: var(--sea-blue);
		color: #fff;
		font-family: var(--lato);
		font-size: 0.8125rem;
		font-weight: 700;
		letter-spacing: 0.6px;
		text-transform: uppercase;
		cursor: pointer;
		transition: background-color var(--filters-transition);

		&:hover:not(:disabled) {
			background: var(--navy);
		}

		&:focus-visible {
			outline: 2px solid var(--navy);
			outline-offset: 2px;
		}

		&:disabled {
			cursor: not-allowed;
			background: color-mix(in srgb, var(--sea-blue) 45%, var(--nimbus));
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
		.drawer,
		.close,
		.segmented label,
		.apply,
		select,
		input {
			transition: none;
		}
	}
</style>
