import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MediaThumb from './MediaThumb.svelte';
import { imageNode, videoNode, fileless } from '#lib/test/media.ts';

describe('MediaThumb', () => {
	it('shows an image by its preview URL, lazily', async () => {
		render(MediaThumb, { node: imageNode() });
		const img = page.getByRole('img', { name: 'cat.jpg' });
		await expect.element(img).toHaveAttribute('src', 'http://api.test/thumbnails/cat.webp');
		await expect.element(img).toHaveAttribute('loading', 'lazy');
	});

	it('shows a video that only loads its metadata and does not autoplay', async () => {
		const { container } = await render(MediaThumb, { node: videoNode() });
		const video = container.querySelector('video');
		expect(video).not.toBeNull();
		expect(video!.getAttribute('preload')).toBe('metadata');
		expect(video!.autoplay).toBe(false);
		expect(video!.muted).toBe(true);
		await expect.element(page.getByRole('img', { name: 'Video' })).toBeInTheDocument();
	});

	it('shows a placeholder for a node with no file', async () => {
		const { container } = await render(MediaThumb, { node: fileless({ name: 'gone.png' }) });
		await expect.element(page.getByText('No file')).toBeInTheDocument();
		await expect.element(page.getByText('gone.png')).toBeInTheDocument();
		expect(container.querySelector('img, video')).toBeNull();
	});
});
