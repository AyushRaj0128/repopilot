import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { verifyWebhookSignature, isBotEvent } from '../github/auth.js';
import { WebhookDelivery } from '../models/webhookDelivery.model.js';
import { addJob, QUEUE_NAMES } from '../queues/queueManager.js';
import { getDeliveryLogger } from '../utils/logger.js';

const inMemoryDeliveries = new Set<string>();

export async function handleGitHubWebhook(req: Request, res: Response): Promise<void> {
  const deliveryId = (req.headers['x-github-delivery'] as string) || `del-${Date.now()}`;
  const event = req.headers['x-github-event'] as string;
  const signature = req.headers['x-hub-signature-256'] as string | undefined;

  const logger = getDeliveryLogger(deliveryId, { event });

  // 1. Signature Verification (FR-1.2, 9.3)
  const rawBody = (req as any).rawBody;
  if (!rawBody) {
    logger.warn('Webhook request missing raw body');
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Missing raw payload for signature verification' } });
    return;
  }

  const isValid = verifyWebhookSignature(rawBody, signature);
  if (!isValid) {
    logger.warn('Webhook signature verification failed');
    res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'X-Hub-Signature-256 verification failed' } });
    return;
  }

  const payload = req.body;
  const action = payload.action;
  const repoId = payload.repository?.id;

  // 2. Ignore bot-triggered events (FR-1.5)
  const senderLogin = payload.sender?.login;
  const senderType = payload.sender?.type;
  if (isBotEvent(senderLogin, senderType)) {
    logger.debug({ senderLogin }, 'Ignoring webhook event triggered by bot');
    res.status(200).json({ status: 'ignored', reason: 'bot_event' });
    return;
  }

  // 3. Deduplicate delivery ID (FR-1.3)
  try {
    if (mongoose.connection.readyState === 1) {
      const existing = await WebhookDelivery.findOne({ deliveryId });
      if (existing) {
        logger.info('Duplicate delivery ID ignored');
        res.status(200).json({ status: 'ignored', reason: 'duplicate_delivery' });
        return;
      }

      await WebhookDelivery.create({
        deliveryId,
        event,
        action,
        repoId,
        receivedAt: new Date(),
        status: 'received'
      });
    } else {
      if (inMemoryDeliveries.has(deliveryId)) {
        logger.info('Duplicate delivery ID ignored (in-memory)');
        res.status(200).json({ status: 'ignored', reason: 'duplicate_delivery' });
        return;
      }
      inMemoryDeliveries.add(deliveryId);
    }
  } catch (err) {
    logger.error({ err }, 'Error checking/storing webhook delivery deduplication');
  }

  // 4. Enqueue background work (Principle 1: respond within 2s, enqueue and return 202)
  try {
    await addJob(
      QUEUE_NAMES.WEBHOOK_EVENTS,
      `process-${event}`,
      {
        deliveryId,
        event,
        action,
        payload
      },
      {
        jobId: deliveryId // Deterministic job ID for idempotency (Section 7)
      }
    );

    logger.info({ action, repoId }, 'Webhook received and enqueued successfully');
    res.status(202).json({ status: 'accepted', deliveryId });
  } catch (err) {
    logger.error({ err }, 'Failed to enqueue webhook event');
    res.status(500).json({ error: { code: 'QUEUE_ERROR', message: 'Failed to enqueue event' } });
  }
}
