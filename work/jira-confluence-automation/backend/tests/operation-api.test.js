'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const { after, test } = require('node:test');
const { createMockConfluenceAdapter } = require('../src/adapters/mock-confluence-adapter');
const { createApiRouter } = require('../src/routes/api');
const { createConfirmationService, OperationDependencyUnavailableError } = require('../src/operations/confirmation-service');
const { createOperationRecoveryService } = require('../src/operations/recovery-service');
const { handleError, notFound } = require('../src/middleware/api');
const { createPreviewService } = require('../src/previews/preview-service');
const { DatabaseError } = require('../src/persistence/operation-repository');

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherOwnerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const operationKeys = [
  'operationId',
  'previewId',
  'status',
  'simulatedPageReference',
  'safeErrorCategory'
];
const servers = [];

after(async () => {
  await Promise.all(servers.map((server) => new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => error ? reject(error) : resolve());
  })));
});

function createMemoryRepository() {
  const byPreviewId = new Map();
  const byOperationId = new Map();
  let recoveryCalls = 0;

  return {
    async findByPreviewId(previewId) {
      return byPreviewId.get(previewId) || null;
    },
    async claimOperation(operation) {
      const existing = byPreviewId.get(operation.previewId);
      if (existing) {
        return { operation: existing, claimed: false };
      }
      const stored = { ...operation };
      byPreviewId.set(stored.previewId, stored);
      byOperationId.set(stored.operationId, stored);
      return { operation: stored, claimed: true };
    },
    async completePendingOperation(operation) {
      const existing = byOperationId.get(operation.operationId);
      if (!existing || existing.status !== 'pending') {
        return existing || null;
      }
      const stored = { ...operation };
      byPreviewId.set(stored.previewId, stored);
      byOperationId.set(stored.operationId, stored);
      return stored;
    },
    async recoverPendingOperations() {
      recoveryCalls += 1;
      const recovered = [];
      for (const [operationId, operation] of byOperationId) {
        if (operation.status === 'pending') {
          const stored = {
            ...operation,
            status: 'uncertain',
            simulatedPageReference: null,
            safeErrorCategory: 'uncertain_outcome'
          };
          byOperationId.set(operationId, stored);
          byPreviewId.set(stored.previewId, stored);
          recovered.push(stored);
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
      const stored = {
        ...operation,
        status: 'succeeded',
        simulatedPageReference: pageReference,
        safeErrorCategory: null
      };
      byOperationId.set(operationId, stored);
      byPreviewId.set(stored.previewId, stored);
      return stored;
    },
    recoveryCalls() {
      return recoveryCalls;
    }
  };
}

async function createFixture({ outcome = 'success', confirmationService } = {}) {
  const previews = createPreviewService();
  const operations = createMemoryRepository();
  const mockAdapter = createMockConfluenceAdapter({ outcomeForOperation: () => outcome });
  let adapterCalls = 0;
  let evidenceCalls = 0;
  const confluenceAdapter = {
    createPage(input) {
      adapterCalls += 1;
      return mockAdapter.createPage(input);
    },
    getEvidenceByOperationId(operationId) {
      evidenceCalls += 1;
      return mockAdapter.getEvidenceByOperationId(operationId);
    }
  };
  const recovery = createOperationRecoveryService({ operations, confluenceAdapter });
  const service = confirmationService || createConfirmationService({
    previews,
    operations,
    confluenceAdapter,
    recovery
  });
  const app = express();
  app.use('/api', createApiRouter(previews, service));
  app.use(notFound);
  app.use(handleError);

  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  return {
    adapterCalls: () => adapterCalls,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    evidenceCalls: () => evidenceCalls,
    operations
  };
}

async function createPreview(baseUrl, issueId = 'DEMO-42', identity = ownerId) {
  return fetch(`${baseUrl}/api/previews`, {
    method: 'POST',
    headers: {
      'X-Mock-User-Id': identity,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ issueId })
  });
}

async function confirm(baseUrl, previewId, identity = ownerId) {
  return fetch(`${baseUrl}/api/operations`, {
    method: 'POST',
    headers: {
      'X-Mock-User-Id': identity,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ previewId })
  });
}

async function inspectOperation(baseUrl, operationId, identity = ownerId) {
  return fetch(`${baseUrl}/api/operations/${encodeURIComponent(operationId)}`, {
    headers: { 'X-Mock-User-Id': identity }
  });
}

