# Weekly Stakeholder Status Report Automation - Implementation Backlog

Source: [project_spec.md](./project_spec.md)

## Delivery Assumptions

- Priority order:
  1. Reliable refresh and deck validation
  2. Weekly report generation and PDF
  3. RAG suggestion and source citations
  4. Outlook draft and project-manager alerts
  5. Idempotency and recovery
  6. Security, monitoring, and configuration
- Delivery sequence: incremental MVP, local core first, AWS integration second, production hardening last.
- Testing approach: balanced unit, integration, and acceptance coverage.
- Explicit phase gates are included.
- Tasks marked **Administrator decision** require an approved value or documented implementation default before implementation proceeds.
- Tasks marked **Core interface** should be implemented with a local implementation or test adapter before AWS integration.

## 1. Setup

### Phase 0A - Local Development Readiness

Phase 0A prepares the local environment, dependencies, contracts, synthetic fixtures, test framework, and local adapters only. It does not implement the reporting engine, report-generation workflow, deck-selection workflow, or any cloud integration. Cloud resources are not required.

Core Features may start only after the P0A-18 gate passes. AWS and Microsoft 365 integration remain blocked until Phase 0B passes.

#### P0A-01 - Inspect the repository structure [Custom Skill]

- **Status:** PASSED - Repository structure and Python/test conventions were inspected; no file changes are required for this status evidence.

- **Description:** Document the existing source, test, configuration, fixture, infrastructure, and documentation locations relevant to local development.
- **Dependencies:** None.
- **Expected outcome:** A Phase 0A readiness baseline and an agreed local implementation layout.
- **Acceptance criteria:**
  - Existing Python projects and test conventions are identified.
  - Source, test, fixture, and configuration locations are documented.
  - Conflicting package-management conventions are identified before dependencies are selected.

#### P0A-02 - Verify the actual Python and pip versions [Custom Skill]

- **Status:** PASSED - Captured terminal evidence: Python 3.12.10 and pip 25.0.1.

- **Description:** Detect and record the actual installed Python and pip versions and verify the selected launcher. Do not assume or select a target version.
- **Dependencies:** P0A-01.
- **Expected outcome:** Terminal-verified evidence records the actual Python and pip versions for this environment. Python `3.12.10` and pip `25.0.1` are provisional recorded values only.
- **Acceptance criteria:**
  - P0A-02 passes only after actual terminal output is captured from `python --version`.
  - P0A-02 passes only after actual terminal output is captured from `python -m pip --version`.
  - The detected Python executable and its `pip` module are recorded.
  - Python `3.12.10` and pip `25.0.1` are used only provisionally until terminal output confirms or replaces those values.
  - Previously documented or assumed values are not accepted as verification evidence.
  - Dependency compatibility is evaluated against the detected versions rather than a placeholder target.

#### P0A-03 - Create an isolated virtual environment [Custom Skill]

- **Status:** PASSED - `.venv` is present and isolated; root `.gitignore` contains `.venv/`.

- **Description:** Create and verify a repository-local virtual environment, activation convention, and source-control exclusion.
- **Dependencies:** P0A-01, P0A-02.
- **Expected outcome:** An isolated local environment that uses the detected Python and pip versions.
- **Acceptance criteria:**
  - A repository-local `.venv` environment is created.
  - The environment is activated with the documented local command.
  - Verification shows `sys.prefix` differs from `sys.base_prefix`.
  - `.venv` is excluded from source control.
  - Environment creation and test commands require no AWS or Microsoft 365 credentials.

#### P0A-04 - Select the PowerPoint extraction dependency [Custom Skill]

- **Status:** PASSED - `python-pptx==1.0.2` is documented and installed successfully.

- **Description:** Record the approved PowerPoint extraction dependency: python-pptx, MIT-licensed and compatible with the actual Python version verified in P0A-02. Use python-pptx>=1.0.2,<2 for the recommended version range, with python-pptx==1.0.2 as the initial production pin candidate.
- **Dependencies:** P0A-02, P0A-03.
- **Expected outcome:** A version-compatible `.pptx` extraction dependency plan that extracts text from shapes and table cells, covering Status, Achievements, Milestones, Risks, Plans, and Owner, while retaining the 1-based slide position for citations.
- **Acceptance criteria:**
  - The approved library is python-pptx, licensed under MIT.
  - The recommended version range is documented as python-pptx>=1.0.2,<2.
  - The initial production pin candidate is documented as python-pptx==1.0.2.
  - The package supports `.pptx` text extraction from shapes and table cells.
  - The package preserves 1-based slide position from presentation order for citations.
  - Slide position may differ from a printed footer slide number.
  - Extraction support for all required fields is planned: Status, Achievements, Milestones, Risks, Plans, and Owner.
  - `.ppt` support is excluded unless an administrator decision explicitly approves conversion or a parser.
  - Compatibility with the actual Python version detected and verified in P0A-02 is verified.

#### P0A-05 - Select the PDF generation dependency [Custom Skill]

- **Status:** PASSED - `reportlab==5.1.3` is documented and installed successfully.

- **Description:** Record the approved PDF-generation dependency: ReportLab, BSD-licensed and compatible with the actual Python version verified in P0A-02. Use reportlab>=5.1.3,<6 for the recommended version range, with reportlab==5.1.3 as the initial production pin candidate.
- **Dependencies:** P0A-02, P0A-03.
- **Expected outcome:** A versioned PDF dependency plan supporting structured report content, citations, branding, and later Lambda packaging.
- **Acceptance criteria:**
  - The approved library is ReportLab, licensed under BSD.
  - The recommended version range is documented as reportlab>=5.1.3,<6.
  - The initial production pin candidate is documented as reportlab==5.1.3.
  - The package supports headings, paragraphs, bullet points, tables, page breaks, headers, footers, page numbers, and basic branding.
  - Report output preserves source deck and 1-based slide-position references for citations.
  - Compatibility with the actual Python version detected and verified in P0A-02 is verified.
  - Package-size and native-dependency verification is explicitly deferred to a later cloud-readiness requirement.

#### P0A-06 - Select the testing framework and data helpers [Custom Skill]

- **Status:** PASSED - Python unittest and approved standard-library helpers are demonstrated; pytest is not installed.

- **Description:** Use Python `unittest` and standard-library modules for Phase 0A readiness tests. Defer code coverage measurement until later.
- **Dependencies:** P0A-02, P0A-03.
- **Expected outcome:** A repeatable local test stack using `unittest` and `json`, `datetime`, `zoneinfo`, `tempfile`, `pathlib`, `hashlib`, and `unittest.mock` without pytest or cloud SDK requirements.
- **Acceptance criteria:**
  - The test framework is Python `unittest`; pytest is not introduced.
  - Readiness tests use `json`, `datetime`, `zoneinfo`, `tempfile`, `pathlib`, `hashlib`, and `unittest.mock` as applicable.
  - Code coverage measurement is explicitly deferred until later.
  - Cloud SDKs are not required for readiness tests.
  - Test and runtime dependency groups are distinguishable.
  - The test command is `python -m unittest discover -s tests -p "test*.py"`.

