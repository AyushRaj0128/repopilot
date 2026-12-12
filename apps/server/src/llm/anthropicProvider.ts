import Anthropic from '@anthropic-ai/sdk';
import { IssueInput, PrInput, PrSummary, DigestStats } from '@repopilot/shared';
import {
  LlmProvider,
  ClassifyIssueResponse,
  ClassifyIssueResponseSchema,
  PrSummaryResponseSchema
} from './types.js';
import { buildClassifyIssuePrompt } from './prompts/classifyIssue.v1.js';
import { buildSummarizePrPrompt } from './prompts/summarizePr.v1.js';
import { buildDigestHighlightsPrompt } from './prompts/digestHighlights.v1.js';
import { FallbackLlmProvider } from './fallbackProvider.js';
import { rootLogger } from '../utils/logger.js';
import { env } from '../config/env.js';

export class AnthropicLlmProvider implements LlmProvider {
  private client: Anthropic;
  private fallback: FallbackLlmProvider;
  private model: string;

  constructor(apiKey?: string, model?: string) {
    this.client = new Anthropic({
      apiKey: apiKey || env.LLM_API_KEY || 'mock-key',
      timeout: 20000 // 20s timeout requirement (Section 10)
    });
    this.fallback = new FallbackLlmProvider();
    this.model = model || env.LLM_MODEL || 'claude-3-haiku-20240307';
  }

  private cleanJson(raw: string): string {
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenceMatch) return fenceMatch[1].trim();
    return raw.trim();
  }

  async classifyIssue(input: IssueInput, allowed: string[]): Promise<ClassifyIssueResponse> {
    const { system, user } = buildClassifyIssuePrompt(input, allowed);

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.messages.create({
          model: this.model,
          max_tokens: 300,
          temperature: 0.1,
          system,
          messages: [{ role: 'user', content: user }]
        });

        const text = response.content[0]?.type === 'text' ? response.content[0].text : '';
        const parsed = JSON.parse(this.cleanJson(text));
        const validated = ClassifyIssueResponseSchema.parse(parsed);

        // Filter labels strictly to allowed list
        const allowedSet = new Set(allowed);
        validated.labels = validated.labels.filter((l) => allowedSet.has(l));

        return validated;
      } catch (err) {
        rootLogger.warn({ attempt, err }, 'Anthropic classifyIssue attempt failed');
        if (attempt === 2) break;
      }
    }

    return this.fallback.classifyIssue(input, allowed);
  }

  async summarizePr(input: PrInput): Promise<PrSummary> {
    const { system, user } = buildSummarizePrPrompt(input);

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.messages.create({
          model: this.model,
          max_tokens: 1000,
          temperature: 0.2,
          system,
          messages: [{ role: 'user', content: user }]
        });

        const text = response.content[0]?.type === 'text' ? response.content[0].text : '';
        const parsed = JSON.parse(this.cleanJson(text));
        const validated = PrSummaryResponseSchema.parse(parsed);

        const tokensUsed = (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0);

        return {
          ...validated,
          tokensUsed
        };
      } catch (err) {
        rootLogger.warn({ attempt, err }, 'Anthropic summarizePr attempt failed');
        if (attempt === 2) break;
      }
    }

    return this.fallback.summarizePr(input);
  }

  async writeDigestHighlights(stats: DigestStats): Promise<string> {
    const { system, user } = buildDigestHighlightsPrompt(stats);

    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 400,
        temperature: 0.3,
        system,
        messages: [{ role: 'user', content: user }]
      });

      const text = response.content[0]?.type === 'text' ? response.content[0].text : '';
      if (text.trim().length > 0) {
        return text.trim();
      }
    } catch (err) {
      rootLogger.warn({ err }, 'Anthropic writeDigestHighlights failed, falling back');
    }

    return this.fallback.writeDigestHighlights(stats);
  }
}
