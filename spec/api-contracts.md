# Local Application API Contracts

**Status**: T005 contract for the local learning prototype. This is a mock-only
application API contract, not a Jira, Confluence, or production API contract.
The [specification](./specification.md) and [implementation plan](./plan.md)
remain authoritative for scope and workflow behavior.

## Shared Conventions

- All three endpoints are local application endpoints. No endpoint contacts
  Jira or Confluence or publishes a page.
- Requests with a body use `Content-Type: application/json`. JSON request
  objects reject properties not listed in their schema. A malformed JSON body
  is an invalid request.
- Every request requires `X-Mock-User-Id`, containing the UUIDv4 identifier of
  one of the fixed synthetic users. This is an explicitly impersonable local
  identity selector, not authentication, a credential, or a production
  security control. It is not accepted from request JSON.
- Missing or unknown mock identity returns `401`. A known identity that does
  not own the requested preview or operation receives the same `404` as an
  unknown resource, so resource existence is not disclosed. The owner ID is
  never returned in API responses.
- API identifiers backed by operation metadata are UUIDv4 values. Responses
  use lowercase canonical UUID strings. UUID validation is not proof that an
  identifier is secret or trusted.
- Response bodies are JSON. Error messages are fixed, safe descriptions; they
  do not include stack traces, SQL details, source/page content, identities,
  credentials, or adapter internals.
- Preview snapshots and mock page content are temporary and are not stored in
  the operation metadata database. Operation responses expose metadata only.

## JSON Schemas

