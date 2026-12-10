# Development Tasks: Jira/Confluence Automation Learning Prototype

**Inputs**: [constitution.md](./constitution.md),
[specification.md](./specification.md), [clarify.md](./clarify.md), and
[plan.md](./plan.md).

**Scope**: Local learning prototype only. Use synthetic data, mock identities,
and network-free Jira/Confluence adapters. Do not connect to real services,
publish pages, introduce real credentials, or modify unrelated projects.
The constitution remains draft pending project-owner ratification; its
ratification is a governance prerequisite, not a completed task below.

Each task is complete only when its acceptance criteria and applicable focused
checks pass. Dependencies are task IDs; phase milestones preserve the plan's
sequence. Tests use isolated data and must not remove existing databases or
volumes without approval. Live integration and production readiness remain out
of scope.

## Phase 1: Backend setup

- [x] **T001 - Set up the backend entry points.** Add Node.js and Express
  development and test entry points. **Depends:** none. **Deliverables:**
  backend scaffold and dependency lockfile. **Acceptance:** the local server
  starts, the test entry point runs, and no feature workflow or external
  integration is invoked.
- [x] **T002 - Configure local PostgreSQL.** Define Docker Compose database
  setup for PostgreSQL 15. **Depends:** T001. **Deliverables:** local Compose
  and database configuration. **Acceptance:** a local synthetic-data database
  starts with environment-supplied development settings; no real credentials
  are committed and existing data/volumes are not deleted.
- [x] **T003 - Add operation metadata migration.** Create a versioned
  migration for operation ID, preview ID, mock owner ID, status, optional mock
  page reference, and safe error category. **Depends:** T002. **Deliverables:**
  migration. **Acceptance:** migration applies to an isolated database, enforces
  unique preview IDs, and stores no preview or page content.
- [x] **T004 - Establish database access.** Add a parameterized operation
  repository foundation. **Depends:** T001, T003. **Deliverables:** database
  connection and repository boundary. **Acceptance:** an isolated test can
  insert and read synthetic operation metadata, reject a duplicate preview ID,
  and surface database errors.
- [x] **T005 - Specify local API contracts.** Define request, response,
  authorization, and error shapes for preview, confirmation, and operation
  lookup. **Depends:** T001. **Deliverables:** application API contract
  documentation. **Acceptance:** all three endpoints and success, invalid
  input, authorization, failure, and uncertain outcomes are described
  consistently with plan section 6.
- [x] **T006 - Implement mock identity foundation.** Resolve local synthetic
  identities and provide owner-checking helpers. **Depends:** T001, T005.
  **Deliverables:** mock-auth boundary and focused tests. **Acceptance:**
  missing or unknown identities are rejected, ownership checks distinguish two
  mock users, and the mechanism is labeled unsuitable for real authentication.
- [x] **T007 - Create the Express API skeleton.** Wire validated local route
  boundaries and safe error mapping without feature implementations.
  **Depends:** T005, T006. **Deliverables:** route and error-handling
  foundation. **Acceptance:** malformed requests and unauthorized identities
  receive documented non-success responses without exposing stack traces or
  sensitive content.
- [x] **T008 - Verify backend setup milestone.** Check the Phase 1 foundation
  with isolated local resources. **Depends:** T002, T003, T004, T005, T006,
  T007. **Deliverables:** recorded foundation check results and local setup
  instructions. **Acceptance:** backend startup, migration, repository,
  contract, and mock-auth checks pass without external service calls.

## Phase 2: Frontend setup

- [x] **T009 - Set up the React and Vite frontend.** Add development and test
  entry points using React 18 and Vite. **Depends:** T008. **Deliverables:**
  frontend scaffold and lockfile. **Acceptance:** the frontend starts locally
  and its test entry point runs independently.
- [x] **T010 - Add frontend container configuration.** Extend local Compose
  setup for the frontend and single backend process. **Depends:** T002, T007,
  T009. **Deliverables:** service Dockerfiles and Compose configuration.
  **Acceptance:** local services can start without real service configuration;
  PostgreSQL remains version 15 and existing volumes are preserved.
- [x] **T011 - Create screen skeletons and navigation.** Provide preview,
  confirmation, and operation-status screens with basic loading and error
  placeholders. **Depends:** T009. **Deliverables:** UI skeleton and navigation.
  **Acceptance:** a learner can navigate among all three screens without
  triggering a simulated page creation.
