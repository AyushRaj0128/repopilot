import {
  ChecksConfig,
  CheckFinding,
  CheckAnnotation,
  CheckRunResult,
  PrInput
} from '@repopilot/shared';

// Secret scanning regex patterns
const SECRET_PATTERNS: { name: string; pattern: RegExp; mask: (match: string) => string }[] = [
  {
    name: 'AWS Access Key',
    pattern: /\b(AKIA[0-9A-Z]{16})\b/g,
    mask: (m) => m.slice(0, 4) + '*'.repeat(m.length - 4)
  },
  {
    name: 'Private Key Header',
    pattern: /-----BEGIN [A-Z0-9_-]+ KEY-----/g,
    mask: () => '-----BEGIN *** KEY-----'
  },
  {
    name: 'Generic API Key / Secret',
    pattern: /(?:api_key|apikey|secret|token|password|auth_token)\s*[:=]\s*["']([A-Za-z0-9_\-.~+/]{16,})["']/gi,
    mask: (m) => {
      const idx = m.indexOf('=') !== -1 ? m.indexOf('=') : m.indexOf(':');
      const prefix = m.slice(0, idx + 1);
      return `${prefix} "********"`;
    }
  },
  {
    name: 'GitHub Personal Access Token',
    pattern: /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})\b/g,
    mask: (m) => m.slice(0, 4) + '*'.repeat(m.length - 4)
  }
];

export function maskSecretString(input: string): string {
  let result = input;
  for (const { pattern, mask } of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, (match) => mask(match));
  }
  return result;
}

