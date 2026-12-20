import { defineEnvVars } from '@sveltejs/kit/env';

// SvelteKit 3: every environment variable is declared (and validated) here.
// `public: true` makes it importable from `$app/env/public` (browser-safe);
// otherwise it would only be available from the server-only `$app/env/private`.
export const variables = defineEnvVars({
	PUBLIC_API_URL: {
		public: true,
		description: "Base URL of the Express backend's API, path included (http://localhost:3000/api)",
		schema: (value) => {
			if (!value) throw new Error('PUBLIC_API_URL is required (see .env.example)');
			// Validates the URL and keeps its path, since the API lives under /api (mimi-api specs/23-api-route-prefix).
			// The query, the hash and any trailing slash are dropped.
			const url = new URL(value);
			return (url.origin + url.pathname).replace(/\/+$/, '');
		}
	}
});
