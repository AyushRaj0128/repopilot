import { describe, it, expect } from 'vitest';
import { RepoPilotConfigSchema, DEFAULT_CONFIG } from '@repopilot/shared';

describe('RepoPilot Configuration Schema', () => {
  it('supplies complete default configuration', () => {
    const config = RepoPilotConfigSchema.parse({});
    expect(config.version).toBe(1);
    expect(config.labels.mode).toBe('rules');
    expect(config.labels.allowed).toContain('bug');
    expect(config.checks.titleFormat.enabled).toBe(true);
    expect(config.digest.frequency).toBe('weekly');
    expect(config.digest.timezone).toBe('Asia/Kolkata');
  });

  it('validates partial user overrides properly', () => {
    const custom = {
      labels: {
        mode: 'ai',
        allowed: ['bug', 'feature']
      },
      checks: {
        prSize: { warnAt: 300, failAt: 1000 }
      }
    };

    const parsed = RepoPilotConfigSchema.parse(custom);
    expect(parsed.labels.mode).toBe('ai');
    expect(parsed.labels.allowed).toEqual(['bug', 'feature']);
    expect(parsed.checks.prSize.warnAt).toBe(300);
    expect(parsed.checks.prSize.failAt).toBe(1000);
    // Unspecified fields retain defaults
    expect(parsed.digest.time).toBe('09:00');
  });

  it('rejects invalid fields gracefully', () => {
    const invalid = {
      digest: {
        frequency: 'yearly' // Invalid enum
      }
    };

    const result = RepoPilotConfigSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});
