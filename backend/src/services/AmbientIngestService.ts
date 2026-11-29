import { logger } from '../lib/logger';
import { geminiPool } from '../lib/geminiPool';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabaseAdmin } from '../lib/supabase';
import { TurnAnalyzer } from './TurnAnalyzer';
import { memoryQueue } from './QueueService';
import { memoryRepository } from './memoryRepository';
import { ReminderIntentDetector } from './ReminderIntentDetector';
import { sendPushNotification } from '../lib/pushNotifications';
import { cache } from '../lib/cache';
import crypto from 'crypto';

export interface AmbientIngestPayload {
  userId: string;
  transcript?: string;
  audio_base64?: string;
  mime_type?: string;
  speaker?: 'boss' | 'external';
  mode?: 'active' | 'passive' | 'memo';
  timestamp?: string;
}

export interface AmbientIngestResult {
  status: 'processed' | 'ignored' | 'deduplicated';
  speaker: 'boss' | 'external';
  transcript: string;
  reason?: string;
  reminderScheduled?: boolean;
  reminder?: any;
  creativeIdeaSaved?: boolean;
  workingMemorySaved?: boolean;
}

export class AmbientIngestService {
  /**
   * 5-minute sliding window deduplication cache key generator
   */
  private getDedupKey(userId: string, text: string): string {
    const normalized = text.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const hash = crypto.createHash('md5').update(normalized).digest('hex');
    return `ambient_dedup:${userId}:${hash}`;
  }

  /**
   * Transcribes raw audio chunk using Gemini 3.8 / Flash vision & audio capability.
   * Immediately discards raw buffer on completion.
   */
  async transcribeAudioChunk(audioBase64: string, mimeType: string = 'audio/wav'): Promise<string> {
    const key = geminiPool.getNextKey() || process.env.GEMINI_API_KEY;
    if (!key) {
      logger.warn('[AmbientIngestService] No Gemini API key available for audio transcription');
      return '';
    }

    try {
      const genAI = new GoogleGenerativeAI(key);
      const modelName = process.env.GEMINI_CHAT_MODEL || 'gemini-2.0-flash';
      const model = genAI.getGenerativeModel({ model: modelName });

      const result = await model.generateContent([
        {
          text: 'Transcribe this spoken audio verbatim. If silent, unintelligible, or no human speech is detected, output "[silence]". Output ONLY the transcription and nothing else.',
        },
        {
          inlineData: {
            data: audioBase64,
            mimeType: mimeType,
          },
        },
      ]);

      const transcription = result.response.text().trim();
      return transcription;
    } catch (err: any) {
      logger.error('[AmbientIngestService] Audio transcription failed', { error: err.message });
      return '';
    }
  }

