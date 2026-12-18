import { describe, it, expect } from 'vitest';
import { parsePaging, pageInfo, lastPageOffset, MEDIA_PAGE_SIZE, MAX_PAGE_SIZE } from './paging.ts';

const parse = (query: string) => parsePaging(new URLSearchParams(query));

describe('parsePaging', () => {
	it('defaults to the first page at the default size', () => {
		expect(parse('')).toEqual({ offset: 0, count: MEDIA_PAGE_SIZE });
	});

	it('reads valid values', () => {
		expect(parse('offset=200&count=50')).toEqual({ offset: 200, count: 50 });
	});

	it('falls back for negative, fractional and non-numeric values', () => {
		expect(parse('offset=-5&count=-1')).toEqual({ offset: 0, count: MEDIA_PAGE_SIZE });
		expect(parse('offset=1.5&count=2.5')).toEqual({ offset: 0, count: MEDIA_PAGE_SIZE });
		expect(parse('offset=abc&count=')).toEqual({ offset: 0, count: MEDIA_PAGE_SIZE });
	});

	it('clamps count to 1 and the API maximum', () => {
		expect(parse('count=0').count).toBe(1);
		expect(parse('count=9999').count).toBe(MAX_PAGE_SIZE);
	});
});

describe('pageInfo', () => {
	it('has no previous page on the first page', () => {
		expect(pageInfo({ offset: 0, count: 100, total: 250 })).toEqual({
			first: 1,
			last: 100,
			total: 250,
			prev: null,
			next: 100
		});
	});

	it('has no next page on the last page, which may be short', () => {
		expect(pageInfo({ offset: 200, count: 100, total: 250 })).toEqual({
			first: 201,
			last: 250,
			total: 250,
			prev: 100,
			next: null
		});
	});

	it('goes back to 0, not below, from an offset that is not a multiple of count', () => {
		expect(pageInfo({ offset: 30, count: 100, total: 250 }).prev).toBe(0);
	});

	it('shows nothing for an empty result', () => {
		expect(pageInfo({ offset: 0, count: 100, total: 0 })).toEqual({
			first: 0,
			last: 0,
			total: 0,
			prev: null,
			next: null
		});
	});
});

describe('lastPageOffset', () => {
	it('is the start of the last page', () => {
		expect(lastPageOffset(250, 100)).toBe(200);
		expect(lastPageOffset(200, 100)).toBe(100);
		expect(lastPageOffset(0, 100)).toBe(0);
	});
});
