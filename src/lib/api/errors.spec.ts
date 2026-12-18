import { describe, it, expect } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { ApiError, rethrowForLoad } from './errors.ts';

const thrown = (e: unknown): unknown => {
	try {
		rethrowForLoad(e);
	} catch (caught) {
		return caught;
	}
	throw new Error('rethrowForLoad returned');
};

describe('rethrowForLoad', () => {
	it('turns an ApiError into an HttpError with its status and message', () => {
		const err = thrown(new ApiError(404, 'x', { body: { error: 'No such media' } }));
		expect(isHttpError(err, 404)).toBe(true);
		expect((err as { body: App.Error }).body.message).toBe('No such media');
	});

	it('reports an unreachable API (status 0) as a 503', () => {
		const err = thrown(new ApiError(0, "The API isn't reachable at http://api.test"));
		expect(isHttpError(err, 503)).toBe(true);
		expect((err as { body: App.Error }).body.message).toContain('http://api.test');
	});

	it('turns a 401 into a bare "Signed out" 401', () => {
		const err = thrown(new ApiError(401, 'x', { body: { error: 'Invalid or expired token' } }));
		expect(isHttpError(err, 401)).toBe(true);
		expect((err as { body: App.Error }).body.message).toBe('Signed out');
	});

	it('maps a status outside 400-599 to 502', () => {
		expect(isHttpError(thrown(new ApiError(302, 'moved')), 502)).toBe(true);
	});

	it('rethrows anything else unchanged', () => {
		const original = new RangeError('boom');
		expect(thrown(original)).toBe(original);
	});
});
