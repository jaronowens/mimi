/*
 * The whole /media search: tags, filters and a sort, as held in the URL (specs/04-advanced-search). Pure functions, no
 * UI. Parsing mirrors mimi-api's util/queryParams.ts, so anything the panel builds is valid and anything the API
 * accepts can be shown.
 */
import type { SavedQuery } from '@mimi/api-types';
import { parseQuery, serializeQuery, type TagQuery } from './tagQuery.ts';

/** One item of a range list, as mimi-api's entity/mediaSearch.ts: `N` is `{ min: N, max: N }`, `N-` has `max: null`. */
export type RangeItem = { min: number; max: number | null } | 'none';

export type ReactionFilter = 'like' | 'dislike' | 'none';

/** The supported file types (mimi-api's util/fileTypes.ts), with `jpeg` read as `jpg`. */
export const EXTENSIONS = ['jpg', 'png', 'webp', 'gif', 'mp4', 'webm'] as const;
export type Extension = (typeof EXTENSIONS)[number];
export const VIDEO_EXTENSIONS: readonly Extension[] = ['mp4', 'webm'];
export const IMAGE_EXTENSIONS: readonly Extension[] = ['jpg', 'png', 'webp', 'gif'];

export interface MediaFilters {
	rating?: RangeItem[];
	reaction?: ReactionFilter[];
	isVideo?: boolean;
	extension?: Extension;
	fileSource?: 'local' | 'hydrus';
	name?: string;
	picks?: RangeItem[];
	views?: RangeItem[];
	chances?: RangeItem[];
}

export const SORTS = ['id', 'newest', 'rating', 'picks', 'views', 'chances', 'rank'] as const;
export type MediaSort = (typeof SORTS)[number];

export interface MediaSearch {
	tags: TagQuery;
	filters: MediaFilters;
	sort: MediaSort;
}

/** A URL parameter that couldn't be read, with the reason. */
export interface SearchError {
	param: string;
	message: string;
}

/** The panel's sections, in their default order. */
export const ALL_SECTIONS = [
	'sort',
	'rating',
	'reaction',
	'type',
	'source',
	'name',
	'counters'
] as const;
export type Section = (typeof ALL_SECTIONS)[number];

export const MAX_RATING = 5;

/** The filter parameters, in the order they're written to the URL. */
export const FILTER_PARAMS = [
	'rating',
	'reaction',
	'isVideo',
	'extension',
	'fileSource',
	'name',
	'picks',
	'views',
	'chances'
] as const satisfies readonly (keyof MediaFilters)[];

/** Every parameter that is part of a search, in URL order. */
export const SEARCH_PARAMS = ['tags', ...FILTER_PARAMS, 'sort'] as const;

export const COUNTERS = ['picks', 'views', 'chances'] as const;
export type Counter = (typeof COUNTERS)[number];

export const emptySearch = (): MediaSearch => ({ tags: [], filters: {}, sort: 'id' });

/* --- Parsing (mirrors mimi-api's util/queryParams.ts) --- */

class ParamError extends Error {}

/* splitList: a comma list with no empty items, so `a,,b`, `a,` and `,a` are mistakes rather than quietly ignored. */
const splitList = (raw: string, name: string): string[] => {
	const items = raw.split(',');
	if (items.some((item) => item === '')) {
		throw new ParamError(`${name} must be a comma-separated list with no empty items`);
	}
	return items;
};

