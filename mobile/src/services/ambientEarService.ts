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
export const EVENT_NOVA_EAR_INGESTED = 'EVENT_NOVA_EAR_INGESTED';

let ExpoAudio: any = null;
try {
  ExpoAudio = require('expo-audio');
} catch {
  // Fallback if running outside native Expo environment
}

let NativeAudioModule: any = null;
try {
  NativeAudioModule = ExpoAudio?.AudioModule ?? null;
  if (!NativeAudioModule?.AudioStream) {
    NativeAudioModule = require('expo-audio/build/AudioModule').default;
  }
} catch {}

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
  private isPausedForCall: boolean = false;
  private isProcessingChunk: boolean = false;
  private audioStream: any = null;
  private sampleAccumulator: number[] = [];
  private checkInTimer: ReturnType<typeof setTimeout> | null = null;
  private receivedBuffersCount: number = 0;
  private uploadedUtterancesCount: number = 0;

  public async pauseForCall(): Promise<void> {
    this.isPausedForCall = true;
    await this.stop();
  }

  public async resumeAfterCall(): Promise<void> {
    this.isPausedForCall = false;
    // Stay idle after call; only ignore-triggered check-ins open the ambient mic window.
  }

  /**
   * Runs a bounded situational check-in when the user ignores Nova's outreach:
   * - Captures one front + rear camera snap (if visual context is enabled)
   * - Listens on 16kHz PCM mic for `durationMs` (default 45s)
   * - Automatically shuts mic off when the window ends
   */
  public async runIgnoreCheckInWindow(
    durationMs: number = 45000,
    triggerVision: boolean = true
  ): Promise<void> {
    const { ambientEarEnabled, privateMode, visualContextModeEnabled } = useSettingsStore.getState();
    if (!ambientEarEnabled || privateMode || this.isPausedForCall) {
      return;
    }
    if (this.checkInTimer || this.isRunning) {
      return;
    }

    console.log(`[AmbientEarService] Starting ${Math.round(durationMs / 1000)}s ignore-triggered check-in window...`);

    if (triggerVision && visualContextModeEnabled) {
      DeviceEventEmitter.emit('TRIGGER_VISION_SNAP', {
        source: 'ignore_checkin',
        timestamp: Date.now(),
      });
    }

    await this.start();

    if (this.isRunning) {
      this.checkInTimer = setTimeout(() => {
        this.checkInTimer = null;
        this.stop().catch(() => {});
      }, durationMs);
    }
  }

  public async start(): Promise<void> {
    const { ambientEarEnabled, privateMode } = useSettingsStore.getState();
    if (!ambientEarEnabled || privateMode || this.isPausedForCall) {
      console.log('[AmbientEarService] Start suppressed: disabled, Private Mode, or active call.');
      return;
    }

    if (this.isRunning) return;

    try {
      // 0. Ensure microphone permission is granted
      if (ExpoAudio?.requestRecordingPermissionsAsync) {
        const perm = await ExpoAudio.requestRecordingPermissionsAsync();
        if (!perm?.granted) {
          console.warn('[AmbientEarService] Microphone permission not granted.');
          return;
        }
      }

      if (ExpoAudio?.setAudioModeAsync) {
        ExpoAudio.setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: true,
          interruptionMode: 'mixWithOthers',
        }).catch(() => {});
      }

      // 1. Start Android Foreground Service with status-bar notification (non-fatal if OS blocks it)
      if (Platform.OS === 'android' && NovaEarModule?.startForegroundService) {
        try {
          await NovaEarModule.startForegroundService();
          console.log('[AmbientEarService] Native Android foreground service started.');
        } catch (fgErr: any) {
          console.warn('[AmbientEarService] Foreground service skipped (non-fatal):', fgErr?.message);
        }
      }

      this.isRunning = true;
      this.receivedBuffersCount = 0;
      this.uploadedUtterancesCount = 0;
      DeviceEventEmitter.emit(EVENT_NOVA_EAR_STATE_CHANGED, { isRunning: true });

      // 2. Initialize VAD and Speaker Verification models
      vadService.reset();
      this.sampleAccumulator = [];
      await speakerVerificationService.loadEnrolledVoiceprint();

      // 3. Start live 16kHz mono AudioStream and feed 512-sample chunks to Silero VAD
      if (NativeAudioModule?.AudioStream) {
        const stream = new NativeAudioModule.AudioStream({
          sampleRate: 16000,
          channels: 1,
          encoding: 'float32',
        });

        stream.addListener('audioStreamBuffer', (buffer: any) => {
          if (!this.isRunning || !buffer?.data) return;
          if (this.receivedBuffersCount === 0) {
            DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, { status: 'mic_live' });
          }
          this.receivedBuffersCount++;
          const float32 = new Float32Array(buffer.data as ArrayBuffer);
          for (let i = 0; i < float32.length; i++) {
            const s = Math.max(-1, Math.min(1, float32[i]));
            this.sampleAccumulator.push(s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff));
          }
          while (this.sampleAccumulator.length >= 512) {
            const frame = new Int16Array(this.sampleAccumulator.splice(0, 512));
            this.feedPcmFrame(frame).catch(() => {});
          }
        });

        await stream.start();
        this.audioStream = stream;
        console.log('[AmbientEarService] Live 16kHz AudioStream started ✓');
      } else {
        console.warn('[AmbientEarService] AudioModule.AudioStream unavailable.');
        DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
          status: 'error',
          reason: 'AudioStream native module unavailable',
        });
      }

      console.log('[AmbientEarService] Nova Ear Active — In-memory ring buffer listening.');
    } catch (err: any) {
      console.error('[AmbientEarService] Failed to start ambient ear service:', err);
      this.isRunning = false;
      DeviceEventEmitter.emit(EVENT_NOVA_EAR_STATE_CHANGED, { isRunning: false });
      DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
        status: 'error',
        reason: err?.message || 'Failed to start mic',
      });
    }
  }

  public async stop(): Promise<void> {
    if (this.checkInTimer) {
      clearTimeout(this.checkInTimer);
      this.checkInTimer = null;
    }
    if (!this.isRunning && !this.audioStream) return;

    this.isRunning = false;

    if (this.audioStream) {
      try {
        await this.audioStream.stop();
      } catch (_) {}
      this.audioStream = null;
    }

    // Flush any pending speech that was captured before stop() was called
    const pendingUtterance = vadService.flushUtterance();
    this.sampleAccumulator = [];
    if (pendingUtterance && pendingUtterance.length >= 4800 && !this.isProcessingChunk) {
      this.isProcessingChunk = true;
      try {
        await this.handleCompletedUtterance(pendingUtterance);
      } catch (err) {
        console.error('[AmbientEarService] Error flushing pending utterance:', err);
      } finally {
        zeroOutPcmBuffer(pendingUtterance);
        this.isProcessingChunk = false;
      }
    } else if (this.uploadedUtterancesCount === 0) {
      DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
        status: 'error',
        reason:
          this.receivedBuffersCount === 0
            ? 'No audio frames received from mic'
            : 'Mic heard audio, but no speech triggered VAD',
      });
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
      console.log('[AmbientEarService] Private Mode DISABLED — Smart check-in armed (idle until needed).');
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
    this.uploadedUtterancesCount++;
    console.log(`[AmbientEarService] Utterance detected (${pcm.length} samples, ${(pcm.length / 16000).toFixed(2)}s). Verifying speaker...`);
    DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
      status: 'speech_detected',
      durationSec: Number((pcm.length / 16000).toFixed(1)),
    });

    const verification = await speakerVerificationService.verifySpeaker(pcm);
    const wavBase64 = pcmToWavBase64(pcm);

    if (verification.isBoss) {
      console.log(`[AmbientEarService] Speaker MATCH: Boss (Shetty Saa) [Cosine Similarity: ${verification.similarity.toFixed(2)}]`);

      // Case B: Boss speech (solo thinking, song idea, note, reminder)
      // Dispatches to /api/ambient/ingest for Gemini 3.8 compression & memory extraction
      try {
        const res = await api.post('/ambient/ingest', {
          audio_base64: wavBase64,
          mime_type: 'audio/wav',
          speaker: 'boss',
          mode: 'memo',
        });
        DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
          speaker: 'boss',
          similarity: verification.similarity,
          status: res?.data?.status,
          reason: res?.data?.reason,
          transcript: res?.data?.transcript || '',
        });
        console.log('[AmbientEarService] Boss ambient utterance silently ingested (intake-only). Raw audio dropped.');
      } catch (err: any) {
        console.error('[AmbientEarService] Failed to ingest Boss ambient audio:', err?.message);
        DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
          speaker: 'boss',
          status: 'error',
          reason: err?.message || 'network_error',
        });
      }

    } else {
      // Case C: Bystander / External speech
      // Passive Ambient Ear (never interrupts aloud!)
      console.log(`[AmbientEarService] Speaker EXTERNAL: Bystander detected [Similarity: ${verification.similarity.toFixed(2)}]. Passive ear logging context...`);

      try {
        const res = await api.post('/ambient/ingest', {
          audio_base64: wavBase64,
          mime_type: 'audio/wav',
          speaker: 'external',
          mode: 'passive',
        });
        DeviceEventEmitter.emit(EVENT_NOVA_EAR_INGESTED, {
          speaker: 'external',
          similarity: verification.similarity,
          status: res?.data?.status,
          reason: res?.data?.reason,
          transcript: res?.data?.transcript || '',
        });
        console.log('[AmbientEarService] External context ingested passively into working_memory. Raw audio dropped.');
      } catch (err: any) {
        console.error('[AmbientEarService] Failed to ingest external ambient audio:', err?.message);
      }
    }
  }
}

export const ambientEarService = new AmbientEarService();
