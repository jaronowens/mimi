/* Paging for media grids, in the API's offset and count terms. */

/** Items per grid page. 100 to start; may drop to 50. */
export const MEDIA_PAGE_SIZE = 100;
/** The API's largest `count`. */
export const MAX_PAGE_SIZE = 500;

export interface Paging {
	offset: number;
	count: number;
}

/* A whole number of 0 or more, or undefined for anything else (missing, negative, fractional, not a number). */
const wholeNumber = (raw: string | null): number | undefined => {
	if (raw === null || !/^\d+$/.test(raw.trim())) return undefined;
	return Number(raw);
};

/* `offset` and `count` from the URL, clamped so the request is always valid. */
export function parsePaging(params: URLSearchParams): Paging {
	const offset = wholeNumber(params.get('offset')) ?? 0;
	const count = wholeNumber(params.get('count')) ?? MEDIA_PAGE_SIZE;
	return { offset, count: Math.min(Math.max(count, 1), MAX_PAGE_SIZE) };
}

export interface PageInfo {
	/** 1-based position of the first and last item shown; both 0 when there are none. */
	first: number;
	last: number;
	total: number;
	/** The offsets of the previous and next pages, or null at either end. */
	prev: number | null;
	next: number | null;
}

export function pageInfo({ offset, count, total }: Paging & { total: number }): PageInfo {
	const shown = Math.max(0, Math.min(count, total - offset));
	return {
		first: shown > 0 ? offset + 1 : 0,
		last: offset + shown,
		total,
		prev: offset > 0 ? Math.max(0, offset - count) : null,
		next: offset + count < total ? offset + count : null
	};
}

/* The offset of the last page, for a request that ran past the end. */
export const lastPageOffset = (total: number, count: number): number =>
	total > 0 ? Math.floor((total - 1) / count) * count : 0;
