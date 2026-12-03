import { describe, it, expect } from 'vitest';
import { runPrChecks, maskSecretString } from '../../src/rules/prChecks.js';
import { DEFAULT_CONFIG } from '@repopilot/shared';

describe('PR Checks Engine', () => {
  const config = DEFAULT_CONFIG.checks;

  it('fails when PR title is not conventional commit (Acceptance Criterion 4)', () => {
    const result = runPrChecks(
      {
        number: 1,
        title: 'bad title without type prefix',
        body: 'Closes #123. Detailed description that exceeds twenty characters.',
        author: 'dev',
        baseBranch: 'main',
        headBranch: 'feat',
        changedFiles: [],
        totalAdditions: 10,
        totalDeletions: 5
      },
      config
    );

    expect(result.conclusion).toBe('failure');
    expect(result.findings.some((f) => f.ruleId === 'title-format' && f.severity === 'fail')).toBe(true);
  });

  it('passes when PR title matches conventional commits', () => {
    const result = runPrChecks(
      {
        number: 1,
        title: 'feat(auth): add OAuth login support',
        body: 'Closes #123. Detailed description with good explanation.',
        author: 'dev',
        baseBranch: 'main',
        headBranch: 'feat/auth',
        changedFiles: [
          { filename: 'src/auth.ts', status: 'modified', additions: 10, deletions: 2, changes: 12 },
          { filename: 'test/auth.test.ts', status: 'modified', additions: 15, deletions: 0, changes: 15 }
        ],
        totalAdditions: 25,
        totalDeletions: 2
      },
      config
    );

    expect(result.conclusion).toBe('success');
    expect(result.findings).toHaveLength(0);
  });

  it('fails when secret or AWS key is detected and masks it (Acceptance Criterion 5)', () => {
    const fakeAwsKey = 'AKIAIOSFODNN7EXAMPLE';
    const patch = `@@ -1,3 +1,4 @@
 import os
+const awsKey = "${fakeAwsKey}";
 export default config;`;

    const result = runPrChecks(
      {
        number: 2,
        title: 'fix: update configuration credentials',
        body: 'Closes #99. Added credentials.',
        author: 'dev',
        baseBranch: 'main',
        headBranch: 'fix/creds',
        changedFiles: [
          {
            filename: 'src/config.ts',
            status: 'modified',
            additions: 1,
            deletions: 0,
            changes: 1,
            patch
          }
        ],
        totalAdditions: 1,
        totalDeletions: 0
      },
      config
    );

    expect(result.conclusion).toBe('failure');
    const secretFinding = result.findings.find((f) => f.ruleId === 'secret-scan');
    expect(secretFinding).toBeDefined();
    // MUST NOT contain the unmasked secret value in the message
    expect(secretFinding?.message).not.toContain(fakeAwsKey);
    expect(secretFinding?.message).toContain('AKIA****************');
  });

  it('masks secret patterns in strings properly', () => {
    const masked = maskSecretString('key is AKIA1234567890ABCDEF');
    expect(masked).toBe('key is AKIA****************');
    expect(masked).not.toContain('ABCDEF');
  });

  it('fails when forbidden files are touched (FR-4.7)', () => {
    const result = runPrChecks(
      {
        number: 3,
        title: 'chore: add local environment config',
        body: 'Closes #55. Committing local config file.',
        author: 'dev',
        baseBranch: 'main',
        headBranch: 'chore/env',
        changedFiles: [
          { filename: '.env', status: 'added', additions: 5, deletions: 0, changes: 5 }
        ],
        totalAdditions: 5,
        totalDeletions: 0
      },
      config
    );

    expect(result.conclusion).toBe('failure');
    expect(result.findings.some((f) => f.ruleId === 'forbidden-files')).toBe(true);
  });

  it('warns when PR size exceeds warnAt threshold (FR-4.3)', () => {
    const result = runPrChecks(
      {
        number: 4,
        title: 'refactor: massive reorganization of codebase',
        body: 'Closes #10. Refactoring entire service layer.',
        author: 'dev',
        baseBranch: 'main',
        headBranch: 'refactor/all',
        changedFiles: [
          { filename: 'src/app.ts', status: 'modified', additions: 600, deletions: 100, changes: 700 }
        ],
        totalAdditions: 600,
        totalDeletions: 100
      },
      config
    );

    expect(result.conclusion).toBe('neutral'); // neutral = warning
    expect(result.findings.some((f) => f.ruleId === 'pr-size' && f.severity === 'warn')).toBe(true);
  });
});