#### P0A-07 - Define dependency, package, and version policy [Custom Skill]

- **Status:** PASSED - Production and development requirement files exist; `pip check` reports no broken requirements.

- **Description:** Define `requirements.txt` for production dependencies and `requirements-dev.txt` for development and testing dependencies, with exact approved production pins and no standard-library or cloud SDK dependencies.
- **Dependencies:** P0A-04, P0A-05, P0A-06.
- **Expected outcome:** A reproducible package policy using exact production pins and compatible with the verified Python 3.12.10 runtime.
- **Acceptance criteria:**
  - Production dependencies are listed in `requirements.txt`.
  - Development and testing dependencies are listed in `requirements-dev.txt`.
  - `requirements.txt` contains `python-pptx==1.0.2` and `reportlab==5.1.3`.
  - Standard-library modules are not included in dependency files.
  - Cloud SDKs are excluded from Phase 0A dependencies.
  - Production dependencies use exact version pins.
  - Compatibility with the verified Python 3.12.10 runtime is documented.
  - Direct and transitive dependencies are distinguishable.
  - Native package and later Lambda bundle constraints are recorded.
  - Installation uses `python -m pip install -r requirements.txt`.
  - Dependency validation uses `python -m pip check`.

#### P0A-08 - Define local project configuration [Custom Skill]

- **Status:** PASSED - Local allowlist, recursive sensitive/cloud-key rejection, and exactly four distinct workstream slots are implemented and tested.

- **Description:** Define the local, cloud-independent project configuration contract for reporting-period rules, deck format and workstream mappings, project/team names, PDF branding, fixture paths, test settings, and safe startup validation.
- **Dependencies:** P0A-01, P0A-02.
- **Expected outcome:** A JSON-serializable local configuration contract with explicit required and optional fields, safe startup failure behavior, and a structure reusable by later cloud configuration.
- **Acceptance criteria:**
  - Required fields include reporting-period mode and timezone, deck format, the six required template field names, exactly four workstream slots, fixture directories, and test settings.
  - Optional fields include project name, team name, PDF branding/template settings, and administrator-confirmable workstream labels.
  - Workstream names are marked **pending confirmation**; no names are invented in P0A-08.
  - Missing required configuration values fail before fixture loading or local processing.
  - Invalid or unsupported deck-format values fail validation; `.pptx` is the approved initial format and `.ppt` remains excluded unless explicitly approved.
  - Project/team names, workstream labels, fixture paths, and branding settings can change through configuration rather than implementation edits.
  - Credentials, secrets, recipient addresses, mailbox identifiers, and cloud-only settings are not accepted through fixture or sample local configuration.
  - Local configuration is serialized and validated without AWS SDKs or network access.
  - The contract structure is reusable by later cloud configuration while cloud-specific values remain in P0B.

#### P0A-09 - Define reporting-period and selection contracts [Custom Skill]

- **Status:** PASSED - Asia/Kolkata period boundaries, manifest/date-prefix selection, original offset validation, and rejection tests are demonstrated.

- **Description:** Define reporting-period, source-object metadata, and source-selection contracts for the previous Friday through Thursday reporting window.
- **Dependencies:** P0A-08.
- **Expected outcome:** A canonical, JSON-serializable reporting-period and source-selection contract usable by P0A-11 through P0A-16 and later Core Features.
- **Acceptance criteria:**
  - The period has explicit start and end dates.
  - Reporting-period calculations use the IANA timezone `Asia/Kolkata` for calendar dates and reporting-window boundaries.
  - The weekly reporting window is the immediately preceding Friday through Thursday; the Friday 4:00 PM Asia/Kolkata run time is represented where scheduling configuration is used.
  - Month-end, year-end, Friday, and subsequent-day boundary cases produce the correct seven-day previous-Friday-through-Thursday period.
  - Source-object metadata represents `key`, immutable `object_version`, `etag`, `modification_time`, and `content_hash` as distinct fields.
  - `etag` is not assumed to equal `content_hash`; both values must remain available for replacement/change checks.
  - Source `modification_time` preserves its original timezone or UTC offset; it is not normalized to Asia/Kolkata or another timezone.
  - A source manifest/snapshot record includes the reporting period and exactly four distinct selected-deck entries.
  - Manifest selection and configured date-prefix selection modes are both representable.
  - Selection prefers an explicit manifest or date-prefix convention and never silently selects the latest file.
  - Exactly four distinct workstream decks are required; missing, duplicate, extra, or ambiguous deck selection fails validation.
  - Deleted files are detected by comparing the current file set with the previous manifest/snapshot rather than by latest-file selection.
  - Invalid periods, mismatched reporting periods, duplicate object keys, duplicate workstreams, and ambiguous candidate sets are rejected.

#### P0A-10 - Define shared data contracts and schemas [Custom Skill]

- **Status:** PASSED - Eight JSON schema files parse and cover deck fields, claims, citations, validation, report, run state, reconciliation, and sanitized errors.

- **Description:** Define shared serializable structures for six-field deck data, claims, deck and slide citations, validation results, report results, run state, reconciliation state, and sanitized errors.
- **Dependencies:** P0A-08, P0A-09.
- **Expected outcome:** Consistent, versionable schemas consumed by P0A-11 through P0A-16 and later Core Features.
- **Acceptance criteria:**
  - All six required template fields are represented.
  - Each deck field is associated with `deck_name`, `slide_position`, and source-field identity where available.
  - `slide_position` is 1-based presentation order and may differ from a printed footer slide number.
  - Citations retain `deck_name` and 1-based `slide_position`; an unavailable citation is explicitly represented as unavailable rather than fabricated.
  - Missing information is distinguishable from inferred progress.
  - Missing fields are represented as missing information and are never converted into inferred achievements, plans, commitments, or progress.
  - Validation results classify pass, fail, and ambiguous outcomes, including fewer than four valid decks, duplicate workstreams/decks, extra candidates, wrong period, wrong file type, missing fields, corrupt/unreadable files, and ambiguous selection.
  - A valid validation result requires exactly four distinct workstream decks and exactly one selected deck for each configured or placeholder workstream slot.
  - Reconciliation state distinguishes unchanged, added, changed, replaced, deleted, and ambiguous objects.
  - Run state supports reporting period, object versions, ETags, content hashes, selected object IDs, outcome status, and idempotency key.
  - Operational records exclude deck text, prompts, report contents, credentials, and attachments.
  - Sanitized error records contain an error code, category, safe message, and optional safe field/object identifier only.
  - Report-model schemas distinguish explicitly reported facts from model-generated summaries and keep RAG status suggestion-only.
  - Schemas round-trip deterministically through JSON and do not require cloud SDK types or external network clients.

#### P0A-11 - Prepare synthetic four-workstream fixtures [Custom Skill]

- **Status:** PASSED - Four positive `.pptx` fixtures and dedicated negative fixtures are present; the suite exercises selection and validation behavior.

