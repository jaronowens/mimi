/*
 * URLs for the /media grid (specs/03-tag-search). The URL holds the search that was run, so these build links that
 * keep or change it.
 */
import { SEARCH_PARAMS, searchParams, type MediaSearch } from './mediaSearch.ts';
import { parsePaging } from './paging.ts';

/** The parameters the grid understands: paging, then the search (tags, filters and sort, specs/04-advanced-search). */
export const GRID_PARAMS = ['offset', 'count', ...SEARCH_PARAMS] as const;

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
 * The link that runs `search`: the current URL with every search parameter (tags, filters, sort) replaced by the
 * search's own, and `offset` removed, so a new search starts at the first page. Every other parameter (such as count)
 * is kept.
 */
export function searchHref(url: Pick<URL, 'pathname' | 'search'>, search: MediaSearch): string {
	const params = new URLSearchParams(url.search);
	for (const name of SEARCH_PARAMS) params.delete(name);
	params.delete('offset');
	for (const [name, value] of Object.entries(searchParams(search))) params.set(name, value);
	return withSearch(url.pathname, params.toString());
}

/* The current URL without one parameter (a bad filter's "Remove this filter" link), from the first page. */
export function withoutParam(url: Pick<URL, 'pathname' | 'search'>, name: string): string {
	const params = new URLSearchParams(url.search);
	params.delete(name);
	params.delete('offset');
	return withSearch(url.pathname, params.toString());
}

/*
 * The details link for an item, carrying the grid's search as `from` so "Back to grid" can return to it, and the item's
 * place in that search as `at` (0-based, counted from the first result, not the page), so the detail page can step to
 * the items either side of it.
 */
export function detailHref(id: number, gridParams: ReadableParams, at?: number): string {
	return stepHref(id, gridSearch(gridParams), at);
}

/* A detail page link from `from` (a grid query string, as detailHref writes it) and a place in the search. */
export function stepHref(id: number, from: string | null, at?: number): string {
	const params = new URLSearchParams();
	if (from) params.set('from', from);
	if (at !== undefined) params.set('at', String(at));
	const query = params.toString();
	return query ? `/media/${id}?${query}` : `/media/${id}`;
}

/* `at` from a detail page URL: a whole number of 0 or more, or undefined. */
export function parseAt(raw: string | null): number | undefined {
	return raw !== null && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

/* The grid parameters held in `from`. An old numeric `from` (spec 02 carried only the offset) is read as the offset. */
export function fromParams(from: string | null): URLSearchParams {
	if (from === null) return new URLSearchParams();
	const params = /^\d+$/.test(from)
		? new URLSearchParams({ offset: from })
		: new URLSearchParams(from);
	return new URLSearchParams(gridSearch(params));
}

/*
 * "Back to grid" from a detail page's `from` parameter: /media with the grid's parameters only, so `from` can't lead
 * anywhere else. With `at`, it returns to the grid page holding that place, which differs from the page in `from` once
 * the arrows have stepped past either end of it.
 */
export function backHref(from: string | null, at?: number): string {
	const params = fromParams(from);
	if (at !== undefined) {
		const { count } = parsePaging(params);
		params.set('offset', String(Math.floor(at / count) * count));
	}
	if (params.get('offset') === '0') params.delete('offset');
	return withSearch('/media', gridSearch(params));
}
