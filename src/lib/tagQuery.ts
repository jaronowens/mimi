/*
 * The `tags` query of GET /media (specs/03-tag-search): an AND of items, each a term or an OR group of terms.
 * Mirrors mimi-api's parser (util/queryParams.ts, parseTagQuery and parseTagTerm) so that anything built here is
 * valid there, and anything the API accepts can be shown. The API stays the source of truth: if the two disagree,
 * the API's 400 wins.
 */

export type TermKind = 'tag' | 'namespace' | 'subtag';

/** One term. For `namespace` and `subtag` terms, `name` is the bare namespace or subtag (`creator`, `owler`). */
export interface TagTerm {
	kind: TermKind;
	name: string;
	negated: boolean;
}

/** A term, or an OR group (an array of two or more terms). */
export type TagItem = TagTerm | TagTerm[];

/** The items, ANDed. */
export type TagQuery = TagItem[];

/** A parse result: the value, or a message saying what's wrong with the input. */
export type Parsed<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

/** The API's limit on terms in one query. */
export const MAX_TERMS = 100;

/** What separates the terms of an OR group when typed: a bar with a space on each side. */
export const GROUP_SEPARATOR = ' | ';

/*
 * Normalizes like a stored tag name: trimmed, whitespace collapsed, lowercased, whitespace around the first colon
 * removed. The same chain as normalizeName in mimi-api's util/tags.ts: keep the two in step.
 */
export const normalizeName = (raw: string): string =>
	raw
		.trim()
		.replace(/\s+/g, ' ')
		.toLowerCase()
		.replace(/^([^:]*?) ?: ?/, '$1:');

/* One term as typed: a leading `-` negates; `ns:*` is a namespace term, `*:sub` a subtag term, anything else a tag. */
export function parseTerm(text: string): Parsed<TagTerm> {
	const trimmed = text.trim();
	const negated = trimmed.startsWith('-');
	const name = normalizeName(negated ? trimmed.slice(1) : trimmed);
	if (name === '') return { error: negated ? 'Add a tag after the "-".' : 'Type a tag.' };
	if (name.startsWith('-')) return { error: `"${trimmed}": only one "-" can negate a tag.` };

	const isNamespace = name.endsWith(':*');
	const isSubtag = name.startsWith('*:');
	if (name === '*' || (isNamespace && isSubtag) || name === ':*') {
		return { error: `"${trimmed}" matches every tag; leave it out instead.` };
	}
	if (isNamespace) {
		const namespace = name.slice(0, -2);
		if (namespace.includes(':')) return { error: `"${trimmed}": a namespace can't contain ":".` };
		return { value: { kind: 'namespace', name: namespace, negated } };
	}
	if (isSubtag) {
		if (name === '*:') return { error: `"${trimmed}": add a subtag after "*:".` };
		return { value: { kind: 'subtag', name: name.slice(2), negated } };
	}
	return { value: { kind: 'tag', name, negated } };
}

/* The term as shown on a chip and written in the URL: `-`, then the name, `ns:*` or `*:sub`. */
export function termText(term: TagTerm): string {
	const body =
		term.kind === 'namespace'
			? `${term.name}:*`
			: term.kind === 'subtag'
				? `*:${term.name}`
				: term.name;
	return `${term.negated ? '-' : ''}${body}`;
}

/* An item as typed text: a term, or a group's terms joined by ` | `. */
export function itemText(item: TagItem): string {
	return Array.isArray(item) ? item.map(termText).join(GROUP_SEPARATOR) : termText(item);
}

/* The terms of an item, a group's or the one term. */
export const itemTerms = (item: TagItem): TagTerm[] => (Array.isArray(item) ? item : [item]);

/*
 * One chip's worth of typed text. Text containing ` | ` is an OR group of its parts; a refused part refuses the whole
 * item. Repeats within a group are dropped, and a group left with one term is a plain term. A bar without the spaces
 * (`a|b`) is part of a tag name.
 */
export function parseItem(text: string): Parsed<TagItem> {
	if (!text.includes(GROUP_SEPARATOR)) return parseTerm(text);
	const terms: TagTerm[] = [];
	for (const part of text.split(GROUP_SEPARATOR)) {
		const parsed = parseTerm(part);
		if (parsed.error !== undefined) return parsed;
		if (!terms.some((term) => sameTerm(term, parsed.value))) terms.push(parsed.value);
	}
	return { value: terms.length === 1 ? terms[0] : terms };
}

export const sameTerm = (a: TagTerm, b: TagTerm): boolean =>
	a.kind === b.kind && a.name === b.name && a.negated === b.negated;

/* Whether two items are the same: the same term, or groups with the same terms in any order. */
export function sameItem(a: TagItem, b: TagItem): boolean {
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const termsA = itemTerms(a);
	const termsB = itemTerms(b);
	return (
		termsA.length === termsB.length &&
		termsA.every((term) => termsB.some((other) => sameTerm(term, other)))
	);
}

/* Whether two queries have the same items in the same order. */
export const sameQuery = (a: TagQuery, b: TagQuery): boolean =>
	a.length === b.length && a.every((item, i) => sameItem(item, b[i]));

/* How many terms a query has, counting each term of a group. The API allows at most MAX_TERMS. */
export const termCount = (query: TagQuery): number =>
	query.reduce((sum, item) => sum + itemTerms(item).length, 0);

/*
 * The URL's `tags` parameter (a JSON array) as a query. Each item is a string or a one-level array of strings (an OR
 * group, which can't be empty); at most MAX_TERMS terms in all. A missing or empty parameter is an empty query.
 */
export function parseQuery(param: string | null): Parsed<TagQuery> {
	if (param === null || param.trim() === '') return { value: [] };
	let parsed: unknown;
	try {
		parsed = JSON.parse(param);
	} catch {
		return { error: 'The search in this link is not valid JSON.' };
	}
	if (!Array.isArray(parsed)) return { error: 'The search in this link must be a list of tags.' };

	const query: TagQuery = [];
	let count = 0;
	for (const raw of parsed) {
		let texts: unknown[];
		if (Array.isArray(raw)) {
			if (raw.length === 0) return { error: 'The search in this link has an empty OR group.' };
			texts = raw;
		} else {
			texts = [raw];
		}
		count += texts.length;
		if (count > MAX_TERMS) {
			return { error: `The search in this link has more than ${MAX_TERMS} terms.` };
		}
		const terms: TagTerm[] = [];
		for (const text of texts) {
			if (typeof text !== 'string') {
				return { error: 'Each tag in the search must be a string, or a list of strings.' };
			}
			const term = parseTerm(text);
			if (term.error !== undefined) return { error: `The search in this link: ${term.error}` };
			terms.push(term.value);
		}
		query.push(Array.isArray(raw) ? terms : terms[0]);
	}
	return { value: query };
}

/* A query as the `tags` parameter's JSON, or '' for an empty query (the parameter is then left out). */
export function serializeQuery(query: TagQuery): string {
	if (query.length === 0) return '';
	return JSON.stringify(
		query.map((item) => (Array.isArray(item) ? item.map(termText) : termText(item)))
	);
}
