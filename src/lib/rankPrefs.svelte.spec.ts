import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import {
	loadPool,
	loadPredictions,
	rankHref,
	rememberedPoolQuery,
	savePool,
	savePredictions
} from './rankPrefs.svelte.ts';
import { emptySource, parseSource } from './mediaSource.ts';

const source = (query: string) => parseSource(new URLSearchParams(query)).value;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the remembered pool', () => {
	it('is kept per user', () => {
		savePool('alice', source('rating=4-'));
		savePool('bob', source('reaction=like'));
		expect(rememberedPoolQuery('alice')).toBe('rating=4-');
		expect(loadPool('bob')).toEqual(source('reaction=like'));
		expect(rankHref('alice')).toBe('/rank?rating=4-');
		expect(rankHref('carol')).toBe('/rank');
	});

	it('is removed by "All media"', () => {
		savePool('default', source('rating=4-'));
		savePool('default', emptySource());
		expect(localStorage.getItem('mimi.rank.pool.default')).toBeNull();
		expect(loadPool('default')).toEqual(emptySource());
	});
});

describe('writing from an effect', () => {
	it("doesn't make the effect depend on what it writes", () => {
		let runs = 0;
		const cleanup = $effect.root(() => {
			$effect(() => {
				runs++;
				savePool('default', source('rating=4'));
				savePredictions('default', true);
			});
		});
		flushSync();
		savePool('default', source('rating=5'));
		flushSync();
		cleanup();
		expect(runs).toBe(1);
		expect(rankHref('default')).toBe('/rank?rating=5');
	});
});

describe('Show predictions', () => {
	it('is off until turned on, per user', () => {
		expect(loadPredictions('default')).toBe(false);
		savePredictions('default', true);
		expect(loadPredictions('default')).toBe(true);
		expect(loadPredictions('alice')).toBe(false);
		savePredictions('default', false);
		expect(loadPredictions('default')).toBe(false);
	});
});

describe('unavailable storage', () => {
	it('falls back to the defaults without throwing', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(() => savePool('default', source('rating=4'))).not.toThrow();
		expect(() => savePredictions('default', true)).not.toThrow();
		expect(loadPool('default')).toEqual(emptySource());
		expect(loadPredictions('default')).toBe(false);
	});
});
