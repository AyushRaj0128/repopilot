# RepoPilot Setup & Installation Guide

This guide walks through configuring RepoPilot locally or in production in under 15 minutes.

---

## 1. Prerequisites

- **Node.js:** v20.x or v22.x LTS
- **Redis:** Local instance or free-tier Upstash Redis
- **MongoDB:** Local instance or free-tier MongoDB Atlas cluster

---

## 2. GitHub App Setup

1. In GitHub, navigate to **Settings** > **Developer Settings** > **GitHub Apps** > **New GitHub App**.
2. Fill in the App settings:
   - **GitHub App name:** `RepoPilot (Your Name)`
   - **Homepage URL:** Your dashboard or repo URL
   - **Webhook URL:** `https://<your-host>/webhooks/github` (or Smee.io URL for local development)
   - **Webhook secret:** A secure string (set this to `GITHUB_WEBHOOK_SECRET`)
3. **Repository Permissions**:
   - **Issues:** Read & write
   - **Pull requests:** Read & write
   - **Checks:** Read & write
   - **Contents:** Read-only
   - **Metadata:** Read-only
   - **Commit statuses:** Read-only
4. **Subscribe to Events**:
   - `Issues`
   - `Issue comment`
   - `Pull request`
   - `Pull request review`
   - `Check run`
   - `Check suite`
   - `Push`
   - `Release`
5. Generate and download a **Private Key** (PEM format).
6. Note down:
   - **App ID**
   - **Client ID**
   - **Client Secret**

---

## 3. Environment Variables Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set the required values:

```ini
PORT=3000
GITHUB_APP_ID=123456
GITHUB_APP_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
GITHUB_WEBHOOK_SECRET=your_webhook_secret
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
MONGODB_URI=mongodb://localhost:27017/repopilot
REDIS_URL=redis://localhost:6379
SESSION_SECRET=a_random_32_character_string_for_session
ENCRYPTION_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=
LLM_ENABLED=false
DASHBOARD_URL=http://localhost:5173
```

---

## 4. Running Locally

### Option A: Direct Node.js / npm

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Build packages:**
   ```bash
   npm run build
   ```

3. **Start the server:**
   ```bash
   npm run dev:server
   ```

4. **Start the React dashboard:**
   ```bash
   npm run dev:dashboard
   ```

### Option B: Docker Compose

```bash
docker compose up --build
```
