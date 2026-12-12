import { Worker, Job } from 'bullmq';
import { QUEUE_NAMES, getRedisClient, registerInMemoryHandler } from '../queues/queueManager.js';
import { generateAndSendDigest } from '../digest/digestService.js';
import { rootLogger } from '../utils/logger.js';

export async function processDigestJob(data: any): Promise<void> {
  const { repoId, forceSend, frequency } = data;
  rootLogger.info({ repoId, frequency }, 'Processing digest job');
  await generateAndSendDigest(repoId, { forceSend, frequency });
}

registerInMemoryHandler('digest-job', processDigestJob);

let digestWorkerInstance: Worker | null = null;

export function startDigestWorker(): Worker | null {
  try {
    const connection = getRedisClient();
    digestWorkerInstance = new Worker(
      QUEUE_NAMES.DIGESTS,
      async (job: Job) => {
        await processDigestJob(job.data);
      },
      {
        connection: connection as any,
        concurrency: 2
      }
    );

    return digestWorkerInstance;
  } catch (err) {
    rootLogger.warn({ err }, 'Failed to start BullMQ digest worker');
    return null;
  }
}
