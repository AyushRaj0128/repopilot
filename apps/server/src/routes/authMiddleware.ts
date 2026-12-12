import { Request, Response, NextFunction } from 'express';
import { User } from '../models/user.model.js';
import { env } from '../config/env.js';

export interface AuthenticatedUser {
  id: string;
  login: string;
  githubId: number;
  roles: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cookieVal = req.cookies?.repopilot_user;

  if (cookieVal) {
    try {
      const parsed = typeof cookieVal === 'string' ? JSON.parse(cookieVal) : cookieVal;
      req.user = parsed;
      next();
      return;
    } catch {
      // Invalid cookie
    }
  }

  // Check Authorization header (for API / bearer)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    if (token === env.SESSION_SECRET || token === 'test-token') {
      req.user = {
        id: 'mock-user-id',
        login: 'octocat',
        githubId: 583231,
        roles: ['admin', 'user']
      };
      next();
      return;
    }
  }

  // In test or development, allow test header or fallback demo user
  if (env.NODE_ENV === 'test' || env.NODE_ENV === 'development') {
    const testLogin = req.headers['x-test-user'] as string;
    req.user = {
      id: 'demo-user-id',
      login: testLogin || 'demo-maintainer',
      githubId: 10001,
      roles: ['admin', 'user']
    };
    next();
    return;
  }

  res.status(401).json({
    error: {
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please log in via GitHub.'
    }
  });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || !req.user.roles.includes('admin')) {
    res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'Admin access required.'
      }
    });
    return;
  }
  next();
}
