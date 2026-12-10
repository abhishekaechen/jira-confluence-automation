# Implementation Plan: Remaining Jira/Confluence Automation Requirements

**Status:** Implementation plan carried out through IP-17; current evidence and
remaining verification limits are recorded below. This does not authorize live
integration.
**Scope:** Complete the in-scope, mock-only learning workflow in
`work/jira-confluence-automation/`. The source of truth is
[specification.md](./specification.md) and
[api-contracts.md](./api-contracts.md); [tasks.md](./tasks.md) supplies current
task status and traceability.
**Environment:** Synthetic fixtures, fixed mock identities, temporary in-memory
previews/pages/evidence, and local PostgreSQL only. Never add real Jira or
Confluence clients, credentials, service URLs, or publication.

## 1. Current baseline

- The local application implements the synthetic preview, explicit
  confirmation, and authorized operation-status workflows. All three API
  endpoints follow the local contract; the earlier 501 observations belong to
  the pre-feature Compose walkthrough only.
- Synthetic Jira/Confluence adapters, preview snapshots, simulated pages, and
  evidence remain network-free and in memory. PostgreSQL stores operation
  metadata only and enforces one operation claim per preview.
- Newly uncertain confirmation outcomes are reconciled before the initial
  response using only evidence keyed by operation ID. Matching evidence records
  success; absent evidence remains uncertain. Existing uncertain repeats do
  not replay creation, and GET remains read-only. There is no background
  reconciliation, retry, or new endpoint.
- Current checks passed: backend 100/100, frontend 40/40, frontend lint and
  production build, isolated PostgreSQL 15 migration/repository integration,
  and a Vite-proxied local HTTP workflow. Browser-driven verification was
  unverified at the IP-16 checkpoint because the browser tool returned “Page
  not found.” Subsequent Step 3 full application walkthrough and Step 4
  screen-by-screen review passed using `http://127.0.0.1:5173/`; see
  `checklist.md` for the recorded evidence.
- Tasks T007, T026, T032, T033, T040, and T041 have current evidence and are
  checked in `tasks.md`. The broader NFR-001 review remains **verification
  pending** until the draft project constitution is ratified. Preserve the
  IP-16 browser result as historical context and the later walkthrough results
  in `checklist.md`.

## 2. Ordering and dependencies

Complete the foundation gate first, then all P1 preview and confirmation
requirements, then P2 operation inspection. Database claim/persistence work is
a prerequisite to confirmation; backend API work precedes frontend
integration; each feature's focused tests precede its milestone. Cross-cutting
integration, recovery, privacy, and documentation checks finish the plan.

P1 uncertainty handling is not deferred with the P2 status screen: a repeated
confirmation must return the existing uncertain operation without replaying a
write, and mock-evidence reconciliation/restart handling must fail closed.
P2 only defers the standalone operation-inspection experience and endpoint.

For each task below, “Test” is part of that task's completion criteria. All
tests must use synthetic data and mocked, network-free adapters. Database tests
must use a dedicated isolated PostgreSQL 15 test database/project and must not
delete or reset existing databases or volumes.

## 3. Sequential tasks

### Foundation gate

#### IP-00 — Reconcile backend foundation and run the pending database test

**Traceability:** T001–T004, T006–T008.
**Depends on:** Existing Phase 1 code and local Compose configuration.

- Verify backend startup, identity/ownership helpers, request middleware,
  migration, parameterized metadata repository, and safe failure mapping
  against their existing task acceptance criteria. Record which acceptance
  checks remain open; do not duplicate already working foundation code.
- Run backend unit/HTTP tests and the isolated PostgreSQL repository
  integration test. Preserve existing volumes; use a separately named test
  Compose project/database and synthetic settings.

**Acceptance:** The migration applies to the isolated database; metadata
insert/lookup, duplicate-preview rejection, and safe database errors pass.
Backend unit/HTTP tests pass. No external service or real credential is used.

**Tests:** Run the backend unit/HTTP suite and
`npm.cmd --prefix work\jira-confluence-automation\backend run test:db` against
the isolated test database; verify migration and repository behavior.

### P1 — Synthetic preview and simulated confirmation

#### IP-01 — Define deterministic synthetic issue fixtures and mock source cases

**Traceability:** T014.
**Depends on:** IP-00.

- Add only synthetic fixtures covering a complete issue, missing optional
  fields, missing title, and unknown/inaccessible IDs.
- Decide and document fixture issue IDs and the synthetic `sourceReference`
  format locally. Do not add a live URL or real project data.

**Acceptance:** Fixtures are deterministic; missing values are represented as
missing rather than invented; the missing-title fixture can be previewed but
cannot be confirmed.

