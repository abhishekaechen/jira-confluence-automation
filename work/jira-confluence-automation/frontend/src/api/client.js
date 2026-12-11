
export class ApiError extends Error {
  constructor({ status, category, message, operation = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.category = category;
    this.operation = operation;
  }
}

export function createApiClient({
  fetchImpl = globalThis.fetch,
  baseUrl = '/api',
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('A fetch implementation is required.');
  }

  async function request(path, { method = 'GET', body, mockUserId } = {}) {
    if (typeof mockUserId !== 'string' || !mockUserId.trim()) {
      throw new ApiError({
        status: 0,
        category: 'unauthenticated',
        message: 'A valid mock identity is required.',
      });
    }

    const headers = {
      'X-Mock-User-Id': mockUserId,
    };

    const options = { method, headers };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let response;

    try {
      response = await fetchImpl(`${baseUrl}${path}`, options);
    } catch {
      throw new ApiError({
        status: 0,
        category: 'service_unavailable',
        message: 'The local application could not be reached.',
      });
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new ApiError({
        status: response.status,
        category: 'internal_error',
        message: 'The application returned an invalid response.',
      });
    }

    if (!response.ok) {
      const error = data?.error;

      throw new ApiError({
        status: response.status,
        category: error?.category || 'internal_error',
        message: error?.message || 'The request could not be completed.',
        operation: data?.operation || null,
      });
    }

    return data;
  }

  return {
    createPreview({ issueId, mockUserId }) {
      return request('/previews', {
        method: 'POST',
        body: { issueId },
        mockUserId,
      });
    },

    confirmOperation({ previewId, mockUserId }) {
      return request('/operations', {
        method: 'POST',
        body: { previewId },
        mockUserId,
      });
    },

    getOperationStatus({ operationId, mockUserId }) {
      return request(`/operations/${encodeURIComponent(operationId)}`, {
        mockUserId,
      });
    },
  };
}
