# RepoPilot REST API Reference

All application endpoints are served under the `/api` prefix and return JSON formatted data.

Standard error responses follow this contract:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable description",
    "details": {}
  }
}
```

---

## Health & System Status

### `GET /healthz`
Liveness check verifying process state.
- **Response:** `200 OK`
```json
{
  "status": "ok",
  "uptime": 124.5,
  "timestamp": "2026-11-29T22:30:00.000Z"
}
```

### `GET /readyz`
Readiness check verifying database and Redis connections.
- **Response:** `200 OK` or `503 Service Unavailable`
```json
{
  "status": "ready",
  "mongo": "connected",
  "redis": "connected",
  "timestamp": "2026-11-29T22:30:00.000Z"
}
```

---

## Webhook Endpoint

### `POST /webhooks/github`
GitHub Webhook receiver.
- **Headers Required:**
  - `X-GitHub-Delivery`: Unique UUID for delivery deduplication
  - `X-GitHub-Event`: Event name (e.g., `issues`, `pull_request`)
  - `X-Hub-Signature-256`: HMAC SHA-256 signature
- **Response:** `202 Accepted`
```json
{
  "status": "accepted",
  "deliveryId": "720c6440-f739-11ea-8004-976722881cf7"
}
```

---

## Repositories & Configuration

### `GET /api/repos`
Lists installed repositories.
- **Query Parameters:**
  - `page` (default: 1)
  - `limit` (default: 20, max: 100)
- **Response:**
```json
{
  "data": [...],
  "total": 5,
  "page": 1,
  "limit": 20,
  "totalPages": 1
}
```

### `GET /api/repos/:id/settings`
Retrieves repository settings.

### `PUT /api/repos/:id/settings`
Updates repository settings from the dashboard. Payload must validate against the RepoPilot Zod schema.

### `POST /api/repos/:id/pause`
Pauses automated bot actions for the specified repository.

### `POST /api/repos/:id/resume`
Resumes automated bot actions for the specified repository.

---

## Activity & Digests

### `GET /api/repos/:id/activity`
Returns paginated logs of bot actions (labels applied, PR summaries, check runs).

### `GET /api/repos/:id/digests`
Returns digest generation and dispatch history.

### `POST /api/repos/:id/digests/test`
Manually triggers an on-demand digest generation and delivery to Slack/Discord.

---

## Admin Endpoints

### `GET /api/admin/queues`
Returns BullMQ queue statistics (active, waiting, completed, failed).

### `POST /api/admin/jobs/:id/retry`
Retries a failed background job from dead-letter state.
