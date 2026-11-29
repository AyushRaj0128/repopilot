export type Severity = 'warn' | 'fail';

export interface CheckAnnotation {
  path?: string;
  start_line: number;
  end_line: number;
  start_column?: number;
  end_column?: number;
  annotation_level: 'notice' | 'warning' | 'failure';
  message: string;
  title?: string;
  raw_details?: string;
}

export interface CheckFinding {
  ruleId: string;
  severity: Severity;
  message: string;
  file?: string;
  line?: number;
}

export interface CheckRunResult {
  conclusion: 'success' | 'failure' | 'neutral';
  title: string;
  summary: string;
  text?: string;
  annotations: CheckAnnotation[];
  findings: CheckFinding[];
}

export interface IssueInput {
  title: string;
  body?: string;
  author: string;
}

export interface PrChangedFile {
  filename: string;
  status: 'added' | 'removed' | 'modified' | 'renamed';
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface PrInput {
  number: number;
  title: string;
  body?: string;
  author: string;
  baseBranch: string;
  headBranch: string;
  changedFiles: PrChangedFile[];
  totalAdditions: number;
  totalDeletions: number;
  diffSummary?: string;
}

export interface PrSummary {
  tldr: string;
  whatChanged: { area: string; description: string }[];
  riskLevel: 'Low' | 'Medium' | 'High';
  riskReason: string;
  suggestedReviewers?: string[];
  testingNotes: string;
  tokensUsed?: number;
}

export interface DigestStats {
  repoFullName: string;
  periodStart: string;
  periodEnd: string;
  frequency: 'daily' | 'weekly';
  prsOpened: { number: number; title: string; url: string; author: string }[];
  prsMerged: { number: number; title: string; url: string; author: string }[];
  prsClosed: { number: number; title: string; url: string; author: string }[];
  stalePrs: { number: number; title: string; url: string; daysWaiting: number }[];
  issuesOpened: { number: number; title: string; url: string; author: string }[];
  issuesClosed: { number: number; title: string; url: string; author: string }[];
  topLabels: { name: string; count: number }[];
  staleIssues: { number: number; title: string; url: string; daysIdle: number }[];
  topContributors: { login: string; mergedPrs: number; reviews: number }[];
  avgTimeToFirstReviewHours?: number;
  avgTimeToMergeHours?: number;
  releases: { name: string; tagName: string; publishedAt: string; url: string }[];
  failedChecksCount: number;
  highlights?: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface QueueJobStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
}

export interface QueuesHealthResponse {
  queues: Record<string, QueueJobStats>;
  lastWebhookReceivedAt?: string;
}
