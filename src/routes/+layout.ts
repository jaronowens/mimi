import { redirect } from '@sveltejs/kit';
import { createApi, ApiError, safeNext, loginPath } from '#lib/api/index.ts';
import { session, check } from '#lib/session.svelte.ts';
import type { LayoutLoad } from './$types';

// Mimi is client-rendered: the token lives in localStorage and the API only reads Authorization headers, so there is
// nothing for a server render to do (see specs/01-api-client). Universal loads still work; they run in the browser.
export const ssr = false;

// Reads `url`, so it reruns on every navigation. The startup check (GET /user) only runs while the session is unknown;
// after that this just routes. Page loads run in parallel with it, which is fine: the API client applies the same
// 401 and 503 rules to every request.
export const load: LayoutLoad = async ({ fetch, url }) => {
	if (session.state.status === 'unknown') {
		try {
			await check(createApi(fetch));
		} catch (e) {
			// A failed startup (database failed, retry cap reached, API unreachable) is returned, not thrown: an error
			// thrown from the root layout's own load skips +error.svelte (which renders inside this layout) and shows
			// SvelteKit's bare fallback page. +layout.svelte shows it with a Retry button instead.
			if (e instanceof ApiError) {
				return { startupError: { status: e.status || 503, message: e.message } };
			}
			throw e;
		}
	}

	const onLogin = url.pathname === '/login';
	if (session.state.status === 'signedOut' && !onLogin) redirect(307, loginPath(url));
	if (session.state.status === 'signedIn' && onLogin)
		redirect(307, safeNext(url.searchParams.get('next')));
	return { startupError: null };
};
