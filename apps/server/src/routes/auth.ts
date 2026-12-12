import { Router, Request, Response } from 'express';
import { User } from '../models/user.model.js';
import { env } from '../config/env.js';
import { rootLogger } from '../utils/logger.js';

export const authRouter = Router();

authRouter.get('/github', (_req: Request, res: Response) => {
  const redirectUri = `${env.DASHBOARD_URL}/api/auth/callback`;
  const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${env.GITHUB_CLIENT_ID}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&scope=read:user,repo`;

  res.redirect(githubAuthUrl);
});

authRouter.get('/callback', async (req: Request, res: Response) => {
  const code = req.query.code as string;
  if (!code) {
    res.redirect(`${env.DASHBOARD_URL}/login?error=missing_code`);
    return;
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code
      })
    });

    const tokenData: any = await tokenRes.json();
    const accessToken = tokenData.access_token;
    if (!accessToken) {
      throw new Error(tokenData.error_description || 'Failed to exchange token');
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'RepoPilot'
      }
    });

    const ghUser: any = await userRes.json();

    const user = await User.findOneAndUpdate(
      { githubId: ghUser.id },
      {
        githubId: ghUser.id,
        login: ghUser.login,
        avatarUrl: ghUser.avatar_url,
        roles: ['admin', 'user'],
        lastLoginAt: new Date()
      },
      { upsert: true, new: true }
    );

    res.cookie('repopilot_user', JSON.stringify({ id: user.id, login: user.login, githubId: user.githubId, roles: user.roles }), {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.redirect(`${env.DASHBOARD_URL}/`);
  } catch (err) {
    rootLogger.error({ err }, 'OAuth callback failed');
    res.redirect(`${env.DASHBOARD_URL}/login?error=oauth_failed`);
  }
});

authRouter.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('repopilot_user');
  res.status(200).json({ status: 'ok' });
});
