# Jira/Confluence Automation learning prototype

## Local PostgreSQL

Requires Docker with Docker Compose. From this directory, copy `.env.example`
to `.env` and set `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` to
locally generated development values. Use only disposable values and do not
commit `.env`. Set `POSTGRES_PORT` if port 5432 is already in use.

```powershell
Copy-Item .env.example .env
# Edit .env locally before running the following commands.
docker compose config -q
docker compose up -d db
docker compose ps
Test-NetConnection -ComputerName 127.0.0.1 -Port 5432
```

Use the configured port in the last command if it differs from 5432. To verify
an authenticated database connection, substitute the configured user and
database names below and enter the local password when prompted:

```powershell
docker compose exec db psql -h 127.0.0.1 -U <user> -d <database> -c "SELECT current_database(), current_setting('server_version_num');"
```

Stop the service with `docker compose stop db`. The named volume retains its
data; do not remove it or run `docker compose down --volumes` as a setup or
shutdown step. PostgreSQL uses the supplied database settings only when
initializing an empty volume: changing `.env` does not update an existing
database or password.

## Operation metadata migration

The versioned migration creates only synthetic operation metadata. From this
directory, with the database running, substitute the configured user and
database names and apply it once:

```powershell
Get-Content -Raw backend\migrations\001_operation_metadata.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U YOUR_USER -d YOUR_DATABASE
```

The migration fails if the table already exists rather than replacing it.
Do not drop or reset an existing database or volume to rerun it.

To test the migration, use a fresh PowerShell session and a separate Compose
project with synthetic settings. If port 55432 is in use, choose another free
local port. This creates a separate volume and leaves it intact:

```powershell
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

The SQL test rolls back its synthetic test data. Close the test PowerShell
session afterwards to discard its environment variables. The backend has no
application database connection and does not contact Jira or Confluence.
Backend setup and tests are documented in [backend/README.md](./backend/README.md).
