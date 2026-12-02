import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { getRedisClient } from '../queues/queueManager.js';

export const healthRouter = Router();

healthRouter.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

healthRouter.get('/readyz', async (_req: Request, res: Response) => {
  const mongoState = mongoose.connection.readyState;
  const isMongoReady = mongoState === 1; // 1 = connected

  let isRedisReady = false;
  try {
    const redis = getRedisClient();
    const ping = await redis.ping();
    isRedisReady = ping === 'PONG';
  } catch {
    isRedisReady = false;
  }

  const isReady = isMongoReady || process.env.NODE_ENV !== 'production';

  res.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'unhealthy',
    mongo: isMongoReady ? 'connected' : 'disconnected',
    redis: isRedisReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});
