
import { describe, it, expect, vi } from 'vitest';
import { createApiClient, ApiError } from './client';

const MOCK_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PREVIEW_ID = '11111111-1111-4111-8111-111111111111';
const OPERATION_ID = '22222222-2222-4222-8222-222222222222';

function mockResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

describe('API client', () => {
  it('creates a preview with the correct body and mock identity', async () => {
    const preview = {
      previewId: PREVIEW_ID,
      issue: {
        issueId: 'DEMO-42',
        title: 'Weekly deployment readiness',
        status: 'In Progress',
        description: 'Synthetic description for the learning prototype.',
        sourceReference: 'mock-jira:DEMO-42',
      },
      missingFields: [],
      destination: { id: 'mock-destination', name: 'Mock destination' },
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse(preview, 201));
    const client = createApiClient({ fetchImpl: fetchMock });

    const result = await client.createPreview({
      issueId: 'DEMO-42',
      mockUserId: MOCK_USER_ID,
    });

    expect(result).toEqual(preview);
    expect(fetchMock).toHaveBeenCalledWith('/api/previews', {
      method: 'POST',
      headers: {
        'X-Mock-User-Id': MOCK_USER_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ issueId: 'DEMO-42' }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves null fields and ordered missing-field indicators in a preview', async () => {
    const preview = {
      previewId: PREVIEW_ID,
      issue: {
        issueId: 'DEMO-43',
        title: null,
        status: 'Open',
        description: null,
        sourceReference: 'mock-jira:DEMO-43',
      },
      missingFields: ['title', 'description'],
      destination: { id: 'mock-destination', name: 'Mock destination' },
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(preview, 201));
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.createPreview({
        issueId: 'DEMO-43',
        mockUserId: MOCK_USER_ID,
      })
    ).resolves.toEqual(preview);
  });

  it('preserves safe preview API errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        error: {
          category: 'not_found',
          message: 'The requested resource was not found.',
        },
      }, 404)
    );
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.createPreview({
        issueId: 'UNKNOWN-1',
        mockUserId: MOCK_USER_ID,
      })
    ).rejects.toMatchObject({
      status: 404,
      category: 'not_found',
      message: 'The requested resource was not found.',
    });
  });

  it('confirms an operation using the preview ID', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'succeeded',
      simulatedPageReference: '33333333-3333-4333-8333-333333333333',
      safeErrorCategory: null,
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse(operation, 201));
    const client = createApiClient({ fetchImpl: fetchMock });

    const result = await client.confirmOperation({
      previewId: PREVIEW_ID,
      mockUserId: MOCK_USER_ID,
    });

    expect(result).toEqual(operation);
    expect(fetchMock).toHaveBeenCalledWith('/api/operations', {
      method: 'POST',
      headers: {
        'X-Mock-User-Id': MOCK_USER_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ previewId: PREVIEW_ID }),
    });
  });

  it.each([
    ['pending', null, null],
    ['succeeded', '33333333-3333-4333-8333-333333333333', null],
    ['failed', null, 'adapter_failure'],
    ['uncertain', null, 'uncertain_outcome'],
  ])('retrieves %s operation status without a request body', async (
    status,
    simulatedPageReference,
    safeErrorCategory
  ) => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status,
      simulatedPageReference,
      safeErrorCategory,
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse(operation));
    const client = createApiClient({ fetchImpl: fetchMock });

    const result = await client.getOperationStatus({
      operationId: OPERATION_ID,
      mockUserId: MOCK_USER_ID,
    });

    expect(result).toEqual(operation);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/operations/${OPERATION_ID}`,
      {
        method: 'GET',
        headers: {
          'X-Mock-User-Id': MOCK_USER_ID,
        },
      }
    );
  });

  it('preserves the nondisclosing not-found response for operation lookup', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        error: {
          category: 'not_found',
          message: 'The requested resource was not found.',
        },
      }, 404)
    );
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.getOperationStatus({
        operationId: OPERATION_ID,
        mockUserId: MOCK_USER_ID,
      })
    ).rejects.toMatchObject({
      status: 404,
      category: 'not_found',
      message: 'The requested resource was not found.',
    });
  });

  it('returns an uncertain operation without retrying confirmation', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'uncertain',
      simulatedPageReference: null,
      safeErrorCategory: 'uncertain_outcome',
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse(operation, 202));
    const client = createApiClient({ fetchImpl: fetchMock });

    const result = await client.confirmOperation({
      previewId: PREVIEW_ID,
      mockUserId: MOCK_USER_ID,
    });

    expect(result.status).toBe('uncertain');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a pending operation from the confirmation response', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'pending',
      simulatedPageReference: null,
      safeErrorCategory: null,
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(operation, 202));
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.confirmOperation({
        previewId: PREVIEW_ID,
        mockUserId: MOCK_USER_ID,
      })
    ).resolves.toEqual(operation);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ previewId: PREVIEW_ID })
    );
  });

  it('preserves rate-limit errors and failed operation metadata without retrying', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'failed',
      simulatedPageReference: null,
      safeErrorCategory: 'rate_limited',
    };
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        error: {
          category: 'rate_limited',
          message: 'The simulated destination is temporarily rate limited.',
        },
        operation,
      }, 429)
    );
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.confirmOperation({
        previewId: PREVIEW_ID,
        mockUserId: MOCK_USER_ID,
      })
    ).rejects.toMatchObject({
      status: 429,
      category: 'rate_limited',
      operation,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ previewId: PREVIEW_ID })
    );
  });

  it('preserves safe API errors and failed operation metadata', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'failed',
      simulatedPageReference: null,
      safeErrorCategory: 'adapter_failure',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        error: {
          category: 'adapter_failure',
          message: 'The simulated operation failed.',
        },
        operation,
      }, 502)
    );

    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.confirmOperation({
        previewId: PREVIEW_ID,
        mockUserId: MOCK_USER_ID,
      })
    ).rejects.toMatchObject({
      status: 502,
      category: 'adapter_failure',
      operation,
    });
  });

  it('rejects a missing mock identity before making a request', async () => {
    const fetchMock = vi.fn();
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.createPreview({ issueId: 'DEMO-42' })
    ).rejects.toBeInstanceOf(ApiError);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('handles local application network failures safely', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Internal details'));
    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(
      client.getOperationStatus({
        operationId: OPERATION_ID,
        mockUserId: MOCK_USER_ID,
      })
    ).rejects.toMatchObject({
      status: 0,
      category: 'service_unavailable',
      message: 'The local application could not be reached.',
    });
  });
});
