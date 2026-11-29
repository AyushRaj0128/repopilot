# Software Requirements Specification: GitHub Workflow Bot (RepoPilot)

**Version:** 1.0\
**Author:** Ayush Raj\
**Audience:** Coding agent (implementer)\
**Status:** Ready for implementation

> **Instructions to the coding agent:** Build the system exactly as specified. Where the spec says MUST, it is mandatory. SHOULD is strongly preferred. MAY is optional. Work milestone by milestone (Section 14), commit after each milestone, keep the app runnable at every step, and do not add features outside this spec without asking. If something is ambiguous, choose the simplest option, and record the decision in `docs/DECISIONS.md`.

## 1. Introduction

### 1.1 Purpose

RepoPilot is a GitHub App that automates repository maintenance. It listens to GitHub webhooks, automatically labels issues, summarizes pull requests with an LLM, runs configurable quality checks on PRs, and posts daily or weekly activity digests to Slack or Discord.

### 1.2 Scope

In scope: GitHub App with webhook processing, rule-based and AI-assisted automation, a notification layer for Slack and Discord, a scheduled digest engine, a small admin dashboard, and CI/CD for the bot itself.

Out of scope (v1): GitHub Enterprise Server, billing, multi-tenant SaaS onboarding flows, mobile apps, auto-merging PRs, code-generation features.

### 1.3 Definitions

| Term | Meaning |
| --- | --- |
| GitHub App | An installable integration with its own identity and permissions |
| Webhook | HTTP POST sent by GitHub when an event occurs |
| Installation | One account or org that installed the App on selected repos |
| Digest | A scheduled summary of repository activity |
| Check Run | A GitHub Checks API status shown on a PR |
| Job | A unit of background work in the queue |

### 1.4 Goals

1. Reduce manual triage effort for maintainers.
2. Demonstrate production-grade webhook handling, queues, scheduling, and CI/CD.
3. Be free to host and run on free tiers.

## 2. Overall Description

### 2.1 Product Perspective

A standalone Node.js service plus a React dashboard. It talks to GitHub (REST and webhooks), an LLM provider, Slack and Discord webhooks, MongoDB, and Redis.

### 2.2 User Classes

| User | Description | Needs |
| --- | --- | --- |
| Maintainer | Owns a repo, installs the App | Configure rules, see activity, receive digests |
| Contributor | Opens issues and PRs | Gets labels, PR summary, check feedback |
| Admin (the developer) | Runs the deployment | Logs, health, queue visibility |

### 2.3 Operating Environment

- Node.js 20 LTS, TypeScript
- Deployed on a free host (Render, Railway, or Fly.io), MongoDB Atlas free tier, Upstash Redis free tier
- Docker for local and production

### 2.4 Constraints

- MUST use only free-tier services for the default deployment.
- MUST respect GitHub API rate limits and secondary rate limits.
- MUST NOT store GitHub tokens in plaintext or commit secrets.
- LLM usage MUST be optional and bounded (token and cost caps).

### 2.5 Assumptions

- The maintainer can create a GitHub App and set environment variables.
- Slack or Discord incoming webhook URLs are supplied by the maintainer.

## 3. Tech Stack (mandatory unless noted)

| Layer | Choice |
| --- | --- |
| Language | TypeScript (strict mode) |
| Server | Node.js 20 with Express |
| GitHub integration | Octokit (`@octokit/app`, `@octokit/webhooks`) |
| Queue | BullMQ on Redis |
| Scheduler | BullMQ repeatable jobs (cron expressions) |
| Database | MongoDB with Mongoose |
| LLM | Provider-agnostic adapter; default implementation uses the Anthropic API; MUST work with the LLM disabled (falls back to rules/heuristics) |
| Dashboard | React with Vite, Tailwind CSS |
| Validation | Zod |
| Logging | Pino (structured JSON) |
| Testing | Vitest, Supertest, `nock` or MSW for GitHub mocks |
| Lint/format | ESLint, Prettier |
| CI/CD | GitHub Actions |
| Containers | Docker and docker-compose |

## 4. System Architecture

```
GitHub --webhook--> [Webhook Receiver] --enqueue--> [Redis / BullMQ]
                          |                               |
                    verify signature                [Worker processes]
                    dedupe delivery                   |   |   |   |
                                                Label PR  Checks Digest
                                                  |   |   |   |
                                        GitHub API  LLM  Slack/Discord
                                                  |
                                              [MongoDB]
                                                  |
                                         [REST API <-> React Dashboard]
```

