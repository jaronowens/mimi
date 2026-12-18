import type { LoginResponse, UserProfile } from '@mimi/api-types';
import type { Client } from './client.ts';

/* /user: the current user and logging in. Signing up and PIN changes come in a later spec. */
export const userApi = (client: Client) => ({
	/** GET /user: the current user (`default` in single-user mode). */
	getProfile: () => client.get<UserProfile>('/user'),
	/** POST /user/login. The PIN is a string of 4 to 8 digits; a wrong one rejects with a 401 ApiError. */
	login: (username: string, pin: string) =>
		client.post<LoginResponse>('/user/login', { username, pin })
});
