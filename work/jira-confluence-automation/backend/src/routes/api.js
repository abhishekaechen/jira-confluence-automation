const express = require('express');
const {
  mockIdentity,
  requireJson,
  parseJson,
  validatePreviewRequest,
  validateOperationRequest,
  notFound
} = require('../middleware/api');
const { previewService } = require('../previews/preview-service');
const {
  OperationDependencyUnavailableError,
  OperationOutcomePersistenceError,
  PreviewNotConfirmableError
} = require('../operations/confirmation-service');
const { UUID_V4 } = require('../operations/shared');

const operationFields = [
  'operationId',
  'previewId',
  'status',
  'simulatedPageReference',
  'safeErrorCategory'
];

function isContractOperation(operation) {
  if (
    operation === null
    || typeof operation !== 'object'
    || Array.isArray(operation)
    || Object.keys(operation).length !== operationFields.length
    || operationFields.some((field) => !Object.prototype.hasOwnProperty.call(operation, field))
    || !UUID_V4.test(operation.operationId)
    || !UUID_V4.test(operation.previewId)
  ) {
    return false;
  }

  if (operation.status === 'pending') {
    return operation.simulatedPageReference === null && operation.safeErrorCategory === null;
  }
  if (operation.status === 'succeeded') {
    return typeof operation.simulatedPageReference === 'string'
      && UUID_V4.test(operation.simulatedPageReference)
      && operation.safeErrorCategory === null;
  }
  if (operation.status === 'failed') {
    return operation.simulatedPageReference === null
      && ['adapter_failure', 'rate_limited'].includes(operation.safeErrorCategory);
  }
  return operation.status === 'uncertain'
    && operation.simulatedPageReference === null
    && operation.safeErrorCategory === 'uncertain_outcome';
}

function createApiRouter(previews = previewService, confirmationService) {
  const router = express.Router();

  router.post(
    '/previews',
    mockIdentity,
    requireJson,
    parseJson,
    validatePreviewRequest,
    (req, res) => {
      const preview = previews.createPreview(res.locals.issueId, req.mockUser);
      res.status(201).json(preview);
    }
  );
  router.post(
    '/operations',
    mockIdentity,
    requireJson,
    parseJson,
    validateOperationRequest,
    async (req, res, next) => {
      if (!confirmationService || typeof confirmationService.confirmPreview !== 'function') {
        return res.status(503).json({
          error: {
            category: 'service_unavailable',
            message: 'A required local service is unavailable.'
          }
        });
      }

      try {
        const result = await confirmationService.confirmPreview(res.locals.previewId, req.mockUser);
        if (
          result === null
          || typeof result !== 'object'
          || typeof result.created !== 'boolean'
          || !isContractOperation(result.operation)
        ) {
          return next(new Error('The confirmation service returned an invalid operation.'));
        }
        const operation = result.operation;
        if (!result.created) {
          return res.status(200).json(operation);
        }
        if (operation.status === 'succeeded') {
          return res.status(201).json(operation);
        }
        if (operation.status === 'pending' || operation.status === 'uncertain') {
          return res.status(202).json(operation);
        }
        if (operation.status === 'failed') {
          const isRateLimited = operation.safeErrorCategory === 'rate_limited';
          return res.status(isRateLimited ? 429 : 502).json({
            error: {
              category: operation.safeErrorCategory,
              message: isRateLimited
                ? 'The simulated destination is temporarily rate limited.'
                : 'The simulated operation failed.'
            },
            operation
          });
        }

        return next(new Error('The confirmation service returned an invalid operation.'));
      } catch (error) {
        if (error instanceof OperationOutcomePersistenceError) {
          if (!isContractOperation(error.operation)) {
            return next(new Error('The confirmation service returned an invalid operation.'));
          }
          return res.status(202).json(error.operation);
        }
        if (error instanceof PreviewNotConfirmableError) {
          return res.status(422).json({
            error: {
              category: 'preview_not_confirmable',
              message: 'A preview without a title cannot be confirmed.'
            }
          });
        }
        if (error instanceof OperationDependencyUnavailableError) {
          return res.status(503).json({
            error: {
              category: 'service_unavailable',
              message: 'A required local service is unavailable.'
            }
          });
        }
        return next(error);
      }
    }
  );
  router.get('/operations/:operationId', mockIdentity, async (req, res, next) => {
    const operationId = req.params.operationId;
    if (!UUID_V4.test(operationId)) {
      return res.status(400).json({
        error: { category: 'invalid_request', message: 'The operation ID is invalid.' }
      });
    }
    if (!confirmationService || typeof confirmationService.getOperationStatus !== 'function') {
      return res.status(503).json({
        error: {
          category: 'service_unavailable',
          message: 'A required local service is unavailable.'
        }
      });
    }

    try {
      const operation = await confirmationService.getOperationStatus(operationId, req.mockUser);
      if (operation === null) {
        return notFound(req, res);
      }
      if (!isContractOperation(operation) || operation.operationId !== operationId.toLowerCase()) {
        return next(new Error('The operation lookup returned invalid metadata.'));
      }
      return res.status(200).json(operation);
    } catch (error) {
      if (error instanceof OperationDependencyUnavailableError) {
        return res.status(503).json({
          error: {
            category: 'service_unavailable',
            message: 'A required local service is unavailable.'
          }
        });
      }
      return next(error);
    }
  });

  return router;
}

module.exports = { createApiRouter };
