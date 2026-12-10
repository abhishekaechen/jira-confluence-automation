# Feature Specification: Jira/Confluence Automation

**Status**: Learning-prototype scope agreed for this exercise; the
[constitution](./constitution.md) remains draft pending project-owner
ratification. This is not an approved production system.

## Purpose and Scope

Demonstrate a small, mock-only workflow: a learner manually enters a synthetic
Jira issue ID, reviews its available fields, and explicitly confirms a simulated
page creation in a predefined mock Confluence destination. No Jira or
Confluence service is contacted and nothing is published.

The workflow, acceptance criteria, and mock behaviors below apply only to this
learning exercise. They do not establish production business requirements,
permissions, policies, or deployment approval.

### Users

- **Learner**: uses a mock identity to preview a synthetic issue, confirm a
  simulated creation, and inspect their mock operations.
- **Unauthorized mock user**: exercises denied-access behavior in tests.

Mock authentication and authorization are demonstrations, not security
controls suitable for real users or confidential data.

## User Scenarios and Testing

### User Story 1 - Preview a Synthetic Issue (P1)

As a learner, I want to enter an issue ID and inspect its source fields before
creating anything.

**Independent test**: Request a preview for a synthetic issue using the mock
Jira adapter; verify the fields and that no simulated page is created.

**Acceptance scenarios**:

1. **Given** a mock-authorized learner and an existing synthetic issue, **when**
   they enter its ID, **then** the read-only preview shows its available issue
   summary field, status, description, and synthetic issue reference.
2. **Given** a missing field, **when** the preview is displayed, **then** it is
   labeled missing; the system neither invents its value nor generates an AI
   summary.
3. **Given** an invalid, missing, or inaccessible issue ID, **when** the
   learner requests a preview, **then** an appropriate safe error is shown and
   no simulated page is created.

### User Story 2 - Confirm Simulated Page Creation (P1)

As a learner, I want to confirm a read-only preview before a mock page is
created, so that I can observe the confirmation boundary.

**Independent test**: Confirm a synthetic preview using the mock Confluence
adapter and inspect its simulated result.

**Acceptance scenarios**:

1. **Given** an authorized learner and a valid preview, **when** the learner
   explicitly confirms, **then** one simulated page containing the reviewed
   fields and synthetic issue reference is created at the predefined mock
   destination; no real service is contacted.
2. **Given** a preview without confirmation, **when** it is viewed or
   dismissed, **then** no page is simulated.
3. **Given** the same preview is confirmed repeatedly or concurrently,
   **when** requests are processed, **then** they refer to one operation and
   produce at most one simulated page.
4. **Given** a simulated creation outcome is uncertain, **when** the operation
   is inspected or repeated, **then** it remains uncertain and no new page is
   created until the mock outcome is reconciled.

### User Story 3 - Inspect Mock Operation Status (P2)

As a learner, I want to inspect a mock operation's outcome, so that I can
distinguish success from failure or uncertainty.

**Independent test**: Inject synthetic pending, succeeded, failed, and
uncertain outcomes and inspect them without external services.

**Acceptance scenarios**:

1. **Given** a succeeded operation, **when** its authorized learner inspects
   it, **then** its status and simulated page reference are shown.
2. **Given** a failed or uncertain operation, **when** it is inspected,
   **then** its actual status and safe guidance are shown without claiming
   success.
3. **Given** an unauthorized mock user, **when** they request another user's
   operation or preview, **then** access is denied without returning its data.

### Edge Cases

- Unknown, empty, malformed, or inaccessible synthetic issue IDs produce a
  safe error; no search or empty search-results flow is in scope.
- Missing source fields are marked missing. The sample supports plain-text
  synthetic fields; attachments, rich-content conversion, and large-content
  policies are outside this exercise.
- A preview is an immutable, read-only snapshot of the synthetic fields and
  mock destination shown to the learner. Later fixture changes do not silently
  alter that preview; the learner may request a new preview.
- Different previews may intentionally produce separate mock pages with the
  same title; repeated confirmations of one preview are not separate requests.
- An unavailable preview or mock destination prevents creation and is reported
  accurately; no substitute destination or content is guessed.
- A simulated adapter failure or rate limit is surfaced. There is no automatic
  write retry. A lost simulated response is uncertain until reconciled against
  the mock's recorded outcome; if that evidence is unavailable, it stays
  uncertain and fails closed.
- A mock crash or interruption during creation must not be reported as
  success. If the outcome cannot be established, retain or surface uncertainty
  and do not create another page for that operation.

## Use Cases

| Use case | Learning flow | Outcome |
|---|---|---|
| Preview | Enter an ID for a synthetic issue and request its read-only fields. | Preview or safe error; no page write. |
| Confirm | Explicitly confirm the reviewed snapshot and predefined mock destination. | One simulated page or an accurate failed/uncertain result. |
| Inspect | Open a mock operation as its authorized learner. | Status and simulated page reference when known. |

## Requirements

### Functional Requirements

- **FR-001**: Accept a manually entered synthetic issue ID and retrieve only
  fixture data through a mock Jira interface; no real Jira request is allowed.
- **FR-002**: Display available issue summary, status, description, and
  synthetic source reference read-only. Mark missing values; do not generate
  AI summaries or invent content. Use the source summary field as the mock
  page title when available, otherwise visibly mark the title missing.
- **FR-003**: Require explicit user confirmation of the displayed preview and
  predefined mock destination before simulated page creation. A preview with a
  missing title cannot be confirmed; other missing fields remain marked.
- **FR-004**: Create only a simulated page in the predefined mock destination
  using the reviewed snapshot; do not connect to, write to, or publish in a
  real Confluence instance.
