import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Harness, { type HarnessState } from '#lib/test/SearchFiltersHarness.svelte';
import type { MediaFilters, MediaSort, Section } from '#lib/mediaSearch.ts';

interface Options {
	filters?: MediaFilters;
	sort?: MediaSort;
	inline?: boolean;
	open?: boolean;
	hydrus?: boolean;
	hydrusOffline?: boolean;
	sections?: readonly Section[];
	replaceWith?: MediaFilters;
}

/* Renders the panel (inline unless told otherwise, so every control is on the page) and tracks its bound state. */
function setup(options: Options = {}) {
	let state: HarnessState | undefined;
	const onapply = vi.fn();
	render(Harness, {
		inline: true,
		hydrus: true,
		...options,
		onapply,
		onstate: (next: HarnessState) => (state = next)
	});
	return { onapply, state: () => state! };
}

const select = (name: string) => page.getByRole('combobox', { name });
const pick = (name: string, value: string) => select(name).selectOptions(value);
/* A segmented control's option: its radio is visually hidden, so the label is what gets clicked. */
const segment = (group: string, label: string) =>
	page.getByRole('radiogroup', { name: group }).getByText(label, { exact: true });

describe('SearchFilters', () => {
	it('writes the sort', async () => {
		const { state } = setup();
		await pick('Sort by', 'picks');
		expect(state().sort).toBe('picks');
		await expect.element(page.getByText('Highest first.')).toBeVisible();
	});

	it('maps rating From, To and Unrated', async () => {
		const { state } = setup();
		await pick('From', '3');
		expect(state().filters.rating).toEqual([{ min: 3, max: null }]);
		await pick('To', '4');
		expect(state().filters.rating).toEqual([{ min: 3, max: 4 }]);
		await page.getByRole('checkbox', { name: 'Unrated' }).click();
		expect(state().filters.rating).toEqual([{ min: 3, max: 4 }, 'none']);
		await pick('From', '');
		expect(state().filters.rating).toEqual([{ min: 0, max: 4 }, 'none']);
		await pick('To', '');
		expect(state().filters.rating).toEqual(['none']);
		await page.getByRole('checkbox', { name: 'Unrated' }).click();
		expect(state().filters.rating).toBeUndefined();
	});

	it('writes reactions, and clears the filter when none is checked', async () => {
		const { state } = setup();
		await page.getByRole('checkbox', { name: 'No reaction' }).click();
		await page.getByRole('checkbox', { name: 'Liked' }).click();
		expect(state().filters.reaction).toEqual(['like', 'none']);
		await page.getByRole('checkbox', { name: 'Liked' }).click();
		await page.getByRole('checkbox', { name: 'No reaction' }).click();
		expect(state().filters.reaction).toBeUndefined();
	});

	it('narrows the file types to the kind, and resets one that no longer fits', async () => {
		const { state } = setup({ filters: { extension: 'gif' } });
		await segment('Kind', 'Videos').click();
		expect(state().filters).toEqual({ isVideo: true });
		const options = select('File type').element().querySelectorAll('option');
		expect([...options].map((o) => o.value)).toEqual(['', 'mp4', 'webm']);
		await pick('File type', 'webm');
		await segment('Kind', 'Any').click();
		expect(state().filters).toEqual({ extension: 'webm' });
	});

	it('keeps a URL extension that does not fit the kind', async () => {
		setup({ filters: { isVideo: true, extension: 'jpg' } });
		await expect.element(select('File type')).toHaveValue('jpg');
	});

	it('writes the file source and name', async () => {
		const { state } = setup();
		await segment('File source', 'Hydrus').click();
		await page.getByRole('textbox', { name: 'Part of the file name' }).fill('cat');
		expect(state().filters).toEqual({ fileSource: 'hydrus', name: 'cat' });
	});

	it('maps counter Min and Max', async () => {
		const { state } = setup();
		await page.getByText('Counters').click();
		const picks = page.getByRole('group', { name: 'Picks' });
		await picks.getByRole('spinbutton', { name: 'Min' }).fill('5');
		expect(state().filters.picks).toEqual([{ min: 5, max: null }]);
		await picks.getByRole('spinbutton', { name: 'Max' }).fill('10');
		expect(state().filters.picks).toEqual([{ min: 5, max: 10 }]);
		await picks.getByRole('spinbutton', { name: 'Min' }).fill('');
		expect(state().filters.picks).toEqual([{ min: 0, max: 10 }]);
	});

	it('blocks Apply on Max below Min, keeping the last valid value', async () => {
		const { state, onapply } = setup({ filters: { views: [{ min: 5, max: null }] } });
		const views = page.getByRole('group', { name: 'Views' });
		await expect.element(views.getByRole('spinbutton', { name: 'Min' })).toHaveValue(5);
		await views.getByRole('spinbutton', { name: 'Max' }).fill('3');
		await expect.element(page.getByText('Min is above Max.')).toBeVisible();
		expect(state().invalid).toBe(true);
		expect(state().filters.views).toEqual([{ min: 5, max: null }]);
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeDisabled();

		await views.getByRole('spinbutton', { name: 'Max' }).fill('8');
		expect(state().invalid).toBe(false);
		expect(state().filters.views).toEqual([{ min: 5, max: 8 }]);
		await page.getByRole('button', { name: 'Apply' }).click();
		expect(onapply).toHaveBeenCalledOnce();
	});

	it('shows a multi-range value as Custom until Change', async () => {
		const { state } = setup({
			filters: {
				rating: [
					{ min: 1, max: 1 },
					{ min: 4, max: 4 }
				]
			}
		});
		await expect.element(page.getByText('Custom: 1, 4')).toBeVisible();
		await page.getByRole('button', { name: 'Change' }).click();
		expect(state().filters.rating).toBeUndefined();
		await expect.element(select('From')).toHaveValue('');
	});

	it('resets filters and sort without applying', async () => {
		const { state, onapply } = setup({ filters: { reaction: ['like'] }, sort: 'rank' });
		await page.getByRole('button', { name: 'Reset filters' }).click();
		expect(state().filters).toEqual({});
		expect(state().sort).toBe('id');
		expect(onapply).not.toHaveBeenCalled();
	});

	it('hides sections without clearing their filters', async () => {
		const { state } = setup({ sections: ['rating'], filters: { isVideo: true } });
		await expect.element(page.getByRole('radio', { name: 'Videos' })).not.toBeInTheDocument();
		await expect.element(select('Sort by')).not.toBeInTheDocument();
		await pick('From', '2');
		expect(state().filters).toEqual({ isVideo: true, rating: [{ min: 2, max: null }] });
	});

	it('shows the source section only with Hydrus, with the offline note', async () => {
		setup({ hydrus: false });
		await expect.element(page.getByRole('radio', { name: 'Hydrus' })).not.toBeInTheDocument();
	});

	it('notes when Hydrus is offline', async () => {
		setup({ hydrusOffline: true });
		await expect.element(page.getByText(/Hydrus is offline/)).toBeVisible();
	});

	it('re-reads its fields when the draft is replaced from outside', async () => {
		setup({ filters: { chances: [{ min: 5, max: null }] }, replaceWith: {} });
		const chances = page.getByRole('group', { name: 'Chances' });
		await chances.getByRole('spinbutton', { name: 'Max' }).fill('2');
		await expect.element(page.getByText('Min is above Max.')).toBeVisible();
		await page.getByRole('button', { name: 'Replace' }).click();
		await expect.element(chances.getByRole('spinbutton', { name: 'Min' })).toHaveValue(null);
		await expect.element(page.getByText('Min is above Max.')).not.toBeInTheDocument();
	});

	describe('drawer mode', () => {
		it('opens with open, closes on Escape', async () => {
			const { state } = setup({ inline: false });
			const dialog = page.getByRole('dialog', { name: 'Filters and sort' });
			await expect.element(dialog).not.toBeInTheDocument();
			await page.getByRole('button', { name: 'Open filters' }).click();
			await expect.element(dialog).toBeVisible();
			await userEvent.keyboard('{Escape}');
			await expect.element(dialog).not.toBeInTheDocument();
			expect(state().open).toBe(false);
		});

		it('applies and closes', async () => {
			const { state, onapply } = setup({ inline: false, open: true });
			// Wait for the drawer's slide-in to finish: a click mid-slide can land on the backdrop, which closes it
			await expect.element(page.getByRole('dialog')).toBeVisible();
			await Promise.all(document.getAnimations().map((animation) => animation.finished));
			await page.getByRole('button', { name: 'Apply' }).click();
			expect(onapply).toHaveBeenCalledOnce();
			expect(state().open).toBe(false);
		});
	});

	it('renders inline without a dialog, and applies', async () => {
		const { onapply } = setup();
		expect(document.querySelector('dialog')).toBeNull();
		await expect.element(page.getByRole('region', { name: 'Filters and sort' })).toBeVisible();
		await page.getByRole('button', { name: 'Apply' }).click();
		expect(onapply).toHaveBeenCalledOnce();
	});
});
