import { error } from '@sveltejs/kit';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { parsePaging } from '#lib/paging.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, url }) => {
	if (!/^\d+$/.test(params.id)) error(404, 'Not found');
	const id = Number(params.id);

	// "Back to grid" returns to the grid page the item was opened from, carried as ?from=<offset>
	const from = url.searchParams.has('from')
		? parsePaging(new URLSearchParams({ offset: url.searchParams.get('from')! })).offset
		: 0;
	const back = from > 0 ? `/media?offset=${from}` : '/media';

	try {
		const media = await createApi(fetch).media.getMedia(id, { include: 'user' });
		return { media, back };
	} catch (e) {
		rethrowForLoad(e);
	}
};
