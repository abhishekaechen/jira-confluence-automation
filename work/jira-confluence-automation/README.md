# Jira/Confluence Automation learning prototype

## Local PostgreSQL

Requires Docker with Docker Compose. From this directory, copy
`.env.example` to `.env` and set `POSTGRES_USER`, `POSTGRES_PASSWORD`,
and `POSTGRES_DB` to locally generated development values. Use only
disposable values and do not commit `.env`. Set `POSTGRES_PORT` if port
5432 is already in use.

``` powershell
Copy-Item .env.example .env
# Edit .env locally before running the following commands.
docker compose config -q
docker compose up -d db
docker compose ps
Test-NetConnection -ComputerName 127.0.0.1 -Port 5432
```

Use the configured port in the last command if it differs from 5432. To
verify an authenticated database connection, substitute the configured
user and database names below and enter the local password when
prompted:

``` powershell
docker compose exec db psql -h 127.0.0.1 -U <user> -d <database> -c "SELECT current_database(), current_setting('server_version_num');"
```

Stop the service with `docker compose stop db`. The named volume retains
its data; do not remove it or run `docker compose down --volumes` as a
setup or shutdown step. PostgreSQL uses the supplied database settings
only when initializing an empty volume: changing `.env` does not update
an existing database or password.

## Operation metadata migration

The versioned migration creates only synthetic operation metadata. From
this directory, with the database running, substitute the configured
user and database names and apply it once:

``` powershell
Get-Content -Raw backend\migrations\001_operation_metadata.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U YOUR_USER -d YOUR_DATABASE
```

The migration fails if the table already exists rather than replacing
it. Do not drop or reset an existing database or volume to rerun it.

To test the migration, use a fresh PowerShell session and a separate
Compose project with synthetic settings. If port 55432 is in use, choose
another free local port. This creates a separate volume and leaves it
intact:

``` powershell
$project = 't003-' + [guid]::NewGuid().ToString('N')
$env:POSTGRES_USER = 't003_test_user'
$env:POSTGRES_DB = 't003_test_db'
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:POSTGRES_PORT = '55432'
try {
  docker compose -p $project up -d --wait db
  if ($LASTEXITCODE -ne 0) { throw 'Database startup failed' }
  Get-Content -Raw backend\migrations\001_operation_metadata.sql | docker compose -p $project exec -T db psql -v ON_ERROR_STOP=1 -U $env:POSTGRES_USER -d $env:POSTGRES_DB
  if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
  Get-Content -Raw backend\tests\operation-metadata-migration.test.sql | docker compose -p $project exec -T db psql -v ON_ERROR_STOP=1 -U $env:POSTGRES_USER -d $env:POSTGRES_DB
  if ($LASTEXITCODE -ne 0) { throw 'Migration test failed' }
} finally {
  docker compose -p $project stop db
}
```

The SQL test rolls back its synthetic test data. Close the test
PowerShell session afterwards to discard its environment variables.

## Start the application

The backend performs startup recovery against the `operations` table, so
start PostgreSQL and apply the migration before starting the application.
With the local `.env` configured as above, from this directory run:

``` powershell
docker compose up -d db
# Apply the migration using the command in the previous section.
docker compose up -d --build backend frontend
docker compose ps
```

The frontend is available at `http://localhost:5173/`; its `/api` requests
are proxied to the local backend container. The backend is published on
`http://localhost:3001/`. For a local, non-containerized backend, set
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_HOST`, and
`POSTGRES_PORT` in that process environment, then run
`npm.cmd --prefix backend start`; the Vite proxy defaults to
`http://127.0.0.1:3000` and can be changed with `API_PROXY_TARGET`.

To stop the Compose services while preserving the database volume:

``` powershell
docker compose stop frontend backend db
```

Do not use `docker compose down --volumes` as a shutdown or cleanup step.
The Compose database reads its initial user/password/database settings only
when its named volume is empty; changing `.env` does not reconfigure an
existing database.

## Application checks

From this directory, the database-independent backend suite and frontend
checks are:

``` powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

The backend suite does not require PostgreSQL. Run `npm.cmd --prefix backend
run test:db` only after configuring the dedicated isolated test database
described below; never point it at a development or existing project
database.

## Repository integration test

Use a fresh PowerShell session to create another isolated project.
Change port 55432 if it is in use. The test uses its own explicit
connection variables and does not touch the development database. It may
leave synthetic operation metadata in this fresh test database; stop only
the test container and retain its volume instead of deleting or resetting it.

``` powershell
$id = [guid]::NewGuid().ToString('N').Substring(0, 12)
$project = 't004-' + $id
$env:POSTGRES_USER = 't004_test_user'
$env:POSTGRES_DB = 't004_test_' + $id
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:POSTGRES_PORT = '55432'
$env:T004_TEST_POSTGRES_HOST = '127.0.0.1'
$env:T004_TEST_POSTGRES_PORT = $env:POSTGRES_PORT
$env:T004_TEST_POSTGRES_USER = $env:POSTGRES_USER
$env:T004_TEST_POSTGRES_PASSWORD = $env:POSTGRES_PASSWORD
$env:T004_TEST_POSTGRES_DB = $env:POSTGRES_DB
try {
  docker compose -p $project up -d --wait db
  if ($LASTEXITCODE -ne 0) { throw 'Database startup failed' }
  Get-Content -Raw backend\migrations\001_operation_metadata.sql | docker compose -p $project exec -T db psql -v ON_ERROR_STOP=1 -U $env:POSTGRES_USER -d $env:POSTGRES_DB
  if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
  npm.cmd --prefix backend run test:db
  if ($LASTEXITCODE -ne 0) { throw 'Repository integration test failed' }
} finally {
  docker compose -p $project stop db
}
```

The isolated volume is preserved. Close the test session to discard its
environment variables. The backend uses PostgreSQL for operation metadata
and performs pending-operation recovery before accepting requests. It uses
synthetic fixtures and in-memory mock adapters only; it does not contact Jira
or Confluence. Backend configuration, API behavior, startup, and unit tests
are documented in [backend/README.md](./backend/README.md).

## React frontend

The frontend is located in `frontend/` and uses React 18, React DOM 18,
Vite, Vitest, jsdom, and React Testing Library.

### Install dependencies

From this directory:

``` powershell
npm.cmd --prefix frontend ci
```

### Start the development server

``` powershell
npm.cmd --prefix frontend run dev
```

Open the local URL displayed by Vite, normally `http://localhost:5173/`.

### Run frontend checks

``` powershell
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run lint
```

Vitest uses jsdom and React Testing Library for component tests. The Preview
screen submits a manual synthetic issue ID to the local backend and displays
the returned fields and missing-field markers. The Confirmation screen shows
the immutable preview and destination, requires an explicit action, and
displays the backend operation outcome. The Operation Status screen accepts an
operation ID and displays its authorized status and known simulated page
reference using the local GET API. Lookup is read-only and does not reconcile
uncertain outcomes. When a new confirmation becomes uncertain, the backend
checks mock evidence keyed by operation ID before responding: matching evidence
records success, while absent evidence remains uncertain. Repeating an
existing uncertain operation does not replay creation or reconcile again, so
an operation may remain uncertain if evidence appears only later. The frontend
contacts only the local API and no external Jira or Confluence service.

## API behavior and limitations

All three endpoints are local and require the fixed synthetic
`X-Mock-User-Id`; this header selects an impersonable mock identity and is
not authentication. `POST /api/previews` accepts a manual issue ID, returns
the fixture-backed immutable preview, and never creates a page. Unknown and
inaccessible issue IDs share the same safe 404. `POST /api/operations`
accepts only a preview ID and represents explicit confirmation; an atomic
database claim allows at most one operation and simulated page per preview.
The operation states are `pending`, `succeeded`, `failed`, and `uncertain`.
Uncertain repeats return the existing operation and never replay the write.
`GET /api/operations/{operationId}` returns only operation metadata and a
known synthetic page reference; missing and unowned operations share the
same safe 404. It is read-only and does not reconcile evidence. A newly
uncertain confirmation checks operation-ID-keyed mock evidence before
responding; later repeats do not recheck evidence or retry creation.

Preview snapshots, mock page contents, and evidence are held in memory by
the single backend process; PostgreSQL stores operation metadata only.
Restarting loses temporary previews/pages/evidence. Startup marks unfinished
pending operations uncertain without replaying them. Runtime confirmation
reconciles a newly uncertain outcome only when matching operation-ID evidence
exists. If evidence is absent at that check, a later repeat does not reconcile
it and the operation may remain uncertain.
This is a local learning prototype, not a production-ready integration or
security boundary.

### IP-16 verification record

- Backend tests: **100/100 passed**; frontend tests: **40/40 passed**.
- Frontend lint and production build passed.
- Migration, migration SQL test, and repository integration passed against
  isolated PostgreSQL 15 project `ip16-b10efd0aec2b`, database
  `t004_test_b10efd0aec2b`. The schema contains only operation metadata;
  no preview, page-content, or evidence columns were found. Its container
  was stopped and its volume retained.
- A Vite-proxied HTTP flow passed preview, five concurrent confirmations
  converging on one operation, repeat confirmation, owner lookup, all four
  operation states, uncertain repeat, and identical missing/unowned 404s.
  The new preview had exactly one operation row.
- Browser-driven end-to-end verification remains **unverified**. The browser
  rendered the Preview screen, but the operation-status interaction could not
  run because the browser tool returned “Page not found”; do not treat the
  partial preview/confirmation attempt as a completed browser workflow.
- The later reassessment reran all checks against a fresh isolated PostgreSQL
  15 project/database and a Vite-proxied HTTP flow; see
  [checklist.md](../../spec/checklist.md) for its project, database, schema,
  response-shape, concurrency, and authorization evidence.
