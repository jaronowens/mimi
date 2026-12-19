import { describe, it, expect, vi } from 'vitest';
import type { NamespaceSummary, TagSuggestion } from '@mimi/api-types';
import {
	mergeSuggestions,
	createTagSource,
	SUGGESTION_LIMIT,
	WILDCARD_LIMIT
} from './tagSuggest.ts';
import { ApiError } from './api/errors.ts';
import { tagsApi } from './api/tags.ts';
import type { Client } from './api/client.ts';

const ns = (namespace: string, mediaCount: number): NamespaceSummary => ({
	namespace,
	tagCount: 1,
	mediaCount
});
const tags = (...entries: Array<[string, number]>): TagSuggestion[] =>
	entries.map(([name, count]) => ({ name, count }));
const names = (list: ReturnType<typeof mergeSuggestions>) =>
	list.map((s) =>
		s.term.kind === 'namespace'
			? `${s.term.name}:*`
			: s.term.kind === 'subtag'
				? `*:${s.term.name}`
				: s.term.name
	);

describe('mergeSuggestions', () => {
	it('puts the API tags first, in its order, then namespaces, then the subtag wildcard', () => {
		const list = mergeSuggestions('cr', tags(['crown', 9], ['creator:owler', 4]), [
			ns('creator', 300),
			ns('crafts', 20),
			ns('series', 99)
		]);
		expect(names(list)).toEqual(['crown', 'creator:owler', 'creator:*', 'crafts:*']);
		expect(list[2]).toEqual({
			term: { kind: 'namespace', name: 'creator', negated: false },
			count: 300
		});
	});

	it('offers only the exact namespace when the text ends with a colon', () => {
		const list = mergeSuggestions('creator:', tags(['creator:owler', 4]), [
			ns('creator', 300),
			ns('creators', 2)
		]);
		expect(names(list)).toEqual(['creator:owler', 'creator:*']);
	});

	it('offers no namespace for text with a colon in the middle', () => {
		expect(names(mergeSuggestions('creator:ow', [], [ns('creator', 300)]))).toEqual([]);
	});

	it('offers *:sub when a namespaced tag has the text as its subtag, summing the counts', () => {
		const list = mergeSuggestions(
			'owler',
			tags(['owler', 2], ['creator:owler', 9], ['artist:owler', 3], ['owlery', 1]),
			[]
		);
		expect(names(list)).toEqual(['owler', 'creator:owler', 'artist:owler', 'owlery', '*:owler']);
		expect(list.at(-1)).toEqual({
			term: { kind: 'subtag', name: 'owler', negated: false },
			count: 14,
			approximate: true
		});
	});

	it('offers no *:sub when only the bare tag matches', () => {
		expect(names(mergeSuggestions('owler', tags(['owler', 2]), []))).toEqual(['owler']);
	});

	it('marks a single-tag *:sub count as exact', () => {
		const [, wildcard] = mergeSuggestions('owler', tags(['creator:owler', 9]), []);
		expect(wildcard.approximate).toBe(false);
	});

	it('keeps the list to the limit, with room for wildcards, keeping the subtag wildcard', () => {
		const many = tags(
			...Array.from({ length: SUGGESTION_LIMIT }, (_, i) => [`x:o${i}`, 1] as [string, number])
		);
		many.push({ name: 'a:o', count: 5 });
		const list = mergeSuggestions(
			'o',
			[{ name: 'b:o', count: 1 }, ...many],
			[ns('o1', 5), ns('o2', 4), ns('o3', 3), ns('o4', 2)]
		);
		expect(list).toHaveLength(SUGGESTION_LIMIT);
		const wildcards = names(list).filter((name) => name.includes('*'));
		expect(wildcards).toEqual(['o1:*', 'o2:*', '*:o']);
		expect(wildcards).toHaveLength(WILDCARD_LIMIT);
	});

	it('gives tags the whole list when there are no wildcards', () => {
		const many = tags(...Array.from({ length: 12 }, (_, i) => [`t${i}`, 1] as [string, number]));
		expect(mergeSuggestions('t', many, [])).toHaveLength(SUGGESTION_LIMIT);
	});
});

/* A fake tags API: each method is a mock. */
function fakeApi() {
	return {
		tags: {
			suggestTags: vi.fn(async (_search: string, _options?: object) => [] as TagSuggestion[]),
			getTag: vi.fn(async (name: string) => ({ name, count: 1 })),
			listNamespaces: vi.fn(async () => [ns('creator', 300)])
		}
	};
}

