# Implementation Plan: Jira/Confluence Automation Learning Prototype

**Status**: Planning only; no implementation or live integration is authorized
by this document. The [constitution](./constitution.md) is draft pending
project-owner ratification.  
**Inputs**: [specification.md](./specification.md) and
[clarify.md](./clarify.md).

## 1. Technical Approach and Architecture

Build a local learning prototype with React 18 and Vite, Node.js and Express,
PostgreSQL 15 in Docker, and Docker Compose as required by the constitution.
The only Jira and Confluence behavior is simulated by backend adapters using
synthetic fixtures and temporary mock data. There are no real Jira or Confluence
connections, credentials, service URLs, or external integrations.

The flow is:

1. A mock-authenticated learner manually enters a synthetic issue ID.
2. Express validates the request and asks the mock Jira adapter for a fixture.
3. The backend creates an immutable, temporary preview snapshot with the
   predefined mock destination and returns its ID and read-only content.
4. The learner explicitly confirms that preview. The backend checks ownership,
   atomically claims one operation for it, and calls the mock Confluence
   adapter at most once.
5. The backend records minimal operation metadata and returns the status and,
   when known, a simulated page reference. The UI can inspect the operation.

Previewing does not create a page. Only the source summary field is used as the
title; missing values are marked, and no AI-generated text is used. This plan
does not claim production security, real-service reliability, or deployment
readiness.

## 2. Proposed Project Structure

This is a target layout, not a list of files created by this plan:

```text
frontend/
  src/                 React screens, components, and application API client
  tests/               UI and interaction tests
  Dockerfile
backend/
  src/
    api/               Express routes, validation, and error mapping
    auth/              Mock identity and authorization
    services/          Preview and operation workflows
    adapters/          Mock Jira and mock Confluence boundaries
    persistence/       Operation repository and database access
    fixtures/          Synthetic issue and mock-user fixtures
  migrations/          Versioned PostgreSQL migrations
  tests/               Unit and integration tests
  Dockerfile
spec/                  Constitution, specification, clarifications, and plan
compose.yaml           Local Docker Compose configuration
```

Keep unrelated existing projects untouched. Exact source filenames, package
versions beyond the stated stack, and test libraries can be selected during
implementation, following existing project conventions.

## 3. Frontend and Backend Responsibilities

**Frontend**

- Provide issue-ID input, a read-only preview with missing-field indicators,
  the predefined mock destination, confirm/cancel controls, and operation
  status. Show loading, failure, and uncertain states.
- Submit only the preview identifier on explicit confirmation; do not allow
  editing the reviewed snapshot or destination. Escape rendered content using
  React's normal text rendering.
- Use a local application API client and mock-user selection for the exercise;
  never carry real credentials or connect to Jira/Confluence.

**Backend**

- Validate inputs, resolve mock identities, authorize ownership, and provide
  the application API. Keep route handlers thin and business logic in services.
- Retrieve synthetic issues, maintain temporary immutable previews, coordinate
  simulated page creation, and persist minimal operation metadata.
- Return safe, accurate statuses and errors. Use parameterized database queries
  and avoid logging fixture content or credentials.

## 4. Mock Adapter Design

- **Mock Jira**: Look up a manually supplied ID in synthetic fixtures. Return
  only the fixture's issue summary, status, description, and synthetic source
  reference, with missing fields explicit. Provide test-controlled missing,
  inaccessible, and failure cases. It has no network client.
- **Mock Confluence**: Accept an immutable reviewed snapshot, the predefined
  mock destination, and operation ID. Create a temporary simulated page and
  associate it with the operation ID; return a synthetic page reference.
  Expose an evidence lookup by operation ID for simulated lost responses, and
  support test-controlled failure, rate-limit, and uncertain-outcome cases.
  It has no network client or publication capability.
- The mock page and evidence exist only in backend process memory. A restart
  can discard them; missing evidence must not be interpreted as proof that no
  page was created. These interfaces are for this exercise, not approved
  contracts for live services.

## 5. Data Model and Persistence

