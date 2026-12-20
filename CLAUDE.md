This repository is a new SvelteKit app that was generated using `npx sv`. We will be building out the front-end to support the `mimi-api` project [here](../mimi-api/). You are welcome to read the README and any specs or code from that repository in order to check a problem or work out an implementation.

## Commands

- **Testing**: `npm test`
- **Type check**: `npm run check`
- **Formatting**: `npm run format` (Prettier, writes changes); `npm run lint` checks without writing
- **Running mimi-API**: `npm run api` (rebuilds the API, then starts it). While its database is still starting, routes that read it return `503` with `Retry-After: 5`.

## API Paths

Everything Mimi-API serves is under `/api` (mimi-api `specs/23-api-route-prefix`): routes, thumbnails, media files and loaned Hydrus files. `PUBLIC_API_URL` includes the prefix (`http://localhost:3000/api`), and the API client appends request paths to it, so code calls `api.get('/media')`, never `/api/media`.

## API Response Types

There is a devDependency, `@mimi/api-types`, which points to a list of all of Mimi-API's response types.

## Repository Proximity

Currently, `npm run api` and the `@mimi/api-types` dependency are reliant on the two mimi repositories sitting next to each other.

## Authentication

The live Mimi-API currently runs in single-user mode, but the front end should still handle multi-user mode.

**Single-user mode.** Every database starts with one user, `default`, which has no PIN. Until another user is created, no token is needed: every request acts as `default`, and any `Authorization` header is ignored.

**Multi-user mode.** The server switches to multi-user mode once a second user exists. Creating a second user (`POST /api/user`) is refused with `409` until `default` has a PIN (set with `PUT /api/user`), so `default` can still log in afterwards.

In multi-user mode, every API route needs an `Authorization: Bearer <token>` header, except these:

- `POST /api/user/login`, which returns a token
- `POST /api/user`, which registers a user. Registration is open to anyone who can reach the server, so it is only suitable for local use.
- `/api/status`, `/api/external`, and `GET /api/hydrus/files/:hash`
- static files: `/api/thumbnails` and the media directories (`/api/files/<directory>/...`). This matters because `<img>` and `<video>` can't send headers.

Tokens expire after 30 days, and there is no refresh: log in again. A missing, malformed, invalid or expired token gets `401` with `WWW-Authenticate: Bearer`.

## Hydrus Client API Key

`mimi-API` has a Hydrus integration and has its own Hydrus access key. The Mimi front-end isn't planned to get its own API key, but there is another key available for you if you need to connect and verify anything. It is in the root of this repository at `.env.local-hydrus.` In the Hydrus database, there is a file domain, `mimi-testing`, with some images and a few MP4s in it--you are free to use these however you need to verify anything.
