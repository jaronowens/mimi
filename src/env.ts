import { defineEnvVars } from '@sveltejs/kit/env';

// SvelteKit 3: every environment variable is declared (and validated) here.
// `public: true` makes it importable from `$app/env/public` (browser-safe);
// otherwise it would only be available from the server-only `$app/env/private`.
export const variables = defineEnvVars({
	PUBLIC_API_URL: {
		public: true,
		description: 'Base URL of the Express backend',
		schema: (value) => {
			if (!value) throw new Error('PUBLIC_API_URL is required (see .env.example)');
			return new URL(value).origin; // validates the URL and strips any trailing slash
		}
	}
});