/* Keeps the first of each repeated item. `key` decides what counts as the same. */
const unique = <T>(items: T[], key: (item: T) => string = String): T[] => {
	const seen = new Set<string>();
	return items.filter((item) => {
		const k = key(item);
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
};

/* parseWholeNumber: digits only, a safe integer, at most `limit` when given. */
const parseWholeNumber = (raw: string, name: string, limit?: number): number => {
	const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
	if (!Number.isSafeInteger(value)) {
		throw new ParamError(`${name}: ${JSON.stringify(raw)} is not a whole number of 0 or more`);
	}
	if (limit !== undefined && value > limit) {
		throw new ParamError(`${name}: ${value} is above the maximum of ${limit}`);
	}
	return value;
};

/* parseRangeList: `N`, `N-M` (inclusive), `N-` (N or more) and, where allowed, `none`. Items are ORed. */
const parseRangeList = (
	raw: string,
	name: string,
	allowNone: boolean,
	limit?: number
): RangeItem[] => {
	const items = splitList(raw, name).map((item): RangeItem => {
		if (item === 'none') {
			if (!allowNone) throw new ParamError(`${name} doesn't accept "none"`);
			return 'none';
		}
		const match = /^(\d+)(?:(-)(\d*))?$/.exec(item);
		if (!match) {
			throw new ParamError(
				`${name} items must be N, N-M or N-${allowNone ? ' or none' : ''}: ${JSON.stringify(item)}`
			);
		}
		const min = parseWholeNumber(match[1], name, limit);
		if (match[2] === undefined) return { min, max: min };
		if (match[3] === '') return { min, max: null };
		const max = parseWholeNumber(match[3], name, limit);
		if (min > max) {
			throw new ParamError(`${name}: the minimum is above the maximum in ${JSON.stringify(item)}`);
		}
		return { min, max };
	});
	return unique(items, rangeText);
};

const parseReaction = (raw: string): ReactionFilter[] => {
	const items = splitList(raw, 'reaction');
	for (const item of items) {
		if (item !== 'like' && item !== 'dislike' && item !== 'none') {
			throw new ParamError(`reaction items must be like, dislike or none: ${JSON.stringify(item)}`);
		}
	}
	return unique(items) as ReactionFilter[];
};

const parseIsVideo = (raw: string): boolean => {
	if (raw === 'true') return true;
	if (raw === 'false') return false;
	throw new ParamError('isVideo must be true or false');
};

const parseExtension = (raw: string): Extension => {
	const lower = raw.toLowerCase();
	const value = lower === 'jpeg' ? 'jpg' : lower;
	if (!(EXTENSIONS as readonly string[]).includes(value)) {
		throw new ParamError(`extension must be one of: jpg, jpeg, ${EXTENSIONS.slice(1).join(', ')}`);
	}
	return value as Extension;
};

const parseFileSource = (raw: string): 'local' | 'hydrus' => {
	if (raw !== 'local' && raw !== 'hydrus')
		throw new ParamError('fileSource must be local or hydrus');
	return raw;
};

const parseSort = (raw: string): MediaSort => {
	if (!(SORTS as readonly string[]).includes(raw)) {
		throw new ParamError(`sort must be one of: ${SORTS.join(', ')}`);
	}
	return raw as MediaSort;
};

const FILTER_PARSERS: { [K in keyof MediaFilters]-?: (raw: string) => MediaFilters[K] } = {
	rating: (raw) => parseRangeList(raw, 'rating', true, MAX_RATING),
	reaction: parseReaction,
	isVideo: parseIsVideo,
	extension: parseExtension,
	fileSource: parseFileSource,
	name: (raw) => raw,
	picks: (raw) => parseRangeList(raw, 'picks', false),
	views: (raw) => parseRangeList(raw, 'views', false),
	chances: (raw) => parseRangeList(raw, 'chances', false)
};

/** Anything search parameters can be read from: URLSearchParams, or SvelteKit's read-only page.url.searchParams. */
type ReadableParams = Pick<URLSearchParams, 'getAll'>;

/*
 * The URL's search. A parameter that doesn't parse is left out of the value and reported in `errors`, one per
 * parameter. A repeated parameter is an error (the API answers 400 for it); one this doesn't know is ignored. An empty
 * value is "not set".
 */
export function parseSearch(params: ReadableParams): {
	value: MediaSearch;
	errors: SearchError[];
} {
	const value = emptySearch();
	const errors: SearchError[] = [];

	// The one value of `name`, or undefined when it's missing or empty; repeats are an error
	const single = (name: string): string | undefined => {
		const all = params.getAll(name);
		if (all.length > 1) {
			errors.push({ param: name, message: `${name} is given more than once` });
			return undefined;
		}
		return all[0] === '' ? undefined : all[0];
	};

	const tagsRaw = single('tags');
	if (tagsRaw !== undefined) {
		const tags = parseQuery(tagsRaw);
		if (tags.error !== undefined) errors.push({ param: 'tags', message: tags.error });
		else value.tags = tags.value;
	}

	for (const name of FILTER_PARAMS) {
		const raw = single(name);
		if (raw === undefined) continue;
		try {
			const parsed = FILTER_PARSERS[name](raw);
			if (name === 'name' && (parsed as string).trim() === '') continue;
			(value.filters as Record<string, unknown>)[name] = parsed;
		} catch (e) {
			if (!(e instanceof ParamError)) throw e;
			errors.push({ param: name, message: e.message });
		}
	}

	const sortRaw = single('sort');
	if (sortRaw !== undefined) {
		try {
			value.sort = parseSort(sortRaw);
		} catch (e) {
			if (!(e instanceof ParamError)) throw e;
			errors.push({ param: 'sort', message: e.message });
		}
	}

	return { value, errors };
}

/* --- Writing --- */

/** One range item as the API writes it: `N`, `N-M`, `N-` or `none`. */
export function rangeText(item: RangeItem): string {
	if (item === 'none') return 'none';
	if (item.max === null) return `${item.min}-`;
	if (item.max === item.min) return String(item.min);
	return `${item.min}-${item.max}`;
}

/* A filter's URL value, or undefined when it doesn't filter anything (and is left out). */
function filterValue(name: keyof MediaFilters, filters: MediaFilters): string | undefined {
	const value = filters[name];
	if (value === undefined) return undefined;
	switch (name) {
		case 'rating':
		case 'picks':
		case 'views':
		case 'chances': {
			const items = value as RangeItem[];
			return items.length > 0 ? items.map(rangeText).join(',') : undefined;
		}
		case 'reaction': {
			const items = value as ReactionFilter[];
			// None, or all three, filter nothing
			return items.length === 0 || new Set(items).size === 3 ? undefined : items.join(',');
		}
		case 'isVideo':
			return String(value);
		case 'name': {
			const text = (value as string).trim();
			return text === '' ? undefined : text;
		}
		default:
			return value as string;
	}
}

/*
 * A search as URL parameters, in a fixed order (tags, the filters, sort). Empty filters and the default sort are left
 * out, so the same search always has the same URL.
 */
export function searchParams(search: MediaSearch): Record<string, string> {
	const out: Record<string, string> = {};
	const tags = serializeQuery(search.tags);
	if (tags) out.tags = tags;
	for (const name of FILTER_PARAMS) {
		const value = filterValue(name, search.filters);
		if (value !== undefined) out[name] = value;
	}
	if (search.sort !== 'id') out.sort = search.sort;
	return out;
}

/** Whether two searches would run the same request. */
export const sameSearch = (a: MediaSearch, b: MediaSearch): boolean =>
	new URLSearchParams(searchParams(a)).toString() ===
	new URLSearchParams(searchParams(b)).toString();

/** Whether two filter sets (and sorts) are the same, ignoring tags. */
export const sameFilters = (a: MediaFilters, b: MediaFilters): boolean =>
	sameSearch({ tags: [], filters: a, sort: 'id' }, { tags: [], filters: b, sort: 'id' });

/** How many filters are set, for the Filters button's badge. Tags and sort don't count. */
export const filterCount = (filters: MediaFilters): number =>
	FILTER_PARAMS.filter((name) => filterValue(name, filters) !== undefined).length;

/** The search as a saved search's query (POST /search): tags as the array, everything else a string. */
export function toSavedQuery(search: MediaSearch): SavedQuery {
	const { tags, ...rest } = searchParams(search);
	const query: SavedQuery = { ...rest };
	if (tags) query.tags = JSON.parse(tags) as unknown[];
	return query;
}

/* --- Simple ranges, for the panel's From / To and Min / Max controls --- */

/** A range list as one range plus an optional `none`. `min` and `max` are undefined for "Any". */
export interface SimpleRange {
	min?: number;
	max?: number;
	none: boolean;
}

/*
 * A range list as one range plus an optional `none`, or null when it can't be shown that way (more than one range:
 * "Custom"). `lowest` is the smallest value the field takes, so `0-2` reads as "To 2" with no From.
 */
export function asSimpleRange(items: RangeItem[] | undefined, lowest = 0): SimpleRange | null {
	if (items === undefined || items.length === 0) return { none: false };
	const ranges = items.filter((item) => item !== 'none');
	const none = ranges.length < items.length;
	if (ranges.length > 1) return null;
	if (ranges.length === 0) return { none };
	const [{ min, max }] = ranges;
	return {
		min: min === lowest && max !== null ? undefined : min,
		max: max === null ? undefined : max,
		none
	};
}

/*
 * The panel's simple range back as a range list, or undefined for "no filter". Min only is `N-`, max only is
 * `lowest-M`, both equal is `N`. The caller checks min <= max first.
 */
export function fromSimpleRange(range: SimpleRange, lowest = 0): RangeItem[] | undefined {
	const items: RangeItem[] = [];
	if (range.min !== undefined || range.max !== undefined) {
		items.push({ min: range.min ?? lowest, max: range.max ?? null });
	}
	if (range.none) items.push('none');
	return items.length > 0 ? items : undefined;
}

/* --- The summary line --- */

const SORT_TEXT: Record<MediaSort, string> = {
	id: 'Oldest first',
	newest: 'Newest first',
	rating: 'Sorted by rating',
	picks: 'Sorted by picks',
	views: 'Sorted by views',
	chances: 'Sorted by chances',
	rank: 'Sorted by rank score'
};

export const SORT_LABELS: Record<MediaSort, string> = {
	id: 'Default (oldest first)',
	newest: 'Newest first',
	rating: 'Rating',
	picks: 'Picks',
	views: 'Views',
	chances: 'Chances',
	rank: 'Rank score'
};

/* A range as a short phrase: `4+`, `2–4`, `4`. */
function rangePhrase(item: Exclude<RangeItem, 'none'>): string {
	if (item.max === null) return `${item.min}+`;
	if (item.max === item.min) return String(item.min);
	return `${item.min}–${item.max}`;
}

function rangeDescription(label: string, items: RangeItem[], noneText?: string): string {
	const simple = asSimpleRange(items);
	if (simple === null) return `${label}: ${items.map(rangeText).join(', ')}`;
	const range = items.find((item) => item !== 'none');
	const parts: string[] = [];
	if (range !== undefined) parts.push(`${label} ${rangePhrase(range)}`);
	if (simple.none && noneText) {
		parts.push(parts.length > 0 ? `or ${noneText.toLowerCase()}` : noneText);
	}
	return parts.join(' ');
}

const REACTION_TEXT: Record<ReactionFilter, string> = {
	like: 'Liked',
	dislike: 'Disliked',
	none: 'No reaction'
};

/** The search's filters and sort as a short line, such as "Rating 4+ · Liked · Images · Sorted by picks". */
export function describeFilters(filters: MediaFilters, sort: MediaSort): string {
	const parts: string[] = [];
	if (filterValue('rating', filters) !== undefined) {
		parts.push(rangeDescription('Rating', filters.rating!, 'Unrated'));
	}
	if (filterValue('reaction', filters) !== undefined) {
		const [first, ...rest] = filters.reaction!.map((r) => REACTION_TEXT[r]);
		parts.push([first, ...rest.map((text) => text.toLowerCase())].join(' or '));
	}
	if (filters.isVideo !== undefined) parts.push(filters.isVideo ? 'Videos' : 'Images');
	if (filters.extension !== undefined) parts.push(`.${filters.extension}`);
	if (filters.fileSource !== undefined) {
		parts.push(filters.fileSource === 'local' ? 'Local only' : 'Hydrus only');
	}
	if (filterValue('name', filters) !== undefined) {
		parts.push(`Name contains "${filters.name!.trim()}"`);
	}
	for (const counter of COUNTERS) {
		if (filterValue(counter, filters) !== undefined) {
			const label = counter[0].toUpperCase() + counter.slice(1);
			parts.push(rangeDescription(label, filters[counter]!));
		}
	}
	if (sort !== 'id') parts.push(SORT_TEXT[sort]);
	return parts.join(' · ');
}
