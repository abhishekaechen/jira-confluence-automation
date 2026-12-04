# Sprintline

Sprintline is a read-only Jira Cloud sprint dashboard for a delivery team and Scrum Master. It shows sprint-point progress, scope movement, burndown, the team’s manually assessed sprint goal, workload by assignee, and blocked or aging issues.

The app is a separate Next.js/TypeScript project. Jira credentials and API requests stay on the server; each viewer connects with their own Atlassian account, and Jira permissions determine what they can see.

## Local development

Requirements: Node.js 26 LTS and npm.

```powershell
Copy-Item .env.example .env.local
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
npm.cmd ci
npm.cmd run dev
```

Paste the generated value into `SESSION_PASSWORD` in `.env.local`. The app is available at `http://localhost:3000`.

### Configure the Atlassian OAuth integration

An Atlassian administrator should register **one** OAuth 2.0 (3LO) integration for this app in the [Atlassian developer console](https://developer.atlassian.com/console/myapps/). Configure its callback URL as:

```text
http://localhost:3000/api/auth/callback
```

Add the Jira API permissions required by the app and copy the client ID and secret into `.env.local`:

```text
ATLASSIAN_CLIENT_ID=...
ATLASSIAN_CLIENT_SECRET=...
ATLASSIAN_REDIRECT_URI=http://localhost:3000/api/auth/callback
```

The default requested scopes are listed in `.env.example`. The integration owner should review them against the organization’s Jira policies. Do not put credentials in `NEXT_PUBLIC_*` variables, source control, the Docker image, or chat. For production, create a separate callback URL using the deployed HTTPS domain and store secrets in AWS Secrets Manager.

Each viewer authorizes this same integration through their own Jira account. During first use, select an accessible Jira site and board, then map the story-point field and the blocked field/value. The default aging rule is three business days without an update. These board and field choices are scoped to that viewer’s session.

## Sprint metrics and data behavior

- Completion uses Jira’s `Done` status category and the selected estimate field.
- Missing estimates are excluded from point totals and called out separately.
- Blocked issues match the configured label or custom-field value.
- Aging issues are open issues not updated for the configured number of weekdays.
- Workload shows remaining points and issue count, including unassigned work; it is not a performance ranking.
- The sprint-goal health status is a shared team setting for the active board/sprint. It does not update Jira.
- Jira’s native sprint report is used where its response is available. If Jira does not expose usable report data, the dashboard records a daily snapshot. Snapshot scope changes are measured only from when tracking began; they are labeled as such and are not represented as full sprint-start history.
- Snapshots and shared goal status expire after 180 days. Local development uses JSON files under `data/`; production requires DynamoDB.

The optional native burndown/scope report endpoint is not consistently available across Jira Cloud configurations. The UI shows whether a chart comes from Jira or from snapshots instead of silently presenting fallback data as native history.

## Checks

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

## AWS deployment

The app is containerized for an AWS container service such as App Runner or ECS/Fargate. A custom HTTPS domain is needed for Atlassian’s production callback URL.

1. Create the DynamoDB state table:

   ```powershell
   aws cloudformation deploy --template-file infra/snapshot-table.yaml --stack-name sprintline-state
   ```

2. Set `DASHBOARD_SNAPSHOT_TABLE` to the table name from the CloudFormation stack output, and set `AWS_REGION`.
3. Give the app’s IAM task/instance role only `dynamodb:GetItem`, `dynamodb:PutItem`, and `dynamodb:Query` access to this table.
4. Build and publish the Docker image to ECR, then deploy it with port `3000`.
5. Configure these runtime values in the hosting service or Secrets Manager:
   - `SESSION_PASSWORD` — random secret, at least 32 characters.
   - `ATLASSIAN_CLIENT_ID`
   - `ATLASSIAN_CLIENT_SECRET`
   - `ATLASSIAN_REDIRECT_URI` — `https://<your-domain>/api/auth/callback`
   - `AWS_REGION`
   - `DASHBOARD_SNAPSHOT_TABLE`
6. Add the exact production callback URL to the Atlassian developer-console integration.

The DynamoDB table uses string partition/sort keys (`pk`, `sk`) and TTL (`expiresAt`). Snapshot keys include the Jira account, site, board, and sprint so one viewer’s snapshots are not returned to another viewer. Sprint-goal status is shared per site, board, and sprint.
