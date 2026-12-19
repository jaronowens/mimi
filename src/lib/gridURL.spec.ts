import { describe, it, expect } from 'vitest';
import { gridSearch, searchHref, detailHref, backHref } from './gridURL.ts';
import type { TagQuery } from './tagQuery.ts';

const elf: TagQuery = [{ kind: 'tag', name: 'elf', negated: false }];
const tagsParam = (href: string) => new URL(href, 'http://x').searchParams.get('tags');

describe('gridSearch', () => {
	it('keeps only the grid parameters, in a fixed order', () => {
		const params = new URLSearchParams('tags=%5B%22elf%22%5D&junk=1&count=50&offset=100');
		expect(gridSearch(params)).toBe('offset=100&count=50&tags=%5B%22elf%22%5D');
	});

	it('gives an empty string when there are none', () => {
		expect(gridSearch(new URLSearchParams('junk=1&offset='))).toBe('');
	});
});

describe('searchHref', () => {
	it('sets tags, drops offset and keeps the rest', () => {
		const href = searchHref(new URL('http://x/media?offset=200&count=50&other=1'), elf);
		const url = new URL(href, 'http://x');
		expect(url.pathname).toBe('/media');
		expect(url.searchParams.get('offset')).toBeNull();
		expect(url.searchParams.get('count')).toBe('50');
		expect(url.searchParams.get('other')).toBe('1');
		expect(tagsParam(href)).toBe('["elf"]');
	});

	it('removes tags for an empty query', () => {
		expect(searchHref(new URL('http://x/media?tags=%5B%22elf%22%5D&offset=100'), [])).toBe(
			'/media'
		);
		expect(searchHref(new URL('http://x/media?tags=%5B%22elf%22%5D&count=20'), [])).toBe(
			'/media?count=20'
		);
	});
});

describe('detailHref', () => {
	it('carries the grid search as from', () => {
		const href = detailHref(812, new URLSearchParams('offset=100&tags=%5B%22elf%22%5D'));
		expect(new URL(href, 'http://x').searchParams.get('from')).toBe(
			'offset=100&tags=%5B%22elf%22%5D'
		);
	});

	it('adds nothing on a plain first page', () => {
		expect(detailHref(812, new URLSearchParams())).toBe('/media/812');
	});
});

describe('backHref', () => {
	it('returns to the same page of the same search', () => {
		const back = backHref('offset=100&tags=%5B%22elf%22%5D');
		expect(back).toBe('/media?offset=100&tags=%5B%22elf%22%5D');
		expect(tagsParam(back)).toBe('["elf"]');
	});

	it('reads an old numeric from as the offset', () => {
		expect(backHref('100')).toBe('/media?offset=100');
		expect(backHref('0')).toBe('/media');
	});

	it('drops anything the grid does not understand', () => {
		expect(backHref('offset=100&redirect=https%3A%2F%2Fevil.test')).toBe('/media?offset=100');
	});

	it('goes to /media with no from', () => {
		expect(backHref(null)).toBe('/media');
		expect(backHref('')).toBe('/media');
	});

	it('round-trips with detailHref', () => {
		const grid = new URLSearchParams('offset=200&count=50&tags=%5B%22-nsfw%22%5D');
		const from = new URL(detailHref(1, grid), 'http://x').searchParams.get('from');
		expect(backHref(from)).toBe('/media?offset=200&count=50&tags=%5B%22-nsfw%22%5D');
	});
});
