# RepoPilot 10-Day Daily Push Schedule 🗓️

This guide breaks down the repository into **10 progressive daily releases**. Each day adds a fully functional layer, keeps tests green, and provides an incremental commit message and pull request description.

---

## 📅 Schedule Overview

| Day | Theme | Key Additions | Verification |
|---|---|---|---|
| **Day 1** | Foundation & Monorepo | Monorepo workspaces, shared types, config schemas, Express skeleton, health checks | `npm test` passes config & health |
| **Day 2** | Webhooks & Signature Security | HMAC SHA-256 constant-time verification, 5MB payload limit, sub-2s response, deduplication | `test/integration/webhooks.test.ts` |
| **Day 3** | Queue & Worker Infrastructure | BullMQ queue manager, retry backoff, graceful shutdown, Mongoose models | Queues & workers initialize |
| **Day 4** | Automated Issue Triage | Regex rules engine, allowed-list enforcement, duplicate detection, human-removal memory | `test/unit/rules.test.ts` |
| **Day 5** | PR Checks & Secret Scanner | Conventional commits check, PR sizing, linked issues, secret scanning with masking | `test/unit/prChecks.test.ts` |
| **Day 6** | PR Summarization & Size Labels | Diff token budgeting, excluded files filter, size labeling (`size/XS` to `size/XL`) | Size labeler & summary tests |
| **Day 7** | LLM Adapter & Fallback Engine | Anthropic Claude adapter, prompt injection isolation, daily token caps, rule fallback | Fallback & prompt tests |
| **Day 8** | Slash Commands & Notifiers | `/repopilot` commands, AES-256-GCM encryption, Slack Block Kit & Discord embeds | `test/unit/encryption.test.ts` |
| **Day 9** | Scheduled Digests & YAML Config | Aggregation engine, repeatable BullMQ cron schedules, idempotency keys, hot-reload | `test/unit/digest.test.ts` |
| **Day 10** | React Dashboard & Production CI/CD | Full Vite dashboard, REST API, Docker Compose, GitHub Actions, complete documentation | Full `npm run build && npm test` |

---

## 🚀 Daily Details & Commit Commands

### Day 1: Foundation & Monorepo Setup
- **Goal:** Set up npm workspaces, shared types, config schema, Express server foundation, and health endpoints.
- **Commit Message:** `feat(core): initialize monorepo, shared schemas and health endpoints (Day 1/10)`
- **Key Files:**
  - `package.json`, `.gitignore`, `.env.example`, `Dockerfile`, `docker-compose.yml`
  - `packages/shared/` (`config.ts`, `types.ts`, `index.ts`)
  - `apps/server/src/config/env.ts`, `src/utils/logger.ts`, `src/routes/health.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-01-foundation
  git push -u origin day-01-foundation
  ```

---

### Day 2: GitHub App Core & Webhook Receiver
- **Goal:** GitHub App authentication, HMAC SHA-256 signature verification, delivery deduplication, and sub-2-second 202 response.
- **Commit Message:** `feat(webhooks): implement secure webhook receiver with signature verification and deduplication (Day 2/10)`
- **Key Files:**
  - `apps/server/src/github/auth.ts`
  - `apps/server/src/webhooks/webhookHandler.ts`
  - `apps/server/src/models/webhookDelivery.model.ts`
  - `apps/server/test/fixtures/`, `apps/server/test/integration/webhooks.test.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-02-webhooks
  git push -u origin day-02-webhooks
  ```

---

### Day 3: Background Queues & Worker Architecture
- **Goal:** BullMQ queue manager with Redis and in-memory test fallback, retry policies, and Mongoose base models.
- **Commit Message:** `feat(queues): add BullMQ queue manager and background worker architecture (Day 3/10)`
- **Key Files:**
  - `apps/server/src/queues/queueManager.ts`
  - `apps/server/src/workers/index.ts`, `src/workers/webhookWorker.ts`
  - `apps/server/src/models/` (`installation.model.ts`, `repository.model.ts`, `activityLog.model.ts`)
- **Daily Command:**
  ```bash
  git checkout -b day-03-queues-workers
  git push -u origin day-03-queues-workers
  ```

---

### Day 4: Automated Issue Triage & Duplicate Detection
- **Goal:** Rule matching engine, allowed label enforcement, duplicate detection, and tracking human-removed labels.
- **Commit Message:** `feat(triage): implement issue rules engine, duplicate detection and triage fallbacks (Day 4/10)`
- **Key Files:**
  - `apps/server/src/rules/issueRules.ts`
  - `apps/server/src/models/issueState.model.ts`
  - `apps/server/test/unit/rules.test.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-04-issue-triage
  git push -u origin day-04-issue-triage
  ```

