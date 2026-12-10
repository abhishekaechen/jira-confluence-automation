const express = require('express');
const { MIMEType } = require('node:util');
const {
  MOCK_USER_ID_HEADER,
  MockIdentityError,
  MockOwnershipError,
  resolveMockIdentity
} = require('../identity/mock-identity');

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
  res.status(500).json({
    error: { category: 'internal_error', message: 'An unexpected error occurred.' }
  });
}

module.exports = { mockIdentity, requireJson, parseJson, notFound, handleError };
