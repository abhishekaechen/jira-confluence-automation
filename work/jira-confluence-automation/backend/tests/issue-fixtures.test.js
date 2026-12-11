'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { findIssueFixture, issueFixtures } = require('../src/fixtures/issues');

test('complete synthetic issue fixture has exact source values', () => {
  assert.deepEqual(findIssueFixture('DEMO-42'), {
    issueId: 'DEMO-42',
    summary: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42',
    isAccessible: true
  });
});

test('optional source fields are missing as null, not invented', () => {
  const fixture = findIssueFixture('DEMO-43');

  assert.equal(fixture.issueId, 'DEMO-43');
  assert.equal(fixture.summary, 'Synthetic dependency review');
  assert.equal(fixture.status, null);
  assert.equal(fixture.description, null);
  assert.equal(fixture.sourceReference, 'mock-jira:DEMO-43');
});

test('missing-title fixture has no summary while retaining its other source values', () => {
  const fixture = findIssueFixture('DEMO-44');

  assert.equal(fixture.summary, null);
  assert.equal(fixture.status, 'Open');
  assert.equal(fixture.description, 'Synthetic issue fixture with no summary.');
  assert.equal(fixture.sourceReference, 'mock-jira:DEMO-44');
});

test('unknown issue IDs return null and inaccessible fixture is explicitly marked', () => {
  assert.equal(findIssueFixture('DEMO-404'), null);
  assert.equal(findIssueFixture(undefined), null);
  assert.equal(findIssueFixture('DEMO-45').isAccessible, false);
});

test('fixture IDs and mock source references follow the documented format', () => {
  assert.deepEqual(issueFixtures.map(({ issueId }) => issueId), [
    'DEMO-42',
    'DEMO-43',
    'DEMO-44',
    'DEMO-45'
  ]);
  for (const fixture of issueFixtures) {
    assert.equal(fixture.sourceReference, `mock-jira:${fixture.issueId}`);
    assert.ok(Object.isFrozen(fixture));
  }
});
