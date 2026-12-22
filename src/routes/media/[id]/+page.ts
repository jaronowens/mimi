import { error } from '@sveltejs/kit';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { backHref, parseAt } from '#lib/gridURL.ts';
import { findNeighbours, type Neighbours } from '#lib/mediaStep.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, url }) => {
	if (!/^\d+$/.test(params.id)) error(404, 'Not found');
	const id = Number(params.id);
	const api = createApi(fetch);

	// The grid search the item was opened from (?from=) and its place in it (?at=), for the arrows and "Back to grid"
	const from = url.searchParams.get('from');
	const at = parseAt(url.searchParams.get('at'));

	// The arrows are a convenience: if finding them fails, the page still shows the item, without them
	const neighbours: Promise<Neighbours | null> =
		at === undefined
			? Promise.resolve(null)
			: findNeighbours(api.media.listMedia, id, from, at).catch(() => null);

	try {
		const [media, steps] = await Promise.all([
			api.media.getMedia(id, { include: 'user' }),
			neighbours
		]);
		// "Back to grid" returns to the grid page holding the item's current place in the search
		return { media, from, neighbours: steps, back: backHref(from, steps?.at ?? at) };
	} catch (e) {
		rethrowForLoad(e);
	}
};
