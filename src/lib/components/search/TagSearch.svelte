<!--
	A tag search bar (specs/03-tag-search): chips for the terms of a draft query, autocomplete, and a Search button.
	The draft (`value`) changes as chips are added, negated and removed; nothing is searched until `onsubmit`. Knows
	nothing about routes or the API: suggestions and unknown-tag checks come from `source`.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import {
		parseItem,
		itemTerms,
		itemText,
		termText,
		sameItem,
		termCount,
		MAX_TERMS,
		GROUP_SEPARATOR,
		type TagQuery,
		type TagItem,
		type TagTerm
	} from '#lib/tagQuery.ts';
	import type { Suggestion, TagSource } from '#lib/tagSuggest.ts';

	interface Props {
		/** The draft query: the chips on screen. */
		value?: TagQuery;
		/** Called with the draft when the user searches. */
		onsubmit: (query: TagQuery) => void;
		/** Where suggestions and unknown-tag checks come from. */
		source: TagSource;
		/** Whether the draft differs from the search last run: the Search button is marked when it does. */
		dirty?: boolean;
		/** When set, searching is refused and this message shows (chips can still be edited). */
		blocked?: string;
		placeholder?: string;
		disabled?: boolean;
		/** Milliseconds to wait after typing before asking for suggestions. */
		debounce?: number;
	}

	let {
		value = $bindable([]),
		onsubmit,
		source,
		dirty = false,
		blocked,
		placeholder = 'Search by tag',
		disabled = false,
		debounce = 150
	}: Props = $props();

	const id = $props.id();
	const listID = `${id}-suggestions`;
	const messageID = `${id}-message`;
	const optionID = (index: number) => `${id}-option-${index}`;

	let input = $state<HTMLInputElement>();
	let text = $state('');
	let message = $state('');
	let suggestions = $state<Suggestion[]>([]);
	let open = $state(false);
	let active = $state(-1);
	/** The chip that briefly highlights, by itemText, after a duplicate was added. */
	let pulsing = $state<string | null>(null);
	/** Unknown-tag answers, by termKey: true when the term matches no tag. */
	let unknown = $state<Record<string, boolean>>({});

	let timer: ReturnType<typeof setTimeout> | undefined;
	let pulseTimer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped on every keystroke, so an answer for older text is dropped. */
	let request = 0;
	/** Terms already sent to source.exists, so each is checked once. */
	const checked = new Set<string>();

	onDestroy(() => {
		clearTimeout(timer);
		clearTimeout(pulseTimer);
	});

	const full = $derived(termCount(value) >= MAX_TERMS);

	/** Where the part being typed starts: after the last ` | `, or 0. Suggestions are for that part. */
	const partStart = $derived.by(() => {
		const at = text.lastIndexOf(GROUP_SEPARATOR);
		return at === -1 ? 0 : at + GROUP_SEPARATOR.length;
	});
	const part = $derived(text.slice(partStart).trim());
	const partNegated = $derived(part.startsWith('-'));
	/** The text suggestions are asked for: the part, without its `-`. */
	const lookup = $derived((partNegated ? part.slice(1) : part).trim());

	/* A term's identity for the unknown-tag checks: its kind and name, not its negation. */
	const termKey = (term: TagTerm) => `${term.kind}:${term.name}`;

	/* Why a term is flagged, for the tooltip, or null if it isn't. */
	function warning(term: TagTerm): string | null {
		if (unknown[termKey(term)] !== true) return null;
		return term.kind === 'namespace'
			? `No tag is in the namespace "${term.name}"`
			: `No tag "${term.name}" exists`;
	}

	const itemWarning = (item: TagItem): string | null => {
		const warnings = itemTerms(item)
			.map(warning)
			.filter((w): w is string => w !== null);
		return warnings.length > 0 ? warnings.join('; ') : null;
	};

	// Check each new term once. Searching still works for unknown terms; this only warns.
	$effect(() => {
		for (const item of value) {
			for (const term of itemTerms(item)) {
				const key = termKey(term);
				if (checked.has(key)) continue;
				checked.add(key);
				source.exists(term).then(
					(exists) => (unknown[key] = !exists),
					() => {}
				);
			}
		}
	});

	function closeSuggestions() {
		open = false;
		active = -1;
	}

	function oninput(event: Event & { currentTarget: HTMLInputElement }) {
		// set here too, so the derived lookup reads this keystroke whatever order the handlers run in
		text = event.currentTarget.value;
		message = '';
		clearTimeout(timer);
		const ask = ++request;
		const wanted = lookup;
		if (wanted === '') {
			suggestions = [];
			closeSuggestions();
			return;
		}
		timer = setTimeout(async () => {
			try {
				const list = await source.suggest(wanted);
				if (ask !== request) return;
				suggestions = list;
				active = -1;
				open = list.length > 0;
			} catch {
				if (ask === request) {
					suggestions = [];
					closeSuggestions();
				}
			}
		}, debounce);
	}

	/* Briefly highlights an existing chip, after the user tried to add it again. */
	function pulse(item: TagItem) {
		clearTimeout(pulseTimer);
		pulsing = itemText(item);
		pulseTimer = setTimeout(() => (pulsing = null), 600);
	}

	/* Adds an item as a chip, unless it's already there or would pass the term limit. Clears the input. */
	function add(item: TagItem): boolean {
		const existing = value.find((other) => sameItem(other, item));
		if (existing) {
			pulse(existing);
		} else if (termCount(value) + itemTerms(item).length > MAX_TERMS) {
			message = `A search can have at most ${MAX_TERMS} terms.`;
			return false;
		} else {
			value = [...value, item];
		}
		text = '';
		request++;
		suggestions = [];
		closeSuggestions();
		return true;
	}

	/* Adds the typed text as a chip. False, with a message, if it can't be added; true if there was nothing to add. */
	function commitText(): boolean {
		if (text.trim() === '') return true;
		const parsed = parseItem(text);
		if (parsed.error !== undefined) {
			message = parsed.error;
			return false;
		}
		return add(parsed.value);
	}

	/* Takes a suggestion. In a group being typed, it replaces the part being typed; otherwise it becomes a chip. */
	function accept(suggestion: Suggestion) {
		const term: TagTerm = { ...suggestion.term, negated: partNegated };
		if (partStart > 0) {
			text = text.slice(0, partStart) + termText(term);
			request++;
			suggestions = [];
			closeSuggestions();
			input?.focus();
			return;
		}
		add(term);
		input?.focus();
	}

	function submit() {
		if (!commitText()) return;
		closeSuggestions();
		if (blocked !== undefined) return;
		onsubmit(value);
	}

	function remove(index: number) {
		value = value.filter((_, i) => i !== index);
		input?.focus();
	}

	function toggleNegation(index: number) {
		const item = value[index];
		if (Array.isArray(item)) return;
		value = value.with(index, { ...item, negated: !item.negated });
	}

	function onkeydown(event: KeyboardEvent) {
		const count = suggestions.length;
		switch (event.key) {
			case 'ArrowDown':
				if (count === 0) return;
				event.preventDefault();
				open = true;
				active = (active + 1) % count;
				break;
			case 'ArrowUp':
				if (count === 0) return;
				event.preventDefault();
				open = true;
				active = active <= 0 ? count - 1 : active - 1;
				break;
			case 'Escape':
				if (open) {
					event.preventDefault();
					closeSuggestions();
				}
				break;
			case 'Tab':
				if (open && active >= 0) {
					event.preventDefault();
					accept(suggestions[active]);
				}
				break;
			case 'Enter':
				event.preventDefault();
				if (open && active >= 0) accept(suggestions[active]);
				else if (text.trim() !== '') commitText();
				else submit();
				break;
			case 'Backspace':
				if (text === '' && value.length > 0) value = value.slice(0, -1);
				break;
		}
	}

	/* Clicking the box's empty space focuses the input, as a text field would. */
	function focusInput(event: MouseEvent) {
		if (event.target === event.currentTarget) input?.focus();
	}

	/* A suggestion's text, split around the first match of what was typed, to show the match in bold. */
	function highlight(label: string): [string, string, string] {
		const at = lookup === '' ? -1 : label.indexOf(lookup.toLowerCase());
		if (at === -1) return [label, '', ''];
		return [
			label.slice(0, at),
			label.slice(at, at + lookup.length),
			label.slice(at + lookup.length)
		];
	}

	/* A term's text in styled parts: the `-`, the muted namespace, the subtag, and any `*`. */
	function termParts(term: TagTerm): Array<[string, string]> {
		const parts: Array<[string, string]> = term.negated ? [['-', 'minus']] : [];
		if (term.kind === 'namespace')
			return [...parts, [`${term.name}:`, 'namespace'], ['*', 'wildcard']];
		if (term.kind === 'subtag') {
			return [...parts, ['*', 'wildcard'], [':', 'namespace'], [term.name, 'subtag']];
		}
		const colon = term.name.indexOf(':');
		if (colon <= 0) return [...parts, [term.name, 'subtag']];
		return [
			...parts,
			[term.name.slice(0, colon + 1), 'namespace'],
			[term.name.slice(colon + 1), 'subtag']
		];
	}

	const suggestionLabel = (suggestion: Suggestion) => termText(suggestion.term);
	const kindLabel = (term: TagTerm) =>
		term.kind === 'namespace' ? 'namespace' : term.kind === 'subtag' ? 'any namespace' : '';
	const countLabel = (suggestion: Suggestion) =>
		`${suggestion.approximate ? '~' : ''}${suggestion.count.toLocaleString()}`;
