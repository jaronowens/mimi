/*
 * URLs for the /media grid (specs/03-tag-search). The URL holds the search that was run, so these build links that
 * keep or change it.
 */
import { serializeQuery, type TagQuery } from './tagQuery.ts';

/** The search parameters the grid understands. Advanced Search (spec 04) adds its filters here. */
export const GRID_PARAMS = ['offset', 'count', 'tags'] as const;

/** Anything search parameters can be read from: URLSearchParams, or SvelteKit's read-only page.url.searchParams. */
type ReadableParams = Pick<URLSearchParams, 'get'>;

/* Only the grid's parameters from `params`, in GRID_PARAMS order, as a query string ('' when there are none). */
export function gridSearch(params: ReadableParams): string {
	const kept = new URLSearchParams();
	for (const name of GRID_PARAMS) {
		const value = params.get(name);
		if (value !== null && value !== '') kept.set(name, value);
	}
	return kept.toString();
}

/* `pathname` with a query string, or without the `?` when there is none. */
const withSearch = (pathname: string, search: string): string =>
	search ? `${pathname}?${search}` : pathname;

/*
 * The link that runs `query`: the current URL with `tags` set, or removed for an empty query, and `offset` removed,
 * so a new search starts at the first page. Every other parameter (such as count) is kept.
 */
export function searchHref(url: Pick<URL, 'pathname' | 'search'>, query: TagQuery): string {
	const params = new URLSearchParams(url.search);
	const tags = serializeQuery(query);
	if (tags) params.set('tags', tags);
	else params.delete('tags');
	params.delete('offset');
	return withSearch(url.pathname, params.toString());
}

/* The details link for an item, carrying the grid's search as `from` so "Back to grid" can return to it. */
export function detailHref(id: number, gridParams: ReadableParams): string {
	const from = gridSearch(gridParams);
	return from ? `/media/${id}?${new URLSearchParams({ from })}` : `/media/${id}`;
}

/*
 * "Back to grid" from a detail page's `from` parameter: /media with the grid's parameters only, so `from` can't lead
 * anywhere else. An old numeric `from` (spec 02 carried only the offset) is read as the offset.
 */
export function backHref(from: string | null): string {
	if (from === null) return '/media';
	const params = /^\d+$/.test(from)
		? new URLSearchParams({ offset: from })
		: new URLSearchParams(from);
	if (params.get('offset') === '0') params.delete('offset');
	return withSearch('/media', gridSearch(params));
}
