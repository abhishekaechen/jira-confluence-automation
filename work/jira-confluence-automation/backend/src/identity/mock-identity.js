const { findMockUser } = require('./mock-users');

const MOCK_USER_ID_HEADER = 'X-Mock-User-Id';

class MockIdentityError extends Error {
  constructor() {
    super('A valid mock identity is required.');
    this.name = 'MockIdentityError';
    this.code = 'INVALID_MOCK_IDENTITY';
  }
}

class MockOwnershipError extends Error {
  constructor() {
    super('The requested resource was not found.');
    this.name = 'MockOwnershipError';
    this.code = 'MOCK_RESOURCE_NOT_FOUND';
  }
}

function resolveMockIdentity(headerValue) {
  const user = findMockUser(headerValue);
  if (!user) {
    throw new MockIdentityError();
  }
  return user;
}

function requireMockOwnership(user, resource) {
  const currentUser = user !== null && typeof user === 'object' && !Array.isArray(user)
    ? findMockUser(user.id)
    : null;
  const owner = resource !== null && typeof resource === 'object' && !Array.isArray(resource)
    ? findMockUser(resource.mockOwnerId)
    : null;
  if (!currentUser || !owner || currentUser.id !== owner.id) {
    throw new MockOwnershipError();
  }
}

module.exports = {
  MOCK_USER_ID_HEADER,
  MockIdentityError,
  MockOwnershipError,
  resolveMockIdentity,
  requireMockOwnership
};