- [x] **T012 - Implement the local API client.** Add client methods for the
  three application endpoints and pass the selected mock identity.
  **Depends:** T005, T006, T009. **Deliverables:** frontend API boundary and
  focused tests. **Acceptance:** requests and safe error handling follow the
  contracts using a stubbed application API; no external endpoint is used.
- [x] **T013 - Verify frontend setup milestone.** Check frontend startup,
  navigation, API boundary, and mock-identity labeling. **Depends:** T010,
  T011, T012. **Deliverables:** focused test results and local instructions.
  **Acceptance:** all three skeleton screens and the stubbed API boundary work
  locally without contacting Jira or Confluence.

## Phase 3: Feature implementation

Complete and verify each feature milestone before starting the next feature.

### Feature 1: Synthetic issue preview

- [x] **T014 - Prepare synthetic issue fixtures.** Include valid, missing-field,
  missing-title, and inaccessible cases. **Depends:** T008. **Deliverables:**
  synthetic fixtures. **Acceptance:** fixture fields and expected missing or
  access conditions are deterministic and contain no real project data.
- [x] **T015 - Implement mock Jira lookup.** Resolve manual IDs against fixtures
  with no network capability. **Depends:** T014. **Deliverables:** mock Jira
  adapter and tests. **Acceptance:** valid fixtures return only their supplied
  fields; invalid, unknown, and inaccessible IDs produce safe errors.
- [x] **T016 - Build immutable preview snapshots.** Bind available source
  fields, missing indicators, mock owner, and predefined mock destination to a
  temporary preview ID. **Depends:** T006, T015. **Deliverables:** preview
  service and tests. **Acceptance:** source summary supplies the title when
  present; later fixture changes do not alter the snapshot, and no invented or
  AI-generated content is added.
- [x] **T017 - Implement preview endpoint.** Connect request validation, mock
  authorization, and preview service to the local API. **Depends:** T007,
  T016. **Deliverables:** preview route and focused API tests. **Acceptance:**
  authorized manual ID requests return the documented preview; invalid and
  unauthorized requests fail safely and create no simulated page.
- [x] **T018 - Build the read-only preview screen.** Connect manual input to
  the preview API and show fields, missing indicators, and mock destination.
  **Depends:** T011, T012, T017. **Deliverables:** preview UI and tests.
  **Acceptance:** fields cannot be edited; loading and errors are visible;
  previewing never triggers a simulated page creation.
- [x] **T019 - Verify preview milestone.** Exercise valid, missing-field,
  missing-title, invalid, and unauthorized synthetic cases. **Depends:** T018.
  **Deliverables:** focused feature test results. **Acceptance:** SC-001 and
  preview ownership behavior pass without network access or page creation.

### Feature 2: Confirm simulated page creation

- [x] **T020 - Implement mock Confluence adapter.** Create temporary simulated
  pages in the predefined mock destination and look up evidence by operation
  ID. **Depends:** T019. **Deliverables:** network-free adapter and tests.
  **Acceptance:** it returns synthetic references and supports injected
  failure, rate-limit, and lost-response outcomes without real publication.
- [x] **T021 - Implement atomic operation claim.** Claim one pending operation
  per preview and return an existing claim to competing requests.
  **Depends:** T004, T016, T019. **Deliverables:** repository claim operation
  and focused database tests. **Acceptance:** simultaneous claims for one
  preview yield one operation and only the winning caller may create a page.
- [x] **T022 - Implement confirmation service.** Validate owner, title,
  snapshot, and destination; claim the operation and invoke the mock creator
  at most once. **Depends:** T020, T021. **Deliverables:** confirmation
  service and tests. **Acceptance:** a valid confirmation creates one mock
  page from the reviewed snapshot; missing title, unavailable preview, or
  unauthorized access creates none.
- [x] **T023 - Record creation outcomes safely.** Persist success only with a
  mock page reference, definitive pre-creation failures as failed, and
  indeterminate outcomes as uncertain when storage is available.
  **Depends:** T022. **Deliverables:** outcome handling and tests.
  **Acceptance:** simulated failures and lost responses never report false
  success or automatically retry a write; persistence failure after a mock
  call is surfaced as incomplete or uncertain.
- [x] **T024 - Implement confirmation endpoint.** Connect explicit preview
  confirmation to the service and return documented operation states.
  **Depends:** T007, T023. **Deliverables:** operation creation route and
  focused API tests. **Acceptance:** repeat confirmation returns the existing
  operation; unauthorized requests do not disclose or create another user's
  operation.