export function runPrChecks(pr: PrInput, config: ChecksConfig): CheckRunResult {
  const findings: CheckFinding[] = [];
  const annotations: CheckAnnotation[] = [];

  // 1. PR Title Format (FR-4.1)
  if (config.titleFormat.enabled) {
    const titleRegex = new RegExp(config.titleFormat.pattern);
    if (!titleRegex.test(pr.title)) {
      const severity = config.titleFormat.severity;
      const message = `PR title does not match conventional commit pattern: "${pr.title}" (expected e.g. "feat: add user login" or "fix(auth): handle token refresh")`;
      findings.push({
        ruleId: 'title-format',
        severity,
        message
      });
      annotations.push({
        start_line: 1,
        end_line: 1,
        annotation_level: severity === 'fail' ? 'failure' : 'warning',
        title: 'Invalid PR Title',
        message
      });
    }
  }

  // 2. PR Size (FR-4.3)
  const totalChangedLines = pr.totalAdditions + pr.totalDeletions;
  if (config.prSize.enabled) {
    if (totalChangedLines > config.prSize.failAt) {
      findings.push({
        ruleId: 'pr-size',
        severity: 'fail',
        message: `PR size (${totalChangedLines} lines changed) exceeds the hard limit of ${config.prSize.failAt} lines.`
      });
    } else if (totalChangedLines > config.prSize.warnAt) {
      findings.push({
        ruleId: 'pr-size',
        severity: 'warn',
        message: `PR size (${totalChangedLines} lines changed) exceeds the recommended threshold of ${config.prSize.warnAt} lines. Consider breaking this into smaller PRs.`
      });
    }
  }

  // 3. Linked Issue (FR-4.4)
  if (config.linkedIssue.enabled) {
    const issueLinkRegex = /\b(close|closes|closed|fix|fixes|fixed|resolve|resolves|resolved)\s+#\d+\b/i;
    const body = pr.body || '';
    if (!issueLinkRegex.test(body)) {
      const severity = config.linkedIssue.severity;
      const message = 'PR description does not reference a linked issue (e.g. "Fixes #123" or "Closes #456").';
      findings.push({
        ruleId: 'linked-issue',
        severity,
        message
      });
    }
  }

  // 4. PR Description non-empty & length (FR-4.2)
  const desc = (pr.body || '').trim();
  if (desc.length < 20) {
    findings.push({
      ruleId: 'pr-description',
      severity: 'warn',
      message: 'PR description is missing or too brief (minimum 20 characters recommended).'
    });
  }

  // 5. Tests Changed (FR-4.5)
  if (config.testsChanged.enabled) {
    const srcPaths = config.testsChanged.srcPaths;
    const testPaths = config.testsChanged.testPaths;

    const touchedSrc = pr.changedFiles.some((f) =>
      srcPaths.some((p) => f.filename.startsWith(p) || f.filename.includes(p))
    );
    const touchedTests = pr.changedFiles.some((f) =>
      testPaths.some((p) => f.filename.includes(p))
    );

    if (touchedSrc && !touchedTests) {
      findings.push({
        ruleId: 'tests-changed',
        severity: config.testsChanged.severity,
        message: 'Source code files were modified without accompanying changes in test files.'
      });
    }
  }

  // 6. Forbidden Files (FR-4.7)
  if (config.forbiddenFiles && config.forbiddenFiles.length > 0) {
    for (const file of pr.changedFiles) {
      for (const pattern of config.forbiddenFiles) {
        let isMatch = false;
        if (pattern.startsWith('*.')) {
          isMatch = file.filename.endsWith(pattern.slice(1));
        } else {
          isMatch = file.filename === pattern || file.filename.endsWith(`/${pattern}`);
        }

        if (isMatch) {
          findings.push({
            ruleId: 'forbidden-files',
            severity: 'fail',
            message: `Forbidden file touched: "${file.filename}" matches forbidden rule "${pattern}"`,
            file: file.filename,
            line: 1
          });
          annotations.push({
            path: file.filename,
            start_line: 1,
            end_line: 1,
            annotation_level: 'failure',
            title: 'Forbidden File Modified',
            message: `Modifying "${file.filename}" is forbidden by repository policy.`
          });
        }
      }
    }
  }

  // 7. Secret Scanning on Added Lines (FR-4.6)
  if (config.secretScan.enabled) {
    for (const file of pr.changedFiles) {
      if (!file.patch) continue;
      const lines = file.patch.split('\n');
      let currentLine = 1;

      for (const line of lines) {
        if (line.startsWith('@@')) {
          // Parse hunk header @@ -start,len +start,len @@
          const match = line.match(/\+([0-9]+)/);
          if (match) {
            currentLine = parseInt(match[1], 10);
          }
          continue;
        }

        if (line.startsWith('+') && !line.startsWith('+++')) {
          const addedContent = line.substring(1);
          for (const { name, pattern } of SECRET_PATTERNS) {
            pattern.lastIndex = 0;
            if (pattern.test(addedContent)) {
              const masked = maskSecretString(addedContent);
              findings.push({
                ruleId: 'secret-scan',
                severity: 'fail',
                message: `Potential ${name} detected: ${masked.trim()}`,
                file: file.filename,
                line: currentLine
              });
              annotations.push({
                path: file.filename,
                start_line: currentLine,
                end_line: currentLine,
                annotation_level: 'failure',
                title: `Secret Detected: ${name}`,
                message: `Potential credential or secret detected on this line. Value has been masked: ${masked.trim()}`
              });
            }
          }
          currentLine++;
        } else if (!line.startsWith('-')) {
          currentLine++;
        }
      }
    }
  }

  // Calculate conclusion: fail if any failure finding, neutral if warning, success otherwise
  const hasFailure = findings.some((f) => f.severity === 'fail');
  const hasWarning = findings.some((f) => f.severity === 'warn');

  let conclusion: 'success' | 'failure' | 'neutral' = 'success';
  if (hasFailure) {
    conclusion = 'failure';
  } else if (hasWarning) {
    conclusion = 'neutral';
  }

  const title =
    conclusion === 'success'
      ? 'RepoPilot Checks Passed'
      : conclusion === 'failure'
        ? `RepoPilot Checks Failed (${findings.filter((f) => f.severity === 'fail').length} issues)`
        : `RepoPilot Checks Passed with Warnings (${findings.length} notices)`;

  let summary = `### RepoPilot Quality Gate Summary\n\n`;
  if (findings.length === 0) {
    summary += `✅ All checks passed successfully! PR title, size, test coverage, and security policies are satisfied.`;
  } else {
    summary += `| Rule | Severity | Message |\n|---|---|---|\n`;
    for (const f of findings) {
      const badge = f.severity === 'fail' ? '❌ **FAIL**' : '⚠️ **WARN**';
      const loc = f.file ? ` (${f.file}${f.line ? `:${f.line}` : ''})` : '';
      summary += `| \`${f.ruleId}\` | ${badge} | ${f.message}${loc} |\n`;
    }
  }

  return {
    conclusion,
    title,
    summary,
    annotations: annotations.slice(0, 50), // Cap at 50 per GitHub API limit (FR-4.9)
    findings
  };
}
