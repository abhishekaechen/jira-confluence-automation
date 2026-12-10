# Backend scaffold

Requires Node.js 20 or later and npm. From this directory:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

The server listens on `0.0.0.0:3000` by default. Set the `PORT` environment variable to use another port. Run `npm.cmd run dev` for automatic restarts during development. Stop the server with Ctrl+C.

Tests live in `tests/` and use Node's built-in test runner. `npm.cmd test` runs the isolated unit and server tests without a database. The separately invoked `npm.cmd run test:db` requires the isolated test database described in the [project README](../README.md).

## Local mock identity

`src/identity/mock-identity.js` defines `MOCK_USER_ID_HEADER` (`X-Mock-User-Id`) and resolves its supplied value with `resolveMockIdentity(value)`. The fixed synthetic user IDs are `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa` and `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`. UUID input is case-insensitive; the returned, immutable user has a lowercase `id`. Missing, malformed, and unknown values throw `MockIdentityError` with code `INVALID_MOCK_IDENTITY`.

`requireMockOwnership(user, resource)` returns normally only when the known user owns the resource's `mockOwnerId`; missing, invalid, or mismatched data throws `MockOwnershipError` with code `MOCK_RESOURCE_NOT_FOUND`. These distinct errors let future HTTP integration map identity failures to 401 and ownership failures to the same 404 as a missing resource.

This is an explicitly impersonable local identity selector, **not authentication**. It is unsuitable for real authentication or production security. Use it only locally with synthetic data.

## API skeleton

The three documented API routes require a valid mock identity. The POST routes also require `application/json` and parse JSON bodies with a 100 KB limit. Errors use fixed JSON messages; oversized bodies receive 413 and unsupported body encodings receive 415. Identity is checked before content type and body parsing. Request-schema validation and feature behavior are not implemented.

All three routes are temporary development stubs: after the middleware accepts the request, they return 501 with category `internal_error` and a fixed not-implemented message. This placeholder response is not part of the T005 feature contract and will be replaced when those features are implemented.

The database pool is created explicitly with `createDatabasePool()` from `src/persistence/database.js`; it does not connect on import or server startup. Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in the process environment. `POSTGRES_HOST` defaults to `127.0.0.1`, and `POSTGRES_PORT` defaults to `5432`. The Node process does not load `.env` automatically. Use only local synthetic settings and never log or commit credentials.

`createOperationRepository(pool)` exposes `createOperation(metadata)` and `findById(operationId)`; a connected client can also be supplied. The metadata fields are `operationId`, `previewId`, `mockOwnerId`, `status`, and optional `simulatedPageReference` and `safeErrorCategory`. The three IDs and optional page reference must be UUID v4 strings; they are normalized to lowercase on insert and lookup. Status must be `pending`, `succeeded`, `failed`, or `uncertain`. The optional error category must be `adapter_failure`, `rate_limited`, or `uncertain_outcome`. Optional fields may also be null or omitted. Unexpected fields are rejected.

These are learning-prototype conventions approved for this repository boundary; the specifications do not define identifier formats or error category values. UUID validation does not establish a value's origin or prove it is not a secret: callers must supply only synthetic, non-secret identifiers, never issue or page content, credentials, or tokens. Direct SQL bypasses this repository validation. Existing non-UUID IDs cannot be looked up through the repository, and uppercase IDs already stored directly are not normalized by this change. No existing data is migrated or removed.

A missing lookup returns `null`. A preview-ID conflict throws `DuplicatePreviewError`; other database failures throw `DatabaseError` with a safe message and, for PostgreSQL-originated errors where available, a SQLSTATE. Network errors are not reported as SQLSTATE. Errors do not include query parameters or database error details. The caller owns pool shutdown via `pool.end()`. No feature implementations, real authentication, or Jira/Confluence integrations are implemented.

## T008 backend verification record

The Phase 1 backend foundation was checked using isolated local resources and synthetic test data.

| Check | Result |
|---|---|
| Docker Compose configuration | Passed |
| Isolated PostgreSQL 15 startup and health check | Passed |
| Operation metadata migration | Passed |
| Database schema and constraints inspection | Passed |
| Repository integration test (`npm.cmd run test:db`) | Passed – 1/1 |
| Backend automated tests (`npm.cmd test`) | Passed – 22/22 |
| Express backend startup on port 3001 | Passed |
| Root route safe 404 response | Passed |
| Missing mock identity | Passed – 401 response |
| Valid mock identity reaches API route | Passed – expected temporary 501 response |

### Verification limitations

- The API routes remain temporary 501 placeholders. Preview creation, operation confirmation, and operation lookup workflows are not implemented.
- The 501 response confirms that a valid mock identity passes the middleware and reaches the route; it does not verify the completed T005 feature contract.
- Mock identity is a local learning mechanism, not real authentication.
- No Jira or Confluence external service calls were made.
- The isolated T008 database was stopped without removing its volume. Existing database data and volumes were preserved.
- No production deployment or live integration was performed.

**Milestone outcome:** The backend and database foundations have passed the recorded Phase 1 setup checks and are ready for progression to Phase 2 frontend setup. Feature-level API behavior remains pending implementation.