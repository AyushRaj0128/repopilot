import { Destination } from '../models/destination.model.js';
import { decrypt } from '../utils/encryption.js';
import { SlackNotifier } from './slackNotifier.js';
import { DiscordNotifier } from './discordNotifier.js';
import { NotificationMessage } from './types.js';
import { rootLogger } from '../utils/logger.js';
import { ActivityLog } from '../models/activityLog.model.js';

const slackNotifier = new SlackNotifier();
const discordNotifier = new DiscordNotifier();

export async function sendNotificationToDestinations(
  repoId: number,
  message: NotificationMessage,
  targetTypes?: ('slack' | 'discord')[]
): Promise<void> {
  try {
    const destinations = await Destination.find({ repoId });
    if (destinations.length === 0) {
      rootLogger.debug({ repoId }, 'No notification destinations configured for repo');
      return;
    }

    const promises = destinations.map(async (dest) => {
      if (targetTypes && targetTypes.length > 0 && !targetTypes.includes(dest.type)) {
        return;
      }

      try {
        const webhookUrl = decrypt(dest.encryptedUrl);
        if (dest.type === 'slack') {
          await slackNotifier.send(webhookUrl, message);
        } else if (dest.type === 'discord') {
          await discordNotifier.send(webhookUrl, message);
        }

        rootLogger.info({ repoId, type: dest.type }, 'Notification sent successfully');

        await ActivityLog.create({
          repoId,
          type: 'notification_sent',
          targetType: 'repository',
          detail: {
            destinationType: dest.type,
            title: message.title,
            severity: message.severity
          }
        });
      } catch (err) {
        // FR-10: Notification failure MUST NOT block other destinations
        rootLogger.error({ err, repoId, type: dest.type }, 'Failed to deliver notification to destination');
      }
    });

    await Promise.allSettled(promises);
  } catch (err) {
    rootLogger.error({ err, repoId }, 'Error dispatching notifications');
  }
}