**Principles**

1. The webhook endpoint MUST respond within 2 seconds. It only verifies, dedupes, enqueues, and returns `202`.
2. All real work happens in workers, with retries and backoff.
3. Handlers MUST be idempotent (the same delivery processed twice has no extra effect).

### 4.1 Suggested Folder Structure

```
repopilot/
  apps/
    server/        # Express API, webhook receiver, workers
      src/
        config/ webhooks/ queues/ workers/ services/
        github/ llm/ notifiers/ digest/ rules/ models/ routes/ utils/
    dashboard/     # React + Vite
  packages/shared/ # shared types and zod schemas
  docs/            # DECISIONS.md, API.md, SETUP.md
  .github/workflows/
  docker-compose.yml
  .env.example
```

## 5. Functional Requirements

### 5.1 GitHub App and Webhook Handling

- **FR-1.1** The system MUST be a GitHub App authenticating as an installation (JWT, then installation token, cached until expiry).
- **FR-1.2** The system MUST verify every webhook with the `X-Hub-Signature-256` header using HMAC SHA-256 and a constant-time comparison. Invalid signatures return `401`.
- **FR-1.3** The system MUST store each `X-GitHub-Delivery` ID and ignore duplicates.
- **FR-1.4** The system MUST handle these events: `issues` (opened, edited, reopened), `issue_comment` (created), `pull_request` (opened, synchronize, ready\_for\_review, reopened, closed), `pull_request_review` (submitted), `installation` and `installation_repositories` (created, deleted, added, removed), `push`, `release`.
- **FR-1.5** The system MUST ignore events triggered by the bot itself, to prevent infinite loops.
- **FR-1.6** Unknown events MUST return `200` and be logged at debug level.

### 5.2 Automatic Issue Labeling

- **FR-2.1** On `issues.opened` and `issues.edited`, the system MUST evaluate the issue title and body and apply labels.
- **FR-2.2** Labeling MUST work in two modes, configurable per repo:
  1. **Rules mode (default):** keyword and regex rules from config (for example `crash|error|exception` maps to `bug`; `how do I|question` maps to `question`; `feature|request|add support` maps to `enhancement`; `docs|readme|typo` maps to `documentation`).
  2. **AI mode (optional):** the LLM classifies the issue into labels from an allowed list and returns strict JSON validated by Zod. Rules mode runs first as a fallback if the LLM fails or is disabled.
- **FR-2.3** The system MUST only apply labels from the repo's configured allowed list, creating missing labels (with configured colors) if `autoCreateLabels` is true.
- **FR-2.4** The system MUST add a `needs-triage` label if no rule matches.
- **FR-2.5** The system SHOULD detect likely duplicates by comparing the new issue title against open issues (simple token similarity, threshold configurable) and comment with links to candidates. It MUST NOT auto-close.
- **FR-2.6** The system SHOULD detect missing information (no reproduction steps in a `bug`) and post one polite template comment. It MUST post at most once per issue.
- **FR-2.7** Manual label removal by a maintainer MUST NOT be re-applied by the bot on later edits (track `labelsRemovedByHuman`).

### 5.3 Pull Request Summarization

- **FR-3.1** On `pull_request.opened` and `ready_for_review` (and optionally `synchronize`), the system MUST generate a summary.
- **FR-3.2** Input to the summarizer: PR title, description, list of changed files with additions and deletions, and diff content truncated to a configurable token budget (default 6000 tokens). Lock files, `dist/`, `node_modules/`, and binary files MUST be excluded.
- **FR-3.3** Output structure (posted as a single bot comment, updated in place rather than duplicated, identified by a hidden HTML marker such as `<!-- repopilot:summary -->`):
  - **TL;DR** (1 to 2 sentences)
  - **What changed** (bullet list grouped by area)
  - **Risk level** (Low, Medium, High) with a one-line reason
  - **Suggested reviewers** (from CODEOWNERS or recent file authors, optional)
  - **Testing notes** (what to verify)
- **FR-3.4** If the LLM is disabled or fails, the system MUST fall back to a heuristic summary (file counts, top changed directories, size category).
- **FR-3.5** The system MUST apply size labels (`size/XS`, `size/S`, `size/M`, `size/L`, `size/XL`) based on changed lines with configurable thresholds.
- **FR-3.6** The system MUST skip summarization for draft PRs unless configured otherwise, and for PRs authored by bots listed in `ignoreAuthors`.
- **FR-3.7** Summaries MUST be generated at most once per head SHA.

