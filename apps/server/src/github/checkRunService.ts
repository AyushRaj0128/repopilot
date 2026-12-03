import { Octokit } from '@octokit/rest';
import { CheckRunResult } from '@repopilot/shared';
import { rootLogger } from '../utils/logger.js';

export async function publishCheckRun(
  octokit: Octokit,
  owner: string,
  repo: string,
  headSha: string,
  result: CheckRunResult
): Promise<number> {
  const checkName = 'RepoPilot';

  try {
    // 1. Create the check run in completed state with initial batch of annotations (up to 50)
    const initialAnnotations = result.annotations.slice(0, 50).map((a) => ({
      path: a.path || 'README.md',
      start_line: a.start_line,
      end_line: a.end_line,
      start_column: a.start_column,
      end_column: a.end_column,
      annotation_level: a.annotation_level,
      message: a.message,
      title: a.title,
      raw_details: a.raw_details
    }));

    const response = await octokit.checks.create({
      owner,
      repo,
      name: checkName,
      head_sha: headSha,
      status: 'completed',
      conclusion: result.conclusion,
      completed_at: new Date().toISOString(),
      output: {
        title: result.title,
        summary: result.summary,
        text: result.text,
        annotations: initialAnnotations
      }
    });

    const checkRunId = response.data.id;

    // 2. Batch additional annotations if more than 50 (FR-4.9)
    if (result.annotations.length > 50) {
      for (let i = 50; i < result.annotations.length; i += 50) {
        const batch = result.annotations.slice(i, i + 50).map((a) => ({
          path: a.path || 'README.md',
          start_line: a.start_line,
          end_line: a.end_line,
          annotation_level: a.annotation_level,
          message: a.message,
          title: a.title
        }));

        await octokit.checks.update({
          owner,
          repo,
          check_run_id: checkRunId,
          output: {
            title: result.title,
            summary: result.summary,
            annotations: batch
          }
        });
      }
    }

    return checkRunId;
  } catch (err) {
    rootLogger.error({ err, owner, repo, headSha }, 'Failed to publish Check Run');
    throw err;
  }
}
