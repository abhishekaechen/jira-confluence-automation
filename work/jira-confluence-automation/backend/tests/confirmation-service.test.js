'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { MockConfluenceError, createMockConfluenceAdapter } = require('../src/adapters/mock-confluence-adapter');
const { MOCK_DESTINATION } = require('../src/destinations/mock-destination');
const { resolveMockIdentity, MockOwnershipError } = require('../src/identity/mock-identity');
const { DatabaseError } = require('../src/persistence/operation-repository');
const { createOperationRecoveryService } = require('../src/operations/recovery-service');
const {
  OperationDependencyUnavailableError,
  OperationOutcomePersistenceError,
  PreviewNotConfirmableError,
  createConfirmationService
} = require('../src/operations/confirmation-service');
const { createPreviewService } = require('../src/previews/preview-service');

const ownerA = resolveMockIdentity('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const ownerB = resolveMockIdentity('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

function createMemoryRepository({ claimFailure, completeFailure, recoveryFailure } = {}) {
  const byPreviewId = new Map();
  const byOperationId = new Map();
  const events = [];

  return {
    events,
    seed(operation) {
      const stored = { ...operation };
      byPreviewId.set(stored.previewId, stored);
      byOperationId.set(stored.operationId, stored);
    },
    async claimOperation(operation) {
      events.push('claim');
      if (claimFailure) {
        throw claimFailure;
      }
      const existing = byPreviewId.get(operation.previewId);
      if (existing) {
        return { operation: existing, claimed: false };
      }
      const stored = { ...operation };
      byPreviewId.set(operation.previewId, stored);
      byOperationId.set(operation.operationId, stored);
      return { operation: stored, claimed: true };
    },
    async findByPreviewId(previewId) {
      events.push('find-by-preview');
      return byPreviewId.get(previewId) || null;
    },
    async completePendingOperation(operation) {
      events.push(`complete:${operation.status}`);
      if (completeFailure) {
        throw completeFailure;
      }
      const existing = byOperationId.get(operation.operationId);
      if (!existing || existing.status !== 'pending') {
        return existing || null;
      }
      const updated = { ...operation };
      byPreviewId.set(operation.previewId, updated);
      byOperationId.set(operation.operationId, updated);
      return updated;
    },
    async recoverPendingOperations() {
      events.push('recover');
      if (recoveryFailure) {
        throw recoveryFailure;
      }
      const recovered = [];
      for (const [operationId, operation] of byOperationId) {
        if (operation.status === 'pending') {
          const uncertain = {
            ...operation,
            status: 'uncertain',
            simulatedPageReference: null,
            safeErrorCategory: 'uncertain_outcome'
          };
          byOperationId.set(operationId, uncertain);
          byPreviewId.set(operation.previewId, uncertain);
          recovered.push(uncertain);
        }
      }
      return recovered;
    },
    async findById(operationId) {
      return byOperationId.get(operationId) || null;
    },
    async completeUncertainOperation(operationId, pageReference) {
      const operation = byOperationId.get(operationId);
      if (!operation || operation.status !== 'uncertain') {
        return operation || null;
      }
      const succeeded = {
        ...operation,
        status: 'succeeded',
        simulatedPageReference: pageReference,
        safeErrorCategory: null
      };
      byOperationId.set(operationId, succeeded);
      byPreviewId.set(operation.previewId, succeeded);
      return succeeded;
    },
    getByPreviewId(previewId) {
      return byPreviewId.get(previewId) || null;
    }
  };
}

function setup({ issueId = 'DEMO-42', outcomeForOperation, adapter, repository } = {}) {
  const previews = createPreviewService();
  const previewResponse = previews.createPreview(issueId, ownerA);
  const preview = previews.getOwnedPreview(previewResponse.previewId, ownerA);
  const operations = repository || createMemoryRepository();
  const calls = [];
  const confluenceAdapter = adapter || {
    async createPage(input) {
      calls.push(input);
      return {
        operationId: input.operationId,
        pageReference: randomUUID().toLowerCase()
      };
    }
  };
  const service = createConfirmationService({
    previews,
    operations,
    confluenceAdapter,
    recovery: createOperationRecoveryService({
      operations,
      confluenceAdapter: {
        getEvidenceByOperationId(operationId) {
          return typeof confluenceAdapter.getEvidenceByOperationId === 'function'
            ? confluenceAdapter.getEvidenceByOperationId(operationId)
            : null;
        }
      }
    })
  });
  return { calls, operations, preview, previewResponse, previews, service, confluenceAdapter };
}

test('confirmation persists pending before creation and uses the exact reviewed snapshot and destination', async () => {
  const repository = createMemoryRepository();
  const calls = [];
  let evidencePageReference;
  const adapter = {
    async createPage(input) {
      repository.events.push('adapter');
      calls.push(input);
      evidencePageReference = randomUUID().toUpperCase();
      return {
        operationId: input.operationId,
        pageReference: evidencePageReference
      };
    }
  };
  const context = setup({ adapter, repository });

  const result = await context.service.confirmPreview(context.preview.previewId, ownerA);

  assert.deepEqual(repository.events, [
    'recover', 'find-by-preview', 'claim', 'adapter', 'complete:succeeded'
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].previewSnapshot, context.preview);
  assert.deepEqual(calls[0].destination, MOCK_DESTINATION);
  assert.deepEqual(calls[0].previewSnapshot.issue, {
    issueId: 'DEMO-42',
    summary: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42'
  });
  assert.equal(result.operation.status, 'succeeded');
  assert.equal(result.operation.simulatedPageReference, evidencePageReference.toLowerCase());
  assert.deepEqual(Object.keys(result.operation), [
    'operationId', 'previewId', 'status', 'simulatedPageReference', 'safeErrorCategory'
  ]);
  assert.equal(Object.hasOwn(result.operation, 'mockOwnerId'), false);
  assert.equal(result.created, true);
});

test('missing-title preview and another owner are rejected before claiming', async () => {
  const missingTitle = setup({ issueId: 'DEMO-44' });
  await assert.rejects(
    missingTitle.service.confirmPreview(missingTitle.preview.previewId, ownerA),
    PreviewNotConfirmableError
  );
  assert.deepEqual(missingTitle.operations.events, ['recover', 'find-by-preview']);
  assert.deepEqual(missingTitle.calls, []);

  const owned = setup();
  await assert.rejects(
    owned.service.confirmPreview(owned.preview.previewId, ownerB),
    MockOwnershipError
  );
  assert.deepEqual(owned.operations.events, ['recover', 'find-by-preview']);
  assert.deepEqual(owned.calls, []);
});

test('unknown previews and unavailable destinations fail before claiming', async () => {
  const unknown = setup();
  await assert.rejects(
    unknown.service.confirmPreview(randomUUID(), ownerA),
    MockOwnershipError
  );
  assert.deepEqual(unknown.operations.events, ['recover', 'find-by-preview']);

  const invalidPreviews = {
    getOwnedPreview() {
      return {
        isConfirmable: true,
        previewId: invalidPreviewId,
        issue: { summary: 'Synthetic title' },
        destination: { id: 'unavailable', name: 'Unavailable destination' }
      };
    }
  };
  const invalidPreviewId = randomUUID();
  const repository = createMemoryRepository();
  const adapterCalls = [];
  const service = createConfirmationService({
    previews: invalidPreviews,
    operations: repository,
    confluenceAdapter: {
      async createPage(input) {
        adapterCalls.push(input);
      },
      getEvidenceByOperationId() {
        return null;
      }
    },
    recovery: createOperationRecoveryService({
      operations: repository,
      confluenceAdapter: { getEvidenceByOperationId() { return null; } }
    })
  });

  await assert.rejects(
    service.confirmPreview(invalidPreviewId, ownerA),
    OperationDependencyUnavailableError
  );
  assert.deepEqual(repository.events, ['recover', 'find-by-preview']);
  assert.deepEqual(adapterCalls, []);
});

test('successful, definitive failure, rate limit, and uncertain adapter outcomes persist contract states', async () => {
  const cases = [
    ['success', 'succeeded', null, true],
    ['definitive_failure', 'failed', 'adapter_failure', false],
    ['rate_limit', 'failed', 'rate_limited', false],
    ['lost_response', 'succeeded', null, true],
    ['missing_evidence', 'uncertain', 'uncertain_outcome', false]
  ];

  for (const [selectedOutcome, status, safeErrorCategory, hasReference] of cases) {
    const adapter = createMockConfluenceAdapter({
      outcomeForOperation: () => selectedOutcome
    });
    const context = setup({ adapter });
    const result = await context.service.confirmPreview(context.preview.previewId, ownerA);

    assert.equal(result.operation.status, status);
    assert.equal(result.operation.safeErrorCategory, safeErrorCategory);
    assert.equal(typeof result.operation.simulatedPageReference === 'string', hasReference);
    const stored = context.operations.getByPreviewId(context.preview.previewId);
    assert.equal(stored.status, status);
    assert.equal(stored.safeErrorCategory, safeErrorCategory);
  }
});

test('new uncertain outcomes reconcile matching mock evidence before returning', async () => {
  const mockAdapter = createMockConfluenceAdapter({
    outcomeForOperation: () => 'lost_response'
  });
  let adapterCalls = 0;
  let evidenceCalls = 0;
  const adapter = {
    createPage(input) {
      adapterCalls += 1;
      return mockAdapter.createPage(input);
    },
    getEvidenceByOperationId(operationId) {
      evidenceCalls += 1;
      return mockAdapter.getEvidenceByOperationId(operationId);
    }
  };
  const context = setup({ adapter });
  const result = await context.service.confirmPreview(context.preview.previewId, ownerA);
  const evidence = mockAdapter.getEvidenceByOperationId(result.operation.operationId);

  assert.equal(result.operation.status, 'succeeded');
  assert.equal(result.operation.simulatedPageReference, evidence.pageReference);
  assert.equal(result.operation.safeErrorCategory, null);
  assert.equal(result.created, true);
  assert.equal(evidenceCalls, 1);
  assert.equal(mockAdapter.getPageByOperationId(result.operation.operationId) !== null, true);
  assert.equal(adapterCalls, 1);
});

test('uncertain confirmation and repeat remain uncertain when mock evidence is absent', async () => {
  const mockAdapter = createMockConfluenceAdapter({
    outcomeForOperation: () => 'missing_evidence'
  });
  let adapterCalls = 0;
  let evidenceCalls = 0;
  const adapter = {
    createPage(input) {
      adapterCalls += 1;
      return mockAdapter.createPage(input);
    },
    getEvidenceByOperationId(operationId) {
      evidenceCalls += 1;
      return mockAdapter.getEvidenceByOperationId(operationId);
    }
  };
  const context = setup({ adapter });
  const first = await context.service.confirmPreview(context.preview.previewId, ownerA);
  const second = await context.service.confirmPreview(context.preview.previewId, ownerA);

  assert.equal(first.operation.status, 'uncertain');
  assert.equal(second.operation.status, 'uncertain');
  assert.equal(second.operation.simulatedPageReference, null);
  assert.equal(second.operation.safeErrorCategory, 'uncertain_outcome');
  assert.equal(second.created, false);
  assert.equal(mockAdapter.getPageByOperationId(first.operation.operationId) !== null, true);
  assert.equal(mockAdapter.getEvidenceByOperationId(first.operation.operationId), null);
  assert.equal(adapterCalls, 1);
  assert.equal(evidenceCalls, 1);
});

test('concurrent confirmations share one claim and invoke the creator once', async () => {
  const context = setup();
  const results = await Promise.all([
    context.service.confirmPreview(context.preview.previewId, ownerA),
    context.service.confirmPreview(context.preview.previewId, ownerA)
  ]);

  assert.equal(results.filter((result) => result.created).length, 1);
  assert.equal(results[0].operation.operationId, results[1].operation.operationId);
  assert.equal(context.calls.length, 1);
});

test('startup recovery changes stale pending operations before confirmation and prevents replay', async () => {
  const context = setup();
  const interrupted = {
    operationId: randomUUID(),
    previewId: context.preview.previewId,
    mockOwnerId: ownerA.id,
    status: 'pending',
    simulatedPageReference: null,
    safeErrorCategory: null
  };
  context.operations.seed(interrupted);

  const result = await context.service.confirmPreview(context.preview.previewId, ownerA);

  assert.equal(result.operation.status, 'uncertain');
  assert.equal(result.operation.simulatedPageReference, null);
  assert.equal(result.operation.safeErrorCategory, 'uncertain_outcome');
  assert.equal(result.created, false);
  assert.equal(context.calls.length, 0);
  assert.deepEqual(context.operations.events.slice(0, 2), ['recover', 'find-by-preview']);
});

test('existing operations are authorized and returned after restart without requiring the preview snapshot', async () => {
  const previewId = randomUUID();
  const operation = {
    operationId: randomUUID(),
    previewId,
    mockOwnerId: ownerA.id,
    status: 'pending',
    simulatedPageReference: null,
    safeErrorCategory: null
  };
  const repository = createMemoryRepository();
  repository.seed(operation);
  const previews = {
    getOwnedPreview() {
      throw new MockOwnershipError();
    }
  };
  let adapterCalls = 0;
  const confluenceAdapter = {
    async createPage() {
      adapterCalls += 1;
    },
    getEvidenceByOperationId() {
      return null;
    }
  };
  const service = createConfirmationService({
    previews,
    operations: repository,
    confluenceAdapter,
    recovery: createOperationRecoveryService({
      operations: repository,
      confluenceAdapter
    })
  });

  const result = await service.confirmPreview(previewId, ownerA);
  assert.equal(result.operation.status, 'uncertain');
  assert.equal(result.created, false);
  assert.equal(adapterCalls, 0);

  await assert.rejects(
    service.confirmPreview(previewId, ownerB),
    MockOwnershipError
  );
  assert.equal(adapterCalls, 0);

  const unclaimedPreview = randomUUID();
  await assert.rejects(
    service.confirmPreview(unclaimedPreview, ownerA),
    MockOwnershipError
  );
  assert.equal(adapterCalls, 0);
});

test('startup recovery failure blocks claims and mock creation', async () => {
  const repository = createMemoryRepository({
    recoveryFailure: new DatabaseError(Object.assign(new Error('database detail'), { code: '08006' }))
  });
  const context = setup({ repository });

  await assert.rejects(
    context.service.confirmPreview(context.preview.previewId, ownerA),
    OperationDependencyUnavailableError
  );
  assert.deepEqual(repository.events, ['recover']);
  assert.deepEqual(context.calls, []);
});

test('unknown adapter errors and malformed success evidence fail closed as uncertain', async () => {
  const unknown = setup({
    adapter: {
      async createPage() {
        throw new Error('synthetic unknown outcome');
      }
    }
  });
  const unknownResult = await unknown.service.confirmPreview(unknown.preview.previewId, ownerA);
  assert.equal(unknownResult.operation.status, 'uncertain');
  assert.equal(unknownResult.operation.safeErrorCategory, 'uncertain_outcome');

  const malformed = setup({
    adapter: {
      async createPage() {
        return { operationId: randomUUID(), pageReference: 'not-a-uuid' };
      }
    }
  });
  const malformedResult = await malformed.service.confirmPreview(malformed.preview.previewId, ownerA);
  assert.equal(malformedResult.operation.status, 'uncertain');
  assert.equal(malformedResult.operation.simulatedPageReference, null);
});

test('claim failure does not invoke the creator and is surfaced as dependency unavailable', async () => {
  const repository = createMemoryRepository({
    claimFailure: new DatabaseError(Object.assign(new Error('database detail'), { code: '08006' }))
  });
  const context = setup({ repository });

  await assert.rejects(
    context.service.confirmPreview(context.preview.previewId, ownerA),
    OperationDependencyUnavailableError
  );
  assert.deepEqual(context.calls, []);
});

test('outcome persistence failure is reported as uncertain and a repeat does not retry creation', async () => {
  const repository = createMemoryRepository({
    completeFailure: new DatabaseError(Object.assign(new Error('database detail'), { code: '08006' }))
  });
  const context = setup({ repository });

  await assert.rejects(
    context.service.confirmPreview(context.preview.previewId, ownerA),
    (error) => error instanceof OperationOutcomePersistenceError
      && error.operation.status === 'uncertain'
      && error.operation.simulatedPageReference === null
      && error.operation.safeErrorCategory === 'uncertain_outcome'
  );
  assert.equal(context.calls.length, 1);

  const repeated = await context.service.confirmPreview(context.preview.previewId, ownerA);
  assert.equal(repeated.operation.status, 'pending');
  assert.equal(repeated.created, false);
  assert.equal(context.calls.length, 1);
});

test('service requires all operation dependencies', () => {
  assert.throws(() => createConfirmationService({}), TypeError);
});
