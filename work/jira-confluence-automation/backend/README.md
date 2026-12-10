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

`requireMockOwnership(user, resource)` returns normally only when the known user owns the resource's `mockOwnerId`; missing, invalid, or mismatched data throws `MockOwnershipError` with code `MOCK_RESOURCE_NOT_FOUND`. The HTTP middleware maps identity failures to 401 and ownership failures to the same nondisclosing 404 as a missing resource.

This is an explicitly impersonable local identity selector, **not authentication**. It is unsuitable for real authentication or production security. Use it only locally with synthetic data.

## Synthetic issue fixtures

`src/fixtures/issues.js` contains fixed, synthetic fixtures for the mock Jira
workflow. Fixture IDs use the canonical `DEMO-<number>` form. The network-free
`src/adapters/mock-jira-adapter.js` trims supplied IDs before exact-key lookup,
as specified by the local API contract. It does not impose a length or
fixture-specific format restriction. Every source reference uses
`mock-jira:<fixture-id>` (for example, `mock-jira:DEMO-42`), not a live URL.

| Fixture ID | Summary | Status | Description | Access |
|---|---|---|---|---|
| `DEMO-42` | `Synthetic deployment readiness check` | `In Progress` | `Synthetic fixture description for local preview tests.` | Accessible |
| `DEMO-43` | `Synthetic dependency review` | Missing (`null`) | Missing (`null`) | Accessible |
| `DEMO-44` | Missing (`null`) | `Open` | `Synthetic issue fixture with no summary.` | Accessible |
| `DEMO-45` | `Synthetic restricted review` | `Open` | `Synthetic fixture reserved for access-denial tests.` | Inaccessible |

`DEMO-404` is intentionally not present and represents an unknown ID.
`isAccessible` is fixture-only metadata and is not a source field or an API
response field. The adapter returns only the fixture's
issue ID, summary, status, description, and source reference; `null` values
remain missing. Invalid IDs raise a safe `invalid_request` lookup error.
Unknown and inaccessible IDs raise the same safe `not_found` outcome. The
adapter uses fixture data only and makes no Jira request.

## Temporary preview snapshots

`src/previews/preview-service.js` keeps snapshots in a process-local `Map`.
Each `createPreview` call creates a new UUIDv4 and stores the validated mock
owner ID, a copied immutable snapshot of the adapter's source fields, ordered
missing-field names, and the fixed destination `mock-destination` /
`Mock Confluence destination`. The service does not use PostgreSQL, store issue
descriptions outside memory, or create mock pages; snapshots disappear when
the process stops.

The internal snapshot retains `summary`; the contract response maps only that
source value to `issue.title`. A missing summary remains `null`, is listed as
`title` in `missingFields`, and sets internal `isConfirmable` to `false`.
`getOwnedPreview` checks the mock owner and returns the internal record for
service use; API responses must use the contract-shaped object returned by
`createPreview`, which omits owner and confirmability metadata.

## Mock Confluence adapter and evidence

`src/adapters/mock-confluence-adapter.js` accepts an internal reviewed preview
snapshot, the bound mock destination, and a UUIDv4 operation ID. It creates a
frozen in-memory page record containing a copy of the exact source fields and
missing-field markers, and returns a synthetic UUIDv4 page reference. Page and
evidence records are held in adapter-instance `Map`s only; the adapter does
not import or use the PostgreSQL repository.

`getEvidenceByOperationId(operationId)` returns the recorded operation ID and
page reference, or `null` when evidence is absent. The adapter rejects
destinations other than the shared `mock-destination` /
`Mock Confluence destination` value. Reusing an operation ID with the same
snapshot does not create another page; a different snapshot cannot reuse that
ID.

The adapter factory accepts an injected `outcomeForOperation` selector for
tests: `success`, `definitive_failure`, `rate_limit`, `lost_response`, and
`missing_evidence`. Definitive failures and rate limits create no page. A lost
response records both page and evidence before raising an uncertain outcome;
the missing-evidence case simulates a page without a recoverable evidence
record. Repeated calls preserve the original outcome and never duplicate a
page. These behaviors are local simulations only; the adapter has no
Confluence client, credentials, URL, network request, or publishing path.

Run its focused tests with `node --test tests/mock-confluence-adapter.test.js`
from this directory. The confirmation service invokes it only after an atomic
PostgreSQL operation claim. The implemented operation-status API is
owner-authorized and exposes metadata only; see API behavior below.

## API behavior and startup

