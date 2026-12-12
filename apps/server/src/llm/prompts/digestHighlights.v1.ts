import { DigestStats } from '@repopilot/shared';

export function buildDigestHighlightsPrompt(stats: DigestStats): { system: string; user: string } {
  const system = `You are RepoPilot, drafting a brief, professional weekly or daily activity highlight paragraph for repository maintainers.
Write 2-3 sentences highlighting major achievements, merged PRs, active contributors, and areas needing triage.
Return plain text only without quotation marks or markdown headers.`;

  const user = `Generate highlights for ${stats.repoFullName} (${stats.periodStart} to ${stats.periodEnd}):
- PRs opened: ${stats.prsOpened.length}, merged: ${stats.prsMerged.length}, closed: ${stats.prsClosed.length}
- Issues opened: ${stats.issuesOpened.length}, closed: ${stats.issuesClosed.length}
- Stale PRs waiting review: ${stats.stalePrs.length}
- Top contributors: ${stats.topContributors.map((c) => c.login).join(', ') || 'None'}
- Releases: ${stats.releases.map((r) => r.tagName).join(', ') || 'None'}`;

  return { system, user };
}
