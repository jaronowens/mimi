import type {
	Agreement,
	Comparison,
	ComparisonResult,
	Matchup,
	TagAffinityView,
	TagKinds,
	TagRule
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

	/**
	 * GET /rank/tag-kinds (mimi-api specs/25-tag-kinds): the caller's rules, and the kind each namespace on some media
	 * item gets, with where it came from.
	 */
	getTagKinds: () => client.get<TagKinds>('/rank/tag-kinds'),

	/**
	 * PUT /rank/tag-kinds: replace the caller's rules. The API normalizes the patterns and rebuilds affinities (204). A
	 * duplicate pattern, an unknown kind, a namespace pattern with more than one colon (`series:nier:`) or more than 200
	 * rules is a 400.
	 */
	putTagKinds: (rules: TagRule[]) =>
		client.put<void>('/rank/tag-kinds', { rules } satisfies Pick<TagKinds, 'rules'>),

	/** POST /rank/rebuild: replay every comparison now (204). */
	rebuild: () => client.post<void>('/rank/rebuild'),

	/** GET /rank/agreement: how well rank scores follow the caller's star ratings (default 10 per list). */
	getAgreement: (count?: number) => client.get<Agreement>('/rank/agreement', { count })
});
