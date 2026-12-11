const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { DatabaseError: PostgresDatabaseError } = require('pg');
const { createOperationRepository, DuplicatePreviewError, DatabaseError } = require('../src/persistence/operation-repository');

const operation = {
  operationId: randomUUID(),
  previewId: randomUUID(),
  mockOwnerId: randomUUID(),
  status: 'pending'
};

function postgresError(code, constraint) {
  const error = new PostgresDatabaseError('credential-sentinel sensitive-sentinel', 0, 'error');
  error.code = code;
  error.constraint = constraint;
  return error;
}

test('repository binds metadata and lookup identifiers as parameters', async () => {
  const calls = [];
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [operation] };
    }
  });

  assert.deepEqual(await repository.createOperation({
    ...operation,
    operationId: operation.operationId.toUpperCase()
  }), operation);
  assert.deepEqual(await repository.findById(operation.operationId.toUpperCase()), operation);
  assert.match(calls[0].text, /VALUES \(\$1, \$2, \$3, \$4, \$5, \$6\)/);
  assert.deepEqual(calls[0].values, [
    operation.operationId, operation.previewId, operation.mockOwnerId, 'pending', null, null
  ]);
  assert.match(calls[1].text, /operation_id = \$1/);
  assert.deepEqual(calls[1].values, [operation.operationId]);
  assert.ok(calls.every(({ text }) => !text.includes(operation.operationId)));
});

test('repository rejects unexpected and invalid metadata before querying', async () => {
  const repository = createOperationRepository({ query() { assert.fail('Unexpected database query'); } });
  const invalid = [
    null, [], {}, { ...operation, previewContent: 'not permitted' },
    { ...operation, operationId: '' }, { ...operation, previewId: 1 },
    { ...operation, mockOwnerId: '  ' }, { ...operation, status: 'invalid' },
    { ...operation, simulatedPageReference: undefined },
    { ...operation, safeErrorCategory: '\0' },
    { ...operation, operationId: `${operation.operationId}'; SELECT 1; --` },
    { ...operation, previewId: 'synthetic issue description' },
    { ...operation, mockOwnerId: 'credential-sentinel' },
    { ...operation, simulatedPageReference: 'synthetic page content' },
    { ...operation, safeErrorCategory: 'arbitrary error message' },
    { ...operation, safeErrorCategory: 'unsupported_category' },
    { ...operation, operationId: '123e4567-e89b-12d3-a456-426614174000' },
    { ...operation, previewId: '123e4567-e89b-42d3-7456-426614174000' },
    { ...operation, [Symbol('extra')]: 'not permitted' }
  ];
  for (const value of invalid) {
    await assert.rejects(repository.createOperation(value), TypeError);
  }
  await assert.rejects(repository.findById(' '), TypeError);
});

test('repository reports only the preview constraint as a duplicate', async () => {
  const database = { async query() { throw this.failure; } };
  const repository = createOperationRepository(database);
  database.failure = postgresError('23505', 'operations_preview_id_key');
  await assert.rejects(repository.createOperation(operation), (error) =>
    error instanceof DuplicatePreviewError && !String(error.stack).includes('sensitive-sentinel'));

  for (const failure of [
    postgresError('23505', 'operations_pkey'),
    postgresError('08006')
  ]) {
    database.failure = failure;
    await assert.rejects(repository.createOperation(operation), (error) =>
      error instanceof DatabaseError &&
      error.sqlState === failure.code &&
      !String(error.stack).includes('credential-sentinel') &&
      !String(error.stack).includes('sensitive-sentinel'));
  }
});

test('repository accepts only approved error categories', async () => {
  const values = [];
  const repository = createOperationRepository({
    async query(text, parameters) {
      values.push(parameters);
      return { rows: [{}] };
    }
  });
  for (const category of ['adapter_failure', 'rate_limited', 'uncertain_outcome', null]) {
    await repository.createOperation({ ...operation, safeErrorCategory: category });
  }
  assert.deepEqual(values.map((parameters) => parameters[5]),
    ['adapter_failure', 'rate_limited', 'uncertain_outcome', null]);
});

