import type { NamespaceSummary, TagDetail, TagSuggestion } from '@mimi/api-types';
import type { Client } from './client.ts';

/* /tags and /namespaces. Grows with the feature pages that need it. */
export const tagsApi = (client: Client) => ({
	/**
	 * GET /tags?search=: up to `count` tags (default 10, at most 100) whose name contains the text, best first, each with
	 * how many media items with a file have it (mimi-api specs/21-tag-suggestions). An empty search is a 400.
	 */
	suggestTags: (search: string, options: { count?: number; namespace?: string } = {}) =>
		client.get<TagSuggestion[]>('/tags', { search, ...options }),

	/** GET /tags/:name: one tag and how many media items (mounted or not) have it. 404 if there's no such tag. */
	getTag: (name: string) => client.get<TagDetail>(`/tags/${encodeURIComponent(name)}`),

	/** GET /namespaces: every namespace in use, sorted, with its tag and media counts. */
	listNamespaces: () => client.get<NamespaceSummary[]>('/namespaces')
});
