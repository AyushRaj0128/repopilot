import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';

describe('Webhook Receiver Integration', () => {
  const app = createApp();
  const secret = env.GITHUB_WEBHOOK_SECRET;

  function signPayload(payloadStr: string): string {
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(payloadStr);
    return `sha256=${hmac.digest('hex')}`;
  }

  it('rejects requests with invalid signature with 401 (Acceptance Criterion 7)', async () => {
    const payload = JSON.stringify({ action: 'opened', issue: { number: 1 } });
    const res = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', 'test-del-1')
      .set('X-GitHub-Event', 'issues')
      .set('X-Hub-Signature-256', 'sha256=invalidhexsignature')
      .send(payload);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('rejects requests missing signature header with 401', async () => {
    const payload = JSON.stringify({ action: 'opened' });
    const res = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', 'test-del-2')
      .set('X-GitHub-Event', 'issues')
      .send(payload);

    expect(res.status).toBe(401);
  });

  it('accepts signed webhook within 2s and returns 202 (Principle 1 & FR-1.2)', async () => {
    const payloadObj = {
      action: 'opened',
      issue: { number: 42, title: 'App crashes on login' },
      repository: { id: 123456, full_name: 'test/repo' },
      sender: { login: 'dev', type: 'User' }
    };
    const payloadStr = JSON.stringify(payloadObj);
    const signature = signPayload(payloadStr);

    const start = Date.now();
    const res = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', 'valid-del-unique-1')
      .set('X-GitHub-Event', 'issues')
      .set('X-Hub-Signature-256', signature)
      .send(payloadStr);

    const duration = Date.now() - start;
    expect(duration).toBeLessThan(2000); // Must respond in under 2 seconds
    expect(res.status).toBe(202);
    expect(res.body.status).toBe('accepted');
    expect(res.body.deliveryId).toBe('valid-del-unique-1');
  });

  it('ignores duplicate delivery IDs (Acceptance Criterion 6 & FR-1.3)', async () => {
    const deliveryId = `dup-del-${Date.now()}`;
    const payloadObj = {
      action: 'opened',
      issue: { number: 99, title: 'Test issue' },
      repository: { id: 123456 },
      sender: { login: 'dev', type: 'User' }
    };
    const payloadStr = JSON.stringify(payloadObj);
    const signature = signPayload(payloadStr);

    // First delivery
    const res1 = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', deliveryId)
      .set('X-GitHub-Event', 'issues')
      .set('X-Hub-Signature-256', signature)
      .send(payloadStr);

    expect(res1.status).toBe(202);

    // Duplicate delivery
    const res2 = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', deliveryId)
      .set('X-GitHub-Event', 'issues')
      .set('X-Hub-Signature-256', signature)
      .send(payloadStr);

    expect(res2.status).toBe(200);
    expect(res2.body.status).toBe('ignored');
    expect(res2.body.reason).toBe('duplicate_delivery');
  });

  it('ignores events triggered by bot senders to prevent infinite loops (FR-1.5)', async () => {
    const payloadObj = {
      action: 'opened',
      issue: { number: 100 },
      repository: { id: 123456 },
      sender: { login: 'repopilot[bot]', type: 'Bot' }
    };
    const payloadStr = JSON.stringify(payloadObj);
    const signature = signPayload(payloadStr);

    const res = await request(app)
      .post('/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Delivery', `bot-del-${Date.now()}`)
      .set('X-GitHub-Event', 'issues')
      .set('X-Hub-Signature-256', signature)
      .send(payloadStr);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ignored');
    expect(res.body.reason).toBe('bot_event');
  });
});