async function seedOperation(fixture, status, mockOwnerId = ownerId) {
  const pending = {
    operationId: randomUUID(),
    previewId: randomUUID(),
    mockOwnerId,
    status: 'pending',
    simulatedPageReference: null,
    safeErrorCategory: null
  };
  await fixture.operations.claimOperation(pending);
  if (status === 'pending') {
    return pending;
  }

  const outcome = {
    ...pending,
    status,
    simulatedPageReference: status === 'succeeded' ? randomUUID() : null,
    safeErrorCategory: {
      succeeded: null,
      failed: 'adapter_failure',
      uncertain: 'uncertain_outcome'
    }[status]
  };
  return fixture.operations.completePendingOperation(outcome);
}

async function expectError(response, status, category, message) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { error: { category, message } });
}

test('new confirmation returns 201 and repeats return the same operation with 200', async () => {
  const fixture = await createFixture();
  const previewResponse = await createPreview(fixture.baseUrl);
  assert.equal(previewResponse.status, 201);
  const preview = await previewResponse.json();

  const firstResponse = await confirm(fixture.baseUrl, preview.previewId.toUpperCase());
  assert.equal(firstResponse.status, 201);
  const first = await firstResponse.json();
  assert.deepEqual(Object.keys(first), operationKeys);
  assert.equal(first.previewId, preview.previewId);
  assert.equal(first.status, 'succeeded');
  assert.match(first.simulatedPageReference, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(first.safeErrorCategory, null);
  assert.equal(JSON.stringify(first).includes(ownerId), false);
  assert.equal(fixture.adapterCalls(), 1);

  const repeatedResponse = await confirm(fixture.baseUrl, preview.previewId);
  assert.equal(repeatedResponse.status, 200);
  assert.deepEqual(await repeatedResponse.json(), first);
  assert.equal(fixture.adapterCalls(), 1);
});

test('a separately requested preview of the same fixture can create its own page', async () => {
  const fixture = await createFixture();
  const firstPreview = await (await createPreview(fixture.baseUrl, 'DEMO-42')).json();
  const secondPreview = await (await createPreview(fixture.baseUrl, 'DEMO-42')).json();
  assert.notEqual(firstPreview.previewId, secondPreview.previewId);

  const responses = await Promise.all([
    confirm(fixture.baseUrl, firstPreview.previewId),
    confirm(fixture.baseUrl, secondPreview.previewId)
  ]);
  assert.deepEqual(responses.map((response) => response.status), [201, 201]);
  const operations = await Promise.all(responses.map((response) => response.json()));
  assert.notEqual(operations[0].operationId, operations[1].operationId);
  assert.notEqual(
    operations[0].simulatedPageReference,
    operations[1].simulatedPageReference
  );
  assert.equal(fixture.adapterCalls(), 2);
});

test('concurrent confirmation requests share one operation and one simulated write', async () => {
  const fixture = await createFixture();
  const preview = await (await createPreview(fixture.baseUrl)).json();

  const responses = await Promise.all([
    confirm(fixture.baseUrl, preview.previewId),
    confirm(fixture.baseUrl, preview.previewId)
  ]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 201]);
  const operations = await Promise.all(responses.map((response) => response.json()));
  assert.deepEqual(operations[0], operations[1]);
  assert.equal(fixture.adapterCalls(), 1);
});

test('new pending operations return 202 and existing pending operations return 200', async () => {
  const pendingOperation = {
    operationId: randomUUID(),
    previewId: randomUUID(),
    status: 'pending',
    simulatedPageReference: null,
    safeErrorCategory: null
  };
  const fixture = await createFixture({
    confirmationService: {
      async confirmPreview() {
        return { operation: pendingOperation, created: true };
      }
    }
  });

  let response = await confirm(fixture.baseUrl, pendingOperation.previewId);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), pendingOperation);

  const existingFixture = await createFixture({
    confirmationService: {
      async confirmPreview() {
        return { operation: pendingOperation, created: false };
      }
    }
  });
  response = await confirm(existingFixture.baseUrl, pendingOperation.previewId);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), pendingOperation);
});

