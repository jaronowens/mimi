import { describe, it, expect } from 'vitest';
import { escapeHTML } from './html.ts';

describe('escapeHTML', () => {
	it('escapes the five HTML-special characters', () => {
		expect(escapeHTML(`<a href="x">Tom & Jerry's</a>`)).toBe(
			'&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;'
		);
	});

	it('leaves plain text unchanged', () => {
		expect(escapeHTML('cat picture (1).jpg')).toBe('cat picture (1).jpg');
	});
});
