import { Worker, Job } from 'bullmq';
import mongoose from 'mongoose';
import { DEFAULT_CONFIG } from '@repopilot/shared';
import { QUEUE_NAMES, getRedisClient, registerInMemoryHandler } from '../queues/queueManager.js';
import { Repository } from '../models/repository.model.js';
import { Installation } from '../models/installation.model.js';
import { WebhookDelivery } from '../models/webhookDelivery.model.js';
import { ActivityLog } from '../models/activityLog.model.js';
import { rootLogger, getDeliveryLogger } from '../utils/logger.js';

export async function processWebhookJob(data: any): Promise<void> {
  const { deliveryId, event, action, payload } = data;
  const logger = getDeliveryLogger(deliveryId, { event, action });

  const isMongoConnected = mongoose.connection.readyState === 1;

  try {
    switch (event) {
      case 'installation': {
        const instId = payload.installation?.id;
        const accountLogin = payload.installation?.account?.login || 'unknown';
        const accountType = payload.installation?.account?.type || 'User';

        if (!isMongoConnected) {
          logger.debug({ instId }, 'MongoDB disconnected; skipping persistence for installation event');
          break;
        }

        if (action === 'created') {
          await Installation.findOneAndUpdate(
            { installationId: instId },
            {
              installationId: instId,
              accountLogin,
              accountType,
              status: 'active'
            },
            { upsert: true, new: true }
          );

          if (payload.repositories) {
            for (const r of payload.repositories) {
              await Repository.findOneAndUpdate(
                { repoId: r.id },
                {
                  repoId: r.id,
                  installationId: instId,
                  fullName: r.full_name,
                  settings: DEFAULT_CONFIG,
                  configSource: 'default',
                  configError: null
                },
                { upsert: true }
              );
            }
          }
        } else if (action === 'deleted') {
          await Installation.findOneAndUpdate({ installationId: instId }, { status: 'deleted' });
        }
        break;
      }

      case 'installation_repositories': {
        const instId = payload.installation?.id;
        if (!isMongoConnected) break;

        if (action === 'added' && payload.repositories_added) {
          for (const r of payload.repositories_added) {
            await Repository.findOneAndUpdate(
              { repoId: r.id },
              {
                repoId: r.id,
                installationId: instId,
                fullName: r.full_name,
                settings: DEFAULT_CONFIG,
                configSource: 'default',
                configError: null
              },
              { upsert: true }
            );

            await ActivityLog.create({
              repoId: r.id,
              type: 'config_updated',
              targetType: 'repository',
              detail: { action: 'repository_added', installationId: instId }
            });
          }
        } else if (action === 'removed' && payload.repositories_removed) {
          for (const r of payload.repositories_removed) {
            await Repository.deleteOne({ repoId: r.id });
          }
        }
        break;
      }

      default:
        logger.debug({ event, action }, 'Webhook event queued and acknowledged by worker');
        break;
    }

    if (isMongoConnected) {
      await WebhookDelivery.findOneAndUpdate({ deliveryId }, { status: 'processed' });
    }
  } catch (err: any) {
    logger.error({ err }, 'Error processing webhook event');
    if (isMongoConnected) {
      await WebhookDelivery.findOneAndUpdate(
        { deliveryId },
        { status: 'failed', error: err.message }
      );
    }
    throw err;
  }
}

// Register for fallback in-memory execution during tests or when Redis is absent
for (const ev of [
  'process-issues',
  'process-pull_request',
  'process-issue_comment',
  'process-installation',
  'process-installation_repositories',
  'process-push',
  'process-release',
  'process-check_run',
  'process-check_suite'
]) {
  registerInMemoryHandler(ev, processWebhookJob);
}

let webhookWorkerInstance: Worker | null = null;

export function startWebhookWorker(): Worker | null {
  try {
    const connection = getRedisClient();
    webhookWorkerInstance = new Worker(
      QUEUE_NAMES.WEBHOOK_EVENTS,
      async (job: Job) => {
        await processWebhookJob(job.data);
      },
      {
        connection: connection as any,
        concurrency: 5
      }
    );

    webhookWorkerInstance.on('completed', (job) => {
      rootLogger.debug({ jobId: job.id }, 'Webhook job completed');
    });

    webhookWorkerInstance.on('failed', (job, err) => {
      rootLogger.error({ jobId: job?.id, err }, 'Webhook job failed');
    });

    return webhookWorkerInstance;
  } catch (err) {
    rootLogger.warn({ err }, 'Failed to start BullMQ webhook worker (fallback active)');
    return null;
  }
}
