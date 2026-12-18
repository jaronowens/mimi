<script lang="ts">
	import { page } from '$app/state';
	import type { MediaNode } from '@mimi/api-types';
	import MediaGrid from '#lib/components/media/MediaGrid.svelte';
	import Pager from '#lib/components/media/Pager.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Keeps the URL's other params (such as count) when changing page
	const pageHref = (offset: number) => {
		const params = new URLSearchParams(page.url.search);
		if (offset > 0) params.set('offset', String(offset));
		else params.delete('offset');
		const query = params.toString();
		return query ? `/media?${query}` : '/media';
	};

	// The detail page's "Back to grid" returns to this page
	const detailHref = (node: MediaNode) =>
		data.offset > 0 ? `/media/${node.id}?from=${data.offset}` : `/media/${node.id}`;
</script>

<svelte:head>
	<title>Media</title>
</svelte:head>

<h1>Media</h1>

<Pager offset={data.offset} count={data.count} total={data.total} href={pageHref} />
<MediaGrid items={data.items} {detailHref} />
<Pager offset={data.offset} count={data.count} total={data.total} href={pageHref} />
