import type { HydrusAvailabilityStatus, Matchup } from '@mimi/api-types';
import { ApiError, createApi, rethrowForLoad } from '#lib/api/index.ts';
import { parseSource, sourceParams } from '#lib/mediaSource.ts';
import type { PageLoad } from './$types';

// The tag ranker (specs/05-tag-ranker): the URL's pool, and the first matchup from it. Later matchups are fetched by
// the page itself, not by navigating.
export const load: PageLoad = async ({ fetch, url }) => {
	const api = createApi(fetch);

	// Whether a Hydrus connection exists, for the picker's Source section. Never fails the page: /status is only a hint.
	const status = api.status.getStatus().then(
		(s): HydrusAvailabilityStatus | null => s.hydrus ?? null,
		() => undefined
	);

	// Parameters that don't parse are shown as errors, and no matchup is asked for
	const { value: source, errors } = parseSource(url.searchParams);
	if (errors.length > 0) {
		return { source, errors, matchup: null, noPair: false, hydrus: await status };
	}

	let matchup: Matchup | null = null;
	let noPair = false;
	try {
		matchup = await api.rank.getMatchup({ ...sourceParams(source), include: 'rank' });
	} catch (e) {
		// 409: the pool can't make a pair. That's a state of the page, not an error.
		if (e instanceof ApiError && e.status === 409) noPair = true;
		else rethrowForLoad(e);
	}

	return { source, errors, matchup, noPair, hydrus: await status };
};
