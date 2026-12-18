import type { MediaPage } from '@mimi/api-types';
import type { Client, Query } from './client.ts';

/* /media. Grows with the feature pages that need it. */
export const mediaApi = (client: Client) => ({
	/** GET /media: one page of matches. See mimi-api's routes/media.ts for the query parameters. */
	listMedia: (query?: Query) => client.get<MediaPage>('/media', query)
});
