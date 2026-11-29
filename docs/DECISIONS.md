# Architecture & Design Decisions (RepoPilot)

This document records key design decisions, tradeoffs, and architectural choices made during the implementation of RepoPilot.

## Decision 1: Monorepo Architecture with npm Workspaces
- **Decision:** Use npm workspaces (`apps/server`, `apps/dashboard`, `packages/shared`).
- **Rationale:** npm is natively available with Node.js 20/22 without requiring global pnpm or yarn installation, providing seamless CI/CD and developer onboarding with `npm install` and `npm run build`.

## Decision 2: MongoDB Models & In-Memory Fallback for Tests
- **Decision:** Use Mongoose models with strict validation and indexes as specified in Section 6. For unit and integration tests, use Vitest with mocked databases/in-memory abstractions or `mongodb-memory-server` to keep tests deterministic and self-contained.

## Decision 3: BullMQ & Redis In-Memory / Mock Option
- **Decision:** In development/testing environments without Redis, support an in-memory queue or mock queue adapter so the server can run and pass automated unit/integration tests without hard dependency on an external Redis instance.

## Decision 4: LLM Adapter Architecture
- **Decision:** Provider-agnostic interface (`LlmProvider`) with an Anthropic provider implementation as default, and a mock/fallback provider when `LLM_ENABLED=false` or when keys are absent. All model inputs are wrapped in anti-injection delimiters and validated strictly with Zod schemas.
