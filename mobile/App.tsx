import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { notificationService } from './src/services/notificationService';
import { registerBackgroundFetchAsync } from './src/services/backgroundTaskService';
import { useChatStore } from './src/store/useChatStore';
import * as Notifications from 'expo-notifications';
import { NavigationContainerRef, useNavigationContainerRef } from '@react-navigation/native';
import updateHistory from './src/config/updateHistory.json';
import { presenceService } from './src/services/presenceService';
import { AutonomousEyes } from './src/components/AutonomousEyes';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { ambientEarService } from './src/services/ambientEarService';
import { useAuthStore } from './src/store/useAuthStore';
import { useSettingsStore } from './src/store/useSettingsStore';
import { outreachCheckInService } from './src/services/outreachCheckInService';

const latestUpdate = updateHistory[0];

function AppContent({ navigationRef }: { navigationRef: any }) {
  const { isDark, colors } = useTheme();
  const [modalVisible, setModalVisible] = useState(false);
  const [modalType, setModalType] = useState<'downloaded' | 'changelog'>('changelog');
  const user = useAuthStore((s) => s.user);
  const ambientEarEnabled = useSettingsStore((s) => s.ambientEarEnabled);
  const privateMode = useSettingsStore((s) => s.privateMode);
  // Token-Safe Outreach Check-In Cadence:
  // Normal state = IDLE (0% mic/camera, 0 tokens).
  // 1. If Nova's latest message is ignored for >= 15 minutes -> record 1 minute (+ vision snap if enabled).
  // 2. Wait 30 minutes gap -> if still ignored, record 1 minute again.
  // 3. Hard cap at 2 check-ins per unanswered message so tokens never exhaust overnight.
  // State is persisted in SecureStore across app restarts to prevent duplicate check-ins or token drain.
  useEffect(() => {
    if (!user || !ambientEarEnabled || privateMode) {
      ambientEarService.stop().catch(() => {});
      return;
    }

    const INITIAL_IGNORE_MS = 15 * 60 * 1000;
    const FOLLOWUP_GAP_MS = 30 * 60 * 1000;
    const CHECKIN_DURATION_MS = 60 * 1000;
    const MAX_CHECKINS_PER_MESSAGE = 2;
    let isChecking = false;

    const checkForUnansweredOutreach = async () => {
      if (isChecking) return;
      isChecking = true;
      try {
        const { messages } = useChatStore.getState();
        if (!messages || messages.length === 0) return;

        let latestMsg = messages[0];
        let latestTs = Date.parse(latestMsg.timestamp || latestMsg.created_at || '') || 0;
        for (let i = 1; i < messages.length; i++) {
          const m = messages[i];
          if (m.isSystemMessage) continue;
          const ts = Date.parse(m.timestamp || m.created_at || '') || 0;
          if (ts >= latestTs) {
            latestTs = ts;
            latestMsg = m;
          }
        }

        if (!latestMsg || latestMsg.isSystemMessage || latestMsg.role !== 'assistant' || !latestTs) {
          return;
        }

        let state = await outreachCheckInService.loadState();
        if (state.msgId !== latestMsg.id) {
          state = await outreachCheckInService.resetForNewMessage(latestMsg.id);
        }

        if (state.count >= MAX_CHECKINS_PER_MESSAGE) {
          return;
        }

        const now = Date.now();
        const elapsedSinceMsg = now - latestTs;

        if (state.count === 0 && elapsedSinceMsg >= INITIAL_IGNORE_MS) {
          await outreachCheckInService.recordCheckIn(latestMsg.id, 1);
          ambientEarService.runIgnoreCheckInWindow(CHECKIN_DURATION_MS, true).catch(() => {});
        } else if (state.count === 1 && now - state.lastRunAt >= FOLLOWUP_GAP_MS) {
          await outreachCheckInService.recordCheckIn(latestMsg.id, 2);
          ambientEarService.runIgnoreCheckInWindow(CHECKIN_DURATION_MS, true).catch(() => {});
        }
      } catch (err) {
        console.warn('[App] checkForUnansweredOutreach error:', err);
      } finally {
        isChecking = false;
      }
    };

    checkForUnansweredOutreach();
    const interval = setInterval(checkForUnansweredOutreach, 60 * 1000);
    return () => clearInterval(interval);
  }, [user, ambientEarEnabled, privateMode]);

  useEffect(() => {
    console.log('APP_VERSION');
    console.log('UPDATE_ID', Updates.updateId);
    console.log('CHANNEL', Updates.channel);
    console.log('RUNTIME_VERSION', Updates.runtimeVersion);
    console.log('IS_EMBEDDED', Updates.isEmbeddedLaunch);
    // All background — never block the UI
    runBackgroundChecks();
    // Initialize notification channels only (safe before auth)
    // Token registration happens post-login via notificationService.registerAfterAuth()
    notificationService.initialize();
    presenceService.initialize();
    registerBackgroundFetchAsync();

    // ── Notification tap handler: user tapped a Nova notification ──────────────
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as any;
      const type = data?.type;

      if (type === 'nova_update') {
        // User tapped the update notification on the notification plate: show restart prompt immediately
        setModalType('downloaded');
        setModalVisible(true);
        return;
      }

      // Navigate to Chat for any Nova notification type
      const novaTypes = ['nova_reply', 'nova_followup', 'nova_reminder', 'nova_auto_reminder', 'nova_moment', 'nova_consciousness'];
      
      if (novaTypes.includes(type)) {
        // 1. Optimistic UI: inject message from push payload immediately
        if (data?.message) {
          useChatStore.getState().injectPendingMessage({
            id: data.messageId || `pending-${Date.now()}`,
            role: 'assistant',
            content: data.message,
            status: 'sent',
            timestamp: new Date().toISOString(),
          });
        }

        // Small delay to allow navigation to mount after cold start
        setTimeout(() => {
          if (navigationRef.current?.isReady()) {
            navigationRef.current.navigate('Chat' as never);
          }
          // Refresh messages to show full history
          useChatStore.getState().checkProactiveMessages();
        }, 100);
      }
    });

    const notifSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as any;
      if (data?.type === 'nova_update') {
        // If an update push arrives in foreground, show update changelog plate
        setModalType('changelog');
        setModalVisible(true);
      }
    });

    return () => {
      tapSub.remove();
      notifSub.remove();
    };
  }, []);

  const runBackgroundChecks = async () => {
    // Check changelog FIRST (independent of OTA)
    await checkChangelog();
    // Skip OTA check in development
    if (!__DEV__) {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          // Post local notification to the device notification plate so user never misses update ready!
          try {
            await (Notifications.scheduleNotificationAsync as any)({
              content: {
                title: `✨ Nova Update Ready!`,
                body: `New update downloaded. Tap to restart and apply new features!`,
                data: { type: 'nova_update' },
                channelId: 'nova_updates',
              },
              trigger: null,
            });
          } catch {}
          // Show update-ready popup to prompt immediate restart
          setModalType('downloaded');
          setModalVisible(true);
        }
      } catch (e: any) {
        // Non-fatal — log so we can diagnose OTA issues
        console.warn('[OTA] checkForUpdateAsync failed:', e?.message);
      }
    }
  };

  const checkChangelog = async () => {
    try {
      const lastSeen = await SecureStore.getItemAsync('lastSeenVersion');
      if (lastSeen !== latestUpdate.version) {
        setModalType('changelog');
        setModalVisible(true);
      }
    } catch {
      // Safe fallback so user never misses update details
      setModalType('changelog');
      setModalVisible(true);
    }
  };

  const handleUpdateNow = async () => {
    try {
      setModalVisible(false);
      await Updates.reloadAsync();
    } catch (err) {
      console.error('[Updates] Reload failed:', err);
    }
  };

  const handleCloseChangelog = async () => {
    try {
      setModalVisible(false);
      await SecureStore.setItemAsync('lastSeenVersion', latestUpdate.version);
    } catch {
      // Non-fatal
    }
  };

  return (
    <SafeAreaProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AppNavigator navigationRef={navigationRef} />
      <ErrorBoundary fallback={null}>
        <AutonomousEyes />
      </ErrorBoundary>
      
      {modalVisible && (
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0, 0, 0, 0.75)' }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              {modalType === 'downloaded' ? '🚀 New Update Ready!' : latestUpdate.title}
            </Text>
            <Text style={styles.versionTag}>
              {modalType === 'downloaded' ? 'Pending Restart' : `v${latestUpdate.version}`}
            </Text>
            
            <ScrollView style={styles.notesContainer} showsVerticalScrollIndicator={false}>
              {modalType === 'downloaded' ? (
                <View style={styles.noteRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={[styles.noteText, { color: colors.textSecondary }]}>
                    A new version of HumanOS has been downloaded. Restart now to activate the latest features and improvements!
                  </Text>
                </View>
              ) : (
                latestUpdate.message.map((note, index) => (
                  <View key={index} style={styles.noteRow}>
                    <Text style={styles.bullet}>•</Text>
                    <Text style={[styles.noteText, { color: colors.textSecondary }]}>{note}</Text>
                  </View>
                ))
              )}
            </ScrollView>

            <View style={styles.buttonContainer}>
              {modalType === 'downloaded' ? (
                <>
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleUpdateNow}>
                    <Text style={styles.primaryBtnText}>Restart & Update Now</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => setModalVisible(false)}>
                    <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>Later</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity style={styles.primaryBtn} onPress={handleCloseChangelog}>
                  <Text style={styles.primaryBtnText}>Got It</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      )}
    </SafeAreaProvider>
  );
}

import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function App() {
  const navigationRef = useNavigationContainerRef();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AppContent navigationRef={navigationRef} />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 99999,
    elevation: 99999,
  },
  modalContent: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 6,
    textAlign: 'center',
  },
  versionTag: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8B5CF6',
    backgroundColor: 'rgba(139, 92, 246, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 20,
  },
  notesContainer: {
    width: '100%',
    maxHeight: 200,
    marginBottom: 24,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  bullet: {
    fontSize: 16,
    color: '#8B5CF6',
    marginRight: 8,
    lineHeight: 22,
  },
  noteText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
  },
  buttonContainer: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: '#8B5CF6',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: 'transparent',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  secondaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
