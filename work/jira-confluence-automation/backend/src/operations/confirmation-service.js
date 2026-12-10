'use strict';

const { randomUUID } = require('node:crypto');
const { MockConfluenceError } = require('../adapters/mock-confluence-adapter');
const { MOCK_DESTINATION } = require('../destinations/mock-destination');
const {
  MockOwnershipError,
  requireMockOwnership,
  resolveMockIdentity
} = require('../identity/mock-identity');
const { DatabaseError } = require('../persistence/operation-repository');
const { UUID_V4 } = require('./shared');

class PreviewNotConfirmableError extends Error {
  constructor() {
    super('The preview cannot be confirmed.');
    this.name = 'PreviewNotConfirmableError';
    this.code = 'PREVIEW_NOT_CONFIRMABLE';
  }
}

class OperationDependencyUnavailableError extends Error {
  constructor() {
    super('A required local operation service is unavailable.');
    this.name = 'OperationDependencyUnavailableError';
    this.code = 'OPERATION_DEPENDENCY_UNAVAILABLE';
  }
}

class OperationOutcomePersistenceError extends Error {
  constructor(operation, cause) {
    super('The operation outcome could not be persisted.', { cause });
    this.name = 'OperationOutcomePersistenceError';
    this.code = 'OPERATION_OUTCOME_UNAVAILABLE';
    this.operation = operation;
  }
}

function createOperationResponse(operation) {
  return Object.freeze({
    operationId: operation.operationId,
    previewId: operation.previewId,
    status: operation.status,
    simulatedPageReference: operation.simulatedPageReference ?? null,
    safeErrorCategory: operation.safeErrorCategory ?? null
  });
}

function hasMockDestination(destination) {
  return destination !== null
    && typeof destination === 'object'
    && !Array.isArray(destination)
    && Object.keys(destination).length === 2
    && destination.id === MOCK_DESTINATION.id
    && destination.name === MOCK_DESTINATION.name;
}

function hasOperationEvidence(evidence, operationId) {
  return evidence !== null
    && typeof evidence === 'object'
    && !Array.isArray(evidence)
    && Object.keys(evidence).length === 2
    && evidence.operationId === operationId
    && typeof evidence.pageReference === 'string'
    && UUID_V4.test(evidence.pageReference);
}

