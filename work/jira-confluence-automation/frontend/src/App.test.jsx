import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import App from './App'

const { previewClient } = vi.hoisted(() => ({
  previewClient: {
    createPreview: vi.fn(),
    confirmOperation: vi.fn(),
    getOperationStatus: vi.fn(),
  },
}))

vi.mock('./api/client', () => ({
  createApiClient: () => previewClient,
}))

const MOCK_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const validPreview = {
  previewId: '11111111-1111-4111-8111-111111111111',
  issue: {
    issueId: 'DEMO-42',
    title: 'Weekly deployment readiness',
    status: 'In Progress',
    description: 'Synthetic description for the learning prototype.',
    sourceReference: 'mock-jira:DEMO-42',
  },
  missingFields: [],
  destination: {
    id: 'mock-destination',
    name: 'Mock Confluence destination',
  },
}

const succeededOperation = {
  operationId: '22222222-2222-4222-8222-222222222222',
  previewId: validPreview.previewId,
  status: 'succeeded',
  simulatedPageReference: '33333333-3333-4333-8333-333333333333',
  safeErrorCategory: null,
}

function clickPreview() {
  fireEvent.click(
    within(screen.getByRole('form', { name: 'Issue preview request' }))
      .getByRole('button', { name: 'Preview' })
  )
}

async function openConfirmation(preview = validPreview) {
  previewClient.createPreview.mockResolvedValue(preview)
  render(<App />)
  fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
    target: { value: preview.issue.issueId },
  })
  clickPreview()
  await screen.findByText(preview.issue.sourceReference)
  fireEvent.click(screen.getByRole('button', { name: 'Confirmation' }))
  await screen.findByRole('heading', { name: 'Confirm Operation' })
}

function openOperationStatus() {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Operation Status' }))
}