test('new failures use contract envelopes and missing evidence remains uncertain', async () => {
  for (const [outcome, status, category] of [
    ['definitive_failure', 502, 'adapter_failure'],
    ['rate_limit', 429, 'rate_limited']
  ]) {
    const fixture = await createFixture({ outcome });
    const preview = await (await createPreview(fixture.baseUrl)).json();
    const response = await confirm(fixture.baseUrl, preview.previewId);
    assert.equal(response.status, status);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['error', 'operation']);
    assert.deepEqual(body.error, {
      category,
      message: category === 'rate_limited'
        ? 'The simulated destination is temporarily rate limited.'
        : 'The simulated operation failed.'
    });
    assert.deepEqual(Object.keys(body.operation), operationKeys);
    assert.equal(body.operation.status, 'failed');
    assert.equal(body.operation.safeErrorCategory, category);
    assert.equal(body.operation.simulatedPageReference, null);
    assert.equal(fixture.adapterCalls(), 1);

    const repeatedResponse = await confirm(fixture.baseUrl, preview.previewId);
    assert.equal(repeatedResponse.status, 200);
    assert.deepEqual(await repeatedResponse.json(), body.operation);
    assert.equal(fixture.adapterCalls(), 1);
  }

  const uncertainFixture = await createFixture({ outcome: 'lost_response' });
  const preview = await (await createPreview(uncertainFixture.baseUrl)).json();
  const response = await confirm(uncertainFixture.baseUrl, preview.previewId);
  assert.equal(response.status, 201);
  const operation = await response.json();
  assert.deepEqual(Object.keys(operation), operationKeys);
  assert.equal(operation.status, 'succeeded');
  assert.match(operation.simulatedPageReference, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(operation.safeErrorCategory, null);
  assert.equal(uncertainFixture.adapterCalls(), 1);
  assert.equal(uncertainFixture.evidenceCalls(), 1);

  const repeatedResponse = await confirm(uncertainFixture.baseUrl, preview.previewId);
  assert.equal(repeatedResponse.status, 200);
  assert.deepEqual(await repeatedResponse.json(), operation);
  assert.equal(uncertainFixture.adapterCalls(), 1);
  assert.equal(uncertainFixture.evidenceCalls(), 1);

  const missingEvidenceFixture = await createFixture({ outcome: 'missing_evidence' });
  const missingEvidencePreview = await (await createPreview(missingEvidenceFixture.baseUrl)).json();
  const uncertainResponse = await confirm(
    missingEvidenceFixture.baseUrl,
    missingEvidencePreview.previewId
  );
  assert.equal(uncertainResponse.status, 202);
  const missingEvidenceOperation = await uncertainResponse.json();
  assert.equal(missingEvidenceOperation.status, 'uncertain');
  assert.equal(missingEvidenceOperation.simulatedPageReference, null);

  const missingEvidenceRepeat = await confirm(
    missingEvidenceFixture.baseUrl,
    missingEvidencePreview.previewId
  );
  assert.equal(missingEvidenceRepeat.status, 200);
  assert.deepEqual(await missingEvidenceRepeat.json(), missingEvidenceOperation);
  assert.equal(missingEvidenceFixture.adapterCalls(), 1);
  assert.equal(missingEvidenceFixture.evidenceCalls(), 1);
});

