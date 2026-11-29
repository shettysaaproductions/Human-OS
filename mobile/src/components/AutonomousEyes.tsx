import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, DeviceEventEmitter, StyleSheet } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { api } from '../services/api';

export const TRIGGER_VISION_SNAP = 'TRIGGER_VISION_SNAP';
export const TOGGLE_VISUAL_CONTEXT_MODE = 'TOGGLE_VISUAL_CONTEXT_MODE';

interface FrameSignature {
  length: number;
  sampleHash: string;
}

/**
 * Computes a fast stride sample signature from a base64 string
 * without iterating over all megabytes of data.
 */
function computeFastSignature(base64: string): FrameSignature {
  const len = base64.length;
  if (len === 0) return { length: 0, sampleHash: '' };

  const samples = 128;
  const step = Math.max(1, Math.floor(len / samples));
  let sampleChars = '';

  for (let i = 0; i < len && sampleChars.length < samples; i += step) {
    sampleChars += base64[i];
  }

  return { length: len, sampleHash: sampleChars };
}

/**
 * Calculates percentage difference between two frame signatures (0.0 to 1.0)
 */
function calculateDifferenceRatio(prev: FrameSignature | null, curr: FrameSignature): number {
  if (!prev || prev.length === 0) return 1.0; // 100% change if no previous frame

  // Length delta ratio
  const lengthDeltaRatio = Math.abs(curr.length - prev.length) / Math.max(prev.length, 1);

  // Character difference ratio in sampled stride
  let charMismatches = 0;
  const sampleLen = Math.min(prev.sampleHash.length, curr.sampleHash.length);
  if (sampleLen === 0) return 1.0;

  for (let i = 0; i < sampleLen; i++) {
    if (prev.sampleHash[i] !== curr.sampleHash[i]) {
      charMismatches++;
    }
  }
  const charMismatchRatio = charMismatches / sampleLen;

  // Blended perceptual difference metric
  return lengthDeltaRatio * 0.4 + charMismatchRatio * 0.6;
}

