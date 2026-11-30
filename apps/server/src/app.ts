import express, { Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { handleGitHubWebhook } from './webhooks/webhookHandler.js';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.DASHBOARD_URL,
      credentials: true
    })
  );

  // Webhook raw body middleware (5MB limit per FR-9.3)
  app.post(
    '/webhooks/github',
    express.raw({
      type: '*/*',
      limit: '5mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      }
    }),
    (req: any, _res, next) => {
      if (Buffer.isBuffer(req.body) || Buffer.isBuffer(req.rawBody)) {
        try {
          const rawStr = (req.rawBody || req.body).toString('utf-8');
          req.body = JSON.parse(rawStr);
        } catch {
          req.body = {};
        }
      }
      next();
    },
    handleGitHubWebhook
  );

  app.use(express.json());

  // Mount health check endpoints
  app.use('/', healthRouter);

  // 404 Handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found'
      }
    });
  });

  return app;
}