- **Description:** Prepare synthetic `.pptx` fixtures for the placeholder workstreams `Workstream A`, `Workstream B`, `Workstream C`, and `Workstream D`, with deterministic reporting-period metadata and positive/negative cases.
- **Dependencies:** P0A-04, P0A-08, P0A-09, P0A-10.
- **Expected outcome:** One valid fixture set for exactly four placeholder workstreams plus reusable negative fixture cases. Real business workstream names remain pending administrator confirmation.
- **Acceptance criteria:**
  - The fixture set uses only `Workstream A`, `Workstream B`, `Workstream C`, and `Workstream D` as placeholder names.
  - Real business workstream names are marked **pending administrator confirmation** and are not invented.
  - Fixtures use `.pptx` only, consistent with P0A-04.
  - Fixtures represent exactly four distinct workstream decks; missing, duplicate, extra, or ambiguous deck sets fail the fixture validation contract.
  - Each workstream deck contains Status, Achievements, Milestones, Risks, Plans, and Owner.
  - Slide positions and reporting-period metadata are deterministic, and slide citations use 1-based presentation order.
  - Positive fixtures cover one valid deck for each placeholder workstream and an explicitly matching reporting period.
  - Negative fixtures cover fewer than four decks, missing fields, invalid file type, wrong period, duplicate workstreams/decks, extra candidates, corrupt files, and ambiguity.
  - All fixtures contain synthetic data and no real confidential project content.

#### P0A-12 - Implement a local manifest/snapshot reconciliation adapter [Custom Skill] [Approach 3]

- **Status:** PASSED - Added, Deleted, Replaced, Changed, Unchanged, Ambiguous, and initialization classifications are implemented and tested.

- **Description:** Prepare a local manifest/snapshot contract that compares the complete current object snapshot with the previous complete snapshot and classifies each object.
- **Dependencies:** P0A-09, P0A-10.
- **Expected outcome:** Deterministic added, changed, replaced, deleted, unchanged, and ambiguous file classifications.
- **Acceptance criteria:**
- **Local structure:** Use a JSON snapshot containing reporting period and complete object records, with `key`, `object_version`, `etag`, `modification_time`, and `content_hash` retained separately.
  - Classification precedence is: (1) added, (2) deleted, (3) replaced, (4) changed, (5) unchanged, then (6) ambiguous.
  - **Added:** classify as added when the key is absent from the previous complete snapshot.
  - **Deleted:** classify as deleted when the key is present in the previous complete snapshot but absent from the current complete snapshot.
  - **Replaced:** classify as replaced when the key exists in both snapshots and its immutable `object_version` changed.
  - **Changed:** classify as changed when the key exists in both snapshots, its immutable `object_version` is the same, and its `content_hash` changed.
  - **Unchanged:** classify as unchanged when the key exists in both snapshots and both its immutable `object_version` and `content_hash` are the same.
  - **Ambiguous:** classify as ambiguous when required immutable version or content-hash metadata is missing or when the metadata is internally conflicting.
  - ETag and modification time remain separate supporting metadata and must not substitute for `object_version` or `content_hash`.
  - Immutable object version and content hash are the reliable comparison identifiers.
  - Missing or conflicting object-version, content-hash, or other required comparison metadata produces `ambiguous`.
  - A missing previous snapshot is `initialization`, not `unchanged`, and is never used to declare the current set complete.
  - Positive and negative reconciliation fixtures cover added, deleted, unchanged, changed, replaced, ambiguous, and missing-snapshot cases.
  - Sanitized reconciliation results contain no deck text or credentials.

#### P0A-13 - Define the local S3-like object discovery adapter [Custom Skill] [Approach 3]

- **Status:** PASSED - Implemented a filesystem-backed local object store with metadata/content separation, manifest/date-prefix selection, reconciliation support, and no network dependencies.

- **Description:** Prepare a local filesystem-backed S3-like object discovery adapter using JSON manifests and synthetic object metadata.
- **Dependencies:** P0A-09, P0A-10, P0A-12.
- **Expected outcome:** A network-free S3-shaped interface for readiness and later adapter implementation.
- **Acceptance criteria:**
- **Local interface:** `list_objects(prefix)`, `get_object(key)`, `get_object_metadata(key)`, `resolve_manifest(manifest_key)`, and `select_by_date_prefix(pattern)` operate only on local files.
  - The documented JSON manifest includes reporting period and exactly four selected-deck entries.
  - `get_object_metadata(key)` returns key, immutable `object_version`, ETag, original modification timestamp with timezone/UTC offset, and content hash.
  - `get_object(key)` returns the actual synthetic fixture content.
  - Fixture content is not included inside metadata records.
  - It supports explicit manifest selection and configured date-prefix selection.
  - It never implicitly selects the latest file.
  - Prefix and manifest candidates are validated against the configured selection settings.
  - It consumes P0A-12 reconciliation results without AWS SDK calls.
  - Exactly four distinct valid workstream decks are required for a positive selection; missing, duplicate, extra, or ambiguous candidates fail.
  - No AWS SDK, credentials, endpoints, HTTP clients, or network access are required.
  - Positive scenarios cover valid manifest and date-prefix selection.
  - Negative scenarios cover missing/extra/duplicate/ambiguous candidates, manifest-period mismatch, out-of-prefix manifests, missing snapshots, unreadable metadata, and `.ppt` candidates.

#### P0A-14 - Define the local Bedrock-like response adapter [Custom Skill]

- **Status:** PASSED - Implemented deterministic JSON response fixtures and validation for valid, malformed, incomplete, unsupported, contradictory, and oversized responses.

- **Description:** Prepare a deterministic Bedrock-like adapter backed only by JSON response fixtures.
- **Dependencies:** P0A-10, P0A-11.
- **Expected outcome:** Local, repeatable response fixtures for later report-generation contracts.
- **Acceptance criteria:**
- **Local interface:** `load_response(name)`, `validate_response(response)`, and `normalize_response(response)` operate only on local JSON fixtures.
  - Fixture types cover valid, malformed, incomplete, unsupported, contradictory, and oversized responses.
  - RAG status in every fixture is `suggested`, never approved or automatically changed.
  - RAG thresholds remain a future administrator decision and are not inferred or invented locally.
  - Valid responses retain required report sections, evidence/rationale, and source deck/1-based slide citations.
  - Malformed, incomplete, unsupported, contradictory, or oversized responses fail safe without a success-shaped report.
  - Missing information remains missing rather than inferred progress or commitment.
  - Sources and slide citations remain separable from model-generated summaries.
  - No external model call, HTTP client, project-content transmission, or Bedrock SDK is used.
  - Fixture text is synthetic and never logged as sensitive source content.

#### P0A-15 - Define the local Microsoft Graph-like adapter [Custom Skill]

- **Status:** PASSED - Implemented synthetic draft/alert JSON contracts with no send method, HTTP implementation, authentication, or network capability.

