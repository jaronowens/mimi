import type { ApiError as ApiErrorBody } from '@mimi/api-types';
import { ApiError } from './errors.ts';

/* The core API client. It is pure on purpose: no $app imports, no localStorage and no navigation, so it can be
   tested in Node with a mocked fetch. index.ts wires it to the app (base URL, token, session). */

export type Query = Record<string, string | number | boolean | undefined>;

export interface ClientOptions {
	fetch: typeof fetch;
	/** The API's root, which may have a path (http://localhost:3000/api). Request paths are appended to it. */
	baseURL: string;
	getToken: () => string | null;
	/** Called on a 401 from anything but POST /user/login: the token is missing, bad or expired. */
	onUnauthorized: () => void;
	/** Called with true while waiting out a 503 + Retry-After (database starting), and false once that's over. */
	onStarting: (starting: boolean) => void;
	/** The most time to spend waiting on Retry-After across one request's retries. Default 60s. */
	maxRetryWaitMs?: number;
	sleep?: (ms: number) => Promise<void>;
}

export interface Client {
	get<T>(path: string, query?: Query): Promise<T>;
	post<T>(path: string, body?: unknown): Promise<T>;
	put<T>(path: string, body?: unknown): Promise<T>;
	patch<T>(path: string, body?: unknown): Promise<T>;
	del<T>(path: string): Promise<T>;
}

const LOGIN_PATH = '/user/login';
const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* Parses a JSON body, or undefined for an empty or non-JSON one. */
const readJson = async (res: Response): Promise<unknown> => {
	const text = await res.text();
	if (!text) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

const isErrorBody = (value: unknown): value is ApiErrorBody =>
	typeof value === 'object' && value !== null && typeof (value as ApiErrorBody).error === 'string';

/* Retry-After as seconds. The API only sends delay-seconds, never an HTTP date. */
const parseRetryAfter = (header: string | null): number | undefined => {
	if (header === null || !/^\d+$/.test(header.trim())) return undefined;
	return Number(header);
};

export function createClient(options: ClientOptions): Client {
	const { baseURL, getToken, onUnauthorized, onStarting } = options;
	const maxRetryWaitMs = options.maxRetryWaitMs ?? 60_000;
	const sleep = options.sleep ?? defaultSleep;

	// Appended, not resolved: new URL('/media', 'http://host/api') would drop the base's /api
	const root = baseURL.replace(/\/+$/, '');
	const buildURL = (path: string, query?: Query): URL => {
		const url = new URL(root + (path.startsWith('/') ? path : `/${path}`));
		for (const [key, value] of Object.entries(query ?? {})) {
			if (value !== undefined) url.searchParams.append(key, String(value));
		}
		return url;
	};

	async function request<T>(
		method: string,
		path: string,
		body?: unknown,
		query?: Query
	): Promise<T> {
		const url = buildURL(path, query);
		const headers: Record<string, string> = {};
		const token = getToken();
		if (token) headers.Authorization = `Bearer ${token}`;
		const init: RequestInit = { method, headers };
		if (body !== undefined) {
			headers['Content-Type'] = 'application/json';
			init.body = JSON.stringify(body);
		}

		let waited = 0;
		let starting = false;
		const setStarting = (value: boolean) => {
			if (starting !== value) {
				starting = value;
				onStarting(value);
			}
		};

		for (;;) {
			let res: Response;
			try {
				res = await options.fetch(url, init);
			} catch {
				setStarting(false);
				throw new ApiError(0, `The API isn't reachable at ${baseURL}`);
			}

			if (res.status === 503) {
				const retryAfter = parseRetryAfter(res.headers.get('Retry-After'));
				// Only requireDatabase sends Retry-After, and it runs before any handler, so a retry is safe for any method
				if (retryAfter !== undefined && waited + retryAfter * 1000 <= maxRetryWaitMs) {
					setStarting(true);
					await sleep(retryAfter * 1000);
					waited += retryAfter * 1000;
					continue;
				}
				setStarting(false);
				const errorBody = await readJson(res);
				throw new ApiError(503, 'The API is unavailable', {
					retryAfter,
					body: isErrorBody(errorBody) ? errorBody : undefined
				});
			}
			setStarting(false);

			if (res.ok) {
				// 204 and empty bodies resolve to undefined
				return (await readJson(res)) as T;
			}

			const errorBody = await readJson(res);
			const error = new ApiError(res.status, `${method} ${path} failed with ${res.status}`, {
				retryAfter: parseRetryAfter(res.headers.get('Retry-After')),
				body: isErrorBody(errorBody) ? errorBody : undefined
			});
			// A 401 from login means wrong credentials, not a lost session
			if (res.status === 401 && !(method === 'POST' && path === LOGIN_PATH)) onUnauthorized();
			throw error;
		}
	}

	return {
		get: (path, query) => request('GET', path, undefined, query),
		post: (path, body) => request('POST', path, body),
		put: (path, body) => request('PUT', path, body),
		patch: (path, body) => request('PATCH', path, body),
		del: (path) => request('DELETE', path)
	};
}
