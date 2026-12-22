/*
 * The tag ranker's logic, with no UI (specs/05-tag-ranker): which tags count, how chips are shown and ordered, what an
 * answer adds to the counters, the visit's undo stack and tally, and the keyboard map.
 */
import type {
	Comparison,
	Matchup,
	MediaNode,
	TagKind,
	TagKinds,
	UserMediaChange
} from '@mimi/api-types';

export type Answer = 'left' | 'right' | 'draw' | 'skip';

/* --- Tag kinds --- */

/** No rules and no namespaces: every tag is content. What the ranker assumes until GET /rank/tag-kinds answers. */
export const NO_TAG_KINDS: TagKinds = { rules: [], namespaces: [] };

/** A tag's namespace: the text before its first colon, if that isn't empty (mimi-api specs/20-tag-namespaces). */
export function namespaceOf(tag: string): string | null {
	const colon = tag.indexOf(':');
	return colon > 0 ? tag.slice(0, colon) : null;
}

/**
 * A tag's kind for the caller (mimi-api specs/25-tag-kinds). The first match wins: a rule naming the tag exactly, then
 * its namespace's kind as GET /rank/tag-kinds resolved it (the caller's rule, Mimi's default, or content), then a rule
 * for the namespace, then content. A colon in a subtag means nothing: `series:nier:automata` is in namespace `series`.
 * Names and patterns are both already normalized by the API.
 */
export function kindOf(tag: string, kinds: TagKinds): TagKind {
	const exact = kinds.rules.find((rule) => rule.pattern === tag);
	if (exact) return exact.kind;
	const namespace = namespaceOf(tag);
	if (namespace === null) return 'content';
	return (
		kinds.namespaces.find((ns) => ns.namespace === namespace)?.kind ??
		kinds.rules.find((rule) => rule.pattern === `${namespace}:`)?.kind ??
		'content'
	);
}

/* --- Chips --- */

export type ChipState = 'normal' | 'excluded' | 'shared';

export interface Chip {
	name: string;
	state: ChipState;
	/** The tag's affinity, only with predictions on; 0 for a tag with none yet. */
	affinity?: number;
}

export interface ChipOptions {
	kinds: TagKinds;
	affinities: ReadonlyMap<string, number>;
	predictions: boolean;
}

/**
 * One side's tags as chips. Shared tags (on both sides, so they cancel out) go last. With predictions on, the others
 * are ordered by affinity, highest first; with them off, by name, so the order gives nothing away.
 */
export function buildChips(side: MediaNode, other: MediaNode, options: ChipOptions): Chip[] {
	const shared = new Set(other.tags);
	const chips: Chip[] = side.tags.map((name) => {
		const state: ChipState = shared.has(name)
			? 'shared'
			: kindOf(name, options.kinds) === 'excluded'
				? 'excluded'
				: 'normal';
		return options.predictions
			? { name, state, affinity: options.affinities.get(name) ?? 0 }
			: { name, state };
	});
	const byName = (a: Chip, b: Chip) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
	return chips.sort((a, b) => {
		const sharedOrder = Number(a.state === 'shared') - Number(b.state === 'shared');
		if (sharedOrder !== 0) return sharedOrder;
		if (options.predictions) {
			const byAffinity = (b.affinity ?? 0) - (a.affinity ?? 0);
			if (byAffinity !== 0) return byAffinity;
		}
		return byName(a, b);
	});
}

/** How strongly to tint a chip: 0 to 0.55, reached at an affinity of ±4 (as the prototype did). */
export const chipTint = (affinity: number): number => Math.min(1, Math.abs(affinity) / 4) * 0.55;

/* --- Counters --- */

/**
 * What an answer adds to the counters (mimi-api specs/15-tag-ranking, "Counters"): a view and a chance for both sides,
 * and a pick for the winner. A draw or a skip picks neither.
 */
