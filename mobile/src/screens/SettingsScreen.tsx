import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Switch, Alert, Linking, Modal, FlatList, TextInput, DeviceEventEmitter
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { api } from '../services/api';
import { useTheme, ThemeMode } from '../theme/ThemeContext';
import { useChatStore } from '../store/useChatStore';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { speakerVerificationService } from '../services/speakerVerificationService';
import { ambientEarService, EVENT_NOVA_EAR_STATE_CHANGED, EVENT_NOVA_EAR_INGESTED } from '../services/ambientEarService';
import * as Updates from 'expo-updates';
import * as ExpoAudio from 'expo-audio';

let NativeAudioModule: any = null;
try {
  NativeAudioModule = (ExpoAudio as any)?.AudioModule ?? null;
  if (!NativeAudioModule?.AudioStream) {
    NativeAudioModule = require('expo-audio/build/AudioModule').default;
  }
} catch {}

const APP_VERSION = '0.2.0-beta';

// Countries Nova understands for local time + weekend detection
const COUNTRIES = [
  { code: 'IN', flag: '🇮🇳', name: 'India',          tz: 'IST (UTC+5:30)',  weekend: 'Sat–Sun' },
  { code: 'US', flag: '🇺🇸', name: 'United States',  tz: 'EST (UTC−5)',     weekend: 'Sat–Sun' },
  { code: 'UK', flag: '🇬🇧', name: 'United Kingdom', tz: 'GMT (UTC+0)',     weekend: 'Sat–Sun' },
  { code: 'AU', flag: '🇦🇺', name: 'Australia',      tz: 'AEST (UTC+10)',  weekend: 'Sat–Sun' },
  { code: 'CA', flag: '🇨🇦', name: 'Canada',         tz: 'EST (UTC−5)',    weekend: 'Sat–Sun' },
  { code: 'AE', flag: '🇦🇪', name: 'UAE',            tz: 'GST (UTC+4)',    weekend: 'Fri–Sat' },
  { code: 'SA', flag: '🇸🇦', name: 'Saudi Arabia',   tz: 'AST (UTC+3)',    weekend: 'Fri–Sat' },
  { code: 'PK', flag: '🇵🇰', name: 'Pakistan',       tz: 'PKT (UTC+5)',    weekend: 'Sat–Sun' },
  { code: 'BD', flag: '🇧🇩', name: 'Bangladesh',     tz: 'BST (UTC+6)',    weekend: 'Fri–Sat' },
  { code: 'SG', flag: '🇸🇬', name: 'Singapore',      tz: 'SGT (UTC+8)',    weekend: 'Sat–Sun' },
  { code: 'JP', flag: '🇯🇵', name: 'Japan',          tz: 'JST (UTC+9)',    weekend: 'Sat–Sun' },
  { code: 'DE', flag: '🇩🇪', name: 'Germany',        tz: 'CET (UTC+1)',    weekend: 'Sat–Sun' },
  { code: 'FR', flag: '🇫🇷', name: 'France',         tz: 'CET (UTC+1)',    weekend: 'Sat–Sun' },
  { code: 'BR', flag: '🇧🇷', name: 'Brazil',         tz: 'BRT (UTC−3)',    weekend: 'Sat–Sun' },
  { code: 'ZA', flag: '🇿🇦', name: 'South Africa',   tz: 'SAST (UTC+2)',   weekend: 'Sat–Sun' },
  { code: 'NG', flag: '🇳🇬', name: 'Nigeria',        tz: 'WAT (UTC+1)',    weekend: 'Sat–Sun' },
  { code: 'KE', flag: '🇰🇪', name: 'Kenya',          tz: 'EAT (UTC+3)',    weekend: 'Sat–Sun' },
  { code: 'NZ', flag: '🇳🇿', name: 'New Zealand',    tz: 'NZST (UTC+12)',  weekend: 'Sat–Sun' },
];

