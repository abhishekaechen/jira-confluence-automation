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

This task provides infrastructure only. It adds no migrations or application
database connection and does not contact Jira or Confluence. Backend setup and
tests are documented in [backend/README.md](./backend/README.md).
