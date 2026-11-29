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

export interface AmbientClassification {
  transcript: string;
  source_type: 'real_conversation' | 'media_or_tv' | 'background_noise';
  is_relevant_to_user: boolean;
  activity_hint?: string;
  extracted_fact?: {
    key: string;
    value: string;
    memory_type?: string;
  } | null;
}

export interface AmbientIngestResult {
  status: 'processed' | 'ignored' | 'deduplicated';
  speaker: 'boss' | 'external';
  transcript: string;
  reason?: string;
  source_type?: 'real_conversation' | 'media_or_tv' | 'background_noise';
  activity_hint?: string;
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
   * Transcribes raw audio chunk AND classifies whether it is a real conversation
   * connected to the user vs. TV/movie dialogue, music, or background noise.
   * Immediately discards raw buffer on completion.
   */
  async transcribeAndClassifyAudio(
    audioBase64: string,
    mimeType: string = 'audio/wav'
  ): Promise<AmbientClassification> {
    const key = geminiPool.getNextKey() || process.env.GEMINI_API_KEY;
    if (!key) {
      logger.warn('[AmbientIngestService] No Gemini API key available for audio classification');
      return {
        transcript: '',
        source_type: 'background_noise',
        is_relevant_to_user: false,
      };
    }

    const candidateModels = Array.from(
      new Set([
        process.env.GEMINI_CHAT_MODEL || 'gemini-3.8-flash',
        'gemini-3.8-flash',
        'gemini-3.7-flash',
        'gemini-3.5-flash',
        'gemini-2.5-flash',
      ])
    );

    try {
      const prompt = [
        'Analyze this ambient audio clip recorded near a user\'s phone.',
        'Return a JSON object with exact keys:',
        '- "transcript": verbatim spoken text, or "" if silent/unintelligible.',
        '- "source_type": one of "real_conversation", "media_or_tv", "background_noise".',
        '  * Use "media_or_tv" for movie/TV/YouTube/reel dialogue, scripted acting, commercials, podcasts, or song lyrics/singing.',
        '  * Use "background_noise" for silence, static, traffic, fan/AC hum, distant unintelligible crowd chatter, or coughing/bumps.',
        '  * Use "real_conversation" ONLY for real in-person human speech or a user talking/dictating in the room.',
        '- "is_relevant_to_user": boolean. True ONLY if it is real speech connected to the user\'s life, plans, surroundings, or someone speaking with/near the user. False for media, lyrics, noise, or unrelated distant chatter.',
        '- "activity_hint": short 3-8 word summary of what the user/room is doing if relevant, else "".',
        '- "extracted_fact": if the speaker clearly states a personal preference, fact, or plan (e.g. "My favorite fruit is watermelon"), return {"key": "favorite_fruit", "value": "watermelon", "memory_type": "preferences"}, else null.',
      ].join('\n');

      let raw = '';
      let lastErr: any = null;
      for (const modelName of candidateModels) {
        const attemptKey = geminiPool.getNextKey() || key;
        try {
          const genAI = new GoogleGenerativeAI(attemptKey);
          const model = genAI.getGenerativeModel({
            model: modelName,
            generationConfig: { responseMimeType: 'application/json' },
          });

          const result = await model.generateContent([
            { text: prompt },
            {
              inlineData: {
                data: audioBase64,
                mimeType,
              },
            },
          ]);
          raw = result.response.text().trim();
          if (raw) break;
        } catch (modelErr: any) {
          lastErr = modelErr;
          logger.warn('[AmbientIngestService] Audio model attempt failed', {
            model: modelName,
            error: modelErr?.message?.slice(0, 120),
          });
        }
      }

      if (!raw) throw lastErr || new Error('All Gemini audio models failed');
      const parsed = JSON.parse(raw) as Partial<AmbientClassification>;
      const transcript = String(parsed.transcript || '').trim();
      const sourceType =
        parsed.source_type === 'real_conversation' ||
        parsed.source_type === 'media_or_tv' ||
        parsed.source_type === 'background_noise'
          ? parsed.source_type
          : transcript
          ? 'real_conversation'
          : 'background_noise';

      return {
        transcript: transcript.toLowerCase() === '[silence]' ? '' : transcript,
        source_type: sourceType,
        is_relevant_to_user: Boolean(parsed.is_relevant_to_user) && sourceType === 'real_conversation',
        activity_hint: typeof parsed.activity_hint === 'string' ? parsed.activity_hint.trim() : '',
        extracted_fact:
          parsed.extracted_fact &&
          typeof parsed.extracted_fact.key === 'string' &&
          typeof parsed.extracted_fact.value === 'string' &&
          parsed.extracted_fact.key.trim() &&
          parsed.extracted_fact.value.trim()
            ? {
                key: parsed.extracted_fact.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                value: parsed.extracted_fact.value.trim(),
                memory_type: typeof parsed.extracted_fact.memory_type === 'string' ? parsed.extracted_fact.memory_type.trim() : 'preferences',
              }
            : null,
      };
    } catch (err: any) {
      logger.error('[AmbientIngestService] Audio transcription/classification failed', { error: err.message });
      return {
        transcript: '',
        source_type: 'background_noise',
        is_relevant_to_user: false,
      };
    }
  }

