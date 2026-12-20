import { describe, it, expect, vi } from 'vitest';
import { createClient, type ClientOptions } from './client.ts';
import { ApiError } from './errors.ts';

const BASE = 'http://api.test/api';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', ...headers }
	});

/* A client whose fetch answers from a queue of responses, recording every call. */
function setup(responses: Array<Response | Error>, overrides: Partial<ClientOptions> = {}) {
	const calls: Array<{ url: string; init: RequestInit }> = [];
	const fetch = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
		calls.push({ url: String(url), init: init ?? {} });
		const next = responses.shift();
		if (!next) throw new Error('no more responses queued');
		if (next instanceof Error) throw next;
		return next;
	});
	const options = {
		getToken: vi.fn<() => string | null>(() => null),
		onUnauthorized: vi.fn<() => void>(),
		onStarting: vi.fn<(starting: boolean) => void>(),
		sleep: vi.fn(async (_ms: number) => {})
	};
	const client = createClient({
		fetch: fetch as unknown as typeof globalThis.fetch,
		baseURL: BASE,
		...options,
		...overrides
	});
	return { client, calls, options };
}

/* The ApiError a request rejects with. */
const failure = (promise: Promise<unknown>): Promise<ApiError> =>
	promise.then(
		() => {
			throw new Error('expected the request to fail');
		},
		(e: unknown) => {
			if (!(e instanceof ApiError)) throw e;
			return e;
		}
	);

const headersOf = (init: RequestInit) => init.headers as Record<string, string>;

describe('requests', () => {
	it('builds the URL from the base URL, path and query, skipping undefined values', async () => {
		const { client, calls } = setup([json(200, [])]);
		await client.get('/media', { tags: '["a"]', limit: 10, random: true, sort: undefined });
		expect(calls[0].url).toBe(`${BASE}/media?tags=%5B%22a%22%5D&limit=10&random=true`);
		expect(calls[0].init.method).toBe('GET');
	});

	it("appends the path to the base URL's own path, with or without a trailing slash", async () => {
		for (const baseURL of [
			'http://api.test/api',
			'http://api.test/api/',
			'http://api.test/api//'
		]) {
			const { client, calls } = setup([json(200, [])], { baseURL });
			await client.get('/media/7');
			expect(calls[0].url, baseURL).toBe('http://api.test/api/media/7');
		}
		const { client, calls } = setup([json(200, [])], { baseURL: 'http://api.test' });
		await client.get('/media/7');
		expect(calls[0].url).toBe('http://api.test/media/7');
	});

	it('adds a Bearer token only when one is stored', async () => {
		const { client, calls, options } = setup([json(200, {}), json(200, {})]);
		await client.get('/user');
		expect(headersOf(calls[0].init).Authorization).toBeUndefined();
		options.getToken.mockReturnValue('abc');
		await client.get('/user');
		expect(headersOf(calls[1].init).Authorization).toBe('Bearer abc');
	});

	it('sends a JSON body with its content type', async () => {
		const { client, calls } = setup([json(200, { ok: true })]);
		await client.post('/user/login', { username: 'alice', pin: '1234' });
		expect(calls[0].init.method).toBe('POST');
		expect(headersOf(calls[0].init)['Content-Type']).toBe('application/json');
		expect(calls[0].init.body).toBe('{"username":"alice","pin":"1234"}');
	});

	it('sends PATCH with a JSON body', async () => {
		const { client, calls } = setup([json(200, [])]);
		await client.patch('/user/media', [{ mediaID: 1, rating: 4 }]);
		expect(calls[0].init.method).toBe('PATCH');
		expect(headersOf(calls[0].init)['Content-Type']).toBe('application/json');
		expect(calls[0].init.body).toBe('[{"mediaID":1,"rating":4}]');
	});

	it('sends no content type without a body, and uses DELETE for del', async () => {
		const { client, calls } = setup([new Response(null, { status: 204 })]);
		await client.del('/search/1');
		expect(calls[0].init.method).toBe('DELETE');
		expect(headersOf(calls[0].init)['Content-Type']).toBeUndefined();
	});
});

