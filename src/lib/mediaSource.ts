/*
 * Where a feature's media comes from (specs/05-tag-ranker, "The pool: a media source"). A source is a GET /media query,
 * so it fits in a URL and goes to any route that takes the /media filters (GET /rank/matchup today; Session and
 * Discover later). Saved searches and collections are planned as more kinds; neither exists in the front end yet.
 */
import { itemText } from './tagQuery.ts';
import {
	describeFilters,
	emptySearch,
	parseSearch,
	sameSearch,
	searchParams,
	type MediaSearch,
	type SearchError
} from './mediaSearch.ts';

/** A media source. `search.sort` is always 'id': a pool has no order. */
export type MediaSource = { kind: 'search'; search: MediaSearch };

type ReadableParams = Pick<URLSearchParams, 'getAll'>;

export const emptySource = (): MediaSource => ({ kind: 'search', search: emptySearch() });

/** A search as a source, dropping its sort. */
export const searchSource = (search: MediaSearch): MediaSource => ({
	kind: 'search',
	search: { ...search, sort: 'id' }
});

/** The URL's source. As parseSearch, but `sort` is ignored, errors included: the pool has no order. */
export function parseSource(params: ReadableParams): { value: MediaSource; errors: SearchError[] } {
	const { value, errors } = parseSearch(params);
	return {
		value: searchSource(value),
		errors: errors.filter((error) => error.param !== 'sort')
	};
}

/** A source as query parameters, in searchParams' fixed order. */
export const sourceParams = (source: MediaSource): Record<string, string> =>
	searchParams({ ...source.search, sort: 'id' });

/** A source as a query string, without the `?`. Empty for "All media". */
export const sourceQuery = (source: MediaSource): string =>
	new URLSearchParams(sourceParams(source)).toString();

export const isEmptySource = (source: MediaSource): boolean =>
	sameSearch(source.search, emptySearch());

export const sameSource = (a: MediaSource, b: MediaSource): boolean =>
	sourceQuery(a) === sourceQuery(b);

/** A short line for the applied source: "All media", or its tags and filters joined with " · ". */
export function describeSource(source: MediaSource): string {
	if (isEmptySource(source)) return 'All media';
	const parts: string[] = [];
	if (source.search.tags.length > 0) parts.push(source.search.tags.map(itemText).join(', '));
	const filters = describeFilters(source.search.filters, 'id');
	if (filters) parts.push(filters);
	return parts.join(' · ');
}