describe('createTagSource', () => {
	it('normalizes the text and asks for the limit', async () => {
		const api = fakeApi();
		api.tags.suggestTags.mockResolvedValue(tags(['creator:owler', 9]));
		const list = await createTagSource(api).suggest('Creator : Ow');
		expect(api.tags.suggestTags).toHaveBeenCalledWith('creator:ow', { count: SUGGESTION_LIMIT });
		expect(names(list)).toEqual(['creator:owler']);
	});

	it('sends nothing for blank text', async () => {
		const api = fakeApi();
		expect(await createTagSource(api).suggest('   ')).toEqual([]);
		expect(api.tags.suggestTags).not.toHaveBeenCalled();
	});

	it('fetches the namespace list once', async () => {
		const api = fakeApi();
		const source = createTagSource(api);
		await source.suggest('a');
		await source.suggest('b');
		await source.exists({ kind: 'namespace', name: 'creator', negated: false });
		expect(api.tags.listNamespaces).toHaveBeenCalledTimes(1);
	});

	it('still suggests tags when the namespace list fails, and fetches it again later', async () => {
		const api = fakeApi();
		api.tags.listNamespaces.mockRejectedValueOnce(new ApiError(500, 'down'));
		api.tags.suggestTags.mockResolvedValue(tags(['creator:owler', 9]));
		const source = createTagSource(api);
		expect(names(await source.suggest('cr'))).toEqual(['creator:owler']);
		expect(names(await source.suggest('cr'))).toEqual(['creator:owler', 'creator:*']);
		expect(api.tags.listNamespaces).toHaveBeenCalledTimes(2);
	});

	it('checks a tag with GET /tags/:name, where only 404 means unknown, caching answers', async () => {
		const api = fakeApi();
		api.tags.getTag.mockImplementation(async (name: string) => {
			if (name === 'gone') throw new ApiError(404, 'Not found');
			if (name === 'flaky') throw new ApiError(500, 'oops');
			return { name, count: 1 };
		});
		const source = createTagSource(api);
		const term = (name: string) => ({ kind: 'tag' as const, name, negated: false });
		expect(await source.exists(term('elf'))).toBe(true);
		expect(await source.exists(term('gone'))).toBe(false);
		expect(await source.exists(term('gone'))).toBe(false);
		expect(await source.exists(term('flaky'))).toBe(true);
		expect(await source.exists(term('flaky'))).toBe(true);
		// elf and gone cached; flaky not, so asked twice
		expect(api.tags.getTag).toHaveBeenCalledTimes(4);
	});

	it('checks a namespace against the list, and never checks a subtag', async () => {
		const api = fakeApi();
		const source = createTagSource(api);
		expect(await source.exists({ kind: 'namespace', name: 'creator', negated: false })).toBe(true);
		expect(await source.exists({ kind: 'namespace', name: 'nobody', negated: true })).toBe(false);
		expect(await source.exists({ kind: 'subtag', name: 'anything', negated: false })).toBe(true);
		expect(api.tags.getTag).not.toHaveBeenCalled();
	});

	it('treats a namespace as known when the list fails to load', async () => {
		const api = fakeApi();
		api.tags.listNamespaces.mockRejectedValue(new ApiError(503, 'starting'));
		const source = createTagSource(api);
		expect(await source.exists({ kind: 'namespace', name: 'nobody', negated: false })).toBe(true);
	});
});

describe('tagsApi', () => {
	/* A client whose get records its path and query. */
	const recordingClient = () => {
		const get = vi.fn(async (_path: string, _query?: object) => []);
		return { client: { get } as unknown as Client, get };
	};

	it('suggestTags sends search and its options to GET /tags', async () => {
		const { client, get } = recordingClient();
		await tagsApi(client).suggestTags('elf', { count: 5, namespace: 'creator' });
		expect(get).toHaveBeenCalledWith('/tags', { search: 'elf', count: 5, namespace: 'creator' });
	});

	it('getTag percent-encodes the name', async () => {
		const { client, get } = recordingClient();
		await tagsApi(client).getTag('2b (nier:automata) / cosplay');
		expect(get).toHaveBeenCalledWith('/tags/2b%20(nier%3Aautomata)%20%2F%20cosplay');
	});

	it('listNamespaces calls GET /namespaces', async () => {
		const { client, get } = recordingClient();
		await tagsApi(client).listNamespaces();
		expect(get).toHaveBeenCalledWith('/namespaces');
	});
});
