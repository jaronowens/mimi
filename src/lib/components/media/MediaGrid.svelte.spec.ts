import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MediaGrid from './MediaGrid.svelte';
import { imageNode, videoNode, fileless } from '#lib/test/media.ts';

const items = [imageNode(), videoNode(), fileless()];

describe('MediaGrid', () => {
	it('links every item with a file to its detail page, and leaves out items without one', async () => {
		const { container } = await render(MediaGrid, { items });
		const links = [...container.querySelectorAll<HTMLAnchorElement>('a')];
		expect(links.map((a) => a.getAttribute('href'))).toEqual(['/media/1', '/media/2']);
		expect(container.querySelectorAll('.item')).toHaveLength(3);
	});

	it('builds links from the item and its index', async () => {
		const { container } = await render(MediaGrid, {
			items,
			detailHref: (node, index) => `/media/${node.id}?at=${100 + index}`
		});
		const links = [...container.querySelectorAll<HTMLAnchorElement>('a')];
		expect(links.map((a) => a.getAttribute('href'))).toEqual([
			'/media/1?at=100',
			'/media/2?at=101'
		]);
	});
});
