import { Notifier, NotificationMessage } from './types.js';
import { rootLogger } from '../utils/logger.js';

export class DiscordNotifier implements Notifier {
  async send(webhookUrl: string, message: NotificationMessage): Promise<void> {
    const MAX_DESC_LEN = 4000;
    let description = message.summary;
    if (description.length > MAX_DESC_LEN) {
      const moreLink = message.dashboardUrl ? `\n\n... [View details in RepoPilot Dashboard](${message.dashboardUrl})` : '... (truncated)';
      description = description.slice(0, MAX_DESC_LEN - moreLink.length) + moreLink;
    }

    const colorMap: Record<string, number> = {
      info: 0x3498db,    // Blue
      warn: 0xf39c12,    // Orange
      error: 0xe74c3c,   // Red
      success: 0x2ecc71  // Green
    };

    const embed: any = {
      title: message.title.slice(0, 256),
      description,
      color: colorMap[message.severity || 'info'] || 0x3498db,
      timestamp: new Date().toISOString()
    };

    if (message.url) {
      embed.url = message.url;
    }

    if (message.fields && message.fields.length > 0) {
      embed.fields = message.fields.slice(0, 25).map((f) => ({
        name: f.title.slice(0, 256),
        value: f.value.slice(0, 1024),
        inline: f.short ?? true
      }));
    }

    const payload = {
      username: 'RepoPilot',
      embeds: [embed]
    };

    let attempts = 0;
    while (attempts < 3) {
      attempts++;
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (res.status === 429) {
          const body: any = await res.json().catch(() => ({}));
          const retryAfterMs = (body.retry_after ? body.retry_after * 1000 : 5000);
          rootLogger.warn({ retryAfterMs, attempts }, 'Discord rate limited, waiting');
          await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
          continue;
        }

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Discord webhook returned status ${res.status}: ${body}`);
        }

        return;
      } catch (err) {
        if (attempts >= 3) {
          rootLogger.error({ err }, 'Failed to deliver Discord notification after retries');
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, attempts * 1000));
      }
    }
  }
}
