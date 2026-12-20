import { PUBLIC_API_URL } from '$app/env/public';
import { createClient } from './client.ts';
import { userApi } from './user.ts';
import { statusApi } from './status.ts';
import { mediaApi } from './media.ts';
import { tagsApi } from './tags.ts';
import { rankApi } from './rank.ts';
import { getToken, markSignedOut, setStarting } from '../session.svelte.ts';

/*
 * The one way the app calls mimi-api. Pass the `fetch` you have: a load function's, or the global one in components.
 *
 *   const api = createApi(fetch);
 *   const page = await api.media.listMedia({ count: 50 });
 *
 * Generic calls for routes without a resource module yet: api.get<T>(path, query), api.post<T>(path, body), ...
 */
export function createApi(fetch: typeof globalThis.fetch) {
	const client = createClient({
		fetch,
		baseURL: PUBLIC_API_URL,
		getToken,
		onUnauthorized: markSignedOut,
		onStarting: setStarting
	});
	return {
		...client,
		user: userApi(client),
		status: statusApi(client),
		media: mediaApi(client),
		tags: tagsApi(client),
		rank: rankApi(client)
	};
}

export type Api = ReturnType<typeof createApi>;

export { ApiError, rethrowForLoad } from './errors.ts';
export { safeNext, loginPath } from './next.ts';
