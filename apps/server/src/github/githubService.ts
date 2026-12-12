import { Octokit } from '@octokit/rest';
import yaml from 'yaml';
import { RepoPilotConfig, RepoPilotConfigSchema, PrChangedFile } from '@repopilot/shared';
import { rootLogger } from '../utils/logger.js';

export const SUMMARY_COMMENT_MARKER = '<!-- repopilot:summary -->';

/**
 * Fetch and validate .github/repopilot.yml from the repo
 */
export async function fetchRepoConfig(
  octokit: Octokit,
  owner: string,
  repo: string,
  ref?: string
): Promise<{ config: RepoPilotConfig | null; error?: string }> {
  try {
    const res = await octokit.repos.getContent({
      owner,
      repo,
      path: '.github/repopilot.yml',
      ref
    });

    if ('content' in res.data && typeof res.data.content === 'string') {
      const decoded = Buffer.from(res.data.content, 'base64').toString('utf8');
      const parsedYaml = yaml.parse(decoded);
      const parsed = RepoPilotConfigSchema.safeParse(parsedYaml);

      if (!parsed.success) {
        const errorMsg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
        return { config: null, error: `Invalid .github/repopilot.yml: ${errorMsg}` };
      }

      return { config: parsed.data };
    }

    return { config: null };
  } catch (err: any) {
    if (err.status === 404) {
      return { config: null }; // Not present
    }
    return { config: null, error: `Error loading config: ${err.message}` };
  }
}

/**
 * Ensure labels exist on GitHub repository if autoCreate is enabled
 */
export async function ensureRepoLabels(
  octokit: Octokit,
  owner: string,
  repo: string,
  labels: string[]
): Promise<void> {
  const labelColors: Record<string, string> = {
    bug: 'd73a4a',
    enhancement: 'a2eeef',
    question: 'd876e3',
    documentation: '0075ca',
    'needs-triage': 'ededed',
    'size/XS': '3cb44b',
    'size/S': '911eb4',
    'size/M': 'ffe119',
    'size/L': 'f58231',
    'size/XL': 'e6194B'
  };

  for (const name of labels) {
    try {
      await octokit.issues.getLabel({ owner, repo, name });
    } catch (err: any) {
      if (err.status === 404) {
        try {
          await octokit.issues.createLabel({
            owner,
            repo,
            name,
            color: labelColors[name] || 'cfd3d7',
            description: `Managed by RepoPilot`
          });
        } catch (createErr) {
          rootLogger.warn({ createErr, name }, 'Failed to create label on GitHub');
        }
      }
    }
  }
}

/**
 * Add labels to issue or pull request
 */
export async function addLabelsToIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labels: string[]
): Promise<void> {
  if (labels.length === 0) return;
  try {
    await octokit.issues.addLabels({
      owner,
      repo,
      issue_number: issueNumber,
      labels
    });
  } catch (err) {
    rootLogger.error({ err, issueNumber, labels }, 'Failed to add labels to issue');
    throw err;
  }
}

/**
 * Fetch changed files and diff for a pull request, excluding ignored patterns (FR-3.2)
 */
export async function fetchPrFilesAndDiff(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  maxDiffTokens = 6000
): Promise<{ changedFiles: PrChangedFile[]; totalAdditions: number; totalDeletions: number; diffSummary: string }> {
  const filesRes = await octokit.pulls.listFiles({
    owner,
    repo,
    pull_number: pullNumber,
    per_page: 100
  });

  const ignoredExtensions = ['.lock', '.min.js', '.min.css', '.map', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.pdf'];
  const ignoredPrefixes = ['dist/', 'build/', 'node_modules/', '.yarn/', 'vendor/'];

  const filteredFiles: PrChangedFile[] = [];
  let totalAdditions = 0;
  let totalDeletions = 0;
  let diffParts: string[] = [];
  let estimatedTokens = 0;

  for (const f of filesRes.data) {
    totalAdditions += f.additions;
    totalDeletions += f.deletions;

    const isIgnored =
      ignoredPrefixes.some((p) => f.filename.startsWith(p)) ||
      ignoredExtensions.some((ext) => f.filename.endsWith(ext));

    if (isIgnored) continue;

    filteredFiles.push({
      filename: f.filename,
      status: f.status as any,
      additions: f.additions,
      deletions: f.deletions,
      changes: f.changes,
      patch: f.patch
    });

    if (f.patch && estimatedTokens < maxDiffTokens) {
      const patchChunk = `--- ${f.filename}\n+++ ${f.filename}\n${f.patch}\n`;
      const tokenCount = Math.ceil(patchChunk.length / 4);
      if (estimatedTokens + tokenCount <= maxDiffTokens) {
        diffParts.push(patchChunk);
        estimatedTokens += tokenCount;
      }
    }
  }

  return {
    changedFiles: filteredFiles,
    totalAdditions,
    totalDeletions,
    diffSummary: diffParts.join('\n')
  };
}

/**
 * Upsert PR summary comment identified by hidden HTML marker (FR-3.3)
 */
export async function upsertPrSummaryComment(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  bodyContent: string
): Promise<number> {
  const fullBody = `${SUMMARY_COMMENT_MARKER}\n${bodyContent}\n\n---\n*Automated by [RepoPilot](https://github.com/apps/repopilot) • [Configure rules](https://github.com/${owner}/${repo}/blob/HEAD/.github/repopilot.yml)*`;

  // Search existing comments
  const comments = await octokit.issues.listComments({
    owner,
    repo,
    issue_number: pullNumber,
    per_page: 100
  });

  const existingComment = comments.data.find((c) => c.body?.includes(SUMMARY_COMMENT_MARKER));

  if (existingComment) {
    await octokit.issues.updateComment({
      owner,
      repo,
      comment_id: existingComment.id,
      body: fullBody
    });
    return existingComment.id;
  } else {
    const created = await octokit.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body: fullBody
    });
    return created.data.id;
  }
}

/**
 * Check if a GitHub user has write or admin permissions on repository (FR-5)
 */
export async function hasRepoPermission(
  octokit: Octokit,
  owner: string,
  repo: string,
  username: string
): Promise<boolean> {
  try {
    const res = await octokit.repos.getCollaboratorPermissionLevel({
      owner,
      repo,
      username
    });
    const permission = res.data.permission;
    return permission === 'admin' || permission === 'write';
  } catch (err) {
    rootLogger.warn({ err, username }, 'Failed to check collaborator permission level');
    return false;
  }
}