The following schemas use JSON Schema Draft 2020-12. UUIDv4 patterns are
case-insensitive on input; output UUIDs are lowercase. No maximum issue-ID
length or fixture-specific issue-ID character set is established yet.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "uuidV4": {
      "type": "string",
      "format": "uuid",
      "pattern": "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"
    },
    "previewRequest": {
      "type": "object",
      "additionalProperties": false,
      "required": ["issueId"],
      "properties": {
        "issueId": {
          "type": "string",
          "minLength": 1,
          "pattern": ".*\\S.*",
          "description": "Trimmed before fixture lookup; must not be empty or whitespace-only."
        }
      }
    },
    "previewResponse": {
      "type": "object",
      "additionalProperties": false,
      "required": ["previewId", "issue", "missingFields", "destination"],
      "properties": {
        "previewId": { "$ref": "#/$defs/uuidV4" },
        "issue": {
          "type": "object",
          "additionalProperties": false,
          "required": ["issueId", "title", "status", "description", "sourceReference"],
          "properties": {
            "issueId": { "type": "string", "minLength": 1 },
            "title": { "type": ["string", "null"], "minLength": 1 },
            "status": { "type": ["string", "null"], "minLength": 1 },
            "description": { "type": ["string", "null"], "minLength": 1 },
            "sourceReference": { "type": "string", "minLength": 1 }
          }
        },
        "missingFields": {
          "type": "array",
          "uniqueItems": true,
          "items": { "enum": ["title", "status", "description"] },
          "description": "Names of fields whose corresponding issue value is null, ordered title, status, description."
        },
        "destination": {
          "type": "object",
          "additionalProperties": false,
          "required": ["id", "name"],
          "properties": {
            "id": { "type": "string", "minLength": 1 },
            "name": { "type": "string", "minLength": 1 }
          }
        }
      }
    },
    "operationRequest": {
      "type": "object",
      "additionalProperties": false,
      "required": ["previewId"],
      "properties": {
        "previewId": { "$ref": "#/$defs/uuidV4" }
      }
    },
    "operation": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "operationId",
        "previewId",
        "status",
        "simulatedPageReference",
        "safeErrorCategory"
      ],
      "properties": {
        "operationId": { "$ref": "#/$defs/uuidV4" },
        "previewId": { "$ref": "#/$defs/uuidV4" },
        "status": {
          "enum": ["pending", "succeeded", "failed", "uncertain"]
        },
        "simulatedPageReference": {
          "oneOf": [
            { "$ref": "#/$defs/uuidV4" },
            { "type": "null" }
          ]
        },
        "safeErrorCategory": {
          "oneOf": [
            {
              "enum": ["adapter_failure", "rate_limited", "uncertain_outcome"]
            },
            { "type": "null" }
          ]
        }
      }
    },
    "errorResponse": {
      "type": "object",
      "additionalProperties": false,
      "required": ["error"],
      "properties": {
        "error": {
          "type": "object",
          "additionalProperties": false,
          "required": ["category", "message"],
          "properties": {
            "category": {
              "enum": [
                "invalid_request",
                "unauthenticated",
                "not_found",
                "preview_not_confirmable",
                "adapter_failure",
                "rate_limited",
                "service_unavailable",
                "internal_error"
              ]
            },
            "message": { "type": "string", "minLength": 1 }
          }
        }
      }
    },
    "operationFailureResponse": {
      "type": "object",
      "additionalProperties": false,
      "required": ["error", "operation"],
      "properties": {
        "error": {
          "type": "object",
          "additionalProperties": false,
          "required": ["category", "message"],
          "properties": {
            "category": { "enum": ["adapter_failure", "rate_limited"] },
            "message": { "type": "string", "minLength": 1 }
          }
        },
        "operation": { "$ref": "#/$defs/operation" }
      }
    }
  }
}
```

### Validation and Nullability

- `POST /api/previews` trims `issueId` before lookup. It must contain at least
  one non-whitespace character. An unknown or inaccessible fixture is not
  distinguished from a missing one. The response's `issue.issueId` is the
  matched fixture ID after this normalization.
- A source field is missing when unavailable or empty; it is returned as
  `null` and its name appears once in `missingFields`. Non-missing source text
  is returned as supplied by the synthetic fixture. `sourceReference` is
  always a non-empty synthetic string.
- `title` is the source summary. A preview with `title: null` can be returned
  but cannot be confirmed. Missing status or description does not block
  confirmation.
- `previewId`, `operationId`, and a known `simulatedPageReference` are UUIDv4
  values, matching the T004 repository validation. The operation response
  fields `simulatedPageReference` and `safeErrorCategory` are always present;
  use JSON `null` when not applicable.
- Operation field invariants:
  - `pending`: page reference and safe error category are `null`.
  - `succeeded`: page reference is a UUIDv4 and safe error category is `null`.
  - `failed`: page reference is `null`; category is `adapter_failure` or
    `rate_limited`.
  - `uncertain`: page reference is `null`; category is `uncertain_outcome`.
- Persisted `safeErrorCategory` values are limited to
  `adapter_failure`, `rate_limited`, and `uncertain_outcome`, exactly as
  accepted by the T004 repository. The broader error-response categories are
  not persisted as operation metadata.

## `POST /api/previews`

Creates an owner-bound, immutable, temporary preview snapshot. It does not
create a simulated page.

**Example request** — the body is `application/json`; every request also
includes the required mock identity header:

```http
POST /api/previews HTTP/1.1
Content-Type: application/json
X-Mock-User-Id: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa

