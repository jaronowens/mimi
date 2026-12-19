import { redirect } from '@sveltejs/kit';
import type { HydrusAvailabilityStatus } from '@mimi/api-types';
import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import { parsePaging, lastPageOffset } from '#lib/paging.ts';
import { parseSearch, searchParams } from '#lib/mediaSearch.ts';
import type { PageLoad } from './$types';

// One page of GET /media, at the URL's offset and count (clamped, so a hand-edited URL still makes a valid request),
// for the URL's search: tags (specs/03-tag-search), filters and sort (specs/04-advanced-search)
export const load: PageLoad = async ({ fetch, url }) => {
	const { offset, count } = parsePaging(url.searchParams);
	const api = createApi(fetch);

	// Whether a Hydrus connection exists, for the panel's Source section. Never fails the page: /status is only a hint.
	const status = api.status.getStatus().then(
		(s): HydrusAvailabilityStatus | null => s.hydrus ?? null,
		() => undefined
	);

	// Parameters that don't parse are shown as errors, not dropped: a broken link shouldn't look like a search
	const { value: search, errors } = parseSearch(url.searchParams);
	if (errors.length > 0) {
		return { items: [], total: 0, offset, count, search, errors, hydrus: await status };
	}

	let page;
	try {
		page = await api.media.listMedia({ offset, count, ...searchParams(search) });
	} catch (e) {
		rethrowForLoad(e);
	}

	// Past the end (a stale link, or items were deleted): go to the last page. Only knowable once the API has answered.
	if (page.items.length === 0 && offset > 0 && page.total > 0) {
		const last = new URL(url);
		last.searchParams.set('offset', String(lastPageOffset(page.total, count)));
		redirect(307, last.pathname + last.search);
	}

	return {
		items: page.items,
		total: page.total,
		offset,
		count,
		search,
		errors,
		hydrus: await status
	};
};
