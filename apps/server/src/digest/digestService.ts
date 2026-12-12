import { Repository } from '../models/repository.model.js';
import { Digest } from '../models/digest.model.js';
import { ActivityLog } from '../models/activityLog.model.js';
import { getInstallationClient } from '../github/auth.js';
import { collectDigestStats } from './digestCollector.js';
import { formatDigestAsNotification } from './digestFormatter.js';
import { sendNotificationToDestinations } from '../notifiers/notifierService.js';
import { getLlmProviderForRepo } from '../llm/llmManager.js';
import { rootLogger } from '../utils/logger.js';
import { env } from '../config/env.js';

export async function generateAndSendDigest(
  repoId: number,
  options?: {
    forcePeriodDays?: number;
    forceSend?: boolean;
    frequency?: 'daily' | 'weekly';
  }
): Promise<{ success: boolean; digestId?: string; reason?: string }> {
  const repo = await Repository.findOne({ repoId });
  if (!repo) {
    return { success: false, reason: 'Repository not found' };
  }

  if (repo.paused && !options?.forceSend) {
    return { success: false, reason: 'Repository automation is paused' };
  }

  const [owner, repoName] = repo.fullName.split('/');
  const frequency = options?.frequency || repo.settings.digest.frequency || 'weekly';
  const periodDays = options?.forcePeriodDays || (frequency === 'daily' ? 1 : 7);

  const now = new Date();
  const periodEnd = now;
  const periodStart = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

  const startIso = periodStart.toISOString().slice(0, 10);
  const endIso = periodEnd.toISOString().slice(0, 10);
  const idempotencyKey = `${repoId}-${startIso}-${endIso}-${frequency}`;

  // Check idempotency (FR-6.5)
  if (!options?.forceSend) {
    const existing = await Digest.findOne({ idempotencyKey, status: 'sent' });
    if (existing) {
      rootLogger.info({ repoId, idempotencyKey }, 'Digest already sent for this period, skipping');
      return { success: true, digestId: existing.id, reason: 'already_sent' };
    }
  }

  let octokit;
  try {
    octokit = await getInstallationClient(repo.installationId);
  } catch (err) {
    rootLogger.error({ err, repoId }, 'Failed to get installation client for digest');
    return { success: false, reason: 'auth_failure' };
  }

  const stats = await collectDigestStats(
    octokit,
    owner,
    repoName,
    periodStart,
    periodEnd,
    frequency,
    repo.settings.digest.staleIssueDays,
    repo.settings.digest.stalePrReviewDays
  );

  // Check if any activity occurred (FR-6.7)
  const hasActivity =
    stats.prsOpened.length > 0 ||
    stats.prsMerged.length > 0 ||
    stats.prsClosed.length > 0 ||
    stats.issuesOpened.length > 0 ||
    stats.issuesClosed.length > 0 ||
    stats.releases.length > 0;

  if (!hasActivity && !repo.settings.digest.postEmpty && !options?.forceSend) {
    rootLogger.info({ repoId }, 'No activity in period, skipping digest');
    await Digest.findOneAndUpdate(
      { idempotencyKey },
      {
        repoId,
        periodStart,
        periodEnd,
        frequency,
        content: stats,
        status: 'skipped'
      },
      { upsert: true }
    );
    return { success: true, reason: 'empty_period_skipped' };
  }

  // Generate highlights via LLM or template (FR-6.3)
  try {
    const llm = await getLlmProviderForRepo(repoId);
    stats.highlights = await llm.writeDigestHighlights(stats);
  } catch (err) {
    rootLogger.warn({ err, repoId }, 'Failed to generate highlights, using fallback template');
  }

  const notification = formatDigestAsNotification(
    stats,
    `${env.DASHBOARD_URL}/repos/${repoId}/digests`
  );

  // Send to destinations (FR-6.4)
  const configuredDestinations = repo.settings.digest.destinations;
  await sendNotificationToDestinations(repoId, notification, configuredDestinations);

  // Store in database (FR-6.6)
  const savedDigest = await Digest.findOneAndUpdate(
    { idempotencyKey },
    {
      repoId,
      periodStart,
      periodEnd,
      frequency,
      content: stats,
      sentTo: configuredDestinations,
      status: 'sent'
    },
    { upsert: true, new: true }
  );

  await ActivityLog.create({
    repoId,
    type: 'digest_sent',
    targetType: 'digest',
    detail: {
      frequency,
      prsMerged: stats.prsMerged.length,
      issuesClosed: stats.issuesClosed.length,
      sentTo: configuredDestinations
    }
  });

  return { success: true, digestId: savedDigest.id };
}
