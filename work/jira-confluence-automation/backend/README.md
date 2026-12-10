# Backend scaffold

Requires Node.js 20 or later and npm. From this directory:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

The server listens on `127.0.0.1:3000` by default. Set the `PORT`
environment variable to use another port. Run `npm.cmd run dev` for automatic
restarts during development. Stop the server with Ctrl+C.

Tests live in `tests/` and use Node's built-in test runner. This scaffold has
no application routes, database connection, authentication, or Jira/Confluence
integrations.
