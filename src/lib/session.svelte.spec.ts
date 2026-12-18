import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { LoginResponse, UserProfile } from '@mimi/api-types';
import { ApiError } from './api/errors.ts';
import {
	session,
	check,
	login,
	logout,
	markSignedOut,
	getToken,
	setToken,
	resetSession,
	setStarting,
	type SessionApi
} from './session.svelte.ts';

const defaultUser: UserProfile = { username: 'default', displayName: 'Default', hasPin: false };
const alice: UserProfile = { username: 'alice', displayName: 'Alice', hasPin: true };

/* A fake API: getProfile answers from a function of the stored token. */
function fakeApi(profile: (token: string | null) => UserProfile | ApiError): SessionApi & {
	user: { login: ReturnType<typeof vi.fn> };
} {
	return {
		user: {
			getProfile: vi.fn(async () => {
				const result = profile(getToken());
				if (result instanceof ApiError) throw result;
				return result;
			}),
			login: vi.fn(async (username: string, pin: string): Promise<LoginResponse> => {
				if (pin !== '1234')
					throw new ApiError(401, 'x', { body: { error: 'Invalid username or PIN' } });
				return { token: `token-${username}`, username, displayName: 'Alice' };
			})
		}
	};
}

const unauthorized = () => new ApiError(401, 'x', { body: { error: 'Invalid or expired token' } });
/* Multi-user mode: only alice's token works. */
const multiUser = fakeApi((token) => (token === 'token-alice' ? alice : unauthorized()));
/* Single-user mode: every request acts as default, whatever the token. */
const singleUser = fakeApi(() => defaultUser);

beforeEach(() => {
	localStorage.clear();
	resetSession();
});

describe('check', () => {
	it('200 with no token stored: single-user mode', async () => {
		await check(singleUser);
		expect(session.state).toEqual({ status: 'signedIn', mode: 'single', user: defaultUser });
	});

	it('200 with a token stored: multi-user mode', async () => {
		setToken('token-alice');
		await check(multiUser);
		expect(session.state).toEqual({ status: 'signedIn', mode: 'multi', user: alice });
	});

	it('401: signed out, and the bad token is cleared', async () => {
		setToken('expired');
		await check(multiUser);
		expect(session.state).toEqual({ status: 'signedOut' });
		expect(getToken()).toBeNull();
	});

	it('rethrows anything but a 401 (database starting or failed, API unreachable)', async () => {
		const failing = fakeApi(() => new ApiError(503, 'Database failed to initialize'));
		await expect(check(failing)).rejects.toMatchObject({ status: 503 });
		expect(session.state).toEqual({ status: 'unknown' });
	});
});

describe('login', () => {
	it('stores the token and signs in, in multi-user mode', async () => {
		await login(multiUser, 'alice', '1234');
		expect(getToken()).toBe('token-alice');
		expect(session.state).toEqual({ status: 'signedIn', mode: 'multi', user: alice });
	});

	it('rejects a wrong PIN without touching the session', async () => {
		await check(multiUser);
		await expect(login(multiUser, 'alice', '9999')).rejects.toMatchObject({
			status: 401,
			message: 'Invalid username or PIN'
		});
		expect(getToken()).toBeNull();
		expect(session.state).toEqual({ status: 'signedOut' });
	});
});

describe('logout', () => {
	it('multi-user mode: forgets the token and ends signed out', async () => {
		await login(multiUser, 'alice', '1234');
		await logout(multiUser);
		expect(getToken()).toBeNull();
		expect(session.state).toEqual({ status: 'signedOut' });
	});

	it('single-user mode with a leftover token: ends signed in as default, in single mode', async () => {
		setToken('from-another-database');
		await check(singleUser);
		expect(session.state).toMatchObject({ status: 'signedIn', mode: 'multi' });
		await logout(singleUser);
		expect(session.state).toEqual({ status: 'signedIn', mode: 'single', user: defaultUser });
	});
});

describe('markSignedOut', () => {
	it('clears the token and marks the session signed out', async () => {
		await login(multiUser, 'alice', '1234');
		markSignedOut();
		expect(getToken()).toBeNull();
		expect(session.state).toEqual({ status: 'signedOut' });
	});
});

describe('setStarting', () => {
	it('stays on while any request is still waiting', () => {
		setStarting(true);
		setStarting(true);
		setStarting(false);
		expect(session.starting).toBe(true);
		setStarting(false);
		expect(session.starting).toBe(false);
	});
});