test('strict request validation and nondisclosing ownership errors match the contract', async () => {
  const fixture = await createFixture();
  const invalidBodies = [
    '{}',
    '{"previewId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","extra":true}',
    '{"previewId":42}',
    '{"previewId":"not-a-uuid"}',
    'null',
    '[]'
  ];
  for (const body of invalidBodies) {
    const response = await fetch(`${fixture.baseUrl}/api/operations`, {
      method: 'POST',
      headers: { 'X-Mock-User-Id': ownerId, 'Content-Type': 'application/json' },
      body
    });
    await expectError(response, 400, 'invalid_request', 'The request body is invalid.');
  }

  const preview = await (await createPreview(fixture.baseUrl)).json();
  const unknown = await confirm(fixture.baseUrl, randomUUID());
  const unowned = await confirm(fixture.baseUrl, preview.previewId, otherOwnerId);
  const unknownBody = await unknown.text();
  await expectError(new Response(unknownBody, { status: unknown.status }), 404,
    'not_found', 'The requested resource was not found.');
  assert.equal(await unowned.text(), unknownBody);

  const identityFailure = await fetch(`${fixture.baseUrl}/api/operations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ previewId: preview.previewId })
  });
  await expectError(identityFailure, 401, 'unauthenticated', 'A valid mock identity is required.');
  assert.equal(fixture.adapterCalls(), 0);
});

test('missing-title preview is rejected before claiming and creates no page', async () => {
  const fixture = await createFixture();
  const previewResponse = await createPreview(fixture.baseUrl, 'DEMO-44');
  const preview = await previewResponse.json();
  const response = await confirm(fixture.baseUrl, preview.previewId);

  await expectError(response, 422, 'preview_not_confirmable',
    'A preview without a title cannot be confirmed.');
  assert.equal(fixture.adapterCalls(), 0);
});

test('dependency, post-write persistence, and unexpected failures map to safe responses', async () => {
  const dependencyFixture = await createFixture({
    confirmationService: {
      async confirmPreview() {
        throw new OperationDependencyUnavailableError();
      }
    }
  });
  let response = await confirm(dependencyFixture.baseUrl, randomUUID());
  await expectError(response, 503, 'service_unavailable', 'A required local service is unavailable.');

  const uncertainOperation = {
    operationId: randomUUID(),
    previewId: randomUUID(),
    status: 'uncertain',
    simulatedPageReference: null,
    safeErrorCategory: 'uncertain_outcome'
  };
  const persistenceFixture = await createFixture({
    confirmationService: {
      async confirmPreview() {
        const { OperationOutcomePersistenceError } = require('../src/operations/confirmation-service');
        throw new OperationOutcomePersistenceError(uncertainOperation, new Error('private database detail'));
      }
    }
  });
  response = await confirm(persistenceFixture.baseUrl, uncertainOperation.previewId);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), uncertainOperation);

  const unexpectedFixture = await createFixture({
    confirmationService: {
      async confirmPreview() {
        throw new Error('private internal detail');
      }
    }
  });
  response = await confirm(unexpectedFixture.baseUrl, randomUUID());
  await expectError(response, 500, 'internal_error', 'An unexpected error occurred.');
});

test('authorized lookup returns exact metadata for every status without writes or reconciliation', async () => {
  const fixture = await createFixture();
  for (const status of ['pending', 'succeeded', 'failed', 'uncertain']) {
    const stored = await seedOperation(fixture, status);
    const response = await inspectOperation(fixture.baseUrl, stored.operationId.toUpperCase());
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), operationKeys);
    assert.deepEqual(body, {
      operationId: stored.operationId,
      previewId: stored.previewId,
      status: stored.status,
      simulatedPageReference: stored.simulatedPageReference,
      safeErrorCategory: stored.safeErrorCategory
    });
    assert.equal(body.mockOwnerId, undefined);
  }

  assert.equal(fixture.adapterCalls(), 0);
  assert.equal(fixture.evidenceCalls(), 0);
  assert.equal(fixture.operations.recoveryCalls(), 0);
});

test('operation lookup validates UUIDv4 and requires a known mock identity', async () => {
  const fixture = await createFixture();
  for (const operationId of ['not-a-uuid', '123e4567-e89b-12d3-a456-426614174000']) {
    await expectError(
      await inspectOperation(fixture.baseUrl, operationId),
      400,
      'invalid_request',
      'The operation ID is invalid.'
    );
  }

  await expectError(
    await fetch(`${fixture.baseUrl}/api/operations/${randomUUID()}`),
    401,
    'unauthenticated',
    'A valid mock identity is required.'
  );
  await expectError(
    await inspectOperation(fixture.baseUrl, randomUUID(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    401,
    'unauthenticated',
    'A valid mock identity is required.'
  );
});

test('unknown and unowned operations return the same nondisclosing 404', async () => {
  const fixture = await createFixture();
  const stored = await seedOperation(fixture, 'succeeded');
  const unknown = await inspectOperation(fixture.baseUrl, randomUUID());
  const unowned = await inspectOperation(fixture.baseUrl, stored.operationId, otherOwnerId);

  assert.equal(unknown.status, 404);
  assert.equal(unowned.status, 404);
  const unknownBody = await unknown.json();
  assert.deepEqual(await unowned.json(), unknownBody);
  assert.deepEqual(unknownBody, {
    error: {
      category: 'not_found',
      message: 'The requested resource was not found.'
    }
  });
  assert.equal(JSON.stringify(unknownBody).includes(stored.operationId), false);
  assert.equal(JSON.stringify(unknownBody).includes(ownerId), false);
});

test('operation lookup maps unavailable and unexpected failures to safe errors', async () => {
  const unavailableFixture = await createFixture();
  unavailableFixture.operations.findById = async () => {
    throw new DatabaseError(Object.assign(new Error('private database detail'), { code: '08006' }));
  };
  await expectError(
    await inspectOperation(unavailableFixture.baseUrl, randomUUID()),
    503,
    'service_unavailable',
    'A required local service is unavailable.'
  );

  const unexpectedFixture = await createFixture();
  unexpectedFixture.operations.findById = async () => {
    throw new Error('private internal detail');
  };
  await expectError(
    await inspectOperation(unexpectedFixture.baseUrl, randomUUID()),
    500,
    'internal_error',
    'An unexpected error occurred.'
  );
});
