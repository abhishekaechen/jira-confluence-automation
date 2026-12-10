'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  MockJiraLookupError,
  lookupMockJiraIssue
} = require('../src/adapters/mock-jira-adapter');

test('trims an issue ID and returns only the synthetic source fields', () => {
  assert.deepEqual(lookupMockJiraIssue(' \tDEMO-42\r\n'), {
    issueId: 'DEMO-42',
    summary: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42'
  });
});

test('preserves missing optional fields and missing summary as null', () => {
  assert.deepEqual(lookupMockJiraIssue('DEMO-43'), {
    issueId: 'DEMO-43',
    summary: 'Synthetic dependency review',
    status: null,
    description: null,
    sourceReference: 'mock-jira:DEMO-43'
  });
  assert.equal(lookupMockJiraIssue('DEMO-44').summary, null);
});

test('unknown and inaccessible IDs produce the same safe not-found outcome', () => {
  const expectedError = {
    category: 'not_found',
    message: 'The requested resource was not found.'
  };

  for (const issueId of ['DEMO-404', 'DEMO-45']) {
    assert.throws(() => lookupMockJiraIssue(issueId), (error) =>
      error instanceof MockJiraLookupError &&
      error.category === expectedError.category &&
      error.message === expectedError.message &&
      !error.message.includes(issueId));
  }
});

test('non-string, empty, and whitespace-only IDs produce a safe invalid-request outcome', () => {
  for (const issueId of [undefined, null, 42, '', ' \t\r\n ']) {
    assert.throws(() => lookupMockJiraIssue(issueId), (error) =>
      error instanceof MockJiraLookupError &&
      error.category === 'invalid_request' &&
      error.message === 'The request body is invalid.');
  }
});

test('unknown IDs have no fixture-specific pattern or maximum-length restriction', () => {
  for (const issueId of ['arbitrary/id and text', `X${'a'.repeat(1024)}`]) {
    assert.throws(() => lookupMockJiraIssue(issueId), (error) =>
      error instanceof MockJiraLookupError &&
      error.category === 'not_found' &&
      error.message === 'The requested resource was not found.');
  }
});

test('fixture lookup does not invoke fetch or make a network request', () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = () => {
    fetchCalls += 1;
    throw new Error('Unexpected network request.');
  };

  try {
    assert.equal(lookupMockJiraIssue('DEMO-42').issueId, 'DEMO-42');
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(fetchCalls, 0);
});
