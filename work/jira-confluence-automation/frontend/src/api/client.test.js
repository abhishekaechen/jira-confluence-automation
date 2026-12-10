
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
      issue: { issueId: 'DEMO-42' },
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

  it('retrieves operation status without a request body', async () => {
    const operation = {
      operationId: OPERATION_ID,
      previewId: PREVIEW_ID,
      status: 'pending',
      simulatedPageReference: null,
      safeErrorCategory: null,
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
