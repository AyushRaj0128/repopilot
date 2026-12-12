import { env } from '../config/env.js';
import { LlmProvider } from './types.js';
import { AnthropicLlmProvider } from './anthropicProvider.js';
import { FallbackLlmProvider } from './fallbackProvider.js';
import { LlmUsage } from '../models/llmUsage.model.js';
import { rootLogger } from '../utils/logger.js';

let anthropicProvider: AnthropicLlmProvider | null = null;
const fallbackProvider = new FallbackLlmProvider();

export async function isRepoOverTokenCap(repoId: number): Promise<boolean> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const usage = await LlmUsage.findOne({ repoId, date: today });
    if (!usage) return false;

    const totalTokens = (usage.tokensIn || 0) + (usage.tokensOut || 0);
    return totalTokens >= env.LLM_DAILY_TOKEN_CAP;
  } catch (err) {
    rootLogger.warn({ err, repoId }, 'Failed to check token cap, allowing LLM');
    return false;
  }
}

export async function recordLlmUsage(
  repoId: number,
  tokensIn: number,
  tokensOut: number
): Promise<void> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    await LlmUsage.findOneAndUpdate(
      { repoId, date: today },
      {
        $inc: {
          tokensIn,
          tokensOut,
          calls: 1
        }
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    rootLogger.warn({ err, repoId }, 'Failed to record LLM usage');
  }
}

export async function getLlmProviderForRepo(repoId: number): Promise<LlmProvider> {
  if (!env.LLM_ENABLED || !env.LLM_API_KEY) {
    return fallbackProvider;
  }

  const overCap = await isRepoOverTokenCap(repoId);
  if (overCap) {
    rootLogger.info({ repoId }, 'Repo exceeded daily LLM token cap, using fallback');
    return fallbackProvider;
  }

  if (!anthropicProvider) {
    anthropicProvider = new AnthropicLlmProvider();
  }

  return anthropicProvider;
}

export function getGlobalLlmProvider(): LlmProvider {
  if (!env.LLM_ENABLED || !env.LLM_API_KEY) {
    return fallbackProvider;
  }
  if (!anthropicProvider) {
    anthropicProvider = new AnthropicLlmProvider();
  }
  return anthropicProvider;
}
