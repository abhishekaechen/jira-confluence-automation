'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mockUsers, findMockUser } = require('../src/identity/mock-users');
const {
  MOCK_USER_ID_HEADER,
  MockIdentityError,
  MockOwnershipError,
  resolveMockIdentity,
  requireMockOwnership
} = require('../src/identity/mock-identity');

const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('resolves both synthetic identities, including uppercase UUIDs', () => {
  assert.equal(MOCK_USER_ID_HEADER, 'X-Mock-User-Id');
  assert.equal(resolveMockIdentity(userA).id, userA);
  assert.equal(resolveMockIdentity(userB.toUpperCase()).id, userB);
  assert.equal(findMockUser(userA), resolveMockIdentity(userA));
});

test('rejects missing, empty, malformed and unknown identities safely', () => {
  for (const value of [
    undefined, null, '', ' ', 42, [userA], 'not-a-uuid', `${userA}\n`,
    ` ${userA}`, 'aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa',
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '__proto__'
  ]) {
    assert.equal(findMockUser(value), null);
    assert.throws(() => resolveMockIdentity(value), (error) =>
      error instanceof MockIdentityError &&
      error.code === 'INVALID_MOCK_IDENTITY' &&
      error.message === 'A valid mock identity is required.');
  }
});

test('allows an owner and rejects a different user with a safe ownership error', () => {
  const resource = { mockOwnerId: userA.toUpperCase() };
  assert.doesNotThrow(() => requireMockOwnership(resolveMockIdentity(userA), resource));
  assert.throws(() => requireMockOwnership(resolveMockIdentity(userB), resource), (error) =>
    error instanceof MockOwnershipError &&
    error.code === 'MOCK_RESOURCE_NOT_FOUND' &&
    error.message === 'The requested resource was not found.');
});

test('rejects missing or invalid users and ownership data', () => {
  const user = resolveMockIdentity(userA);
  for (const resource of [
    undefined, null, [], {}, { mockOwnerId: null }, { mockOwnerId: '' },
    { mockOwnerId: 1 }, { mockOwnerId: 'not-a-uuid' },
    { mockOwnerId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }
  ]) {
    assert.throws(() => requireMockOwnership(user, resource), MockOwnershipError);
  }
  for (const invalidUser of [undefined, null, [], {}, { id: '' }, { id: 'not-a-uuid' }]) {
    assert.throws(() => requireMockOwnership(invalidUser, { mockOwnerId: userA }), MockOwnershipError);
  }
});

test('shared mock users and lookup results cannot be modified', () => {
  assert.throws(() => { mockUsers.push({ id: 'new' }); }, TypeError);
  assert.throws(() => { mockUsers[0] = { id: 'new' }; }, TypeError);
  assert.throws(() => { mockUsers[0].id = userB; }, TypeError);
  assert.throws(() => { resolveMockIdentity(userA).id = userB; }, TypeError);
  assert.equal(resolveMockIdentity(userA).id, userA);
  assert.equal(resolveMockIdentity(userB).id, userB);
});
