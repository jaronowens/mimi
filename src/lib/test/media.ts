import type { MediaDetail, MediaNode } from '@mimi/api-types';

/* Test data for media components. Every builder takes overrides. */

const HASH = 'a'.repeat(64);

export const imageNode = (overrides: Partial<MediaNode> = {}): MediaNode => ({
	id: 1,
	name: 'cat.jpg',
	width: 800,
	height: 600,
	extension: 'jpg',
	isVideo: false,
	source: null,
	tags: ['cat', 'cute'],
	imageURL: 'http://api.test/pictures/cat.jpg',
	imageHash: HASH,
	previewURL: 'http://api.test/thumbnails/cat.webp',
	fileSource: 'local',
	...overrides
});

export const videoNode = (overrides: Partial<MediaNode> = {}): MediaNode =>
	imageNode({
		id: 2,
		name: 'clip.mp4',
		width: null,
		height: null,
		extension: 'mp4',
		isVideo: true,
		imageURL: 'http://api.test/pictures/clip.mp4',
		previewURL: 'http://api.test/pictures/clip.mp4',
		...overrides
	});

export const fileless = (overrides: Partial<MediaNode> = {}): MediaNode =>
	imageNode({
		id: 3,
		name: null,
		width: null,
		height: null,
		extension: null,
		isVideo: null,
		imageURL: null,
		previewURL: null,
		fileSource: null,
		...overrides
	});

export const detail = (overrides: Partial<MediaDetail> = {}): MediaDetail => ({
	...imageNode(),
	isMounted: true,
	files: [
		{
			id: 10,
			name: 'cat.jpg',
			extension: 'jpg',
			isVideo: false,
			imageURL: 'http://api.test/pictures/cat.jpg',
			previewURL: 'http://api.test/thumbnails/cat.webp',
			source: 'pictures'
		}
	],
	hydrus: null,
	...overrides
});
