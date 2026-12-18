import type { MediaDetail, MediaPage, UserMediaChange, UserMediaData } from '@mimi/api-types';
import type { Client, Query } from './client.ts';

/* /media and /user/media. Grows with the feature pages that need it. */
export const mediaApi = (client: Client) => ({
	/** GET /media: one page of matches. See mimi-api's routes/media.ts for the query parameters. */
	listMedia: (query?: Query) => client.get<MediaPage>('/media', query),

	/** GET /media/:id: one item, mounted or not, with every file behind it. Takes ?include= and ?apps=. */
	getMedia: (id: number, query?: Query) => client.get<MediaDetail>(`/media/${id}`, query),

	/** PATCH /user/media: apply the current user's rating, reaction and counter changes; answers the updated rows. */
	updateUserMedia: (changes: UserMediaChange[]) =>
		client.patch<UserMediaData[]>('/user/media', changes)
});
