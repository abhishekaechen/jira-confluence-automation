# Module 18 Browser QA Report

## 1. Executive Summary

- **Application:** Jira/Confluence Automation learning prototype
- **Application URL:** http://localhost:5173/
- **Testing approach:** Browser-driven inspection and synthetic workflow testing
  using Chrome DevTools MCP on Windows.
- **Overall outcome:** TC-01, TC-02, and TC-04 passed. The valid synthetic
  workflow produced a successful simulated operation and a matching status
  lookup. These results cover the scenarios exercised in this session, not
  every feature or production readiness.

## 2. Environment

- **Browser:** Google Chrome 158.0.8127.109.
- **MCP:** The workspace [VS Code configuration](../.vscode/mcp.json) launches
  `chrome-devtools-mcp@latest` through `npx` with `--autoConnect`. Chrome
  DevTools MCP successfully accessed the browser and performed the QA steps.
- **Frontend:** React/Vite, accessed at http://localhost:5173/.
- **Backend:** Local Express API, published by the documented Compose setup at
  http://localhost:3001/. The frontend proxies `/api` requests to it. The
  backend listens on port 3000 inside its container.
- **Database:** PostgreSQL stores operation metadata. The local Compose
  configuration uses PostgreSQL 15. During the earlier readiness check, the
  Docker daemon was unavailable; during browser QA, the application and its
  API responded, and a read-only database check succeeded. These observations
  describe the respective times checked, not current service status.

See the [application README](../work/jira-confluence-automation/README.md)
for startup instructions and implementation limitations.

## 3. Pages Inspected

All pages displayed the application title, **Local Learning Prototype**,
**MOCK ENVIRONMENT**, and navigation buttons for Preview, Confirmation, and
Operation Status. The mock identity was identified as a local selector, not
authentication.

### Preview

- **Headings:** Issue Preview, Reviewed issue snapshot, and Mock destination.
- **Form and controls:** Editable Jira Issue ID field, enabled Preview button,
  and read-only mock identity field.
- **Observed content:** For `DEMO-42`, the snapshot displayed the issue ID,
  summary `Synthetic deployment readiness check`, status `In Progress`,
  synthetic description, source reference `mock-jira:DEMO-42`, and mock
  Confluence destination. A fresh page instead displayed the Preview Details
  prompt.

### Confirmation

- **Headings:** Confirm Operation, Reviewed issue snapshot, Mock destination,
  and Confirmation.
- **Content:** The previously reviewed synthetic issue and destination, plus
  text explaining that confirmation submits the preview to the local mock
  service and that the reviewed fields cannot be edited on this screen.
- **Controls:** Confirm and Cancel were enabled for a valid preview.
  Confirmation navigation was disabled on a fresh page without a preview.
  After the TC-04 submission, the button displayed `Confirmation submitted`
  and was disabled.

### Operation Status

- **Headings:** Operation Status and Operation details.
- **Form and controls:** Required, editable Operation ID field; enabled Check
  Status button; and read-only mock identity field.
- **Content:** Instructions to look up an operation owned by the mock user.
  The TC-04 lookup displayed the operation ID, preview ID, `succeeded` status,
  and simulated page reference.

## 4. Test Cases and Results

| Test | Scenario and observed result | Result |
| --- | --- | --- |
| TC-01 | `DEMO-42` displayed the expected synthetic issue details and mock destination. | PASS |
| TC-02 | `INVALID-999` returned `Preview unavailable` and `The requested resource was not found.` Confirmation remained disabled; no operation request was observed. | PASS |
| TC-04 | A `DEMO-42` preview was confirmed once; the mock operation succeeded and its status lookup returned `succeeded`. | PASS |

An additional unconfirmed-preview check observed no operation-creation request.
A read-only database query found zero operations for that specific preview.
It did not test confirmation cancellation through the Cancel button.

## 5. End-to-End Test Evidence

- **Jira issue:** `DEMO-42`
- **Operation ID:** `dd4a3794-4875-4604-b2f6-539141b2b7f5`
- **Simulated page reference:** `8d198537-d0d8-4212-8299-5a9d22ca3bf1`
- **Operation status:** `succeeded`
- **Network responses:** `POST /api/previews` returned 201;
  `POST /api/operations` returned 201; and the operation status `GET` returned
  200. One operation submission was observed in the test tab.
- **UI result:** `Simulated page created`; the status lookup displayed the same
  operation ID and simulated page reference.

## 6. Browser Console

No unexpected JavaScript errors or warnings were observed during the
successful end-to-end test. TC-02 produced an expected HTTP 404 resource error
for the invalid issue preview; no JavaScript exception was observed.

## 7. Defects and Fixes

- No new application defects were identified in the exercised scenarios.
- No source-code fixes were required or made for this QA session.
- No bug-fix commits were made.

## 8. Screenshot Evidence

Chrome DevTools MCP captured screenshots of the Preview, Confirmation, and
Operation Status pages in the session, including the final successful status
lookup. The screenshots were shown in the conversation and were not saved as
project files during this session.

Some full-page captures timed out; viewport captures were used as fallbacks for
Preview and Confirmation during TC-04 and for Preview and Operation Status
during page inspection. The final TC-04 status lookup was captured full-page.
Viewport captures may not show content below the fold; the page snapshots and
network responses provided additional evidence.

## 9. Regression Test Suite

The following are reusable scenarios, not claims that every case was executed
in this session. Use only a designated local synthetic environment and obtain
approval before creating operations.

| Scenario | Steps and expected result | Session coverage |
| --- | --- | --- |
| Valid issue preview | Preview `DEMO-42`; verify the synthetic issue fields and mock destination. | Executed: TC-01 PASS. |
| Invalid issue preview | Preview `INVALID-999`; verify an appropriate error and no operation request. | Executed: TC-02 PASS. |
| Confirmation without a valid preview | Open a fresh page without submitting a preview; verify Confirmation is disabled. | Disabled state observed; no attempt to force access. |
| Simulated operation creation | With approval, preview a valid issue and confirm once; verify the returned outcome and page reference. | Executed: TC-04 PASS. |
| Operation status lookup | Look up a newly created synthetic operation by ID; verify status and reference match the confirmation. | Executed: TC-04 PASS. |
| Missing or invalid operation ID | Try a missing or malformed ID; verify appropriate validation or error handling and no operation creation. | Not tested in this session. |
| Repeated confirmation | In an approved isolated test, repeat a confirmation for the same preview and verify no duplicate operation or simulated page is created. Do not retry an uncertain outcome. | Not tested in this session. |
| Browser console | Inspect console errors and warnings throughout the workflow; distinguish expected HTTP failures from unexpected JavaScript errors. | Inspected for TC-02 and TC-04. |

## 10. Current Application Status and Known Limitations

The observed valid-preview, invalid-preview, single-confirmation, and
operation-status lookup scenarios passed when tested. Untested cases include
the Cancel button, invalid operation-ID handling, repeated confirmation, and
failure or uncertainty paths; no pass result is claimed for them.

Jira and Confluence integrations are simulated with local synthetic fixtures
and mock adapters; no real Jira or Confluence integration was exercised.
Preview snapshots and simulated page evidence are held in memory and can be
lost on backend restart; PostgreSQL retains operation metadata. The fixed mock
identity is not real authentication. The application is a learning prototype,
not a production-ready integration or security boundary.
