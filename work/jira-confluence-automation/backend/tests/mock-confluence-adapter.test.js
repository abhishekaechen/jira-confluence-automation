'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { MockConfluenceError, createMockConfluenceAdapter } = require('../src/adapters/mock-confluence-adapter');
const { MOCK_DESTINATION } = require('../src/destinations/mock-destination');
const { resolveMockIdentity } = require('../src/identity/mock-identity');
const { createPreviewService } = require('../src/previews/preview-service');

const owner = resolveMockIdentity('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

function createReviewedSnapshot(issueId = 'DEMO-42') {
  const previews = createPreviewService();
  const response = previews.createPreview(issueId, owner);
  return previews.getOwnedPreview(response.previewId, owner);
}

function createRequest(operationId = randomUUID(), previewSnapshot = createReviewedSnapshot()) {
  return {
    operationId,
    previewSnapshot,
    destination: previewSnapshot.destination
  };
}

test('creates a page from the exact reviewed snapshot in the predefined destination', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest();
  const result = adapter.createPage(request);
  const page = adapter.getPageByOperationId(request.operationId);

  assert.match(result.pageReference, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(result, {
    operationId: request.operationId,
    pageReference: result.pageReference
  });
  assert.deepEqual(page, {
    operationId: request.operationId,
    pageReference: result.pageReference,
    destination: MOCK_DESTINATION,
    snapshot: {
      previewId: request.previewSnapshot.previewId,
      issue: {
        issueId: 'DEMO-42',
        summary: 'Synthetic deployment readiness check',
        status: 'In Progress',
        description: 'Synthetic fixture description for local preview tests.',
        sourceReference: 'mock-jira:DEMO-42'
      },
      missingFields: []
    }
  });
  assert.notEqual(page.snapshot, request.previewSnapshot);
  assert.ok(Object.isFrozen(page));
  assert.ok(Object.isFrozen(page.snapshot));
  assert.ok(Object.isFrozen(page.snapshot.issue));
  assert.ok(Object.isFrozen(page.snapshot.missingFields));
});

test('preserves null source fields and missing markers in the reviewed snapshot', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest(randomUUID(), createReviewedSnapshot('DEMO-43'));
  const result = adapter.createPage(request);
  const page = adapter.getPageByOperationId(request.operationId);

  assert.equal(result.pageReference, page.pageReference);
  assert.equal(page.snapshot.issue.status, null);
  assert.equal(page.snapshot.issue.description, null);
  assert.deepEqual(page.snapshot.missingFields, ['status', 'description']);
});

test('looks up creation evidence by operation ID and returns null when absent', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest();
  const result = adapter.createPage(request);

  assert.deepEqual(adapter.getEvidenceByOperationId(request.operationId), {
    operationId: request.operationId,
    pageReference: result.pageReference
  });
  assert.equal(adapter.getEvidenceByOperationId(randomUUID()), null);
});

test('repeated creation for one operation ID returns the existing result without another page', () => {
  let outcomeCalls = 0;
  const adapter = createMockConfluenceAdapter({
    outcomeForOperation: () => {
      outcomeCalls += 1;
      return 'success';
    }
  });
  const request = createRequest();

  const first = adapter.createPage(request);
  const second = adapter.createPage(request);

  assert.deepEqual(second, first);
  assert.equal(adapter.getPageByOperationId(request.operationId).pageReference, first.pageReference);
  assert.equal(outcomeCalls, 1);
});

test('rejects reusing an operation ID with a different preview snapshot', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest();
  adapter.createPage(request);
  const otherSnapshot = createReviewedSnapshot();

  assert.throws(() => adapter.createPage({
    operationId: request.operationId,
    previewSnapshot: otherSnapshot,
    destination: otherSnapshot.destination
  }), /different preview snapshot/);
  assert.equal(adapter.getPageByOperationId(request.operationId).snapshot.previewId, request.previewSnapshot.previewId);
});

test('definitive failure creates no page or evidence and is not retried for the operation ID', () => {
  let outcomeCalls = 0;
  const adapter = createMockConfluenceAdapter({
    outcomeForOperation: () => {
      outcomeCalls += 1;
      return 'definitive_failure';
    }
  });
  const request = createRequest();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.throws(() => adapter.createPage(request), (error) =>
      error instanceof MockConfluenceError &&
      error.category === 'adapter_failure' &&
      error.message === 'The simulated page creation failed.');
  }

  assert.equal(adapter.getPageByOperationId(request.operationId), null);
  assert.equal(adapter.getEvidenceByOperationId(request.operationId), null);
  assert.equal(outcomeCalls, 1);
});

