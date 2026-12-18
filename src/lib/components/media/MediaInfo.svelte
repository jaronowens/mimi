<script lang="ts">
	import type { MediaDetail, UserMediaChange } from '@mimi/api-types';
	import MediaRating from './MediaRating.svelte';

	interface Props {
		node: MediaDetail;
		/** Rating and reaction changes. Without it, they are shown read-only. */
		onuserchange?: (change: UserMediaChange) => void;
		/** True while a change is being saved. */
		saving?: boolean;
	}

	let { node, onuserchange, saving = false }: Props = $props();

	let copyState: 'idle' | 'copied' | 'failed' = $state('idle');

	const copyHash = async () => {
		try {
			// Needs a secure context: localhost is one, a LAN address over plain HTTP isn't
			await navigator.clipboard.writeText(node.imageHash);
			copyState = 'copied';
		} catch {
			copyState = 'failed';
		}
		setTimeout(() => (copyState = 'idle'), 2000);
	};

	const syncedAt = $derived(node.hydrus ? new Date(node.hydrus.syncedAt).toLocaleString() : null);
</script>

<aside class="info">
	<h2>{node.name ?? 'Untitled'}</h2>

	<dl>
		{#if node.extension}
			<dt>Type</dt>
			<dd>{node.extension}{node.isVideo ? ' (video)' : ''}</dd>
		{/if}
		{#if node.width !== null && node.height !== null}
			<dt>Dimensions</dt>
			<dd>{node.width} × {node.height}</dd>
		{/if}
		{#if node.source}
			<dt>Source</dt>
			<dd>{node.source}</dd>
		{/if}
		<dt>File</dt>
		<dd>
			{node.fileSource === 'local' ? 'Local' : node.fileSource === 'hydrus' ? 'Hydrus' : 'None'}
		</dd>
		<dt>Hydrus</dt>
		<dd>{syncedAt ? `Synced ${syncedAt}` : 'Never synced'}</dd>
	</dl>

	<h3>Tags</h3>
	{#if node.tags.length > 0}
		<ul class="tags">
			{#each node.tags as tag (tag)}
				<li>{tag}</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No tags</p>
	{/if}

	{#if node.user}
		<h3>Your rating</h3>
		{#if onuserchange}
			<MediaRating mediaID={node.id} values={node.user} onchange={onuserchange} disabled={saving} />
		{:else}
			<p>{node.user.rating ?? 'Unrated'}{node.user.reaction ? `, ${node.user.reaction}` : ''}</p>
		{/if}
		<p class="muted">Views {node.user.views} · Picks {node.user.picks}</p>
	{/if}

	<h3>Files</h3>
	{#if node.files.length > 0}
		<ul class="files">
			{#each node.files as file (file.id)}
				<li>
					<span class="file-name">{file.name}</span> <span class="muted">in {file.source}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No local files</p>
	{/if}

	<div class="actions">
		{#if node.imageURL}
			<a href={node.imageURL} target="_blank" rel="noopener">Open original</a>
		{/if}
		<button type="button" onclick={copyHash}>
			{copyState === 'copied' ? 'Copied' : copyState === 'failed' ? "Couldn't copy" : 'Copy hash'}
		</button>
	</div>
</aside>

<style>
	.info {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}

	h2 {
		margin: 0;
		word-break: break-all;
	}

	h3 {
		margin: 0.5rem 0 0;
		font-size: 1rem;
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1rem;
		margin: 0;
	}

	dt {
		font-weight: bold;
	}

	dd {
		margin: 0;
		word-break: break-all;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.tags li {
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: #8883;
	}

	.files {
		margin: 0;
		padding-left: 1.25rem;
	}

	.file-name {
		word-break: break-all;
	}

	.muted {
		color: #888;
		margin: 0;
	}

	.actions {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		margin-top: 0.5rem;
	}
</style>
