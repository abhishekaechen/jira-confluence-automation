'use strict';

const { randomUUID } = require('node:crypto');
const { MOCK_DESTINATION } = require('../destinations/mock-destination');

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OUTCOMES = new Set([
  'success',
  'definitive_failure',
  'rate_limit',
  'lost_response',
  'missing_evidence'
]);
const ISSUE_FIELDS = ['issueId', 'summary', 'status', 'description', 'sourceReference'];
const DESTINATION_FIELDS = ['id', 'name'];

class MockConfluenceError extends Error {
  constructor(category, message) {
    super(message);
    this.name = 'MockConfluenceError';
    this.category = category;
  }
}

function hasExactKeys(value, keys) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function isNullableText(value) {
  return value === null || isNonEmptyString(value);
}

function isMockDestination(value) {
  return hasExactKeys(value, DESTINATION_FIELDS)
    && value.id === MOCK_DESTINATION.id
    && value.name === MOCK_DESTINATION.name;
}

function normalizeOperationId(operationId) {
  if (typeof operationId !== 'string' || !UUID_V4.test(operationId)) {
    throw new TypeError('The operation ID must be a UUIDv4.');
  }
  return operationId.toLowerCase();
}

function copyReviewedSnapshot(snapshot, destination) {
  if (
    snapshot === null
    || typeof snapshot !== 'object'
    || Array.isArray(snapshot)
    || typeof snapshot.previewId !== 'string'
    || !UUID_V4.test(snapshot.previewId)
    || !hasExactKeys(snapshot.issue, ISSUE_FIELDS)
    || !isNonEmptyString(snapshot.issue.issueId)
    || !isNullableText(snapshot.issue.summary)
    || !isNullableText(snapshot.issue.status)
    || !isNullableText(snapshot.issue.description)
    || !isNonEmptyString(snapshot.issue.sourceReference)
    || !Array.isArray(snapshot.missingFields)
    || !isMockDestination(snapshot.destination)
    || !isMockDestination(destination)
  ) {
    throw new TypeError('A valid reviewed preview and mock destination are required.');
  }

  const expectedMissingFields = [];
  if (snapshot.issue.summary === null) {
    expectedMissingFields.push('title');
  }
  if (snapshot.issue.status === null) {
    expectedMissingFields.push('status');
  }
  if (snapshot.issue.description === null) {
    expectedMissingFields.push('description');
  }

  if (
    snapshot.missingFields.length !== expectedMissingFields.length
    || snapshot.missingFields.some((field, index) => field !== expectedMissingFields[index])
  ) {
    throw new TypeError('The reviewed preview has inconsistent missing-field markers.');
  }

  return Object.freeze({
    previewId: snapshot.previewId.toLowerCase(),
    issue: Object.freeze({
      issueId: snapshot.issue.issueId,
      summary: snapshot.issue.summary,
      status: snapshot.issue.status,
      description: snapshot.issue.description,
      sourceReference: snapshot.issue.sourceReference
    }),
    missingFields: Object.freeze([...snapshot.missingFields])
  });
}

function createMockConfluenceAdapter({ outcomeForOperation = () => 'success' } = {}) {
  if (typeof outcomeForOperation !== 'function') {
    throw new TypeError('An outcome selector function is required.');
  }

  const pagesByOperationId = new Map();
  const evidenceByOperationId = new Map();
  const outcomesByOperationId = new Map();

  function throwRecordedOutcome(outcome) {
    throw new MockConfluenceError(outcome.category, outcome.message);
  }

  function createPage({ operationId, previewSnapshot, destination }) {
    const normalizedOperationId = normalizeOperationId(operationId);
    const snapshot = copyReviewedSnapshot(previewSnapshot, destination);
    const snapshotKey = JSON.stringify(snapshot);
    const existingOutcome = outcomesByOperationId.get(normalizedOperationId);

    if (existingOutcome) {
      if (existingOutcome.snapshotKey !== snapshotKey) {
        throw new TypeError('An operation ID cannot be reused with a different preview snapshot.');
      }
      if (existingOutcome.kind === 'success') {
        return evidenceByOperationId.get(normalizedOperationId);
      }
      throwRecordedOutcome(existingOutcome);
    }

    const selectedOutcome = outcomeForOperation(normalizedOperationId);
    if (!OUTCOMES.has(selectedOutcome)) {
      throw new TypeError('The selected mock creation outcome is invalid.');
    }

    if (selectedOutcome === 'definitive_failure') {
      const outcome = Object.freeze({
        kind: selectedOutcome,
        snapshotKey,
        category: 'adapter_failure',
        message: 'The simulated page creation failed.'
      });
      outcomesByOperationId.set(normalizedOperationId, outcome);
      throwRecordedOutcome(outcome);
    }

    if (selectedOutcome === 'rate_limit') {
      const outcome = Object.freeze({
        kind: selectedOutcome,
        snapshotKey,
        category: 'rate_limited',
        message: 'The simulated destination is temporarily rate limited.'
      });
      outcomesByOperationId.set(normalizedOperationId, outcome);
      throwRecordedOutcome(outcome);
    }

    const pageReference = randomUUID().toLowerCase();
    const page = Object.freeze({
      operationId: normalizedOperationId,
      pageReference,
      destination: MOCK_DESTINATION,
      snapshot
    });
    pagesByOperationId.set(normalizedOperationId, page);

    if (selectedOutcome === 'missing_evidence') {
      const outcome = Object.freeze({
        kind: selectedOutcome,
        snapshotKey,
        category: 'uncertain_outcome',
        message: 'The simulated page outcome could not be established.'
      });
      outcomesByOperationId.set(normalizedOperationId, outcome);
      throwRecordedOutcome(outcome);
    }

    const evidence = Object.freeze({
      operationId: normalizedOperationId,
      pageReference
    });
    evidenceByOperationId.set(normalizedOperationId, evidence);

    if (selectedOutcome === 'lost_response') {
      const outcome = Object.freeze({
        kind: selectedOutcome,
        snapshotKey,
        category: 'uncertain_outcome',
        message: 'The simulated page creation response was lost.'
      });
      outcomesByOperationId.set(normalizedOperationId, outcome);
      throwRecordedOutcome(outcome);
    }

    outcomesByOperationId.set(normalizedOperationId, Object.freeze({
      kind: 'success',
      snapshotKey,
      category: null,
      message: null
    }));
    return evidence;
  }

  function getEvidenceByOperationId(operationId) {
    const normalizedOperationId = normalizeOperationId(operationId);
    return evidenceByOperationId.get(normalizedOperationId) || null;
  }

  function getPageByOperationId(operationId) {
    const normalizedOperationId = normalizeOperationId(operationId);
    return pagesByOperationId.get(normalizedOperationId) || null;
  }

  return Object.freeze({
    createPage,
    getEvidenceByOperationId,
    getPageByOperationId
  });
}

module.exports = { MockConfluenceError, createMockConfluenceAdapter };