- **Synthetic issue fixtures** and **mock identities** are local synthetic
  data. An authorized preview is an immutable in-memory snapshot keyed by an
  opaque preview ID and associated with its mock owner and mock destination.
  It is unavailable after a backend restart; an unconfirmed lost preview must
  be recreated and explicitly reviewed and confirmed again.
- **Operation metadata** is stored in PostgreSQL: operation ID, preview ID,
  mock owner ID, status (`pending`, `succeeded`, `failed`, or `uncertain`),
  optional simulated page reference, and optional safe error category. Do not
  persist issue text, preview snapshots, mock page content, or secrets.
- Enforce a unique constraint on preview ID and use parameterized queries.
  Schema changes use versioned migrations. Local PostgreSQL storage may use a
  Docker volume for the synthetic operation metadata; this is not a production
  retention or backup policy. Never remove an existing volume as a setup step.
- The plan targets one backend process. Database uniqueness also protects the
  operation claim against concurrent requests, but in-memory previews and mock
  evidence are not shared across processes; multi-instance operation is out of
  scope.

## 6. Application API Approach

These are local application endpoints, not Jira or Confluence API endpoints.
All requests use the mock identity mechanism described below. Final JSON
validation and response contracts should be documented with the implementation.

| Endpoint | Request | Successful response |
|---|---|---|
| `POST /api/previews` | JSON `issueId`: nonempty string identifying a synthetic fixture. | `201` with `previewId`, read-only source fields, missing indicators, synthetic reference, and mock destination. |
| `POST /api/operations` | JSON `previewId`; the request represents explicit confirmation of that preview. | `201` for a new completed simulation or `202` for pending/uncertain work; an existing operation returns `200` with its existing status and reference if known. |
| `GET /api/operations/{operationId}` | Operation identifier in the path. | `200` with the authorized operation's status, safe error category if applicable, and simulated reference when known. |

Reject invalid input with `400`, missing or inaccessible mock resources with a
nondisclosing `404`, and unauthorized mock identities with `401` or `403` as
appropriate. Surface simulated rate limiting and unavailable dependencies with
appropriate non-success responses and a stable, safe error category. Never
return a success-shaped response for a failure; an uncertain result is
explicitly marked and does not imply page creation. Do not return stack traces,
secrets, or another user's data.

## 7. Mock Authentication and Authorization

Use an explicitly labeled local-only mock identity selector passed to the
backend on each application API request. The backend resolves it against a
fixed set of synthetic identities; missing or unknown identities are rejected.
The preview service binds the preview to the resolved owner, and operation
creation and lookup verify the same owner. Tests also use a different mock user
to exercise denial.

This mechanism is intentionally impersonable and is **not authentication for
real users**. Restrict the exercise to local use, use only synthetic data, and
do not expose it as a production service. No real account, permission, token,
or security policy is invented.

## 8. Errors, Duplicate Prevention, and Recovery

- Validate the preview and mock owner before claiming an operation. A missing
  title blocks confirmation; other missing source fields stay visibly marked.
- In one database transaction, insert a `pending` operation with a unique
  preview ID. Only the successful inserter may call the mock create operation.
  A competing request reads and returns the existing operation; it never
  creates another page. A different preview may be explicitly confirmed as a
  new operation, even if its title matches.
- Persist a succeeded status only after receiving a mock page reference. A
  definitive pre-creation failure records `failed`. A lost response or any
  outcome that cannot be established records `uncertain` when storage is
  available; do not automatically retry the write.
- Reconcile uncertainty only against the mock adapter's operation-ID evidence.
  If evidence confirms a page, record success and its reference. If evidence
  is unavailable, retain uncertainty and fail closed. Do not infer absence
  from a missing in-memory record after a restart.
- The single backend process marks unfinished pending operations uncertain on
  startup before accepting confirmation requests; it never replays their
  creation. If PostgreSQL is unavailable before the claim, do not call the
  mock. If persistence fails after a mock call, report an incomplete/uncertain
  outcome; after restart, a persisted pending claim remains non-replayable.
  An existing operation is looked up and authorized before requiring an
  in-memory preview, so a restart does not cause a duplicate.