---

### Day 5: PR Quality Gates (Check Runs) & Secret Scanner
- **Goal:** Conventional commit checking, PR size thresholds, linked issues, forbidden files, and secret detection with masking.
- **Commit Message:** `feat(checks): implement PR quality gates, GitHub Check Runs and secret scanner (Day 5/10)`
- **Key Files:**
  - `apps/server/src/rules/prChecks.ts`
  - `apps/server/src/github/checkRunService.ts`
  - `apps/server/test/unit/prChecks.test.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-05-pr-checks
  git push -u origin day-05-pr-checks
  ```

---

### Day 6: PR Summarization, Diff Filtering & Size Labels
- **Goal:** PR diff fetcher, ignored files filtering, in-place summary comment upserting, and size labels (`size/XS` - `size/XL`).
- **Commit Message:** `feat(summaries): add diff analysis, size labeler and comment upserting (Day 6/10)`
- **Key Files:**
  - `apps/server/src/rules/sizeLabeler.ts`
  - `apps/server/src/github/githubService.ts`
  - `apps/server/src/models/prSummary.model.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-06-pr-summaries
  git push -u origin day-06-pr-summaries
  ```

---

### Day 7: LLM Adapter & Provider Abstraction
- **Goal:** Provider-agnostic LLM interface, Anthropic Claude implementation, prompt templates, fallback heuristic provider, and daily token budget tracking.
- **Commit Message:** `feat(llm): implement LLM provider adapter, prompt templates and token caps (Day 7/10)`
- **Key Files:**
  - `apps/server/src/llm/` (`types.ts`, `anthropicProvider.ts`, `fallbackProvider.ts`, `llmManager.ts`)
  - `apps/server/src/llm/prompts/`
  - `apps/server/src/models/llmUsage.model.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-07-llm-adapter
  git push -u origin day-07-llm-adapter
  ```

---

### Day 8: Maintainer Slash Commands & Notifiers
- **Goal:** Slash command parser (`/repopilot`), permission verification, AES-256-GCM webhook encryption, Slack & Discord dispatchers.
- **Commit Message:** `feat(notifiers): add slash commands, encrypted webhook URLs, Slack and Discord notifiers (Day 8/10)`
- **Key Files:**
  - `apps/server/src/github/slashCommands.ts`
  - `apps/server/src/utils/encryption.ts`
  - `apps/server/src/notifiers/` (`slackNotifier.ts`, `discordNotifier.ts`, `notifierService.ts`)
  - `apps/server/src/models/destination.model.ts`
  - `apps/server/test/unit/encryption.test.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-08-slash-commands-notifiers
  git push -u origin day-08-slash-commands-notifiers
  ```

---

### Day 9: Scheduled Activity Digests & Per-Repo YAML Config
- **Goal:** Activity aggregation, weekly/daily cron schedules in BullMQ, idempotency keys, and `.github/repopilot.yml` hot-reloading on push.
- **Commit Message:** `feat(digests): implement scheduled activity digests and repopilot.yml loader (Day 9/10)`
- **Key Files:**
  - `apps/server/src/digest/` (`digestCollector.ts`, `digestFormatter.ts`, `digestService.ts`, `digestScheduler.ts`)
  - `apps/server/src/workers/digestWorker.ts`
  - `apps/server/src/models/digest.model.ts`
  - `.github/repopilot.yml`
  - `apps/server/test/unit/digest.test.ts`
- **Daily Command:**
  ```bash
  git checkout -b day-09-digests-config
  git push -u origin day-09-digests-config
  ```

---

### Day 10: React Dashboard, CI/CD & Final Delivery
- **Goal:** Full React + Vite dashboard, REST API endpoints, Docker Compose stack, GitHub Actions workflows, and complete documentation.
- **Commit Message:** `feat(release): complete React admin dashboard, REST API, CI/CD workflows and docs (Day 10/10)`
- **Key Files:**
  - `apps/dashboard/` (Vite, React, Tailwind CSS UI)
  - `apps/server/src/routes/api.ts`, `src/routes/auth.ts`, `src/routes/authMiddleware.ts`
  - `.github/workflows/` (`ci.yml`, `deploy.yml`, `dependabot.yml`)
  - `README.md`, `docs/SETUP.md`, `docs/API.md`, `docs/DECISIONS.md`, `docs/DEMO.md`
- **Daily Command:**
  ```bash
  git checkout -b day-10-dashboard-and-release
  git push -u origin day-10-dashboard-and-release
  git checkout master
  git push origin master
  ```
