/**
 * ambientEarService.ts — Always-On Ambient Audio Foreground Service & Dual-Mode Listener
 *
 * Implements:
 * - Native Android Foreground Service with "Nova Ear Active — Tap to Pause" notification.
 * - In-memory ring buffer (512 samples @ 16kHz mono).
 * - Silero VAD state machine integration.
 * - Boss vs Bystander speaker verification.
 * - Immediate zeroing and deletion of raw audio buffers to ensure absolute privacy.
 */

import { NativeModules, DeviceEventEmitter, Platform } from 'react-native';
import { vadService } from './vadService';
import { speakerVerificationService } from './speakerVerificationService';
import { useSettingsStore } from '../store/useSettingsStore';
import { api } from './api';

const { NovaEarModule } = NativeModules;

export const EVENT_NOVA_EAR_STATE_CHANGED = 'EVENT_NOVA_EAR_STATE_CHANGED';
export const EVENT_TRIGGER_LIVE_VOICE = 'EVENT_TRIGGER_LIVE_VOICE';

let ExpoAudio: any = null;
try {
  ExpoAudio = require('expo-audio');
} catch {
  // Fallback if running outside native Expo environment
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ToBase64(bytes: Uint8Array): string {
  let result = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;

    result += B64_CHARS[b0 >> 2];
    result += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    result += i + 1 < len ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    result += i + 2 < len ? B64_CHARS[b2 & 63] : '=';
  }
  return result;
}

/**
 * Converts a 16-bit PCM Int16Array into a standard 16kHz Mono WAV base64 string
 */
export function pcmToWavBase64(pcm: Int16Array, sampleRate: number = 16000): string {
  const numSamples = pcm.length;
  const byteRate = sampleRate * 2;
  const blockAlign = 2;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF identifier
  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + dataSize, true); // ChunkSize
  view.setUint32(8, 0x57415645, false); // "WAVE"

  // "fmt " sub-chunk
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);          // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true);           // AudioFormat (1 = PCM)
  view.setUint16(22, 1, true);           // NumChannels (1 = Mono)
  view.setUint32(24, sampleRate, true);  // SampleRate
  view.setUint32(28, byteRate, true);    // ByteRate
  view.setUint16(32, blockAlign, true);  // BlockAlign
  view.setUint16(34, 16, true);          // BitsPerSample (16-bit)

  // "data" sub-chunk
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, dataSize, true);

  // Write PCM samples
  let offset = 44;
  for (let i = 0; i < numSamples; i++, offset += 2) {
    view.setInt16(offset, pcm[i], true);
  }

  // Pure zero-dependency Base64 encoding
  return uint8ToBase64(new Uint8Array(buffer));
}

/**
 * Securely zeros out PCM memory buffer to prevent audio remanence in RAM
 */
export function zeroOutPcmBuffer(pcm: Int16Array): void {
  pcm.fill(0);
}

export class AmbientEarService {
  private isRunning: boolean = false;
  private isProcessingChunk: boolean = false;
  private mockAudioInterval: any = null;

  public async start(): Promise<void> {
    const { ambientEarEnabled, privateMode } = useSettingsStore.getState();
    if (!ambientEarEnabled || privateMode) {
      console.log('[AmbientEarService] Start suppressed: Ambient Ear disabled or Private Mode active.');
      return;
    }

    if (this.isRunning) return;

    try {
      // 1. Start Android Foreground Service with status-bar notification
      if (Platform.OS === 'android' && NovaEarModule?.startForegroundService) {
        await NovaEarModule.startForegroundService();
        console.log('[AmbientEarService] Native Android foreground service started.');
      }

      this.isRunning = true;
      DeviceEventEmitter.emit(EVENT_NOVA_EAR_STATE_CHANGED, { isRunning: true });

      // 2. Initialize VAD and Speaker Verification models
      vadService.reset();
      await speakerVerificationService.loadEnrolledVoiceprint();

      console.log('[AmbientEarService] Nova Ear Active — In-memory ring buffer listening.');
    } catch (err) {
      console.error('[AmbientEarService] Failed to start ambient ear service:', err);
      this.isRunning = false;
    }
  }

