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
    const claimRepository = createOperationRepository(pool);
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

    const previewId = randomUUID();
    const candidates = Array.from({ length: 10 }, () => ({
      operationId: randomUUID(),
      previewId,
      mockOwnerId: randomUUID(),
      status: 'pending'
    }));
    const claims = await Promise.all(
      candidates.map((candidate) => claimRepository.claimOperation(candidate))
    );
    const winners = claims.filter((claim) => claim.claimed);
    assert.equal(winners.length, 1, 'Exactly one concurrent claimant must insert the operation');
    for (const claim of claims) {
      assert.deepEqual(claim.operation, winners[0].operation);
    }
    assert.deepEqual(await claimRepository.findByPreviewId(previewId.toUpperCase()), winners[0].operation);

    const repeated = await claimRepository.claimOperation({
      operationId: randomUUID(),
      previewId,
      mockOwnerId: randomUUID(),
      status: 'pending'
    });
    assert.equal(repeated.claimed, false);
    assert.deepEqual(repeated.operation, winners[0].operation);

    const separatePreview = await claimRepository.claimOperation({
      operationId: randomUUID(),
      previewId: randomUUID(),
      mockOwnerId: randomUUID(),
      status: 'pending'
    });
    assert.equal(separatePreview.claimed, true);
    assert.notEqual(separatePreview.operation.previewId, winners[0].operation.previewId);

    const succeeded = {
      ...winners[0].operation,
      status: 'succeeded',
      simulatedPageReference: randomUUID(),
      safeErrorCategory: null
    };
    assert.deepEqual(await claimRepository.completePendingOperation(succeeded), succeeded);
    assert.deepEqual(await claimRepository.findById(succeeded.operationId), succeeded);
    assert.deepEqual(await claimRepository.completePendingOperation({
      ...succeeded,
      status: 'failed',
      simulatedPageReference: null,
      safeErrorCategory: 'adapter_failure'
    }), succeeded);

    for (const [status, safeErrorCategory] of [
      ['failed', 'adapter_failure'],
      ['uncertain', 'uncertain_outcome']
    ]) {
      const claim = await claimRepository.claimOperation({
        operationId: randomUUID(),
        previewId: randomUUID(),
        mockOwnerId: randomUUID(),
        status: 'pending'
      });
      assert.equal(claim.claimed, true);
      const outcome = {
        ...claim.operation,
        status,
        simulatedPageReference: null,
        safeErrorCategory
      };
      assert.deepEqual(await claimRepository.completePendingOperation(outcome), outcome);
      assert.deepEqual(await claimRepository.findById(outcome.operationId), outcome);
    }

    const pendingWithoutEvidence = await claimRepository.claimOperation({
      operationId: randomUUID(),
      previewId: randomUUID(),
      mockOwnerId: randomUUID(),
      status: 'pending'
    });
    const recovered = await claimRepository.recoverPendingOperations();
    assert.deepEqual(
      recovered.map(({ operationId }) => operationId).sort(),
      [separatePreview.operation.operationId, pendingWithoutEvidence.operation.operationId].sort()
    );

    const expectedUncertain = {
      ...separatePreview.operation,
      status: 'uncertain',
      simulatedPageReference: null,
      safeErrorCategory: 'uncertain_outcome'
    };
    assert.deepEqual(await claimRepository.findById(expectedUncertain.operationId), expectedUncertain);
    const evidenceReference = randomUUID();
    const recoveredSuccess = {
      ...expectedUncertain,
      status: 'succeeded',
      simulatedPageReference: evidenceReference,
      safeErrorCategory: null
    };
    assert.deepEqual(await claimRepository.completeUncertainOperation(
      expectedUncertain.operationId.toUpperCase(),
      evidenceReference.toUpperCase()
    ), recoveredSuccess);
    assert.deepEqual(await claimRepository.findById(expectedUncertain.operationId), recoveredSuccess);

    const noEvidence = await claimRepository.findById(pendingWithoutEvidence.operation.operationId);
    assert.equal(noEvidence.status, 'uncertain');
    assert.equal(noEvidence.simulatedPageReference, null);
    assert.equal(noEvidence.safeErrorCategory, 'uncertain_outcome');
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
