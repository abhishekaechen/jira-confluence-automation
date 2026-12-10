const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const app = require('../src/app');

const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const routes = [
  ['POST', '/api/previews'],
  ['POST', '/api/operations'],
  ['GET', '/api/operations/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']
];
const unavailableRoutes = [
  ['GET', '/api/operations/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']
];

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

async function checkError(response, status, category, message) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { error: { category, message } });
}

test('known users receive a safe unavailable response when operation lookup is not wired', async () => {
  for (const [method, path] of unavailableRoutes) {
    const options = {
      method,
      headers: { 'X-Mock-User-Id': userId.toUpperCase() }
    };
    if (method === 'POST') {
      options.headers['Content-Type'] = 'application/json; charset=utf-8';
      options.body = '{}';
    }
    await checkError(await fetch(`${baseUrl}${path}`, options), 503, 'service_unavailable',
      'A required local service is unavailable.');
  }
});

test('operation confirmation reports an unavailable local service when not wired', async () => {
  const response = await fetch(`${baseUrl}/api/operations`, {
    method: 'POST',
    headers: {
      'X-Mock-User-Id': userId,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ previewId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
  });
  await checkError(response, 503, 'service_unavailable', 'A required local service is unavailable.');
});

test('each route rejects missing and unknown identities before processing requests', async () => {
  for (const [method, path] of routes) {
    for (const identity of [undefined, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc']) {
      const headers = {};
      if (identity) headers['X-Mock-User-Id'] = identity;
      await checkError(await fetch(`${baseUrl}${path}`, { method, headers }), 401,
        'unauthenticated', 'A valid mock identity is required.');
    }
  }
});

test('POST routes reject malformed JSON without exposing its contents', async () => {
  for (const path of ['/api/previews', '/api/operations']) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'X-Mock-User-Id': userId, 'Content-Type': 'application/json' },
      body: '{"secret-sentinel":'
    });
    await checkError(response, 400, 'invalid_request', 'The request body is invalid.');
  }
});

test('POST routes reject missing or unsupported content types', async () => {
  for (const path of ['/api/previews', '/api/operations']) {
    for (const contentType of [undefined, 'text/plain', 'application/jsonp']) {
      const headers = { 'X-Mock-User-Id': userId };
      if (contentType) headers['Content-Type'] = contentType;
      await checkError(await fetch(`${baseUrl}${path}`, { method: 'POST', headers }), 415,
        'invalid_request', 'Content-Type must be application/json.');
    }
  }
});

test('JSON body size limit is enforced with safe errors', async () => {
  const headers = { 'X-Mock-User-Id': userId, 'Content-Type': 'application/json' };
  const makeBody = (size) => `{"value":"${'x'.repeat(size - 12)}"}`;
  const accepted = makeBody(100 * 1024);
  assert.equal(Buffer.byteLength(accepted), 100 * 1024);
  await checkError(await fetch(`${baseUrl}/api/previews`, {
    method: 'POST', headers, body: accepted
  }), 400, 'invalid_request', 'The request body is invalid.');
  await checkError(await fetch(`${baseUrl}/api/previews`, {
    method: 'POST', headers, body: makeBody(100 * 1024 + 1)
  }), 413, 'invalid_request', 'The request body is too large.');
});

test('unsupported JSON encodings return a safe 415', async () => {
  for (const headers of [
    { 'Content-Type': 'application/json; charset=iso-8859-1' },
    { 'Content-Type': 'application/json', 'Content-Encoding': 'unsupported' }
  ]) {
    headers['X-Mock-User-Id'] = userId;
    await checkError(await fetch(`${baseUrl}/api/operations`, {
      method: 'POST', headers, body: '{}'
    }), 415, 'invalid_request', 'The request body encoding is unsupported.');
  }
});

test('unknown routes return a safe JSON 404', async () => {
  await checkError(await fetch(`${baseUrl}/api/unknown`), 404, 'not_found',
    'The requested resource was not found.');
});
