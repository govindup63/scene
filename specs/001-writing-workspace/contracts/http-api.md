# Contract: HTTP API

All routes are under `/api`. Bodies are JSON unless noted. Authentication is a session cookie set
by Better Auth. The web client and server are same-origin in production; in development Vite
proxies `/api` and `/collab` to the server.

## Errors

Every error response is `{ "error": { "code": string, "message": string } }`.

| Status | code | When |
|---|---|---|
| 400 | `invalid_request` | body or params fail validation |
| 401 | `unauthenticated` | no valid session, or the account is disabled |
| 403 | `forbidden` | member of the project, but the role does not allow the action; or not an admin |
| 404 | `not_found` | resource does not exist, or the caller is not a member of its project |
| 409 | `conflict` | duplicate character name; last owner; invitation already used |
| 413 | `file_too_large` | upload over the limit; body also has `maxBytes` |
| 507 | `storage_full` | the server's disk is full and an upload could not be written |

## Auth (Better Auth, mounted at `/api/auth/*`)

Standard Better Auth email and password routes: sign-up, sign-in, sign-out, get-session.
Sign-up in invite-only mode needs header `X-Scene-Invite: <invitation token>`; without a valid
one the response is 403 `forbidden`.

## Instance

| Method and path | Who | Request | Response |
|---|---|---|---|
| GET `/api/instance` | anyone | | `{ signupMode, hasUsers, maxUploadBytes }` |
| GET `/api/me` | signed in | | `{ user: { id, name, email, isAdmin } }` |
| GET `/api/admin/settings` | admin | | `{ signupMode, maxUploadBytes }` |
| PATCH `/api/admin/settings` | admin | `{ signupMode?, maxUploadBytes? }` | updated settings |
| GET `/api/admin/users` | admin | | `{ users: [{ id, name, email, isAdmin, disabled, createdAt }] }` |
| PATCH `/api/admin/users/:userId` | admin | `{ disabled?, isAdmin? }` | updated user. 409 if it would leave no enabled admin |
| POST `/api/admin/users/:userId/reset-link` | admin | | `{ url, expiresAt }` (url is `/reset/<token>`) |
| GET `/api/password-reset/:token` | anyone | | `{ email }` or 404 |
| POST `/api/password-reset/:token` | anyone | `{ newPassword }` | 204. Token is single use |

## Projects

`format` is one of `film`, `tv`, `stage`, `audio`. `role` is one of `owner`, `editor`, `viewer`.

| Method and path | Minimum role | Request | Response |
|---|---|---|---|
| GET `/api/projects` | signed in | | `{ projects: [{ id, name, format, role, updatedAt }] }` |
| POST `/api/projects` | signed in | `{ name, format }` | 201 `{ project }`; caller becomes owner; one board named "Desk" is created |
| GET `/api/projects/:id` | viewer | | `{ project: { id, name, format, createdAt, updatedAt }, role }` |
| PATCH `/api/projects/:id` | editor | `{ name?, format? }` | `{ project }` |
| DELETE `/api/projects/:id` | owner | `{ confirmName }` must equal the project name | 204 |
| GET `/api/projects/:id/archive` | owner | | `application/zip` (see below) |

Archive layout: `script.fountain`, `title-page.json`, `boards/<board name>.json` (items with text
flattened to strings), `characters.json`, `files/<fileId>-<original name>`.

## Members and invitations

| Method and path | Minimum role | Request | Response |
|---|---|---|---|
| GET `/api/projects/:id/members` | viewer | | `{ members: [{ userId, name, email, role }] }` |
| PATCH `/api/projects/:id/members/:userId` | owner | `{ role }` | `{ member }`. 409 `conflict` if it removes the last owner |
| DELETE `/api/projects/:id/members/:userId` | owner, or self | | 204. 409 if last owner |
| GET `/api/projects/:id/invitations` | owner | | `{ invitations: [{ id, email, role, expiresAt }] }` (pending only) |
| POST `/api/projects/:id/invitations` | owner | `{ email?, role }` (`editor` or `viewer`) | 201 `{ invitation, url }` (url is `/invite/<token>`, shown once) |
| DELETE `/api/projects/:id/invitations/:invitationId` | owner | | 204 |
| GET `/api/invitations/:token` | anyone | | `{ projectName, role, email }` or 404 if unknown, used, or expired |
| POST `/api/invitations/:token/accept` | signed in | | `{ projectId }`. 403 if `email` is set and differs from the caller's |

## Boards

| Method and path | Minimum role | Request | Response |
|---|---|---|---|
| GET `/api/projects/:id/boards` | viewer | | `{ boards: [{ id, name, position }] }` |
| POST `/api/projects/:id/boards` | editor | `{ name }` | 201 `{ board }` |
| PATCH `/api/boards/:boardId` | editor | `{ name?, position? }` | `{ board }` |
| DELETE `/api/boards/:boardId` | editor | | 204; also deletes the board document |

## Characters

| Method and path | Minimum role | Request | Response |
|---|---|---|---|
| GET `/api/projects/:id/characters` | viewer | | `{ characters: [{ id, name, boardId }] }` |
| POST `/api/projects/:id/characters` | editor | `{ name, boardId }` | 201 `{ character }`. 409 `conflict` on duplicate name |
| PATCH `/api/characters/:characterId` | editor | `{ name?, boardId? }` | `{ character }`. 409 on duplicate |
| DELETE `/api/characters/:characterId` | editor | | 204 |

## Files

| Method and path | Minimum role | Request | Response |
|---|---|---|---|
| POST `/api/projects/:id/files` | editor | `multipart/form-data`, field `file` | 201 `{ file: { id, name, mime, size, url } }` (url is `/api/files/<id>`) |
| GET `/api/files/:fileId` | viewer of its project | supports `Range` | file bytes with its mime type; `Content-Disposition: attachment` unless image or audio |

## Side effects other clients see

After any change to members, boards, or characters, and after project deletion, the server sends
a stateless real-time message to every open document of that project. See `realtime.md`.