- Surface simulated rate limits and failures without logging source content.
  A failed or uncertain operation is not silently retried; recovery of real
  external writes is outside scope.

## 9. Testing Strategy

Use isolated synthetic fixtures and mocked integrations. Tests must not
contact Jira, Confluence, or other external services.

- **Backend unit tests**: ID validation, missing fields, immutable snapshots,
  mock authorization, adapter error categories, and allowed status transitions.
- **Database/API integration tests**: versioned migrations, unique preview
  claims, concurrent confirmations, owner checks, response contracts, and
  database failure before and after the mock call. Use an isolated local
  PostgreSQL test database; do not reset or delete an existing database or
  volume without explicit approval.
- **Recovery tests**: lost mock response with evidence, absent evidence,
  restart with pending state, unavailable preview after restart, and repeat
  confirmation. Verify no second simulated page is created and no incomplete
  run is presented as successful.
- **Frontend tests**: manual input, read-only fields, missing title blocking
  confirmation, explicit confirm versus cancel, denied/error/loading states,
  and accurate operation status.
- **End-to-end mock exercise**: one valid synthetic issue to preview to one
  simulated page; also check unavailable inputs and unauthorized access.
  Verify no external service is contacted, no real credentials are used, and
  operational logs contain no source content or secrets.

Trace acceptance to SC-001 through SC-006 in the specification. Mock tests do
not verify real-service behavior, production access controls, or SLAs.

## 10. Local Development and Docker

- Compose the frontend, single backend process, and PostgreSQL 15 services for
  local development. Use local application networking only; adapters must
  have no configuration path for real Jira or Confluence endpoints.
- Supply any local database access settings through the environment rather
  than committed secrets. Use only disposable, locally generated development
  values; do not record actual credentials in documentation or fixtures.
- Apply versioned migrations before running backend integration tests or the
  application. Document setup, startup, test commands, safe shutdown, and
  limitations when implementation exists. Avoid destructive database or
  volume cleanup without explicit approval.
- Keep synthetic previews and mock pages temporary; only minimal synthetic
  operation metadata persists. Docker configuration is for local learning,
  not production deployment or security approval.

## 11. Implementation Phases and Dependencies

The sections above describe the target design; implementation proceeds in the
four phases below. Constitution ratification remains a project-owner
governance prerequisite, not a decision made by this plan. No phase authorizes
real services or production deployment.

### Phase 1: Backend setup

**Dependencies**: Learning scope in the specification and clarifications;
project-owner constitution ratification remains pending.

**Scope**:

- Establish Node.js and Express entry points, service boundaries, validation,
  and safe error handling without implementing the feature workflows yet.
- Set up PostgreSQL 15 in Docker, local Compose configuration, a versioned
  migration for minimal synthetic operation metadata, and parameterized access.
  Preserve existing data and volumes.
- Define the three local application endpoint contracts in section 6, including
  request and response shapes, mock authorization, and error categories.
- Establish mock identity resolution and owner-authorization checks, with
  synthetic identities only. Mock auth is not real security.

**Expected deliverables**: Backend and database skeletons, migration and
repository foundation, documented endpoint contracts, mock-auth foundation,
local setup instructions, and focused foundation checks.

**Milestone**: The local backend and migrated database can be started and the
contracts and mock-authorization boundaries can be checked without a real
Jira or Confluence connection.

### Phase 2: Frontend setup

**Dependencies**: Phase 1 endpoint and mock-identity contracts.

**Scope**:

- Set up React 18 and Vite with a local development and test entry point.
- Create the UI skeleton and routing or navigation for issue preview,
  confirmation, and operation status; use the simplest approach that supports
  the screens without treating a routing library as an approved requirement.
- Establish the local application API client against the Phase 1 contracts
  and provide mock identity handling. Do not connect it to external services.
- Provide basic navigation, screen structure, and loading/error placeholders;
  feature behavior is implemented in Phase 3.

**Expected deliverables**: Frontend skeleton, navigation and screen structure,
application API client, mock-identity integration boundary, local setup
instructions, and focused frontend checks.