- **Description:** Prepare a local Graph-like adapter with explicit JSON draft and alert request/response schemas and no external mail activity.
- **Dependencies:** P0A-10.
- **Expected outcome:** Observable local draft and alert records that remain network-free and can never send email.
- **Acceptance criteria:**
- **Local interfaces:** define explicit JSON schemas for `create_draft(request)`, `create_alert(request)`, `DraftResponse`, and `AlertResponse`.
  - Draft requests record synthetic recipients, subject, cover note, attachment metadata, and draft outcome only.
  - Alert requests record a synthetic alert recipient, alert category, safe message, and alert outcome only.
  - Missing-input, processing-failure, and draft-failure scenarios are representable.
  - Sending is impossible: no send operation exists, and the send-attempt count is always zero.
  - No Graph SDK, authentication, HTTP, network, or real mailbox behavior is permitted.
  - Authentication fields, real recipients, credentials, and secrets are absent.
  - Responses use P0A-10 sanitized-error and outcome structures.
  - Positive scenarios create local draft/alert records; negative scenarios reject invalid or sensitive data and never attempt delivery.

#### P0A-16 - Define the local run-state and idempotency adapter [Custom Skill] [Approach 3]

- **Status:** PASSED - Implemented deterministic sorted idempotency-key generation from reporting period, source keys, immutable versions, and content hashes.

- **Description:** Prepare local run-state storage with a deterministic idempotency key derived only from reporting period and sorted source object identifiers.
- **Dependencies:** P0A-09, P0A-10.
- **Expected outcome:** A deterministic local rerun and duplicate-draft prevention contract.
- **Acceptance criteria:**
- **Local interface:** support `create_or_get`, `record_outcome`, `find_by_period`, and `find_by_period_and_sources`.
  - The idempotency key uses the reporting-period start/end and sorted source object keys, immutable versions, and content hashes.
  - Sorting source object keys before key serialization produces a deterministic key independent of input order.
  - Source object keys, immutable versions, and content hashes are included while report content and secrets are excluded.
  - Unchanged period and source inputs resolve to existing run state.
  - Changed source versions or content hashes produce a distinct run key.
  - Repeated unchanged run calls do not create duplicate local draft records.
  - Manual rerun behavior reuses existing state or exits safely for unchanged period and inputs.
  - Run metadata excludes report content, prompts, deck text, attachment content, credentials, secrets, and sensitive operational values.
  - State is local, network-free, and deterministic.
- **Positive scenarios:** first run, unchanged rerun, changed content hash, changed immutable version, and period boundary changes.
- **Negative scenarios:** missing reporting period, missing source keys/versions/hashes, conflicting source metadata, duplicate draft creation, and run records containing prohibited content.

#### P0A-17 - Prepare the repeatable local testing framework [Custom Skill]

- **Status:** PASSED - Comprehensive adapter and security tests execute under Python unittest; 40 tests pass and `pip check` passes.

- **Description:** Establish test discovery, naming, fixtures, isolation, cleanup, security checks, network-isolation checks, dependency validation, and repeatable execution for all Phase 0A contracts and adapters.
- **Dependencies:** P0A-06, P0A-11, P0A-12, P0A-13, P0A-14, P0A-15, P0A-16.
- **Expected outcome:** A repeatable Python `unittest` suite with zero failures and zero errors, mandatory security/network checks, and verified dependencies.
- **Acceptance criteria:**
  - Tests use Python `unittest` and files named `tests/test_*.py`.
  - Tests are automatically discoverable and independent.
  - The explicit test command is `python -m unittest discover -s tests -p "test_*.py"`.
  - `python -m pip check` is mandatory and must pass before P0A-17 is accepted.
  - The unittest suite completes with zero failures and zero errors.
  - Mandatory security and network-isolation tests are executed and not skipped.
  - Fixture setup, isolation, and cleanup are automatic.
  - Positive and negative coverage is included for P0A-08 through P0A-16.
  - P0A-12 tests cover conflicting object-version/content-hash metadata as ambiguous and cover added, deleted, unchanged, changed, replaced, and missing-snapshot cases.
  - P0A-14 uses deterministic JSON fixtures for valid, malformed, incomplete, unsupported, contradictory, and oversized Bedrock responses.
  - P0A-15 tests prove the Graph-like adapter has no send method, HTTP call, or external sending capability and that send-attempt count remains zero.
  - P0A-16 tests prove canonical deterministic idempotency-key serialization using reporting period and sorted source keys, immutable versions, and content hashes.
  - Tests cover synthetic-data handling, secret-free fixtures, sanitized logging, and redaction.
  - Tests verify no network access or cloud credentials are used by local adapters.
  - Skipped, failed, or errored mandatory security or network-isolation tests make P0A-17 fail.

#### P0A-18 - Phase 0A gate: verify local development readiness [Custom Skill]

- **Status:** PASSED - P0A-01 through P0A-17 have supporting evidence, the test suite passes, and no network/cloud/send capability is implemented.

- **Description:** Complete the Phase 0A verification gate before any reporting-engine implementation or cloud integration starts.
- **Dependencies:** P0A-01 through P0A-17.
- **Expected outcome:** A measurable, evidence-backed readiness baseline with an explicit gate status.
- **Gate status:** `BLOCKED` by default.
- **Acceptance criteria:**
  - **CAPTURED EVIDENCE:** Terminal output is captured for `python --version`, `python -m pip --version`, `python -m pip check`, and `python -m unittest discover -s tests -p "test_*.py"`.
  - **PYTHON/PIP:** Actual Python and pip versions are verified from terminal evidence and recorded in the readiness record.
  - **VIRTUAL ENVIRONMENT:** The repository-local `.venv` environment is isolated, activated, verified by separate `sys.prefix` and `sys.base_prefix`, and excluded from Git.
  - **GIT EXCLUSION:** The root `.gitignore` contains `.venv/`.
  - **DEPENDENCY DECISIONS:** P0A-04 and P0A-05 library/licence/version decisions are recorded and compatible with the verified Python runtime.
  - **DEPENDENCY VALIDATION:** `python -m pip check` passes with no broken requirements.
  - **TEST EXECUTION:** `python -m unittest discover -s tests -p "test_*.py"` passes with zero failures and zero errors.
  - **MANDATORY TESTS:** All mandatory security and network-isolation tests execute and are not skipped.
  - **CONFIGURATION/SCHEMAS:** P0A-08 through P0A-10 configuration, reporting-period, source-selection, citation, validation, run-state, reconciliation, and sanitized-error schemas are complete and verified.
  - **FIXTURES:** Four `.pptx` placeholder workstream fixtures are available for Workstream A through Workstream D, with real workstream names still pending administrator confirmation.
  - **ADAPTERS:** P0A-12 through P0A-16 reconciliation and local S3, Bedrock, Graph, and run-state adapters are verified network-free.
  - **P0A ACCEPTANCE:** Every acceptance criterion from P0A-01 through P0A-17 is satisfied and verified with evidence.
  - **SECURITY:** Synthetic fixtures contain no real confidential data or secrets; logs, configuration samples, and fixture records contain no credentials or sensitive content.
  - **NETWORK:** No cloud credentials, network calls, AWS SDK, Bedrock SDK, Graph SDK, HTTP client, or external sending capability is used by Phase 0A.
  - **BOUNDARY:** No reporting engine, report-generation workflow, deck-selection implementation, or cloud integration is implemented.
