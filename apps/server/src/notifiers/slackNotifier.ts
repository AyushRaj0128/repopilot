import { Notifier, NotificationMessage } from './types.js';
import { rootLogger } from '../utils/logger.js';

export class SlackNotifier implements Notifier {
  async send(webhookUrl: string, message: NotificationMessage): Promise<void> {
    const MAX_TEXT_LEN = 2900;
    let mainText = message.summary;
    if (mainText.length > MAX_TEXT_LEN) {
      const moreLink = message.dashboardUrl ? `\n\n... [View details in RepoPilot Dashboard](${message.dashboardUrl})` : '... (truncated)';
      mainText = mainText.slice(0, MAX_TEXT_LEN - moreLink.length) + moreLink;
    }

    const blocks: any[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: message.title.slice(0, 150),
          emoji: true
        }
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: mainText
        }
      }
    ];

    if (message.fields && message.fields.length > 0) {
      const slackFields = message.fields.slice(0, 10).map((f) => ({
        type: 'mrkdwn',
        text: `*${f.title}*\n${f.value}`
      }));
      blocks.push({
        type: 'section',
        fields: slackFields
      });
    }

    if (message.url) {
      blocks.push({
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: {
              type: 'plain_text',
              text: 'View on GitHub',
              emoji: true
            },
            url: message.url
          }
        ]
      });
    }

    const payload = {
      text: `${message.title}: ${message.summary.slice(0, 200)}`,
      blocks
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
          const retryAfterSec = parseInt(res.headers.get('Retry-After') || '5', 10);
          rootLogger.warn({ retryAfterSec, attempts }, 'Slack rate limited, waiting');
          await new Promise((resolve) => setTimeout(resolve, retryAfterSec * 1000));
          continue;
        }

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Slack webhook returned status ${res.status}: ${body}`);
        }

        return;
      } catch (err) {
        if (attempts >= 3) {
          rootLogger.error({ err }, 'Failed to deliver Slack notification after retries');
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, attempts * 1000));
      }
    }
  }
}
