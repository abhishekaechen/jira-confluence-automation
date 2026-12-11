'use strict';

const issueFixtures = Object.freeze([
  Object.freeze({
    issueId: 'DEMO-42',
    summary: 'Synthetic deployment readiness check',
    status: 'In Progress',
    description: 'Synthetic fixture description for local preview tests.',
    sourceReference: 'mock-jira:DEMO-42',
    isAccessible: true
  }),
  Object.freeze({
    issueId: 'DEMO-43',
    summary: 'Synthetic dependency review',
    status: null,
    description: null,
    sourceReference: 'mock-jira:DEMO-43',
    isAccessible: true
  }),
  Object.freeze({
    issueId: 'DEMO-44',
    summary: null,
    status: 'Open',
    description: 'Synthetic issue fixture with no summary.',
    sourceReference: 'mock-jira:DEMO-44',
    isAccessible: true
  }),
  Object.freeze({
    issueId: 'DEMO-45',
    summary: 'Synthetic restricted review',
    status: 'Open',
    description: 'Synthetic fixture reserved for access-denial tests.',
    sourceReference: 'mock-jira:DEMO-45',
    isAccessible: false
  })
]);

const fixturesById = new Map(issueFixtures.map((fixture) => [fixture.issueId, fixture]));

function findIssueFixture(issueId) {
  if (typeof issueId !== 'string') {
    return null;
  }
  return fixturesById.get(issueId) ?? null;
}

module.exports = { findIssueFixture, issueFixtures };