- [x] **T025 - Build confirmation UI.** Display the reviewed snapshot and mock
  destination with explicit confirm and cancel actions. **Depends:** T018,
  T024. **Deliverables:** confirmation screen and tests. **Acceptance:** cancel
  and viewing alone create no page; missing title blocks confirmation and
  confirmed requests submit only the preview ID.
- [x] **T026 - Verify simulated creation milestone.** Exercise confirmation,
  concurrent repeats, separate new previews, and mock failures.
  **Depends:** T025. **Deliverables:** focused feature test results.
  **Acceptance:** one confirmed preview creates at most one simulated page;
  a separately confirmed preview is a separate operation and no real service
  is contacted.

  **IP-13 checkpoint (2026-12-10):** The backend/frontend suites and isolated
  PostgreSQL integration passed. A partial browser attempt rendered Preview
  and completed explicit confirmation, but operation-status lookup did not
  complete; browser-driven end-to-end verification remains unverified. At
  that checkpoint, runtime evidence reconciliation was not connected.

  **Current reassessment:** T026 is now verified. Runtime confirmation checks
  operation-ID evidence after persisting a newly uncertain outcome; matching
  evidence records success, while missing evidence remains uncertain. Existing
  uncertain repeats do not replay creation, and GET remains read-only. Focused
  service/API tests and the current full suites pass; see the current
  reassessment evidence in [checklist.md](./checklist.md).

### Feature 3: Operation status and recovery

- [x] **T027 - Implement authorized operation lookup.** Read minimal metadata
  by operation ID and enforce mock ownership. **Depends:** T023, T026.
  **Deliverables:** status service and tests. **Acceptance:** the owner can
  inspect pending, succeeded, failed, and uncertain records; another mock user
  receives a nondisclosing denial.
- [x] **T028 - Implement operation-status endpoint.** Expose authorized
  status and known mock page reference through the local API. **Depends:**
  T007, T027. **Deliverables:** status route and focused API tests.
  **Acceptance:** responses match the contract and never claim success or
  expose another user's operation on failure or denial.
- [x] **T029 - Build operation-status UI.** Show pending, succeeded, failed,
  and uncertain states with safe guidance and a simulated reference when
  known. **Depends:** T011, T012, T028. **Deliverables:** status screen and
  tests. **Acceptance:** each state is distinguishable and failed/uncertain
  outcomes are not presented as success.

**IP-14/IP-15 verification note (2026-12-10):** T027–T029 acceptance
criteria passed with backend status/API tests, frontend component/client tests,
the complete backend suite, isolated PostgreSQL integration, frontend lint and
build, and a Vite-proxied HTTP flow. At that checkpoint T026 was still open;
the later runtime reconciliation and current verification are recorded above.

- [x] **T030 - Reconcile uncertain mock outcomes.** Check operation-ID evidence
  from the mock adapter without replaying creation. **Depends:** T020, T023,
  T026. **Deliverables:** reconciliation behavior and tests. **Acceptance:**
  confirmed evidence records success and its reference; missing evidence
  remains uncertain and no new simulated page is created.
- [x] **T031 - Handle interrupted operations on restart.** Mark unfinished
  pending operations uncertain before accepting confirmations; look up and
  authorize existing operations before requiring a temporary preview.
  **Depends:** T021, T026, T027. **Deliverables:** startup recovery and tests.
  **Acceptance:** a restarted single backend never replays pending creation;
  a lost unconfirmed preview requires a new review, while repeated confirmation
  of an existing operation cannot create a duplicate.
- [x] **T032 - Verify status and recovery milestone.** Exercise all statuses,
  owner isolation, available and missing mock evidence, and interruption.
  **Depends:** T029, T030, T031. **Deliverables:** focused feature test
  results. **Acceptance:** status is accurate, uncertainty fails closed, and
  only minimal synthetic operation metadata persists.

## Phase 4: Integration and testing

- [x] **T033 - Integrate the local UI and backend.** Connect the three screens
  to the application API and mock identity boundary. **Depends:** T013, T019,
  T026, T032. **Deliverables:** integrated UI/API workflow. **Acceptance:**
  manual preview, explicit confirmation, cancel, and status inspection work
  locally with synthetic data and show errors accurately.
- [x] **T034 - Verify PostgreSQL integration.** Exercise migration, minimal
  metadata persistence, parameterized access, unique claims, and restart
  behavior against an isolated PostgreSQL 15 instance. **Depends:** T003, T004,
  T021, T031. **Deliverables:** database integration tests. **Acceptance:**
  duplicate claims fail safely; no preview or mock page content is persisted
  and existing databases and volumes are not deleted.