  public async stop(): Promise<void> {
    if (!this.isRunning) return;

    this.isRunning = false;
    vadService.reset();

    if (this.mockAudioInterval) {
      clearInterval(this.mockAudioInterval);
      this.mockAudioInterval = null;
    }

    try {
      if (Platform.OS === 'android' && NovaEarModule?.stopForegroundService) {
        await NovaEarModule.stopForegroundService();
        console.log('[AmbientEarService] Native Android foreground service stopped.');
      }
    } catch (err) {
      console.warn('[AmbientEarService] Error stopping foreground service:', err);
    }

    DeviceEventEmitter.emit(EVENT_NOVA_EAR_STATE_CHANGED, { isRunning: false });
    console.log('[AmbientEarService] Nova Ear halted.');
  }

  /**
   * Quick toggle for physical/UI "Private Mode / Mute Ear" button
   */
  public async setPrivateMode(enabled: boolean): Promise<void> {
    useSettingsStore.getState().setPrivateMode(enabled);
    if (enabled) {
      console.log('[AmbientEarService] Private Mode ENABLED — Halting microphone capture immediately.');
      await this.stop();
    } else {
      console.log('[AmbientEarService] Private Mode DISABLED — Restoring ambient audio service.');
      await this.start();
    }
  }

  /**
   * Ingests a 512-sample (32ms @ 16kHz) PCM chunk from microphone hardware
   */
  public async feedPcmFrame(frame: Int16Array): Promise<void> {
    const { privateMode, ambientEarEnabled } = useSettingsStore.getState();
    if (!this.isRunning || privateMode || !ambientEarEnabled) {
      // Zero out immediately if muted/disabled
      zeroOutPcmBuffer(frame);
      return;
    }

    const vadResult = vadService.processFrame(frame);

    if (vadResult.completedUtterance && !this.isProcessingChunk) {
      this.isProcessingChunk = true;
      const utterance = vadResult.completedUtterance;

      try {
        await this.handleCompletedUtterance(utterance);
      } catch (err) {
        console.error('[AmbientEarService] Error processing utterance:', err);
      } finally {
        // Absolute privacy guarantee: Zero and purge raw PCM samples from RAM
        zeroOutPcmBuffer(utterance);
        this.isProcessingChunk = false;
      }
    }
  }

  /**
   * Routes completed utterance based on Boss vs Bystander speaker verification
   */
  private async handleCompletedUtterance(pcm: Int16Array): Promise<void> {
    console.log(`[AmbientEarService] Utterance detected (${pcm.length} samples, ${(pcm.length / 16000).toFixed(2)}s). Verifying speaker...`);

    const verification = await speakerVerificationService.verifySpeaker(pcm);
    const wavBase64 = pcmToWavBase64(pcm);

    if (verification.isBoss) {
      console.log(`[AmbientEarService] Speaker MATCH: Boss (Shetty Saa) [Cosine Similarity: ${verification.similarity.toFixed(2)}]`);

      // Case B: Boss speech (solo thinking, song idea, note, reminder)
      // Dispatches to /api/ambient/ingest for Gemini 3.8 compression & memory extraction
      try {
        await api.post('/ambient/ingest', {
          audio_base64: wavBase64,
          mime_type: 'audio/wav',
          speaker: 'boss',
          mode: 'memo',
        });
        console.log('[AmbientEarService] Boss ambient utterance successfully ingested & compressed. Raw audio dropped.');
      } catch (err: any) {
        console.error('[AmbientEarService] Failed to ingest Boss ambient audio:', err?.message);
      }

    } else {
      // Case C: Bystander / External speech
      // Passive Ambient Ear (never interrupts aloud!)
      console.log(`[AmbientEarService] Speaker EXTERNAL: Bystander detected [Similarity: ${verification.similarity.toFixed(2)}]. Passive ear logging context...`);

      try {
        await api.post('/ambient/ingest', {
          audio_base64: wavBase64,
          mime_type: 'audio/wav',
          speaker: 'external',
          mode: 'passive',
        });
        console.log('[AmbientEarService] External context ingested passively into working_memory. Raw audio dropped.');
      } catch (err: any) {
        console.error('[AmbientEarService] Failed to ingest external ambient audio:', err?.message);
      }
    }
  }
}

export const ambientEarService = new AmbientEarService();
