/**
 * Express application factory.
 *
 * Separated from server startup (index.ts) so the app can be tested
 * in isolation without binding to a port.
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { config } from './config';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler } from './middleware/errorHandler';
import { healthRouter } from './routes/health';
import { chatRouter } from './routes/chat';
import { memoryDebugRouter } from './routes/memoryDebug';
import { authRouter } from './routes/auth';
import { onboardingRouter } from './routes/onboarding';
import { diagnosticsRouter } from './routes/diagnostics';
import { adminRouter } from './routes/admin';
import { momentsRouter } from './routes/moments';
import { analyticsRouter } from './routes/analytics';
import { founderRouter } from './routes/founder';
import { remindersRouter } from './routes/reminders';
import { memoryManagementRouter } from './routes/memoryManagement';
import { feedbackRouter } from './routes/feedback';
import { telemetryRouter } from './routes/telemetry';
import { exportRouter } from './routes/export';
import { betaAnalyticsRouter } from './routes/betaAnalytics';
import presenceRouter from './routes/presence';
import { visionRouter } from './routes/vision';
import { voiceRouter } from './routes/voice';
import { ambientRouter } from './routes/ambient';
import { deviceRuntimeRouter } from './routes/deviceRuntime';
import { dbHealthService } from './services/DatabaseHealthService';
import { degradedMode } from './services/DegradedModeService';
import { authenticateUser } from './middleware/auth';
import { logger } from './lib/logger';

export function createApp(): express.Application {
  const app = express();

  // ── Trust Proxy ──────────────────────────────────────────────────────────────
  // Render (and most cloud platforms) sit behind a load balancer that sets the
  // X-Forwarded-For header. Without trust proxy = 1, express-rate-limit throws a
  // ValidationError on every request and may block all incoming traffic.
  app.set('trust proxy', 1);

  // ── Security headers (Helmet) ────────────────────────────────────────────────
  // Sets X-Content-Type-Options, X-Frame-Options, Strict-Transport-Security, etc.
  app.use(helmet());

  // ── CORS ────────────────────────────────────────────────────────────────────
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g., curl, Postman, mobile apps)
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.cors.origins.includes(origin)) {
          callback(null, true);
        } else {
          logger.warn('CORS blocked origin', { origin });
          callback(new Error(`CORS: origin ${origin} not allowed`));
        }
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
      credentials: true,
    }),
  );

  // Limit body size — 10mb allows base64 image uploads (chat eye button + vision snaps)
  // Vision snap with dual images (front+rear at 0.3 quality) ~= 200-400kb base64 each
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: false, limit: '10mb' }));

  // ── Global rate limiter ──────────────────────────────────────────────────────
  // 1000 / 15 min — mobile clients poll chat history every 2s while waiting
  // for a reply (~450 GET /chat per window) plus presence/read. 100 was too low
  // and 429'd testers mid-conversation.
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please wait and try again.',
      },
    },
    skip: (req) => req.path === '/health' || req.path.startsWith('/health'),
  });
  app.use(globalLimiter);

  // ── Stricter rate limit for AI endpoints ─────────────────────────────────────
  // NVIDIA API has rate limits on free tier — protect it aggressively
  const chatLimiter = rateLimit({
    windowMs: 60 * 1000,        // 1 minute
    max: 10,                    // 10 AI requests per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'AI rate limit reached. Please wait a moment before sending another message.',
      },
    },
    // Only throttle the AI send (POST /chat). History polling, read receipts,
    // reactions, and thought fetches must not share this budget.
    skip: (req) => {
      if (req.method !== 'POST') return true;
      const path = (req.path || '/').replace(/\/$/, '') || '/';
      return path !== '/' && path !== '/chat';
    },
  });

  // ── Rate limit for authentication endpoints ─────────────────────────────────
  // Protect against brute-force login attempts
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,   // 15 minutes
    max: 10,                    // 10 auth attempts per IP per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts. Please wait and try again.',
      },
    },
    skipSuccessfulRequests: true, // Successful login doesn't count against the limit
  });

  // ── Request logger ───────────────────────────────────────────────────────────
  app.use(requestLogger);

  const apiRouter = express.Router();
  
  apiRouter.use('/health', healthRouter);
  apiRouter.use('/auth', authLimiter, authRouter);
  apiRouter.use('/onboarding', authenticateUser, onboardingRouter);
  apiRouter.use('/chat', authenticateUser, chatLimiter, chatRouter);
  apiRouter.use('/memory/debug', authenticateUser, memoryDebugRouter);
  apiRouter.use('/admin/diagnostics', authenticateUser, diagnosticsRouter);
  apiRouter.use('/admin', authenticateUser, adminRouter);
  apiRouter.use('/moments', authenticateUser, momentsRouter);
  apiRouter.use('/reminders', authenticateUser, remindersRouter);
  apiRouter.use('/analytics', authenticateUser, analyticsRouter);
  apiRouter.use('/analytics/overview', authenticateUser, founderRouter);
  apiRouter.use('/founder', authenticateUser, founderRouter);
  apiRouter.use('/memories', authenticateUser, memoryManagementRouter);
  apiRouter.use('/memories', authenticateUser, exportRouter);
  apiRouter.use('/feedback', authenticateUser, feedbackRouter);
  apiRouter.use('/telemetry', authenticateUser, telemetryRouter);
  apiRouter.use('/admin/errors', authenticateUser, telemetryRouter);
  apiRouter.use('/admin/beta', authenticateUser, betaAnalyticsRouter);
  apiRouter.use('/presence', authenticateUser, presenceRouter);
  apiRouter.use('/vision', authenticateUser, visionRouter);
  apiRouter.use('/voice', authenticateUser, voiceRouter);
  apiRouter.use('/ambient', authenticateUser, ambientRouter);
  apiRouter.use('/devices', authenticateUser, deviceRuntimeRouter);

  // Mount the API router
  app.use('/api', apiRouter);

  // Also mount health at the root for Render health checks
  app.use('/health', healthRouter);

  // ── 404 handler ──────────────────────────────────────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested endpoint does not exist.',
      },
    });
  });

  // ── Global error handler (must be LAST) ──────────────────────────────────────
  app.use(errorHandler);

  // ── Background health checker ────────────────────────────────────────────────
  // Runs every 30s: checks DB health, fires alerts, drains degraded queue on recovery
  const healthInterval = setInterval(async () => {
    const report = await dbHealthService.check();
    if (report.status === 'online') {
      const queueSize = degradedMode.queueSize();
      if (queueSize > 0) {
        const result = await degradedMode.drain();
        if (result.success > 0) {
          // Invalidate diagnostics cache after drain
          const { cache } = await import('./lib/cache');
          cache.invalidateNamespace('diagnostics');
        }
      }
    }
  }, 30_000);
  if (healthInterval.unref) healthInterval.unref();

  // ── Render free-tier keep-alive ping ────────────────────────────────────────
  // Render spins down free services after 15 min of inactivity, causing a
  // 10-30s cold start on the next request. Pinging /health every 9 min keeps
  // the server warm so users never wait for a cold boot.
  const renderUrl = process.env.RENDER_EXTERNAL_URL;
  if (renderUrl && process.env.NODE_ENV === 'production') {
    const keepAliveInterval = setInterval(async () => {
      try {
        const url = `${renderUrl}/health`;
        const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(5000) });
        logger.info('[KeepAlive] Pinged', { status: res.status, url });
      } catch (err: any) {
        logger.warn('[KeepAlive] Ping failed (non-critical)', { error: err?.message });
      }
    }, 9 * 60 * 1000); // every 9 minutes
    if (keepAliveInterval.unref) keepAliveInterval.unref();
    logger.info('[KeepAlive] Server warm-up ping started', { url: renderUrl, intervalMin: 9 });
  }

  return app;
}
