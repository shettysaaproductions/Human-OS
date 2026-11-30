import { Router, Request, Response } from 'express';
import { getNvidiaRoutingStatus, isNvidiaPrimaryDisabled, getNvidiaDisabledReason } from '../lib/nvidia';
import { geminiPool } from '../lib/geminiPool';
import { config } from '../config';

export const healthRouter = Router();

// Dedicated LLM readiness & status endpoint (accessible at /health/llm and /api/health/llm)
// Reports active Gemini/NVIDIA readiness without exposing secrets.
healthRouter.get('/llm', (_req: Request, res: Response): void => {
  const nvidia = getNvidiaRoutingStatus();
  const isPrimaryDisabled = isNvidiaPrimaryDisabled();
  const disabledReason = getNvidiaDisabledReason();
  
  const geminiConfigured = geminiPool.hasKeys() || !!config.gemini.apiKey1 || !!process.env.GEMINI_API_KEY;
  const geminiKeyCount = geminiPool.getKeyCount();
  
  const isHealthy = geminiConfigured || (nvidia.configured && !isPrimaryDisabled);

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    primaryProvider: isPrimaryDisabled ? 'gemini' : (nvidia.configured ? 'nvidia' : 'gemini'),
    nvidia: {
      configured: nvidia.configured,
      primaryDisabled: nvidia.primaryDisabled,
      circuitBroken: isPrimaryDisabled,
      circuitReason: disabledReason,
      regions: nvidia.regions,
      chatModel: config.nvidia.chatModel,
    },
    gemini: {
      configured: geminiConfigured,
      keyCount: geminiKeyCount,
      primaryModel: config.gemini.chatModel,
      fallbackModels: config.gemini.fallbackModels,
    },
  });
});

healthRouter.get('/keys', (_req: Request, res: Response): void => {
  // This intentionally never probes NVIDIA. The endpoint is public for platform
  // health checks, so it only exposes non-secret routing configuration state.
  const routing = getNvidiaRoutingStatus();
  res.status(routing.configured ? 200 : 503).json({
    timestamp: new Date().toISOString(),
    nvidia: routing,
  });
});

// Root health check for Render (healthCheckPath: /health)
healthRouter.get('/', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Also add a simple liveness check
healthRouter.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'alive', timestamp: new Date().toISOString() });
});

// Readiness check - verifies DB and LLM keys (NVIDIA or Gemini failover)
healthRouter.get('/ready', async (_req: Request, res: Response): Promise<void> => {
  try {
    const { supabaseAdmin } = await import('../lib/supabase');

    // Quick DB ping
    await supabaseAdmin.from('profiles').select('id').limit(1);

    // Configuration-only check; never perform inference from a health route.
    const nvidiaStatus = getNvidiaRoutingStatus();
    const isPrimaryDisabled = isNvidiaPrimaryDisabled();
    const geminiConfigured = geminiPool.hasKeys() || !!config.gemini.apiKey1 || !!process.env.GEMINI_API_KEY;
    const hasActiveLlm = geminiConfigured || (nvidiaStatus.configured && !isPrimaryDisabled);

    if (hasActiveLlm) {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        checks: {
          database: true,
          nvidiaKeys: nvidiaStatus.configured,
          nvidiaActive: !isPrimaryDisabled,
          geminiConfigured,
        }
      });
    } else {
      res.status(503).json({
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        checks: { database: true, nvidiaKeys: nvidiaStatus.configured, geminiConfigured: false },
        error: 'No active LLM providers configured or available'
      });
    }
  } catch (err: any) {
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      checks: { database: false, nvidiaKeys: false },
      error: err.message
    });
  }
});

// Cognitive Health Endpoint
healthRouter.get('/cognitive', async (_req: Request, res: Response): Promise<void> => {
  try {
    const { cognitiveHealthService } = await import('../services/CognitiveHealthService');
    const metrics = await cognitiveHealthService.getHealthMetrics();
    
    // Schedule maintenance if required and hit from cron/health check
    if (metrics.is_maintenance_required) {
      await cognitiveHealthService.scheduleMaintenanceJobs();
    }
    
    res.status(200).json({
      status: metrics.is_maintenance_required ? 'maintenance_required' : 'healthy',
      timestamp: new Date().toISOString(),
      metrics
    });
  } catch (err: any) {
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: err.message
    });
  }
});

// Cognitive Context Fabric Safe Metrics Endpoint
healthRouter.get('/context-fabric', async (_req: Request, res: Response): Promise<void> => {
  try {
    const { cognitiveContextService } = await import('../services/CognitiveContextService');
    const metrics = cognitiveContextService.getMetrics();
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      metrics
    });
  } catch (err: any) {
    res.status(500).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: err.message
    });
  }
});


