import { describe, it, expect } from 'vitest';
import { formatDigestAsNotification } from '../../src/digest/digestFormatter.js';
import { buildCronExpression } from '../../src/digest/digestScheduler.js';
import { FallbackLlmProvider } from '../../src/llm/fallbackProvider.js';
import { DigestStats } from '@repopilot/shared';

describe('Digest Formatter & Scheduler', () => {
  const sampleStats: DigestStats = {
    repoFullName: 'octocat/hello-world',
    periodStart: '2026-11-20T00:00:00.000Z',
    periodEnd: '2026-11-27T00:00:00.000Z',
    frequency: 'weekly',
    prsOpened: [{ number: 101, title: 'Add auth', url: 'https://github.com/pr/101', author: 'alice' }],
    prsMerged: [{ number: 100, title: 'Fix css', url: 'https://github.com/pr/100', author: 'bob' }],
    prsClosed: [],
    stalePrs: [{ number: 95, title: 'Old PR', url: 'https://github.com/pr/95', daysWaiting: 5 }],
    issuesOpened: [{ number: 50, title: 'Bug in form', url: 'https://github.com/issues/50', author: 'carol' }],
    issuesClosed: [{ number: 49, title: 'Crash report', url: 'https://github.com/issues/49', author: 'dave' }],
    topLabels: [{ name: 'bug', count: 3 }],
    staleIssues: [],
    topContributors: [{ login: 'bob', mergedPrs: 1, reviews: 2 }],
    avgTimeToMergeHours: 14.5,
    releases: [{ name: 'v1.2.0', tagName: 'v1.2.0', publishedAt: '2026-11-25T10:00:00Z', url: 'https://github.com/rel/1' }],
    failedChecksCount: 0
  };

  it('formats notification message with fields and links', () => {
    const notification = formatDigestAsNotification(sampleStats, 'http://localhost:5173');
    expect(notification.title).toContain('octocat/hello-world');
    expect(notification.fields).toBeDefined();
    expect(notification.fields?.some((f) => f.title === 'Pull Requests')).toBe(true);
    expect(notification.fields?.some((f) => f.title.includes('Stale PRs'))).toBe(true);
    expect(notification.fields?.some((f) => f.title.includes('Avg Time-to-Merge'))).toBe(true);
  });

  it('generates fallback highlight paragraph without LLM (Acceptance Criterion 10)', async () => {
    const fallback = new FallbackLlmProvider();
    const highlights = await fallback.writeDigestHighlights(sampleStats);
    expect(highlights).toContain('octocat/hello-world');
    expect(highlights).toContain('merged');
    expect(highlights).toContain('bob');
  });

  it('builds valid cron expressions for daily and weekly frequencies', () => {
    const dailyCron = buildCronExpression('daily', '09:00', 'monday');
    expect(dailyCron).toBe('0 9 * * *');

    const weeklyCron = buildCronExpression('weekly', '14:30', 'friday');
    expect(weeklyCron).toBe('30 14 * * 5');
  });
});
