import { IssueInput, PrInput, PrSummary, DigestStats } from '@repopilot/shared';
import { z } from 'zod';

export const ClassifyIssueResponseSchema = z.object({
  labels: z.array(z.string()),
  confidence: z.number().min(0).max(1)
});

export type ClassifyIssueResponse = z.infer<typeof ClassifyIssueResponseSchema>;

export const PrSummaryResponseSchema = z.object({
  tldr: z.string(),
  whatChanged: z.array(
    z.object({
      area: z.string(),
      description: z.string()
    })
  ),
  riskLevel: z.enum(['Low', 'Medium', 'High']),
  riskReason: z.string(),
  suggestedReviewers: z.array(z.string()).optional(),
  testingNotes: z.string()
});

export interface LlmProvider {
  classifyIssue(input: IssueInput, allowed: string[]): Promise<ClassifyIssueResponse>;
  summarizePr(input: PrInput): Promise<PrSummary>;
  writeDigestHighlights(stats: DigestStats): Promise<string>;
}
