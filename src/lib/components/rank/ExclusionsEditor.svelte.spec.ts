import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { NamespaceSummary } from '@mimi/api-types';
import ExclusionsEditor from './ExclusionsEditor.svelte';

const ns = (namespace: string, tagCount = 3): NamespaceSummary =>
	({ namespace, tagCount, mediaCount: 10 }) as NamespaceSummary;

function setup(
	patterns: string[] = [],
	namespaces = [ns('collection', 94), ns('source', 2), ns('meta'), ns('character')]
) {
	const onsave = vi.fn<(patterns: string[]) => void>();
	render(ExclusionsEditor, { patterns, namespaces, suggest: async () => [], onsave });
	return { onsave };
}

const input = () => page.getByRole('combobox');
const save = () => page.getByRole('button', { name: 'Save and rebuild' });
const chips = () =>
	page
		.getByRole('list', { name: 'Excluded' })
		.getByRole('listitem')
		.elements()
		.map((el) => el.firstChild?.textContent?.trim());

describe('ExclusionsEditor', () => {
	it('adds typed patterns, ignoring duplicates, and saves the draft', async () => {
		const { onsave } = setup();
		await expect.element(save()).toBeDisabled();
		await input().fill(' Tagme ');
		await userEvent.keyboard('{Enter}');
		await input().fill('tagme');
		await userEvent.keyboard('{Enter}');
		await input().fill('Source : ');
		await userEvent.keyboard('{Enter}');
		expect(chips()).toEqual(['tagme', 'source:']);
		await save().click();
		expect(onsave).toHaveBeenCalledWith(['tagme', 'source:']);
	});

	it('removes a pattern', async () => {
		const { onsave } = setup(['source:', 'tagme']);
		await page.getByRole('button', { name: 'Remove source:' }).click();
		await save().click();
		expect(onsave).toHaveBeenCalledWith(['tagme']);
	});

	it('suggests only file namespaces that exist, while nothing is saved', async () => {
		setup();
		await expect.element(page.getByRole('button', { name: /^collection:/ })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^source:/ })).toBeVisible();
		// meta: is excluded by default; character: is identity
		await expect.element(page.getByRole('button', { name: /^meta:/ })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /^character:/ })).not.toBeInTheDocument();
		await page.getByRole('button', { name: /^collection:/ }).click();
		expect(chips()).toEqual(['collection:']);
		await expect
			.element(page.getByRole('button', { name: /^collection:/ }))
			.not.toBeInTheDocument();
	});

	it('suggests nothing once something is saved', async () => {
		setup(['tagme']);
		await expect.element(page.getByText(/usually describe the file/)).not.toBeInTheDocument();
	});
});