describe('responses', () => {
	it('resolves 2xx JSON as the parsed body', async () => {
		const { client } = setup([json(200, { username: 'default' })]);
		await expect(client.get('/user')).resolves.toEqual({ username: 'default' });
	});

	it('resolves 204 and empty bodies to undefined', async () => {
		const { client } = setup([
			new Response(null, { status: 204 }),
			new Response('', { status: 200 })
		]);
		await expect(client.put('/user', { displayName: 'A' })).resolves.toBeUndefined();
		await expect(client.get('/x')).resolves.toBeUndefined();
	});

	it("throws an ApiError carrying the status and the API's error message", async () => {
		const { client } = setup([json(404, { error: 'No such media' })]);
		const err = await failure(client.get('/media/9'));
		expect(err).toBeInstanceOf(ApiError);
		expect(err.status).toBe(404);
		expect(err.message).toBe('No such media');
		expect(err.body).toEqual({ error: 'No such media' });
	});

	it('falls back to a generic message when the error body is not JSON', async () => {
		const { client } = setup([new Response('<html>oops</html>', { status: 500 })]);
		const err = await failure(client.get('/x'));
		expect(err.status).toBe(500);
		expect(err.message).toBe('GET /x failed with 500');
		expect(err.body).toBeUndefined();
	});

	it('turns a network failure into status 0', async () => {
		const { client } = setup([new TypeError('Failed to fetch')]);
		const err = await failure(client.get('/user'));
		expect(err).toBeInstanceOf(ApiError);
		expect(err.status).toBe(0);
		expect(err.message).toContain(BASE);
	});
});

describe('503 while the database starts', () => {
	const starting = () =>
		json(503, { error: 'Database is starting, try again shortly' }, { 'Retry-After': '5' });

	it('waits Retry-After and retries, flagging starting on and then off', async () => {
		const { client, options, calls } = setup([starting(), starting(), json(200, { ok: 1 })]);
		await expect(client.post('/rank/x', { a: 1 })).resolves.toEqual({ ok: 1 });
		expect(calls).toHaveLength(3);
		expect(calls[2].init.body).toBe('{"a":1}');
		expect(options.sleep).toHaveBeenCalledTimes(2);
		expect(options.sleep).toHaveBeenCalledWith(5000);
		expect(options.onStarting.mock.calls).toEqual([[true], [false]]);
	});

	it('gives up once the wait budget would be exceeded', async () => {
		const responses = Array.from({ length: 13 }, starting);
		const { client, options } = setup(responses, { maxRetryWaitMs: 60_000 });
		const err = await failure(client.get('/user'));
		expect(options.sleep).toHaveBeenCalledTimes(12);
		expect(err.status).toBe(503);
		expect(err.retryAfter).toBe(5);
		expect(err.message).toBe('Database is starting, try again shortly');
		expect(options.onStarting.mock.calls).toEqual([[true], [false]]);
	});

	it('does not retry a 503 without Retry-After (startup failed)', async () => {
		const { client, options } = setup([
			json(503, { error: 'Database failed to initialize: boom' })
		]);
		const err = await failure(client.get('/user'));
		expect(err.status).toBe(503);
		expect(err.message).toBe('Database failed to initialize: boom');
		expect(options.sleep).not.toHaveBeenCalled();
		expect(options.onStarting).not.toHaveBeenCalled();
	});

	it('clears the starting flag when the retry ends in another error', async () => {
		const { client, options } = setup([
			starting(),
			json(401, { error: 'Invalid or expired token' })
		]);
		await expect(client.get('/user')).rejects.toBeInstanceOf(ApiError);
		expect(options.onStarting.mock.calls).toEqual([[true], [false]]);
	});
});

describe('401', () => {
	it('reports a lost session and throws', async () => {
		const { client, options } = setup([json(401, { error: 'Invalid or expired token' })]);
		const err = await failure(client.get('/user'));
		expect(err.status).toBe(401);
		expect(options.onUnauthorized).toHaveBeenCalledOnce();
	});

	it('only throws for wrong credentials on POST /user/login', async () => {
		const { client, options } = setup([json(401, { error: 'Invalid username or PIN' })]);
		const err = await failure(client.post('/user/login', { username: 'a', pin: '0000' }));
		expect(err.message).toBe('Invalid username or PIN');
		expect(options.onUnauthorized).not.toHaveBeenCalled();
	});
});
