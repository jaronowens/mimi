import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MediaGrid from './MediaGrid.svelte';
import { imageNode, videoNode, fileless } from '#lib/test/media.ts';

const items = [imageNode(), videoNode(), fileless()];

describe('MediaGrid', () => {
	it('links every item with a file into one gallery, and leaves out items without one', async () => {
		const { container } = await render(MediaGrid, { items });
		const links = [...container.querySelectorAll<HTMLAnchorElement>('a.glightbox')];
		expect(links.map((a) => a.href)).toEqual([
			'http://api.test/pictures/cat.jpg',
			'http://api.test/pictures/clip.mp4'
		]);
		expect(links.map((a) => a.dataset.type)).toEqual(['image', 'video']);
		expect(new Set(links.map((a) => a.dataset.gallery)).size).toBe(1);
		expect(container.querySelectorAll('.item')).toHaveLength(3);
	});

	it('gives two grids different galleries', async () => {
		const first = await render(MediaGrid, { items });
		const second = await render(MediaGrid, { items });
		const gallery = (c: HTMLElement) =>
			c.querySelector<HTMLAnchorElement>('a.glightbox')!.dataset.gallery;
		expect(gallery(first.container)).not.toBe(gallery(second.container));
	});

	it('escapes names in the caption, and links to the detail page', async () => {
		const { container } = await render(MediaGrid, {
			items: [imageNode({ name: '<b>bold</b>.jpg' })],
			detailHref: (node) => `/media/${node.id}?from=100`
		});
		const link = container.querySelector<HTMLAnchorElement>('a.glightbox')!;
		expect(link.dataset.title).toBe('&lt;b&gt;bold&lt;/b&gt;.jpg');
		expect(link.dataset.description).toBe(
			'<a class="lightbox-details" href="/media/1?from=100">Open details</a>'
		);
	});

	it('links items to their detail page without the lightbox', async () => {
		const { container } = await render(MediaGrid, { items: [imageNode()], lightbox: false });
		expect(container.querySelector('a.glightbox')).toBeNull();
		expect(container.querySelector('a')!.getAttribute('href')).toBe('/media/1');
	});
});
