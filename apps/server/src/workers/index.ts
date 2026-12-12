import { Worker } from 'bullmq';
import { startWebhookWorker } from './webhookWorker.js';
import { startDigestWorker } from './digestWorker.js';
import { rootLogger } from '../utils/logger.js';
import { closeQueues } from '../queues/queueManager.js';

const activeWorkers: Worker[] = [];

export function startAllWorkers(): void {
  const webhookWorker = startWebhookWorker();
  if (webhookWorker) activeWorkers.push(webhookWorker);

  const digestWorker = startDigestWorker();
  if (digestWorker) activeWorkers.push(digestWorker);

  rootLogger.info({ workerCount: activeWorkers.length }, 'Worker processes initialized');
}

export async function stopAllWorkers(): Promise<void> {
  rootLogger.info('Stopping all background workers gracefully...');
  for (const worker of activeWorkers) {
    try {
      await worker.close();
    } catch (err) {
      rootLogger.warn({ err }, 'Error closing worker');
    }
  }
  activeWorkers.length = 0;
  await closeQueues();
  rootLogger.info('All workers and queues closed successfully');
}
