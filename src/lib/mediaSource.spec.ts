import { describe, it, expect } from 'vitest';
import {
	describeSource,
	emptySource,
	isEmptySource,
	parseSource,
	sameSource,
	searchSource,
	sourceParams,
	sourceQuery
} from './mediaSource.ts';
import { emptySearch } from './mediaSearch.ts';

const params = (query: string) => new URLSearchParams(query);

describe('parseSource', () => {
	it('reads tags and filters as parseSearch does', () => {
		const { value, errors } = parseSource(
			params('tags=["elf","-meta:highres"]&rating=3-&reaction=like')
		);
		expect(errors).toEqual([]);
		expect(sourceQuery(value)).toBe(
			new URLSearchParams({
				tags: '["elf","-meta:highres"]',
				rating: '3-',
				reaction: 'like'
			}).toString()
		);
	});

	it('ignores sort, valid or not', () => {
		expect(parseSource(params('sort=rating')).value.search.sort).toBe('id');
		const bad = parseSource(params('sort=random&rating=4'));
		expect(bad.errors).toEqual([]);
		expect(bad.value.search.filters.rating).toEqual([{ min: 4, max: 4 }]);
	});

	it('keeps the other errors', () => {
		const { errors } = parseSource(params('rating=7&sort=random'));
		expect(errors.map((e) => e.param)).toEqual(['rating']);
	});
});

describe('writing', () => {
	it('round-trips through the URL', () => {
		for (const query of ['', 'tags=["a"]', 'rating=4-,none&picks=1-', 'tags=["a | b"]&name=cat']) {
			const source = parseSource(params(query)).value;
			expect(parseSource(params(sourceQuery(source))).value).toEqual(source);
		}
	});

	it('never writes a sort', () => {
		const source = { kind: 'search', search: { ...emptySearch(), sort: 'rank' } } as const;
		expect(sourceParams(source)).toEqual({});
		expect(searchSource({ ...emptySearch(), sort: 'newest' }).search.sort).toBe('id');
	});

	it('compares sources by their query', () => {
		expect(
			sameSource(parseSource(params('rating=4')).value, parseSource(params('rating=4')).value)
		).toBe(true);
		expect(sameSource(emptySource(), parseSource(params('rating=4')).value)).toBe(false);
		expect(isEmptySource(emptySource())).toBe(true);
		expect(isEmptySource(parseSource(params('sort=rating')).value)).toBe(true);
	});
});

describe('describeSource', () => {
	const describeQuery = (query: string) => describeSource(parseSource(params(query)).value);

	it('says "All media" when empty', () => {
		expect(describeQuery('')).toBe('All media');
	});

	it('lists tags, then filters', () => {
		expect(describeQuery('tags=["elf","-meta:highres"]')).toBe('elf, -meta:highres');
		expect(describeQuery('rating=3-&reaction=like')).toBe('Rating 3+ · Liked');
		expect(describeQuery('tags=["elf"]&reaction=like')).toBe('elf · Liked');
	});
});
