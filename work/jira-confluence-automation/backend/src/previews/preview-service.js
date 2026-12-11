'use strict';

const { randomUUID } = require('node:crypto');
const { lookupMockJiraIssue } = require('../adapters/mock-jira-adapter');
const { MOCK_DESTINATION } = require('../destinations/mock-destination');
const {
  MockOwnershipError,
  requireMockOwnership,
  resolveMockIdentity
} = require('../identity/mock-identity');

function missingSourceValue(value) {
  return value === null || value === undefined || value === '';
}

function createPreviewResponse(preview) {
  return Object.freeze({
    previewId: preview.previewId,
    issue: Object.freeze({
      issueId: preview.issue.issueId,
      title: preview.issue.summary,
      status: preview.issue.status,
      description: preview.issue.description,
      sourceReference: preview.issue.sourceReference
    }),
    missingFields: preview.missingFields,
    destination: preview.destination
  });
}

function createPreviewService(issueLookup = lookupMockJiraIssue) {
  const previews = new Map();

  function createPreview(issueId, mockUser) {
    const owner = resolveMockIdentity(mockUser?.id);
    const sourceIssue = issueLookup(issueId);
    const issue = Object.freeze({
      issueId: sourceIssue.issueId,
      summary: missingSourceValue(sourceIssue.summary) ? null : sourceIssue.summary,
      status: missingSourceValue(sourceIssue.status) ? null : sourceIssue.status,
      description: missingSourceValue(sourceIssue.description) ? null : sourceIssue.description,
      sourceReference: sourceIssue.sourceReference
    });
    const missingFields = [];

    if (issue.summary === null) {
      missingFields.push('title');
    }
    if (issue.status === null) {
      missingFields.push('status');
    }
    if (issue.description === null) {
      missingFields.push('description');
    }

    let previewId;
    do {
      previewId = randomUUID();
    } while (previews.has(previewId));

    const preview = Object.freeze({
      previewId,
      mockOwnerId: owner.id,
      issue,
      missingFields: Object.freeze(missingFields),
      destination: MOCK_DESTINATION,
      isConfirmable: issue.summary !== null
    });
    previews.set(previewId, preview);

    return createPreviewResponse(preview);
  }

  function getOwnedPreview(previewId, mockUser) {
    const preview = previews.get(previewId);
    if (!preview) {
      throw new MockOwnershipError();
    }
    requireMockOwnership(mockUser, preview);
    return preview;
  }

  return Object.freeze({ createPreview, getOwnedPreview });
}

const previewService = createPreviewService();

module.exports = { createPreviewService, previewService };