test('network and non-PostgreSQL errors are not classified as SQLSTATE', async () => {
  const database = { async query() { throw this.failure; } };
  const repository = createOperationRepository(database);
  for (const code of ['EPIPE', 'ECONNRESET', 'ETIMEDOUT', '08006']) {
    database.failure = Object.assign(new Error('credential-sentinel sensitive-sentinel'), { code });
    await assert.rejects(repository.findById(operation.operationId), (error) =>
      error instanceof DatabaseError && error.sqlState === undefined &&
      !String(error.stack).includes('credential-sentinel') &&
      !String(error.stack).includes('sensitive-sentinel'));
  }
  for (const code of ['EPIPE', '00000', 'BAD']) {
    database.failure = postgresError(code);
    await assert.rejects(repository.findById(operation.operationId), (error) =>
      error instanceof DatabaseError && error.sqlState === undefined);
  }
});

test('repository returns null when no operation exists', async () => {
  const repository = createOperationRepository({ async query() { return { rows: [] }; } });
  assert.equal(await repository.findById(randomUUID()), null);
});

test('repository finds operations by normalized preview ID using a parameter', async () => {
  const calls = [];
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [operation] };
    }
  });

  assert.deepEqual(await repository.findByPreviewId(operation.previewId.toUpperCase()), operation);
  assert.match(calls[0].text, /preview_id = \$1/);
  assert.deepEqual(calls[0].values, [operation.previewId]);
  assert.equal(calls[0].text.includes(operation.previewId), false);
});

test('operation ID lookup selects only parameterized operation metadata', async () => {
  const calls = [];
  const stored = {
    ...operation,
    status: 'uncertain',
    simulatedPageReference: null,
    safeErrorCategory: 'uncertain_outcome'
  };
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [stored] };
    }
  });

  assert.deepEqual(await repository.findById(operation.operationId.toUpperCase()), stored);
  assert.deepEqual(Object.keys(stored), [
    'operationId',
    'previewId',
    'mockOwnerId',
    'status',
    'simulatedPageReference',
    'safeErrorCategory'
  ]);
  assert.match(calls[0].text, /SELECT[\s\S]*FROM public\.operations WHERE operation_id = \$1/);
  assert.deepEqual(calls[0].values, [operation.operationId]);
  assert.doesNotMatch(calls[0].text, /description|page_content|evidence/i);
});

test('atomic claim uses a transaction and reports the winning insert', async () => {
  const calls = [];
  let released = false;
  const client = {
    async query(text, values) {
      calls.push({ text, values });
      if (text.startsWith('INSERT')) {
        return { rows: [operation] };
      }
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const repository = createOperationRepository({
    async connect() {
      return client;
    }
  });

  const result = await repository.claimOperation(operation);

  assert.deepEqual(result, { operation, claimed: true });
  assert.deepEqual(calls.map(({ text }) => text), [
    'BEGIN',
    calls[1].text,
    'COMMIT'
  ]);
  assert.match(calls[1].text, /ON CONFLICT \(preview_id\) DO NOTHING/);
  assert.deepEqual(calls[1].values, [
    operation.operationId, operation.previewId, operation.mockOwnerId,
    'pending', null, null
  ]);
  assert.equal(released, true);
});

test('atomic claim returns the existing operation when another caller won', async () => {
  const calls = [];
  const candidate = { ...operation, operationId: randomUUID() };
  const client = {
    async query(text, values) {
      calls.push({ text, values });
      if (text.startsWith('SELECT')) {
        return { rows: [operation] };
      }
      return { rows: [] };
    },
    release() {}
  };
  const repository = createOperationRepository({
    async connect() {
      return client;
    }
  });

  assert.deepEqual(await repository.claimOperation(candidate), {
    operation,
    claimed: false
  });
  assert.deepEqual(calls.map(({ text }) => text), [
    'BEGIN',
    calls[1].text,
    calls[2].text,
    'COMMIT'
  ]);
  assert.match(calls[2].text, /preview_id = \$1/);
  assert.deepEqual(calls[2].values, [operation.previewId]);
});

test('atomic claim rolls back on database errors and releases its client', async () => {
  const calls = [];
  let released = false;
  const client = {
    async query(text, values) {
      calls.push({ text, values });
      if (text.startsWith('INSERT')) {
        throw postgresError('08006');
      }
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const repository = createOperationRepository({
    async connect() {
      return client;
    }
  });

  await assert.rejects(repository.claimOperation(operation), (error) =>
    error instanceof DatabaseError && error.sqlState === '08006');
  assert.deepEqual(calls.map(({ text }) => text), [
    'BEGIN',
    calls[1].text,
    'ROLLBACK'
  ]);
  assert.equal(released, true);
});

test('claim accepts only a new pending operation and requires a pool', async () => {
  let connectCalls = 0;
  const pool = {
    async connect() {
      connectCalls += 1;
      return { async query() { return { rows: [] }; }, release() {} };
    }
  };
  const repository = createOperationRepository(pool);
  await assert.rejects(repository.claimOperation({ ...operation, status: 'succeeded' }), TypeError);
  await assert.rejects(
    createOperationRepository({ async query() { return { rows: [] }; } }).claimOperation(operation),
    TypeError
  );
  assert.equal(connectCalls, 0);
});

test('repository completes only a pending operation with contract-consistent outcome metadata', async () => {
  const calls = [];
  const succeeded = {
    ...operation,
    status: 'succeeded',
    simulatedPageReference: randomUUID(),
    safeErrorCategory: null
  };
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [succeeded] };
    }
  });

  assert.deepEqual(await repository.completePendingOperation(succeeded), succeeded);
  assert.match(calls[0].text, /status = 'pending'/);
  assert.match(calls[0].text, /UPDATE public\.operations/);
  assert.deepEqual(calls[0].values, [
    succeeded.operationId, succeeded.previewId, succeeded.mockOwnerId,
    'succeeded', succeeded.simulatedPageReference, null
  ]);
});

