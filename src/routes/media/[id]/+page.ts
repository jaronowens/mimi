import { error } from '@sveltejs/kit';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { backHref } from '#lib/gridURL.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, url }) => {
	if (!/^\d+$/.test(params.id)) error(404, 'Not found');
	const id = Number(params.id);

	// "Back to grid" returns to the grid page and search the item was opened from, carried as ?from=
	const back = backHref(url.searchParams.get('from'));

	try {
		const media = await createApi(fetch).media.getMedia(id, { include: 'user' });
		return { media, back };
	} catch (e) {
		rethrowForLoad(e);
	}
};
