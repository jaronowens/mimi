import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import type { PageLoad } from './$types';

// The tag ranker's model page (specs/05-tag-ranker, "/rank/model"): affinities, tag kinds (mimi-api
// specs/25-tag-kinds), namespaces for the exclusion suggestions, and recent comparisons. Agreement with ratings is fetched on request, not here.
export const load: PageLoad = async ({ fetch }) => {
	const api = createApi(fetch);
	try {
		const [tags, tagKinds, namespaces, comparisons] = await Promise.all([
			api.rank.listTags({ order: 'confident', count: 50 }),
			api.rank.getTagKinds(),
			api.tags.listNamespaces(),
			api.rank.listComparisons(20)
		]);
		return { tags, tagKinds, namespaces, comparisons };
	} catch (e) {
		rethrowForLoad(e);
	}
};