**Tests:** Unit tests assert fixture lookup and exact source values, missing
field behavior, and unknown/inaccessible lookup behavior.

#### IP-02 — Implement the network-free mock Jira adapter

**Traceability:** T015.
**Depends on:** IP-01.

- Look up a manually supplied ID from fixtures only. Keep the adapter unable
  to make network requests.
- Normalize/trim IDs according to the API contract; do not add a fixture ID
  restriction or maximum that changes the contract's accepted request shape.

**Acceptance:** Valid IDs return only supplied synthetic source fields and a
  non-empty synthetic reference; invalid, unknown, and inaccessible IDs map to
  the documented safe outcome.

**Tests:** Adapter unit tests cover valid and absent fixtures, missing source
  values, and safe failure categories; tests assert no external client is
  invoked.

#### IP-03 — Create immutable owner-bound preview snapshots

**Traceability:** T016.
**Depends on:** IP-00, IP-02.

- Add temporary preview storage containing preview ID, mock owner, exact
  synthetic field snapshot, and one predefined mock destination.
- Use a stable synthetic destination ID/name selected for this implementation;
  keep it local and consistent with the preview response.
- Derive the title only from the source summary. Return missing fields in the
  contract order and preserve the original snapshot if fixtures later change.

**Acceptance:** Preview content is read-only and temporary; a later fixture
  change does not mutate an existing preview; a learner can request a new
  preview. Preview creation never creates a page.

**Tests:** Service tests cover ownership, immutability, missing title/fields,
  destination binding, and zero mock-page writes.

#### IP-04 — Implement `POST /api/previews`

**Traceability:** T017.
**Depends on:** IP-00, IP-03.

- Connect strict JSON schema validation, mock identity resolution, source
  lookup, preview creation, and safe response mapping.
- Match `api-contracts.md`: `201` preview; `400` invalid request; `401`
  unknown/missing mock identity; nondisclosing `404` for unknown/inaccessible
  issue; `415` unsupported media type; and documented adapter, rate-limit,
  dependency, and internal errors.
- Keep the owner ID out of the response.

**Acceptance:** Responses match the contract shapes exactly, including null
fields and ordered `missingFields`; no page is created on any preview request.

**Tests:** HTTP tests cover valid preview, extra/missing/malformed fields,
whitespace ID, missing/unknown identity, unknown/inaccessible fixture, safe
errors, content type, and zero page writes.

#### IP-05 — Connect the Preview screen to the local API

**Traceability:** T018.
**Depends on:** T011, T012, IP-04.

- Use the existing frontend API client and a clearly labeled fixed mock-user
  selector/value from the approved synthetic identities; do not add real
  authentication or credentials.
- Render source fields read-only, missing indicators, the mock destination,
  loading state, and safe errors. Do not generate/edit content or navigate to
  confirmation without a valid returned preview.

**Acceptance:** Manual entry requests a preview; returned content and
destination are the reviewed snapshot; loading and errors are visible; there
is no create-page request from preview.

**Tests:** Component/API-client tests cover manual input, valid response,
missing fields, loading/error states, missing identity, and no operation
request during preview.

#### IP-06 — Verify the P1 preview milestone

**Traceability:** T019; SC-001; Story 1; FR-001–FR-003; FR-007–FR-009.
**Depends on:** IP-05.

**Acceptance:** Authorized preview shows available synthetic fields and
missing markers, preserves the snapshot, and produces zero pages. Invalid,
unknown, inaccessible, or unauthorized requests fail safely.

**Tests:** Run focused backend and frontend preview suites plus an HTTP/UI
mock-flow test; assert preview output against the documented contract. No
external host is contacted.

#### IP-07 — Implement the in-memory mock Confluence adapter and evidence store

**Traceability:** T020.
**Depends on:** IP-06.

- Create temporary simulated pages only in the predefined mock destination.
  Associate each page/evidence record with the operation ID and return a
  synthetic UUIDv4 page reference.
- Add test-controlled success, definitive failure, rate limit, lost response,
  and absent-evidence outcomes. The adapter must have no network client or
  publish capability.

**Acceptance:** The adapter accepts only the reviewed snapshot/destination and
  operation ID; successful creation returns evidence; test failure modes are
  distinguishable and never contact real services.

**Tests:** Adapter tests cover success, operation-ID evidence lookup,
duplicate operation-ID behavior, failure, rate limit, lost response, missing
evidence, and in-memory-only page content.

#### IP-08 — Add an atomic one-operation-per-preview claim

**Traceability:** T021; FR-005–FR-006; NFR-002.
**Depends on:** IP-00, IP-03, IP-06.

- Extend the repository/service boundary with an atomic claim and lookup by
  preview ID using the existing unique constraint and a transaction.
