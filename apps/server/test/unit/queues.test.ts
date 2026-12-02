import { describe, it, expect } from 'vitest';
import {
  QUEUE_NAMES,
  addJob,
  registerInMemoryHandler,
  getAllQueuesStats
} from '../../src/queues/queueManager.js';

describe('Queue Manager & Worker Infrastructure', () => {
  it('defines all five required BullMQ queues (Section 7)', () => {
    expect(Object.values(QUEUE_NAMES)).toEqual([
      'webhook-events',
      'checks',
      'digests',
      'notifications',
      'maintenance'
    ]);
  });

  it('executes registered in-memory handler with deterministic job ID when Redis is unavailable', async () => {
    let processedPayload: unknown = null;

    registerInMemoryHandler('test-job-event', async (data) => {
      processedPayload = data;
    });

    const jobId = await addJob(
      QUEUE_NAMES.WEBHOOK_EVENTS,
      'test-job-event',
      { deliveryId: 'del-123', action: 'opened' },
      { jobId: 'del-123', delay: 5 }
    );

    expect(jobId).toBe('del-123');

    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(processedPayload).toEqual({ deliveryId: 'del-123', action: 'opened' });
  });

  it('returns queue stats structure across all queues', async () => {
    const stats = await getAllQueuesStats();
    expect(stats[QUEUE_NAMES.WEBHOOK_EVENTS]).toEqual({
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      paused: false
    });
  });
});