export function counterChanges(
	matchup: Pick<Matchup, 'left' | 'right'>,
	answer: Answer
): UserMediaChange[] {
	return (['left', 'right'] as const).map((side) => ({
		mediaID: matchup[side].id,
		inc: answer === side ? { views: 1, chances: 1, picks: 1 } : { views: 1, chances: 1 }
	}));
}

/* --- The visit: undo stack and tally --- */

/** A matchup as shown. `winProbability` is null for a pair shown again by an undo the stack couldn't match. */
export type ShownMatchup = Omit<Matchup, 'winProbability'> & { winProbability: number | null };

export interface StackEntry {
	comparisonID: number;
	matchup: ShownMatchup;
}

export const UNDO_STACK_LIMIT = 200;

export interface Tally {
	compared: number;
	skipped: number;
	undone: number;
}

export const emptyTally = (): Tally => ({ compared: 0, skipped: 0, undone: 0 });

/**
 * The comparisons answered this visit, newest last, so an undo can show the pair exactly as it was. Undo on the API
 * removes the newest comparison anywhere; the stack only helps when that's the one on top.
 */
export class UndoStack {
	#entries: StackEntry[] = [];

	get size(): number {
		return this.#entries.length;
	}

	push(entry: StackEntry): void {
		this.#entries.push(entry);
		if (this.#entries.length > UNDO_STACK_LIMIT) this.#entries.shift();
	}

	/**
	 * The matchup to show again after the API undid `removed`: the top entry's if it is that comparison. Otherwise
	 * null, and the stack is cleared, since it no longer follows the server's order.
	 */
	undo(removed: Comparison): ShownMatchup | null {
		const top = this.#entries.at(-1);
		if (top?.comparisonID === removed.id) {
			this.#entries.pop();
			return top.matchup;
		}
		this.#entries = [];
		return null;
	}

	clear(): void {
		this.#entries = [];
	}
}

/* --- Keys --- */

export type KeyAction = Answer | 'undo' | 'open';

const KEYS: Record<string, KeyAction> = {
	arrowleft: 'left',
	a: 'left',
	arrowright: 'right',
	d: 'right',
	arrowup: 'draw',
	w: 'draw',
	arrowdown: 'skip',
	s: 'skip',
	backspace: 'undo',
	r: 'undo',
	o: 'open'
};

export interface KeyContext {
	/** The lightbox is open: its own ← and → move between the two images. */
	lightboxOpen: boolean;
	/** A dialog (the pool's filter drawer) is open. */
	dialogOpen: boolean;
}

type KeyEventLike = Pick<
	KeyboardEvent,
	'key' | 'repeat' | 'ctrlKey' | 'altKey' | 'metaKey' | 'target'
>;

/* Inputs that don't take text: a focused checkbox (the predictions switch) mustn't block the keys. */
const NON_TEXT_INPUTS = [
	'checkbox',
	'radio',
	'button',
	'submit',
	'reset',
	'range',
	'color',
	'file',
	'image'
];

/* Where keys type or pick: text inputs, textareas, selects and editable content. */
export const TEXT_TARGETS = [
	`input:not(${NON_TEXT_INPUTS.map((type) => `[type="${type}"]`).join(', ')})`,
	'textarea',
	'select',
	'[contenteditable]:not([contenteditable="false"])'
].join(', ');

const isTextTarget = (target: EventTarget | null): boolean => {
	if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
	return target.matches(TEXT_TARGETS);
};

/**
 * The ranker action for a key press, or null to leave it alone: while typing, with a modifier, on a held key's
 * repeats (holding → mustn't answer twenty matchups), or while the lightbox or a dialog is open.
 */
export function keyAction(event: KeyEventLike, context: KeyContext): KeyAction | null {
	if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return null;
	if (context.lightboxOpen || context.dialogOpen || isTextTarget(event.target)) return null;
	return KEYS[event.key.toLowerCase()] ?? null;
}