### 5.4 PR Checks (Quality Gates)

The bot creates a GitHub **Check Run** named `RepoPilot` on each PR head SHA with a pass, fail, or neutral result and annotations.

Configurable checks (each can be enabled, disabled, or set to `warn` or `fail`):

- **FR-4.1 PR title format:** conventional commits regex (default `^(feat|fix|docs|chore|refactor|test|ci|perf|build)(\(.+\))?: .+`).
- **FR-4.2 PR description:** must be non-empty and at least N characters; optionally must contain a checklist section.
- **FR-4.3 PR size:** warn above a changed-line threshold (default 500), fail above a hard limit (default 1500).
- **FR-4.4 Linked issue:** the PR body must reference an issue (`Closes #123`, `Fixes #123`).
- **FR-4.5 Tests changed:** if source files under configured paths changed but no test files changed, warn.
- **FR-4.6 Secret scan (basic):** regex-scan added lines for patterns such as AWS keys, private key headers, and generic `api_key =` assignments. On match, the check MUST fail, and the finding MUST NOT print the secret value in logs or comments (mask it).
- **FR-4.7 Forbidden files:** fail if configured paths are touched (for example `.env`, `*.pem`).
- **FR-4.8 External CI status aggregation (optional):** report a combined status of other check runs.
- **FR-4.9** Each finding MUST include: rule ID, severity, message, file and line (when applicable). They MUST appear as Check Run annotations (batched in groups of 50, the API limit) and in the Check Run summary.
- **FR-4.10** Re-run support: the `check_run.rerequested` and `check_suite.rerequested` events MUST trigger a re-evaluation.

### 5.5 Slash Commands (via issue and PR comments)

Maintainers (users with write or admin permission, verified via API) can comment:

- `/repopilot label <name>[, <name>]` : add labels.
- `/repopilot summarize` : regenerate the PR summary.
- `/repopilot recheck` : re-run PR checks.
- `/repopilot digest now` : post the digest immediately.
- `/repopilot help` : list commands.

Commands from users without permission MUST be ignored with a short, polite reply. Unknown commands get the help text.

### 5.6 Digests (Daily and Weekly)

- **FR-6.1** The system MUST generate digests on a per-repo schedule (daily or weekly, time and timezone configurable, default 09:00 `Asia/Kolkata`).
- **FR-6.2** Digest content (for the period):
  - PRs opened, merged, and closed (with counts and titles, linked)
  - Open PRs waiting for review longer than N days ("stale review queue")
  - Issues opened and closed; top labels
  - Stale issues (no activity in N days)
  - Top contributors by merged PRs and reviews
  - Average time-to-first-review and time-to-merge
  - Releases published
  - Failed check runs summary
- **FR-6.3** An optional AI-written highlights paragraph MAY be generated; if the LLM is off, a template sentence is used.
- **FR-6.4** Digests MUST be sent to one or more configured destinations (Slack, Discord, or both).
- **FR-6.5** A digest for the same repo and period MUST be sent only once (idempotency key `repoId + periodStart + periodEnd + destination`).
- **FR-6.6** Digests MUST be stored in the database and viewable in the dashboard.
- **FR-6.7** If no activity occurred, the system MUST skip posting unless `postEmptyDigest` is true.

### 5.7 Notifications (Slack and Discord)

- **FR-7.1** Notifier interface with `send(message)`; implementations for Slack (Block Kit via incoming webhook) and Discord (embeds via webhook).
- **FR-7.2** Real-time alerts (optional, configurable): high-risk PR opened, check failed on `main`, new release, issue labeled `critical`.
- **FR-7.3** The system MUST handle destination rate limits (HTTP 429 with `Retry-After`) and retry with backoff.
- **FR-7.4** Message length MUST respect platform limits (Discord embed description 4096 characters, Slack block text 3000); long content is truncated with a link to the dashboard.
- **FR-7.5** Webhook URLs MUST be stored encrypted (AES-256-GCM, key from environment).

### 5.8 Per-Repository Configuration

- **FR-8.1** Each repo MAY include `.github/repopilot.yml`. The system MUST fetch and validate it (Zod) on install and on each `push` that modifies it. Invalid config MUST fall back to defaults and surface the error in the dashboard (and, if enabled, as a Check Run neutral message).
- **FR-8.2** Dashboard settings and the YAML file: the YAML file takes precedence when present.
- **FR-8.3** Example config:

