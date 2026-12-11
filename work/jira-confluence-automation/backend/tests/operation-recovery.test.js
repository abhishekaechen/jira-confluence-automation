'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { createOperationRecoveryService } = require('../src/operations/recovery-service');

function createOperation(status = 'uncertain') {
  return {
    operationId: randomUUID().toLowerCase(),
    previewId: randomUUID().toLowerCase(),
    mockOwnerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    status,
    simulatedPageReference: null,
    safeErrorCategory: status === 'pending' ? null : 'uncertain_outcome'
  };
}

function createRepository(operations) {
  const records = new Map(operations.map((operation) => [operation.operationId, { ...operation }]));
  let recoverCalls = 0;
  const repository = {
    get recoverCalls() {
      return recoverCalls;
    },
    async recoverPendingOperations() {
      recoverCalls += 1;
      const recovered = [];
      for (const [operationId, operation] of records) {
        if (operation.status === 'pending') {
          const uncertain = {
            ...operation,
            status: 'uncertain',
            simulatedPageReference: null,
            safeErrorCategory: 'uncertain_outcome'
          };
          records.set(operationId, uncertain);
          recovered.push(uncertain);
        }
      }
      return recovered;
    },
    async findById(operationId) {
      return records.get(operationId) || null;
    },
    async completeUncertainOperation(operationId, pageReference) {
      const operation = records.get(operationId);
      if (!operation || operation.status !== 'uncertain') {
        return operation || null;
      }
      const succeeded = {
        ...operation,
        status: 'succeeded',
        simulatedPageReference: pageReference,
        safeErrorCategory: null
      };
      records.set(operationId, succeeded);
      return succeeded;
    }
  };
  return repository;
}

function createRecovery(operations, getEvidenceByOperationId) {
  const createPageCalls = [];
  return {
    createPageCalls,
    service: createOperationRecoveryService({
      operations,
      confluenceAdapter: {
        async createPage(input) {
          createPageCalls.push(input);
        },
        getEvidenceByOperationId
      }
    })
  };
}

test('startup recovery changes every pending operation to uncertain once', async () => {
  const pending = createOperation('pending');
  const anotherPending = createOperation('pending');
  const succeeded = {
    ...createOperation('succeeded'),
    simulatedPageReference: randomUUID().toLowerCase(),
    safeErrorCategory: null
  };
  const repository = createRepository([pending, anotherPending, succeeded]);
  const { service } = createRecovery(repository, () => null);

  const recovered = await service.initialize();
  await service.initialize();

  assert.equal(repository.recoverCalls, 1);
  assert.deepEqual(recovered.map(({ operationId }) => operationId).sort(),
    [pending.operationId, anotherPending.operationId].sort());
  for (const operationId of [pending.operationId, anotherPending.operationId]) {
    assert.deepEqual(await repository.findById(operationId), {
      ...[pending, anotherPending].find((item) => item.operationId === operationId),
      status: 'uncertain',
      simulatedPageReference: null,
      safeErrorCategory: 'uncertain_outcome'
    });
  }
  assert.deepEqual(await repository.findById(succeeded.operationId), succeeded);
});

test('operation-ID evidence reconciles an uncertain operation to succeeded without creating a page', async () => {
  const operation = createOperation();
  const pageReference = randomUUID().toUpperCase();
  const repository = createRepository([operation]);
  const evidenceLookups = [];
  const { service, createPageCalls } = createRecovery(repository, (operationId) => {
    evidenceLookups.push(operationId);
    return { operationId, pageReference };
  });

  const result = await service.reconcileOperation(operation.operationId.toUpperCase());

  assert.deepEqual(evidenceLookups, [operation.operationId]);
  assert.equal(result.status, 'succeeded');
  assert.equal(result.simulatedPageReference, pageReference.toLowerCase());
  assert.equal(result.safeErrorCategory, null);
  assert.deepEqual(createPageCalls, []);
});

test('missing evidence leaves an uncertain operation without a page reference', async () => {
  const operation = createOperation();
  const repository = createRepository([operation]);
  const evidenceLookups = [];
  const { service, createPageCalls } = createRecovery(repository, (operationId) => {
    evidenceLookups.push(operationId);
    return null;
  });

  const result = await service.reconcileOperation(operation.operationId);

  assert.deepEqual(evidenceLookups, [operation.operationId]);
  assert.equal(result.status, 'uncertain');
  assert.equal(result.simulatedPageReference, null);
  assert.equal(result.safeErrorCategory, 'uncertain_outcome');
  assert.deepEqual(createPageCalls, []);
});

test('mismatched or malformed evidence cannot establish success', async () => {
  const operation = createOperation();
  const repository = createRepository([operation]);
  const responses = [
    { operationId: randomUUID(), pageReference: randomUUID() },
    { operationId: operation.operationId, pageReference: 'not-a-uuid' }
  ];
  const { service } = createRecovery(repository, () => responses.shift());

  for (let index = 0; index < 2; index += 1) {
    const result = await service.reconcileOperation(operation.operationId);
    assert.equal(result.status, 'uncertain');
    assert.equal(result.simulatedPageReference, null);
    assert.equal(result.safeErrorCategory, 'uncertain_outcome');
  }
});

test('only uncertain operations are checked for evidence', async () => {
  const succeeded = {
    ...createOperation('succeeded'),
    simulatedPageReference: randomUUID(),
    safeErrorCategory: null
  };
  const repository = createRepository([succeeded]);
  let evidenceLookups = 0;
  const { service } = createRecovery(repository, () => {
    evidenceLookups += 1;
    return null;
  });

  assert.deepEqual(await service.reconcileOperation(succeeded.operationId), succeeded);
  assert.equal(evidenceLookups, 0);
});

test('invalid operation IDs are rejected before evidence lookup', async () => {
  const repository = createRepository([]);
  let evidenceLookups = 0;
  const { service } = createRecovery(repository, () => {
    evidenceLookups += 1;
    return null;
  });

  await assert.rejects(service.reconcileOperation('invalid'), TypeError);
  assert.equal(evidenceLookups, 0);
  assert.equal(repository.recoverCalls, 0);
});
