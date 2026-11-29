import { z } from 'zod';

export const LabelRuleSchema = z.object({
  label: z.string(),
  match: z.string()
});

export const LabelsConfigSchema = z.object({
  mode: z.enum(['rules', 'ai']).default('rules'),
  autoCreate: z.boolean().default(true),
  allowed: z.array(z.string()).default([
    'bug',
    'enhancement',
    'question',
    'documentation',
    'needs-triage'
  ]),
  rules: z.array(LabelRuleSchema).default([
    { label: 'bug', match: 'crash|error|exception|fails' },
    { label: 'question', match: 'how do I|question|how to' },
    { label: 'enhancement', match: 'feature|add support|request' },
    { label: 'documentation', match: 'docs|readme|typo|documentation' }
  ])
});

export const PrSummaryConfigSchema = z.object({
  enabled: z.boolean().default(true),
  onSynchronize: z.boolean().default(false),
  skipDrafts: z.boolean().default(true),
  maxDiffTokens: z.number().default(6000),
  ignoreAuthors: z.array(z.string()).default(['dependabot[bot]'])
});

export const ChecksConfigSchema = z.object({
  titleFormat: z.object({
    enabled: z.boolean().default(true),
    severity: z.enum(['warn', 'fail']).default('fail'),
    pattern: z.string().default('^(feat|fix|docs|chore|refactor|test|ci|perf|build)(\\(.+\\))?: .+')
  }).default({}),
  prSize: z.object({
    enabled: z.boolean().default(true),
    warnAt: z.number().default(500),
    failAt: z.number().default(1500)
  }).default({}),
  linkedIssue: z.object({
    enabled: z.boolean().default(true),
    severity: z.enum(['warn', 'fail']).default('warn')
  }).default({}),
  testsChanged: z.object({
    enabled: z.boolean().default(true),
    severity: z.enum(['warn', 'fail']).default('warn'),
    srcPaths: z.array(z.string()).default(['src/']),
    testPaths: z.array(z.string()).default(['test/', '.test.', '.spec.'])
  }).default({}),
  secretScan: z.object({
    enabled: z.boolean().default(true)
  }).default({}),
  forbiddenFiles: z.array(z.string()).default(['.env', '*.pem'])
});

export const DigestConfigSchema = z.object({
  frequency: z.enum(['daily', 'weekly']).default('weekly'),
  day: z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']).default('monday'),
  time: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).default('09:00'),
  timezone: z.string().default('Asia/Kolkata'),
  destinations: z.array(z.enum(['slack', 'discord'])).default([]),
  postEmpty: z.boolean().default(false),
  staleIssueDays: z.number().default(30),
  stalePrReviewDays: z.number().default(3)
});

export const NotificationsConfigSchema = z.object({
  realtime: z.array(z.string()).default(['high_risk_pr', 'main_check_failed', 'release'])
});

export const RepoPilotConfigSchema = z.object({
  version: z.number().default(1),
  labels: LabelsConfigSchema.default({}),
  prSummary: PrSummaryConfigSchema.default({}),
  checks: ChecksConfigSchema.default({}),
  digest: DigestConfigSchema.default({}),
  notifications: NotificationsConfigSchema.default({})
});

export type RepoPilotConfig = z.infer<typeof RepoPilotConfigSchema>;
export type LabelRule = z.infer<typeof LabelRuleSchema>;
export type LabelsConfig = z.infer<typeof LabelsConfigSchema>;
export type PrSummaryConfig = z.infer<typeof PrSummaryConfigSchema>;
export type ChecksConfig = z.infer<typeof ChecksConfigSchema>;
export type DigestConfig = z.infer<typeof DigestConfigSchema>;
export type NotificationsConfig = z.infer<typeof NotificationsConfigSchema>;

export const DEFAULT_CONFIG: RepoPilotConfig = RepoPilotConfigSchema.parse({});