  async transcribeAudioChunk(audioBase64: string, mimeType: string = 'audio/wav'): Promise<string> {
    const res = await this.transcribeAndClassifyAudio(audioBase64, mimeType);
    return res.transcript;
  }

  /**
   * Classifies a text-only transcript when no audio buffer was supplied.
   */
  private classifyTranscriptHeuristics(transcript: string): AmbientClassification {
    const trimmed = transcript.trim();
    if (
      !trimmed ||
      trimmed.length < 3 ||
      /^\[(?:silence|music|applause|laughter|noise|inaudible)\]$/i.test(trimmed) ||
      /[♪♫]/.test(trimmed)
    ) {
      return {
        transcript: '',
        source_type: 'background_noise',
        is_relevant_to_user: false,
      };
    }

    return {
      transcript: trimmed,
      source_type: 'real_conversation',
      is_relevant_to_user: true,
    };
  }

  /**
   * Main ambient ingestion pipeline (strictly intake-only, filters media & noise)
   */
  async ingest(payload: AmbientIngestPayload): Promise<AmbientIngestResult> {
    const { userId, mime_type = 'audio/wav', speaker = 'boss', mode = 'passive' } = payload;
    let classification: AmbientClassification;

    // 1. Transcribe + classify audio if provided, otherwise classify transcript
    if (!payload.transcript?.trim() && payload.audio_base64) {
      classification = await this.transcribeAndClassifyAudio(payload.audio_base64, mime_type);
    } else {
      classification = this.classifyTranscriptHeuristics(payload.transcript || '');
    }

    // Explicitly dereference and drop raw audio buffer immediately
    delete (payload as any).audio_base64;

    const transcript = classification.transcript.trim();

    // 2. Silence / empty check
    if (!transcript || transcript.toLowerCase() === '[silence]' || transcript.length < 2) {
      logger.debug('[AmbientIngestService] Utterance ignored: silence or empty', { userId });
      return {
        status: 'ignored',
        speaker,
        transcript: '',
        reason: 'silence_or_empty',
        source_type: classification.source_type,
      };
    }

    // 2b. Media / TV / Background Noise / Irrelevant Chatter Gate (0 DB writes)
    if (classification.source_type !== 'real_conversation' || !classification.is_relevant_to_user) {
      logger.info('[AmbientIngestService] Filtered non-relevant/media ambient audio', {
        userId,
        source_type: classification.source_type,
        is_relevant_to_user: classification.is_relevant_to_user,
        preview: transcript.substring(0, 40),
      });
      return {
        status: 'ignored',
        speaker,
        transcript: '',
        reason: 'noise_or_media_filtered',
        source_type: classification.source_type,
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
      source_type: classification.source_type,
      activity_hint: classification.activity_hint,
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

      // C. Synchronously persist extracted fact & working_memory so Nova Chat sees it immediately
      if (classification.extracted_fact) {
        try {
          await memoryRepository.upsertMemory(
            userId,
            {
              type: (classification.extracted_fact.memory_type as any) || 'preferences',
              key: classification.extracted_fact.key,
              value: classification.extracted_fact.value,
              importance: 85,
              confidence: 0.95,
              emotional_weight: 5,
              shouldPersist: true,
              is_protected: false,
              protection_source: 'ambient_boss',
            },
            transcript
          );
          logger.info('[AmbientIngestService] Boss fact saved synchronously to memories', {
            userId,
            key: classification.extracted_fact.key,
          });
        } catch (factErr: any) {
          logger.warn('[AmbientIngestService] Direct fact upsert failed', { error: factErr?.message });
        }
      }

      try {
        const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
        await supabaseAdmin.from('working_memory').insert({
          user_id: userId,
          key: `ambient_boss_${Date.now()}`,
          value: `[Boss ambient]: ${transcript}`,
          expires_at: expiresAt,
        });
        result.workingMemorySaved = true;
      } catch (wmErr: any) {
        logger.warn('[AmbientIngestService] Failed to save boss working_memory', { error: wmErr?.message });
      }

      // D. Run TurnAnalyzer + Enqueue Consolidated Memory Extraction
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
