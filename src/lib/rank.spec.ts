import { describe, it, expect } from 'vitest';
import type { Comparison, TagKinds } from '@mimi/api-types';
import {
	UNDO_STACK_LIMIT,
	UndoStack,
	buildChips,
	chipTint,
	counterChanges,
	NO_TAG_KINDS,
	keyAction,
	kindOf,
	namespaceOf,
	type KeyContext,
	type ShownMatchup
} from './rank.ts';
import { imageNode } from './test/media.ts';

describe('namespaceOf', () => {
	it('is the text before the first colon, if any', () => {
		expect(namespaceOf('series:nier:automata')).toBe('series');
		expect(namespaceOf('cat')).toBeNull();
		expect(namespaceOf(':)')).toBeNull();
	});
});

describe('kindOf', () => {
	const kinds: TagKinds = {
		rules: [
			{ pattern: 'source:', kind: 'excluded' },
			{ pattern: 'tagme', kind: 'excluded' },
			{ pattern: 'series:nier:automata', kind: 'content' },
			{ pattern: 'title:', kind: 'excluded' }
		],
		namespaces: [
			{ namespace: null, kind: 'content', source: 'default', tags: 10 },
			{ namespace: 'series', kind: 'identity', source: 'default', tags: 4 },
			{ namespace: 'meta', kind: 'excluded', source: 'default', tags: 2 },
			{ namespace: 'source', kind: 'excluded', source: 'rule', tags: 3 },
			{ namespace: 'chacter', kind: 'content', source: 'fallback', tags: 1 }
		]
	};

	it('takes a rule naming the tag over its namespace', () => {
		expect(kindOf('series:nier:automata', kinds)).toBe('content');
		expect(kindOf('tagme', kinds)).toBe('excluded');
	});

	it("takes the namespace's resolved kind, matching the namespace only before the first colon", () => {
		expect(kindOf('series:league of legends', kinds)).toBe('identity');
		expect(kindOf('series:nier:replicant', kinds)).toBe('identity');
		expect(kindOf('meta:highres', kinds)).toBe('excluded');
		expect(kindOf('source:pixiv', kinds)).toBe('excluded');
		expect(kindOf('chacter:ahri', kinds)).toBe('content');
	});

	it("falls back to a namespace rule for a namespace the list doesn't have, then to content", () => {
		expect(kindOf('title:summoning serial', kinds)).toBe('excluded');
		expect(kindOf('vibe:glamorous', kinds)).toBe('content');
		expect(kindOf('metal', kinds)).toBe('content');
	});

	it('treats every tag as content with no kinds loaded', () => {
		expect(kindOf('meta:highres', NO_TAG_KINDS)).toBe('content');
	});
});

describe('buildChips', () => {
	const left = imageNode({ id: 1, tags: ['cat', 'meta:highres', 'outdoors', 'zebra'] });
	const right = imageNode({ id: 2, tags: ['cat', 'dog'] });
	const affinities = new Map([
		['zebra', 3],
		['outdoors', -1],
		['cat', 5]
	]);
	const names = (chips: { name: string }[]) => chips.map((c) => c.name);

	it('marks shared and excluded tags; shared wins over excluded', () => {
		const kinds: TagKinds = {
			rules: [{ pattern: 'cat', kind: 'excluded' }],
			namespaces: [{ namespace: 'meta', kind: 'excluded', source: 'default', tags: 1 }]
		};
		const chips = buildChips(left, right, {
			kinds,
			affinities,
			predictions: false
		});
		expect(chips).toEqual([
			{ name: 'meta:highres', state: 'excluded' },
			{ name: 'outdoors', state: 'normal' },
			{ name: 'zebra', state: 'normal' },
			{ name: 'cat', state: 'shared' }
		]);
	});

	it('orders by name with predictions off, and gives no affinities', () => {
		const chips = buildChips(left, right, { kinds: NO_TAG_KINDS, affinities, predictions: false });
		expect(names(chips)).toEqual(['meta:highres', 'outdoors', 'zebra', 'cat']);
		expect(chips.every((c) => c.affinity === undefined)).toBe(true);
	});

	it('orders by affinity with predictions on, unknown as 0, shared still last', () => {
		const chips = buildChips(left, right, { kinds: NO_TAG_KINDS, affinities, predictions: true });
		expect(chips.map((c) => [c.name, c.affinity])).toEqual([
			['zebra', 3],
			['meta:highres', 0],
			['outdoors', -1],
			['cat', 5]
		]);
	});
});

