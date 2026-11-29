import { logger } from '../lib/logger';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { geminiPool } from '../lib/geminiPool';
import { supabaseAdmin } from '../lib/supabase';

export class VisionService {
  /**
   * Analyzes an image to determine the user's current context.
   * Uses Gemini 1.5 Flash Vision capabilities.
   */
  async analyzeContextImage(userId: string, frontImageBase64?: string, rearImageBase64?: string, mimeType: string = 'image/jpeg'): Promise<string | null> {
    const key = geminiPool.getNextKey();
    if (!key) {
      logger.warn('[VisionService] ❌ GEMINI_API_KEY not set! Vision analysis disabled. Add GEMINI_API_KEY to your .env and Render environment variables.');
      return null;
    }
    if (!frontImageBase64 && !rearImageBase64) {
      logger.warn('[VisionService] No images provided for vision analysis.');
      return null;
    }

    try {
      const genAI = new GoogleGenerativeAI(key);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      
      const prompt = "Describe what the user is currently doing based on the provided images in exactly 15 words or less. If there are two images, one is the front camera (the user's face) and the other is the rear camera (their environment). Combine the context into a single seamless observation (e.g., 'User is working on a laptop in a dark bedroom', 'User is smiling while walking through a park'). Do not mention 'camera', 'image', 'front', or 'rear' in your description.";
      
      const parts: any[] = [prompt];
      
      if (frontImageBase64) {
        parts.push({ inlineData: { data: frontImageBase64, mimeType: mimeType } });
      }
      if (rearImageBase64) {
        parts.push({ inlineData: { data: rearImageBase64, mimeType: mimeType } });
      }
      
      const result = await model.generateContent(parts);

      const text = result.response.text();
      if (text && text.trim().length > 0) {
        const visualContext = text.trim();
        logger.info('[VisionService] Successfully analyzed image', { userId, context: visualContext });
        
        // Save to database (profiles for current presence + working_memory for short-term cognition)
        const { error } = await supabaseAdmin
          .from('profiles')
          .update({ current_visual_context: visualContext })
          .eq('id', userId);
          
        if (error) {
          logger.error('[VisionService] Failed to save visual context to DB', { userId, error: error.message });
        }

        try {
          const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
          await supabaseAdmin
            .from('working_memory')
            .upsert({
              user_id: userId,
              key: 'visual_context',
              value: visualContext,
              expires_at: expiresAt,
            }, { onConflict: 'user_id, key' });
        } catch (wmErr: any) {
          logger.warn('[VisionService] Failed to upsert visual context into working_memory', { error: wmErr?.message });
        }
        
        // Immediately discard image references
        parts.length = 0;
        
        return visualContext;
      }
      return null;
    } catch (error) {
      logger.error('[VisionService] Image analysis failed', { userId, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  /**
   * Describes an image manually shared by the user in chat.
   * This description is injected into the LLM context.
   */
  async describeSharedImage(imageBase64: string, mimeType: string = 'image/jpeg'): Promise<string | null> {
    const key = geminiPool.getNextKey();
    if (!key) {
      logger.warn('[VisionService] ❌ GEMINI_API_KEY not set — returning fallback description so Nova knows an image was shared.');
      // Return a fallback so Nova at least knows an image was attached
      return '[image shared by user — vision analysis unavailable, ask them to describe it]';
    }

    try {
      const genAI = new GoogleGenerativeAI(key);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      
      const prompt = "Describe this image in detail but keep it concise (under 40 words). Focus on what a human would care about if they were sent this image in a chat.";
      
      const result = await model.generateContent([
        prompt,
        {
          inlineData: {
            data: imageBase64,
            mimeType: mimeType
          }
        }
      ]);

      const text = result.response.text();
      if (text && text.trim().length > 0) {
        return text.trim();
      }
      return null;
    } catch (error) {
      logger.error('[VisionService] Chat image analysis failed', { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }
}

export const visionService = new VisionService();
