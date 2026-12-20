/*
 * The ranker's remembered settings (specs/05-tag-ranker): the last applied pool, and whether Show predictions is on.
 * Both are per user, since two users can share a browser in multi-user mode; single-user mode is `default`. Storage
 * failures (blocked or full) fall back to the defaults: these are conveniences, never worth breaking the page.
 */
import { untrack } from 'svelte';
import { parseSource, sourceQuery, isEmptySource, type MediaSource } from './mediaSource.ts';

const poolKey = (user: string) => `mimi.rank.pool.${user}`;
const predictionsKey = (user: string) => `mimi.rank.predictions.${user}`;

// Bumped by every write, so anything derived from rememberedPoolQuery (the header's Rankings link) updates at once
let version = $state(0);

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

/*
 * Writes run inside effects (the ranker saves the pool it shows), so the bump is untracked: `version++` reads
 * `version`, which would make the calling effect depend on what it just changed, and loop.
 */
function write(key: string, value: string | null): void {
	if (read(key) === value) return;
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// storage unavailable: the setting just isn't remembered
	}
	untrack(() => version++);
}

/** The remembered pool's query string, without `?`; empty for none. Reactive. */
export function rememberedPoolQuery(user: string): string {
	void version;
	return read(poolKey(user)) ?? '';
}

/** The remembered pool, or "All media". A stored pool that no longer parses cleanly is dropped. */
export function loadPool(user: string): MediaSource {
	const parsed = parseSource(new URLSearchParams(rememberedPoolQuery(user)));
	return parsed.value;
}

/** Remembers a pool. "All media" removes it. */
export function savePool(user: string, source: MediaSource): void {
	write(poolKey(user), isEmptySource(source) ? null : sourceQuery(source));
}

export function loadPredictions(user: string): boolean {
	void version;
	return read(predictionsKey(user)) === '1';
}

export function savePredictions(user: string, on: boolean): void {
	write(predictionsKey(user), on ? '1' : null);
}

/** `/rank` with the remembered pool, for links into the ranker. */
export function rankHref(user: string): string {
	const query = rememberedPoolQuery(user);
	return query ? `/rank?${query}` : '/rank';
}
