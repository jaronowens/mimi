import { describe, it, expect } from 'vitest';
import {
	parseSearch,
	searchParams,
	sameSearch,
	filterCount,
	describeFilters,
	asSimpleRange,
	fromSimpleRange,
	toSavedQuery,
	emptySearch,
	type MediaSearch,
	type RangeItem
} from './mediaSearch.ts';

const parse = (query: string) => parseSearch(new URLSearchParams(query));
const errorFor = (query: string) => parse(query).errors.map((e) => `${e.param}: ${e.message}`);
const write = (search: Partial<MediaSearch>) =>
	new URLSearchParams(searchParams({ ...emptySearch(), ...search })).toString();
const range = (min: number, max: number | null): RangeItem => ({ min, max });

describe('parseSearch', () => {
	it('reads an empty URL as the empty search', () => {
		expect(parse('')).toEqual({ value: emptySearch(), errors: [] });
	});

	it('reads every filter and the sort', () => {
		const { value, errors } = parse(
			'tags=%5B%22elf%22%5D&rating=4-,none&reaction=like,none&isVideo=false&extension=JPEG' +
				'&fileSource=hydrus&name=cat&picks=5-10&views=3&chances=0-&sort=picks'
		);
		expect(errors).toEqual([]);
		expect(value).toEqual({
			tags: [{ kind: 'tag', name: 'elf', negated: false }],
			filters: {
				rating: [range(4, null), 'none'],
				reaction: ['like', 'none'],
				isVideo: false,
				extension: 'jpg',
				fileSource: 'hydrus',
				name: 'cat',
				picks: [range(5, 10)],
				views: [range(3, 3)],
				chances: [range(0, null)]
			},
			sort: 'picks'
		});
	});

	it('refuses what the API refuses, with its messages', () => {
		expect(errorFor('rating=6')).toEqual(['rating: rating: 6 is above the maximum of 5']);
		expect(errorFor('rating=4-2')).toEqual([
			'rating: rating: the minimum is above the maximum in "4-2"'
		]);
		expect(errorFor('rating=a')).toEqual([
			'rating: rating items must be N, N-M or N- or none: "a"'
		]);
		expect(errorFor('picks=none')).toEqual(['picks: picks doesn\'t accept "none"']);
		expect(errorFor('views=1,,2')).toEqual([
			'views: views must be a comma-separated list with no empty items'
		]);
		expect(errorFor('chances=-1')).toEqual(['chances: chances items must be N, N-M or N-: "-1"']);
		expect(errorFor('reaction=love')).toEqual([
			'reaction: reaction items must be like, dislike or none: "love"'
		]);
		expect(errorFor('isVideo=yes')).toEqual(['isVideo: isVideo must be true or false']);
		expect(errorFor('extension=bmp')).toEqual([
			'extension: extension must be one of: jpg, jpeg, png, webp, gif, mp4, webm'
		]);
		expect(errorFor('fileSource=cloud')).toEqual([
			'fileSource: fileSource must be local or hydrus'
		]);
		expect(errorFor('sort=random')).toEqual([
			'sort: sort must be one of: id, newest, rating, picks, views, chances, rank'
		]);
	});

	it('leaves a bad parameter out and keeps the rest', () => {
		const { value, errors } = parse('rating=9&reaction=like');
		expect(errors.map((e) => e.param)).toEqual(['rating']);
		expect(value.filters).toEqual({ reaction: ['like'] });
	});

	it('reports a repeated parameter', () => {
		expect(errorFor('rating=4&rating=5')).toEqual(['rating: rating is given more than once']);
	});

	it('reports tags errors in the same list', () => {
		expect(parse('tags=%5B').errors).toEqual([
			{ param: 'tags', message: 'The search in this link is not valid JSON.' }
		]);
	});

	it('ignores unknown and empty parameters', () => {
		expect(parse('junk=1&rating=&name=%20%20&offset=100')).toEqual({
			value: emptySearch(),
			errors: []
		});
	});

	it('drops repeated list items, keeping the first', () => {
		expect(parse('reaction=like,none,like').value.filters.reaction).toEqual(['like', 'none']);
		expect(parse('rating=4,1,4-4').value.filters.rating).toEqual([range(4, 4), range(1, 1)]);
	});
});

describe('searchParams', () => {
	it('writes the parameters in a fixed order', () => {
		expect(
			write({
				sort: 'rank',
				filters: { chances: [range(1, null)], rating: [range(4, null)], isVideo: true },
				tags: [{ kind: 'tag', name: 'elf', negated: true }]
			})
		).toBe('tags=%5B%22-elf%22%5D&rating=4-&isVideo=true&chances=1-&sort=rank');
	});

	it('leaves out empty filters, the default sort, and all three reactions', () => {
		expect(
			write({
				filters: { rating: [], reaction: ['like', 'dislike', 'none'], name: '  ', picks: [] },
				sort: 'id'
			})
		).toBe('');
	});

	it('writes ranges as N, N-M and N-', () => {
		expect(write({ filters: { rating: [range(4, 4), range(1, 2), range(3, null), 'none'] } })).toBe(
			'rating=4%2C1-2%2C3-%2Cnone'
		);
	});

	it('round-trips through parseSearch', () => {
		const queries = [
			'rating=1%2C4',
			'rating=0-1%2C4-%2Cnone&reaction=dislike%2Clike',
			'tags=%5B%5B%22a%22%2C%22-b%22%5D%5D&extension=webm&fileSource=local&name=a+b&sort=newest',
			'picks=5-10&views=0&chances=2-'
		];
		for (const query of queries) {
			expect(new URLSearchParams(searchParams(parse(query).value)).toString()).toBe(query);
		}
	});
});

