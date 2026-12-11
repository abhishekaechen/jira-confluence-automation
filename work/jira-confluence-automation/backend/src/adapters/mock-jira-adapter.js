'use strict';

const { findIssueFixture } = require('../fixtures/issues');

class MockJiraLookupError extends Error {
  constructor(category, message) {
    super(message);
    this.name = 'MockJiraLookupError';
    this.category = category;
  }
}

function lookupMockJiraIssue(issueId) {
  if (typeof issueId !== 'string') {
    throw new MockJiraLookupError('invalid_request', 'The request body is invalid.');
  }

  const normalizedIssueId = issueId.trim();
  if (normalizedIssueId === '') {
    throw new MockJiraLookupError('invalid_request', 'The request body is invalid.');
  }

  const fixture = findIssueFixture(normalizedIssueId);
  if (!fixture || !fixture.isAccessible) {
    throw new MockJiraLookupError('not_found', 'The requested resource was not found.');
  }

  return {
    issueId: fixture.issueId,
    summary: fixture.summary,
    status: fixture.status,
    description: fixture.description,
    sourceReference: fixture.sourceReference
  };
}

module.exports = { MockJiraLookupError, lookupMockJiraIssue };
