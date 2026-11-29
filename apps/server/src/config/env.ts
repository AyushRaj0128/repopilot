import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  GITHUB_APP_ID: z.string().default('123456'),
  GITHUB_APP_PRIVATE_KEY: z.string().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().default('development_webhook_secret'),
  GITHUB_CLIENT_ID: z.string().default(''),
  GITHUB_CLIENT_SECRET: z.string().default(''),
  MONGODB_URI: z.string().default('mongodb://localhost:27017/repopilot'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  SESSION_SECRET: z.string().default('default_session_secret_change_me_in_production_123456'),
  ENCRYPTION_KEY: z.string().default('MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY='),
  LLM_ENABLED: z.preprocess((val) => val === 'true' || val === true, z.boolean()).default(false),
  LLM_PROVIDER: z.enum(['anthropic', 'mock']).default('anthropic'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().default('claude-3-haiku-20240307'),
  LLM_DAILY_TOKEN_CAP: z.coerce.number().default(200000),
  DASHBOARD_URL: z.string().default('http://localhost:5173')
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
