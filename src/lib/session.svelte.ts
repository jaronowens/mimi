import type { LoginResponse, UserProfile } from '@mimi/api-types';
import { ApiError } from './api/errors.ts';

/* Who the app is acting as. The server decides the mode: GET /user answering 200 with no token stored means
   single-user mode, 200 with a token means multi-user mode, and 401 means signed out (see specs/01-api-client).
   This module holds state only; it never navigates. The root layout does the redirects. */

export type SessionState =
	| { status: 'unknown' } // before the startup check
	| { status: 'signedIn'; mode: 'single' | 'multi'; user: UserProfile }
	| { status: 'signedOut' };

export const session = $state<{ state: SessionState; starting: boolean }>({
	state: { status: 'unknown' },
	/** True while a request is waiting out a 503 because the database is starting. */
	starting: false
});

/* The part of the API the session needs. Passed in, so the session doesn't import api/index.ts (which imports it). */
export interface SessionApi {
	user: {
		getProfile(): Promise<UserProfile>;
		login(username: string, pin: string): Promise<LoginResponse>;
	};
}

const TOKEN_KEY = 'mimi.token';

export function getToken(): string | null {
	try {
		return localStorage.getItem(TOKEN_KEY);
	} catch {
		return null; // storage unavailable
	}
}

export function setToken(token: string): void {
	localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
	try {
		localStorage.removeItem(TOKEN_KEY);
	} catch {
		// storage unavailable: nothing stored to clear
	}
}

/** A 401 lost the session: forget the token. The root layout sees `signedOut` and redirects to /login. */
export function markSignedOut(): void {
	clearToken();
	session.state = { status: 'signedOut' };
}

/**
 * Shows or hides the "Database is starting…" notice. The notice is a static element in app.html rather than part of
 * the layout, because the startup check runs before the layout has rendered.
 */
export function setStarting(starting: boolean): void {
	// Several requests can wait at once (page loads run alongside the startup check); the client calls true and then
	// false exactly once per waiting request, so count them and show the notice while any is waiting.
	waiting = Math.max(0, waiting + (starting ? 1 : -1));
	session.starting = waiting > 0;
	if (typeof document !== 'undefined') {
		const notice = document.getElementById('mimi-starting');
		if (notice) notice.hidden = !session.starting;
	}
}

let waiting = 0;

/** The startup check: GET /user with whatever token is stored. Errors other than 401 (503, unreachable) are rethrown. */
export async function check(api: SessionApi): Promise<void> {
	const hadToken = getToken() !== null;
	try {
		const user = await api.user.getProfile();
		session.state = { status: 'signedIn', mode: hadToken ? 'multi' : 'single', user };
	} catch (e) {
		if (e instanceof ApiError && e.status === 401) {
			markSignedOut();
			return;
		}
		throw e;
	}
}

/** Logs in and stores the token, then re-checks to fill in the profile and mode. A wrong PIN rejects with a 401. */
export async function login(api: SessionApi, username: string, pin: string): Promise<void> {
	const { token } = await api.user.login(username, pin);
	setToken(token);
	await check(api);
}

/**
 * Forgets the token and re-checks. In multi-user mode that leaves the session signed out; in single-user mode (including
 * a leftover token from another database) it signs straight back in as `default`.
 */
export async function logout(api: SessionApi): Promise<void> {
	clearToken();
	session.state = { status: 'unknown' };
	await check(api);
}

/** For tests: back to a fresh session. */
export function resetSession(): void {
	clearToken();
	session.state = { status: 'unknown' };
	waiting = 1;
	setStarting(false);
}
