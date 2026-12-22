<!--
	Edits the tags and namespaces the caller leaves out of tag ranking (specs/05-tag-ranker, "/rank/model"): their
	`excluded` rules (mimi-api specs/25-tag-kinds). The list is a draft until Save, which the page sends to
	PUT /rank/tag-kinds (that rebuilds every affinity). While there are none, it suggests personal namespaces that
	usually describe the file rather than what's in it. Mimi already excludes `meta:` and `page:` by default.
-->
<script lang="ts">
	import type { NamespaceSummary } from '@mimi/api-types';

	/** Namespaces worth suggesting, in this order, when nothing is excluded yet. */
	const SUGGESTED_NAMESPACES = ['source', 'collection'];

	interface Props {
		/** The saved patterns. The draft resets to them whenever they change. */
		patterns: string[];
		namespaces: NamespaceSummary[];
		/** Tag names for the input's suggestions. */
		suggest: (text: string) => Promise<string[]>;
		onsave: (patterns: string[]) => void;
		saving?: boolean;
	}

	let { patterns, namespaces, suggest, onsave, saving = false }: Props = $props();

	const id = $props.id();
	let draft = $derived([...patterns]);
	let text = $state('');
	let options = $state<string[]>([]);

	const clean = (raw: string) =>
		raw
			.trim()
			.toLowerCase()
			.replace(/\s*:\s*/g, ':');
	const changed = $derived(
		draft.length !== patterns.length || draft.some((pattern, i) => pattern !== patterns[i])
	);
	const suggestions = $derived(
		patterns.length === 0
			? SUGGESTED_NAMESPACES.flatMap((name) => {
					const found = namespaces.find((ns) => ns.namespace === name);
					return found && !draft.includes(`${name}:`) ? [found] : [];
				})
			: []
	);

	function add(raw: string): void {
		const pattern = clean(raw);
		if (pattern !== '' && !draft.includes(pattern)) draft = [...draft, pattern];
	}

	const remove = (pattern: string) => (draft = draft.filter((p) => p !== pattern));

	function onkeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		add(text);
		text = '';
	}

	// Suggestions for what's typed: matching namespaces (as `ns:`) and tag names
	let request = 0;
	async function oninput(): Promise<void> {
		const typed = clean(text);
		const mine = ++request;
		if (typed === '') {
			options = [];
			return;
		}
		const fromNamespaces = namespaces
			.filter((ns) => ns.namespace.startsWith(typed.replace(/:$/, '')))
			.slice(0, 5)
			.map((ns) => `${ns.namespace}:`);
		const fromTags = await suggest(typed).catch(() => []);
		if (mine === request) options = [...new Set([...fromNamespaces, ...fromTags])];
	}
</script>

<div class="editor">
	{#if draft.length > 0}
		<ul class="chips" aria-label="Excluded">
			{#each draft as pattern (pattern)}
				<li class="chip">
					{pattern}
					<button type="button" aria-label={`Remove ${pattern}`} onclick={() => remove(pattern)}>
						×
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="hint">You haven't excluded anything.</p>
	{/if}

	{#if suggestions.length > 0}
		<div class="suggest">
			<p class="hint">These namespaces usually describe the file, not what's in it:</p>
			<ul class="suggest-list">
				{#each suggestions as ns (ns.namespace)}
					<li>
						<button type="button" onclick={() => add(`${ns.namespace}:`)}>
							{ns.namespace}:
							<span class="count">· {ns.tagCount} {ns.tagCount === 1 ? 'tag' : 'tags'}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	<label class="add" for={`${id}-input`}>Add a tag, or a namespace ending in “:”</label>
	<input
		id={`${id}-input`}
		list={`${id}-options`}
		bind:value={text}
		{oninput}
		{onkeydown}
		autocomplete="off"
		placeholder="meta:"
	/>
	<datalist id={`${id}-options`}>
		{#each options as option (option)}<option value={option}></option>{/each}
	</datalist>

	<div class="actions">
		<button
			type="button"
			class="primary"
			disabled={!changed || saving}
			onclick={() => onsave(draft)}
		>
			{saving ? 'Rebuilding…' : 'Save and rebuild'}
		</button>
		{#if changed}
			<button type="button" class="text-button" onclick={() => (draft = [...patterns])}>
				Undo changes
			</button>
		{/if}
	</div>
</div>

<style>
	.editor {
		display: grid;
		gap: 0.5rem;
	}

	.chips,
	.suggest-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.0625rem 0.25rem 0.0625rem 0.5rem;
		border-radius: 999px;
		background: var(--periwinkle);
		color: var(--navy);
		font-size: 0.8125rem;

		& button {
			padding: 0 0.25rem;
			border: 0;
			border-radius: 999px;
			background: none;
			color: inherit;
			font: inherit;
			cursor: pointer;

			&:hover,
			&:focus-visible {
				background: color-mix(in srgb, var(--navy) 15%, transparent);
			}
		}
	}

	.suggest-list button {
		padding: 0.125rem 0.5rem;
		border: 1px dashed var(--sea-blue);
		border-radius: 999px;
		background: #fff;
		color: var(--sea-blue);
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;

		&:hover,
		&:focus-visible {
			border-style: solid;
		}
	}

	.count {
		color: color-mix(in srgb, var(--navy) 60%, transparent);
	}

	.hint {
		margin: 0;
		color: color-mix(in srgb, var(--navy) 70%, transparent);
		font-size: 0.875rem;
	}

	.add {
		font-size: 0.875rem;
		color: color-mix(in srgb, var(--navy) 80%, transparent);
	}

	input {
		padding: 0.375rem 0.5rem;
		border: 1px solid var(--periwinkle);
		border-radius: 6px;
		background: #fff;
		font: inherit;

		&:focus-visible {
			outline: 2px solid var(--sea-blue);
			outline-offset: 1px;
		}
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.primary {
		padding: 0.375rem 0.875rem;
		border: 0;
		border-radius: 6px;
		background: var(--sea-blue);
		color: #fff;
		font: inherit;
		font-weight: 700;
		cursor: pointer;

		&:disabled {
			opacity: 0.5;
			cursor: default;
		}

		&:focus-visible {
			outline: 2px solid var(--navy);
			outline-offset: 2px;
		}
	}

	.text-button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--sea-blue);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
</style>
