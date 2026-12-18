<script lang="ts">
	import type { UserMediaChange } from '@mimi/api-types';
	import { createApi, ApiError } from '#lib/api/index.ts';
	import MediaViewer from '#lib/components/media/MediaViewer.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Follows the load's data, and is overwritten with the API's answer after a rating or reaction change
	let media = $derived(data.media);
	let saving = $state(false);
	let saveError: string | null = $state(null);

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
</script>

<svelte:head>
	<title>{media.name ?? `Media ${media.id}`}</title>
</svelte:head>

<MediaViewer node={media} onuserchange={changeUser} {saving}>
	{#snippet controls()}
		<a href={data.back}>← Back to grid</a>
		{#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
	{/snippet}
</MediaViewer>

<style>
	.error {
		color: #c33;
		margin: 0;
	}
</style>
