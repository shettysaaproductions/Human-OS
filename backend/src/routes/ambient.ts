import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { ambientIngestService } from '../services/AmbientIngestService';
import { logger } from '../lib/logger';

export const ambientRouter: Router = Router();

const AmbientIngestSchema = z.object({
  transcript: z.string().optional(),
  audio_base64: z.string().optional(),
  mime_type: z.string().optional().default('audio/wav'),
  speaker: z.enum(['boss', 'external']).optional().default('boss'),
  mode: z.enum(['active', 'passive', 'memo']).optional().default('passive'),
  timestamp: z.string().optional(),
});

/**
 * POST /api/ambient/ingest
 * Ingests ambient audio or transcript chunks, verifies speaker, extracts
 * memories/reminders, and immediately discards raw audio.
 */
ambientRouter.post('/ingest', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized: User authentication required' });
      return;
    }

    const validated = AmbientIngestSchema.parse(req.body);

    if (!validated.transcript && !validated.audio_base64) {
      res.status(400).json({ error: 'Either transcript or audio_base64 must be provided' });
      return;
    }

    const result = await ambientIngestService.ingest({
      userId,
      transcript: validated.transcript,
      audio_base64: validated.audio_base64,
      mime_type: validated.mime_type,
      speaker: validated.speaker,
      mode: validated.mode,
      timestamp: validated.timestamp,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid payload', details: error.errors });
      return;
    }
    logger.error('[AmbientRouter] Ingest failed', { error: error.message });
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
