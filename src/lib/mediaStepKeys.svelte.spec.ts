import { describe, expect, it } from 'vitest';
import { stepKey } from './mediaStep.ts';

describe('stepKey', () => {
	const key = (key: string, extra: Partial<KeyboardEvent> = {}) =>
		stepKey({
			key,
			repeat: false,
			ctrlKey: false,
			altKey: false,
			metaKey: false,
			shiftKey: false,
			target: document.body,
			...extra
		});

	it('steps with the arrow keys', () => {
		expect(key('ArrowLeft')).toBe('prev');
		expect(key('ArrowRight')).toBe('next');
		expect(key('ArrowUp')).toBeNull();
	});

	it('ignores modifiers and held keys', () => {
		expect(key('ArrowRight', { repeat: true })).toBeNull();
		expect(key('ArrowRight', { altKey: true })).toBeNull();
		expect(key('ArrowRight', { shiftKey: true })).toBeNull();
	});

	it('leaves the keys to inputs and players', () => {
		expect(key('ArrowRight', { target: document.createElement('input') })).toBeNull();
		expect(key('ArrowRight', { target: document.createElement('video') })).toBeNull();
		const range = document.createElement('input');
		range.type = 'range';
		expect(key('ArrowRight', { target: range })).toBeNull();
		const box = document.createElement('input');
		box.type = 'checkbox';
		expect(key('ArrowRight', { target: box })).toBe('next');
	});
});