- Only the successful claimant may invoke mock creation. Competing and later
  callers must receive the existing operation and must not call the creator.
- Store only FR-005 metadata; keep previews, page content, and evidence out of
  PostgreSQL.

**Acceptance:** Same-preview requests converge on one operation under
  concurrency; a distinct preview remains independently claimable.

**Tests:** Repository unit tests and isolated PostgreSQL integration tests
  exercise simultaneous claims, unique conflict handling, existing-operation
  retrieval, and no page-content persistence.

#### IP-09 — Implement confirmation and outcome state handling

**Traceability:** T022–T023; Story 2; FR-003–FR-006, FR-008, FR-010.
**Depends on:** IP-07, IP-08.

- Before claiming, verify preview ownership, availability, title, immutable
  content, and destination. Missing title returns the specified
  `preview_not_confirmable` outcome without claiming an operation.
- Persist `pending` before calling the mock adapter. Persist `succeeded` only
  with a returned/evidenced page reference; record definitive failures as
  `failed`; use `uncertain` when the result cannot be established.
- Never blindly retry a write. Repeating an uncertain confirmation returns
  its current state; it does not call create again.

**Acceptance:** Viewing/canceling does not create; explicit confirmation of a
valid preview creates at most one simulated page; missing/unavailable preview,
destination, or owner creates none. Result status/category/reference obey the
contract invariants.

**Tests:** Service tests cover valid and missing-title previews, owner mismatch,
unavailable preview/destination, exact snapshot use, each status invariant,
definitive pre-create failure, response/persistence loss after the mock call,
and no retry on uncertain repeat.

#### IP-10 — Reconcile uncertainty and recover interrupted operations safely

**Traceability:** T030–T031; Story 2 scenario 4; FR-008, FR-010; edge cases.
**Depends on:** IP-07–IP-09.

- Reconcile only through mock evidence keyed by operation ID. Evidence of a
  page may update status/reference to succeeded; absent evidence leaves the
  operation uncertain and carries no page reference.
- On startup, mark unfinished persisted `pending` operations uncertain before
  accepting confirmations; never replay their creation. Look up/authorize an
  existing operation before requiring a temporary preview.

**Acceptance:** Lost response/interruption is never success-shaped without
  evidence; missing evidence remains uncertain; repeated confirmation or
  restart never creates a second page. No reconciliation endpoint is added
  unless the API contract is amended separately; use internal recovery logic.

  **Current runtime detail:** The confirmation service invokes evidence
  reconciliation after persisting a newly uncertain outcome and before returning
  it. Existing uncertain repeats return their current stored state without
  calling the page creator; operation GET remains read-only. Evidence that is
  absent at the initial check, or becomes available only later, is not
  automatically reconciled by a repeat or GET.

**Tests:** Simulate evidenced and absent-evidence lost responses, process
restart with pending state, unavailable preview after restart, and duplicate
confirmation. Assert one or zero pages as appropriate and no blind retry.

#### IP-11 — Implement `POST /api/operations`

**Traceability:** T024.
**Depends on:** IP-09, IP-10, T007.

- Validate the exact `operationRequest` schema and mock identity; connect
  ownership/claim/confirmation services.
- Return contract statuses: `201` for newly succeeded, `202` for new
  pending/uncertain, `200` with the existing operation on repeat (including
  failed/uncertain), `422` for an owned preview with missing title, `404` for
  missing/expired/unowned preview, and documented safe `429`, `502`, `503`,
  and `500` responses.

**Acceptance:** Only an explicit request with `previewId` can confirm; response
body fields and nullability match the contract; duplicate requests do not
invoke the adapter again.

**Tests:** API tests cover each status, malformed/extra body properties,
UUIDv4 validation, identity/ownership errors, safe error envelopes, repeated
and concurrent requests, and adapter call counts.

#### IP-12 — Implement the P1 confirmation screen

**Traceability:** T025.
**Depends on:** IP-05, IP-11.

- Show the exact preview snapshot and mock destination for review, with
  explicit Confirm and Cancel actions. Disable confirmation when title is
  missing; other missing fields remain visible and do not block confirmation.
- Submit only `previewId` on confirm. Cancel returns to Preview without an API
  create request.

**Acceptance:** Learners cannot edit the reviewed snapshot/destination;
viewing/canceling creates no page; confirmation results show accurate
pending/success/failure/uncertain state without claiming unsupported success.

**Tests:** Component tests cover exact snapshot review, title gating, other
  missing fields, explicit confirm payload, cancel behavior, loading, errors,
  and result handling.

#### IP-13 — Verify all P1 preview and confirmation requirements

