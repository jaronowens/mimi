import { redirect } from '@sveltejs/kit';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { parsePaging, lastPageOffset } from '#lib/paging.ts';
import { parseQuery, serializeQuery, type TagQuery } from '#lib/tagQuery.ts';
import type { PageLoad } from './$types';

// One page of GET /media, at the URL's offset and count (clamped, so a hand-edited URL still makes a valid request),
// filtered by the URL's tag search (specs/03-tag-search)
export const load: PageLoad = async ({ fetch, url }) => {
	const { offset, count } = parsePaging(url.searchParams);

	// A tags param that doesn't parse is shown as an error, not dropped: a broken link shouldn't look like a search
	const parsed = parseQuery(url.searchParams.get('tags'));
	if (parsed.error !== undefined) {
		return { items: [], total: 0, offset, count, query: [] as TagQuery, tagsError: parsed.error };
	}
	const query = parsed.value;
	const tags = serializeQuery(query) || undefined;

	let page;
	try {
		page = await createApi(fetch).media.listMedia({ offset, count, tags });
	} catch (e) {
		rethrowForLoad(e);
	}

	// Past the end (a stale link, or items were deleted): go to the last page. Only knowable once the API has answered.
	if (page.items.length === 0 && offset > 0 && page.total > 0) {
		const last = new URL(url);
		last.searchParams.set('offset', String(lastPageOffset(page.total, count)));
		redirect(307, last.pathname + last.search);
	}

	return { items: page.items, total: page.total, offset, count, query, tagsError: null };
};
