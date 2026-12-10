const { DatabaseError: PostgresDatabaseError } = require('pg');
const { getSystemErrorMap } = require('node:util');

const fields = new Set([
  'operationId',
  'previewId',
  'mockOwnerId',
  'status',
  'simulatedPageReference',
  'safeErrorCategory'
]);
const statuses = new Set(['pending', 'succeeded', 'failed', 'uncertain']);
const errorCategories = new Set(['adapter_failure', 'rate_limited', 'uncertain_outcome']);
const systemErrorCodes = new Set([...getSystemErrorMap().values()].map(([code]) => code));
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const columns = `
  operation_id AS "operationId",
  preview_id AS "previewId",
  mock_owner_id AS "mockOwnerId",
  status,
  simulated_page_reference AS "simulatedPageReference",
  safe_error_category AS "safeErrorCategory"
`;

class DuplicatePreviewError extends Error {
  constructor() {
    super('An operation already exists for this preview.');
    this.name = 'DuplicatePreviewError';
    this.code = 'DUPLICATE_PREVIEW';
  }
}

class DatabaseError extends Error {
  constructor(error) {
    super('The operation database request failed.');
    this.name = 'DatabaseError';
    this.code = 'DATABASE_ERROR';
    if (error instanceof PostgresDatabaseError &&
        typeof error.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code) &&
        error.code !== '00000' && !systemErrorCodes.has(error.code)) {
      this.sqlState = error.code;
    }
  }
}

function normalizeId(value) {
  if (typeof value !== 'string' || !uuidV4.test(value)) {
    throw new TypeError('Operation identifiers must be UUID v4 values.');
  }
  return value.toLowerCase();
}

function validateOperation(operation) {
  if (operation === null || typeof operation !== 'object' || Array.isArray(operation) ||
      Reflect.ownKeys(operation).some((key) => !fields.has(key))) {
    throw new TypeError('Operation metadata contains invalid fields.');
  }
  for (const name of ['operationId', 'previewId', 'mockOwnerId', 'status']) {
    if (!Object.hasOwn(operation, name)) {
      throw new TypeError('Operation metadata is missing a required field.');
    }
  }
  const operationId = normalizeId(operation.operationId);
  const previewId = normalizeId(operation.previewId);
  const mockOwnerId = normalizeId(operation.mockOwnerId);
  const status = operation.status;
  if (!statuses.has(status)) {
    throw new TypeError('Operation metadata has an invalid status.');
  }
  const reference = Object.hasOwn(operation, 'simulatedPageReference') ? operation.simulatedPageReference : null;
  const errorCategory = Object.hasOwn(operation, 'safeErrorCategory') ? operation.safeErrorCategory : null;
  const simulatedPageReference = reference === null ? null : normalizeId(reference);
  if (errorCategory !== null && !errorCategories.has(errorCategory)) {
    throw new TypeError('Operation metadata has an invalid error category.');
  }
  return [operationId, previewId, mockOwnerId, status, simulatedPageReference, errorCategory];
}

function createOperationRepository(database) {
  async function query(text, values) {
    try {
      return await database.query(text, values);
    } catch (error) {
      if (error?.code === '23505' && error.constraint === 'operations_preview_id_key') {
        throw new DuplicatePreviewError();
      }
      throw new DatabaseError(error);
    }
  }

  return {
    async createOperation(operation) {
      const values = validateOperation(operation);
      const result = await query(
        `INSERT INTO public.operations
          (operation_id, preview_id, mock_owner_id, status, simulated_page_reference, safe_error_category)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${columns}`,
        values
      );
      return result.rows[0];
    },

    async findById(operationId) {
      const normalizedId = normalizeId(operationId);
      const result = await query(
        `SELECT ${columns} FROM public.operations WHERE operation_id = $1`,
        [normalizedId]
      );
      return result.rows[0] ?? null;
    }
  };
}

module.exports = { createOperationRepository, DuplicatePreviewError, DatabaseError };
