import { Worker, Job } from 'bullmq';
import { QUEUE_NAMES, getRedisClient, registerInMemoryHandler } from '../queues/queueManager.js';
import { getInstallationClient } from '../github/auth.js';
import { Repository } from '../models/repository.model.js';
import { Installation } from '../models/installation.model.js';
import { IssueState } from '../models/issueState.model.js';
import { ActivityLog } from '../models/activityLog.model.js';
import { WebhookDelivery } from '../models/webhookDelivery.model.js';
import { evaluateIssueLabels, calculateTokenSimilarity } from '../rules/issueRules.js';
import { runPrChecks } from '../rules/prChecks.js';
import { calculateSizeLabel } from '../rules/sizeLabeler.js';
import {
  fetchRepoConfig,
  ensureRepoLabels,
  addLabelsToIssue,
  fetchPrFilesAndDiff,
  upsertPrSummaryComment
} from '../github/githubService.js';
import { publishCheckRun } from '../github/checkRunService.js';
import { handleSlashCommand } from '../github/slashCommands.js';
import { getLlmProviderForRepo } from '../llm/llmManager.js';
import { sendNotificationToDestinations } from '../notifiers/notifierService.js';
import { rootLogger, getDeliveryLogger } from '../utils/logger.js';
import { DEFAULT_CONFIG } from '@repopilot/shared';

