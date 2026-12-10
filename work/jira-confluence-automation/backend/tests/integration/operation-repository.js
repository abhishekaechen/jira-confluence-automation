const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { createDatabasePool } = require('../../src/persistence/database');
const { createOperationRepository, DuplicatePreviewError, DatabaseError } = require('../../src/persistence/operation-repository');

test('repository works against isolated PostgreSQL with safe failure handling', async () => {
  const env = {
    POSTGRES_HOST: process.env.T004_TEST_POSTGRES_HOST,
    POSTGRES_PORT: process.env.T004_TEST_POSTGRES_PORT,
    POSTGRES_USER: process.env.T004_TEST_POSTGRES_USER,
    POSTGRES_PASSWORD: process.env.T004_TEST_POSTGRES_PASSWORD,
    POSTGRES_DB: process.env.T004_TEST_POSTGRES_DB
  };
  assert.equal(env.POSTGRES_HOST, '127.0.0.1', 'Integration tests require a loopback test host');
  assert.match(env.POSTGRES_DB || '', /^t004_test_[a-f0-9]{12}$/, 'Integration tests require a uniquely named test database');
  assert.ok(env.POSTGRES_PORT, 'Integration tests require an explicit test port');

  const pool = createDatabasePool(env);
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const repository = createOperationRepository(client);
    const schema = await client.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'operations' ORDER BY column_name"
    );
    assert.deepEqual(schema.rows.map((row) => row.column_name), [
      'mock_owner_id', 'operation_id', 'preview_id', 'safe_error_category',
      'simulated_page_reference', 'status'
    ]);
    const operation = {
      operationId: randomUUID(),
      previewId: randomUUID(),
      mockOwnerId: randomUUID(),
      status: 'pending',
      simulatedPageReference: null,
      safeErrorCategory: null
    };
    assert.deepEqual(await repository.createOperation(operation), operation);
    assert.deepEqual(await repository.findById(operation.operationId.toUpperCase()), operation);
    assert.equal(await repository.findById(randomUUID()), null);

    const withOptionalFields = {
      ...operation,
      operationId: randomUUID(),
      previewId: randomUUID(),
      status: 'uncertain',
      simulatedPageReference: randomUUID(),
      safeErrorCategory: 'uncertain_outcome'
    };
    assert.deepEqual(await repository.createOperation(withOptionalFields), withOptionalFields);
    assert.deepEqual(await repository.findById(withOptionalFields.operationId), withOptionalFields);

    await client.query('SAVEPOINT duplicate_preview');
    await assert.rejects(
      repository.createOperation({ ...operation, operationId: randomUUID(), previewId: operation.previewId.toUpperCase() }),
      DuplicatePreviewError
    );
    await client.query('ROLLBACK TO SAVEPOINT duplicate_preview');
    assert.deepEqual(await repository.findById(operation.operationId), operation);

    await client.query('SAVEPOINT duplicate_operation');
    await assert.rejects(
      repository.createOperation({ ...operation, previewId: randomUUID() }),
      (error) => error instanceof DatabaseError && error.sqlState === '23505' &&
        !error.message.includes(operation.operationId) && !error.message.includes(env.POSTGRES_PASSWORD)
    );
    await client.query('ROLLBACK TO SAVEPOINT duplicate_operation');
  } finally {
    try {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } finally {
          client.release();
        }
      }
    } finally {
      await pool.end();
    }
  }

  const unavailablePool = createDatabasePool({ ...env, POSTGRES_PASSWORD: `${env.POSTGRES_PASSWORD}-wrong` });
  try {
    const repository = createOperationRepository(unavailablePool);
    const id = randomUUID();
    await assert.rejects(repository.findById(id), (error) =>
      error instanceof DatabaseError && error.sqlState === '28P01' &&
      !String(error.stack).includes(env.POSTGRES_PASSWORD) &&
      !String(error.stack).includes(id));
  } finally {
    await unavailablePool.end();
  }
});