</script>

{#snippet termLabel(term: TagTerm)}
	{#each termParts(term) as [part, kind], i (i)}<span class={kind}>{part}</span>{/each}
{/snippet}

<div class="tag-search" class:disabled>
	<div class="field">
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="box" onclick={focusInput}>
			{#if value.length > 0}
				<ul class="chips" aria-label="Search terms">
					{#each value as item, index (`${index}:${itemText(item)}`)}
						{@const flagged = itemWarning(item)}
						<li
							class="chip"
							class:group={Array.isArray(item)}
							class:negated={!Array.isArray(item) && item.negated}
							class:unknown={flagged !== null}
							class:pulse={pulsing === itemText(item)}
							title={flagged ?? undefined}
						>
							{#if Array.isArray(item)}
								<span class="chip-text">
									{#each item as term, j (j)}{#if j > 0}<span class="separator" aria-label="or">
												|
											</span>{/if}{@render termLabel(term)}{/each}
								</span>
							{:else}
								<button
									type="button"
									class="chip-text"
									aria-pressed={item.negated}
									aria-label={`Negate ${termText({ ...item, negated: false })}`}
									onclick={() => toggleNegation(index)}
									{disabled}
								>
									{@render termLabel(item)}
								</button>
							{/if}
							{#if flagged}
								<span class="flag" aria-hidden="true">!</span>
								<span class="visually-hidden">{flagged}</span>
							{/if}
							<button
								type="button"
								class="remove"
								aria-label={`Remove ${itemText(item)}`}
								onclick={() => remove(index)}
								{disabled}
							>
								<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			<input
				bind:this={input}
				bind:value={text}
				{oninput}
				{onkeydown}
				onblur={closeSuggestions}
				type="text"
				role="combobox"
				aria-label="Search tags"
				aria-autocomplete="list"
				aria-expanded={open}
				aria-controls={listID}
				aria-activedescendant={open && active >= 0 ? optionID(active) : undefined}
				aria-describedby={messageID}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				placeholder={value.length === 0 ? placeholder : ''}
				disabled={disabled || full}
			/>
			<button
				type="button"
				class="search"
				class:dirty
				onclick={submit}
				{disabled}
				aria-disabled={blocked !== undefined}
				aria-describedby={blocked !== undefined ? messageID : undefined}
			>
				<svg viewBox="0 0 20 20" aria-hidden="true">
					<circle cx="8.5" cy="8.5" r="5.5" /><path d="M13 13l4.5 4.5" />
				</svg>
				<span class="search-label">Search</span>
				{#if dirty}<span class="visually-hidden">(not run yet)</span>{/if}
			</button>
		</div>

		<ul id={listID} class="suggestions" role="listbox" aria-label="Suggestions" hidden={!open}>
			{#each suggestions as suggestion, index (suggestionLabel(suggestion))}
				{@const [before, match, after] = highlight(suggestionLabel(suggestion))}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id={optionID(index)}
					role="option"
					aria-selected={index === active}
					class:active={index === active}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => accept(suggestion)}
				>
					<span class="name">{before}<strong>{match}</strong>{after}</span>
					{#if kindLabel(suggestion.term)}<span class="kind">
							{kindLabel(suggestion.term)}
						</span>{/if}
					<span class="count">{countLabel(suggestion)}</span>
				</li>
			{/each}
		</ul>
	</div>

	<p id={messageID} class="message" aria-live="polite">
		{#if message}{message}{:else if blocked !== undefined}{blocked}{:else if full}A search can have
			at most {MAX_TERMS} terms. Remove one to add another.{/if}
	</p>
</div>

<style>
	.tag-search {
		font-family: var(--sans);
		--chip-transition: 125ms ease-in-out;
	}

	/* The box and the suggestions below it */
	.field {
		position: relative;
	}

	/* The box looks like one text field holding the chips, the input and the Search button */
	.box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0.375rem 0.375rem 0.5rem;
		background: #fff;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		cursor: text;
		transition:
			border-color var(--chip-transition),
			box-shadow var(--chip-transition);

		&:focus-within {
			border-color: var(--sea-blue);
			box-shadow: 0 0 0 3px color-mix(in srgb, var(--sea-blue) 20%, transparent);
		}
	}

	.disabled .box {
		opacity: 0.6;
		cursor: default;
	}

	.chips {
		display: contents;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.125rem;
		max-width: 100%;
		padding: 0.125rem 0.25rem 0.125rem 0.625rem;
		border: 1px solid transparent;
		border-radius: 999px;
		background: var(--periwinkle);
		color: var(--navy);
		font-size: 0.875rem;
		line-height: 1.4;
		cursor: default;
		transition:
			background-color var(--chip-transition),
			color var(--chip-transition);

		&.negated {
			background: color-mix(in srgb, var(--rose) 12%, #fff);
			color: var(--rose);
		}

		&.group {
			border: 1px dashed color-mix(in srgb, var(--navy) 40%, transparent);
			background: color-mix(in srgb, var(--periwinkle) 60%, #fff);
		}

		&.unknown .chip-text {
			text-decoration: underline dotted var(--amber);
			text-decoration-thickness: 2px;
			text-underline-offset: 3px;
		}

		&.pulse {
			animation: pulse 600ms ease-out;
		}
	}

	@keyframes pulse {
		0% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--sea-blue) 60%, transparent);
		}
		100% {
			box-shadow: 0 0 0 6px transparent;
		}
	}

	.chip-text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	button.chip-text {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
		border-radius: 4px;

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 2px;
		}
	}

	/* The namespace part is muted, so the subtag stands out */
	.namespace {
		font-weight: 300;
		opacity: 0.75;
	}

	.subtag {
		font-weight: 500;
	}

	.wildcard {
		color: var(--sea-blue);
		font-weight: 700;
	}

	.minus {
		font-weight: 700;
	}

	.separator {
		margin: 0 0.375rem;
		opacity: 0.5;
	}

	.flag {
		display: inline-grid;
		place-items: center;
		width: 1rem;
		height: 1rem;
		margin-left: 0.25rem;
		border-radius: 50%;
		background: var(--amber);
		color: #fff;
		font-size: 0.6875rem;
		font-weight: 700;
	}

	.remove {
		display: inline-grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		margin-left: 0.125rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: inherit;
		opacity: 0.6;
		cursor: pointer;
		transition:
			opacity var(--chip-transition),
			background-color var(--chip-transition);

		& svg {
			width: 0.625rem;
			height: 0.625rem;
			stroke: currentColor;
			stroke-width: 2.25;
			stroke-linecap: round;
		}

		&:hover,
		&:focus-visible {
			opacity: 1;
			background: color-mix(in srgb, currentColor 15%, transparent);
		}

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 1px;
		}
	}

	input {
		flex: 1 1 8rem;
		min-width: 8rem;
		padding: 0.25rem 0.125rem;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--navy);
		font: inherit;
		font-size: 1rem;

		&::placeholder {
			color: color-mix(in srgb, var(--navy) 45%, transparent);
		}
	}

	.search {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		margin-left: auto;
		padding: 0.4375rem 0.875rem;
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
		transition: background-color var(--chip-transition);

		& svg {
			width: 1rem;
			height: 1rem;
			fill: none;
			stroke: currentColor;
			stroke-width: 2;
			stroke-linecap: round;
		}

		&:hover {
			background: var(--navy);
		}

		&:focus-visible {
			outline: 2px solid var(--navy);
			outline-offset: 2px;
		}

		&:disabled {
			cursor: default;
			background: var(--sea-blue);
		}

		/* Blocked (the filters need fixing): still focusable, so its note is read */
		&[aria-disabled='true'] {
			cursor: not-allowed;
			background: color-mix(in srgb, var(--sea-blue) 55%, var(--nimbus));
		}

		/* A dot: the chips differ from the search that was last run */
		&.dirty::after {
			content: '';
			position: absolute;
			top: -3px;
			right: -3px;
			width: 9px;
			height: 9px;
			border: 2px solid #fff;
			border-radius: 50%;
			background: var(--amber);
		}
	}

	.suggestions {
		position: absolute;
		z-index: 10;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		max-height: calc(10 * 2.25rem);
		overflow-y: auto;
		margin: 0;
		padding: 0.25rem 0;
		list-style: none;
		background: #fff;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		box-shadow: 0 8px 24px color-mix(in srgb, var(--navy) 15%, transparent);

		&[hidden] {
			display: none;
		}

		& li {
			display: flex;
			align-items: center;
			gap: 0.5rem;
			min-height: 2.25rem;
			padding: 0 0.75rem;
			color: var(--navy);
			cursor: pointer;

			&:hover,
			&.active {
				background: var(--periwinkle);
			}
		}

		& .name {
			flex: 1;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-weight: 300;

			& strong {
				font-weight: 700;
			}
		}

		& .kind {
			padding: 0.0625rem 0.375rem;
			border-radius: 3px;
			background: color-mix(in srgb, var(--sea-blue) 12%, transparent);
			color: var(--sea-blue);
			font-family: var(--lato);
			font-size: 0.6875rem;
			letter-spacing: 0.5px;
			text-transform: uppercase;
		}

		& .count {
			color: color-mix(in srgb, var(--navy) 55%, transparent);
			font-size: 0.8125rem;
			font-variant-numeric: tabular-nums;
		}
	}

	.message {
		min-height: 1.25rem;
		margin: 0.25rem 0 0;
		color: var(--rose);
		font-size: 0.8125rem;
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

	@media (max-width: 768px) {
		.search {
			padding: 0.4375rem;
		}

		.search-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.chip.pulse {
			animation: none;
			outline: 2px solid var(--sea-blue);
		}

		.box,
		.chip,
		.remove,
		.search {
			transition: none;
		}
	}
</style>
