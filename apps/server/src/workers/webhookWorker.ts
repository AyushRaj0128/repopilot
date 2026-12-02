import { Worker, Job } from 'bullmq';
import mongoose from 'mongoose';
import { DEFAULT_CONFIG } from '@repopilot/shared';
import { getInstallationClient } from '../github/auth.js';
import { QUEUE_NAMES, getRedisClient, registerInMemoryHandler } from '../queues/queueManager.js';
import { Repository } from '../models/repository.model.js';
import { Installation } from '../models/installation.model.js';
import { IssueState } from '../models/issueState.model.js';
import { WebhookDelivery } from '../models/webhookDelivery.model.js';
import { ActivityLog } from '../models/activityLog.model.js';
import { evaluateIssueLabels, calculateTokenSimilarity } from '../rules/issueRules.js';
import { rootLogger, getDeliveryLogger } from '../utils/logger.js';

const DEFAULT_LABEL_COLORS: Record<string, string> = {
  bug: 'd73a4a',
  enhancement: 'a2eeef',
  question: 'd876e3',
  documentation: '0075ca',
  'needs-triage': 'ededed'
};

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

      case 'issues': {
        if (!isMongoConnected) break;

        const repoId = payload.repository.id;
        const fullName = payload.repository.full_name;
        const [owner, repo] = fullName.split('/');
        const issue = payload.issue;
        const issueNumber = issue.number;
        const instId = payload.installation.id;

        const repoDoc = await Repository.findOne({ repoId });
        if (repoDoc?.paused) {
          logger.info('Repo automation paused, skipping issue');
          break;
        }

        const config = repoDoc?.settings || DEFAULT_CONFIG;
        const octokit = await getInstallationClient(instId);

        // Track manual label removal by humans (FR-2.7)
        if (action === 'unlabeled') {
          const removedLabel = payload.label?.name;
          if (removedLabel) {
            await IssueState.findOneAndUpdate(
              { repoId, issueNumber },
              { $addToSet: { labelsRemovedByHuman: removedLabel } },
              { upsert: true }
            );
          }
          break;
        }

        if (action === 'opened' || action === 'edited' || action === 'reopened') {
          const issueState = await IssueState.findOne({ repoId, issueNumber });
          const removedByHuman = issueState?.labelsRemovedByHuman || [];
          const existingLabels = issue.labels?.map((l: any) => l.name) || [];

          const evalResult = evaluateIssueLabels(
            {
              title: issue.title,
              body: issue.body,
              existingLabels,
              removedByHuman
            },
            config.labels
          );

          if (evalResult.labelsToAdd.length > 0) {
            if (config.labels.autoCreate) {
              for (const name of evalResult.labelsToAdd) {
                try {
                  await octokit.issues.getLabel({ owner, repo, name });
                } catch (err: any) {
                  if (err.status === 404) {
                    await octokit.issues.createLabel({
                      owner,
                      repo,
                      name,
                      color: DEFAULT_LABEL_COLORS[name] || 'cfd3d7',
                      description: 'Managed by RepoPilot'
                    });
                  }
                }
              }
            }

            await octokit.issues.addLabels({
              owner,
              repo,
              issue_number: issueNumber,
              labels: evalResult.labelsToAdd
            });

            await IssueState.findOneAndUpdate(
              { repoId, issueNumber },
              { $addToSet: { labelsApplied: { $each: evalResult.labelsToAdd } } },
              { upsert: true }
            );

            await ActivityLog.create({
              repoId,
              type: 'label_applied',
              targetType: 'issue',
              targetNumber: issueNumber,
              detail: { labels: evalResult.labelsToAdd }
            });
          }

          // Duplicate detection (FR-2.5) on issue opened
          if (action === 'opened') {
            try {
              const openIssues = await octokit.issues.listForRepo({
                owner,
                repo,
                state: 'open',
                per_page: 30
              });

              const duplicateCandidates: { number: number; title: string; score: number }[] = [];
              for (const other of openIssues.data) {
                if (other.number === issueNumber || other.pull_request) continue;
                const similarity = calculateTokenSimilarity(issue.title, other.title);
                if (similarity >= 0.6) {
                  duplicateCandidates.push({ number: other.number, title: other.title, score: similarity });
                }
              }

              if (duplicateCandidates.length > 0) {
                const candidateLinks = duplicateCandidates
                  .map((c) => `- #${c.number} (${c.title}) - ${Math.round(c.score * 100)}% match`)
                  .join('\n');
                await octokit.issues.createComment({
                  owner,
                  repo,
                  issue_number: issueNumber,
                  body: `🔍 **Potential Duplicate Issue Detected**\nRepoPilot found similar open issues:\n${candidateLinks}\n\n*Please verify if this issue has already been reported.*`
                });
              }
            } catch (err) {
              logger.warn({ err }, 'Duplicate issue detection error');
            }
          }

          // Missing reproduction steps comment (FR-2.6: at most once per issue)
          if (evalResult.missingReproSteps && !issueState?.askedForInfo && action === 'opened') {
            await octokit.issues.createComment({
              owner,
              repo,
              issue_number: issueNumber,
              body: `👋 Hi @${issue.user.login}, thank you for reporting this issue!\n\nTo help maintainers investigate and resolve it quickly, could you please provide:\n- Clear steps to reproduce the issue\n- Expected vs. actual behavior\n- Your environment/runtime version\n\nThank you!`
            });
            await IssueState.findOneAndUpdate(
              { repoId, issueNumber },
              { askedForInfo: true },
              { upsert: true }
            );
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
