import { describe, it, expect, vi } from 'vitest';
import { createClient } from './client.ts';
import { ApiError } from './errors.ts';
import { rankApi } from './rank.ts';

const BASE = 'http://api.test/api';

/* rankApi over a client whose fetch answers every call with one response, recording the calls. */
function setup(respond: () => Response) {
	const calls: Array<{ url: string; method: string; body: unknown }> = [];
	const fetch = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
		calls.push({
			url: String(url).slice(BASE.length),
			method: init?.method ?? 'GET',
			body: init?.body === undefined ? undefined : JSON.parse(String(init.body))
		});
		return respond();
	});
	const client = createClient({
		fetch: fetch as unknown as typeof globalThis.fetch,
		baseURL: BASE,
		getToken: () => null,
		onUnauthorized: () => {},
		onStarting: () => {}
	});
	return { rank: rankApi(client), calls };
}

const ok = () => new Response('{}', { status: 200 });
const noContent = () => new Response(null, { status: 204 });

describe('rankApi', () => {
	it('gets a matchup with the pool as the query', async () => {
		const { rank, calls } = setup(ok);
		await rank.getMatchup({ rating: '3-', include: 'rank' });
		expect(calls[0]).toEqual({
			url: '/rank/matchup?rating=3-&include=rank',
			method: 'GET',
			body: undefined
		});
	});

	it('records a comparison', async () => {
		const { rank, calls } = setup(ok);
		await rank.recordComparison({ left: 1, right: 2, result: 'draw' });
		expect(calls[0]).toEqual({
			url: '/rank/comparisons',
			method: 'POST',
			body: { left: 1, right: 2, result: 'draw' }
		});
	});

	it('lists comparisons, undoes the latest, and lists tags', async () => {
		const { rank, calls } = setup(ok);
		await rank.listComparisons(20);
		await rank.listComparisons();
		await rank.undoLatest();
		await rank.listTags({ order: 'affinity', count: 1000, reverse: true });
		expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
			'GET /rank/comparisons?count=20',
			'GET /rank/comparisons',
			'DELETE /rank/comparisons/latest',
			'GET /rank/tags?order=affinity&count=1000&reverse=true'
		]);
	});

	it('reads and replaces tag kinds, rebuilds, and gets agreement', async () => {
		const { rank, calls } = setup(noContent);
		const rules = [
			{ pattern: 'source:', kind: 'excluded' as const },
			{ pattern: 'title:summoning serial', kind: 'identity' as const }
		];
		await rank.getTagKinds();
		await expect(rank.putTagKinds(rules)).resolves.toBeUndefined();
		await expect(rank.rebuild()).resolves.toBeUndefined();
		await rank.getAgreement(5);
		expect(calls).toEqual([
			{ url: '/rank/tag-kinds', method: 'GET', body: undefined },
			{ url: '/rank/tag-kinds', method: 'PUT', body: { rules } },
			{ url: '/rank/rebuild', method: 'POST', body: undefined },
			{ url: '/rank/agreement?count=5', method: 'GET', body: undefined }
		]);
	});

	it('rejects a pool that cannot make a pair with a 409 ApiError', async () => {
		const { rank } = setup(
			() => new Response(JSON.stringify({ error: 'no pair' }), { status: 409 })
		);
		const error = await rank.getMatchup().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ApiError);
		expect((error as ApiError).status).toBe(409);
	});
});
