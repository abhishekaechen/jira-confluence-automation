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

function validateTerminalOperation(operation) {
  const values = validateOperation(operation);
  const [, , , status, simulatedPageReference, errorCategory] = values;

  if (
    (status === 'succeeded' && (simulatedPageReference === null || errorCategory !== null))
    || (status === 'failed' && (
      simulatedPageReference !== null
      || !['adapter_failure', 'rate_limited'].includes(errorCategory)
    ))
    || (status === 'uncertain' && (
      simulatedPageReference !== null || errorCategory !== 'uncertain_outcome'
    ))
    || status === 'pending'
  ) {
    throw new TypeError('Operation outcome metadata is inconsistent.');
  }

  return values;
}

function createOperationRepository(database) {
  async function queryOn(connection, text, values) {
    try {
      return await connection.query(text, values);
    } catch (error) {
      if (error?.code === '23505' && error.constraint === 'operations_preview_id_key') {
        throw new DuplicatePreviewError();
      }
      throw new DatabaseError(error);
    }
  }

  async function query(text, values) {
    return queryOn(database, text, values);
  }

  async function findOperationByPreviewId(connection, previewId) {
    const result = await queryOn(
      connection,
      `SELECT ${columns} FROM public.operations WHERE preview_id = $1`,
      [previewId]
    );
    return result.rows[0] ?? null;
  }

  async function findOperationById(connection, operationId) {
    const result = await queryOn(
      connection,
      `SELECT ${columns} FROM public.operations WHERE operation_id = $1`,
      [operationId]
    );
    return result.rows[0] ?? null;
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

    async claimOperation(operation) {
      if (typeof database.connect !== 'function') {
        throw new TypeError('Atomic operation claims require a PostgreSQL pool.');
      }

      const values = validateOperation(operation);
      if (values[3] !== 'pending' || values[4] !== null || values[5] !== null) {
        throw new TypeError('A claimed operation must start pending without an outcome.');
      }

      let client;
      try {
        client = await database.connect();
      } catch (error) {
        throw new DatabaseError(error);
      }

      let transactionStarted = false;
      try {
        await queryOn(client, 'BEGIN', []);
        transactionStarted = true;
        const inserted = await queryOn(
          client,
          `INSERT INTO public.operations
            (operation_id, preview_id, mock_owner_id, status, simulated_page_reference, safe_error_category)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (preview_id) DO NOTHING
           RETURNING ${columns}`,
          values
        );

        if (inserted.rows[0]) {
          await queryOn(client, 'COMMIT', []);
          transactionStarted = false;
          return { operation: inserted.rows[0], claimed: true };
        }

        const existing = await findOperationByPreviewId(client, values[1]);
        if (!existing) {
          throw new DatabaseError(new Error('The claimed operation could not be retrieved.'));
        }

        await queryOn(client, 'COMMIT', []);
        transactionStarted = false;
        return { operation: existing, claimed: false };
      } catch (error) {
        if (transactionStarted) {
          await queryOn(client, 'ROLLBACK', []);
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async completePendingOperation(operation) {
      const values = validateTerminalOperation(operation);
      const updated = await query(
        `UPDATE public.operations
         SET status = $4, simulated_page_reference = $5, safe_error_category = $6
         WHERE operation_id = $1 AND preview_id = $2 AND mock_owner_id = $3 AND status = 'pending'
         RETURNING ${columns}`,
        values
      );
      if (updated.rows[0]) {
        return updated.rows[0];
      }

      const existing = await findOperationById(database, values[0]);
      if (
        existing
        && existing.previewId === values[1]
        && existing.mockOwnerId === values[2]
        && existing.status !== 'pending'
      ) {
        return existing;
      }
      return null;
    },

    async recoverPendingOperations() {
      const result = await query(
        `UPDATE public.operations
         SET status = 'uncertain', simulated_page_reference = NULL, safe_error_category = 'uncertain_outcome'
         WHERE status = 'pending'
         RETURNING ${columns}`,
        []
      );
      return result.rows;
    },

    async completeUncertainOperation(operationId, simulatedPageReference) {
      const normalizedOperationId = normalizeId(operationId);
      const normalizedPageReference = normalizeId(simulatedPageReference);
      const updated = await query(
        `UPDATE public.operations
         SET status = 'succeeded', simulated_page_reference = $2, safe_error_category = NULL
         WHERE operation_id = $1 AND status = 'uncertain'
           AND simulated_page_reference IS NULL AND safe_error_category = 'uncertain_outcome'
         RETURNING ${columns}`,
        [normalizedOperationId, normalizedPageReference]
      );
      if (updated.rows[0]) {
        return updated.rows[0];
      }

      const existing = await findOperationById(database, normalizedOperationId);
      if (
        existing
        && existing.status === 'succeeded'
        && existing.simulatedPageReference === normalizedPageReference
      ) {
        return existing;
      }
      return existing;
    },

    async findById(operationId) {
      return findOperationById(database, normalizeId(operationId));
    },

    async findByPreviewId(previewId) {
      return findOperationByPreviewId(database, normalizeId(previewId));
    }
  };
}

module.exports = { createOperationRepository, DuplicatePreviewError, DatabaseError };