test('rate limit creates no page or evidence', () => {
  const adapter = createMockConfluenceAdapter({
    outcomeForOperation: () => 'rate_limit'
  });
  const request = createRequest();

  assert.throws(() => adapter.createPage(request), (error) =>
    error instanceof MockConfluenceError &&
    error.category === 'rate_limited');
  assert.equal(adapter.getPageByOperationId(request.operationId), null);
  assert.equal(adapter.getEvidenceByOperationId(request.operationId), null);
});

test('lost response leaves operation-ID evidence available without duplicate creation', () => {
  let outcomeCalls = 0;
  const adapter = createMockConfluenceAdapter({
    outcomeForOperation: () => {
      outcomeCalls += 1;
      return 'lost_response';
    }
  });
  const request = createRequest();

  assert.throws(() => adapter.createPage(request), (error) =>
    error instanceof MockConfluenceError &&
    error.category === 'uncertain_outcome');
  const firstPage = adapter.getPageByOperationId(request.operationId);
  const evidence = adapter.getEvidenceByOperationId(request.operationId);
  assert.ok(firstPage);
  assert.ok(evidence);
  assert.equal(evidence.pageReference, firstPage.pageReference);

  assert.throws(() => adapter.createPage(request), (error) =>
    error instanceof MockConfluenceError &&
    error.category === 'uncertain_outcome');
  assert.equal(adapter.getPageByOperationId(request.operationId), firstPage);
  assert.equal(outcomeCalls, 1);
});

test('missing evidence remains uncertain and does not create another page', () => {
  let outcomeCalls = 0;
  const adapter = createMockConfluenceAdapter({
    outcomeForOperation: () => {
      outcomeCalls += 1;
      return 'missing_evidence';
    }
  });
  const request = createRequest();

  assert.throws(() => adapter.createPage(request), (error) =>
    error instanceof MockConfluenceError &&
    error.category === 'uncertain_outcome');
  const firstPage = adapter.getPageByOperationId(request.operationId);
  assert.ok(firstPage);
  assert.equal(adapter.getEvidenceByOperationId(request.operationId), null);

  assert.throws(() => adapter.createPage(request), (error) =>
    error instanceof MockConfluenceError &&
    error.category === 'uncertain_outcome');
  assert.equal(adapter.getPageByOperationId(request.operationId), firstPage);
  assert.equal(outcomeCalls, 1);
});

test('rejects any destination other than the predefined mock destination', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest();

  assert.throws(() => adapter.createPage({
    ...request,
    destination: { id: 'external-destination', name: 'External destination' }
  }), TypeError);
  assert.equal(adapter.getPageByOperationId(request.operationId), null);
});

test('rejects invalid operation IDs and snapshots before creating a page', () => {
  const adapter = createMockConfluenceAdapter();
  const request = createRequest();

  assert.throws(() => adapter.createPage({
    ...request,
    operationId: 'not-a-uuid'
  }), /UUIDv4/);
  assert.throws(() => adapter.createPage({
    ...request,
    previewSnapshot: {
      ...request.previewSnapshot,
      destination: { id: 'other', name: 'Other destination' }
    }
  }), /valid reviewed preview/);
  assert.equal(adapter.getPageByOperationId(request.operationId), null);
});

test('page content is held only by its adapter instance and never persisted', () => {
  const firstAdapter = createMockConfluenceAdapter();
  const request = createRequest();
  firstAdapter.createPage(request);

  const secondAdapter = createMockConfluenceAdapter();
  assert.equal(secondAdapter.getPageByOperationId(request.operationId), null);
  assert.equal(secondAdapter.getEvidenceByOperationId(request.operationId), null);
  assert.ok(firstAdapter.getPageByOperationId(request.operationId));
});

test('page creation and evidence lookup make no network requests', () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = () => {
    fetchCalls += 1;
    throw new Error('Unexpected network request.');
  };

  try {
    const adapter = createMockConfluenceAdapter();
    const request = createRequest();
    adapter.createPage(request);
    adapter.getEvidenceByOperationId(request.operationId);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(fetchCalls, 0);
});
