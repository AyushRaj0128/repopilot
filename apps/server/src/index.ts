import mongoose from 'mongoose';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { rootLogger } from './utils/logger.js';
import { startAllWorkers, stopAllWorkers } from './workers/index.js';
import { scheduleAllActiveDigests } from './digest/digestScheduler.js';

async function bootstrap() {
  try {
    rootLogger.info('Starting RepoPilot server...');

    // 1. Connect to MongoDB
    if (env.MONGODB_URI) {
      try {
        await mongoose.connect(env.MONGODB_URI);
        rootLogger.info('Connected to MongoDB');
      } catch (err) {
        rootLogger.warn({ err }, 'Could not connect to MongoDB on startup (operating in degraded mode)');
      }
    }

    // 2. Start Background Workers
    startAllWorkers();

    // 3. Schedule Repeatable Digest Jobs
    try {
      await scheduleAllActiveDigests();
    } catch (err) {
      rootLogger.warn({ err }, 'Error setting up scheduled digests');
    }

    // 4. Start HTTP Server
    const app = createApp();
    const server = app.listen(env.PORT, () => {
      rootLogger.info({ port: env.PORT, env: env.NODE_ENV }, `RepoPilot is running on http://localhost:${env.PORT}`);
    });

    // 5. Graceful Shutdown (Section 7)
    const handleShutdown = async (signal: string) => {
      rootLogger.info({ signal }, 'Shutdown signal received, shutting down gracefully...');

      server.close(async () => {
        rootLogger.info('HTTP server closed');

        try {
          await stopAllWorkers();
          if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
            rootLogger.info('MongoDB disconnected');
          }
        } catch (err) {
          rootLogger.error({ err }, 'Error during graceful shutdown');
        }

        process.exit(0);
      });

      // Force exit if graceful shutdown takes longer than 15s
      setTimeout(() => {
        rootLogger.error('Graceful shutdown timeout exceeded, forcing exit');
        process.exit(1);
      }, 15000);
    };

    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    process.on('SIGINT', () => handleShutdown('SIGINT'));
  } catch (err) {
    rootLogger.fatal({ err }, 'Fatal startup failure');
    process.exit(1);
  }
}

bootstrap();