- **Status rules:**
  - **BLOCKED:** The default status when P0A-18 evidence is incomplete or not yet reviewed.
  - **FAILED:** Set when any mandatory acceptance criterion fails, including dependency, unittest, security, network, evidence, or implementation-boundary failures.
  - **PASSED:** Set only when all P0A-01 through P0A-17 evidence is available, every mandatory criterion passes, and no mandatory test is skipped.
  - PASSED allows Core Features to start.
  - AWS/Microsoft 365 integration remains blocked until Phase 0B passes.

### Phase 0B - Cloud Integration Readiness

AWS, Microsoft 365, and Bedrock integration cannot start until this gate is approved. This phase may proceed after or in parallel with 0A preparation, but integration work remains blocked until approval.

#### Cloud administrator decision blockers

- [ ] [Custom Skill] **Administrator decision:** Confirm the approved AWS account and region.
- [ ] [Custom Skill] **Administrator decision:** Confirm the S3 bucket, prefix, naming convention, manifest format, and weekly file-selection rule.
- [ ] [Custom Skill] **Administrator decision:** Confirm the daily refresh time and behavior for changed or replaced source decks.
- [ ] [Custom Skill] **Administrator decision:** Confirm the Friday 4:00 PM Asia/Kolkata schedule and timezone configuration.
- [ ] [Custom Skill] **Administrator decision:** Confirm stakeholder recipient addresses, the project-manager mailbox, and alert recipient.
- [ ] [Custom Skill] **Administrator decision:** Confirm Microsoft Graph authentication mode, mailbox restrictions, and permissions for draft creation and alert email.
- [ ] [Custom Skill] **Administrator decision:** Confirm the permitted Amazon Bedrock model and region.
- [ ] [Custom Skill] **Administrator decision:** Confirm RAG thresholds and organization-specific status rules.
- [ ] [Custom Skill] **Administrator decision:** Confirm alert, retry, notification, escalation, and recovery behavior.
- [ ] [Custom Skill] **Administrator decision:** Confirm data classification and permitted handling of source decks and generated reports.
- [ ] [Custom Skill] **Administrator decision:** Confirm PDF artifact retention, generated-report cleanup, Lambda-log retention, and dead-letter retention.
- [ ] [Custom Skill] Confirm the target Python Lambda runtime and supported package constraints.

#### Cloud environment and repository setup

- [ ] [Custom Skill] Establish a test AWS environment with isolated S3 objects and non-production mailboxes.
- [ ] [Custom Skill] Establish a test Bedrock configuration or controlled test substitute.
- [ ] [Custom Skill] Configure AWS Secrets Manager or an approved secrets store.
- [ ] [Custom Skill] Define least-privilege IAM roles for refresh, report generation, Bedrock, S3, secrets, logs, and Graph credentials.
- [ ] [Custom Skill] Add infrastructure configuration for Lambda functions, EventBridge schedules, IAM roles, and logging.
- [ ] [Custom Skill] Add infrastructure configuration for CloudWatch metrics, alarms, and dead-letter or equivalent recovery resources.
- [ ] [Custom Skill] Select and add AWS SDK, Bedrock Runtime, Microsoft Graph, and cloud integration dependencies.
- [ ] [Custom Skill] Define cloud dependency versions, Lambda bundle constraints, timeout, memory, and ephemeral-storage requirements.
- [ ] [Custom Skill] Configure test S3 objects and non-production Graph/Outlook test destinations.
- [ ] [Custom Skill] Configure environment-specific cloud configuration without embedding secrets.

#### Cloud configuration contracts

- [ ] [Custom Skill] Define cloud configuration schemas for AWS region, S3 location and selection, schedule, recipients, Bedrock, alerts, retry, retention, and recovery.
- [ ] [Custom Skill] Implement environment-specific cloud configuration validation that fails before processing when required values are missing.
- [ ] [Custom Skill] Implement redacted secret loading from AWS Secrets Manager or the approved equivalent.
- [ ] [Custom Skill] Verify that no credential, tenant, mailbox, or source data secret is stored in source control or sample configuration.
- [ ] [Custom Skill] Define shared structures for cloud run state, selected S3 object versions, error categories, and idempotency records.

#### Phase 0B gate - cloud integration approval

- [ ] [Custom Skill] Verify that all cloud administrator decisions are recorded and approved or have a documented implementation default.
- [ ] [Custom Skill] Verify that test AWS, S3, Bedrock, and Microsoft Graph resources are reachable from the implementation environment.
- [ ] [Custom Skill] Verify that least-privilege roles and Secrets Manager access are available.
- [ ] [Custom Skill] Verify that cloud configuration validation and secret loading work for every environment.
- [ ] [Custom Skill] Verify that selected dependencies support the target Lambda runtime and approved `.pptx` or `.ppt` format.
- [ ] [Custom Skill] Verify that CloudWatch, schedules, alarms, and dead-letter or equivalent recovery resources can be provisioned.
- [ ] [Custom Skill] Verify that no credential, tenant, mailbox, or source data secret is stored in source control or sample configuration.

## 2. Core Features

Core Features may start after Phase 0A approval. Core work must use local implementations or test adapters for object discovery and external services where AWS or Microsoft 365 integration is not available.

### Phase 1 - Local validation and extraction core

#### Reporting period and configuration