- **FR-005**: Record minimal synthetic operation metadata: operation ID,
  preview ID, mock owner ID, status, simulated page reference when known, and a
  safe error category when applicable. Authorized learners can inspect status.
- **FR-006**: Treat confirmation of the same preview as the same operation,
  including concurrent confirmations; return its existing outcome or status
  rather than creating another simulated page. A new preview is a separate
  operation only when the learner explicitly confirms it.
- **FR-007**: Use mock authentication and authorization for preview,
  confirmation, and operation access. Deny unauthorized requests without
  disclosing another mock user's preview or operation.
- **FR-008**: Surface invalid input, simulated access failures, service
  failures, rate limits, and uncertain outcomes accurately; do not expose
  secrets or claim a simulated page was created without evidence.
- **FR-009**: Use synthetic fixtures and a predefined mock destination only.
  Do not configure or use real credentials, service URLs, or external
  integrations.
- **FR-010**: Model pending, succeeded, failed, and uncertain states. Reconcile
  uncertain outcomes only with evidence from the mock; never blindly retry
  simulated writes. Do not equate this mock behavior with live-service
  idempotency or recovery guarantees.

### Non-Functional Requirements

- **NFR-001 Security and privacy**: Use synthetic data only. Follow the
  constitution's applicable secret, authorization, logging, parameterized
  query, and data-protection constraints. Do not treat mock auth as production
  security or expose sensitive content or secrets in logs.
- **NFR-002 Reliability**: Make simulated outcomes accurate; demonstrate
  duplicate prevention for repeated and concurrent confirmations. Do not
  automatically retry uncertain writes.
- **NFR-003 Testing**: Use isolated, repeatable unit and integration tests with
  synthetic data, mock external services, and no real credentials.
- **NFR-004 Usability**: Show loading, preview, success, failure, and uncertain
  states clearly. Formal accessibility and browser support targets are deferred.
- **NFR-005 Maintainability**: Document local setup, mock behavior, migrations,
  testing, and known limitations; keep specifications and code consistent.
- **NFR-006 Data**: Persist only the minimal synthetic operation metadata
  listed in FR-005. Reviewed synthetic content is held temporarily for the
  preview and mock operation; no production retention policy is implied.
- **NFR-007 Performance**: No performance, availability, or operational SLA
  targets are set for this learning prototype.

## Key Entities and Data Model

This is a conceptual model, not an implementation schema.

| Entity | Learning-prototype attributes | Relationship |
|---|---|---|
| Mock user | Synthetic identifier and mock authorization | Owns previews and operations. |
| Synthetic issue | Fixture ID, source fields, and synthetic reference | Source for a read-only preview. |
| Preview | ID, mock owner, immutable synthetic field snapshot, mock destination | One preview maps to at most one operation. |
| Mock operation | Operation ID, preview ID, owner, status, simulated page reference, safe error category | Tracks one confirmed preview. |
| Mock page | Synthetic reference and reviewed content | Created only in the simulated destination. |

Preview and page content are synthetic and temporary; persisted operation
records contain only the minimal metadata in FR-005. State storage and
cross-process concurrency details belong in a later technical plan.

## Success Criteria

- **SC-001**: A valid synthetic issue preview shows its available fields,
  identifies missing values, and creates zero simulated pages.
- **SC-002**: One explicitly confirmed valid preview creates exactly one
  simulated page with the reviewed content and a synthetic source reference.
- **SC-003**: Repeated and concurrent confirmations for one preview create no
  additional simulated pages; uncertain outcomes are not blindly retried.
- **SC-004**: Tests distinguish pending, succeeded, failed, and uncertain
  operations and reject unauthorized access without returning protected data.
- **SC-005**: Tests use mocks and synthetic data; authorized previews may
  display their synthetic source fields, while unauthorized responses and
  logs do not disclose protected content or credentials.
- **SC-006**: Tests exercise simulated failure, rate limiting, lost response,
  and interruption without a success-shaped result or a blind duplicate write.

## UI Screens

1. **Issue selection and preview**: Manual issue ID input, read-only synthetic
   fields, missing indicators, mock destination, and loading/error states.
2. **Confirmation**: Review of the exact snapshot and mock destination, an
   explicit simulated-create action, and a cancel action.
3. **Operation result**: Pending, success, failure, or uncertain status and a
   simulated page reference when known.

## Proposed Application API Endpoints

These are illustrative application interfaces, not Jira or Confluence
endpoints; detailed payloads, validation, status codes, and error formats are
defined in the [local API contracts](./api-contracts.md).

| Method and path | Purpose |
|---|---|
| `POST /api/previews` | Validate a manually entered synthetic issue ID and return an authorized read-only preview. |
| `POST /api/operations` | Explicitly confirm an authorized preview, using its identity to prevent duplicate simulated creation. |
| `GET /api/operations/{operationId}` | Return an authorized mock operation's status and known simulated page reference. |

## Technology Constraints

The constitution specifies React 18 and Vite, Node.js and Express,
PostgreSQL 15 running locally through Docker, and Docker Compose for local
infrastructure. The application remains separate from unrelated projects.
Detailed implementation, runtime versions, and schema design belong in a
later plan and do not change these constraints.

## Out of Scope and Remaining Approvals

- Real Jira/Confluence connections, publishing, credentials, permissions, and
  production authentication or authorization.
- Production deployment, data classification and retention policy, encryption
  settings, performance targets, availability, and operational SLAs.
- Search, bulk processing, scheduled synchronization, editing pages, changing
  Jira issues, AI summaries, rich-content conversion, and attachments.

Project-owner ratification of the constitution remains open. Any production
business requirements, real integration, security and data-handling policies,
accessibility/support targets, deployment design, and live-test approvals
require separate owner decisions. Mock behavior is not evidence that these
production decisions have been made or controls verified.
