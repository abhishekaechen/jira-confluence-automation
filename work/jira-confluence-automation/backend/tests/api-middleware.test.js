const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const express = require('express');
const { mockIdentity, handleError } = require('../src/middleware/api');
const { MockOwnershipError } = require('../src/identity/mock-identity');

const app = express();
app.get('/identity', mockIdentity, (req, res) => res.json({ id: req.mockUser.id }));
app.get('/unexpected', () => {
  throw new Error('internal-secret-sentinel SQL details');
});
app.get('/ownership', () => {
  throw new MockOwnershipError();
});
app.use(handleError);

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('identity middleware attaches the resolved synthetic user', async () => {
  const response = await fetch(`${baseUrl}/identity`, {
    headers: { 'X-Mock-User-Id': 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB' }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
});

test('unexpected errors return only a fixed safe response', async () => {
  const response = await fetch(`${baseUrl}/unexpected`);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: { category: 'internal_error', message: 'An unexpected error occurred.' }
  });
});

test('ownership errors use the same safe 404 as a missing resource', async () => {
  const response = await fetch(`${baseUrl}/ownership`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { category: 'not_found', message: 'The requested resource was not found.' }
  });
});
