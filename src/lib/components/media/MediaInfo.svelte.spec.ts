import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MediaInfo from './MediaInfo.svelte';
import { detail } from '#lib/test/media.ts';

const user = { rating: 4, reaction: 'like' as const, views: 7, chances: 3, picks: 2 };

describe('MediaInfo', () => {
	it('shows the metadata, tags and files', async () => {
		render(MediaInfo, { node: detail() });
		await expect.element(page.getByRole('heading', { name: 'cat.jpg' })).toBeInTheDocument();
		await expect.element(page.getByText('800 × 600')).toBeInTheDocument();
		await expect
			.element(page.getByRole('listitem').filter({ hasText: 'cute' }))
			.toBeInTheDocument();
		await expect.element(page.getByText('in pictures')).toBeInTheDocument();
		await expect.element(page.getByText('Never synced')).toBeInTheDocument();
		await expect
			.element(page.getByRole('link', { name: 'Open original' }))
			.toHaveAttribute('href', 'http://api.test/pictures/cat.jpg');
	});

	it('leaves out dimensions it does not have, and says when there are no tags or files', async () => {
		render(MediaInfo, { node: detail({ width: null, height: null, tags: [], files: [] }) });
		await expect.element(page.getByText('Dimensions')).not.toBeInTheDocument();
		await expect.element(page.getByText('No tags')).toBeInTheDocument();
		await expect.element(page.getByText('No local files')).toBeInTheDocument();
	});

	it('shows the Hydrus sync time', async () => {
		render(MediaInfo, { node: detail({ hydrus: { syncedAt: Date.UTC(2026, 0, 2) } }) });
		await expect.element(page.getByText(/^Synced /)).toBeInTheDocument();
	});

	it('has no rating section without user data', async () => {
		render(MediaInfo, { node: detail(), onuserchange: () => {} });
		await expect.element(page.getByText('Your rating')).not.toBeInTheDocument();
	});

	it('shows the rating controls and counts with user data', async () => {
		render(MediaInfo, { node: detail({ user }), onuserchange: () => {} });
		await expect.element(page.getByRole('group', { name: 'Rating' })).toBeInTheDocument();
		await expect.element(page.getByText('Views 7 · Picks 2')).toBeInTheDocument();
	});
});
