import { describe, it, expect } from 'vitest';
import {
	normalizeName,
	parseTerm,
	parseItem,
	termText,
	itemText,
	parseQuery,
	serializeQuery,
	sameItem,
	sameQuery,
	termCount,
	MAX_TERMS,
	type TagQuery
} from './tagQuery.ts';

const tag = (name: string, negated = false) => ({ kind: 'tag' as const, name, negated });

describe('normalizeName', () => {
	it('matches the API: trims, collapses whitespace, lowercases', () => {
		expect(normalizeName('  Elf   Ears ')).toBe('elf ears');
	});

	it('removes whitespace around the first colon only', () => {
		expect(normalizeName('Creator : Owler')).toBe('creator:owler');
		expect(normalizeName('series:honkai: star rail')).toBe('series:honkai: star rail');
		expect(normalizeName('series : honkai : star rail')).toBe('series:honkai : star rail');
	});

	it('leaves a leading colon alone', () => {
		expect(normalizeName(':)')).toBe(':)');
	});
});

describe('parseTerm', () => {
	it('parses each kind, negated or not', () => {
		expect(parseTerm('elf').value).toEqual(tag('elf'));
		expect(parseTerm('-Elf').value).toEqual(tag('elf', true));
		expect(parseTerm('creator:*').value).toEqual({
			kind: 'namespace',
			name: 'creator',
			negated: false
		});
		expect(parseTerm('-Creator : *').value).toEqual({
			kind: 'namespace',
			name: 'creator',
			negated: true
		});
		expect(parseTerm('*:owler').value).toEqual({ kind: 'subtag', name: 'owler', negated: false });
		expect(parseTerm('*:nier:automata').value).toEqual({
			kind: 'subtag',
			name: 'nier:automata',
			negated: false
		});
	});

	it('keeps colons after the first in a plain tag', () => {
		expect(parseTerm('series:nier:automata').value).toEqual(tag('series:nier:automata'));
	});

	it('refuses what the API refuses, with a message', () => {
		for (const text of ['', '   ', '-', '--elf', '*', '*:*', ':*', '*:', '*:x:*', 'a:b:*']) {
			const parsed = parseTerm(text);
			expect(parsed.value, text).toBeUndefined();
			expect(parsed.error, text).toMatch(/\S/);
		}
	});

	it('names the problem', () => {
		expect(parseTerm('*').error).toMatch(/matches every tag/);
		expect(parseTerm('a:b:*').error).toMatch(/namespace can't contain/);
		expect(parseTerm('*:').error).toMatch(/subtag/);
		expect(parseTerm('--elf').error).toMatch(/only one "-"/);
	});
});

describe('termText and itemText', () => {
	it('writes each kind back', () => {
		for (const text of ['elf', '-elf', 'creator:*', '-creator:*', '*:owler', '-*:owler']) {
			expect(termText(parseTerm(text).value!)).toBe(text);
		}
	});

	it('joins a group with " | "', () => {
		expect(itemText([tag('sfw'), tag('nsfw', true)])).toBe('sfw | -nsfw');
	});
});

describe('parseItem', () => {
	it('splits on " | " into an OR group', () => {
		expect(parseItem('sfw | -nsfw').value).toEqual([tag('sfw'), tag('nsfw', true)]);
	});

	it('treats a bar without spaces as part of the name', () => {
		expect(parseItem('a|b').value).toEqual(tag('a|b'));
	});

	it('drops repeats, and makes a one-term group a plain term', () => {
		expect(parseItem('a | A | b').value).toEqual([tag('a'), tag('b')]);
		expect(parseItem('a | a').value).toEqual(tag('a'));
	});

	it('refuses the whole item if any part is refused', () => {
		expect(parseItem('a | ').error).toBeDefined();
		expect(parseItem('a | * | b').error).toMatch(/matches every tag/);
	});
});

describe('sameItem, sameQuery and termCount', () => {
	it('compares groups in any order', () => {
		expect(sameItem([tag('a'), tag('b')], [tag('b'), tag('a')])).toBe(true);
		expect(sameItem([tag('a'), tag('b')], [tag('a'), tag('c')])).toBe(false);
		expect(sameItem(tag('a'), [tag('a')])).toBe(false);
		expect(sameItem(tag('a'), tag('a', true))).toBe(false);
	});

	it('compares queries item by item', () => {
		expect(sameQuery([tag('a'), [tag('b'), tag('c')]], [tag('a'), [tag('c'), tag('b')]])).toBe(
			true
		);
		expect(sameQuery([tag('a')], [tag('a'), tag('b')])).toBe(false);
	});

	it('counts every term of a group', () => {
		expect(termCount([tag('a'), [tag('b'), tag('c')]])).toBe(3);
		expect(termCount([])).toBe(0);
	});
});

describe('parseQuery and serializeQuery', () => {
	it('round-trips terms and groups unchanged', () => {
		const json = '["elf",["sfw","-nsfw"],"-creator:*","*:owler"]';
		const parsed = parseQuery(json);
		expect(parsed.value).toEqual([
			tag('elf'),
			[tag('sfw'), tag('nsfw', true)],
			{ kind: 'namespace', name: 'creator', negated: true },
			{ kind: 'subtag', name: 'owler', negated: false }
		]);
		expect(serializeQuery(parsed.value!)).toBe(json);
	});

	it('keeps a one-term group as a group', () => {
		const json = '[["*:alfie"]]';
		expect(serializeQuery(parseQuery(json).value!)).toBe(json);
	});

	it('normalizes terms', () => {
		expect(serializeQuery(parseQuery('["Creator : Owler"]').value!)).toBe('["creator:owler"]');
	});

	it('reads a missing or empty parameter, and [], as an empty query', () => {
		expect(parseQuery(null).value).toEqual([]);
		expect(parseQuery('').value).toEqual([]);
		expect(parseQuery('[]').value).toEqual([]);
	});

	it('writes an empty query as an empty string', () => {
		expect(serializeQuery([])).toBe('');
	});

	it('refuses malformed input', () => {
		for (const param of [
			'[',
			'{"tags":1}',
			'"elf"',
			'[1]',
			'[[]]',
			'[["a",["b"]]]',
			'["*"]',
			'[["a",2]]'
		]) {
			expect(parseQuery(param).error, param).toMatch(/\S/);
		}
	});

	it('allows MAX_TERMS terms and refuses one more', () => {
		const terms = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => `t${i}`));
		expect((parseQuery(terms(MAX_TERMS)).value as TagQuery).length).toBe(MAX_TERMS);
		expect(parseQuery(terms(MAX_TERMS + 1)).error).toMatch(/more than 100/);
		// a group's terms count too: 60 in a group plus 40 alone is the limit, plus 41 is over it
		const grouped = (alone: number) =>
			JSON.stringify([
				Array.from({ length: 60 }, (_, i) => `a${i}`),
				...Array.from({ length: alone }, (_, i) => `b${i}`)
			]);
		expect(parseQuery(grouped(40)).error).toBeUndefined();
		expect(parseQuery(grouped(41)).error).toMatch(/more than 100/);
	});
});
