import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import type { PageLoad } from './$types';

// Universal load. With SSR off app-wide it only runs in the browser. Every API call goes through createApi: it adds
// the token, waits out a starting database, and throws an ApiError that rethrowForLoad turns into the error page.
export const load: PageLoad = async ({ fetch }) => {
	try {
		// GET /media answers one page: `total` counts every match, `items` holds the first 100
		const page = await createApi(fetch).media.listMedia();
		return { total: page.total, media: page.items };
	} catch (e) {
		rethrowForLoad(e);
	}
};