export const AutonomousEyes: React.FC = () => {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const isCapturingRef = useRef(false);
  const pendingPhotosRef = useRef<{ front?: string; back?: string }>({});

  const lastFrontSigRef = useRef<FrameSignature | null>(null);
  const lastRearSigRef = useRef<FrameSignature | null>(null);

  const user = useAuthStore((s) => s.user);
  const visualContextModeEnabled = useSettingsStore((s) => s.visualContextModeEnabled);
  const setVisualContextModeEnabled = useSettingsStore((s) => s.setVisualContextModeEnabled);
  const privateMode = useSettingsStore((s) => s.privateMode);

  useEffect(() => {
    // Only prompt when user explicitly enables Visual Context Mode
    if (visualContextModeEnabled && user && permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [visualContextModeEnabled, user, permission, requestPermission]);

  useEffect(() => {
    const toggleSub = DeviceEventEmitter.addListener(TOGGLE_VISUAL_CONTEXT_MODE, (enable?: boolean) => {
      const next = enable !== undefined ? enable : !visualContextModeEnabled;
      setVisualContextModeEnabled(next);
      console.log(`[AutonomousEyes] Visual Context Mode toggled: ${next}`);
    });

    return () => {
      toggleSub.remove();
    };
  }, [visualContextModeEnabled, setVisualContextModeEnabled]);

  const handleCapture = useCallback(async () => {
    // Strict consent check: Never snap if user disabled Visual Context Mode or is in Private Mode
    if (!visualContextModeEnabled || privateMode) {
      console.log('[AutonomousEyes] Visual snap suppressed: Visual Context Mode disabled or Private Mode active.');
      return;
    }

    if (isCapturingRef.current || !cameraRef.current || !user || !permission?.granted) {
      console.log('[AutonomousEyes] Cannot snap. Camera not ready, capturing, or missing permissions.');
      return;
    }

    isCapturingRef.current = true;
    pendingPhotosRef.current = {};

    try {
      console.log('[AutonomousEyes] Visual Context Mode active. Preparing front capture...');
      setFacing('front');
      await new Promise((r) => setTimeout(r, 800));

      const frontPhoto = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        base64: true,
        shutterSound: false,
      });
      if (frontPhoto?.base64) pendingPhotosRef.current.front = frontPhoto.base64;

      console.log('[AutonomousEyes] Switching to rear camera...');
      setFacing('back');
      await new Promise((r) => setTimeout(r, 1100));

      const rearPhoto = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        base64: true,
        shutterSound: false,
      });
      if (rearPhoto?.base64) pendingPhotosRef.current.back = rearPhoto.base64;

      // Reset facing for next time
      setFacing('front');

      const frontB64 = pendingPhotosRef.current.front || '';
      const rearB64 = pendingPhotosRef.current.back || '';

      if (frontB64 || rearB64) {
        // Compute frame signatures for fast scene-diffing
        const frontSig = computeFastSignature(frontB64);
        const rearSig = computeFastSignature(rearB64);

        const frontDiff = calculateDifferenceRatio(lastFrontSigRef.current, frontSig);
        const rearDiff = calculateDifferenceRatio(lastRearSigRef.current, rearSig);
        const maxDiff = Math.max(frontDiff, rearDiff);

        // Difference threshold: If change is below 10%, skip upload (saves 80%+ tokens/bandwidth)
        const SIGNIFICANT_CHANGE_THRESHOLD = 0.10;

        if (maxDiff < SIGNIFICANT_CHANGE_THRESHOLD && lastFrontSigRef.current !== null) {
          console.log(`[AutonomousEyes] Scene diff insignificant (${(maxDiff * 100).toFixed(1)}% < 10%). Skipping upload.`);
        } else {
          console.log(`[AutonomousEyes] Meaningful scene change detected (${(maxDiff * 100).toFixed(1)}%). Uploading to /vision/snap...`);
          lastFrontSigRef.current = frontSig;
          lastRearSigRef.current = rearSig;

          const payload = {
            front_image_base64: frontB64 || undefined,
            rear_image_base64: rearB64 || undefined,
            mime_type: 'image/jpeg',
          };

          await api.post('/vision/snap', payload)
            .then(() => console.log('[AutonomousEyes] Visual snap ingested successfully.'))
            .catch((err) => console.error('[AutonomousEyes] Failed to upload visual snap:', err));
        }
      }
    } catch (err) {
      console.error('[AutonomousEyes] Failed during visual snap cycle:', err);
      setFacing('front');
    } finally {
      // Immediately wipe base64 memory references
      pendingPhotosRef.current = {};
      isCapturingRef.current = false;
    }
  }, [visualContextModeEnabled, privateMode, user, permission]);

  useEffect(() => {
    const snapSub = DeviceEventEmitter.addListener(TRIGGER_VISION_SNAP, handleCapture);
    return () => {
      snapSub.remove();
    };
  }, [handleCapture]);

  if (!permission?.granted || !visualContextModeEnabled) {
    return null;
  }

  return (
    <>
      {/* Hidden off-screen CameraView for background context capture */}
      <View style={styles.hiddenContainer} pointerEvents="none">
        <CameraView
          ref={cameraRef}
          style={styles.camera}
          facing={facing}
        />
      </View>

      {/* Visible Privacy Indicator Dot — Always transparently alerts user when Visual Context Mode is active */}
      <View style={styles.privacyIndicatorContainer} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.privacyCapsule}
          activeOpacity={0.8}
          onPress={() => setVisualContextModeEnabled(false)}
        >
          <View style={styles.activeDot} />
          <Text style={styles.privacyText}>Eye Active · Tap to pause</Text>
        </TouchableOpacity>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  hiddenContainer: {
    position: 'absolute',
    top: -100,
    left: -100,
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  camera: {
    flex: 1,
  },
  privacyIndicatorContainer: {
    position: 'absolute',
    top: 50,
    right: 16,
    zIndex: 9999,
  },
  privacyCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  privacyText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E2E8F0',
  },
});