describe('Jira / Confluence Automation UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('displays the Preview screen and fixed mock identity by default', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: 'Issue Preview' })
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Jira Issue ID')).toBeInTheDocument()
    expect(
      screen.getByLabelText('Mock user identity (fixed synthetic identity)')
    ).toHaveValue(MOCK_USER_ID)
    expect(
      screen.getByLabelText('Mock user identity (fixed synthetic identity)')
    ).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeDisabled()
  })

  it('submits the manual issue ID and displays a valid read-only preview', async () => {
    previewClient.createPreview.mockResolvedValue(validPreview)
    render(<App />)

    fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
      target: { value: 'DEMO-42' },
    })
    clickPreview()

    await waitFor(() => {
      expect(previewClient.createPreview).toHaveBeenCalledWith({
        issueId: 'DEMO-42',
        mockUserId: MOCK_USER_ID,
      })
    })

    expect(await screen.findByText('Weekly deployment readiness')).toBeInTheDocument()
    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(
      screen.getByText('Synthetic description for the learning prototype.')
    ).toBeInTheDocument()
    expect(screen.getByText('mock-jira:DEMO-42')).toBeInTheDocument()
    expect(screen.getByText('Mock Confluence destination')).toBeInTheDocument()
    expect(screen.getByText('mock-destination')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeEnabled()
    expect(screen.queryByRole('textbox', { name: 'Summary' })).not.toBeInTheDocument()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
    expect(previewClient.getOperationStatus).not.toHaveBeenCalled()
  })

  it('marks missing fields without displaying substitute values', async () => {
    previewClient.createPreview.mockResolvedValue({
      ...validPreview,
      issue: {
        ...validPreview.issue,
        title: null,
        description: null,
      },
      missingFields: ['title', 'description'],
    })
    render(<App />)

    fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
      target: { value: 'DEMO-42' },
    })
    clickPreview()

    expect(await screen.findAllByText('Missing')).toHaveLength(2)
    const summaryLabel = screen.getByText('Summary').closest('dt')
    const descriptionLabel = screen.getByText('Description').closest('dt')
    expect(within(summaryLabel).getByText('Missing')).toBeInTheDocument()
    expect(summaryLabel.nextElementSibling).toBeEmptyDOMElement()
    expect(descriptionLabel.nextElementSibling).toBeEmptyDOMElement()
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeEnabled()
  })

  it('shows loading state and keeps Confirmation unavailable while requesting', async () => {
    let resolvePreview
    previewClient.createPreview.mockReturnValue(new Promise((resolve) => {
      resolvePreview = resolve
    }))
    render(<App />)

    fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
      target: { value: 'DEMO-42' },
    })
    clickPreview()

    expect(screen.getByRole('status')).toHaveTextContent('Loading preview')
    expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeDisabled()

    await act(async () => {
      resolvePreview(validPreview)
    })

    expect(await screen.findByText('Weekly deployment readiness')).toBeInTheDocument()
  })

  it('shows safe errors and leaves Confirmation unavailable when preview fails', async () => {
    previewClient.createPreview.mockRejectedValue({
      name: 'ApiError',
      message: 'The requested resource was not found.',
    })
    render(<App />)

    fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
      target: { value: 'UNKNOWN-1' },
    })
    clickPreview()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The requested resource was not found.'
    )
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeDisabled()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
  })

  it('submits an empty issue ID so the API safe validation error is visible', async () => {
    previewClient.createPreview.mockRejectedValue({
      name: 'ApiError',
      message: 'The request body is invalid.',
    })
    render(<App />)

    clickPreview()

    expect(previewClient.createPreview).toHaveBeenCalledWith({
      issueId: '',
      mockUserId: MOCK_USER_ID,
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The request body is invalid.'
    )
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeDisabled()
  })

  it('rejects a malformed preview response without enabling Confirmation', async () => {
    previewClient.createPreview.mockResolvedValue({
      ...validPreview,
      missingFields: ['status'],
    })
    render(<App />)

    fireEvent.change(screen.getByLabelText('Jira Issue ID'), {
      target: { value: 'DEMO-42' },
    })
    clickPreview()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The application returned an invalid preview.'
    )
    expect(screen.getByRole('button', { name: 'Confirmation' })).toBeDisabled()
  })

  it('does not navigate to Confirmation before a valid preview is returned', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmation' }))

    expect(
      screen.getByRole('heading', { name: 'Issue Preview' })
    ).toBeInTheDocument()
  })

  it('shows the exact read-only snapshot and destination and cancels without confirming', async () => {
    await openConfirmation()

    expect(screen.getByText('Weekly deployment readiness')).toBeInTheDocument()
    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(
      screen.getByText('Synthetic description for the learning prototype.')
    ).toBeInTheDocument()
    expect(screen.getByText('mock-jira:DEMO-42')).toBeInTheDocument()
    expect(screen.getByText('Mock Confluence destination')).toBeInTheDocument()
    expect(screen.getByText('mock-destination')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      screen.getByRole('heading', { name: 'Issue Preview' })
    ).toBeInTheDocument()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
  })

  it('blocks confirmation when the preview title is missing', async () => {
    const missingTitlePreview = {
      ...validPreview,
      issue: { ...validPreview.issue, title: null },
      missingFields: ['title'],
    }
    await openConfirmation(missingTitlePreview)

    expect(screen.getByText('Missing')).toBeInTheDocument()
    expect(screen.getByText('A preview without a summary cannot be confirmed.'))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
  })

  it('allows confirmation when only optional fields are missing', async () => {
    const missingOptionalPreview = {
      ...validPreview,
      issue: {
        ...validPreview.issue,
        status: null,
        description: null,
      },
      missingFields: ['status', 'description'],
    }
    await openConfirmation(missingOptionalPreview)

    expect(screen.getAllByText('Missing')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
  })

  it('submits only the preview ID after the explicit Confirm action', async () => {
    previewClient.confirmOperation.mockResolvedValue(succeededOperation)
    await openConfirmation()

    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText(
      'The backend confirmed successful creation in the mock destination.'
    )).toBeInTheDocument()
    expect(screen.getByText(succeededOperation.simulatedPageReference))
      .toBeInTheDocument()
    expect(previewClient.confirmOperation).toHaveBeenCalledTimes(1)
    expect(previewClient.confirmOperation).toHaveBeenCalledWith({
      previewId: validPreview.previewId,
      mockUserId: MOCK_USER_ID,
    })
    expect(screen.getByRole('button', { name: 'Confirmation submitted' }))
      .toBeDisabled()
    expect(previewClient.getOperationStatus).not.toHaveBeenCalled()
  })

  it('shows confirmation loading and prevents cancel or duplicate submission', async () => {
    let resolveOperation
    previewClient.confirmOperation.mockReturnValue(new Promise((resolve) => {
      resolveOperation = resolve
    }))
    await openConfirmation()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('status')).toHaveTextContent('Submitting confirmation')
    expect(screen.getByRole('button', { name: 'Confirming...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(previewClient.confirmOperation).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveOperation(succeededOperation)
    })
    expect(await screen.findByText(succeededOperation.simulatedPageReference))
      .toBeInTheDocument()
    expect(previewClient.confirmOperation).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['pending', {
      ...succeededOperation,
      status: 'pending',
      simulatedPageReference: null,
    }, 'The confirmation is recorded, but completion is not yet confirmed.'],
    ['uncertain', {
      ...succeededOperation,
      status: 'uncertain',
      simulatedPageReference: null,
      safeErrorCategory: 'uncertain_outcome',
    }, 'The result could not be confirmed. This operation will not be retried automatically.'],
  ])('does not present a %s response as success', async (_status, operation, message) => {
    previewClient.confirmOperation.mockResolvedValue(operation)
    await openConfirmation()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
    expect(screen.queryByText(/Simulated page reference:/)).not.toBeInTheDocument()
  })

  it('shows failed operation metadata and safe API errors without retrying', async () => {
    const failedOperation = {
      ...succeededOperation,
      status: 'failed',
      simulatedPageReference: null,
      safeErrorCategory: 'rate_limited',
    }
    previewClient.confirmOperation.mockRejectedValue({
      name: 'ApiError',
      message: 'The simulated destination is temporarily rate limited.',
      operation: failedOperation,
    })
    await openConfirmation()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText('The simulated destination is temporarily rate limited.'))
      .toBeInTheDocument()
    expect(screen.getByText('Operation failed'))
      .toBeInTheDocument()
    expect(screen.getByText(/Failure category:/)).toHaveTextContent('rate limited')
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmation submitted' }))
    expect(previewClient.confirmOperation).toHaveBeenCalledTimes(1)
  })

  it('fails closed on an unverified confirmation response and does not retry', async () => {
    previewClient.confirmOperation.mockRejectedValue({
      name: 'ApiError',
      message: 'The local application could not be reached.',
      status: 0,
    })
    await openConfirmation()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The local application could not be reached.'
    )
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmation submitted' }))
      .toBeDisabled()
    expect(previewClient.confirmOperation).toHaveBeenCalledTimes(1)
  })

  it('rejects a malformed operation response without claiming success', async () => {
    previewClient.confirmOperation.mockResolvedValue({
      ...succeededOperation,
      simulatedPageReference: null,
    })
    await openConfirmation()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The application returned an invalid operation response.'
    )
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
  })

  it.each([
    ['pending', null, null, 'Operation pending'],
    ['succeeded', '33333333-3333-4333-8333-333333333333', null, 'Simulated page created'],
    ['failed', null, 'adapter_failure', 'Operation failed'],
    ['uncertain', null, 'uncertain_outcome', 'Outcome uncertain'],
  ])('looks up and displays a %s operation using the fixed mock identity', async (
    status,
    simulatedPageReference,
    safeErrorCategory,
    heading
  ) => {
    const operation = {
      ...succeededOperation,
      status,
      simulatedPageReference,
      safeErrorCategory,
    }
    const uppercaseOperationId = operation.operationId.toUpperCase()
    previewClient.getOperationStatus.mockResolvedValue(operation)
    openOperationStatus()

    expect(
      screen.getByLabelText('Mock user identity (fixed synthetic identity)')
    ).toHaveValue(MOCK_USER_ID)
    expect(
      screen.getByLabelText('Mock user identity (fixed synthetic identity)')
    ).toHaveAttribute('readonly')
    fireEvent.change(screen.getByLabelText('Operation ID'), {
      target: { value: uppercaseOperationId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }))

    expect(await screen.findByText(heading)).toBeInTheDocument()
    expect(previewClient.getOperationStatus).toHaveBeenCalledWith({
      operationId: uppercaseOperationId,
      mockUserId: MOCK_USER_ID,
    })
    expect(screen.getByText(operation.operationId)).toBeInTheDocument()
    if (simulatedPageReference) {
      expect(screen.getByText(simulatedPageReference)).toBeInTheDocument()
    } else {
      expect(screen.queryByText(succeededOperation.simulatedPageReference))
        .not.toBeInTheDocument()
    }
    if (status === 'failed') {
      expect(screen.getByText(/Failure category:/)).toHaveTextContent('adapter failure')
    }
    if (status === 'uncertain') {
      expect(screen.getByText(/does not reconcile mock evidence/)).toBeInTheDocument()
    }
    expect(previewClient.confirmOperation).not.toHaveBeenCalled()
    expect(previewClient.createPreview).not.toHaveBeenCalled()
  })

  it('shows a loading state while the operation lookup is pending', async () => {
    let resolveStatus
    previewClient.getOperationStatus.mockReturnValue(new Promise((resolve) => {
      resolveStatus = resolve
    }))
    openOperationStatus()
    fireEvent.change(screen.getByLabelText('Operation ID'), {
      target: { value: succeededOperation.operationId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }))

    expect(screen.getByRole('status')).toHaveTextContent('Checking operation status')
    expect(screen.getByRole('button', { name: 'Checking...' })).toBeDisabled()

    await act(async () => resolveStatus(succeededOperation))
    expect(await screen.findByText('Simulated page created')).toBeInTheDocument()
  })

  it('shows safe lookup errors without displaying success', async () => {
    previewClient.getOperationStatus.mockRejectedValue({
      name: 'ApiError',
      message: 'The requested resource was not found.',
      status: 404,
    })
    openOperationStatus()
    fireEvent.change(screen.getByLabelText('Operation ID'), {
      target: { value: succeededOperation.operationId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The requested resource was not found.'
    )
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
  })

  it('rejects malformed operation responses without displaying their status', async () => {
    previewClient.getOperationStatus.mockResolvedValue({
      ...succeededOperation,
      operationId: '33333333-3333-4333-8333-333333333333',
    })
    openOperationStatus()
    fireEvent.change(screen.getByLabelText('Operation ID'), {
      target: { value: succeededOperation.operationId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The application returned an invalid operation response.'
    )
    expect(screen.queryByText('Simulated page created')).not.toBeInTheDocument()
  })
})