{"issueId":"DEMO-42"}
```

The exact request-body schema is `previewRequest` above:

```json
{
  "issueId": "DEMO-42"
}
```

**Success** — `201 Created`, `PreviewResponse`:

```json
{
  "previewId": "11111111-1111-4111-8111-111111111111",
  "issue": {
    "issueId": "DEMO-42",
    "title": "Weekly deployment readiness",
    "status": "In Progress",
    "description": "Synthetic description for the learning prototype.",
    "sourceReference": "mock-jira:DEMO-42"
  },
  "missingFields": [],
  "destination": {
    "id": "mock-destination",
    "name": "Mock Confluence destination"
  }
}
```

**Failure statuses**:

| Status | Error category | Meaning |
|---|---|---|
| `400 Bad Request` | `invalid_request` | Malformed JSON, missing/extra property, non-string `issueId`, or empty/whitespace-only value. |
| `401 Unauthorized` | `unauthenticated` | Missing or unknown `X-Mock-User-Id`. |
| `404 Not Found` | `not_found` | Synthetic issue is unknown or inaccessible. |
| `415 Unsupported Media Type` | `invalid_request` | Request body is not `application/json`. |
| `429 Too Many Requests` | `rate_limited` | Mock adapter reports a rate limit. |
| `502 Bad Gateway` | `adapter_failure` | Mock source adapter reports a definitive failure. |
| `503 Service Unavailable` | `service_unavailable` | Required local dependency is unavailable. |
| `500 Internal Server Error` | `internal_error` | Unexpected failure; details are not exposed. |

Example safe failure:

```json
{
  "error": {
    "category": "not_found",
    "message": "The requested resource was not found."
  }
}
```

## `POST /api/operations`

Confirms the preview identified by `previewId`. Sending this request represents
the learner's explicit confirmation; there is no separate `confirmed` flag.
The backend validates preview ownership and claims at most one operation for
that preview before invoking the mock creator.

**Example request** — the body is `application/json`; every request also
includes the required mock identity header:

```http
POST /api/operations HTTP/1.1
Content-Type: application/json
X-Mock-User-Id: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa

{"previewId":"11111111-1111-4111-8111-111111111111"}
```

The exact request-body schema is `operationRequest` above:

```json
{
  "previewId": "11111111-1111-4111-8111-111111111111"
}
```

**Newly succeeded operation** — `201 Created`, `Operation`:

```json
{
  "operationId": "22222222-2222-4222-8222-222222222222",
  "previewId": "11111111-1111-4111-8111-111111111111",
  "status": "succeeded",
  "simulatedPageReference": "33333333-3333-4333-8333-333333333333",
  "safeErrorCategory": null
}
```

**Pending or uncertain operation** — `202 Accepted`, `Operation`:

```json
{
  "operationId": "22222222-2222-4222-8222-222222222222",
  "previewId": "11111111-1111-4111-8111-111111111111",
  "status": "pending",
  "simulatedPageReference": null,
  "safeErrorCategory": null
}
```

An uncertain operation uses the same HTTP status:

```json
{
  "operationId": "22222222-2222-4222-8222-222222222222",
  "previewId": "11111111-1111-4111-8111-111111111111",
  "status": "uncertain",
  "simulatedPageReference": null,
  "safeErrorCategory": "uncertain_outcome"
}
```

**Repeated or concurrent confirmation** — `200 OK`, the existing `Operation`
object, regardless of its current status. It does not call the mock creator
again. In particular, repeating an uncertain operation returns its current
uncertain state and does not retry the simulated write.

For example, repeating confirmation after success returns the same operation
object shown above with `200 OK`, not another page reference or operation.

**New definitive failure** — `502 Bad Gateway` for `adapter_failure` or
`429 Too Many Requests` for `rate_limited`. The response uses
`operationFailureResponse`, so the persisted failed operation remains
inspectable:

```json
{
  "error": {
    "category": "adapter_failure",
    "message": "The simulated operation failed."
  },
  "operation": {
    "operationId": "22222222-2222-4222-8222-222222222222",
    "previewId": "11111111-1111-4111-8111-111111111111",
    "status": "failed",
    "simulatedPageReference": null,
    "safeErrorCategory": "adapter_failure"
  }
}
```

**Failure statuses**:

| Status | Error category | Meaning |
|---|---|---|
| `400 Bad Request` | `invalid_request` | Malformed JSON, missing/extra property, or invalid UUIDv4 `previewId`. |
| `401 Unauthorized` | `unauthenticated` | Missing or unknown mock identity. |
| `404 Not Found` | `not_found` | Preview is unknown, expired, or not owned by this mock user. |
| `415 Unsupported Media Type` | `invalid_request` | Request body is not `application/json`. |
| `422 Unprocessable Content` | `preview_not_confirmable` | Owned preview has no title; no operation is claimed. |
| `429 Too Many Requests` | `rate_limited` | New operation is failed due to a definitive mock rate limit. |
| `502 Bad Gateway` | `adapter_failure` | New operation is failed due to a definitive mock adapter failure. |
| `503 Service Unavailable` | `service_unavailable` | Persistence/dependency unavailable before a mock write is attempted. |
| `500 Internal Server Error` | `internal_error` | Unexpected failure; details are not exposed. |

If the mock write may have happened but its outcome cannot be established, the
response is `202` with an `uncertain` operation object. Do not retry the write.
If the operation claim cannot be persisted before the mock call, return `503`
and do not call the mock creator. If outcome persistence fails after the call,
report uncertainty rather than success; an unavailable metadata store may
prevent a subsequent lookup until it recovers.

## `GET /api/operations/{operationId}`

Returns an authorized operation's metadata only. This endpoint is read-only;
it does not reconcile or retry an uncertain operation.

**Request**:

```http
GET /api/operations/22222222-2222-4222-8222-222222222222
X-Mock-User-Id: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
```

**Success** — `200 OK`, `Operation`:

```json
{
  "operationId": "22222222-2222-4222-8222-222222222222",
  "previewId": "11111111-1111-4111-8111-111111111111",
  "status": "succeeded",
  "simulatedPageReference": "33333333-3333-4333-8333-333333333333",
  "safeErrorCategory": null
}
```

**Failure statuses**:

| Status | Error category | Meaning |
|---|---|---|
| `400 Bad Request` | `invalid_request` | `operationId` is not a UUIDv4. |
| `401 Unauthorized` | `unauthenticated` | Missing or unknown mock identity. |
| `404 Not Found` | `not_found` | Operation is unknown or not owned by this mock user. |
| `503 Service Unavailable` | `service_unavailable` | Operation metadata store is unavailable. |
| `500 Internal Server Error` | `internal_error` | Unexpected failure; details are not exposed. |

Example nondisclosing lookup failure:

```json
{
  "error": {
    "category": "not_found",
    "message": "The requested resource was not found."
  }
}
```

## Duplicate, Ownership, and Uncertain-Outcome Rules

- The unique preview-to-operation rule is enforced when the operation is
  claimed. Only the successful claimant may invoke mock creation; a concurrent
  or later confirmation returns the existing operation and never creates a
  second page. A different preview may be confirmed as a separate operation.
- The resolved mock identity owns its preview and operation. An owner mismatch
  is indistinguishable from an absent or expired resource (`404`). Operation
  lookup does not return preview fields, destination details, or mock page
  content.
- The only `201` from operation confirmation is a newly succeeded simulated
  creation. A new pending or uncertain outcome returns `202`. A duplicate
  request returns `200`, even if the existing status is failed or uncertain.
- `uncertain` means available evidence cannot establish whether the mock page
  was created. It is not success and carries no page reference. Reconciliation
  may use only mock operation-ID evidence; absent evidence leaves the operation
  uncertain. The API has no retry or reconciliation endpoint.
- If an unfinished `pending` operation is found during the planned startup
  recovery, it is surfaced as uncertain and is never replayed. A lost
  unconfirmed in-memory preview must be recreated and explicitly reviewed.

## Decisions Still Open

The contract fixes the JSON field shapes without inventing fixture values.
These non-production implementation details remain to be selected when mock
fixtures and adapters are implemented:

- The permitted issue-ID character set and maximum length. Contract validation
  currently rejects only empty/whitespace-only IDs; lookup remains fixture
  based.
- The literal predefined destination `id` and `name`. Example values above
  are illustrative synthetic labels, not approved external locations.
- The exact `sourceReference` string format. It is a non-empty synthetic
  string, not a live Jira URL.
- A maximum JSON request size is not defined by the existing specification or
  plan; implementation must choose a local limit without changing the JSON
  contract.

The operation status and safe error categories, UUIDv4 repository constraints,
mock identity header, repeated-confirmation status, failed-operation statuses,
and title-missing `422` response are fixed by this contract. The T004 repository
provides metadata creation and lookup by operation ID; the atomic claim and
lookup-by-preview behavior needed to fulfill duplicate confirmation is a later
implementation responsibility and must not be achieved by changing the T004
repository as part of T005.