The three documented API routes require a valid mock identity. The POST routes also require `application/json` and parse JSON bodies with a 100 KB limit. Errors use fixed JSON messages; oversized bodies receive 413 and unsupported body encodings receive 415. Identity is checked before content type and body parsing.

`POST /api/previews` strictly validates its JSON request, looks up only local synthetic fixtures, and returns the owner-bound in-memory preview in the contract shape. It does not create a page. `POST /api/operations` strictly accepts only a UUIDv4 `previewId`, checks the mock owner and preview, and connects to the confirmation service. It returns the contract's success, repeat, pending, failure, uncertainty, and safe error responses. `GET /api/operations/{operationId}` validates a UUIDv4 ID, checks the fixed mock identity against the stored owner, and returns operation metadata only; missing and unowned operations share the same safe 404. The GET is read-only and does not retry or reconcile. Response shapes and status codes follow [the API contract](../../../spec/api-contracts.md).

At server startup, `src/server.js` creates the PostgreSQL pool, repository, and network-free mock adapter, then converts unfinished pending operations to uncertain before opening the HTTP listener. Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in the process environment. `POSTGRES_HOST` defaults to `127.0.0.1`, and `POSTGRES_PORT` defaults to `5432`. The Node process does not load `.env` automatically. Use only local synthetic settings and never log or commit credentials.

The server is designed for one local backend process. Preview snapshots,
simulated pages, and evidence live in process-local memory and disappear when
that process stops; PostgreSQL retains operation metadata only. Do not treat
this in-memory adapter setup as a multi-instance deployment.

`createOperationRepository(pool)` exposes atomic `claimOperation`, lookup by preview or operation ID, pending outcome completion, and startup recovery in addition to metadata creation. The metadata fields are `operationId`, `previewId`, `mockOwnerId`, `status`, and optional `simulatedPageReference` and `safeErrorCategory`. The three IDs and optional page reference must be UUID v4 strings; they are normalized to lowercase on insert and lookup. Status must be `pending`, `succeeded`, `failed`, or `uncertain`. The optional error category must be `adapter_failure`, `rate_limited`, or `uncertain_outcome`. Optional fields may also be null or omitted. Unexpected fields are rejected.

These are learning-prototype conventions approved for this repository boundary; the specifications do not define identifier formats or error category values. UUID validation does not establish a value's origin or prove it is not a secret: callers must supply only synthetic, non-secret identifiers, never issue or page content, credentials, or tokens. Direct SQL bypasses this repository validation. Existing non-UUID IDs cannot be looked up through the repository, and uppercase IDs already stored directly are not normalized by this change. No existing data is migrated or removed.

A missing lookup returns `null`. A preview-ID conflict throws `DuplicatePreviewError`; other database failures throw `DatabaseError` with a safe message and, for PostgreSQL-originated errors where available, a SQLSTATE. Network errors are not reported as SQLSTATE. Errors do not include query parameters or database error details. The server closes its pool when its listener closes. The React confirmation UI submits explicit confirmations and displays validated outcomes; the Operation Status screen performs an owner-authorized metadata lookup and displays only known references. When a new confirmation is persisted as uncertain, the runtime confirmation
flow checks mock evidence keyed by operation ID before responding. Matching
evidence records success with its synthetic page reference; absent or invalid
evidence leaves the operation uncertain without a page reference. Repeating
an existing uncertain operation returns its stored state without replaying
creation or checking evidence again, and the GET status route remains
read-only. Thus, evidence that becomes available only later may not reconcile
without another approved runtime path. Real authentication and external
Jira/Confluence integrations are out of scope.

The confirmation API is covered by `node --test tests/operation-api.test.js`. The backend suite remains database-independent; run `npm.cmd run test:db` separately with the dedicated isolated test database described in the [project README](../README.md).

## T008 backend verification record (historical)

This table records the IP-00 foundation baseline only. Its temporary 501 route
responses describe the implementation at that milestone and are not the
current behavior of the preview, confirmation, or operation-status endpoints
documented above.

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

- At the T008 checkpoint, the API routes were temporary 501 placeholders; later implementation and verification are documented above.
- The historical 501 response confirmed that a valid mock identity passed the middleware and reached the route at that checkpoint; it did not verify the then-unimplemented T005 feature contract.
- Mock identity is a local learning mechanism, not real authentication.
- No Jira or Confluence external service calls were made.
- The isolated T008 database was stopped without removing its volume. Existing database data and volumes were preserved.
- No production deployment or live integration was performed.

**Milestone outcome at T008:** The backend and database foundations passed the recorded Phase 1 setup checks and were ready for progression to Phase 2 frontend setup. Feature-level API behavior was pending at that historical checkpoint.