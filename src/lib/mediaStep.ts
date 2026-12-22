/*
 * Stepping through a search from the detail page: the items either side of the one shown, in the order of the grid it
 * was opened from. The detail link carries the grid's search (`from`) and the item's place in it (`at`), so the
 * neighbours are one small GET /media around that place.
 */
import type { MediaNode, MediaPage } from '@mimi/api-types';
import type { Query } from './api/client.ts';
import { fromParams } from './gridURL.ts';
import { parseSearch, searchParams } from './mediaSearch.ts';
import { parsePaging } from './paging.ts';
import { TEXT_TARGETS } from './rank.ts';

export interface Neighbour {
	node: MediaNode;
	/** Its place in the search. */
	at: number;
}

export interface Neighbours {
	prev: Neighbour | null;
	next: Neighbour | null;
	/** The shown item's place in the search, which may differ from the link's if the results have moved. */
	at: number;
	total: number;
}

type ListMedia = (query: Query) => Promise<MediaPage>;

/*
 * The neighbours of item `id` at place `at` in the search held in `from`, or null when they can't be known: the search
 * doesn't parse, or the item isn't where the link says, nor anywhere on that grid page (it was deleted, or a changed
 * rating moved it far). Then the page shows no arrows rather than guessing.
 *
 * Usually one request. When the results have shifted since the link was made, the item is looked for on its grid page,
 * and the neighbours fetched again around where it now is.
 */
export async function findNeighbours(
	list: ListMedia,
	id: number,
	from: string | null,
	at: number
): Promise<Neighbours | null> {
	const params = fromParams(from);
	const { value: search, errors } = parseSearch(params);
	if (errors.length > 0) return null;
	const { count } = parsePaging(params);
	const query = searchParams(search);

	const around = async (place: number): Promise<Neighbours | null> => {
		const offset = Math.max(0, place - 1);
		const page = await list({ ...query, offset, count: place - offset + 2 });
		const i = place - offset;
		if (page.items[i]?.id !== id) return null;
		const neighbour = (j: number): Neighbour | null =>
			page.items[j] ? { node: page.items[j], at: offset + j } : null;
		return { prev: neighbour(i - 1), next: neighbour(i + 1), at: place, total: page.total };
	};

	const found = await around(at);
	if (found) return found;

	const pageOffset = Math.floor(at / count) * count;
	const page = await list({ ...query, offset: pageOffset, count });
	const j = page.items.findIndex((node) => node.id === id);
	return j === -1 ? null : around(pageOffset + j);
}

type KeyEventLike = Pick<
	KeyboardEvent,
	'key' | 'repeat' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'target'
>;

/* Where ← and → already do something: typing, ranges, radios and players (a focused video seeks with them). */
const ARROW_TARGETS = [
	TEXT_TARGETS,
	'input[type="range"]',
	'input[type="radio"]',
	'video',
	'audio',
	'[role="slider"]'
].join(', ');

/** Which way ← or → steps, or null to leave the key alone. A held key steps once. */
export function stepKey(event: KeyEventLike): 'prev' | 'next' | null {
	if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return null;
	const target = event.target;
	if (typeof Element !== 'undefined' && target instanceof Element && target.matches(ARROW_TARGETS))
		return null;
	if (event.key === 'ArrowLeft') return 'prev';
	if (event.key === 'ArrowRight') return 'next';
	return null;
}
