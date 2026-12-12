import { describe, it, expect } from 'vitest';
import { evaluateIssueLabels, calculateTokenSimilarity } from '../../src/rules/issueRules.js';
import { calculateSizeLabel, ALL_SIZE_LABELS } from '../../src/rules/sizeLabeler.js';
import { DEFAULT_CONFIG } from '@repopilot/shared';

describe('Issue Rules Engine', () => {
  const config = DEFAULT_CONFIG.labels;

  it('labels crashes as bug (Acceptance Criterion 2)', () => {
    const result = evaluateIssueLabels(
      {
        title: 'App crashes on login',
        body: 'When clicking submit, an exception occurs.'
      },
      config
    );

    expect(result.labelsToAdd).toContain('bug');
    expect(result.needsTriage).toBe(false);
  });

  it('labels questions and how-to as question', () => {
    const result = evaluateIssueLabels(
      {
        title: 'How do I configure custom webhooks?',
        body: 'Is there a guide for setting up Slack notifications?'
      },
      config
    );

    expect(result.labelsToAdd).toContain('question');
  });

  it('applies needs-triage when no rules match (Acceptance Criterion 2)', () => {
    const result = evaluateIssueLabels(
      {
        title: 'Random non-descriptive title with no keywords',
        body: 'Hello world lorem ipsum'
      },
      config
    );

    expect(result.labelsToAdd).toEqual(['needs-triage']);
    expect(result.needsTriage).toBe(true);
  });

  it('does not re-apply labels removed by human maintainers (FR-2.7)', () => {
    const result = evaluateIssueLabels(
      {
        title: 'Crash on login page',
        body: 'Exception thrown on button click',
        removedByHuman: ['bug']
      },
      config
    );

    expect(result.labelsToAdd).not.toContain('bug');
  });

  it('detects missing reproduction steps in bug reports (FR-2.6)', () => {
    const result = evaluateIssueLabels(
      {
        title: 'App crash',
        body: 'it broke'
      },
      config
    );

    expect(result.missingReproSteps).toBe(true);
  });

  it('computes token similarity for duplicate detection (FR-2.5)', () => {
    const textA = 'App crashes on login submit button';
    const textB = 'App crashes on login form submission';
    const score = calculateTokenSimilarity(textA, textB);
    expect(score).toBeGreaterThan(0.4);

    const unrelated = 'Add dark mode toggle in navbar';
    const lowScore = calculateTokenSimilarity(textA, unrelated);
    expect(lowScore).toBe(0);
  });
});

describe('Size Labeler', () => {
  it('correctly maps lines to sizes', () => {
    expect(calculateSizeLabel(5)).toBe('size/XS');
    expect(calculateSizeLabel(25)).toBe('size/S');
    expect(calculateSizeLabel(150)).toBe('size/M');
    expect(calculateSizeLabel(600)).toBe('size/L');
    expect(calculateSizeLabel(2000)).toBe('size/XL');
  });

  it('contains all standard size labels', () => {
    expect(ALL_SIZE_LABELS).toEqual(['size/XS', 'size/S', 'size/M', 'size/L', 'size/XL']);
  });
});
