
import { useState } from 'react'
import { createApiClient } from './api/client'
import './App.css'

const screens = ['Preview', 'Confirmation', 'Operation Status']
const MOCK_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const apiClient = createApiClient()
const previewFields = [
  { label: 'Summary', key: 'title' },
  { label: 'Status', key: 'status' },
  { label: 'Description', key: 'description' },
]
const operationFields = [
  'operationId',
  'previewId',
  'status',
  'simulatedPageReference',
  'safeErrorCategory',
]

function hasExactKeys(value, expectedKeys) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.keys(value).length === expectedKeys.length
    && expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function isPreviewResponse(value) {
  if (
    !hasExactKeys(value, ['previewId', 'issue', 'missingFields', 'destination'])
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.previewId)
    || !hasExactKeys(value.issue, [
      'issueId',
      'title',
      'status',
      'description',
      'sourceReference',
    ])
    || !hasExactKeys(value.destination, ['id', 'name'])
  ) {
    return false
  }

  const { issue } = value
  const nullableTextFields = ['title', 'status', 'description']
  const expectedMissingFields = nullableTextFields.filter((field) => issue[field] === null)

  return isNonEmptyString(issue.issueId)
    && nullableTextFields.every((field) => issue[field] === null || isNonEmptyString(issue[field]))
    && isNonEmptyString(issue.sourceReference)
    && Array.isArray(value.missingFields)
    && value.missingFields.length === expectedMissingFields.length
    && value.missingFields.every((field, index) => field === expectedMissingFields[index])
    && isNonEmptyString(value.destination.id)
    && isNonEmptyString(value.destination.name)
}

function isOperationResponse(value) {
  if (
    !hasExactKeys(value, operationFields)
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.operationId)
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.previewId)
  ) {
    return false
  }

  if (value.status === 'pending') {
    return value.simulatedPageReference === null && value.safeErrorCategory === null
  }
  if (value.status === 'succeeded') {
    return typeof value.simulatedPageReference === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.simulatedPageReference)
      && value.safeErrorCategory === null
  }
  if (value.status === 'failed') {
    return value.simulatedPageReference === null
      && ['adapter_failure', 'rate_limited'].includes(value.safeErrorCategory)
  }
  return value.status === 'uncertain'
    && value.simulatedPageReference === null
    && value.safeErrorCategory === 'uncertain_outcome'
}

function PreviewReview({ preview }) {
  return (
    <div className="preview-results">
      <div className="placeholder-card">
        <h3>Reviewed issue snapshot</h3>
        <dl className="preview-fields">
          <div className="preview-field">
            <dt>Issue ID</dt>
            <dd>{preview.issue.issueId}</dd>
          </div>
          {previewFields.map(({ label, key }) => {
            const isMissing = preview.missingFields.includes(key)

            return (
              <div className="preview-field" key={key}>
                <dt>
                  {label}
                  {isMissing && <span className="missing-indicator">Missing</span>}
                </dt>
                <dd>{isMissing ? '' : preview.issue[key]}</dd>
              </div>
            )
          })}
          <div className="preview-field">
            <dt>Source reference</dt>
            <dd>{preview.issue.sourceReference}</dd>
          </div>
        </dl>
      </div>
      <div className="placeholder-card">
        <h3>Mock destination</h3>
        <p>{preview.destination.name}</p>
        <p className="destination-id">{preview.destination.id}</p>
      </div>
    </div>
  )
}

function OperationOutcome({ operation, showReference = true }) {
  const outcomeContent = {
    pending: {
      heading: 'Operation pending',
      message: 'The confirmation is recorded, but completion is not yet confirmed.',
      role: 'status',
    },
    succeeded: {
      heading: 'Simulated page created',
      message: 'The backend confirmed successful creation in the mock destination.',
      role: 'status',
    },
    failed: {
      heading: 'Operation failed',
      message: 'The simulated operation failed. It is not being reported as successful.',
      role: 'alert',
    },
    uncertain: {
      heading: 'Outcome uncertain',
      message: 'The result could not be confirmed. This operation will not be retried automatically.',
      role: 'status',
    },
  }[operation.status]

  return (
    <div className={`operation-result ${operation.status}`} role={outcomeContent.role}>
      <div className="operation-result-heading">
        <strong>{outcomeContent.heading}</strong>
        <span className={`status ${operation.status}`}>{operation.status}</span>
      </div>
      <p>{outcomeContent.message}</p>
      {showReference && operation.status === 'succeeded' && (
        <p>
          Simulated page reference: <code>{operation.simulatedPageReference}</code>
        </p>
      )}
      {operation.status === 'failed' && (
        <p>Failure category: {operation.safeErrorCategory.replaceAll('_', ' ')}</p>
      )}
    </div>
  )
}

