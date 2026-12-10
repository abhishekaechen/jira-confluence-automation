# Backend scaffold

Requires Node.js 20 or later and npm. From this directory:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

The server listens on `127.0.0.1:3000` by default. Set the `PORT`
environment variable to use another port. Run `npm.cmd run dev` for automatic
restarts during development. Stop the server with Ctrl+C.

Tests live in `tests/` and use Node's built-in test runner. `npm.cmd test`
runs the isolated unit and server tests without a database. The separately
invoked `npm.cmd run test:db` requires the isolated test database described in
the [project README](../README.md).

The database pool is created explicitly with `createDatabasePool()` from
`src/persistence/database.js`; it does not connect on import or server startup.
Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in the process
environment. `POSTGRES_HOST` defaults to `127.0.0.1`, and `POSTGRES_PORT`
defaults to `5432`. The Node process does not load `.env` automatically.
Use only local synthetic settings and never log or commit credentials.

`createOperationRepository(pool)` exposes `createOperation(metadata)` and
`findById(operationId)`; a connected client can also be supplied. The metadata
fields are `operationId`, `previewId`, `mockOwnerId`, `status`, and optional
`simulatedPageReference` and `safeErrorCategory`. The three IDs and optional
page reference must be UUID v4 strings; they are normalized to lowercase on
insert and lookup. Status must be `pending`, `succeeded`, `failed`, or
`uncertain`. The optional error category must be `adapter_failure`,
`rate_limited`, or `uncertain_outcome`. Optional fields may also be null or
omitted. Unexpected fields are rejected.

These are learning-prototype conventions approved for this repository
boundary; the specifications do not define identifier formats or error
category values. UUID validation does not establish a value's origin or prove
it is not a secret: callers must supply only synthetic, non-secret identifiers,
never issue or page content, credentials, or tokens. Direct SQL bypasses this
repository validation. Existing non-UUID IDs cannot be looked up through the
repository, and uppercase IDs already stored directly are not normalized by
this change. No existing data is migrated or removed.

A missing lookup returns `null`. A preview-ID conflict throws
`DuplicatePreviewError`; other database failures throw `DatabaseError` with a
safe message and, for PostgreSQL-originated errors where available, a SQLSTATE.
Network errors are not reported as SQLSTATE. Errors do not include query
parameters or database error details. The caller owns pool shutdown via
`pool.end()`. No application routes, authentication, or Jira/Confluence
integrations are implemented.