**Traceability:** T026; SC-001–SC-003 and SC-006 portions required by Story 2;
FR-001–FR-004, FR-006, FR-008–FR-010.
**Depends on:** IP-11, IP-12.

**Acceptance:** Preview creates zero pages; one explicit confirmation creates
one simulated page with the exact snapshot and synthetic reference; repeated
and concurrent confirmation creates no additional page; a distinct preview
can create its own page; failures, rate limits, lost responses, and
interruptions never produce a false success or blind duplicate.

**Tests:** Run P1 unit/API/component suites and a local mock end-to-end flow
against Compose. Assert adapter call counts, metadata-only persistence, safe
responses, and no non-local network access. Do not begin P2 work until these
checks pass or their failures are explicitly recorded.

### P2 — Operation inspection

#### IP-14 — Implement authorized operation lookup and `GET` endpoint

**Traceability:** T027–T028; Story 3; FR-005, FR-007.
**Depends on:** IP-13.

- Read operation metadata by UUIDv4 operation ID and enforce mock ownership.
- Return metadata only: operation ID, preview ID, status, page reference when
  known, and safe error category. Do not return owner ID, preview contents,
  destination, page contents, stack traces, or database details.
- Match the contract's `200`, `400`, `401`, nondisclosing `404`, `503`, and
  `500` behavior. Lookup does not retry or reconcile an uncertain operation.

**Acceptance:** Owner can inspect each status; another user receives the same
safe 404 as an absent operation.

**Tests:** API/service tests cover all statuses, UUID validation, missing and
unowned IDs, safe response shape, metadata-only response, and no adapter
write/reconciliation calls during GET.

#### IP-15 — Connect the Operation Status screen

**Traceability:** T029; Story 3; NFR-004; operation-status UI.
**Depends on:** IP-14, T011, T012.

- Use the existing local API client to load an operation by ID and present
  pending, succeeded, failed, and uncertain states with safe guidance and a
  simulated page reference only when known.
- Keep loading and error states distinct from operation success.

**Acceptance:** UI status matches API data and never treats failure, unknown,
  or uncertain as success.

**Tests:** Component/client tests cover each state, reference presence/null,
  loading, malformed/error responses, and denied access.

### Final integration and delivery

#### IP-16 — Run full database, privacy, recovery, and end-to-end verification

**Traceability:** T034–T040; SC-001–SC-006; NFR-001–NFR-003, NFR-006.
**Depends on:** IP-13, IP-15.

- Re-run migration and repository/claim integration tests using isolated
  PostgreSQL 15; never delete existing data or volumes.
- Run backend, frontend, concurrency, adapter-failure, restart, and mock
  end-to-end suites. Exercise unauthorized preview/operation access and
  inspect test/log output for source content or secrets.
- Verify tests reach only local application/mock components; there are no
  real credentials, Jira/Confluence URLs, or external network clients.

**Acceptance:** All applicable success criteria pass, tests are repeatable and
isolated, operation metadata is minimal, and failures/uncertainty are reported
accurately. Any remaining failure is recorded rather than waived.

**Tests:** Full focused backend/API and frontend suites, isolated PostgreSQL
integration tests, and an end-to-end synthetic preview → explicit confirm →
mock page → authorized inspect flow, plus invalid and unauthorized cases.

#### IP-17 — Update local-use documentation and close acceptance traceability

**Traceability:** T041; NFR-005.
**Depends on:** IP-16.

- Update application setup/test documentation with mock-only behavior,
  migrations, test commands, safe Compose use/shutdown, recovery limits, and
  known limitations. Do not change the original specification or API contract
  as part of implementation unless an owner-approved requirement change is
  made separately.
- Map each specification success criterion to its verification evidence
  without modifying the existing specification documents.

**Acceptance:** Documentation accurately describes implemented behavior,
retention boundaries, local mock identity limitations, single-process
assumptions, and any remaining verification; it makes no production-readiness
claim.

**Tests:** Run documented commands from a fresh local session where applicable;
verify paths and commands without contacting external services or altering
existing database volumes.

## 4. Decision boundaries

- Keep all Jira and Confluence behavior synthetic and in-memory. Never add
  real integrations, publishing, credentials, service URLs, or production
  authentication.
- Keep only operation metadata in PostgreSQL. Do not persist preview
  snapshots, issue descriptions, mock page contents, or secrets.
- Choose synthetic destination labels and a non-URL source-reference format
  locally, and keep them stable in fixtures/tests. Preserve the exact API
  contract schema and error semantics.
- Do not infer production requirements from mock behavior. Production
  security, deployment, retention, encryption, performance/availability SLAs,
  live testing, formal accessibility, and browser-support targets remain
  outside this plan.
