import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RankSide from './RankSide.svelte';
import type { TagKinds } from '@mimi/api-types';
import { buildChips } from '#lib/rank.ts';
import { imageNode } from '#lib/test/media.ts';

const left = imageNode({
	id: 1,
	tags: ['cat', 'meta:highres', 'zebra', 'apple'],
	rankScore: 1.234
});
const right = imageNode({ id: 2, tags: ['cat'] });
const affinities = new Map([
	['zebra', 3],
	['apple', -2]
]);

const kinds: TagKinds = {
	rules: [],
	namespaces: [{ namespace: 'meta', kind: 'excluded', source: 'default', tags: 1 }]
};

function setup(predictions: boolean) {
	const chips = buildChips(left, right, { kinds, affinities, predictions });
	render(RankSide, { node: left, chips, predictions, galleryID: 'g', label: 'Left' });
}

const chipTexts = () =>
	page
		.getByRole('list', { name: 'Tags' })
		.getByRole('listitem')
		.elements()
		.map((el) => el.textContent?.trim());

describe('RankSide', () => {
	it('hides predictions: no score, no tint, chips by name with shared last', async () => {
		setup(false);
		await expect.element(page.getByText(/Rank score/)).not.toBeInTheDocument();
		expect(chipTexts()).toEqual(['apple', 'meta:highres (excluded)', 'zebra', 'cat (on both)']);
		const zebra = page.getByText('zebra', { exact: true }).element() as HTMLElement;
		expect(zebra.style.background).toBe('');
	});

	it('shows predictions: the score, tinted chips by affinity', async () => {
		setup(true);
		await expect.element(page.getByText('Rank score 1.23')).toBeVisible();
		expect(chipTexts()).toEqual(['zebra', 'meta:highres (excluded)', 'apple', 'cat (on both)']);
		const zebra = page.getByText('zebra', { exact: true }).element() as HTMLElement;
		expect(zebra.style.background).toContain('color-mix');
		const excluded = page.getByText('meta:highres', { exact: false }).element() as HTMLElement;
		expect(excluded.style.background).toBe('');
	});

	it('links the image to the lightbox gallery, not to an answer', async () => {
		setup(false);
		const link = page.getByRole('link', { name: /cat\.jpg/ });
		await expect.element(link).toHaveAttribute('href', left.imageURL);
		await expect.element(link).toHaveAttribute('data-gallery', 'g');
		await expect.element(link).toHaveClass(/glightbox/);
	});
});
