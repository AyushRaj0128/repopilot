# RepoPilot 🚀

> **Production-grade GitHub Workflow Bot** for automated issue triage, PR quality gates, AI-assisted summaries, and scheduled activity digests.

---

## 🛠️ Architecture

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

### Key Design Principles

1. **Sub-2s Webhook Response:** The webhook endpoint verifies HMAC signatures, dedupes deliveries, enqueues to BullMQ, and immediately responds with `202 Accepted`.
2. **Deterministic Background Workers:** All work (labeling, checks, diff summaries, digests) runs in background workers with exponential backoff and idempotency keys.
3. **Graceful Fallbacks:** Works seamlessly with `LLM_ENABLED=false` using heuristic diff analysis and rule matching.
4. **Security by Default:** AES-256-GCM encryption for webhook URLs at rest, constant-time HMAC signature checks, prompt injection isolation, and automated secret scanning with masking.

---

## 📦 Features

- **Automated Issue Labeling:** Rule-based regex classification or LLM categorization into allowed label sets, with `needs-triage` fallback, duplicate detection, and missing repro step prompts.
- **Pull Request Summaries:** Grouped change overview, risk rating, testing notes, and size labeling (`size/XS` to `size/XL`), updated in-place via HTML marker comment.
- **Quality Gates (Checks API):** Conventional Commit title verification, size warnings, linked issue requirement, test file modification enforcement, and secret scanning (AWS keys, private keys, API tokens).
- **Scheduled Digests:** Daily and weekly activity summaries sent to Slack (Block Kit) and Discord (Embeds) with velocity metrics and top contributors.
- **Maintainer Slash Commands:**
  - `/repopilot label <name>[, <name>]`
  - `/repopilot summarize`
  - `/repopilot recheck`
  - `/repopilot digest now`
  - `/repopilot help`
- **React Admin Dashboard:** Full visibility into installed repositories, per-repo YAML/GUI settings, activity logs, digest history, and queue depths.

---

## 📂 Project Structure

```
repopilot/
├── apps/
│   ├── server/           # Express REST API, webhook receiver, workers, rules engine
│   └── dashboard/        # React + Vite + Tailwind CSS dashboard
├── packages/
│   └── shared/           # Zod schemas, TypeScript types, and configuration defaults
├── docs/
│   ├── SETUP.md          # Setup and GitHub App creation guide
│   ├── API.md            # REST API reference
│   ├── DECISIONS.md      # Architectural design decisions
│   └── DEMO.md           # Acceptance criteria verification script
├── .github/
│   ├── workflows/        # CI and deploy automation
│   └── repopilot.yml     # Dogfooding configuration
├── docker-compose.yml    # App, Mongo, and Redis local stack
├── Dockerfile            # Multi-stage production container
└── .env.example          # Environment variables template
```

---

## 🚀 Quickstart

### 1. Install Dependencies & Build

```bash
npm install
npm run build
```

### 2. Configure Environment

```bash
cp .env.example .env
# Fill in your GitHub App credentials and MongoDB/Redis connection URIs
```

### 3. Run Automated Tests

```bash
npm test
```

### 4. Start Development Services

```bash
# Terminal 1: Server
npm run dev:server

# Terminal 2: Dashboard
npm run dev:dashboard
```

Or run everything using Docker Compose:

```bash
docker compose up --build
```

---

## 📜 Documentation

- [Setup & GitHub App Configuration Guide](file:///d:/projectvibe/Repopilot/docs/SETUP.md)
- [REST API Reference](file:///d:/projectvibe/Repopilot/docs/API.md)
- [Architectural Decisions](file:///d:/projectvibe/Repopilot/docs/DECISIONS.md)
- [Acceptance Criteria Verification Script](file:///d:/projectvibe/Repopilot/docs/DEMO.md)