function OperationStatusResult({ operation }) {
  return (
    <>
      <div className="placeholder-card operation-status-result">
        <h3>Operation details</h3>
        <dl className="preview-fields">
          <div className="preview-field">
            <dt>Operation ID</dt>
            <dd><code>{operation.operationId}</code></dd>
          </div>
          <div className="preview-field">
            <dt>Preview ID</dt>
            <dd><code>{operation.previewId}</code></dd>
          </div>
          <div className="preview-field">
            <dt>Status</dt>
            <dd>
              <span className={`status ${operation.status}`}>{operation.status}</span>
            </dd>
          </div>
          {operation.simulatedPageReference && (
            <div className="preview-field">
              <dt>Simulated page reference</dt>
              <dd><code>{operation.simulatedPageReference}</code></dd>
            </div>
          )}
        </dl>
      </div>
      <OperationOutcome operation={operation} showReference={false} />
      {operation.status === 'uncertain' && (
        <div className="notice">
          <strong>Read-only status lookup</strong>
          <p>
            This lookup does not reconcile mock evidence, so an uncertain
            operation can remain uncertain.
          </p>
        </div>
      )}
    </>
  )
}

function App() {
  const [activeScreen, setActiveScreen] = useState('Preview')
  const [issueId, setIssueId] = useState('')
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [operation, setOperation] = useState(null)
  const [operationLoading, setOperationLoading] = useState(false)
  const [operationErrorMessage, setOperationErrorMessage] = useState('')
  const [confirmationAttempted, setConfirmationAttempted] = useState(false)
  const [operationIdInput, setOperationIdInput] = useState('')
  const [inspectedOperation, setInspectedOperation] = useState(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [statusErrorMessage, setStatusErrorMessage] = useState('')

  async function handlePreview(event) {
    event.preventDefault()
    setPreview(null)
    setErrorMessage('')
    setOperation(null)
    setOperationErrorMessage('')
    setConfirmationAttempted(false)
    setLoading(true)

    try {
      const response = await apiClient.createPreview({
        issueId,
        mockUserId: MOCK_USER_ID,
      })

      if (!isPreviewResponse(response)) {
        setErrorMessage('The application returned an invalid preview.')
        return
      }

      setPreview(response)
    } catch (error) {
      setErrorMessage(
        error?.name === 'ApiError' && typeof error.message === 'string'
          ? error.message
          : 'The preview request could not be completed.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirm() {
    if (!preview || preview.missingFields.includes('title') || confirmationAttempted) {
      return
    }

    setConfirmationAttempted(true)
    setOperationErrorMessage('')
    setOperationLoading(true)

    try {
      const response = await apiClient.confirmOperation({
        previewId: preview.previewId,
        mockUserId: MOCK_USER_ID,
      })

      if (!isOperationResponse(response) || response.previewId !== preview.previewId) {
        setOperationErrorMessage('The application returned an invalid operation response.')
        return
      }

      setOperation(response)
    } catch (error) {
      if (
        isOperationResponse(error?.operation)
        && error.operation.previewId === preview.previewId
      ) {
        setOperation(error.operation)
      }
      setOperationErrorMessage(
        error?.name === 'ApiError' && typeof error.message === 'string'
          ? error.message
          : 'The confirmation response could not be verified. Do not submit this confirmation again.'
      )
    } finally {
      setOperationLoading(false)
    }
  }

  async function handleOperationStatus(event) {
    event.preventDefault()
    const requestedOperationId = operationIdInput.trim()
    setInspectedOperation(null)
    setStatusErrorMessage('')
    setStatusLoading(true)

    try {
      const response = await apiClient.getOperationStatus({
        operationId: requestedOperationId,
        mockUserId: MOCK_USER_ID,
      })

      if (
        !isOperationResponse(response)
        || response.operationId !== requestedOperationId.toLowerCase()
      ) {
        setStatusErrorMessage('The application returned an invalid operation response.')
        return
      }

      setInspectedOperation(response)
    } catch (error) {
      setStatusErrorMessage(
        error?.name === 'ApiError' && typeof error.message === 'string'
          ? error.message
          : 'The operation status could not be retrieved.'
      )
    } finally {
      setStatusLoading(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-icon">J</div>
          <div>
            <h1>Jira / Confluence Automation</h1>
            <p>Local Learning Prototype</p>
          </div>
        </div>
        <span className="mock-label">MOCK ENVIRONMENT</span>
      </header>

      <nav className="navigation" aria-label="Main navigation">
        {screens.map((screen) => (
          <button
            key={screen}
            className={activeScreen === screen ? 'nav-button active' : 'nav-button'}
            disabled={
              (screen === 'Confirmation' && !preview)
              || operationLoading
              || statusLoading
            }
            onClick={() => setActiveScreen(screen)}
            type="button"
          >
            {screen}
          </button>
        ))}
      </nav>

      <main className="main-content">
        {activeScreen === 'Preview' && (
          <section>
            <div className="page-heading">
              <h2>Issue Preview</h2>
              <p>Review synthetic issue information before proceeding.</p>
            </div>

            <form
              className="panel"
              onSubmit={handlePreview}
              aria-label="Issue preview request"
              aria-busy={loading}
            >
              <label htmlFor="issueId">Jira Issue ID</label>
              <div className="input-row">
                <input
                  id="issueId"
                  type="text"
                  placeholder="Example: DEMO-42"
                  value={issueId}
                  disabled={loading}
                  onChange={(event) => {
                    setIssueId(event.target.value)
                    setPreview(null)
                    setErrorMessage('')
                    setOperation(null)
                    setOperationErrorMessage('')
                    setConfirmationAttempted(false)
                  }}
                />
                <button type="submit" disabled={loading}>
                  {loading ? 'Loading...' : 'Preview'}
                </button>
              </div>
              <div className="identity-field">
                <label htmlFor="mockUserId">Mock user identity (fixed synthetic identity)</label>
                <input id="mockUserId" type="text" readOnly value={MOCK_USER_ID} />
              </div>
              <p className="helper-text">
                Local mock identity only; it is not authentication.
              </p>
            </form>

            {loading && (
              <div className="notice" role="status">
                <strong>Loading preview</strong>
                <p>Requesting the synthetic issue preview.</p>
              </div>
            )}

            {errorMessage && (
              <div className="notice error-notice" role="alert">
                <strong>Preview unavailable</strong>
                <p>{errorMessage}</p>
              </div>
            )}

            {preview ? (
              <PreviewReview preview={preview} />
            ) : !loading && !errorMessage && (
              <div className="placeholder-card">
                <h3>Preview Details</h3>
                <p>Enter a synthetic issue ID and request a preview.</p>
              </div>
            )}
          </section>
        )}

        {activeScreen === 'Confirmation' && (
          <section>
            <div className="page-heading">
              <h2>Confirm Operation</h2>
              <p>Review the immutable issue snapshot and mock destination before confirming.</p>
            </div>

            {preview && <PreviewReview preview={preview} />}

            {preview?.missingFields.includes('title') && (
              <div className="notice error-notice" role="status">
                <strong>Confirmation unavailable</strong>
                <p>A preview without a summary cannot be confirmed.</p>
              </div>
            )}

            {operationLoading && (
              <div className="notice" role="status">
                <strong>Submitting confirmation</strong>
                <p>Waiting for the local operation result.</p>
              </div>
            )}

            {operationErrorMessage && (
              <div className="notice error-notice" role="alert">
                <strong>Confirmation response</strong>
                <p>{operationErrorMessage}</p>
              </div>
            )}

            {operation && <OperationOutcome operation={operation} />}

            <div className="panel">
              <h3>Confirmation</h3>
              <p>
                Confirming submits this preview ID to the local mock service.
                The reviewed fields and destination cannot be edited here.
              </p>
              <div className="action-row">
                <button
                  type="button"
                  disabled={
                    !preview
                    || preview.missingFields.includes('title')
                    || operationLoading
                    || confirmationAttempted
                  }
                  onClick={handleConfirm}
                >
                  {operationLoading
                    ? 'Confirming...'
                    : confirmationAttempted
                      ? 'Confirmation submitted'
                      : 'Confirm'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setActiveScreen('Preview')}
                  disabled={operationLoading}
                >
                  Cancel
                </button>
              </div>
              <p className="helper-text">
                Missing optional fields remain as supplied; no values are invented.
              </p>
            </div>
          </section>
        )}

        {activeScreen === 'Operation Status' && (
          <section>
            <div className="page-heading">
              <h2>Operation Status</h2>
              <p>Look up the status of an operation owned by this mock user.</p>
            </div>

            <form
              className="panel"
              onSubmit={handleOperationStatus}
              aria-label="Operation status lookup"
              aria-busy={statusLoading}
            >
              <label htmlFor="operationId">Operation ID</label>
              <div className="input-row">
                <input
                  id="operationId"
                  type="text"
                  placeholder="Enter an operation UUID"
                  value={operationIdInput}
                  required
                  disabled={statusLoading}
                  onChange={(event) => {
                    setOperationIdInput(event.target.value)
                    setInspectedOperation(null)
                    setStatusErrorMessage('')
                  }}
                />
                <button type="submit" disabled={statusLoading}>
                  {statusLoading ? 'Checking...' : 'Check Status'}
                </button>
              </div>
              <div className="identity-field">
                <label htmlFor="statusMockUserId">
                  Mock user identity (fixed synthetic identity)
                </label>
                <input
                  id="statusMockUserId"
                  type="text"
                  readOnly
                  value={MOCK_USER_ID}
                />
              </div>
              <p className="helper-text">
                Only this fixed mock identity can view its operations.
              </p>
            </form>

            {statusLoading && (
              <div className="notice" role="status">
                <strong>Checking operation status</strong>
                <p>Requesting metadata from the local application.</p>
              </div>
            )}

            {statusErrorMessage && (
              <div className="notice error-notice" role="alert">
                <strong>Operation status unavailable</strong>
                <p>{statusErrorMessage}</p>
              </div>
            )}

            {inspectedOperation ? (
              <OperationStatusResult operation={inspectedOperation} />
            ) : !statusLoading && !statusErrorMessage && (
              <div className="placeholder-card">
                <h3>Operation details</h3>
              <p>
                  Enter an operation ID to inspect its status and any known
                  simulated page reference.
              </p>
              </div>
            )}
          </section>
        )}
      </main>

      <footer>
        Jira / Confluence Automation Learning Prototype · Local mock environment
      </footer>
    </div>
  )
}

export default App
