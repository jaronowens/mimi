import { describe, it, expect } from 'vitest';
import { safeNext, loginPath } from './next.ts';

describe('safeNext', () => {
	it('keeps a path on this site, with its query', () => {
		expect(safeNext('/rank')).toBe('/rank');
		expect(safeNext('/demo?page=2')).toBe('/demo?page=2');
	});

	it.each([
		null,
		undefined,
		'',
		'rank',
		'//evil.com',
		'/\\evil.com',
		'https://evil.com/x',
		'javascript:alert(1)'
	])('sends %j to /', (raw) => {
		expect(safeNext(raw)).toBe('/');
	});
});

describe('loginPath', () => {
	it('encodes the current path and query as next', () => {
		expect(loginPath({ pathname: '/demo', search: '?page=2' })).toBe(
			'/login?next=%2Fdemo%3Fpage%3D2'
		);
	});
});
