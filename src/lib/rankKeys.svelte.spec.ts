import { afterEach, describe, expect, it } from 'vitest';
import { keyAction } from './rank.ts';

/* keyAction's focus rule needs real elements, so it's tested here in the browser; rank.spec.ts covers the rest. */

const idle = { lightboxOpen: false, dialogOpen: false };
const pressOn = (target: Element) =>
	keyAction(
		{ key: 'ArrowLeft', repeat: false, ctrlKey: false, altKey: false, metaKey: false, target },
		idle
	);
const make = (html: string) => {
	document.body.insertAdjacentHTML('beforeend', html);
	return document.body.lastElementChild!;
};

afterEach(() => (document.body.innerHTML = ''));

describe('keyAction and focus', () => {
	it('leaves keys alone where they type or pick', () => {
		for (const html of [
			'<input>',
			'<input type="search">',
			'<input type="number">',
			'<textarea></textarea>',
			'<select></select>',
			'<div contenteditable="true"></div>'
		]) {
			expect(pressOn(make(html)), html).toBeNull();
		}
	});

	it('acts with focus on a checkbox, a button or the page', () => {
		for (const html of [
			'<input type="checkbox" role="switch">',
			'<button>Left wins</button>',
			'<div></div>',
			'<div contenteditable="false"></div>'
		]) {
			expect(pressOn(make(html)), html).toBe('left');
		}
	});
});
