'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const { after, before, test } = require('node:test');
const app = require('../src/app');
const { createApiRouter } = require('../src/routes/api');
const { handleError, notFound } = require('../src/middleware/api');
const { MockJiraLookupError } = require('../src/adapters/mock-jira-adapter');
const { resolveMockIdentity } = require('../src/identity/mock-identity');
const { previewService } = require('../src/previews/preview-service');

const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const mockUser = resolveMockIdentity(userId);

let server;
let baseUrl;

async function startServer(application) {
  const listeningServer = application.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    listeningServer.once('listening', resolve);
    listeningServer.once('error', reject);
  });
  return {
    server: listeningServer,
    baseUrl: `http://127.0.0.1:${listeningServer.address().port}`
  };
}

async function stopServer(listeningServer) {
  if (listeningServer && listeningServer.listening) {
    await new Promise((resolve, reject) => {
      listeningServer.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function requestPreview(issueId, url = baseUrl) {
  return fetch(`${url}/api/previews`, {
    method: 'POST',
    headers: {
      'X-Mock-User-Id': userId,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ issueId })
  });
}

async function checkError(response, status, category, message) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { error: { category, message } });
}

before(async () => {
  const running = await startServer(app);
  server = running.server;
  baseUrl = running.baseUrl;
});

after(async () => {
  await stopServer(server);
});

test('valid preview returns the exact contract shape and creates no page', async () => {
  const response = await requestPreview(' \tDEMO-42 \n');
  assert.equal(response.status, 201);

  const body = await response.json();
  assert.match(body.previewId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(Object.keys(body), ['previewId', 'issue', 'missingFields', 'destination']);
  assert.deepEqual(body.issue, {
    issueId: 'DEMO-42',
    title: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42'
  });
  assert.deepEqual(body.missingFields, []);
  assert.deepEqual(body.destination, {
    id: 'mock-destination',
    name: 'Mock Confluence destination'
  });
  assert.equal(JSON.stringify(body).includes(userId), false);

  const stored = previewService.getOwnedPreview(body.previewId, mockUser);
  assert.equal(stored.mockOwnerId, userId);
  assert.equal(Object.hasOwn(stored, 'page'), false);
  assert.equal(Object.hasOwn(stored, 'simulatedPageReference'), false);
});

test('valid previews preserve null fields and report missing fields in contract order', async () => {
  const optionalResponse = await requestPreview('DEMO-43');
  assert.equal(optionalResponse.status, 201);
  const optionalBody = await optionalResponse.json();
  assert.equal(optionalBody.issue.status, null);
  assert.equal(optionalBody.issue.description, null);
  assert.deepEqual(optionalBody.missingFields, ['status', 'description']);

  const missingTitleResponse = await requestPreview('DEMO-44');
  assert.equal(missingTitleResponse.status, 201);
  const missingTitleBody = await missingTitleResponse.json();
  assert.equal(missingTitleBody.issue.title, null);
  assert.deepEqual(missingTitleBody.missingFields, ['title']);
  assert.equal(Object.hasOwn(missingTitleBody, 'isConfirmable'), false);
});

test('strict request validation rejects missing, extra, malformed, and whitespace-only input', async () => {
  const invalidBodies = [
    '{}',
    '{"issueId":"DEMO-42","extra":true}',
    '{"issueId":42}',
    '{"issueId":"   "}',
    'null',
    '[]',
    '{"issueId":'
  ];

  for (const body of invalidBodies) {
    const response = await fetch(`${baseUrl}/api/previews`, {
      method: 'POST',
      headers: {
        'X-Mock-User-Id': userId,
        'Content-Type': 'application/json'
      },
      body
    });
    await checkError(response, 400, 'invalid_request', 'The request body is invalid.');
  }
});

test('unknown and inaccessible issue IDs return the same nondisclosing 404', async () => {
  const responses = [];

  for (const issueId of ['DEMO-404', 'DEMO-45']) {
    const response = await requestPreview(issueId);
    const responseText = await response.clone().text();
    await checkError(response, 404, 'not_found', 'The requested resource was not found.');
    responses.push(responseText);
  }

  assert.equal(responses[0], responses[1]);
});

test('adapter and internal failures map to safe contract responses', async () => {
  const failures = new Map([
    ['TEST-RATE-LIMIT', new MockJiraLookupError('rate_limited', 'sensitive adapter detail')],
    ['TEST-ADAPTER-FAILURE', new MockJiraLookupError('adapter_failure', 'sensitive adapter detail')],
    ['TEST-SERVICE-UNAVAILABLE', new MockJiraLookupError('service_unavailable', 'sensitive dependency detail')],
    ['TEST-INTERNAL', new Error('internal secret sentinel')]
  ]);
  const testApp = express();
  testApp.use('/api', createApiRouter({
    createPreview(issueId) {
      throw failures.get(issueId);
    }
  }));
  testApp.use(notFound);
  testApp.use(handleError);

  const running = await startServer(testApp);
  try {
    const expectedResponses = [
      ['TEST-RATE-LIMIT', 429, 'rate_limited', 'The mock source is temporarily rate limited.'],
      ['TEST-ADAPTER-FAILURE', 502, 'adapter_failure', 'The mock source adapter failed.'],
      ['TEST-SERVICE-UNAVAILABLE', 503, 'service_unavailable', 'A required local service is unavailable.'],
      ['TEST-INTERNAL', 500, 'internal_error', 'An unexpected error occurred.']
    ];

    for (const [issueId, status, category, message] of expectedResponses) {
      const response = await requestPreview(issueId, running.baseUrl);
      const responseText = await response.clone().text();
      await checkError(response, status, category, message);
      assert.equal(responseText.includes('sensitive'), false);
      assert.equal(responseText.includes('secret sentinel'), false);
    }
  } finally {
    await stopServer(running.server);
  }
});
