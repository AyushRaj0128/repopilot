import { DigestStats } from '@repopilot/shared';
import { NotificationMessage, NotificationField } from '../notifiers/types.js';

export function formatDigestAsNotification(stats: DigestStats, dashboardUrl?: string): NotificationMessage {
  const periodLabel = stats.frequency === 'daily' ? 'Daily Activity Digest' : 'Weekly Activity Digest';
  const title = `📊 RepoPilot ${periodLabel}: ${stats.repoFullName}`;

  let summary = stats.highlights ? `${stats.highlights}\n\n` : '';
  summary += `**Period:** \`${stats.periodStart.slice(0, 10)}\` to \`${stats.periodEnd.slice(0, 10)}\`\n`;

  const fields: NotificationField[] = [];

  // PR Stats
  fields.push({
    title: 'Pull Requests',
    value: `🟢 ${stats.prsOpened.length} opened | 🟣 ${stats.prsMerged.length} merged | 🔴 ${stats.prsClosed.length} closed`,
    short: true
  });

  // Issue Stats
  fields.push({
    title: 'Issues',
    value: `🟢 ${stats.issuesOpened.length} opened | 🔴 ${stats.issuesClosed.length} closed`,
    short: true
  });

  // Stale PRs
  if (stats.stalePrs.length > 0) {
    const list = stats.stalePrs.slice(0, 3).map((p) => `• [#${p.number}](${p.url}): ${p.title} (${p.daysWaiting}d waiting)`).join('\n');
    fields.push({
      title: `⏳ Stale PRs Waiting Review (${stats.stalePrs.length})`,
      value: list,
      short: false
    });
  }

  // Top Contributors
  if (stats.topContributors.length > 0) {
    const contribList = stats.topContributors
      .map((c) => `@${c.login} (${c.mergedPrs} PRs)`)
      .join(', ');
    fields.push({
      title: '🏆 Top Contributors',
      value: contribList,
      short: true
    });
  }

  // Merging velocity
  if (stats.avgTimeToMergeHours !== undefined) {
    fields.push({
      title: '⚡ Avg Time-to-Merge',
      value: `${stats.avgTimeToMergeHours} hours`,
      short: true
    });
  }

  // Releases
  if (stats.releases.length > 0) {
    const relList = stats.releases.map((r) => `[${r.tagName}](${r.url})`).join(', ');
    fields.push({
      title: '🚀 Releases',
      value: relList,
      short: true
    });
  }

  return {
    title,
    summary,
    severity: 'info',
    fields,
    dashboardUrl
  };
}
