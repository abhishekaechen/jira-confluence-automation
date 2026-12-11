'use strict';

const { UUID_V4 } = require('./shared');

function hasOperationEvidence(evidence, operationId) {
  return evidence !== null
    && typeof evidence === 'object'
    && !Array.isArray(evidence)
    && Object.keys(evidence).length === 2
    && typeof evidence.operationId === 'string'
    && UUID_V4.test(evidence.operationId)
    && evidence.operationId.toLowerCase() === operationId
    && typeof evidence.pageReference === 'string'
    && UUID_V4.test(evidence.pageReference);
}

function createOperationRecoveryService({ operations, confluenceAdapter }) {
  if (
    !operations
    || typeof operations.recoverPendingOperations !== 'function'
    || typeof operations.findById !== 'function'
    || typeof operations.completeUncertainOperation !== 'function'
    || !confluenceAdapter
    || typeof confluenceAdapter.getEvidenceByOperationId !== 'function'
  ) {
    throw new TypeError('Operation persistence and mock evidence services are required.');
  }

  let initialization;

  async function initialize() {
    if (!initialization) {
      initialization = Promise.resolve()
        .then(() => operations.recoverPendingOperations())
        .catch((error) => {
          initialization = undefined;
          throw error;
        });
    }
    return initialization;
  }

  async function reconcileOperation(operationId) {
    if (typeof operationId !== 'string' || !UUID_V4.test(operationId)) {
      throw new TypeError('The operation ID must be a UUIDv4.');
    }

    await initialize();
    const normalizedOperationId = operationId.toLowerCase();
    const operation = await operations.findById(normalizedOperationId);
    if (!operation || operation.status !== 'uncertain') {
      return operation;
    }

    const evidence = await confluenceAdapter.getEvidenceByOperationId(normalizedOperationId);
    if (!hasOperationEvidence(evidence, normalizedOperationId)) {
      return operation;
    }

    const reconciled = await operations.completeUncertainOperation(
      normalizedOperationId,
      evidence.pageReference.toLowerCase()
    );
    return reconciled;
  }

  return Object.freeze({ initialize, reconcileOperation });
}

module.exports = { createOperationRecoveryService };
