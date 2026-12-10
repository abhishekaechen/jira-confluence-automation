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