```yaml
version: 1
labels:
  mode: rules            # rules | ai
  autoCreate: true
  allowed: [bug, enhancement, question, documentation, needs-triage]
  rules:
    - label: bug
      match: "crash|error|exception|fails"
    - label: enhancement
      match: "feature|add support|request"
prSummary:
  enabled: true
  onSynchronize: false
  skipDrafts: true
  maxDiffTokens: 6000
  ignoreAuthors: [dependabot[bot]]
checks:
  titleFormat: { enabled: true, severity: fail }
  prSize: { warnAt: 500, failAt: 1500 }
  linkedIssue: { enabled: true, severity: warn }
  testsChanged: { enabled: true, severity: warn, srcPaths: ["src/"], testPaths: ["test/", ".test."] }
  secretScan: { enabled: true }
  forbiddenFiles: [".env", "*.pem"]
digest:
  frequency: weekly      # daily | weekly
  day: monday
  time: "09:00"
  timezone: Asia/Kolkata
  destinations: [slack, discord]
  postEmpty: false
  staleIssueDays: 30
  stalePrReviewDays: 3
notifications:
  realtime: [high_risk_pr, main_check_failed, release]
```

### 5.9 Admin Dashboard (React)

- **FR-9.1** GitHub OAuth login (via the GitHub App's user authorization). Users see only installations and repos they can access.
- **FR-9.2** Pages:
  1. **Repositories:** list installed repos with status (active, paused).
  2. **Repo detail:** settings form (labeling, checks, digest, destinations), config validation errors, pause and resume toggle.
  3. **Activity log:** recent bot actions (labels applied, summaries posted, checks run) with timestamps and links.
  4. **Digests:** history list and detail view; "Send test digest" button.
  5. **Queue and health (admin only):** queue depth, failed jobs with retry button, last webhook received.
- **FR-9.3** The UI MUST be responsive and have loading, empty, and error states.

### 5.10 REST API (consumed by dashboard)

All routes prefixed `/api`, JSON, authenticated by session cookie (httpOnly, secure, sameSite=lax) or JWT.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/me` | Current user |
| GET | `/api/repos` | List accessible repos |
| GET/PUT | `/api/repos/:id/settings` | Read or update settings |
| POST | `/api/repos/:id/pause` and `/resume` | Pause or resume automation |
| GET | `/api/repos/:id/activity` | Paginated activity log |
| GET | `/api/repos/:id/digests` | Digest history |
| POST | `/api/repos/:id/digests/test` | Send test digest |
| GET | `/api/admin/queues` | Queue stats (admin) |
| POST | `/api/admin/jobs/:id/retry` | Retry failed job (admin) |
| POST | `/webhooks/github` | GitHub webhook receiver |
| GET | `/healthz` and `/readyz` | Liveness and readiness |

List endpoints MUST support pagination (`page`, `limit`, max 100) and return a consistent error shape: `{ "error": { "code": "...", "message": "..." } }`.

## 6. Data Model (MongoDB)

| Collection | Key fields |
| --- | --- |
| `installations` | installationId, accountLogin, accountType, status, createdAt |
| `repositories` | repoId, installationId, fullName, settings (object), configSource, paused, configError |
| `users` | githubId, login, avatarUrl, roles, lastLoginAt |
| `webhookDeliveries` | deliveryId (unique), event, action, repoId, receivedAt, status; TTL index 30 days |
| `activityLogs` | repoId, type, targetType, targetNumber, detail, createdAt |
| `prSummaries` | repoId, prNumber, headSha, commentId, content, tokensUsed, createdAt |
| `issueState` | repoId, issueNumber, labelsApplied, labelsRemovedByHuman, askedForInfo |
| `digests` | repoId, periodStart, periodEnd, frequency, content (structured), sentTo\[\], status, idempotencyKey (unique) |
| `destinations` | repoId, type (slack/discord), encryptedUrl, label, createdAt |
| `llmUsage` | repoId, date, tokensIn, tokensOut, calls |

Add indexes on all lookup fields (`repoId`, `installationId`) and unique indexes where noted.

## 7. Background Jobs

| Queue | Jobs | Retry policy |
| --- | --- | --- |
| `webhook-events` | processIssue, processPullRequest, processComment, processInstallation, processPush | 5 attempts, exponential backoff starting at 5s |
| `checks` | runPrChecks | 3 attempts |
| `digests` | buildDigest, sendDigest | 5 attempts, backoff |
| `notifications` | sendNotification | 5 attempts, honors Retry-After |
| `maintenance` | cleanupOldLogs, refreshInstallationTokens | cron |

- Jobs MUST use deterministic job IDs where idempotency matters.
- Failed jobs after max retries go to a dead-letter state visible in the admin page.
- Workers MUST shut down gracefully on `SIGTERM` (finish active jobs).

## 8. External Interfaces

### 8.1 GitHub App Permissions (minimum)

- Repository: Issues (read/write), Pull requests (read/write), Checks (read/write), Contents (read), Metadata (read), Commit statuses (read).
- Subscribe to events: Issues, Issue comment, Pull request, Pull request review, Check run, Check suite, Push, Release.

### 8.2 LLM Adapter

```ts
interface LlmProvider {
  classifyIssue(input: IssueInput, allowed: string[]): Promise<{ labels: string[]; confidence: number }>;
  summarizePr(input: PrInput): Promise<PrSummary>;
  writeDigestHighlights(stats: DigestStats): Promise<string>;
}
```

- Prompts live in `src/llm/prompts/` as versioned files.
- Responses MUST be validated with Zod; invalid output triggers one retry, then fallback.
- Content from issues and PRs is untrusted: wrap it in delimiters and instruct the model to treat it as data only (prompt-injection defense). Never let model output trigger actions other than selecting from the allowed label list.
- Enforce per-repo daily token caps from `llmUsage`; when exceeded, fall back to non-AI mode.

### 8.3 Environment Variables (`.env.example` MUST include)

```
NODE_ENV=
PORT=
GITHUB_APP_ID=
GITHUB_APP_PRIVATE_KEY=        # PEM, base64 or multiline
GITHUB_WEBHOOK_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
MONGODB_URI=
REDIS_URL=
SESSION_SECRET=
ENCRYPTION_KEY=                # 32 bytes, base64
LLM_ENABLED=true
LLM_PROVIDER=anthropic
LLM_API_KEY=
LLM_MODEL=
LLM_DAILY_TOKEN_CAP=200000
DASHBOARD_URL=
```

## 9. Non-Functional Requirements

### 9.1 Performance

- Webhook response within 2 seconds (p95).
- PR checks complete within 30 seconds for PRs up to 100 files (excluding LLM calls).
- System handles at least 50 webhook events per minute on a free-tier instance.

### 9.2 Reliability

- At-least-once processing with idempotent handlers.
- No data loss if a worker restarts mid-job.
- GitHub API calls MUST retry on 5xx and secondary rate limits (using `Retry-After`), with a max backoff cap.

### 9.3 Security

- Verify all webhook signatures; reject payloads over 5 MB.
- Encrypt secrets at rest; never log tokens, private keys, or webhook URLs.
- Helmet, CORS restricted to `DASHBOARD_URL`, rate limiting on `/api` (for example 100 requests per 15 minutes per IP).
- Input validation on all routes (Zod).
- Dependency audit in CI (`npm audit --audit-level=high`).
- Authorization checks: a user can only access repos for installations they belong to.
- Handle untrusted content safely (XSS-safe rendering in the dashboard, no raw HTML).

### 9.4 Observability

- Structured logs with correlation ID (delivery ID) on every log line.
- `/healthz` (process alive) and `/readyz` (Mongo and Redis reachable).
- Optional: Prometheus-style `/metrics` (webhooks received, jobs succeeded and failed, LLM tokens).

### 9.5 Maintainability and Quality

- TypeScript strict, no `any` without comment.
- At least 70% unit test coverage on services and rules; integration tests for webhook flow.
- README with architecture diagram, setup, and GitHub App creation steps.

### 9.6 Usability

- Bot comments MUST be concise, friendly, and clearly marked as automated, with a link explaining how to configure or disable.
- The bot MUST never spam: one summary comment per PR (edited in place), one info-request comment per issue.

## 10. Error Handling Requirements

- A failure in one repo or job MUST NOT affect others.
- GitHub `404` or `403` on a removed installation: mark installation inactive and stop jobs.
- LLM timeout (default 20s) leads to fallback, never to a failed job.
- Notification failure MUST NOT block other destinations.
- All user-visible errors in the dashboard show a clear message and a retry option where relevant.

## 11. Testing Requirements

| Level | What |
| --- | --- |
| Unit | Rule matching, size labeler, title validator, secret scanner, digest aggregation, markdown builders, config schema |
| Integration | Signed webhook leads to queue, then worker, then mocked GitHub API calls; idempotency (duplicate delivery); slash command permissions |
| E2E (manual script) | Test repo: open issue, open PR, observe label, summary, check run, `/repopilot digest now` |
| Security | Bad signature rejected; secret masking; authorization on API routes |

Provide fixture payloads for each handled webhook event in `test/fixtures/`.

## 12. CI/CD Requirements

**CI (`.github/workflows/ci.yml`)** on PR and push: install with cache, lint, typecheck, test with coverage, build server and dashboard, `npm audit`.

**CD (`.github/workflows/deploy.yml`)** on push to `main`: build Docker image, push to GHCR, trigger deploy to the chosen host (webhook or CLI), run a smoke test against `/readyz`.

**Also:**

- Dependabot config for npm and GitHub Actions.
- The bot MUST be used on its own repository (dogfooding) with `.github/repopilot.yml`.
- Provide `Dockerfile` (multi-stage, non-root user) and `docker-compose.yml` (app, worker, mongo, redis).

## 13. Acceptance Criteria

The project is complete when all of the following are demonstrably true on a test repository:

1. Installing the App on a repo creates a repository record and loads defaults or `.github/repopilot.yml`.
2. Opening an issue titled "App crashes on login" gets the `bug` label within 10 seconds; an unmatched issue gets `needs-triage`.
3. Opening a PR posts exactly one summary comment; pushing new commits updates it (when `onSynchronize` is true) instead of adding another.
4. A PR with a bad title shows a failing `RepoPilot` check with an annotation; fixing the title and re-running makes it pass.
5. A PR adding a fake AWS key fails the secret scan with the value masked.
6. Delivering the same webhook twice causes the action to happen once.
7. A request with an invalid signature returns `401` and enqueues nothing.
8. `/repopilot digest now` posts a correctly formatted digest to Slack and to Discord.
9. The scheduled weekly digest fires at the configured time and is not duplicated after a restart.
10. With `LLM_ENABLED=false`, every feature still works using fallbacks.
11. CI is green, and a merge to `main` auto-deploys and passes the smoke test.
12. README lets a new developer run the system locally in under 15 minutes.

## 14. Implementation Milestones (build in this order)

1. **Foundation:** monorepo, TypeScript, lint, Docker compose, config loader, logger, health endpoints.
2. **GitHub App core:** webhook receiver with signature verification, delivery dedupe, installation auth, installation events.
3. **Queue and workers:** BullMQ setup, retry policy, graceful shutdown, admin queue stats.
4. **Issue labeling:** rules engine, allowed-label enforcement, `needs-triage`, human-removal tracking.
5. **PR checks:** Check Runs API, title, size, linked-issue, tests-changed, secret scan, forbidden files, annotations, re-run.
6. **PR summaries:** diff fetcher and filter, LLM adapter with fallback, upsert comment by marker, size labels.
7. **Slash commands:** permission verification and handlers.
8. **Notifiers:** Slack and Discord, encryption of webhook URLs, rate-limit handling.
9. **Digests:** aggregation queries via GitHub API, templates, scheduler, idempotency, storage.
10. **Per-repo YAML config:** fetch, validate, hot reload on push.
11. **Dashboard and API:** OAuth login, repos, settings, activity, digests, admin page.
12. **Hardening and delivery:** tests to coverage target, CI/CD, deployment, README, dogfooding, acceptance run.

After each milestone: run tests, update `docs/`, commit with a conventional commit message.

## 15. Deliverables

- Source code in the specified structure
- `README.md`, `docs/SETUP.md` (including how to create the GitHub App, with exact permission list), `docs/API.md`, `docs/DECISIONS.md`
- `.env.example`, `Dockerfile`, `docker-compose.yml`
- GitHub Actions workflows
- Test suite with fixtures
- A short `docs/DEMO.md` with a script to demonstrate all acceptance criteria

## 16. Future Enhancements (do NOT build now)

Multi-org SaaS onboarding, Microsoft Teams and email digests, auto-assign reviewers by load balancing, flaky-test detection, GitHub Projects sync, analytics charts, GitHub Marketplace listing.
