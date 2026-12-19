/*
 * Where the tag search bar's suggestions come from (specs/03-tag-search, "Autocomplete"): tags from mimi-api's
 * GET /tags?search= (specs/21-tag-suggestions), plus `ns:*` and `*:sub` wildcards built here from GET /namespaces.
 */
import type { NamespaceSummary, TagSuggestion } from '@mimi/api-types';
import type { tagsApi } from './api/tags.ts';
import { ApiError } from './api/errors.ts';
import { normalizeName, type TagTerm } from './tagQuery.ts';

/** One suggestion: a term (never negated; the search bar adds the `-`), and how many media items it finds. */
export interface Suggestion {
	term: TagTerm;
	count: number;
	/** The count is a sum of several tags' counts, so it may count an item more than once (`*:sub` only). */
	approximate?: boolean;
}

/** What the search bar asks for suggestions and unknown-tag checks. Passed in, so tests and other pages can swap it. */
export interface TagSource {
	suggest(text: string): Promise<Suggestion[]>;
	exists(term: TagTerm): Promise<boolean>;
}

/** Suggestions shown at most. */
export const SUGGESTION_LIMIT = 10;
/** Of those, at most this many are wildcards, so tags always fill most of the list. */
export const WILDCARD_LIMIT = 3;

/* The subtag of a tag name: the part after its first colon, or the whole name if it has no namespace. */
const subtagOf = (name: string): string => {
	const colon = name.indexOf(':');
	return colon > 0 ? name.slice(colon + 1) : name;
};

/*
 * The final list for `text` (normalized, with no leading `-`): the API's tags in its order, then `ns:*` for namespaces
 * that start with the text (or equal it, when it ends with `:`), most media first, then `*:text` when some namespaced
 * tag has `text` as its subtag. Wildcards take at most WILDCARD_LIMIT places; tags fill the rest, up to `limit`.
 */
export function mergeSuggestions(
	text: string,
	tags: TagSuggestion[],
	namespaces: NamespaceSummary[],
	limit = SUGGESTION_LIMIT
): Suggestion[] {
	const wildcards: Suggestion[] = [];

	const namespaceText = text.endsWith(':') ? text.slice(0, -1) : text;
	if (!namespaceText.includes(':')) {
		const matches = namespaces
			.filter((ns) =>
				text.endsWith(':') ? ns.namespace === namespaceText : ns.namespace.startsWith(namespaceText)
			)
			.sort((a, b) => b.mediaCount - a.mediaCount || a.namespace.localeCompare(b.namespace));
		for (const ns of matches) {
			wildcards.push({
				term: { kind: 'namespace', name: ns.namespace, negated: false },
				count: ns.mediaCount
			});
		}
	}

	if (!text.includes(':')) {
		const withSubtag = tags.filter((tag) => subtagOf(tag.name) === text);
		if (withSubtag.some((tag) => tag.name !== text)) {
			wildcards.push({
				term: { kind: 'subtag', name: text, negated: false },
				count: withSubtag.reduce((sum, tag) => sum + tag.count, 0),
				approximate: withSubtag.length > 1
			});
		}
	}

	// the subtag wildcard is the most specific, so it keeps its place over the broadest namespaces
	const kept = wildcards.length > WILDCARD_LIMIT ? keepSubtag(wildcards) : wildcards;
	const tagRoom = limit - kept.length;
	const tagSuggestions: Suggestion[] = tags.slice(0, tagRoom).map((tag) => ({
		term: { kind: 'tag', name: tag.name, negated: false },
		count: tag.count
	}));
	return [...tagSuggestions, ...kept].slice(0, limit);
}

/* WILDCARD_LIMIT wildcards, keeping the subtag one (last in the list) if there is one. */
const keepSubtag = (wildcards: Suggestion[]): Suggestion[] => {
	const last = wildcards[wildcards.length - 1];
	if (last.term.kind !== 'subtag') return wildcards.slice(0, WILDCARD_LIMIT);
	return [...wildcards.slice(0, WILDCARD_LIMIT - 1), last];
};

type TagsApi = ReturnType<typeof tagsApi>;

/*
 * The default source, over the API. The namespace list is fetched once (and again after a failure). Unknown-tag
 * answers are cached for the source's lifetime: make one source per page.
 */
export function createTagSource(api: { tags: TagsApi }): TagSource {
	let namespaces: Promise<NamespaceSummary[]> | null = null;
	// rejects if the request fails, and is then fetched again next time
	const getNamespaces = (): Promise<NamespaceSummary[]> => {
		namespaces ??= api.tags.listNamespaces().catch((e: unknown) => {
			namespaces = null;
			throw e;
		});
		return namespaces;
	};
	const known = new Map<string, boolean>();

	return {
		async suggest(text) {
			const normalized = normalizeName(text);
			if (normalized === '') return [];
			const [tags, list] = await Promise.all([
				api.tags.suggestTags(normalized, { count: SUGGESTION_LIMIT }),
				// without the list, there are just no namespace suggestions
				getNamespaces().catch(() => [])
			]);
			return mergeSuggestions(normalized, tags, list);
		},

		async exists(term) {
			if (term.kind === 'subtag') return true;
			const key = `${term.kind}:${term.name}`;
			const cached = known.get(key);
			if (cached !== undefined) return cached;

			// only a definite answer is cached: a failed check never marks a good term as unknown
			let answer: boolean;
			if (term.kind === 'namespace') {
				try {
					answer = (await getNamespaces()).some((ns) => ns.namespace === term.name);
				} catch {
					return true;
				}
			} else {
				try {
					await api.tags.getTag(term.name);
					answer = true;
				} catch (e) {
					// only a 404 means unknown
					if (!(e instanceof ApiError) || e.status !== 404) return true;
					answer = false;
				}
			}
			known.set(key, answer);
			return answer;
		}
	};
}
