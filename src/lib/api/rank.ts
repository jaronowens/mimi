import type {
	Agreement,
	Comparison,
	ComparisonResult,
	Matchup,
	RankExclusions,
	TagAffinityView
} from '@mimi/api-types';
import type { Client, Query } from './client.ts';

export type AffinityOrder = 'confident' | 'affinity' | 'uncertain';

/* /rank: tag ranking (mimi-api specs/15-tag-ranking). Every route is the caller's own data. None of them change the
   views, chances or picks counters: the ranker sends those through PATCH /user/media itself. */
export const rankApi = (client: Client) => ({
	/**
	 * GET /rank/matchup: two images to compare. The query is the pool (GET /media filters) plus `include`. A 409 means the
	 * pool can't make a pair.
	 */
	getMatchup: (query?: Query) => client.get<Matchup>('/rank/matchup', query),

	/** POST /rank/comparisons: record an answer. Any pair the API accepts, not only one from getMatchup. */
	recordComparison: (body: { left: number; right: number; result: ComparisonResult }) =>
		client.post<Comparison>('/rank/comparisons', body),

	/** GET /rank/comparisons: the caller's comparisons, newest first (default 50, at most 1,000). */
	listComparisons: (count?: number) => client.get<Comparison[]>('/rank/comparisons', { count }),

	/** DELETE /rank/comparisons/latest: undo the newest comparison and answer with it. 404 if there's none. */
	undoLatest: () => client.del<Comparison>('/rank/comparisons/latest'),

	/** GET /rank/tags: the caller's tag affinities. */
	listTags: (options: { order?: AffinityOrder; count?: number; reverse?: boolean } = {}) =>
		client.get<TagAffinityView[]>('/rank/tags', options),

	/** GET /rank/exclusions: tag names and `ns:` prefixes left out of ranking. */
	getExclusions: () => client.get<RankExclusions>('/rank/exclusions'),

	/** PUT /rank/exclusions: replace the list. The API normalizes the patterns and rebuilds affinities (204). */
	putExclusions: (patterns: string[]) =>
		client.put<void>('/rank/exclusions', { patterns } satisfies RankExclusions),

	/** POST /rank/rebuild: replay every comparison now (204). */
	rebuild: () => client.post<void>('/rank/rebuild'),

	/** GET /rank/agreement: how well rank scores follow the caller's star ratings (default 10 per list). */
	getAgreement: (count?: number) => client.get<Agreement>('/rank/agreement', { count })
});
