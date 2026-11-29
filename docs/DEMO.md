# RepoPilot Acceptance Criteria & Demo Script

This script details how to verify each of the 12 acceptance criteria specified in Section 13 of the SRS.

---

### 1. Installation on a repository
- **Action:** Install RepoPilot GitHub App on a test repository.
- **Verification:** The `Repository` record is automatically created in MongoDB, and RepoPilot fetches `.github/repopilot.yml` (or applies `DEFAULT_CONFIG`).
- **Dashboard:** Appears under the "Repositories" tab.

### 2. Auto-labeling on Issues
- **Action:** Open an issue titled `"App crashes on login"`.
- **Verification:** The bot applies the `bug` label.
- **Action:** Open an issue titled `"Arbitrary text without rule match"`.
- **Verification:** The bot applies `needs-triage`.

### 3. Pull Request Summarization
- **Action:** Open a Pull Request with several changed files.
- **Verification:** The bot generates a single summary comment with the `<!-- repopilot:summary -->` hidden marker.
- **Action:** Push a new commit to the branch.
- **Verification:** The bot edits the existing summary comment in place without adding duplicates.

### 4. PR Quality Gates (Check Runs)
- **Action:** Open a PR titled `"bad commit title"`.
- **Verification:** Check Run `RepoPilot` fails with an annotation pointing out Conventional Commit non-compliance.
- **Action:** Rename PR title to `"feat(auth): support user login"`.
- **Verification:** Check Run re-evaluates and passes.

### 5. Secret Scanner & Masking
- **Action:** Open a PR that adds a line with a fake AWS key (e.g., `AKIAIOSFODNN7EXAMPLE`).
- **Verification:** Check Run fails. Finding displays the masked string `AKIA****************` and never leaks the secret.

### 6. Delivery Deduplication
- **Action:** Re-send a webhook payload with an identical `X-GitHub-Delivery` header.
- **Verification:** Endpoint returns `200` with `status: ignored, reason: duplicate_delivery`.

### 7. Signature Verification
- **Action:** Send a POST request to `/webhooks/github` with an invalid `X-Hub-Signature-256`.
- **Verification:** Returns `401 Unauthorized`.

### 8. Slash Command Digest
- **Action:** Comment `/repopilot digest now` on an issue or PR.
- **Verification:** Verifies caller has write permissions and immediately dispatches the activity digest to Slack and Discord.

### 9. Scheduled Digests
- **Action:** Check scheduled BullMQ repeatable jobs.
- **Verification:** Digest fires at configured time and records an idempotency key preventing duplicates.

### 10. Fallback Operation without LLM
- **Action:** Set `LLM_ENABLED=false`.
- **Verification:** PR summarizer, issue classification, and digest highlights all generate structured content using rules and heuristics.

### 11. Automated Test Suite & CI/CD
- **Action:** Run `npm test`.
- **Verification:** All unit and integration test suites pass with 100% green status.

### 12. Local Developer Onboarding
- **Action:** Follow `docs/SETUP.md`.
- **Verification:** System boots in under 15 minutes.
