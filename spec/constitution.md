# Jira/Confluence Automation Constitution

**Status**: Draft, pending project-owner approval

## Core Principles

### I. Technology Stack

- The frontend MUST use React 18 and Vite.
- The backend MUST use Node.js and Express.
- The database MUST use PostgreSQL 15, run locally through Docker.
- Docker and Docker Compose MUST provide the local infrastructure. Changes to
  this stack require project-owner approval and an update to this constitution.

### II. Coding Conventions

- Write clear, maintainable code with consistent naming and formatting; follow
  existing project conventions and configured linters and formatters.
- Keep React components focused, separate presentation from business logic, and
  keep API and database access behind backend service boundaries.
- Validate inputs at system boundaries, handle errors explicitly, and avoid
  unnecessary abstractions and duplicated logic.
- Pin dependencies through the project's lockfiles and review dependency changes.

### III. Folder Structure

- Organize the project by responsibility: `frontend/` for the React application,
  `backend/` for the Express application and database access, and `spec/` for
  specifications and planning artifacts.
- Keep Docker Compose configuration at the project root and service-specific
  Dockerfiles with their respective services.
- Place tests alongside the code they exercise or in clearly named test
  directories. Document the chosen layout and keep it consistent.
- Treat this as the target layout for this project; do not move or alter
  unrelated existing projects to conform.

### IV. Security and Privacy

- Never commit credentials, API tokens, passwords, or other secrets. Use
  environment variables or an approved secrets manager; commit only sanitized
  configuration examples.
- Keep Jira and Confluence credentials on the backend, never in the frontend or
  browser-visible configuration. Apply least-privilege permissions.
- Validate and authorize requests, use parameterized database queries, and
  protect sensitive data in transit and at rest using approved settings.
- Do not log secrets, authentication headers, or sensitive Jira/Confluence
  content. Surface actionable errors without exposing confidential details.
- Use synthetic or approved test data and avoid contacting live services without
  authorization.

### V. Testing Standards

- Add focused automated tests for new behavior and bug fixes, including relevant
  failure and authorization paths.
- Use unit tests for business logic and integration tests for important API,
  database, and service boundaries. Mock Jira and Confluence for routine tests;
  live integration tests require explicit approval and a safe test environment.
- Tests MUST be repeatable, isolated, and must not depend on real credentials or
  production data. Run relevant tests and checks before declaring work complete.

### VI. Documentation

- Document setup, environment variables without secret values, Docker Compose
  commands, database migrations, test commands, and service configuration.
- Document API contracts, integration permissions, operational limitations, and
  recovery procedures as they are established. Update directly affected
  documentation when behavior or configuration changes.
- Keep requirements, plans, and tasks traceable to approved project decisions.

### VII. Development Constraints

- Build only approved functionality; clarify ambiguous requirements instead of
  inventing integration behavior, credentials, or configuration values.
- Keep frontend, backend, database, and external integrations independently
  testable. Surface unavailable services and failed operations accurately.
- Handle Jira and Confluence API errors and rate limits explicitly; do not
  blindly retry non-idempotent operations or create duplicate changes.
- Use versioned database migrations and preserve data; destructive changes
  require explicit approval and a recovery plan.
- Prefer the simplest solution that satisfies the approved requirements. Do not
  modify unrelated projects or services.

## Development Workflow and Governance

- Specifications define behavior and acceptance criteria; plans and tasks MUST
  show how those criteria and this constitution will be met.
- Reviews MUST check security, tests, documentation, and compliance with these
  principles. Report incomplete verification and unresolved approvals.
- The project owner must approve this draft and any subsequent amendments.
  Record approved changes and their impact on existing plans and implementation.
