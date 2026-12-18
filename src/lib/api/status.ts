import type { ServerStatus } from '@mimi/api-types';
import type { Client } from './client.ts';

/* GET /status: database startup state and background job progress. Open in both modes. */
export const statusApi = (client: Client) => ({
	getStatus: () => client.get<ServerStatus>('/status')
});
