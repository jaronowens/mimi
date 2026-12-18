import { redirect } from '@sveltejs/kit';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { parsePaging, lastPageOffset } from '#lib/paging.ts';
import type { PageLoad } from './$types';

// One page of GET /media, at the URL's offset and count (clamped, so a hand-edited URL still makes a valid request)
export const load: PageLoad = async ({ fetch, url }) => {
	const { offset, count } = parsePaging(url.searchParams);
	let page;
	try {
		page = await createApi(fetch).media.listMedia({ offset, count });
	} catch (e) {
		rethrowForLoad(e);
	}

	// Past the end (a stale link, or items were deleted): go to the last page. Only knowable once the API has answered.
	if (page.items.length === 0 && offset > 0 && page.total > 0) {
		const last = new URL(url);
		last.searchParams.set('offset', String(lastPageOffset(page.total, count)));
		redirect(307, last.pathname + last.search);
	}

	return { items: page.items, total: page.total, offset, count };
};