describe('chipTint', () => {
	it('grows with |affinity| and stops at ±4', () => {
		expect(chipTint(0)).toBe(0);
		expect(chipTint(2)).toBeCloseTo(0.275);
		expect(chipTint(-2)).toBeCloseTo(0.275);
		expect(chipTint(4)).toBeCloseTo(0.55);
		expect(chipTint(40)).toBeCloseTo(0.55);
	});
});

describe('counterChanges', () => {
	const matchup = { left: imageNode({ id: 7 }), right: imageNode({ id: 9 }) };

	it('counts a view and a chance for both, and a pick for the winner', () => {
		expect(counterChanges(matchup, 'right')).toEqual([
			{ mediaID: 7, inc: { views: 1, chances: 1 } },
			{ mediaID: 9, inc: { views: 1, chances: 1, picks: 1 } }
		]);
		expect(counterChanges(matchup, 'left')[0].inc).toEqual({ views: 1, chances: 1, picks: 1 });
	});

	it('picks neither on a draw or a skip', () => {
		for (const answer of ['draw', 'skip'] as const) {
			expect(counterChanges(matchup, answer).map((c) => c.inc)).toEqual([
				{ views: 1, chances: 1 },
				{ views: 1, chances: 1 }
			]);
		}
	});
});

describe('UndoStack', () => {
	const matchup = (id: number): ShownMatchup => ({
		left: imageNode({ id }),
		right: imageNode({ id: id + 1000 }),
		winProbability: 0.5
	});
	const comparison = (id: number): Comparison => ({
		id,
		left: 1,
		right: 2,
		result: 'left',
		createdAt: 0
	});

	it('gives back the top matchup when the API undid that comparison', () => {
		const stack = new UndoStack();
		stack.push({ comparisonID: 10, matchup: matchup(1) });
		stack.push({ comparisonID: 11, matchup: matchup(2) });
		expect(stack.undo(comparison(11))).toEqual(matchup(2));
		expect(stack.undo(comparison(10))).toEqual(matchup(1));
		expect(stack.size).toBe(0);
	});

	it('clears itself when the undone comparison is not on top', () => {
		const stack = new UndoStack();
		stack.push({ comparisonID: 10, matchup: matchup(1) });
		expect(stack.undo(comparison(9))).toBeNull();
		expect(stack.size).toBe(0);
		expect(new UndoStack().undo(comparison(1))).toBeNull();
	});

	it(`keeps at most ${UNDO_STACK_LIMIT} entries, dropping the oldest`, () => {
		const stack = new UndoStack();
		for (let id = 1; id <= UNDO_STACK_LIMIT + 5; id++)
			stack.push({ comparisonID: id, matchup: matchup(id) });
		expect(stack.size).toBe(UNDO_STACK_LIMIT);
		expect(stack.undo(comparison(UNDO_STACK_LIMIT + 5))).toEqual(matchup(UNDO_STACK_LIMIT + 5));
	});
});

describe('keyAction', () => {
	const idle: KeyContext = { lightboxOpen: false, dialogOpen: false };
	const press = (key: string, extra: Partial<KeyboardEvent> = {}) => ({
		key,
		repeat: false,
		ctrlKey: false,
		altKey: false,
		metaKey: false,
		target: null,
		...extra
	});

	it('maps the arrows and WASD, undo and open', () => {
		const map = Object.fromEntries(
			[
				'ArrowLeft',
				'a',
				'ArrowRight',
				'D',
				'ArrowUp',
				'w',
				'ArrowDown',
				's',
				'Backspace',
				'r',
				'o'
			].map((key) => [key, keyAction(press(key), idle)])
		);
		expect(map).toEqual({
			ArrowLeft: 'left',
			a: 'left',
			ArrowRight: 'right',
			D: 'right',
			ArrowUp: 'draw',
			w: 'draw',
			ArrowDown: 'skip',
			s: 'skip',
			Backspace: 'undo',
			r: 'undo',
			o: 'open'
		});
		expect(keyAction(press('x'), idle)).toBeNull();
	});

	it('ignores held keys, modifiers, the lightbox and dialogs', () => {
		expect(keyAction(press('ArrowLeft', { repeat: true }), idle)).toBeNull();
		expect(keyAction(press('a', { ctrlKey: true }), idle)).toBeNull();
		expect(keyAction(press('a', { altKey: true }), idle)).toBeNull();
		expect(keyAction(press('a', { metaKey: true }), idle)).toBeNull();
		expect(keyAction(press('ArrowLeft'), { lightboxOpen: true, dialogOpen: false })).toBeNull();
		expect(keyAction(press('ArrowLeft'), { lightboxOpen: false, dialogOpen: true })).toBeNull();
	});
});
