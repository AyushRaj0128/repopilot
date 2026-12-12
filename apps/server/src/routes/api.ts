import { Router, Request, Response } from 'express';
import { requireAuth, requireAdmin } from './authMiddleware.js';
import { Repository } from '../models/repository.model.js';
import { ActivityLog } from '../models/activityLog.model.js';
import { Digest } from '../models/digest.model.js';
import { Destination } from '../models/destination.model.js';
import { WebhookDelivery } from '../models/webhookDelivery.model.js';
import { encrypt } from '../utils/encryption.js';
import { RepoPilotConfigSchema } from '@repopilot/shared';
import { generateAndSendDigest } from '../digest/digestService.js';
import { getAllQueuesStats, retryFailedJob, QUEUE_NAMES } from '../queues/queueManager.js';
import { z } from 'zod';

export const apiRouter = Router();

// Apply auth to all /api routes
apiRouter.use(requireAuth);

/**
 * GET /api/me - Current user profile
 */
apiRouter.get('/me', (req: Request, res: Response) => {
  res.json({
    user: req.user
  });
});

/**
 * GET /api/repos - List accessible repos
 */
apiRouter.get('/repos', async (req: Request, res: Response) => {
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '20', 10)));
  const skip = (page - 1) * limit;

  const [repos, total] = await Promise.all([
    Repository.find().sort({ fullName: 1 }).skip(skip).limit(limit),
    Repository.countDocuments()
  ]);

  res.json({
    data: repos,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit)
  });
});

/**
 * GET /api/repos/:id - Single repo details
 */
apiRouter.get('/repos/:id', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const repo = await Repository.findOne({ repoId });

  if (!repo) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
    return;
  }

  res.json({ repo });
});

/**
 * GET /api/repos/:id/settings - Read repo settings
 */
apiRouter.get('/repos/:id/settings', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const repo = await Repository.findOne({ repoId });

  if (!repo) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
    return;
  }

  res.json({
    settings: repo.settings,
    configSource: repo.configSource,
    configError: repo.configError,
    paused: repo.paused
  });
});

/**
 * PUT /api/repos/:id/settings - Update repo settings
 */
apiRouter.put('/repos/:id/settings', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const parseResult = RepoPilotConfigSchema.safeParse(req.body);

  if (!parseResult.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid configuration payload',
        details: parseResult.error.format()
      }
    });
    return;
  }

  const repo = await Repository.findOneAndUpdate(
    { repoId },
    {
      settings: parseResult.data,
      configSource: 'dashboard',
      configError: null
    },
    { new: true }
  );

  if (!repo) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
    return;
  }

  res.json({ settings: repo.settings, configSource: repo.configSource });
});

/**
 * POST /api/repos/:id/pause - Pause automation
 */
apiRouter.post('/repos/:id/pause', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const repo = await Repository.findOneAndUpdate({ repoId }, { paused: true }, { new: true });

  if (!repo) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
    return;
  }

  res.json({ status: 'paused', repoId });
});

/**
 * POST /api/repos/:id/resume - Resume automation
 */
apiRouter.post('/repos/:id/resume', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const repo = await Repository.findOneAndUpdate({ repoId }, { paused: false }, { new: true });

  if (!repo) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
    return;
  }

  res.json({ status: 'active', repoId });
});

/**
 * GET /api/repos/:id/activity - Paginated activity log
 */
apiRouter.get('/repos/:id/activity', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '20', 10)));
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    ActivityLog.find({ repoId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    ActivityLog.countDocuments({ repoId })
  ]);

  res.json({
    data: logs,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit)
  });
});

/**
 * GET /api/repos/:id/digests - Digest history
 */
apiRouter.get('/repos/:id/digests', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '20', 10)));
  const skip = (page - 1) * limit;

  const [digests, total] = await Promise.all([
    Digest.find({ repoId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Digest.countDocuments({ repoId })
  ]);

  res.json({
    data: digests,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit)
  });
});

/**
 * POST /api/repos/:id/digests/test - Send test digest immediately
 */
apiRouter.post('/api/repos/:id/digests/test', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const result = await generateAndSendDigest(repoId, { forceSend: true });

  if (result.success) {
    res.json({ status: 'sent', digestId: result.digestId });
  } else {
    res.status(500).json({ error: { code: 'DIGEST_FAILED', message: result.reason || 'Failed to send digest' } });
  }
});

// Also support route without /api prefix when mounted inside apiRouter
apiRouter.post('/repos/:id/digests/test', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const result = await generateAndSendDigest(repoId, { forceSend: true });

  if (result.success) {
    res.json({ status: 'sent', digestId: result.digestId });
  } else {
    res.status(500).json({ error: { code: 'DIGEST_FAILED', message: result.reason || 'Failed to send digest' } });
  }
});

/**
 * GET /api/repos/:id/destinations - List configured notification destinations
 */
apiRouter.get('/repos/:id/destinations', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const destinations = await Destination.find({ repoId }).select('-encryptedUrl');
  res.json({ destinations });
});

/**
 * POST /api/repos/:id/destinations - Add notification destination
 */
const AddDestinationSchema = z.object({
  type: z.enum(['slack', 'discord']),
  webhookUrl: z.string().url(),
  label: z.string().optional()
});

apiRouter.post('/repos/:id/destinations', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const parsed = AddDestinationSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid destination payload', details: parsed.error.issues }
    });
    return;
  }

  const encryptedUrl = encrypt(parsed.data.webhookUrl);
  const destination = await Destination.create({
    repoId,
    type: parsed.data.type,
    encryptedUrl,
    label: parsed.data.label
  });

  res.status(201).json({
    id: destination.id,
    repoId: destination.repoId,
    type: destination.type,
    label: destination.label
  });
});

/**
 * DELETE /api/repos/:id/destinations/:destId
 */
apiRouter.delete('/repos/:id/destinations/:destId', async (req: Request, res: Response) => {
  const repoId = parseInt(req.params.id, 10);
  const destId = req.params.destId;

  await Destination.deleteOne({ _id: destId, repoId });
  res.json({ status: 'deleted' });
});

/**
 * GET /api/admin/queues - Queue depth and stats
 */
apiRouter.get('/admin/queues', requireAdmin, async (_req: Request, res: Response) => {
  const stats = await getAllQueuesStats();
  const lastDelivery = await WebhookDelivery.findOne().sort({ receivedAt: -1 });

  res.json({
    queues: stats,
    lastWebhookReceivedAt: lastDelivery?.receivedAt
  });
});

/**
 * POST /api/admin/jobs/:id/retry - Retry failed job
 */
apiRouter.post('/admin/jobs/:id/retry', requireAdmin, async (req: Request, res: Response) => {
  const jobId = req.params.id;
  const queueName = (req.body.queueName as any) || QUEUE_NAMES.WEBHOOK_EVENTS;

  const success = await retryFailedJob(queueName, jobId);
  if (success) {
    res.json({ status: 'retried', jobId });
  } else {
    res.status(404).json({ error: { code: 'JOB_NOT_FOUND', message: 'Failed job not found or cannot be retried' } });
  }
});
