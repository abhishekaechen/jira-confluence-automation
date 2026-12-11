const mockUsers = Object.freeze([
  Object.freeze({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
  Object.freeze({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' })
]);

function findMockUser(id) {
  if (typeof id !== 'string' || id.length !== 36) {
    return null;
  }
  const normalizedId = id.toLowerCase();
  return mockUsers.find((user) => user.id === normalizedId) ?? null;
}

module.exports = { mockUsers, findMockUser };
