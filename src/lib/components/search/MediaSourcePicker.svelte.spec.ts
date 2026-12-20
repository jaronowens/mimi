import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MediaSourcePicker from './MediaSourcePicker.svelte';
import { emptySource, parseSource, sourceQuery, type MediaSource } from '#lib/mediaSource.ts';
import type { Section } from '#lib/mediaSearch.ts';
import type { TagSource } from '#lib/tagSuggest.ts';

const tagSource: TagSource = { suggest: async () => [], exists: async () => true };
const source = (query: string) => parseSource(new URLSearchParams(query)).value;

function setup(options: { source?: MediaSource; sections?: readonly Section[] } = {}) {
	const onapply = vi.fn<(source: MediaSource) => void>();
	render(MediaSourcePicker, {
		source: options.source ?? emptySource(),
		onapply,
		tagSource,
		...options
	});
	return { onapply, applied: () => sourceQuery(onapply.mock.lastCall![0]) };
}

/* Opens the drawer and waits out its slide-in, so a click can't land on the backdrop mid-slide */
async function openFilters() {
	await page.getByRole('button', { name: /^Filters/ }).click();
	await expect.element(page.getByRole('dialog')).toBeVisible();
	await Promise.all(document.getAnimations().map((animation) => animation.finished));
}
const legend = (name: string) => page.getByText(name, { exact: true });

describe('MediaSourcePicker', () => {
	it('summarizes the applied source', async () => {
		setup({ source: source('tags=["elf"]&rating=3-') });
		await expect.element(page.getByRole('button', { name: 'elf · Rating 3+' })).toBeVisible();
	});

	it('says "All media" with nothing applied, and offers no way to clear it', async () => {
		setup();
		await expect.element(page.getByRole('button', { name: 'All media' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Use all media' }))
			.not.toBeInTheDocument();
	});

	it('applies the draft from the filters panel', async () => {
		const { onapply, applied } = setup();
		await openFilters();
		await page.getByRole('combobox', { name: 'From' }).selectOptions('4');
		await page.getByRole('button', { name: 'Apply' }).click();
		expect(onapply).toHaveBeenCalledOnce();
		expect(applied()).toBe('rating=4-');
	});

	it('marks the Search button while the draft differs', async () => {
		setup();
		const search = page.getByRole('button', { name: /^Search/ });
		await expect.element(search).toHaveAccessibleName('Search');
		await openFilters();
		await page.getByRole('combobox', { name: 'From' }).selectOptions('4');
		await expect.element(search).toHaveAccessibleName('Search (not run yet)');
	});

	it('hides Sort and Type by default, and shows what `sections` asks for', async () => {
		setup();
		await openFilters();
		await expect.element(legend('Rating')).toBeInTheDocument();
		await expect.element(legend('Sort')).not.toBeInTheDocument();
		await expect.element(legend('Type')).not.toBeInTheDocument();
	});

	it('shows given sections only', async () => {
		setup({ sections: ['type'] });
		await openFilters();
		await expect.element(legend('Type')).toBeInTheDocument();
		await expect.element(legend('Rating')).not.toBeInTheDocument();
	});

	it('applies an empty source for "Use all media"', async () => {
		const { applied } = setup({ source: source('reaction=like') });
		await page.getByRole('button', { name: 'Use all media' }).click();
		expect(applied()).toBe('');
	});
});