  /**
   * Main ambient ingestion pipeline
   */
  async ingest(payload: AmbientIngestPayload): Promise<AmbientIngestResult> {
    const { userId, mime_type = 'audio/wav', speaker = 'boss', mode = 'passive' } = payload;
    let transcript = (payload.transcript || '').trim();

    // 1. Transcribe audio if provided
    if (!transcript && payload.audio_base64) {
      transcript = await this.transcribeAudioChunk(payload.audio_base64, mime_type);
    }

    // Explicitly dereference and drop raw audio buffer immediately
    delete (payload as any).audio_base64;

    // 2. Silence / empty check
    if (!transcript || transcript.toLowerCase() === '[silence]' || transcript.length < 2) {
      logger.debug('[AmbientIngestService] Utterance ignored: silence or empty', { userId });
      return {
        status: 'ignored',
        speaker,
        transcript: '',
        reason: 'silence_or_empty',
      };
    }

    // 3. Deduplication check against recent 5-minute context
    const dedupKey = this.getDedupKey(userId, transcript);
    if (cache.get(dedupKey)) {
      logger.info('[AmbientIngestService] Deduplicated ambient utterance within 5-min window', { userId, transcript });
      return {
        status: 'deduplicated',
        speaker,
        transcript,
        reason: 'recent_5min_duplicate',
      };
    }
    // Set 5-minute TTL (300 seconds = 300,000 ms)
    cache.set(dedupKey, true, 300 * 1000, 'ambient');

    logger.info('[AmbientIngestService] Processing ambient utterance', {
      userId,
      speaker,
      mode,
      transcriptPreview: transcript.substring(0, 60),
    });

    const result: AmbientIngestResult = {
      status: 'processed',
      speaker,
      transcript,
    };

    // 4. Speaker-based routing
    if (speaker === 'boss') {
      // ── Boss Voice Handling ──

      // A. Check for Urgent Actions / Reminders
      const reminderDetector = ReminderIntentDetector.getInstance();
      if (reminderDetector.hasReminderIntent(transcript)) {
        try {
          const detection = await reminderDetector.detectAndSchedule(userId, transcript);
          if (detection.scheduled && detection.reminder) {
            result.reminderScheduled = true;
            result.reminder = detection.reminder;

            // Send push confirmation
            try {
              const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('push_token')
                .eq('id', userId)
                .maybeSingle();

              if (profile?.push_token) {
                await sendPushNotification([
                  {
                    to: profile.push_token,
                    title: 'Nova: Reminder Scheduled',
                    body: detection.task
                      ? `Reminder set: "${detection.task}" (${detection.formattedTime || 'scheduled'})`
                      : 'Your ambient reminder has been scheduled.',
                    sound: 'default',
                    priority: 'high',
                    data: {
                      type: 'reminder',
                      reminderId: detection.reminder.id,
                      task: detection.task,
                    },
                  },
                ]);
              }
            } catch (pushErr: any) {
              logger.warn('[AmbientIngestService] Push confirmation failed', { error: pushErr?.message });
            }
          }
        } catch (remErr: any) {
          logger.error('[AmbientIngestService] Reminder detection failed', { error: remErr?.message });
        }
      }

      // B. Creative / Song Idea / Memo Extraction
      const isCreativeIdea = /\b(?:shetyswa|song|hook|melody|lyrics|beat|track|chords|business\s+idea|startup\s+idea|note\s+to\s+self|idea\s+hai)\b/i.test(transcript);
      if (isCreativeIdea) {
        try {
          await memoryRepository.upsertMemory(
            userId,
            {
              type: 'goals',
              key: `creative_idea_${Date.now()}`,
              value: transcript,
              importance: 85,
              confidence: 0.95,
              emotional_weight: 6,
              shouldPersist: true,
              is_protected: true,
              protection_source: 'ambient_boss',
            },
            transcript
          );
          result.creativeIdeaSaved = true;
          logger.info('[AmbientIngestService] Creative idea/hook preserved', { userId, transcript });
        } catch (memErr: any) {
          logger.error('[AmbientIngestService] Failed to persist creative idea', { error: memErr?.message });
        }
      }

      // C. Run TurnAnalyzer + Enqueue Consolidated Memory Extraction
      try {
        const turnAnalysis = TurnAnalyzer.analyze(transcript);
        const messageId = crypto.randomUUID();

        // Enqueue background memory extraction for durable facts and episodic tracking
        await memoryQueue.add('extract_all_memories', {
          userId,
          messageId,
          message: transcript,
          turnAnalysis,
          hasExplicitRemember: false,
          hasCorrections: false,
          source: 'ambient_ear',
        });
      } catch (analyzeErr: any) {
        logger.warn('[AmbientIngestService] Background memory queue failed (non-fatal)', { error: analyzeErr?.message });
      }

    } else {
      // ── Bystander / External Voice Handling (Passive Ear) ──
      // Never interrupts aloud! Extracts structured context into working_memory and zeroes buffer immediately.
      try {
        const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
        await supabaseAdmin.from('working_memory').insert({
          user_id: userId,
          key: `ambient_bystander_${Date.now()}`,
          value: `[External context]: ${transcript}`,
          expires_at: expiresAt,
        });
        result.workingMemorySaved = true;
        logger.info('[AmbientIngestService] External bystander context noted in working_memory', { userId });
      } catch (wmErr: any) {
        logger.warn('[AmbientIngestService] Failed to record external context in working_memory', { error: wmErr?.message });
      }
    }

    return result;
  }
}

export const ambientIngestService = new AmbientIngestService();
