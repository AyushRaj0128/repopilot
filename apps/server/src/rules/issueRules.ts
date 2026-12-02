import { LabelsConfig } from '@repopilot/shared';

export interface IssueEvaluationInput {
  title: string;
  body?: string;
  existingLabels?: string[];
  removedByHuman?: string[];
}

export interface IssueEvaluationResult {
  labelsToAdd: string[];
  matchedRules: string[];
  needsTriage: boolean;
  missingReproSteps: boolean;
}

/**
 * Evaluates issue title and body against configured rules and allowed list
 */
export function evaluateIssueLabels(
  input: IssueEvaluationInput,
  config: LabelsConfig
): IssueEvaluationResult {
  const content = `${input.title}\n${input.body || ''}`;
  const matchedLabels = new Set<string>();
  const matchedRules: string[] = [];

  for (const rule of config.rules) {
    try {
      const regex = new RegExp(rule.match, 'i');
      if (regex.test(content)) {
        matchedLabels.add(rule.label);
        matchedRules.push(rule.label);
      }
    } catch {
      // Invalid regex pattern, skip safely
    }
  }

  // Filter against allowed labels list
  const allowedSet = new Set(config.allowed);
  const filteredLabels = Array.from(matchedLabels).filter((label) => allowedSet.has(label));

  // If no match found, apply needs-triage if allowed
  let needsTriage = false;
  if (filteredLabels.length === 0) {
    if (allowedSet.has('needs-triage')) {
      filteredLabels.push('needs-triage');
      needsTriage = true;
    }
  }

  // Respect labels previously removed by a human maintainer (FR-2.7)
  const removedSet = new Set(input.removedByHuman || []);
  const existingSet = new Set(input.existingLabels || []);

  const labelsToAdd = filteredLabels.filter(
    (label) => !removedSet.has(label) && !existingSet.has(label)
  );

  // Check for missing reproduction steps in bug reports (FR-2.6)
  const isBug = filteredLabels.includes('bug');
  let missingReproSteps = false;
  if (isBug) {
    const lowerBody = (input.body || '').toLowerCase();
    const hasReproKeywords =
      lowerBody.includes('repro') ||
      lowerBody.includes('steps to reproduce') ||
      lowerBody.includes('how to reproduce') ||
      lowerBody.includes('reproduce') ||
      lowerBody.includes('behavior');
    if (!hasReproKeywords || (input.body || '').trim().length < 40) {
      missingReproSteps = true;
    }
  }

  return {
    labelsToAdd,
    matchedRules,
    needsTriage,
    missingReproSteps
  };
}

/**
 * Computes simple token similarity (Jaccard similarity on lowercased alphanumeric tokens)
 * for duplicate detection (FR-2.5)
 */
export function calculateTokenSimilarity(textA: string, textB: string): number {
  const tokenize = (text: string) => {
    return new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2)
    );
  };

  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);

  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      intersection++;
    }
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}
