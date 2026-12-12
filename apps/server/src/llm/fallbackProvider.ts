import {
  IssueInput,
  PrInput,
  PrSummary,
  DigestStats
} from '@repopilot/shared';
import { LlmProvider, ClassifyIssueResponse } from './types.js';
import { calculateSizeLabel } from '../rules/sizeLabeler.js';

export class FallbackLlmProvider implements LlmProvider {
  async classifyIssue(input: IssueInput, allowed: string[]): Promise<ClassifyIssueResponse> {
    // Heuristic rule matching
    const text = `${input.title} ${input.body || ''}`.toLowerCase();
    const labels: string[] = [];

    if (text.match(/crash|error|exception|fail|bug|broken/) && allowed.includes('bug')) {
      labels.push('bug');
    }
    if (text.match(/feature|request|enhancement|add support/) && allowed.includes('enhancement')) {
      labels.push('enhancement');
    }
    if (text.match(/how do i|question|help|why does/) && allowed.includes('question')) {
      labels.push('question');
    }
    if (text.match(/docs|readme|documentation|typo/) && allowed.includes('documentation')) {
      labels.push('documentation');
    }

    return {
      labels,
      confidence: labels.length > 0 ? 0.8 : 0.0
    };
  }

  async summarizePr(input: PrInput): Promise<PrSummary> {
    const totalLines = input.totalAdditions + input.totalDeletions;
    const size = calculateSizeLabel(totalLines);

    // Group files by top-level directory
    const dirCounts = new Map<string, number>();
    for (const file of input.changedFiles) {
      const parts = file.filename.split('/');
      const dir = parts.length > 1 ? parts[0] + '/' : 'root';
      dirCounts.set(dir, (dirCounts.get(dir) || 0) + 1);
    }

    const topDirs = Array.from(dirCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([dir, count]) => `${dir} (${count} files)`)
      .join(', ');

    const whatChanged = Array.from(dirCounts.entries()).map(([area, count]) => ({
      area,
      description: `Modified ${count} file(s) in \`${area}\``
    }));

    let riskLevel: 'Low' | 'Medium' | 'High' = 'Low';
    let riskReason = 'Changes are modest in scale with focused directory scope.';

    if (totalLines > 1000 || input.changedFiles.length > 25) {
      riskLevel = 'High';
      riskReason = `Large changeset (${totalLines} lines across ${input.changedFiles.length} files).`;
    } else if (totalLines > 300 || input.changedFiles.length > 10) {
      riskLevel = 'Medium';
      riskReason = `Moderate changes in ${dirCounts.size} directory areas.`;
    }

    return {
      tldr: `This PR modifies ${input.changedFiles.length} file(s) with +${input.totalAdditions}/-${input.totalDeletions} lines across ${topDirs || 'the repository'}. Classified as ${size}.`,
      whatChanged: whatChanged.length > 0 ? whatChanged : [{ area: 'Repository', description: 'General updates' }],
      riskLevel,
      riskReason,
      testingNotes: `Review changed files in ${topDirs || 'root'} and verify existing automated test suites pass.`
    };
  }

  async writeDigestHighlights(stats: DigestStats): Promise<string> {
    const period = stats.frequency === 'daily' ? 'past 24 hours' : 'past week';
    return `In the ${period}, ${stats.repoFullName} saw ${stats.prsMerged.length} PRs merged, ${stats.prsOpened.length} new PRs opened, and ${stats.issuesClosed.length} issues resolved. ${
      stats.topContributors.length > 0
        ? `Top contributor: @${stats.topContributors[0].login}.`
        : ''
    }`.trim();
  }
}