**Milestone**: The frontend starts locally and navigates among the three
screen skeletons using the documented backend contracts.

### Phase 3: Feature implementation

**Dependencies**: Phases 1 and 2. Implement the features below one at a time,
with focused checks before proceeding; full cross-component verification is
performed in Phase 4.

#### Feature 1: Synthetic issue preview

**Dependencies**: Backend contracts, mock identity and authorization, frontend
screen and API client foundations.

**Scope and deliverables**: Synthetic issue fixtures and mock Jira adapter;
manual issue-ID lookup; an immutable, temporary preview snapshot; read-only
preview UI with the predefined mock destination.

**Acceptance criteria**:

- An authorized learner sees the available synthetic summary, status,
  description, and source reference; missing fields are marked and the source
  summary is the title when present.
- Invalid, unknown, or inaccessible IDs produce a safe error. Previewing,
  including a missing title, creates no simulated page.
- There is no AI summary, invented source content, editing, search, or real
  Jira request. Fixture changes do not silently change a reviewed snapshot.

**Milestone**: The preview workflow can be demonstrated independently with
synthetic fixtures and focused tests.

#### Feature 2: Confirm simulated page creation

**Dependencies**: Feature 1 preview and mock-authorization behavior; Phase 1
operation metadata and unique-claim foundation.

**Scope and deliverables**: Confirmation UI, mock Confluence adapter,
predefined mock destination, operation claim and persistence, and simulated
page reference. Implement the safe duplicate and uncertainty behavior in
section 8 as part of this feature.

**Acceptance criteria**:

- Only explicit confirmation of an authorized preview with a title creates a
  simulated page; canceling or viewing the preview creates none. The simulated
  page uses the reviewed snapshot and mock destination.
- Repeated or concurrent confirmation of one preview produces at most one
  simulated page and returns the existing operation. A separately confirmed
  new preview is a separate operation.
- Simulated failures and uncertain outcomes are surfaced accurately. No
  uncertain write is blindly retried, and no real Confluence page is created.

**Milestone**: One confirmed synthetic preview produces one mock page, with
focused checks for confirmation and duplicate prevention.

#### Feature 3: Operation status and recovery

**Dependencies**: Feature 2 operation records and mock outcome evidence.

**Scope and deliverables**: Authorized operation-status endpoint and UI,
pending/succeeded/failed/uncertain states, safe error categories, and
mock-evidence reconciliation and restart handling described in section 8.

**Acceptance criteria**:

- The owner can inspect each status and the simulated reference when known;
  an unauthorized mock user cannot access another user's operation.
- Failures and uncertain outcomes do not claim success. Reconciliation uses
  mock evidence only; unavailable evidence remains uncertain without a blind
  retry. Interrupted pending work is not replayed after restart.
- Only minimal synthetic operation metadata is persisted; preview and mock
  page content remain temporary.

**Milestone**: Each operation outcome is visible and mock recovery behavior
can be exercised independently.

### Phase 4: Integration and testing

**Dependencies**: Phases 1-3, including all three feature milestones.

**Scope**:

- Integrate frontend and backend through the local application API, backend
  operation storage through PostgreSQL, and both mock adapter boundaries.
- Run the unit, database/API integration, frontend, and mock end-to-end tests
  described in section 9 using isolated synthetic data.
- Validate error handling, owner isolation, concurrent duplicate prevention,
  rate-limit and lost-response simulations, database failures, restart and
  uncertain-operation recovery. Confirm logs and unauthorized responses do
  not expose protected content or secrets.
- Document local Compose setup, migrations, tests, and known mock-only
  limitations; report any failed or incomplete checks accurately.

**Expected deliverables**: An integrated local mock workflow, test results
covering SC-001 through SC-006, and development and recovery documentation.

**Milestone**: The approved learning workflow passes its applicable checks
end to end without contacting external services. Mock test success is not
evidence of production readiness or real-service behavior.

Production business scope, live integrations and credentials, real identity and
permissions, security and retention policies, performance targets, SLAs, and
deployment require separate project-owner decisions and are explicitly outside
this plan. Formal accessibility and browser support targets also remain open.
