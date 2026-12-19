import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TagSearch from './TagSearch.svelte';
import type { Suggestion, TagSource } from '#lib/tagSuggest.ts';
import { MAX_TERMS, type TagQuery, type TagTerm } from '#lib/tagQuery.ts';

const tag = (name: string, negated = false): TagTerm => ({ kind: 'tag', name, negated });
const suggestion = (name: string, count = 1): Suggestion => ({ term: tag(name), count });

/* A source with fixed suggestions for any text, where every tag exists unless listed as unknown. */
function stubSource(list: Suggestion[] = [], unknownNames: string[] = []) {
	return {
		suggest: vi.fn(async (_text: string) => list),
		exists: vi.fn(async (term: TagTerm) => !unknownNames.includes(term.name))
	} satisfies TagSource;
}

function setup(
	options: {
		value?: TagQuery;
		source?: TagSource;
		dirty?: boolean;
		blocked?: string;
		disabled?: boolean;
	} = {}
) {
	const onsubmit = vi.fn<(query: TagQuery) => void>();
	const source = options.source ?? stubSource();
	render(TagSearch, { onsubmit, source, debounce: 0, ...options, value: options.value ?? [] });
	return { onsubmit, source, input: page.getByRole('combobox') };
}

const chips = () => page.getByRole('list', { name: 'Search terms' }).getByRole('listitem');
/* The query the component submits, read through its Search button. */
const submitted = async (onsubmit: ReturnType<typeof setup>['onsubmit']) => {
	await page.getByRole('button', { name: /^Search/ }).click();
	return onsubmit.mock.lastCall?.[0];
};

