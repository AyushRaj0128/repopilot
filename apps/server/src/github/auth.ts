import crypto from 'node:crypto';
import { App } from '@octokit/app';
import { Octokit } from '@octokit/rest';
import { env } from '../config/env.js';
import { rootLogger } from '../utils/logger.js';

let appInstance: App | null = null;

export function getGitHubApp(): App {
  if (appInstance) return appInstance;

  // Format private key if provided as base64 or escaped newlines
  let privateKey = env.GITHUB_APP_PRIVATE_KEY;
  if (privateKey) {
    if (!privateKey.includes('-----BEGIN') && !privateKey.includes('\n')) {
      try {
        const decoded = Buffer.from(privateKey, 'base64').toString('utf-8');
        if (decoded.includes('-----BEGIN')) {
          privateKey = decoded;
        }
      } catch {
        // use raw
      }
    } else {
      privateKey = privateKey.replace(/\\n/g, '\n');
    }
  }

  appInstance = new App({
    appId: env.GITHUB_APP_ID,
    privateKey: privateKey || 'MOCK_KEY',
    webhooks: {
      secret: env.GITHUB_WEBHOOK_SECRET
    }
  });

  return appInstance;
}

// Cache of installation Octokit instances
const installationOctokits = new Map<number, { client: Octokit; expiresAt: number }>();

export async function getInstallationClient(installationId: number): Promise<Octokit> {
  const cached = installationOctokits.get(installationId);
  const now = Date.now();
  if (cached && cached.expiresAt > now + 60000) {
    return cached.client;
  }

  const app = getGitHubApp();
  try {
    const octokit = await app.getInstallationOctokit(installationId);
    // Installation tokens typically last 1 hour. Cache for 50 minutes.
    installationOctokits.set(installationId, {
      client: octokit as unknown as Octokit,
      expiresAt: now + 50 * 60 * 1000
    });
    return octokit as unknown as Octokit;
  } catch (error) {
    rootLogger.error({ err: error, installationId }, 'Failed to get installation Octokit client');
    throw error;
  }
}

/**
 * Constant-time signature verification for GitHub webhooks
 * X-Hub-Signature-256: sha256=<hex>
 */
export function verifyWebhookSignature(payload: string | Buffer, signatureHeader: string | undefined, secret: string = env.GITHUB_WEBHOOK_SECRET): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const signature = signatureHeader.slice('sha256='.length);
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload);
  const digest = hmac.digest('hex');

  if (signature.length !== digest.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(digest, 'hex'));
}

/**
 * Checks if sender is a bot to avoid infinite loops (FR-1.5)
 */
export function isBotEvent(senderLogin?: string, senderType?: string): boolean {
  if (!senderLogin) return false;
  if (senderType === 'Bot') return true;
  if (senderLogin.endsWith('[bot]')) return true;
  if (senderLogin.toLowerCase() === 'repopilot' || senderLogin.toLowerCase() === 'repopilot[bot]') return true;
  return false;
}
