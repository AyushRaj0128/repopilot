import { Queue, QueueOptions, JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { rootLogger } from '../utils/logger.js';

export const QUEUE_NAMES = {
  WEBHOOK_EVENTS: 'webhook-events',
  CHECKS: 'checks',
  DIGESTS: 'digests',
  NOTIFICATIONS: 'notifications',
  MAINTENANCE: 'maintenance'
} as const;

export type QueueName = typeof QUEUE_NAMES[keyof typeof QUEUE_NAMES];

export interface EnqueueJobOptions {
  jobId?: string;
  delay?: number;
  priority?: number;
  attempts?: number;
  backoffDelay?: number;
}

let redisClient: Redis | null = null;
const queues = new Map<QueueName, Queue>();
let isRedisAvailable = false;

// In-memory fallback handlers for tests or when Redis is not running
type InMemoryHandler = (data: unknown) => Promise<unknown>;
const inMemoryHandlers = new Map<string, InMemoryHandler>();

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy(times: number) {
        if (times > 3 && env.NODE_ENV === 'test') {
          return null; // Don't hang tests if Redis is down
        }
        return Math.min(times * 500, 3000);
      }
    });

    redisClient.on('connect', () => {
      isRedisAvailable = true;
      rootLogger.info('Connected to Redis');
    });

    redisClient.on('error', (err: Error) => {
      isRedisAvailable = false;
      rootLogger.warn({ err: err.message }, 'Redis connection warning (operating in fallback mode if needed)');
    });
  }
  return redisClient;
}

export function registerInMemoryHandler(jobName: string, handler: InMemoryHandler) {
  inMemoryHandlers.set(jobName, handler);
}

export function getQueue(queueName: QueueName): Queue | null {
  if (queues.has(queueName)) {
    return queues.get(queueName)!;
  }

  try {
    const connection = getRedisClient();
    const options: QueueOptions = {
      connection: connection as any,
      defaultJobOptions: {
        attempts: queueName === QUEUE_NAMES.CHECKS ? 3 : 5,
        backoff: {
          type: 'exponential',
          delay: 5000
        },
        removeOnComplete: 100,
        removeOnFail: false
      }
    };

    const queue = new Queue(queueName, options);
    queues.set(queueName, queue);
    return queue;
  } catch (error) {
    rootLogger.warn({ err: error, queueName }, 'Failed to initialize BullMQ queue, falling back to in-memory');
    return null;
  }
}

export async function addJob(
  queueName: QueueName,
  jobName: string,
  data: unknown,
  opts?: EnqueueJobOptions
): Promise<string> {
  const jobId = opts?.jobId || `${jobName}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const queue = getQueue(queueName);

  if (queue && isRedisAvailable) {
    try {
      const bullOpts: JobsOptions = {
        jobId,
        delay: opts?.delay,
        priority: opts?.priority,
        attempts: opts?.attempts ?? (queueName === QUEUE_NAMES.CHECKS ? 3 : 5),
        backoff: {
          type: 'exponential',
          delay: opts?.backoffDelay ?? 5000
        }
      };

      const job = await queue.add(jobName, data, bullOpts);
      return job.id || jobId;
    } catch (err) {
      rootLogger.warn({ err, jobName, queueName }, 'Error adding job to BullMQ, executing fallback');
    }
  }

  // Fallback direct / in-memory execution
  const handler = inMemoryHandlers.get(jobName);
  if (handler) {
    // Execute asynchronously to emulate background worker
    setTimeout(async () => {
      try {
        await handler(data);
      } catch (handlerErr) {
        rootLogger.error({ err: handlerErr, jobName }, 'In-memory job execution failed');
      }
    }, opts?.delay || 10);
  } else {
    rootLogger.debug({ jobName, queueName }, 'No immediate in-memory handler registered for job');
  }

  return jobId;
}

export async function getQueueStats(queueName: QueueName) {
  const queue = getQueue(queueName);
  if (!queue || !isRedisAvailable) {
    return {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      paused: false
    };
  }

  const [waiting, active, completed, failed, delayed, isPaused] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount(),
    queue.isPaused()
  ]);

  return {
    waiting,
    active,
    completed,
    failed,
    delayed,
    paused: isPaused
  };
}

export async function getAllQueuesStats() {
  const result: Record<string, any> = {};
  for (const name of Object.values(QUEUE_NAMES)) {
    result[name] = await getQueueStats(name);
  }
  return result;
}

export async function retryFailedJob(queueName: QueueName, jobId: string): Promise<boolean> {
  const queue = getQueue(queueName);
  if (!queue || !isRedisAvailable) return false;

  const job = await queue.getJob(jobId);
  if (job) {
    await job.retry();
    return true;
  }
  return false;
}

export async function closeQueues(): Promise<void> {
  for (const [name, queue] of queues.entries()) {
    try {
      await queue.close();
    } catch (err) {
      rootLogger.warn({ err, name }, 'Error closing queue');
    }
  }
  queues.clear();

  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      // ignore
    }
    redisClient = null;
    isRedisAvailable = false;
  }
}
