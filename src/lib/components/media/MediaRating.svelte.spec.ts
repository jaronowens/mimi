import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { UserMediaChange, UserMediaValues } from '@mimi/api-types';
import MediaRating from './MediaRating.svelte';

const values = (overrides: Partial<UserMediaValues> = {}): UserMediaValues => ({
	rating: null,
	reaction: null,
	views: 0,
	chances: 0,
	picks: 0,
	...overrides
});

const setup = (v: UserMediaValues) => {
	const onchange = vi.fn<(change: UserMediaChange) => void>();
	render(MediaRating, { mediaID: 5, values: v, onchange });
	return onchange;
};

describe('MediaRating', () => {
	it('sends the rating clicked', async () => {
		const onchange = setup(values());
		await page.getByRole('button', { name: '3', exact: true }).click();
		expect(onchange).toHaveBeenCalledWith({ mediaID: 5, rating: 3 });
	});

	it('clears the rating with null, and only offers to when there is one', async () => {
		const onchange = setup(values({ rating: 2 }));
		await expect
			.element(page.getByRole('button', { name: '2', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Clear' }).click();
		expect(onchange).toHaveBeenCalledWith({ mediaID: 5, rating: null });
	});

	it('disables Clear when unrated', async () => {
		setup(values());
		await expect.element(page.getByRole('button', { name: 'Clear' })).toBeDisabled();
	});

	it('sets a reaction, and clears it when the active one is clicked', async () => {
		const onchange = setup(values({ reaction: 'like' }));
		await page.getByRole('button', { name: 'Like', exact: true }).click();
		expect(onchange).toHaveBeenLastCalledWith({ mediaID: 5, reaction: null });
		await page.getByRole('button', { name: 'Dislike' }).click();
		expect(onchange).toHaveBeenLastCalledWith({ mediaID: 5, reaction: 'dislike' });
	});
});