describe('TagSearch', () => {
	it('adds the typed text as a chip on Enter, without submitting', async () => {
		const { input, onsubmit } = setup();
		await input.fill('Elf');
		await userEvent.keyboard('{Enter}');
		await expect.element(chips().first()).toHaveTextContent('elf');
		await expect.element(input).toHaveValue('');
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('submits on Enter in an empty input', async () => {
		const { input, onsubmit } = setup({ value: [tag('elf')] });
		await input.click();
		await userEvent.keyboard('{Enter}');
		expect(onsubmit).toHaveBeenCalledWith([tag('elf')]);
	});

	it('adds leftover text before submitting from the button', async () => {
		const { input, onsubmit } = setup({ value: [tag('elf')] });
		await input.fill('-nsfw');
		expect(await submitted(onsubmit)).toEqual([tag('elf'), tag('nsfw', true)]);
	});

	it('removes the last chip with Backspace in an empty input', async () => {
		const { input, onsubmit } = setup({ value: [tag('a'), tag('b')] });
		await input.click();
		await userEvent.keyboard('{Backspace}');
		await expect.element(chips()).toHaveLength(1);
		expect(await submitted(onsubmit)).toEqual([tag('a')]);
	});

	it('removes a chip with its × button', async () => {
		const { onsubmit } = setup({ value: [tag('a'), tag('b')] });
		await page.getByRole('button', { name: 'Remove a' }).click();
		expect(await submitted(onsubmit)).toEqual([tag('b')]);
	});

	it('negates a term by clicking it, and back again', async () => {
		const { onsubmit } = setup({ value: [tag('elf')] });
		const toggle = page.getByRole('button', { name: 'Negate elf' });
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
		expect(await submitted(onsubmit)).toEqual([tag('elf', true)]);
		await toggle.click();
		expect(await submitted(onsubmit)).toEqual([tag('elf')]);
	});

	it('adds " | " text as one group chip, with no negate control', async () => {
		const { input, onsubmit } = setup();
		await input.fill('sfw | -nsfw');
		await userEvent.keyboard('{Enter}');
		await expect.element(chips()).toHaveLength(1);
		await expect.element(page.getByRole('button', { name: /^Negate/ })).not.toBeInTheDocument();
		expect(await submitted(onsubmit)).toEqual([[tag('sfw'), tag('nsfw', true)]]);
	});

	it('shows why text is refused, and keeps it', async () => {
		const { input } = setup();
		await input.fill('*');
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByText(/matches every tag/)).toBeVisible();
		await expect.element(input).toHaveValue('*');
		await expect.element(chips()).not.toBeInTheDocument();
	});

	it('keeps one chip when the same term is added twice', async () => {
		const { input, onsubmit } = setup({ value: [tag('elf')] });
		await input.fill('ELF');
		await userEvent.keyboard('{Enter}');
		await expect.element(chips()).toHaveLength(1);
		expect(await submitted(onsubmit)).toEqual([tag('elf')]);
	});

	it('shows suggestions for the typed text, and picks one with the arrow keys and Enter', async () => {
		const source = stubSource([suggestion('elf', 58), suggestion('elf ears', 40)]);
		const { input, onsubmit } = setup({ source });
		await input.fill('el');
		const options = page.getByRole('option');
		await expect.element(options).toHaveLength(2);
		expect(source.suggest).toHaveBeenLastCalledWith('el');
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
		expect(input.element().getAttribute('aria-activedescendant')).toMatch(/option-1$/);
		await userEvent.keyboard('{Enter}');
		expect(await submitted(onsubmit)).toEqual([tag('elf ears')]);
	});

	it('puts the "-" back on a picked suggestion, and accepts with Tab', async () => {
		const source = stubSource([suggestion('nsfw', 9)]);
		const { input, onsubmit } = setup({ source });
		await input.fill('-ns');
		await expect.element(page.getByRole('option')).toHaveLength(1);
		expect(source.suggest).toHaveBeenLastCalledWith('ns');
		await userEvent.keyboard('{ArrowDown}{Tab}');
		expect(await submitted(onsubmit)).toEqual([tag('nsfw', true)]);
	});

	it('picks a suggestion with the mouse', async () => {
		const { input, onsubmit } = setup({ source: stubSource([suggestion('elf', 58)]) });
		await input.fill('el');
		await page.getByRole('option', { name: /elf/ }).click();
		expect(await submitted(onsubmit)).toEqual([tag('elf')]);
	});

	it('suggests for the last part of a group, and replaces only that part', async () => {
		const source = stubSource([suggestion('nsfw', 9)]);
		const { input, onsubmit } = setup({ source });
		await input.fill('sfw | -ns');
		await expect.element(page.getByRole('option')).toHaveLength(1);
		expect(source.suggest).toHaveBeenLastCalledWith('ns');
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(input).toHaveValue('sfw | -nsfw');
		await userEvent.keyboard('{Enter}');
		expect(await submitted(onsubmit)).toEqual([[tag('sfw'), tag('nsfw', true)]]);
	});

	it('closes suggestions with Escape', async () => {
		const { input } = setup({ source: stubSource([suggestion('elf')]) });
		await input.fill('el');
		await expect.element(page.getByRole('option')).toHaveLength(1);
		await userEvent.keyboard('{Escape}');
		await expect.element(input).toHaveAttribute('aria-expanded', 'false');
	});

	it('ignores a slow answer for older text', async () => {
		const answers = new Map<string, (list: Suggestion[]) => void>();
		const source: TagSource = {
			suggest: (text) => new Promise((resolve) => answers.set(text, resolve)),
			exists: async () => true
		};
		const { input } = setup({ source });
		await input.fill('e');
		await vi.waitFor(() => expect(answers.has('e')).toBe(true));
		await input.fill('el');
		await vi.waitFor(() => expect(answers.has('el')).toBe(true));
		answers.get('el')!([suggestion('elf')]);
		await expect.element(page.getByRole('option')).toHaveLength(1);
		answers.get('e')!([suggestion('eagle'), suggestion('ear')]);
		await new Promise((resolve) => setTimeout(resolve, 50));
		await expect.element(page.getByRole('option')).toHaveLength(1);
		const shown = page.getByRole('option').element().textContent ?? '';
		expect(shown).toContain('elf');
		expect(shown).not.toContain('eagle');
	});

	it('sends nothing for empty text or a lone "-"', async () => {
		const source = stubSource([suggestion('elf')]);
		const { input } = setup({ source });
		await input.fill('-');
		await input.fill('  ');
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(source.suggest).not.toHaveBeenCalled();
	});

	it('warns on a term that matches no tag, but keeps it', async () => {
		setup({ value: [tag('elf'), tag('elf2')], source: stubSource([], ['elf2']) });
		await expect.element(page.getByText('No tag "elf2" exists')).toBeInTheDocument();
		await expect.element(chips().nth(1)).toHaveAttribute('title', 'No tag "elf2" exists');
		await expect.element(chips().first()).not.toHaveAttribute('title');
	});

	it('disables the input at the term limit', async () => {
		const value = Array.from({ length: MAX_TERMS }, (_, i) => tag(`t${i}`));
		const { input } = setup({ value });
		await expect.element(input).toBeDisabled();
		await expect.element(page.getByText(/at most 100 terms/)).toBeVisible();
	});

	it('marks the Search button when dirty', async () => {
		setup({ value: [tag('elf')], dirty: true });
		await expect.element(page.getByRole('button', { name: /^Search/ })).toHaveClass(/dirty/);
	});

	it('does not mark the Search button when not dirty', async () => {
		setup({ value: [tag('elf')] });
		await expect.element(page.getByRole('button', { name: /^Search/ })).not.toHaveClass(/dirty/);
	});

	it('refuses to submit while blocked, but still takes chips', async () => {
		const { input, onsubmit } = setup({ value: [tag('elf')], blocked: 'Fix the filters first.' });
		await expect.element(page.getByText('Fix the filters first.')).toBeVisible();
		const button = page.getByRole('button', { name: /^Search/ });
		await expect.element(button).toHaveAttribute('aria-disabled', 'true');

		// Playwright won't click an aria-disabled button, so this goes through the keyboard
		await input.fill('cat');
		await userEvent.keyboard('{Enter}');
		await expect.element(chips()).toHaveLength(2);
		await userEvent.keyboard('{Enter}');
		expect(onsubmit).not.toHaveBeenCalled();
	});
});
