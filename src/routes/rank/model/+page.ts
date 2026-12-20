import { createApi, rethrowForLoad } from '#lib/api/index.ts';
import type { PageLoad } from './$types';

// The tag ranker's model page (specs/05-tag-ranker, "/rank/model"): affinities, exclusions, namespaces for their
// suggestions, and recent comparisons. Agreement with ratings is fetched on request, not here.
export const load: PageLoad = async ({ fetch }) => {
	const api = createApi(fetch);
	try {
		const [tags, exclusions, namespaces, comparisons] = await Promise.all([
			api.rank.listTags({ order: 'confident', count: 50 }),
			api.rank.getExclusions(),
			api.tags.listNamespaces(),
			api.rank.listComparisons(20)
		]);
		return { tags, exclusions: exclusions.patterns, namespaces, comparisons };
	} catch (e) {
		rethrowForLoad(e);
	}
};
