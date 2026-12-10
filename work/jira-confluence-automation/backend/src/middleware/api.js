const express = require('express');
const { MIMEType } = require('node:util');
const {
  MOCK_USER_ID_HEADER,
  MockIdentityError,
  MockOwnershipError,
  resolveMockIdentity
} = require('../identity/mock-identity');
const { MockJiraLookupError } = require('../adapters/mock-jira-adapter');
const { UUID_V4 } = require('../operations/shared');

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function mockIdentity(req, res, next) {
  req.mockUser = resolveMockIdentity(req.get(MOCK_USER_ID_HEADER));
  next();
}

function requireJson(req, res, next) {
  let contentType;
  try {
    contentType = new MIMEType(req.get('Content-Type'));
  } catch (error) {
    if (!(error instanceof TypeError)) {
      return next(error);
    }
  }
  if (!contentType || contentType.essence !== 'application/json') {
    return next(new RequestError(415, 'Content-Type must be application/json.'));
  }
  next();
}

const jsonParser = express.json({ limit: '100kb' });

function validatePreviewRequest(req, res, next) {
  const body = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return next(new RequestError(400, 'The request body is invalid.'));
  }

  const keys = Object.keys(body);
  if (
    keys.length !== 1 ||
    !Object.prototype.hasOwnProperty.call(body, 'issueId') ||
    typeof body.issueId !== 'string'
  ) {
    return next(new RequestError(400, 'The request body is invalid.'));
  }

  const issueId = body.issueId.trim();
  if (issueId === '') {
    return next(new RequestError(400, 'The request body is invalid.'));
  }

  res.locals.issueId = issueId;
  next();
}

function validateOperationRequest(req, res, next) {
  const body = req.body;
  if (
    body === null
    || typeof body !== 'object'
    || Array.isArray(body)
    || Object.keys(body).length !== 1
    || !Object.prototype.hasOwnProperty.call(body, 'previewId')
    || typeof body.previewId !== 'string'
    || !UUID_V4.test(body.previewId)
  ) {
    return next(new RequestError(400, 'The request body is invalid.'));
  }

  res.locals.previewId = body.previewId.toLowerCase();
  next();
}

function parseJson(req, res, next) {
  jsonParser(req, res, (error) => {
    if (!error) {
      return next();
    }
    if (error.type === 'entity.parse.failed' || error.type === 'request.size.invalid') {
      return next(new RequestError(400, 'The request body is invalid.'));
    }
    if (error.type === 'entity.too.large') {
      return next(new RequestError(413, 'The request body is too large.'));
    }
    if (error.type === 'charset.unsupported' || error.type === 'encoding.unsupported') {
      return next(new RequestError(415, 'The request body encoding is unsupported.'));
    }
    next(error);
  });
}

function notFound(req, res) {
  res.status(404).json({
    error: { category: 'not_found', message: 'The requested resource was not found.' }
  });
}

function handleError(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }
  if (error instanceof MockIdentityError) {
    return res.status(401).json({
      error: { category: 'unauthenticated', message: 'A valid mock identity is required.' }
    });
  }
  if (error instanceof MockOwnershipError) {
    return notFound(req, res);
  }
  if (error instanceof RequestError) {
    return res.status(error.status).json({
      error: { category: 'invalid_request', message: error.message }
    });
  }
  if (error instanceof MockJiraLookupError) {
    if (error.category === 'not_found') {
      return notFound(req, res);
    }

    const responses = {
      invalid_request: [400, 'The request body is invalid.'],
      rate_limited: [429, 'The mock source is temporarily rate limited.'],
      adapter_failure: [502, 'The mock source adapter failed.'],
      service_unavailable: [503, 'A required local service is unavailable.']
    };
    if (Object.prototype.hasOwnProperty.call(responses, error.category)) {
      const [status, message] = responses[error.category];
      return res.status(status).json({
        error: { category: error.category, message }
      });
    }
  }
  res.status(500).json({
    error: { category: 'internal_error', message: 'An unexpected error occurred.' }
  });
}

module.exports = {
  mockIdentity,
  requireJson,
  parseJson,
  validatePreviewRequest,
  validateOperationRequest,
  notFound,
  handleError
};
