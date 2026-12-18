/* The ?next= return path on /login. */

/** `raw` if it is a path on this site (starts with `/` but not `//` or `/\`), otherwise `/`. */
export function safeNext(raw: string | null | undefined): string {
	if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
	return raw;
}

/** The login page's URL, returning to `url`'s path and query afterwards. */
export function loginPath(url: { pathname: string; search: string }): string {
	return `/login?next=${encodeURIComponent(url.pathname + url.search)}`;
}