export function SettingsScreen() {
  const navigation = useNavigation<any>();
  const { colors, themeMode, setThemeMode } = useTheme();
  const { developerMode, setDeveloperMode } = useChatStore();
  const { logout } = useAuthStore();

  // Notification settings (local state — could persist to backend)
  const [momentNotifs, setMomentNotifs] = useState(true);
  const [reflectionNotifs, setReflectionNotifs] = useState(true);
  const [goalNotifs, setGoalNotifs] = useState(true);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [country, setCountry] = useState('IN');
  const [countryModalVisible, setCountryModalVisible] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);

  // Shoot Dead modal state
  const [shootDeadVisible, setShootDeadVisible] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Memory privacy control
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memoryLoading, setMemoryLoading] = useState(true);
  const [memorySaving, setMemorySaving] = useState(false);

  // Always-On Companion & Voiceprint state
  const ambientEarEnabled = useSettingsStore((s) => s.ambientEarEnabled);
  const setAmbientEarEnabled = useSettingsStore((s) => s.setAmbientEarEnabled);
  const privateMode = useSettingsStore((s) => s.privateMode);
  const visualContextModeEnabled = useSettingsStore((s) => s.visualContextModeEnabled);
  const setVisualContextModeEnabled = useSettingsStore((s) => s.setVisualContextModeEnabled);
  const voiceprintEnrolled = useSettingsStore((s) => s.voiceprintEnrolled);

  const [voiceprintModalVisible, setVoiceprintModalVisible] = useState(false);
  const [enrollmentStep, setEnrollmentStep] = useState(0);
  const [isRecordingEnrollment, setIsRecordingEnrollment] = useState(false);
  const [enrollmentSamples, setEnrollmentSamples] = useState<Int16Array[]>([]);

  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [enrollmentAudioLevel, setEnrollmentAudioLevel] = useState(0);
  const [isCheckInRunning, setIsCheckInRunning] = useState(false);
  const [lastAmbientStatus, setLastAmbientStatus] = useState<string>('');
  const enrollmentStreamRef = useRef<any>(null);
  const enrollmentPcmRef = useRef<number[]>([]);
  const enrollmentTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const s1 = DeviceEventEmitter.addListener(EVENT_NOVA_EAR_STATE_CHANGED, (data: any) => {
      setIsCheckInRunning(Boolean(data?.isRunning));
    });
    const s2 = DeviceEventEmitter.addListener(EVENT_NOVA_EAR_INGESTED, (data: any) => {
      if (data?.status === 'mic_live') {
        setLastAmbientStatus('Mic live (16kHz PCM active)... speak now');
      } else if (data?.status === 'speech_detected') {
        setLastAmbientStatus(`Speech detected (${data.durationSec}s), sending to Nova...`);
      } else if (data?.status === 'processed') {
        setLastAmbientStatus(`Saved (${data.speaker}): "${data.transcript}"`);
      } else if (data?.status === 'ignored') {
        setLastAmbientStatus(`Filtered (${data.reason || 'noise'})`);
      } else if (data?.status === 'deduplicated') {
        setLastAmbientStatus(`Duplicate skipped: "${data.transcript}"`);
      } else if (data?.status === 'error') {
        setLastAmbientStatus(`Upload error: ${data.reason}`);
      }
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  const ENROLLMENT_SENTENCES = [
    "Hey Nova, this is Shetty Saa speaking.",
    "Always stay alert and guard my tasks and ideas.",
    "Music and business build the future of HumanOS."
  ];

  const cleanupEnrollmentCapture = useCallback(async () => {
    if (enrollmentTimerRef.current) {
      clearInterval(enrollmentTimerRef.current);
      enrollmentTimerRef.current = null;
    }
    if (enrollmentStreamRef.current) {
      try {
        enrollmentStreamRef.current.removeAllListeners?.('audioStreamBuffer');
        await enrollmentStreamRef.current.stop?.();
      } catch {}
      enrollmentStreamRef.current = null;
    }
    setIsRecordingEnrollment(false);
    setRecordingSeconds(0);
    setEnrollmentAudioLevel(0);
    ambientEarService.resumeAfterCall().catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      cleanupEnrollmentCapture().catch(() => {});
    };
  }, [cleanupEnrollmentCapture]);

  const handleToggleAmbientEar = useCallback(async (value: boolean) => {
    setAmbientEarEnabled(value);
    if (!value) {
      await ambientEarService.stop();
    }
  }, [setAmbientEarEnabled]);

  const handleTogglePrivateMode = useCallback(async (value: boolean) => {
    await ambientEarService.setPrivateMode(value);
  }, []);

  const handleToggleVisualContext = useCallback((value: boolean) => {
    setVisualContextModeEnabled(value);
  }, [setVisualContextModeEnabled]);

  const handleStartEnrollment = () => {
    cleanupEnrollmentCapture().catch(() => {});
    setEnrollmentStep(0);
    setEnrollmentSamples([]);
    setVoiceprintModalVisible(true);
  };

  const stopAndSaveEnrollmentCapture = useCallback(async () => {
    if (!isRecordingEnrollment) return;

    const captured = enrollmentPcmRef.current.slice();
    enrollmentPcmRef.current = [];
    await cleanupEnrollmentCapture();

    if (captured.length < 8000) {
      Alert.alert(
        'Sample Too Short',
        'Please speak the full sentence clearly (at least 1 second of voice) before tapping Stop.'
      );
      return;
    }

    const sample = new Int16Array(captured);
    // Verify non-silent audio energy
    let sumSq = 0;
    for (let i = 0; i < sample.length; i++) {
      const norm = sample[i] / 32768.0;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / sample.length);
    if (rms < 0.003) {
      Alert.alert(
        'No Voice Detected',
        'The microphone did not pick up clear speech. Please speak closer to the mic and try again.'
      );
      return;
    }

    try {
      const updated = [...enrollmentSamples, sample];
      setEnrollmentSamples(updated);

      if (enrollmentStep + 1 < ENROLLMENT_SENTENCES.length) {
        setEnrollmentStep(enrollmentStep + 1);
      } else {
        await speakerVerificationService.enrollBossVoiceprint(updated);
        setVoiceprintModalVisible(false);
        Alert.alert(
          'Voiceprint Enrolled! 🎉',
          'Your 16kHz PCM voice samples have been analyzed and your unique acoustic voiceprint is saved securely on your device.'
        );
      }
    } catch (e: any) {
      console.warn('[Voiceprint] Failed to save enrollment:', e);
      Alert.alert('Enrollment Error', e?.message || 'Could not process voice sample.');
    }
  }, [isRecordingEnrollment, cleanupEnrollmentCapture, enrollmentSamples, enrollmentStep]);

  const handleRecordEnrollmentSentence = async () => {
    if (isRecordingEnrollment) {
      await stopAndSaveEnrollmentCapture();
      return;
    }

    try {
      const { granted } = await ExpoAudio.requestRecordingPermissionsAsync();
      if (!granted) {
        Alert.alert('Microphone Access', 'Please grant microphone access to enroll your voiceprint.');
        return;
      }

      if (!NativeAudioModule?.AudioStream) {
        Alert.alert('Audio Stream Unavailable', 'Live 16kHz PCM AudioStream is not available on this build.');
        return;
      }

      if (ExpoAudio.setAudioModeAsync) {
        await ExpoAudio.setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: true,
          interruptionMode: 'mixWithOthers',
        }).catch(() => {});
      }

      // Pause ambient ear if running during a check-in so mic isn't contested
      await ambientEarService.pauseForCall().catch(() => {});

      enrollmentPcmRef.current = [];
      setRecordingSeconds(0);
      setEnrollmentAudioLevel(0);
      setIsRecordingEnrollment(true);

      const stream = new NativeAudioModule.AudioStream({
        sampleRate: 16000,
        channels: 1,
        encoding: 'float32',
      });

      stream.addListener('audioStreamBuffer', (buffer: any) => {
        if (!buffer?.data) return;
        const float32 = new Float32Array(buffer.data as ArrayBuffer);
        let sumSq = 0;
        for (let i = 0; i < float32.length; i++) {
          const s = Math.max(-1, Math.min(1, float32[i]));
          sumSq += s * s;
          enrollmentPcmRef.current.push(s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff));
        }
        const rms = float32.length > 0 ? Math.sqrt(sumSq / float32.length) : 0;
        setEnrollmentAudioLevel(Math.min(1, rms * 6));
      });

      await stream.start();
      enrollmentStreamRef.current = stream;

      let elapsed = 0;
      enrollmentTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSeconds(elapsed);
        if (elapsed >= 15) {
          stopAndSaveEnrollmentCapture().catch(() => {});
        }
      }, 1000);
    } catch (err: any) {
      console.warn('[Voiceprint] Start error:', err);
      Alert.alert('Microphone Error', `Could not access microphone: ${err?.message || 'Please check app permissions.'}`);
      await cleanupEnrollmentCapture();
    }
  };

  const handleClearVoiceprint = () => {
    Alert.alert(
      'Clear Voiceprint',
      'Are you sure you want to remove your enrolled Boss voiceprint?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await speakerVerificationService.clearEnrolledVoiceprint();
            Alert.alert('Cleared', 'Voiceprint removed.');
          }
        }
      ]
    );
  };

  // Load saved country from profile on mount
  useEffect(() => {
    api.get('/onboarding/status').then(res => {
      const c = res.data?.country || res.data?.profile?.country;
      if (c) setCountry(c);
    }).catch(() => {});
  }, []);

  const handleSelectCountry = useCallback(async (code: string) => {
    setCountryModalVisible(false);
    if (code === country) return;
    setSavingCountry(true);
    setCountry(code);
    try {
      await api.patch('/onboarding/profile', { country: code });
    } catch {
      Alert.alert('Error', 'Could not save country. Please try again.');
      setCountry(country); // revert
    } finally {
      setSavingCountry(false);
    }
  }, [country]);

  const selectedCountry = COUNTRIES.find(c => c.code === country) || COUNTRIES[0];

  // Memory privacy control — fetch server-authoritative setting
  useEffect(() => {
    api.get('/memories/settings').then(res => {
      const enabled = res.data?.data?.memory_enabled;
      if (typeof enabled === 'boolean') setMemoryEnabled(enabled);
    }).catch(() => {}).finally(() => setMemoryLoading(false));
  }, []);

  const handleToggleMemory = useCallback(async (value: boolean) => {
    const prev = memoryEnabled;
    setMemoryEnabled(value);
    setMemorySaving(true);
    try {
      const res = await api.patch('/memories/settings', { memory_enabled: value });
      const confirmed = res.data?.data?.memory_enabled;
      if (typeof confirmed === 'boolean') setMemoryEnabled(confirmed);
    } catch {
      setMemoryEnabled(prev);
      Alert.alert('Error', 'Could not save memory setting. Please try again.');
    } finally {
      setMemorySaving(false);
    }
  }, [memoryEnabled]);

  const handleExport = useCallback(async () => {
    try {
      setExporting(true);
      const res = await api.get('/memories/export');
      const exported = res.data.data;
      Alert.alert(
        'Export Ready',
        `Your data export is ready:\n• ${exported?.memoriesCount || 0} memories\n• ${exported?.reflectionsCount || 0} reflections\n• ${exported?.momentsCount || 0} moments\n\nIn production, this would be emailed to you.`,
        [{ text: 'OK' }]
      );
    } catch (err) {
      Alert.alert('Export Failed', 'Could not export data. Please try again.');
    } finally {
      setExporting(false);
    }
  }, []);

  const handleMarkDead = useCallback(() => {
    setDeleteInput('');
    setShootDeadVisible(true);
  }, []);

  const confirmShootDead = useCallback(async () => {
    if (deleteInput !== 'DELETE') {
      Alert.alert('Invalid', 'You must type exactly DELETE to confirm.');
      return;
    }
    
    setIsDeleting(true);
    try {
      await api.delete('/auth/mark-dead');
      setShootDeadVisible(false);
      await logout(); // Wipe local tokens and redirect to Auth
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.details?.[0] ||
        err?.message ||
        'Failed to eradicate data.';
      Alert.alert('Error', msg);
      setIsDeleting(false);
    }
  }, [deleteInput, logout]);

  const handleSelectTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: async () => {
            await logout();
        }}
      ]
    );
  };

  return (
    <SafeAreaView style={[st.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[st.header, { borderBottomColor: colors.divider }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={st.backBtn}>
          <Text style={st.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={[st.title, { color: colors.textPrimary }]}>Settings</Text>
        <View style={st.backBtn} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>

        {/* ── Location & Time ───────────────────────────── */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>🌍 LOCATION & TIME</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={() => setCountryModalVisible(true)} disabled={savingCountry}>
            <View>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>
                {selectedCountry.flag}  {selectedCountry.name}
              </Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                {selectedCountry.tz}  ·  Weekend: {selectedCountry.weekend}
              </Text>
            </View>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>
              {savingCountry ? '...' : '›'}
            </Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <View style={st.row}>
            <Text style={[st.rowSub, { color: colors.textSecondary, flex: 1 }]}>
              Nova uses this to know your current time, day of the week, and what counts as a weekend for you.
            </Text>
          </View>
        </View>

        {/* ── Always-On Companion (Ear & Eye) ──────────── */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>🎙️ ALWAYS-ON COMPANION (EAR & EYE)</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {/* Ambient Ear Switch */}
          <View style={st.row}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Ambient Ear (Smart Check-In)</Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                {ambientEarEnabled
                  ? isCheckInRunning
                    ? 'Listening now (1 min bounded check-in)...'
                    : 'Armed · 15m ignored → 1m check-in, +30m gap → 1m (max 2)'
                  : 'Off'}
              </Text>
            </View>
            <Switch
              value={ambientEarEnabled}
              onValueChange={handleToggleAmbientEar}
              trackColor={{ true: '#10B981', false: colors.border }}
              thumbColor={ambientEarEnabled ? '#fff' : '#666'}
            />
          </View>
          {ambientEarEnabled && !privateMode && (
            <>
              <View style={[st.divider, { backgroundColor: colors.divider }]} />
              <TouchableOpacity
                style={st.row}
                onPress={async () => {
                  if (isCheckInRunning) {
                    await ambientEarService.stop();
                  } else {
                    setLastAmbientStatus('Listening for 30s... speak naturally now');
                    await ambientEarService.runIgnoreCheckInWindow(30000, false);
                  }
                }}
              >
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={[st.rowLabel, { color: isCheckInRunning ? '#EF4444' : '#10B981', fontSize: 14 }]}>
                    {isCheckInRunning ? '⏹️ Stop Test Check-In' : '🧪 Run 30s Smart Check-In Test'}
                  </Text>
                  <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                    {lastAmbientStatus || 'Tap to test intake-only capture without waiting 15m'}
                  </Text>
                </View>
                <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
              </TouchableOpacity>
            </>
          )}
          <View style={[st.divider, { backgroundColor: colors.divider }]} />

          {/* Private Mode / Mute Ear Quick Toggle */}
          <View style={st.row}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[st.rowLabel, { color: privateMode ? '#EF4444' : colors.textPrimary }]}>
                {privateMode ? '🛡️ Private Mode (Muted)' : 'Private Mode / Mute Ear'}
              </Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                {privateMode ? 'Microphone capture halted immediately' : 'Tap to mute all ambient sensing'}
              </Text>
            </View>
            <Switch
              value={privateMode}
              onValueChange={handleTogglePrivateMode}
              trackColor={{ true: '#EF4444', false: colors.border }}
              thumbColor={privateMode ? '#fff' : '#666'}
            />
          </View>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />

          {/* Voiceprint Enrollment */}
          <TouchableOpacity style={st.row} onPress={handleStartEnrollment}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Voiceprint Enrollment (Boss)</Text>
              <Text style={[st.rowSub, { color: voiceprintEnrolled ? '#10B981' : colors.textSecondary }]}>
                {voiceprintEnrolled ? '✓ Enrolled (Shetty Saa) · Tap to re-enroll' : 'Not enrolled · Tap to record 3 sentences'}
              </Text>
            </View>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          {voiceprintEnrolled && (
            <>
              <View style={[st.divider, { backgroundColor: colors.divider }]} />
              <TouchableOpacity style={st.row} onPress={handleClearVoiceprint}>
                <Text style={[st.rowLabel, { color: '#EF4444', fontSize: 13 }]}>Reset Enrolled Voiceprint</Text>
              </TouchableOpacity>
            </>
          )}
          <View style={[st.divider, { backgroundColor: colors.divider }]} />

          {/* Visual Context Mode Switch */}
          <View style={st.row}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Visual Context Mode (Smart Eye)</Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                {visualContextModeEnabled ? 'Active with visible status dot · Scene-diffing enabled' : 'Disabled · Never snaps without consent'}
              </Text>
            </View>
            <Switch
              value={visualContextModeEnabled}
              onValueChange={handleToggleVisualContext}
              trackColor={{ true: '#8B5CF6', false: colors.border }}
              thumbColor={visualContextModeEnabled ? '#fff' : '#666'}
            />
          </View>
        </View>

        {/* ── Memory Privacy ───────────────────────────── */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>🧠 MEMORY</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={st.row}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Memory</Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>
                {memoryLoading ? 'Loading...' : memoryEnabled ? 'On' : 'Off'}
              </Text>
            </View>
            <Switch
              value={memoryEnabled}
              onValueChange={handleToggleMemory}
              disabled={memoryLoading || memorySaving}
              trackColor={{ true: '#8B5CF6', false: colors.border }}
              thumbColor={memoryEnabled ? '#fff' : '#666'}
            />
          </View>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <View style={st.row}>
            <Text style={[st.rowSub, { color: colors.textSecondary, flex: 1 }]}>
              Nova won't save or use persistent memories while this is off.
            </Text>
          </View>
          <TouchableOpacity style={st.row} onPress={() => navigation.navigate('Brain', { screen: 'Memories' })}>
            <Text style={[st.rowLabel, { color: '#06B6D4' }]}>Manage Nova's memories</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* ── Voiceprint Enrollment Modal ───────────────── */}
        <Modal
          visible={voiceprintModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setVoiceprintModalVisible(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <View style={[st.modalHeader, { borderBottomColor: colors.divider }]}>
              <Text style={[st.modalTitle, { color: colors.textPrimary }]}>Boss Voiceprint Enrollment</Text>
              <TouchableOpacity onPress={() => setVoiceprintModalVisible(false)}>
                <Text style={{ color: '#8B5CF6', fontSize: 16, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <View style={{ padding: 20, flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ fontSize: 14, color: '#8B5CF6', fontWeight: 'bold', marginBottom: 10, letterSpacing: 1 }}>
                SENTENCE {enrollmentStep + 1} OF 3
              </Text>
              <View style={{ backgroundColor: colors.card, padding: 24, borderRadius: 16, borderWidth: 1, borderColor: colors.border, width: '100%', marginBottom: 30 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '600', lineHeight: 26, textAlign: 'center' }}>
                  "{ENROLLMENT_SENTENCES[enrollmentStep]}"
                </Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 20, paddingHorizontal: 20 }}>
                Tap Start, read the sentence at your own pace, then tap Stop & Save. Nova captures real 16kHz PCM audio locally to build your voiceprint.
              </Text>

              {isRecordingEnrollment && (
                <View style={{ width: '80%', marginBottom: 20, alignItems: 'center' }}>
                  <View style={{ width: '100%', height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
                    <View
                      style={{
                        width: `${Math.max(8, Math.round(enrollmentAudioLevel * 100))}%`,
                        height: '100%',
                        backgroundColor: '#10B981',
                      }}
                    />
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                    Capturing 16kHz PCM voice... ({recordingSeconds}s / 15s max)
                  </Text>
                </View>
              )}

              <TouchableOpacity
                onPress={handleRecordEnrollmentSentence}
                style={{
                  backgroundColor: isRecordingEnrollment ? '#EF4444' : '#10B981',
                  paddingVertical: 16,
                  paddingHorizontal: 36,
                  borderRadius: 30,
                  flexDirection: 'row',
                  alignItems: 'center',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.3,
                  shadowRadius: 5,
                  elevation: 6
                }}
              >
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>
                  {isRecordingEnrollment
                    ? `⏹️ Stop & Save Sample (${recordingSeconds}s)`
                    : '🎙️ Start Recording Sample'}
                </Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </Modal>

        {/* ── Country Picker Modal ──────────────────────── */}
        <Modal visible={countryModalVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCountryModalVisible(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <View style={[st.modalHeader, { borderBottomColor: colors.divider }]}>
              <Text style={[st.modalTitle, { color: colors.textPrimary }]}>Select Your Country</Text>
              <TouchableOpacity onPress={() => setCountryModalVisible(false)}>
                <Text style={{ color: '#8B5CF6', fontSize: 16, fontWeight: '600' }}>Done</Text>
              </TouchableOpacity>
            </View>
            <FlatList
              data={COUNTRIES}
              keyExtractor={item => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[st.countryRow, { borderBottomColor: colors.divider },
                    item.code === country && { backgroundColor: colors.card }]}
                  onPress={() => handleSelectCountry(item.code)}
                >
                  <Text style={{ fontSize: 26, marginRight: 12 }}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[{ fontSize: 15, fontWeight: '500' }, { color: colors.textPrimary }]}>{item.name}</Text>
                    <Text style={[{ fontSize: 12 }, { color: colors.textSecondary }]}>{item.tz}  ·  Weekend: {item.weekend}</Text>
                  </View>
                  {item.code === country && <Text style={{ color: '#8B5CF6', fontWeight: 'bold', fontSize: 18 }}>✓</Text>}
                </TouchableOpacity>
              )}
            />
          </SafeAreaView>
        </Modal>

        {/* ── Shoot Dead Modal ──────────────────────────── */}
        <Modal visible={shootDeadVisible} transparent={true} animationType="fade" onRequestClose={() => !isDeleting && setShootDeadVisible(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 }}>
            <View style={{ backgroundColor: colors.card, padding: 24, borderRadius: 16, borderColor: '#EF4444', borderWidth: 2 }}>
              <Text style={{ color: '#EF4444', fontSize: 20, fontWeight: 'bold', marginBottom: 16 }}>⚠️ Shoot Dead User</Text>
              
              <Text style={{ color: colors.textPrimary, fontSize: 16, marginBottom: 12, lineHeight: 22 }}>
                This will permanently delete your account and ALL Nova data associated with it, including memories, conversations, LifeThreads, reminders, tasks, presence, cognitive state, and proactive history.
              </Text>
              
              <Text style={{ color: colors.textSecondary, fontSize: 15, marginBottom: 20, fontWeight: '600' }}>
                This cannot be undone.
              </Text>
              
              <Text style={{ color: colors.textPrimary, fontSize: 14, marginBottom: 8 }}>
                Type <Text style={{ fontWeight: 'bold', color: '#EF4444' }}>DELETE</Text> to confirm.
              </Text>
              
              <TextInput
                style={{ backgroundColor: colors.background, color: colors.textPrimary, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.border, marginBottom: 24, fontSize: 16 }}
                value={deleteInput}
                onChangeText={setDeleteInput}
                autoCapitalize="none"
                editable={!isDeleting}
              />
              
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
                <TouchableOpacity onPress={() => setShootDeadVisible(false)} disabled={isDeleting} style={{ paddingVertical: 12, paddingHorizontal: 16 }}>
                  <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 16 }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={confirmShootDead} 
                  disabled={isDeleting || deleteInput !== 'DELETE'}
                  style={{ backgroundColor: deleteInput === 'DELETE' ? '#EF4444' : '#ef444460', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 }}
                >
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>{isDeleting ? 'Deleting...' : 'Shoot Dead'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* ── Theme ────────────────────────────────────── */}
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={() => handleSelectTheme('system')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>System Default</Text>
            {themeMode === 'system' && <Text style={st.checkmark}>✓</Text>}
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={() => handleSelectTheme('dark')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Dark Mode</Text>
            {themeMode === 'dark' && <Text style={st.checkmark}>✓</Text>}
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={() => handleSelectTheme('light')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Light Mode</Text>
            {themeMode === 'light' && <Text style={st.checkmark}>✓</Text>}
          </TouchableOpacity>
        </View>

        {/* Moments & Notifications */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>⚡ MOMENTS & NOTIFICATIONS</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <SettingsRow label="Moment notifications" value={momentNotifs} onToggle={setMomentNotifs} />
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <SettingsRow label="Reflection notifications" value={reflectionNotifs} onToggle={setReflectionNotifs} />
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <SettingsRow label="Goal check-ins" value={goalNotifs} onToggle={setGoalNotifs} />
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <SettingsRow label="Quiet hours (10pm – 8am)" value={quietHoursEnabled} onToggle={setQuietHoursEnabled} />
        </View>

        {/* Nova Device Runtime */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>📱 NOVA HARDWARE</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={() => navigation.navigate('DeviceRuntime')}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Android Device Runtime</Text>
              <Text style={[st.rowSub, { color: colors.textSecondary }]}>Camera, microphone, speaker, haptics and permissions</Text>
            </View>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Privacy */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>🔒 PRIVACY</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={() => Alert.alert('Privacy', 'All your data is encrypted at rest and never shared with third parties.')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Privacy Policy</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={() => Alert.alert('Data', 'Nova stores your memories, emotions, goals, and reflections on secure servers using Supabase with encryption.')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>How Nova stores your data</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Data Export */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>📦 DATA</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={handleExport} disabled={exporting}>
            <Text style={[st.rowLabel, { color: '#06B6D4' }]}>{exporting ? 'Exporting...' : 'Export My Data'}</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={() => navigation.navigate('Brain', { screen: 'Memories' })}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Manage Memories</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          
          <TouchableOpacity style={[st.row, st.markDeadBtn]} onPress={handleMarkDead}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={st.markDeadIcon}>🔫</Text>
              <Text style={st.markDeadText}>Mark Dead (Shoot)</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Feedback */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>💬 FEEDBACK</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={st.row} onPress={() => navigation.navigate('Feedback')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Send Feedback</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={() => Linking.openURL('mailto:hello@nova.ai?subject=Nova Feedback')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Email the team</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* About */}
        <Text style={[st.sectionLabel, { color: colors.textSecondary }]}>ℹ️ ABOUT NOVA</Text>
        <View style={[st.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={st.row}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Version</Text>
            <Text style={[st.rowValue, { color: colors.textSecondary }]}>{APP_VERSION}</Text>
          </View>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <View style={st.row}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Build</Text>
            <Text style={[st.rowValue, { color: colors.textSecondary }]}>Beta</Text>
          </View>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity style={st.row} onPress={async () => {
            try {
              Alert.alert('Checking...', 'Looking for updates.');
              const update = await Updates.checkForUpdateAsync();
              if (update.isAvailable) {
                Alert.alert('Update Found', 'Downloading the latest update...');
                await Updates.fetchUpdateAsync();
                Alert.alert('Success', 'Update downloaded! Restarting app...', [
                  { text: 'OK', onPress: () => Updates.reloadAsync() }
                ]);
              } else {
                Alert.alert('Up to date', 'You are already on the latest version.');
              }
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to check for updates.');
            }
          }}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Check for Updates</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.border }]} />
          
          <TouchableOpacity style={st.row} onPress={() => navigation.navigate('UpdateHistory')}>
            <Text style={[st.rowLabel, { color: colors.textPrimary }]}>Update History</Text>
            <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
          </TouchableOpacity>
          <View style={[st.divider, { backgroundColor: colors.divider }]} />
          <SettingsRow label="Developer Mode" value={developerMode} onToggle={setDeveloperMode} />
          {developerMode && (
            <>
              <View style={[st.divider, { backgroundColor: colors.divider }]} />
              <TouchableOpacity style={st.row} onPress={() => navigation.navigate('Diagnostics')}>
                <Text style={[st.rowLabel, { color: '#F59E0B' }]}>View Diagnostics</Text>
                <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
              </TouchableOpacity>
              <View style={[st.divider, { backgroundColor: colors.divider }]} />
              <TouchableOpacity style={st.row} onPress={() => navigation.navigate('Brain', { screen: 'Founder' })}>
                <Text style={[st.rowLabel, { color: '#F59E0B' }]}>Founder Dashboard</Text>
                <Text style={[st.chevron, { color: colors.textSecondary }]}>›</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        <View style={{ height: 32 }} />
        <TouchableOpacity 
          style={{
            marginHorizontal: 12,
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            padding: 16,
            borderRadius: 14,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: 'rgba(239, 68, 68, 0.2)'
          }} 
          onPress={handleLogout}
        >
          <Text style={{ color: '#EF4444', fontWeight: 'bold', fontSize: 16 }}>Log Out</Text>
        </TouchableOpacity>

        <View style={{ height: 48 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingsRow({ label, value, onToggle }: { label: string; value: boolean; onToggle: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={st.row}>
      <Text style={[st.rowLabel, { color: colors.textPrimary }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ true: '#8B5CF6', false: colors.border }}
        thumbColor={value ? '#fff' : '#666'}
      />
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: { width: 60 },
  backText: { color: '#8B5CF6', fontSize: 18 },
  title: { fontSize: 18, fontWeight: 'bold' },
  sectionLabel: { fontSize: 11, fontWeight: '700', marginHorizontal: 16, marginTop: 24, marginBottom: 6, letterSpacing: 0.8 },
  section: {
    borderRadius: 14,
    borderWidth: 1,
    marginHorizontal: 12
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13 },
  rowLabel: { fontSize: 15 },
  rowSub: { fontSize: 12, marginTop: 2 },
  rowValue: { fontSize: 15 },
  chevron: { fontSize: 20 },
  checkmark: { color: '#8B5CF6', fontWeight: 'bold', fontSize: 16 },
  divider: { height: 1, marginHorizontal: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  countryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  markDeadBtn: { 
    backgroundColor: 'rgba(239, 68, 68, 0.1)', 
    borderBottomLeftRadius: 14, 
    borderBottomRightRadius: 14 
  },
  markDeadIcon: { fontSize: 20, marginRight: 10 },
  markDeadText: { color: '#EF4444', fontSize: 15, fontWeight: 'bold', letterSpacing: 0.5 },
});
