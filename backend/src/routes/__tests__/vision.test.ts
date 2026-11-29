import { Request, Response } from 'express';
import { visionRouter } from '../vision';
import { visionService } from '../../services/VisionService';
import { supabaseAdmin } from '../../lib/supabase';
import { geminiPool } from '../../lib/geminiPool';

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

describe('Vision Snap Endpoint & VisionService', () => {
  const userId = '00000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const getRouteHandler = () => {
    const route = visionRouter.stack.find((layer: any) => layer.route?.path === '/snap' && layer.route?.methods?.post);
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

  it('rejects unauthenticated vision snap requests without JWT', async () => {
    const handler = getRouteHandler();
    const { req, res } = createMockReqRes({ front_image_base64: 'base64str' }, null);

    await handler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('Unauthorized') }));
  });

  it('accepts authenticated vision snap and triggers background analysis', async () => {
    const analyzeSpy = jest.spyOn(visionService, 'analyzeContextImage').mockResolvedValueOnce('User at work desk');
    const handler = getRouteHandler();
    const { req, res } = createMockReqRes({
      front_image_base64: 'data:image/jpeg;base64,abc123',
      rear_image_base64: 'data:image/jpeg;base64,def456',
      mime_type: 'image/jpeg',
    });

    await handler(req, res);

    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'accepted' }));
    expect(analyzeSpy).toHaveBeenCalledWith(
      userId,
      'data:image/jpeg;base64,abc123',
      'data:image/jpeg;base64,def456',
      'image/jpeg'
    );
  });

  it('updates working_memory with scene summary and profiles', async () => {
    jest.spyOn(geminiPool, 'getNextKey').mockReturnValue('dummy-gemini-key');

    const updateMock = jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) });
    const upsertMock = jest.fn().mockResolvedValue({ error: null });

    (supabaseAdmin.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'profiles') return { update: updateMock };
      if (table === 'working_memory') return { upsert: upsertMock };
      return {};
    });

    // Mock GoogleGenerativeAI call
    const mockGenerateContent = jest.fn().mockResolvedValue({
      response: { text: () => 'User working on laptop in modern studio office' },
    });
    jest.spyOn(require('@google/generative-ai'), 'GoogleGenerativeAI').mockImplementation(() => ({
      getGenerativeModel: () => ({
        generateContent: mockGenerateContent,
      }),
    }));

    const result = await visionService.analyzeContextImage(userId, 'base64img', undefined, 'image/jpeg');

    expect(result).toBe('User working on laptop in modern studio office');
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
      current_visual_context: 'User working on laptop in modern studio office',
    }));
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      user_id: userId,
      key: 'visual_context',
      value: 'User working on laptop in modern studio office',
    }), { onConflict: 'user_id, key' });
  });
});
