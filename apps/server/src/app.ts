import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { handleGitHubWebhook } from './webhooks/webhookHandler.js';
import { apiRouter } from './routes/api.js';
import { authRouter } from './routes/auth.js';
import { rootLogger } from './utils/logger.js';

export function createApp(): express.Application {
  const app = express();

  // 1. Security Headers (Section 9.3)
  app.use(helmet());

  // 2. CORS restricted to DASHBOARD_URL (Section 9.3)
  app.use(
    cors({
      origin: env.DASHBOARD_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
    })
  );

  app.use(cookieParser(env.SESSION_SECRET));

  // 3. Webhook raw body middleware (5MB limit per FR-9.3)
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
      // Parse body if it was raw buffer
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

  // 4. Rate limiting on /api (100 requests per 15 minutes per IP - Section 9.3)
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 10000 : 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Rate limit exceeded, please try again later.'
      }
    }
  });

  // 5. Standard JSON body parser for /api routes
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // 6. Routes
  app.use('/', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api', apiLimiter, apiRouter);

  // 7. 404 Handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found'
      }
    });
  });

  // 8. Global Error Handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    rootLogger.error({ err }, 'Unhandled request error');
    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message
      }
    });
  });

  return app;
}
