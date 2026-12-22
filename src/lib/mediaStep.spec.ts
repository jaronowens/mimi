import { describe, expect, it, vi } from 'vitest';
import type { MediaPage } from '@mimi/api-types';
import type { Query } from './api/client.ts';
import { findNeighbours } from './mediaStep.ts';
import { imageNode } from './test/media.ts';

/* A fake GET /media over `ids` in order, recording each query. */
const lister = (ids: number[]) =>
	vi.fn(async (query: Query): Promise<MediaPage> => {
		const offset = Number(query.offset);
		const count = Number(query.count);
		return {
			total: ids.length,
			items: ids.slice(offset, offset + count).map((id) => imageNode({ id }))
		};
	});

const ids = (n: number, start = 1) => Array.from({ length: n }, (_, i) => start + i);

describe('findNeighbours', () => {
	it('finds both neighbours in one request around the place', async () => {
		const list = lister(ids(10));
		const found = await findNeighbours(list, 5, 'sort=newest', 4);
		expect(found?.prev).toEqual({ node: expect.objectContaining({ id: 4 }), at: 3 });
		expect(found?.next).toEqual({ node: expect.objectContaining({ id: 6 }), at: 5 });
		expect(found).toMatchObject({ at: 4, total: 10 });
		expect(list).toHaveBeenCalledTimes(1);
		expect(list).toHaveBeenCalledWith({ sort: 'newest', offset: 3, count: 3 });
	});

	it('has no previous at the start and no next at the end', async () => {
		const first = await findNeighbours(lister(ids(3)), 1, null, 0);
		expect(first).toMatchObject({ prev: null, next: { at: 1 } });
		const last = await findNeighbours(lister(ids(3)), 3, null, 2);
		expect(last).toMatchObject({ prev: { at: 1 }, next: null });
	});

	it('crosses grid page boundaries', async () => {
		const found = await findNeighbours(lister(ids(300)), 101, 'offset=100', 100);
		expect(found).toMatchObject({ prev: { at: 99 }, next: { at: 101 } });
	});

	it('finds an item that has moved on its grid page', async () => {
		// Item 7 was linked at place 6, but two items before it have since gone
		const list = lister([1, 2, 3, 4, 7, 8, 9]);
		const found = await findNeighbours(list, 7, null, 6);
		expect(found).toMatchObject({ at: 4, prev: { at: 3 }, next: { at: 5 } });
		expect(found?.prev?.node.id).toBe(4);
	});

	it('gives null when the item is nowhere on its grid page', async () => {
		expect(await findNeighbours(lister(ids(10)), 99, null, 4)).toBeNull();
	});

	it('gives null for a search that does not parse', async () => {
		const list = lister(ids(10));
		expect(await findNeighbours(list, 5, 'sort=bogus', 4)).toBeNull();
		expect(list).not.toHaveBeenCalled();
	});
});
