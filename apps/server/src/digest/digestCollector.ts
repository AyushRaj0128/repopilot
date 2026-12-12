import { Octokit } from '@octokit/rest';
import { DigestStats } from '@repopilot/shared';
import { rootLogger } from '../utils/logger.js';

export async function collectDigestStats(
  octokit: Octokit,
  owner: string,
  repo: string,
  periodStart: Date,
  periodEnd: Date,
  frequency: 'daily' | 'weekly',
  staleIssueDays = 30,
  stalePrDays = 3
): Promise<DigestStats> {
  const repoFullName = `${owner}/${repo}`;
  const sinceIso = periodStart.toISOString();

  // 1. Fetch Pull Requests
  let prsOpened: DigestStats['prsOpened'] = [];
  let prsMerged: DigestStats['prsMerged'] = [];
  let prsClosed: DigestStats['prsClosed'] = [];
  let stalePrs: DigestStats['stalePrs'] = [];
  const contributorPrMap = new Map<string, number>();

  let totalTimeToMergeSec = 0;
  let mergedWithTimesCount = 0;

  try {
    const prsRes = await octokit.pulls.list({
      owner,
      repo,
      state: 'all',
      sort: 'updated',
      direction: 'desc',
      per_page: 100
    });

    const now = Date.now();
    for (const pr of prsRes.data) {
      const createdAt = new Date(pr.created_at);
      const closedAt = pr.closed_at ? new Date(pr.closed_at) : null;
      const mergedAt = pr.merged_at ? new Date(pr.merged_at) : null;

      if (createdAt >= periodStart && createdAt <= periodEnd) {
        prsOpened.push({
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          author: pr.user?.login || 'unknown'
        });
      }

      if (mergedAt && mergedAt >= periodStart && mergedAt <= periodEnd) {
        prsMerged.push({
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          author: pr.user?.login || 'unknown'
        });
        const author = pr.user?.login || 'unknown';
        contributorPrMap.set(author, (contributorPrMap.get(author) || 0) + 1);

        const mergeDuration = (mergedAt.getTime() - createdAt.getTime()) / 1000;
        totalTimeToMergeSec += mergeDuration;
        mergedWithTimesCount++;
      } else if (closedAt && !mergedAt && closedAt >= periodStart && closedAt <= periodEnd) {
        prsClosed.push({
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          author: pr.user?.login || 'unknown'
        });
      }

      // Stale review queue: open and waiting for review longer than N days
      if (pr.state === 'open' && !pr.draft) {
        const daysWaiting = Math.floor((now - createdAt.getTime()) / (1000 * 60 * 60 * 24));
        if (daysWaiting >= stalePrDays) {
          stalePrs.push({
            number: pr.number,
            title: pr.title,
            url: pr.html_url,
            daysWaiting
          });
        }
      }
    }
  } catch (err) {
    rootLogger.error({ err, repoFullName }, 'Error listing pull requests for digest');
  }

  // 2. Fetch Issues
  let issuesOpened: DigestStats['issuesOpened'] = [];
  let issuesClosed: DigestStats['issuesClosed'] = [];
  let staleIssues: DigestStats['staleIssues'] = [];
  const labelCounts = new Map<string, number>();

  try {
    const issuesRes = await octokit.issues.listForRepo({
      owner,
      repo,
      state: 'all',
      since: sinceIso,
      per_page: 100
    });

    const now = Date.now();
    for (const issue of issuesRes.data) {
      if (issue.pull_request) continue; // Skip PRs represented as issues

      const createdAt = new Date(issue.created_at);
      const closedAt = issue.closed_at ? new Date(issue.closed_at) : null;
      const updatedAt = new Date(issue.updated_at);

      if (createdAt >= periodStart && createdAt <= periodEnd) {
        issuesOpened.push({
          number: issue.number,
          title: issue.title,
          url: issue.html_url,
          author: issue.user?.login || 'unknown'
        });
      }

      if (closedAt && closedAt >= periodStart && closedAt <= periodEnd) {
        issuesClosed.push({
          number: issue.number,
          title: issue.title,
          url: issue.html_url,
          author: issue.user?.login || 'unknown'
        });
      }

      // Count labels
      if (issue.labels) {
        for (const l of issue.labels) {
          const name = typeof l === 'string' ? l : l.name;
          if (name) {
            labelCounts.set(name, (labelCounts.get(name) || 0) + 1);
          }
        }
      }

      // Stale issues (open with no activity in N days)
      if (issue.state === 'open') {
        const daysIdle = Math.floor((now - updatedAt.getTime()) / (1000 * 60 * 60 * 24));
        if (daysIdle >= staleIssueDays) {
          staleIssues.push({
            number: issue.number,
            title: issue.title,
            url: issue.html_url,
            daysIdle
          });
        }
      }
    }
  } catch (err) {
    rootLogger.error({ err, repoFullName }, 'Error listing issues for digest');
  }

  // Top labels
  const topLabels = Array.from(labelCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Top contributors
  const topContributors = Array.from(contributorPrMap.entries())
    .map(([login, mergedPrs]) => ({ login, mergedPrs, reviews: 0 }))
    .sort((a, b) => b.mergedPrs - a.mergedPrs)
    .slice(0, 5);

  // 3. Fetch Releases
  let releases: DigestStats['releases'] = [];
  try {
    const releasesRes = await octokit.repos.listReleases({
      owner,
      repo,
      per_page: 20
    });
    for (const rel of releasesRes.data) {
      if (rel.published_at) {
        const pubDate = new Date(rel.published_at);
        if (pubDate >= periodStart && pubDate <= periodEnd) {
          releases.push({
            name: rel.name || rel.tag_name,
            tagName: rel.tag_name,
            publishedAt: rel.published_at,
            url: rel.html_url
          });
        }
      }
    }
  } catch (err) {
    rootLogger.debug({ err, repoFullName }, 'Error listing releases for digest');
  }

  const avgTimeToMergeHours =
    mergedWithTimesCount > 0 ? Math.round((totalTimeToMergeSec / mergedWithTimesCount / 3600) * 10) / 10 : undefined;

  return {
    repoFullName,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    frequency,
    prsOpened,
    prsMerged,
    prsClosed,
    stalePrs: stalePrs.slice(0, 10),
    issuesOpened,
    issuesClosed,
    topLabels,
    staleIssues: staleIssues.slice(0, 10),
    topContributors,
    avgTimeToMergeHours,
    releases,
    failedChecksCount: 0
  };
}