- [x] **T035 - Verify both mock adapter boundaries.** Connect fixture lookup
  and simulated creation to their workflows with failure injection.
  **Depends:** T015, T020, T022, T030. **Deliverables:** adapter integration
  tests. **Acceptance:** no network client or real service configuration is
  used; simulated failures and rate limits are surfaced.
- [x] **T036 - Run backend unit and API checks.** Cover ID validation, missing
  fields, immutable snapshots, mock authorization, state transitions, and
  safe API errors. **Depends:** T017, T024, T028, T030, T031. **Deliverables:**
  focused unit/API test results. **Acceptance:** checks pass with synthetic
  fixtures and no confidential content, tokens, or stack traces in errors.
- [x] **T037 - Run frontend interaction checks.** Cover manual input,
  read-only preview, missing-title blocking, confirm/cancel, errors, and all
  operation statuses. **Depends:** T018, T025, T029. **Deliverables:** frontend
  test results. **Acceptance:** interaction checks pass without real services.
- [x] **T038 - Validate concurrent and failure recovery.** Inject concurrent
  confirmations, database failure before and after the mock call, lost
  response, missing mock evidence, rate limits, and restart. **Depends:** T023,
  T030, T031, T034, T035. **Deliverables:** recovery integration tests.
  **Acceptance:** no duplicate mock page or success-shaped incomplete result
  occurs; absent evidence remains uncertain and no blind retry occurs.
- [x] **T039 - Verify privacy and mock-only boundaries.** Exercise
  unauthorized preview and operation access and inspect operational logs and
  test configuration. **Depends:** T017, T024, T028, T035. **Deliverables:**
  privacy and network-isolation checks. **Acceptance:** unauthorized responses
  reveal no protected content, logs contain no source content or secrets, and
  tests contact no real Jira/Confluence or other external service.
- [x] **T040 - Run synthetic end-to-end acceptance.** Exercise preview,
  confirm, one mock page, and operation inspection, plus invalid and denied
  cases. **Depends:** T033, T034, T035, T036, T037, T038, T039.
  **Deliverables:** end-to-end test results mapped to SC-001 through SC-006.
  **Acceptance:** all applicable learning-prototype success criteria pass
  without external connections or real credentials.
- [x] **T041 - Document local use and report completion.** Document Compose
  setup, environment handling without secret values, migrations, tests,
  shutdown, mock recovery, and limitations. **Depends:** T040. **Deliverables:**
  local development documentation and verification summary. **Acceptance:**
  instructions preserve existing data/volumes, disclose mock-auth and
  single-process limitations, and accurately report any incomplete checks;
  no production-readiness claim is made.

**IP-16 checkpoint (2026-12-10):** T034–T039 acceptance checks passed using
the complete backend/frontend suites, frontend lint/build, isolated PostgreSQL
15 tests, metadata-only schema inspection, adapter boundaries, and a
Vite-proxied HTTP flow. Browser-driven operation-status verification was
unverified after the browser tool returned “Page not found.” At that
checkpoint, T026, T032, T033, and T040 remained open.

**Current reassessment:** T007, T026, T032, T033, T040, and T041 are checked
after the current full-suite, fresh isolated PostgreSQL, and Vite-proxied HTTP
verification. The later Step 4 browser walkthrough passed the running
Preview, Confirmation, and Operation Status screens, including safe denial and
duplicate confirmation. See the current evidence in [checklist.md](./checklist.md).
The constitution-dependent portion of NFR-001 remains pending ratification.

**IP-17 documentation note:** The root and backend READMEs document local
configuration, migrations, startup/shutdown, test commands, API behavior,
synthetic-only adapters, operation states, metadata persistence,
single-process limitations, and the bounded runtime reconciliation behavior.
T041 is checked following the current T040 verification. Browser verification
passed in the later Step 4 walkthrough; constitution ratification remains
outstanding.

## Dependency and Approval Notes

- Phase 1 completes at T008; Phase 2 completes at T013. Preview completes at
  T019, simulated creation at T026, and status/recovery at T032. Phase 4
  follows all three feature milestones.
- A new preview may intentionally lead to another mock page only after its own
  explicit confirmation. No task authorizes a live write or a blind retry.
- Production business requirements, real identity and integrations, security
  and retention policies, deployment, performance targets, SLAs, and live-test
  approvals remain separate decisions.