test('repository rejects inconsistent or nonterminal outcomes before querying', async () => {
  let queries = 0;
  const repository = createOperationRepository({
    async query() {
      queries += 1;
      return { rows: [] };
    }
  });
  const invalidOutcomes = [
    { ...operation, status: 'pending' },
    { ...operation, status: 'succeeded' },
    { ...operation, status: 'succeeded', simulatedPageReference: randomUUID(), safeErrorCategory: 'adapter_failure' },
    { ...operation, status: 'failed', safeErrorCategory: null },
    { ...operation, status: 'failed', simulatedPageReference: randomUUID(), safeErrorCategory: 'adapter_failure' },
    { ...operation, status: 'uncertain', safeErrorCategory: 'adapter_failure' },
    { ...operation, status: 'uncertain', simulatedPageReference: randomUUID(), safeErrorCategory: 'uncertain_outcome' }
  ];

  for (const invalid of invalidOutcomes) {
    await assert.rejects(repository.completePendingOperation(invalid), TypeError);
  }
  assert.equal(queries, 0);
});

test('startup recovery marks only pending rows uncertain and clears page references', async () => {
  const recovered = {
    ...operation,
    status: 'uncertain',
    simulatedPageReference: null,
    safeErrorCategory: 'uncertain_outcome'
  };
  const calls = [];
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [recovered] };
    }
  });

  assert.deepEqual(await repository.recoverPendingOperations(), [recovered]);
  assert.match(calls[0].text, /WHERE status = 'pending'/);
  assert.match(calls[0].text, /status = 'uncertain'/);
  assert.match(calls[0].text, /simulated_page_reference = NULL/);
  assert.match(calls[0].text, /safe_error_category = 'uncertain_outcome'/);
  assert.deepEqual(calls[0].values, []);
});

test('uncertain success requires a normalized UUIDv4 evidence reference', async () => {
  const pageReference = randomUUID();
  const succeeded = {
    ...operation,
    status: 'succeeded',
    simulatedPageReference: pageReference,
    safeErrorCategory: null
  };
  const calls = [];
  const repository = createOperationRepository({
    async query(text, values) {
      calls.push({ text, values });
      return { rows: [succeeded] };
    }
  });

  assert.deepEqual(await repository.completeUncertainOperation(
    operation.operationId.toUpperCase(),
    pageReference.toUpperCase()
  ), succeeded);
  assert.match(calls[0].text, /status = 'uncertain'/);
  assert.match(calls[0].text, /safe_error_category = 'uncertain_outcome'/);
  assert.deepEqual(calls[0].values, [operation.operationId, pageReference]);
});

test('uncertain completion rejects invalid operation or page identifiers before querying', async () => {
  let queries = 0;
  const repository = createOperationRepository({
    async query() {
      queries += 1;
      return { rows: [] };
    }
  });

  await assert.rejects(repository.completeUncertainOperation('invalid', randomUUID()), TypeError);
  await assert.rejects(repository.completeUncertainOperation(operation.operationId, 'not-a-uuid'), TypeError);
  assert.equal(queries, 0);
});