describe('sameSearch', () => {
	it('compares the written form', () => {
		const a = parse('extension=jpeg&reaction=like').value;
		const b = parse('reaction=like&extension=jpg').value;
		expect(sameSearch(a, b)).toBe(true);
		expect(sameSearch(parse('rating=4,5').value, parse('rating=5,4').value)).toBe(false);
		expect(sameSearch(emptySearch(), { ...emptySearch(), sort: 'newest' })).toBe(false);
	});
});

describe('filterCount', () => {
	it('counts each set filter once, not tags or sort', () => {
		expect(filterCount({})).toBe(0);
		expect(
			filterCount(parse('rating=4-,none&reaction=like&isVideo=true&sort=rank').value.filters)
		).toBe(3);
		expect(filterCount({ reaction: ['like', 'dislike', 'none'], name: ' ' })).toBe(0);
	});
});

describe('describeFilters', () => {
	const describe_ = (query: string) => {
		const { filters, sort } = parse(query).value;
		return describeFilters(filters, sort);
	};

	it('describes each section', () => {
		expect(describe_('rating=4-')).toBe('Rating 4+');
		expect(describe_('rating=2-4')).toBe('Rating 2–4');
		expect(describe_('rating=4')).toBe('Rating 4');
		expect(describe_('rating=none')).toBe('Unrated');
		expect(describe_('rating=4-,none')).toBe('Rating 4+ or unrated');
		expect(describe_('rating=1,4')).toBe('Rating: 1, 4');
		expect(describe_('reaction=like,none')).toBe('Liked or no reaction');
		expect(describe_('isVideo=false&extension=gif')).toBe('Images · .gif');
		expect(describe_('fileSource=local')).toBe('Local only');
		expect(describe_('name=cat')).toBe('Name contains "cat"');
		expect(describe_('picks=5-&views=0-3')).toBe('Picks 5+ · Views 0–3');
		expect(describe_('sort=newest')).toBe('Newest first');
	});

	it('joins the parts in URL order', () => {
		expect(describe_('sort=picks&isVideo=false&reaction=like&rating=4-')).toBe(
			'Rating 4+ · Liked · Images · Sorted by picks'
		);
		expect(describe_('')).toBe('');
	});
});

describe('simple ranges', () => {
	it('reads one range plus none', () => {
		expect(asSimpleRange(undefined)).toEqual({ none: false });
		expect(asSimpleRange([range(3, null)])).toEqual({ min: 3, max: undefined, none: false });
		expect(asSimpleRange([range(2, 4)])).toEqual({ min: 2, max: 4, none: false });
		expect(asSimpleRange([range(0, 2)])).toEqual({ min: undefined, max: 2, none: false });
		expect(asSimpleRange([range(0, null)])).toEqual({ min: 0, max: undefined, none: false });
		expect(asSimpleRange([range(4, null), 'none'])).toEqual({
			min: 4,
			max: undefined,
			none: true
		});
		expect(asSimpleRange(['none'])).toEqual({ none: true });
	});

	it('gives null for more than one range (Custom)', () => {
		expect(asSimpleRange([range(1, 1), range(4, 4)])).toBeNull();
		expect(asSimpleRange([range(0, 1), range(4, null), 'none'])).toBeNull();
	});

	it('writes the spec mappings', () => {
		const text = (r: Parameters<typeof fromSimpleRange>[0]) =>
			fromSimpleRange(r)
				?.map((i) => (i === 'none' ? 'none' : `${i.min}-${i.max ?? ''}`))
				.join(',');
		expect(text({ min: 3, none: false })).toBe('3-');
		expect(text({ min: 2, max: 4, none: false })).toBe('2-4');
		expect(text({ min: 4, max: 4, none: false })).toBe('4-4');
		expect(text({ max: 2, none: false })).toBe('0-2');
		expect(text({ min: 4, none: true })).toBe('4-,none');
		expect(text({ none: true })).toBe('none');
		expect(fromSimpleRange({ none: false })).toBeUndefined();
	});

	it('round-trips through the URL form', () => {
		for (const query of [
			'rating=3-',
			'rating=2-4',
			'rating=4',
			'rating=0-2',
			'rating=0-',
			'rating=0'
		]) {
			const items = parse(query).value.filters.rating;
			const back = fromSimpleRange(asSimpleRange(items)!);
			expect(write({ filters: { rating: back } })).toBe(query);
		}
	});
});

describe('toSavedQuery', () => {
	it('gives tags as an array and everything else as strings', () => {
		expect(
			toSavedQuery(parse('tags=%5B%22elf%22%5D&rating=4-&isVideo=false&sort=picks').value)
		).toEqual({ tags: ['elf'], rating: '4-', isVideo: 'false', sort: 'picks' });
		expect(toSavedQuery(emptySearch())).toEqual({});
	});
});