- [ ] [Custom Skill] Implement a reporting-period value object or function that calculates the previous Friday through Thursday window. [#1](https://github.com/abhishekaechen/jira-confluence-automation/issues/1)
- [ ] [Custom Skill] Implement configuration loading for S3 location, prefix, file-selection convention, workstream labels, project/team names, recipients, and report settings. [#2](https://github.com/abhishekaechen/jira-confluence-automation/issues/2)
- [ ] [Custom Skill] Define and implement an object-selection abstraction that the local core can test independently of AWS. [Approach 3] [#3](https://github.com/abhishekaechen/jira-confluence-automation/issues/3)
- [ ] [Custom Skill] Implement object metadata capture for object key, version, ETag or equivalent identifier, and modification time. [Approach 3] [#4](https://github.com/abhishekaechen/jira-confluence-automation/issues/4)
- [ ] [Custom Skill] Implement manifest support or configured date-based prefix selection as the canonical file-selection approach. [Approach 3] [#5](https://github.com/abhishekaechen/jira-confluence-automation/issues/5)
- [ ] [Custom Skill] Implement deterministic selection for exactly four valid weekly decks. [Approach 3] [#6](https://github.com/abhishekaechen/jira-confluence-automation/issues/6)

#### Deck extraction and validation

- [ ] [Custom Skill] Implement `.pptx` deck text and field extraction. [Approach 3] [#7](https://github.com/abhishekaechen/jira-confluence-automation/issues/7)
- [ ] [Custom Skill] Implement legacy `.ppt` handling only if approved and only with a documented conversion or parser decision. [Approach 3] [#8](https://github.com/abhishekaechen/jira-confluence-automation/issues/8)
- [ ] [Custom Skill] Validate reporting-period membership for selected deck objects. [Approach 3] [#9](https://github.com/abhishekaechen/jira-confluence-automation/issues/9)
- [ ] [Custom Skill] Validate the expected deck count, file type, and required template fields: [Approach 3] [#10](https://github.com/abhishekaechen/jira-confluence-automation/issues/10)
  - Status
  - Achievements
  - Milestones
  - Risks
  - Plans
  - Owner
- [ ] [Custom Skill] Preserve slide numbers and source references for each extracted claim. [Approach 3] [#11](https://github.com/abhishekaechen/jira-confluence-automation/issues/11)
- [ ] [Custom Skill] Detect missing fields and classify them as missing information rather than inferred progress. [Approach 3] [#12](https://github.com/abhishekaechen/jira-confluence-automation/issues/12)
- [ ] [Custom Skill] Detect duplicate updates and ambiguous or extra candidate files. [Approach 3] [#13](https://github.com/abhishekaechen/jira-confluence-automation/issues/13)
- [ ] [Custom Skill] Stop validation safely when a deck is invalid or ambiguous. [Approach 3] [#14](https://github.com/abhishekaechen/jira-confluence-automation/issues/14)
- [ ] [Custom Skill] Produce structured, non-sensitive validation results for operational logging. [#15](https://github.com/abhishekaechen/jira-confluence-automation/issues/15)
- [ ] [Custom Skill] Implement a canonical claim/citation model shared by extraction, Bedrock validation, PDF rendering, and tests. [#16](https://github.com/abhishekaechen/jira-confluence-automation/issues/16)
- [ ] [Custom Skill] Define and implement refresh behavior for changed or replaced objects. [Approach 3] [#17](https://github.com/abhishekaechen/jira-confluence-automation/issues/17)

#### Refresh core interface

- [ ] [Custom Skill] **Core interface:** Implement newly added or changed object discovery behind an abstraction, initially backed by local fixtures or a test adapter. [Approach 3] [#18](https://github.com/abhishekaechen/jira-confluence-automation/issues/18)
- [ ] [Custom Skill] Implement refresh validation that accepts or rejects deck objects without generating a stakeholder report. [Approach 3] [#19](https://github.com/abhishekaechen/jira-confluence-automation/issues/19)
- [ ] [Custom Skill] Implement reconciliation of objects changed or replaced after daily refresh and before weekly report generation. [Approach 3] [#20](https://github.com/abhishekaechen/jira-confluence-automation/issues/20)
- [ ] [Custom Skill] Revalidate the selected deck set immediately before report generation. [Approach 3] [#21](https://github.com/abhishekaechen/jira-confluence-automation/issues/21)

### Phase 2 - Report generation core

#### Source-to-claim extraction

- [ ] [Custom Skill] Extract executive-summary facts, milestones and deliverables, completed work, planned work, risks, and blockers. [Approach 3]
- [ ] [Custom Skill] Preserve one source deck and slide citation for each extracted claim where available. [Approach 3]
- [ ] [Custom Skill] Distinguish explicitly reported facts from model-generated summaries. [Approach 3]
- [ ] [Custom Skill] Identify missing information and avoid inventing progress or commitments. [Approach 3]

#### Bedrock report structure

- [ ] [Custom Skill] Define and enforce a validated report-generation response structure.
- [ ] [Custom Skill] Implement a Bedrock request that submits only approved extracted content and reporting-period context. [Approach 3]
- [ ] [Custom Skill] Implement a prompt that requires concise senior-leader language and prohibits unsupported claims.
- [ ] [Custom Skill] Request Bedrock evidence and rationale for a suggested RAG status. [Approach 3]
- [ ] [Custom Skill] Validate Bedrock responses for required sections, RAG format, source references, malformed output, and unsupported claims.
- [ ] [Custom Skill] Clearly mark model-generated summaries as summaries rather than independently verified facts. [Approach 3]
- [ ] [Custom Skill] Prevent model output from changing or approving RAG status.
- [ ] [Custom Skill] Include missing-information notices where source fields or slides are unavailable. [Approach 3]
- [ ] [Custom Skill] Implement bounded prompt and result size and safe handling of unexpected model output.

#### PDF rendering

- [ ] [Custom Skill] Implement PDF rendering with project/team names and approved branding. [Approach 3]
- [ ] [Custom Skill] Include executive summary and a clearly suggested RAG status. [Approach 3]
- [ ] [Custom Skill] Include milestones and deliverables, work completed, planned work, and dedicated risks and blockers. [Approach 3]
- [ ] [Custom Skill] Include source deck and slide citations for extracted claims where available. [Approach 3]
- [ ] [Custom Skill] Mark RAG as suggested and requiring project-manager confirmation.
- [ ] [Custom Skill] Include report metadata without sensitive source content.
- [ ] [Custom Skill] Return a structured report-generation result for draft creation and monitoring.

### Phase 3 - Run control and recovery core

- [ ] [Custom Skill] Design an idempotency key from reporting period and source-object versions. [Approach 3]
- [ ] [Custom Skill] Implement persisted or derived run state to prevent duplicate Outlook drafts for unchanged inputs.
- [ ] [Custom Skill] Implement manual rerun support that reuses existing output or exits safely for an unchanged reporting period.
- [ ] [Custom Skill] Implement bounded retries for transient AWS, Bedrock, PDF, and Microsoft Graph failures.
- [ ] [Custom Skill] Implement retry classifications for transient, validation, authentication, configuration, and permanent errors.
- [ ] [Custom Skill] Implement a dead-letter or equivalent recovery mechanism for failed report-generation runs.
- [ ] [Custom Skill] Implement safe cleanup of temporary decks and generated PDFs. [Approach 3]
- [ ] [Custom Skill] Implement retention behavior for generated artifacts according to approved policy. [Approach 3]
- [ ] [Custom Skill] Record run outcome, reporting period, selected object identifiers/versions, and error category. [Approach 3]
- [ ] [Custom Skill] Ensure logs never contain deck text, prompts, extracted text, report contents, credentials, or attachment contents.

### Phase gate - local core approval

- [ ] [Custom Skill] Demonstrate that reporting-period calculation matches Friday-through-Thursday requirements.
- [ ] [Custom Skill] Demonstrate validation success for exactly four valid decks. [Approach 3]
- [ ] [Custom Skill] Demonstrate rejection of fewer than four decks and ambiguous candidates. [Approach 3]
- [ ] [Custom Skill] Demonstrate that citations and missing-information markers survive report generation. [Approach 3]
- [ ] [Custom Skill] Demonstrate that rerun behavior and idempotency keys are deterministic.
- [ ] [Custom Skill] Demonstrate that source content and credentials are excluded from core logs.

## 3. Integration

AWS and Microsoft 365 Integration starts only after the Phase 0B gate is approved. The following tasks must not begin before 0B approval.

### Phase 4 - AWS refresh and report integration

#### Daily refresh integration

- [ ] [Custom Skill] Implement the refresh Lambda entry point after the refresh core interface is approved. [Approach 3]
- [ ] [Custom Skill] Connect an EventBridge Scheduler rule to the daily refresh Lambda.
- [ ] [Custom Skill] Configure the administrator-approved daily execution time.
- [ ] [Custom Skill] Implement real S3 object discovery for newly added or changed objects. [Approach 3]
- [ ] [Custom Skill] Implement S3 read access limited to the configured bucket and prefix.
- [ ] [Custom Skill] Validate discovered objects using the core validation implementation. [Approach 3]
- [ ] [Custom Skill] Keep refresh from generating or sending a stakeholder report.
- [ ] [Custom Skill] Persist or expose refresh outcomes for monitoring and recovery. [Approach 3]
- [ ] [Custom Skill] Configure refresh Lambda timeout, memory, ephemeral storage, and retry behavior.
- [ ] [Custom Skill] Publish refresh success/failure metrics.
- [ ] [Custom Skill] Create an operational alert for refresh failures or invalid source data.

#### Weekly report integration

- [ ] [Custom Skill] Implement the report-generation Lambda entry point after core report contracts are implemented. [Approach 3]
- [ ] [Custom Skill] Connect an EventBridge Scheduler rule to Friday 4:00 PM Asia/Kolkata.
- [ ] [Custom Skill] Configure explicit timezone handling in infrastructure rather than assuming host timezone.
- [ ] [Custom Skill] Select and revalidate the previous Friday-through-Thursday reporting-period deck set. [Approach 3]
- [ ] [Custom Skill] Invoke Bedrock using only the approved model and region. [Approach 3]
- [ ] [Custom Skill] Render the final PDF in the Lambda or approved execution environment. [Approach 3]
- [ ] [Custom Skill] Configure weekly Lambda timeout, memory, ephemeral storage, and retry behavior.
- [ ] [Custom Skill] Publish report success/failure and missing-input metrics.

#### Microsoft 365 integration

- [ ] [Custom Skill] Implement Microsoft Graph authentication using the approved Entra application.
- [ ] [Custom Skill] Restrict Graph permissions and mailbox access to approved draft and alert operations.
- [ ] [Custom Skill] Implement Outlook draft creation addressed to configured recipients.
- [ ] [Custom Skill] Add a brief cover note to the email body.
- [ ] [Custom Skill] Attach the generated PDF to the draft.
- [ ] [Custom Skill] Verify that the integration never sends the stakeholder report.
- [ ] [Custom Skill] Implement project-manager operational alerts for missing inputs and processing or draft failures.
- [ ] [Custom Skill] Confirm whether alert delivery requires separate send-mail permission.
- [ ] [Custom Skill] Implement Graph response validation and bounded retries.
- [ ] [Custom Skill] Ensure Graph and authentication failures are logged only as sanitized error categories.

#### Operational integration

- [ ] [Custom Skill] Configure CloudWatch logs with structured, non-sensitive fields.
- [ ] [Custom Skill] Configure CloudWatch metrics for refresh, report generation, missing inputs, Bedrock, PDF, Graph, and missed schedules.
- [ ] [Custom Skill] Configure alarms for missed schedules, failed runs, missing inputs, and draft-creation errors.
- [ ] [Custom Skill] Implement the approved dead-letter or equivalent recovery mechanism.
- [ ] [Custom Skill] Integrate alert delivery with the project-manager mailbox.
- [ ] [Custom Skill] Implement an administrator configuration interface or controlled deployment mechanism for labels, recipients, S3 selection, and project names.
- [ ] [Custom Skill] Add environment-specific startup configuration validation.
- [ ] [Custom Skill] Verify credentials are sourced from Secrets Manager or an approved equivalent.
- [ ] [Custom Skill] Configure encryption and log-retention settings according to approved policy.

### Phase gate - AWS and Microsoft 365 integration approval

- [ ] [Custom Skill] Verify the daily and Friday schedules fire in Asia/Kolkata without report generation during refresh.
- [ ] [Custom Skill] Verify refresh and report Lambda IAM permissions follow least privilege.
- [ ] [Custom Skill] Verify successful draft creation in a non-production mailbox.
- [ ] [Custom Skill] Verify operational alerts reach the project manager without exposing source content.
- [ ] [Custom Skill] Verify encryption, secrets, log retention, and temporary-artifact cleanup settings.
- [ ] [Custom Skill] Verify changed-object refresh, weekly revalidation, and reconciliation behave deterministically. [Approach 3]

## 4. Testing

### Unit and component tests

- [ ] [Custom Skill] Test reporting-period calculation across month, year, and timezone boundaries.
- [ ] [Custom Skill] Test S3 object discovery adapters for added, changed, replaced, deleted, and duplicate objects. [Approach 3]
- [ ] [Custom Skill] Test manifest-based and date-based deck selection. [Approach 3]
- [ ] [Custom Skill] Test `.pptx` extraction for all required template fields. [Approach 3]
- [ ] [Custom Skill] Test source citations with available slide numbers and missing slide references. [Approach 3]
- [ ] [Custom Skill] Test required-field validation and missing-field classification. [Approach 3]
- [ ] [Custom Skill] Test rejection of fewer than four valid decks. [Approach 3]
- [ ] [Custom Skill] Test rejection of extra candidates and duplicate updates. [Approach 3]
- [ ] [Custom Skill] Test invalid file types and corrupted deck files. [Approach 3]
- [ ] [Custom Skill] Test deterministic and ambiguous file-selection behavior. [Approach 3]
- [ ] [Custom Skill] Test Bedrock response validation for complete, partial, malformed, unsupported, and excessive output.
- [ ] [Custom Skill] Test RAG suggestions, evidence, rationale, and the project-manager confirmation boundary.
- [ ] [Custom Skill] Test PDF output structure and omission of unsupported claims. [Approach 3]
- [ ] [Custom Skill] Test idempotency keys for reporting period plus source-object versions. [Approach 3]
- [ ] [Custom Skill] Test manual rerun behavior for unchanged and changed inputs.
- [ ] [Custom Skill] Test retry classification, retry limits, and dead-letter behavior.
- [ ] [Custom Skill] Test temporary-file cleanup and retention decisions. [Approach 3]
- [ ] [Custom Skill] Test configuration loading and redacted secret handling.
- [ ] [Custom Skill] Test refresh reconciliation for changed or replaced decks. [Approach 3]

### Integration tests

- [ ] [Custom Skill] Test the daily refresh Lambda with representative S3 objects. [Approach 3]
- [ ] [Custom Skill] Test the weekly Lambda with exactly four valid decks. [Approach 3]
- [ ] [Custom Skill] Test the weekly Lambda with fewer than four valid decks. [Approach 3]
- [ ] [Custom Skill] Test selection ambiguity and ensure no draft is created. [Approach 3]
- [ ] [Custom Skill] Test the Lambda-to-Bedrock integration with the permitted model and region. [Approach 3]
- [ ] [Custom Skill] Test PDF generation in the Lambda runtime environment. [Approach 3]
- [ ] [Custom Skill] Test Graph draft creation in a non-production mailbox.
- [ ] [Custom Skill] Test Graph operational alerts for missing inputs and processing failures.
- [ ] [Custom Skill] Test Graph draft-creation failures and alert delivery.
- [ ] [Custom Skill] Test transient AWS, Bedrock, PDF, and Graph retry behavior.
- [ ] [Custom Skill] Test CloudWatch metrics and sanitized structured logs.
- [ ] [Custom Skill] Test EventBridge daily and Friday schedules in the deployed environment.
- [ ] [Custom Skill] Test Secrets Manager and IAM permissions.
- [ ] [Custom Skill] Test duplicate reruns and verify that only one draft is created.
- [ ] [Custom Skill] Test changed-deck behavior between refresh and report generation. [Approach 3]
- [ ] [Custom Skill] Test encryption, log retention, and artifact cleanup. [Approach 3]

### Acceptance tests

- [ ] [Custom Skill] Verify daily refresh detects and validates changed objects without creating a report. [Approach 3]
- [ ] [Custom Skill] Verify Friday execution processes the previous Friday-through-Thursday period.
- [ ] [Custom Skill] Verify exactly four valid selected decks produce a PDF with all required sections and citations where available. [Approach 3]
- [ ] [Custom Skill] Verify RAG is explicitly a suggestion with evidence and remains subject to project-manager confirmation. [Approach 3]
- [ ] [Custom Skill] Verify a successful run creates an Outlook draft addressed to configured recipients with a cover note and PDF attachment.
- [ ] [Custom Skill] Verify no stakeholder report is sent automatically.
- [ ] [Custom Skill] Verify fewer than four valid decks create no draft and trigger a project-manager alert. [Approach 3]
- [ ] [Custom Skill] Verify ambiguous selection creates no draft and triggers a project-manager alert. [Approach 3]
- [ ] [Custom Skill] Verify processing failures create a project-manager alert and do not expose source content or credentials.
- [ ] [Custom Skill] Verify draft-creation failures are logged and surfaced.
- [ ] [Custom Skill] Verify rerunning unchanged inputs creates no duplicate draft.
- [ ] [Custom Skill] Verify administrator configuration changes labels, recipients, S3 selection, project/team names, and deck labels without code edits.
- [ ] [Custom Skill] Verify invalid or changed objects are reconciled without partial stakeholder reports. [Approach 3]
- [ ] [Custom Skill] Verify retention and cleanup behavior for temporary files, PDFs, logs, and stored artifacts. [Approach 3]
- [ ] [Custom Skill] Verify missed schedules, failed runs, missing inputs, and draft failures trigger configured monitoring.
- [ ] [Custom Skill] Verify `.pptx` support meets the approved format boundary; verify `.ppt` behavior only if approved. [Approach 1]
- [ ] [Custom Skill] Measure the agreed success target for schedule reliability or report-processing quality. [Approach 3]
- [ ] [Custom Skill] Perform a production-readiness security and privacy review. [Approach 2]

### Phase gate - test acceptance

- [ ] [Custom Skill] Confirm all acceptance criteria pass in the test environment.
- [ ] [Custom Skill] Confirm known open risks and deferred cases have explicit owners and disposition. [Approach 2]
- [ ] [Custom Skill] Confirm evidence for schedule, validation, draft, alert, idempotency, recovery, and security behavior is recorded. [Approach 2]
- [ ] [Custom Skill] Confirm the administrator-approved configuration and test mailbox values are documented without secrets. [Approach 1]

## 5. Documentation

### Administrator documentation

- [ ] [Custom Skill] Document AWS account, region, S3, prefix, and file-selection configuration.
- [ ] [Custom Skill] Document the reporting-period and deck-naming rules.
- [ ] [Custom Skill] Document required deck template fields and supported file formats.
- [ ] [Custom Skill] Document workstream labels and project/team name configuration.
- [ ] [Custom Skill] Document stakeholder recipient and project-manager mailbox configuration.
- [ ] [Custom Skill] Document Microsoft Entra application, Graph permissions, and mailbox restrictions.
- [ ] [Custom Skill] Document Bedrock model, region, RAG rules, and prompt/result constraints.
- [ ] [Custom Skill] Document PDF branding and output customization.
- [ ] [Custom Skill] Document alert recipient, retries, notification, escalation, and recovery behavior.
- [ ] [Custom Skill] Document secret storage and credential rotation.
- [ ] [Custom Skill] Document data classification, retention, cleanup, and artifact-handling requirements.

### Operations documentation

- [ ] [Custom Skill] Document daily refresh operation and the confirmed execution time.
- [ ] [Custom Skill] Document Friday report-generation schedule and reporting window.
- [ ] [Custom Skill] Document manual rerun procedure and idempotency behavior.
- [ ] [Custom Skill] Document monitoring dashboards and alert meanings.
- [ ] [Custom Skill] Document incident recovery, retry, and dead-letter procedures.
- [ ] [Custom Skill] Document temporary-file cleanup and retention policy.
- [ ] [Custom Skill] Document log review constraints and prohibited sensitive fields.
- [ ] [Custom Skill] Document IAM and least-privilege review procedures.
- [ ] [Custom Skill] Document changed/replaced deck reconciliation and recovery.

### Delivery and maintenance documentation

- [ ] [Custom Skill] Document deployment steps and environment promotion.
- [ ] [Custom Skill] Document infrastructure rollback and recovery steps.
- [ ] [Custom Skill] Document test data setup and cleanup.
- [ ] [Custom Skill] Document known limitations, including legacy `.ppt` support if deferred.
- [ ] [Custom Skill] Document RAG review as project-manager confirmation rather than automated approval.
- [ ] [Custom Skill] Document out-of-scope integrations and future requirement boundaries.
- [ ] [Custom Skill] Create an implementation checklist for production readiness.

## Out of Scope

The following requirements remain excluded and should not be implemented as backlog deliverables:

- Automatically sending the stakeholder report.
- Integrations with Jira, GitHub/GitLab, Azure DevOps, chat platforms, or spreadsheets.
- Editing or writing back to source PowerPoint decks.
- Automatically approving or changing project RAG status.
- Budget, effort, or resource reporting unless added in a later requirements update.

## Module 19 – GitHub Coding Agent Delegation Candidates

- **Issue #1 – Reporting-period calculation:** A bounded date-window calculation with deterministic inputs and outputs, making boundary cases straightforward to test.
- **Issue #2 – Configuration loading:** A contained parsing and validation task; valid, missing, and malformed settings can be tested without external services.
- **Issue #7 – PPTX extraction:** Extraction can be scoped to `.pptx` fixtures with expected text and fields, enabling repeatable tests.
- **Issue #10 – Deck validation:** Required-field, file-type, and deck-count checks have clear pass/fail cases that can be tested with sample decks.
- **Issue #15 – Structured validation results:** A focused output-shape task whose fields and serialization can be verified with deterministic test results.
