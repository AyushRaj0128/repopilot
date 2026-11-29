import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';

describe('Health & Liveness Endpoints', () => {
  const app = createApp();

  it('GET /healthz returns 200 with uptime (Section 9.4)', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
  });

  it('GET /readyz returns readiness status', async () => {
    const res = await request(app).get('/readyz');
    expect([200, 503]).toContain(res.status);
    expect(res.body.timestamp).toBeDefined();
  });

  it('returns structured 404 for unknown endpoints (Section 5.10)', async () => {
    const res = await request(app).get('/unknown/route/path');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
