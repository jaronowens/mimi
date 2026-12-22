import { describe, it, expect } from 'vitest';
import {
	gridSearch,
	searchHref,
	detailHref,
	backHref,
	withoutParam,
	stepHref,
	parseAt
} from './gridURL.ts';
import { emptySearch, type MediaSearch } from './mediaSearch.ts';

const elf: MediaSearch = { ...emptySearch(), tags: [{ kind: 'tag', name: 'elf', negated: false }] };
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
		expect(
			searchHref(new URL('http://x/media?tags=%5B%22elf%22%5D&offset=100'), emptySearch())
		).toBe('/media');
		expect(searchHref(new URL('http://x/media?tags=%5B%22elf%22%5D&count=20'), emptySearch())).toBe(
			'/media?count=20'
		);
	});

	it('writes filters and sort, replacing the old ones', () => {
		const search: MediaSearch = {
			...emptySearch(),
			filters: { rating: [{ min: 4, max: null }], isVideo: false },
			sort: 'picks'
		};
		expect(
			searchHref(new URL('http://x/media?count=50&reaction=like&sort=rank&offset=100'), search)
		).toBe('/media?count=50&rating=4-&isVideo=false&sort=picks');
	});
});

describe('withoutParam', () => {
	it('drops one parameter and the offset', () => {
		expect(
			withoutParam(new URL('http://x/media?rating=7&reaction=like&offset=100'), 'rating')
		).toBe('/media?reaction=like');
		expect(withoutParam(new URL('http://x/media?rating=7'), 'rating')).toBe('/media');
	});
});

describe('detailHref', () => {
	it('carries the grid search as from', () => {
		const href = detailHref(812, new URLSearchParams('offset=100&tags=%5B%22elf%22%5D'));
		expect(new URL(href, 'http://x').searchParams.get('from')).toBe(
			'offset=100&tags=%5B%22elf%22%5D'
		);
	});

	it('carries filters and sort', () => {
		const href = detailHref(1, new URLSearchParams('rating=4-&junk=1&sort=picks&name=cat'));
		expect(new URL(href, 'http://x').searchParams.get('from')).toBe(
			'rating=4-&name=cat&sort=picks'
		);
	});

	it('adds nothing on a plain first page', () => {
		expect(detailHref(812, new URLSearchParams())).toBe('/media/812');
	});

	it('carries the place in the search as at', () => {
		expect(detailHref(812, new URLSearchParams(), 0)).toBe('/media/812?at=0');
		const href = detailHref(812, new URLSearchParams('offset=100'), 157);
		expect(new URL(href, 'http://x').searchParams.get('at')).toBe('157');
	});
});

describe('stepHref', () => {
	it('keeps from as it is and sets at', () => {
		expect(stepHref(5, 'offset=100&sort=newest', 101)).toBe(
			'/media/5?from=offset%3D100%26sort%3Dnewest&at=101'
		);
		expect(stepHref(5, null, 3)).toBe('/media/5?at=3');
		expect(stepHref(5, '', undefined)).toBe('/media/5');
	});
});

describe('parseAt', () => {
	it('reads whole numbers only', () => {
		expect(parseAt('0')).toBe(0);
		expect(parseAt('42')).toBe(42);
		expect(parseAt(null)).toBeUndefined();
		expect(parseAt('-1')).toBeUndefined();
		expect(parseAt('1.5')).toBeUndefined();
		expect(parseAt('x')).toBeUndefined();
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

	it('keeps filters and sort', () => {
		expect(backHref('offset=100&reaction=like&sort=newest')).toBe(
			'/media?offset=100&reaction=like&sort=newest'
		);
	});

	it('drops anything the grid does not understand', () => {
		expect(backHref('offset=100&redirect=https%3A%2F%2Fevil.test')).toBe('/media?offset=100');
	});

	it('goes to the page holding at, keeping count and the search', () => {
		expect(backHref('offset=100&sort=newest', 250)).toBe('/media?offset=200&sort=newest');
		expect(backHref('offset=100&count=50&sort=newest', 99)).toBe(
			'/media?offset=50&count=50&sort=newest'
		);
		expect(backHref('offset=100', 42)).toBe('/media');
		expect(backHref(null, 150)).toBe('/media?offset=100');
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
