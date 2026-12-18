import { error } from '@sveltejs/kit';
import type { ApiError as ApiErrorBody } from '@mimi/api-types';

/** A failed API request. `status` is the HTTP status, or 0 when the API couldn't be reached at all. */
export class ApiError extends Error {
	readonly status: number;
	/** Seconds, from the response's Retry-After header. */
	readonly retryAfter?: number;
	/** The API's `{ error, stack? }` body, when it sent one. */
	readonly body?: ApiErrorBody;

	constructor(
		status: number,
		message: string,
		options: { retryAfter?: number; body?: ApiErrorBody } = {}
	) {
		super(options.body?.error ?? message);
		this.name = 'ApiError';
		this.status = status;
		this.retryAfter = options.retryAfter;
		this.body = options.body;
	}
}

/**
 * Rethrows an error from a load function in a form SvelteKit understands: an ApiError becomes `error(status, message)`
 * (anything else thrown in a load would show as a generic 500). Use it in a load's `catch`.
 * - status 0 (API unreachable) becomes a 503.
 * - 401 becomes a bare 401: the root layout is already redirecting to /login, so the error page shows nothing for it.
 */
export function rethrowForLoad(e: unknown): never {
	if (e instanceof ApiError) {
		if (e.status === 0) error(503, e.message);
		if (e.status === 401) error(401, 'Signed out');
		// error() only accepts 400-599; anything else (an odd 3xx, say) is reported as a bad gateway
		error(e.status >= 400 && e.status <= 599 ? e.status : 502, e.message);
	}
	throw e;
}