function createConfirmationService({ previews, operations, confluenceAdapter, recovery }) {
  if (
    !previews || typeof previews.getOwnedPreview !== 'function'
    || !operations || typeof operations.claimOperation !== 'function'
    || typeof operations.completePendingOperation !== 'function'
    || typeof operations.findByPreviewId !== 'function'
    || typeof operations.findById !== 'function'
    || !confluenceAdapter || typeof confluenceAdapter.createPage !== 'function'
    || !recovery
    || typeof recovery.initialize !== 'function'
    || typeof recovery.reconcileOperation !== 'function'
  ) {
    throw new TypeError('Preview, operation, mock creator, and recovery services are required.');
  }

  async function persistOutcome(pending, outcome) {
    const operation = {
      ...pending,
      status: outcome.status,
      simulatedPageReference: outcome.simulatedPageReference,
      safeErrorCategory: outcome.safeErrorCategory
    };

    try {
      const persisted = await operations.completePendingOperation(operation);
      if (!persisted) {
        throw new OperationOutcomePersistenceError(createOperationResponse({
          ...pending,
          status: 'uncertain',
          simulatedPageReference: null,
          safeErrorCategory: 'uncertain_outcome'
        }));
      }
      if (
        persisted.operationId !== pending.operationId
        || persisted.previewId !== pending.previewId
        || persisted.mockOwnerId !== pending.mockOwnerId
        || persisted.status !== outcome.status
        || persisted.simulatedPageReference !== outcome.simulatedPageReference
        || persisted.safeErrorCategory !== outcome.safeErrorCategory
      ) {
        throw new OperationOutcomePersistenceError(createOperationResponse({
          ...pending,
          status: 'uncertain',
          simulatedPageReference: null,
          safeErrorCategory: 'uncertain_outcome'
        }));
      }
      return persisted;
    } catch (error) {
      if (error instanceof OperationOutcomePersistenceError) {
        throw error;
      }
      throw new OperationOutcomePersistenceError(createOperationResponse({
        ...pending,
        status: 'uncertain',
        simulatedPageReference: null,
        safeErrorCategory: 'uncertain_outcome'
      }), error);
    }
  }

  async function initialize() {
    try {
      return await recovery.initialize();
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new OperationDependencyUnavailableError();
      }
      throw error;
    }
  }

  async function reconcileUncertainOutcome(operation) {
    let reconciled;
    try {
      reconciled = await recovery.reconcileOperation(operation.operationId);
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new OperationDependencyUnavailableError();
      }
      throw error;
    }

    const matchesOperation = reconciled
      && reconciled.operationId === operation.operationId
      && reconciled.previewId === operation.previewId
      && reconciled.mockOwnerId === operation.mockOwnerId;
    const validUncertain = matchesOperation
      && reconciled.status === 'uncertain'
      && reconciled.simulatedPageReference === null
      && reconciled.safeErrorCategory === 'uncertain_outcome';
    const validSucceeded = matchesOperation
      && reconciled.status === 'succeeded'
      && typeof reconciled.simulatedPageReference === 'string'
      && UUID_V4.test(reconciled.simulatedPageReference)
      && reconciled.safeErrorCategory === null;
    if (!validUncertain && !validSucceeded) {
      throw new OperationDependencyUnavailableError();
    }
    return reconciled;
  }

  async function confirmPreview(previewId, mockUser) {
    if (typeof previewId !== 'string' || !UUID_V4.test(previewId)) {
      throw new TypeError('The preview ID must be a UUIDv4.');
    }

    const normalizedPreviewId = previewId.toLowerCase();
    const user = resolveMockIdentity(mockUser?.id);
    await initialize();

    let existing;
    try {
      existing = await operations.findByPreviewId(normalizedPreviewId);
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new OperationDependencyUnavailableError();
      }
      throw error;
    }

    if (existing) {
      requireMockOwnership(user, existing);
      if (
        existing.previewId !== normalizedPreviewId
        || !UUID_V4.test(existing.operationId)
      ) {
        throw new OperationDependencyUnavailableError();
      }
      return Object.freeze({
        operation: createOperationResponse(existing),
        created: false
      });
    }

    const preview = previews.getOwnedPreview(normalizedPreviewId, user);

    if (
      preview.previewId !== normalizedPreviewId
      || !preview.issue
      || !preview.isConfirmable
      || typeof preview.issue.summary !== 'string'
      || preview.issue.summary.length === 0
    ) {
      throw new PreviewNotConfirmableError();
    }
    if (!hasMockDestination(preview.destination)) {
      throw new OperationDependencyUnavailableError();
    }

    const pending = {
      operationId: randomUUID().toLowerCase(),
      previewId: normalizedPreviewId,
      mockOwnerId: user.id,
      status: 'pending',
      simulatedPageReference: null,
      safeErrorCategory: null
    };

    let claim;
    try {
      claim = await operations.claimOperation(pending);
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new OperationDependencyUnavailableError();
      }
      throw error;
    }

    if (
      claim === null
      || typeof claim !== 'object'
      || typeof claim.claimed !== 'boolean'
      || claim.operation === null
      || typeof claim.operation !== 'object'
    ) {
      throw new OperationDependencyUnavailableError();
    }

    requireMockOwnership(user, claim.operation);
    if (
      claim.operation.previewId !== normalizedPreviewId
      || !UUID_V4.test(claim.operation.operationId)
      || (claim.claimed && (
        claim.operation.operationId !== pending.operationId
        || claim.operation.status !== 'pending'
        || claim.operation.simulatedPageReference !== null
        || claim.operation.safeErrorCategory !== null
      ))
    ) {
      throw new OperationDependencyUnavailableError();
    }

    if (!claim.claimed) {
      return Object.freeze({
        operation: createOperationResponse(claim.operation),
        created: false
      });
    }

    let outcome;
    try {
      const evidence = await confluenceAdapter.createPage({
        operationId: claim.operation.operationId,
        previewSnapshot: preview,
        destination: preview.destination
      });
      if (!hasOperationEvidence(evidence, claim.operation.operationId)) {
        outcome = {
          status: 'uncertain',
          simulatedPageReference: null,
          safeErrorCategory: 'uncertain_outcome'
        };
      } else {
        outcome = {
          status: 'succeeded',
          simulatedPageReference: evidence.pageReference.toLowerCase(),
          safeErrorCategory: null
        };
      }
    } catch (error) {
      if (error instanceof MockConfluenceError && error.category === 'adapter_failure') {
        outcome = {
          status: 'failed',
          simulatedPageReference: null,
          safeErrorCategory: 'adapter_failure'
        };
      } else if (error instanceof MockConfluenceError && error.category === 'rate_limited') {
        outcome = {
          status: 'failed',
          simulatedPageReference: null,
          safeErrorCategory: 'rate_limited'
        };
      } else {
        outcome = {
          status: 'uncertain',
          simulatedPageReference: null,
          safeErrorCategory: 'uncertain_outcome'
        };
      }
    }

    let operation = await persistOutcome(claim.operation, outcome);
    if (operation.status === 'uncertain') {
      operation = await reconcileUncertainOutcome(operation);
    }
    return Object.freeze({
      operation: createOperationResponse(operation),
      created: true
    });
  }

  async function getOperationStatus(operationId, mockUser) {
    if (typeof operationId !== 'string' || !UUID_V4.test(operationId)) {
      throw new TypeError('The operation ID must be a UUIDv4.');
    }

    const normalizedOperationId = operationId.toLowerCase();
    const user = resolveMockIdentity(mockUser?.id);
    let existing;
    try {
      existing = await operations.findById(normalizedOperationId);
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new OperationDependencyUnavailableError();
      }
      throw error;
    }

    if (!existing) {
      return null;
    }

    requireMockOwnership(user, existing);
    if (
      existing.operationId !== normalizedOperationId
      || !UUID_V4.test(existing.previewId)
      || !UUID_V4.test(existing.operationId)
    ) {
      throw new OperationDependencyUnavailableError();
    }

    return createOperationResponse(existing);
  }

  return Object.freeze({ initialize, confirmPreview, getOperationStatus });
}

module.exports = {
  OperationDependencyUnavailableError,
  OperationOutcomePersistenceError,
  PreviewNotConfirmableError,
  createConfirmationService
};
