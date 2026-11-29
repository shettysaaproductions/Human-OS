import { Request, Response } from 'express';
import { ambientIngestService } from '../../services/AmbientIngestService';
import { ambientRouter } from '../ambient';
import { supabaseAdmin } from '../../lib/supabase';
import { memoryRepository } from '../../services/memoryRepository';
import { ReminderIntentDetector } from '../../services/ReminderIntentDetector';
import { memoryQueue } from '../../services/QueueService';
import { cache } from '../../lib/cache';

// Mock Supabase admin client
jest.mock('../../lib/supabase', () => {
  const mockFrom = jest.fn();
  return {
    supabaseAdmin: {
      from: mockFrom,
    },
    supabaseAnon: {
      from: mockFrom,
    },
  };
});

describe('Ambient Ingestion Endpoint & Service', () => {
  const userId = '00000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    jest.clearAllMocks();
    cache.flush();

    // Default mock behavior for supabaseAdmin.from
    (supabaseAdmin.from as jest.Mock).mockImplementation((table: string) => ({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
      insert: jest.fn().mockResolvedValue({ data: null, error: null }),
      upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
    }));

    jest.spyOn(memoryQueue, 'add').mockResolvedValue('job-123' as any);
  });

  const getRouteHandler = () => {
    const route = ambientRouter.stack.find((layer: any) => layer.route?.path === '/ingest' && layer.route?.methods?.post);
    return route.route.stack[0].handle;
  };

  const createMockReqRes = (body: any, reqUserId: string | null = userId) => {
    const req = {
      body,
      user: reqUserId ? { id: reqUserId } : undefined,
    } as unknown as Request;

    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    } as unknown as Response;

    return { req, res };
  };

  it('rejects unauthenticated requests', async () => {
    const handler = getRouteHandler();
    const { req, res } = createMockReqRes({ transcript: 'Hello' }, null);

    await handler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('Unauthorized') }));
  });

  it('rejects payload missing both transcript and audio_base64', async () => {
    const handler = getRouteHandler();
    const { req, res } = createMockReqRes({ speaker: 'boss' });

    await handler(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('Either transcript or audio_base64') }));
  });

  it('ignores silent or empty utterances', async () => {
    const result = await ambientIngestService.ingest({
      userId,
      transcript: '[silence]',
      speaker: 'boss',
    });

    expect(result.status).toBe('ignored');
    expect(result.reason).toBe('silence_or_empty');
  });

  it('deduplicates identical ambient transcripts within 5 minutes', async () => {
    const payload = {
      userId,
      transcript: 'Remember to check marketing stats',
      speaker: 'boss' as const,
    };

    const first = await ambientIngestService.ingest(payload);
    expect(first.status).toBe('processed');

    const second = await ambientIngestService.ingest(payload);
    expect(second.status).toBe('deduplicated');
    expect(second.reason).toBe('recent_5min_duplicate');
  });

  it('detects Boss urgent reminder and triggers scheduler', async () => {
    const detectSpy = jest.spyOn(ReminderIntentDetector.prototype, 'detectAndSchedule').mockResolvedValueOnce({
      detected: true,
      scheduled: true,
      task: 'Call doctor at 5pm',
      formattedTime: '5:00 PM',
      reminder: { id: 'rem-123', text: 'Call doctor at 5pm' },
    });

    const result = await ambientIngestService.ingest({
      userId,
      transcript: 'Nova remind me to call doctor at 5pm',
      speaker: 'boss',
    });

    expect(result.status).toBe('processed');
    expect(result.reminderScheduled).toBe(true);
    expect(result.reminder?.id).toBe('rem-123');
    expect(detectSpy).toHaveBeenCalled();
  });

  it('extracts Boss song / creative hook directly into memories', async () => {
    const upsertSpy = jest.spyOn(memoryRepository, 'upsertMemory').mockResolvedValueOnce();

    const result = await ambientIngestService.ingest({
      userId,
      transcript: 'New SHETYSWA song hook melody: bass drops at 128 bpm',
      speaker: 'boss',
    });

    expect(result.status).toBe('processed');
    expect(result.creativeIdeaSaved).toBe(true);
    expect(upsertSpy).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        type: 'goals',
        protection_source: 'ambient_boss',
      }),
      expect.stringContaining('SHETYSWA')
    );
  });

  it('passively stores bystander/external speech in working_memory without interrupting', async () => {
    const insertMock = jest.fn().mockResolvedValueOnce({ data: null, error: null });
    (supabaseAdmin.from as jest.Mock).mockReturnValue({
      insert: insertMock,
    });

    const result = await ambientIngestService.ingest({
      userId,
      transcript: 'Meeting rescheduled to Thursday 3 PM by client John',
      speaker: 'external',
    });

    expect(result.status).toBe('processed');
    expect(result.speaker).toBe('external');
    expect(result.workingMemorySaved).toBe(true);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: userId,
        value: expect.stringContaining('[External context]: Meeting rescheduled'),
      })
    );
  });

  it('drops movie/TV dialogue and background noise without any DB writes', async () => {
    const classifySpy = jest
      .spyOn(ambientIngestService, 'transcribeAndClassifyAudio')
      .mockResolvedValueOnce({
        transcript: 'I am your father, Luke!',
        source_type: 'media_or_tv',
        is_relevant_to_user: false,
      });
    const upsertSpy = jest.spyOn(memoryRepository, 'upsertMemory');

    const result = await ambientIngestService.ingest({
      userId,
      audio_base64: 'UklGRg==',
      speaker: 'external',
    });

    expect(result.status).toBe('ignored');
    expect(result.reason).toBe('noise_or_media_filtered');
    expect(result.source_type).toBe('media_or_tv');
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(memoryQueue.add).not.toHaveBeenCalled();
    classifySpy.mockRestore();
  });
});
