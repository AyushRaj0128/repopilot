import { Repository } from '../models/repository.model.js';
import { getQueue, QUEUE_NAMES } from '../queues/queueManager.js';
import { rootLogger } from '../utils/logger.js';

const DAY_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6
};

export function buildCronExpression(
  frequency: 'daily' | 'weekly',
  timeStr: string,
  dayName: string
): string {
  const [hourStr, minuteStr] = timeStr.split(':');
  const minute = parseInt(minuteStr || '0', 10);
  const hour = parseInt(hourStr || '9', 10);

  if (frequency === 'daily') {
    return `${minute} ${hour} * * *`;
  } else {
    const dayOfWeek = DAY_MAP[dayName.toLowerCase()] ?? 1;
    return `${minute} ${hour} * * ${dayOfWeek}`;
  }
}

export async function scheduleRepoDigest(repoId: number): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.DIGESTS);
  if (!queue) return;

  try {
    const repo = await Repository.findOne({ repoId });
    if (!repo || repo.paused) return;

    const digestConfig = repo.settings.digest;
    const cron = buildCronExpression(
      digestConfig.frequency,
      digestConfig.time,
      digestConfig.day
    );

    const jobName = `scheduled-digest-${repoId}`;

    // Remove existing repeatable jobs for this repo first
    const repeatableJobs = await queue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.name === jobName) {
        await queue.removeRepeatableByKey(job.key);
      }
    }

    // Add new repeatable job
    await queue.add(
      jobName,
      { repoId },
      {
        repeat: {
          pattern: cron,
          tz: digestConfig.timezone || 'Asia/Kolkata'
        }
      }
    );

    rootLogger.info({ repoId, cron, tz: digestConfig.timezone }, 'Scheduled digest repeatable job');
  } catch (err) {
    rootLogger.error({ err, repoId }, 'Failed to schedule digest');
  }
}

export async function scheduleAllActiveDigests(): Promise<void> {
  try {
    const activeRepos = await Repository.find({ paused: false });
    for (const repo of activeRepos) {
      await scheduleRepoDigest(repo.repoId);
    }
    rootLogger.info({ count: activeRepos.length }, 'Scheduled all active repository digests');
  } catch (err) {
    rootLogger.error({ err }, 'Failed to schedule active digests');
  }
}
