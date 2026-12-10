'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { resolveMockIdentity, MockOwnershipError } = require('../src/identity/mock-identity');
const { createPreviewService } = require('../src/previews/preview-service');

const ownerA = resolveMockIdentity('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const ownerB = resolveMockIdentity('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

test('creates a unique owner-bound preview with the contract response shape and destination', () => {
  const service = createPreviewService();
  const first = service.createPreview('DEMO-42', ownerA);
  const second = service.createPreview('DEMO-42', ownerA);

  assert.match(first.previewId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(first.previewId, second.previewId);
  assert.deepEqual(Object.keys(first), ['previewId', 'issue', 'missingFields', 'destination']);
  assert.deepEqual(first.issue, {
    issueId: 'DEMO-42',
    title: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42'
  });
  assert.deepEqual(first.missingFields, []);
  assert.deepEqual(first.destination, {
    id: 'mock-destination',
    name: 'Mock Confluence destination'
  });
  assert.equal(Object.hasOwn(first, 'mockOwnerId'), false);

  assert.equal(service.getOwnedPreview(first.previewId, ownerA).mockOwnerId, ownerA.id);
  assert.equal(service.getOwnedPreview(second.previewId, ownerA).previewId, second.previewId);
});

test('previews are only accessible to their owner and missing previews are nondisclosing', () => {
  const service = createPreviewService();
  const preview = service.createPreview('DEMO-42', ownerA);

  assert.throws(() => service.getOwnedPreview(preview.previewId, ownerB), (error) =>
    error instanceof MockOwnershipError &&
    error.message === 'The requested resource was not found.');
  assert.throws(() => service.getOwnedPreview('00000000-0000-4000-8000-000000000000', ownerA), (error) =>
    error instanceof MockOwnershipError &&
    error.message === 'The requested resource was not found.');
});

test('missing fields are null and listed in contract order', () => {
  const service = createPreviewService();
  const optionalFields = service.createPreview('DEMO-43', ownerA);
  const missingTitle = service.createPreview('DEMO-44', ownerA);
  const allMissingService = createPreviewService(() => ({
    issueId: 'DEMO-42',
    summary: '',
    status: null,
    description: '',
    sourceReference: 'mock-jira:DEMO-42'
  }));
  const allMissing = allMissingService.createPreview('DEMO-42', ownerA);

  assert.equal(optionalFields.issue.title, 'Synthetic dependency review');
  assert.equal(optionalFields.issue.status, null);
  assert.equal(optionalFields.issue.description, null);
  assert.deepEqual(optionalFields.missingFields, ['status', 'description']);
  assert.equal(missingTitle.issue.title, null);
  assert.equal(Object.hasOwn(missingTitle, 'isConfirmable'), false);
  assert.deepEqual(missingTitle.missingFields, ['title']);
  assert.equal(service.getOwnedPreview(missingTitle.previewId, ownerA).isConfirmable, false);
  assert.equal(service.getOwnedPreview(optionalFields.previewId, ownerA).isConfirmable, true);
  assert.equal(allMissing.issue.title, null);
  assert.equal(allMissing.issue.status, null);
  assert.equal(allMissing.issue.description, null);
  assert.deepEqual(allMissing.missingFields, ['title', 'status', 'description']);
});

test('stored snapshots do not change when source data changes and are immutable', () => {
  const sourceIssue = {
    issueId: 'DEMO-42',
    summary: 'Synthetic original title',
    status: 'Open',
    description: 'Synthetic original description.',
    sourceReference: 'mock-jira:DEMO-42'
  };
  const service = createPreviewService(() => sourceIssue);
  const first = service.createPreview('DEMO-42', ownerA);
  const storedFirst = service.getOwnedPreview(first.previewId, ownerA);

  sourceIssue.summary = 'Synthetic updated title';
  sourceIssue.status = 'Done';
  sourceIssue.description = 'Synthetic updated description.';

  assert.equal(storedFirst.issue.summary, 'Synthetic original title');
  assert.equal(storedFirst.issue.status, 'Open');
  assert.equal(storedFirst.issue.description, 'Synthetic original description.');
  assert.throws(() => { storedFirst.issue.summary = 'Changed'; }, TypeError);
  assert.throws(() => { storedFirst.mockOwnerId = ownerB.id; }, TypeError);
  assert.throws(() => { storedFirst.missingFields.push('status'); }, TypeError);
  assert.throws(() => { storedFirst.destination.id = 'changed'; }, TypeError);
  assert.throws(() => { first.issue.title = 'Changed'; }, TypeError);

  const second = service.createPreview('DEMO-42', ownerA);
  assert.notEqual(first.previewId, second.previewId);
  assert.equal(second.issue.title, 'Synthetic updated title');
  assert.equal(service.getOwnedPreview(first.previewId, ownerA).issue.summary, 'Synthetic original title');
});

test('preview creation stores no page and does not create a simulated page', () => {
  const service = createPreviewService();
  const preview = service.createPreview('DEMO-42', ownerA);
  const stored = service.getOwnedPreview(preview.previewId, ownerA);

  assert.equal(Object.hasOwn(preview, 'simulatedPageReference'), false);
  assert.equal(Object.hasOwn(preview, 'page'), false);
  assert.equal(Object.hasOwn(stored, 'simulatedPageReference'), false);
  assert.equal(Object.hasOwn(stored, 'page'), false);
  assert.equal(stored.destination.id, 'mock-destination');
});
