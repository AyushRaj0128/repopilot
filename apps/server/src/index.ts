import { createApp } from './app.js';
import { env } from './config/env.js';
import { rootLogger } from './utils/logger.js';

const app = createApp();

app.listen(env.PORT, () => {
  rootLogger.info({ port: env.PORT, env: env.NODE_ENV }, `RepoPilot server running on http://localhost:${env.PORT}`);
});