export async function processWebhookJob(data: any): Promise<void> {
  const { deliveryId, event, action, payload } = data;
  const logger = getDeliveryLogger(deliveryId, { event, action });

  try {
    switch (event) {
      case 'installation': {
        const instId = payload.installation.id;
        const accountLogin = payload.installation.account.login;
        const accountType = payload.installation.account.type;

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
            const octokit = await getInstallationClient(instId);
            for (const r of payload.repositories) {
              const [owner, name] = r.full_name.split('/');
              const { config, error } = await fetchRepoConfig(octokit, owner, name);

              await Repository.findOneAndUpdate(
                { repoId: r.id },
                {
                  repoId: r.id,
                  installationId: instId,
                  fullName: r.full_name,
                  settings: config || DEFAULT_CONFIG,
                  configSource: config ? 'repo_yaml' : 'default',
                  configError: error || null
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
        const instId = payload.installation.id;
        const octokit = await getInstallationClient(instId);

        if (action === 'added' && payload.repositories_added) {
          for (const r of payload.repositories_added) {
            const [owner, name] = r.full_name.split('/');
            const { config, error } = await fetchRepoConfig(octokit, owner, name);

            await Repository.findOneAndUpdate(
              { repoId: r.id },
              {
                repoId: r.id,
                installationId: instId,
                fullName: r.full_name,
                settings: config || DEFAULT_CONFIG,
                configSource: config ? 'repo_yaml' : 'default',
                configError: error || null
              },
              { upsert: true }
            );
          }
        } else if (action === 'removed' && payload.repositories_removed) {
          for (const r of payload.repositories_removed) {
            await Repository.deleteOne({ repoId: r.id });
          }
        }
        break;
      }

      case 'push': {
        const repoId = payload.repository.id;
        const fullName = payload.repository.full_name;
        const [owner, repo] = fullName.split('/');
        const instId = payload.installation?.id;

        // Check if .github/repopilot.yml was modified (FR-8.1)
        const modifiedFiles: string[] = [];
        if (payload.commits) {
          for (const commit of payload.commits) {
            if (commit.added) modifiedFiles.push(...commit.added);
            if (commit.modified) modifiedFiles.push(...commit.modified);
          }
        }

        if (modifiedFiles.includes('.github/repopilot.yml') && instId) {
          logger.info({ repoId }, 'Reloading .github/repopilot.yml from push event');
          const octokit = await getInstallationClient(instId);
          const { config, error } = await fetchRepoConfig(octokit, owner, repo);

          await Repository.findOneAndUpdate(
            { repoId },
            {
              settings: config || DEFAULT_CONFIG,
              configSource: config ? 'repo_yaml' : 'default',
              configError: error || null
            }
          );

          await ActivityLog.create({
            repoId,
            type: 'config_updated',
            targetType: 'repository',
            detail: { success: !error, error }
          });
        }
        break;
      }

      case 'issues': {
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

          let labelsToAdd: string[] = [];
          let missingRepro = false;

          // AI Mode or Rules Mode (FR-2.2)
          if (config.labels.mode === 'ai') {
            try {
              const llm = await getLlmProviderForRepo(repoId);
              const aiResult = await llm.classifyIssue(
                { title: issue.title, body: issue.body || '', author: issue.user.login },
                config.labels.allowed
              );
              labelsToAdd = aiResult.labels.filter(
                (l) => !removedByHuman.includes(l) && !existingLabels.includes(l)
              );
            } catch (err) {
              logger.warn({ err }, 'AI classification failed, falling back to rules');
            }
          }

          // Fallback to rules mode if AI produced no labels or in rules mode
          if (labelsToAdd.length === 0) {
            const evalResult = evaluateIssueLabels(
              {
                title: issue.title,
                body: issue.body,
                existingLabels,
                removedByHuman
              },
              config.labels
            );
            labelsToAdd = evalResult.labelsToAdd;
            missingRepro = evalResult.missingReproSteps;
          }

          // Ensure labels exist and add them (FR-2.3, FR-2.1)
          if (labelsToAdd.length > 0) {
            if (config.labels.autoCreate) {
              await ensureRepoLabels(octokit, owner, repo, labelsToAdd);
            }
            await addLabelsToIssue(octokit, owner, repo, issueNumber, labelsToAdd);

            await IssueState.findOneAndUpdate(
              { repoId, issueNumber },
              { $addToSet: { labelsApplied: { $each: labelsToAdd } } },
              { upsert: true }
            );

            await ActivityLog.create({
              repoId,
              type: 'label_applied',
              targetType: 'issue',
              targetNumber: issueNumber,
              detail: { labels: labelsToAdd }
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
          if (missingRepro && !issueState?.askedForInfo && action === 'opened') {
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

      case 'pull_request': {
        const repoId = payload.repository.id;
        const fullName = payload.repository.full_name;
        const [owner, repo] = fullName.split('/');
        const pr = payload.pull_request;
        const prNumber = pr.number;
        const instId = payload.installation.id;

        const repoDoc = await Repository.findOne({ repoId });
        if (repoDoc?.paused) {
          logger.info('Repo automation paused, skipping PR');
          break;
        }

        const config = repoDoc?.settings || DEFAULT_CONFIG;
        const octokit = await getInstallationClient(instId);

        // Skip drafts if configured (FR-3.6)
        if (pr.draft && config.prSummary.skipDrafts) {
          logger.info('PR is draft and skipDrafts=true, skipping');
          break;
        }

        // Skip ignored authors (FR-3.6)
        if (config.prSummary.ignoreAuthors?.includes(pr.user?.login)) {
          logger.info({ author: pr.user?.login }, 'PR author in ignoreAuthors list, skipping');
          break;
        }

        // 1. Quality Checks (FR-4)
        if (['opened', 'synchronize', 'reopened', 'ready_for_review'].includes(action)) {
          const { changedFiles, totalAdditions, totalDeletions, diffSummary } = await fetchPrFilesAndDiff(
            octokit,
            owner,
            repo,
            prNumber,
            config.prSummary.maxDiffTokens
          );

          const checkResult = runPrChecks(
            {
              number: prNumber,
              title: pr.title,
              body: pr.body || '',
              author: pr.user?.login || 'unknown',
              baseBranch: pr.base.ref,
              headBranch: pr.head.ref,
              changedFiles,
              totalAdditions,
              totalDeletions
            },
            config.checks
          );

          await publishCheckRun(octokit, owner, repo, pr.head.sha, checkResult);

          await ActivityLog.create({
            repoId,
            type: 'pr_check',
            targetType: 'pull_request',
            targetNumber: prNumber,
            detail: { conclusion: checkResult.conclusion, findingsCount: checkResult.findings.length }
          });

          // 2. PR Summarization & Size Labels (FR-3)
          const shouldSummarize =
            config.prSummary.enabled &&
            (action === 'opened' || action === 'ready_for_review' || (action === 'synchronize' && config.prSummary.onSynchronize));

          if (shouldSummarize) {
            const llm = await getLlmProviderForRepo(repoId);
            const summary = await llm.summarizePr({
              number: prNumber,
              title: pr.title,
              body: pr.body || '',
              author: pr.user?.login || 'unknown',
              baseBranch: pr.base.ref,
              headBranch: pr.head.ref,
              changedFiles,
              totalAdditions,
              totalDeletions,
              diffSummary
            });

            // Size label (FR-3.5)
            const sizeLabel = calculateSizeLabel(totalAdditions + totalDeletions);
            await ensureRepoLabels(octokit, owner, repo, [sizeLabel]);
            await addLabelsToIssue(octokit, owner, repo, prNumber, [sizeLabel]);

            const formattedSummary = `### 📋 PR Summary
**TL;DR:** ${summary.tldr}

#### What Changed
${summary.whatChanged.map((w) => `- **${w.area}:** ${w.description}`).join('\n')}

**Risk Level:** \`${summary.riskLevel}\` — ${summary.riskReason}

#### Testing Notes
${summary.testingNotes}

*Size:* \`${sizeLabel}\` (+${totalAdditions} / -${totalDeletions} lines)`;

            await upsertPrSummaryComment(octokit, owner, repo, prNumber, formattedSummary);

            await ActivityLog.create({
              repoId,
              type: 'pr_summary',
              targetType: 'pull_request',
              targetNumber: prNumber,
              detail: { riskLevel: summary.riskLevel, sizeLabel, tokensUsed: summary.tokensUsed }
            });

            // Real-time notification for high risk PRs (FR-7.2)
            if (summary.riskLevel === 'High' && config.notifications?.realtime?.includes('high_risk_pr')) {
              await sendNotificationToDestinations(repoId, {
                title: `⚠️ High Risk PR Opened: #${prNumber} in ${fullName}`,
                summary: `**Title:** ${pr.title}\n**Author:** @${pr.user?.login}\n**Reason:** ${summary.riskReason}\n**Diff:** +${totalAdditions}/-${totalDeletions}`,
                severity: 'warn',
                url: pr.html_url
              });
            }
          }
        }
        break;
      }

      case 'issue_comment': {
        if (action === 'created') {
          const repoId = payload.repository.id;
          const [owner, repo] = payload.repository.full_name.split('/');
          const instId = payload.installation.id;
          const issueNumber = payload.issue.number;
          const isPullRequest = Boolean(payload.issue.pull_request);
          const commentBody = payload.comment.body;
          const commentAuthor = payload.comment.user.login;

          const octokit = await getInstallationClient(instId);
          await handleSlashCommand(
            octokit,
            owner,
            repo,
            repoId,
            issueNumber,
            isPullRequest,
            commentBody,
            commentAuthor
          );
        }
        break;
      }

      case 'check_run':
      case 'check_suite': {
        // Re-run checks on rerequested (FR-4.10)
        if (action === 'rerequested') {
          const repoId = payload.repository.id;
          const [owner, repo] = payload.repository.full_name.split('/');
          const instId = payload.installation.id;
          const headSha = payload.check_run?.head_sha || payload.check_suite?.head_sha;
          const prs = payload.check_run?.pull_requests || payload.check_suite?.pull_requests || [];

          if (prs.length > 0 && headSha) {
            const prNumber = prs[0].number;
            const repoDoc = await Repository.findOne({ repoId });
            const config = repoDoc?.settings || DEFAULT_CONFIG;
            const octokit = await getInstallationClient(instId);

            const pr = await octokit.pulls.get({ owner, repo, pull_number: prNumber });
            const { changedFiles, totalAdditions, totalDeletions } = await fetchPrFilesAndDiff(
              octokit,
              owner,
              repo,
              prNumber
            );

            const checkResult = runPrChecks(
              {
                number: prNumber,
                title: pr.data.title,
                body: pr.data.body || '',
                author: pr.data.user?.login || 'unknown',
                baseBranch: pr.data.base.ref,
                headBranch: pr.data.head.ref,
                changedFiles,
                totalAdditions,
                totalDeletions
              },
              config.checks
            );

            await publishCheckRun(octokit, owner, repo, headSha, checkResult);
            logger.info({ prNumber, headSha }, 'Check re-run completed');
          }
        }
        break;
      }

      case 'release': {
        if (action === 'published') {
          const repoId = payload.repository.id;
          const fullName = payload.repository.full_name;
          const release = payload.release;
          const repoDoc = await Repository.findOne({ repoId });
          const config = repoDoc?.settings || DEFAULT_CONFIG;

          if (config.notifications?.realtime?.includes('release')) {
            await sendNotificationToDestinations(repoId, {
              title: `🎉 New Release Published: ${release.name || release.tag_name} in ${fullName}`,
              summary: release.body?.slice(0, 500) || 'No release notes provided.',
              severity: 'success',
              url: release.html_url
            });
          }
        }
        break;
      }

      default:
        logger.debug({ event, action }, 'Unhandled event type logged at debug level (FR-1.6)');
        break;
    }

    await WebhookDelivery.findOneAndUpdate({ deliveryId }, { status: 'processed' });
  } catch (err: any) {
    logger.error({ err }, 'Error processing webhook event');
    await WebhookDelivery.findOneAndUpdate(
      { deliveryId },
      { status: 'failed', error: err.message }
    );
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
