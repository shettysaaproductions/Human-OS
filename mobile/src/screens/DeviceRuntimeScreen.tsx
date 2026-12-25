import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import {
  androidDeviceAdapter,
  AndroidDeviceSnapshot,
  AndroidCapabilityStatus,
  PermissionState,
} from '../services/androidDeviceAdapter';

const permissionLabel: Record<PermissionState, string> = {
  granted: 'Allowed',
  denied: 'Denied',
  undetermined: 'Not requested',
  unavailable: 'Unavailable',
};

export function DeviceRuntimeScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const [snapshot, setSnapshot] = useState<AndroidDeviceSnapshot | null>(null);
  const [cloudCatalog, setCloudCatalog] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState('');
  const [pairedDevice, setPairedDevice] = useState<any>(null);
  const [pairError, setPairError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const local = await androidDeviceAdapter.inspect();
      setSnapshot(local);
      try {
        const [catalog, devices] = await Promise.all([
          androidDeviceAdapter.getCloudCatalog(),
          androidDeviceAdapter.getPairedDevices(),
        ]);
        setCloudCatalog(catalog);
        setPairedDevice(devices.find((device: any) => device.device_id === local.deviceId) || null);
        setCloudError('');
      } catch {
        setCloudError('Cloud runtime is currently unreachable. Local permission status is still available.');
      }
    } catch (error: any) {
      Alert.alert('Device check failed', error?.message || 'Could not inspect Android capabilities.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const pairThisPhone = async () => {
    if (!snapshot || busy) return;
    setBusy('pair-device');
    setPairError('');
    try {
      const result = await androidDeviceAdapter.registerDevice(snapshot);
      setPairedDevice(result.device);
    } catch (error: any) {
      setPairError(error?.response?.data?.error || 'Could not pair this phone with your Nova account.');
    } finally {
      setBusy(null);
    }
  };

  const request = async (capability: 'camera.capture' | 'microphone.listen' | 'notifications.send') => {
    const label = capability === 'camera.capture' ? 'camera' : capability === 'microphone.listen' ? 'microphone' : 'notifications';
    Alert.alert(
      'Allow Nova to use ' + label + '?',
      'Android will show its native permission prompt. Nova will not activate this sensor just by granting permission.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: async () => {
            setBusy(capability);
            try {
              await androidDeviceAdapter.requestPermission(capability);
              await refresh();
            } catch (error: any) {
              Alert.alert('Permission request failed', error?.message || 'Please check Android app settings.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const testHaptics = async () => {
    setBusy('haptics.vibrate');
    try { await androidDeviceAdapter.testHaptics(); }
    finally { setBusy(null); }
  };

  const renderCapability = (item: AndroidCapabilityStatus, index: number) => {
    const permissionCapability = item.id === 'camera.capture' || item.id === 'microphone.listen' || item.id === 'notifications.send';
    const action = item.id === 'haptics.vibrate'
      ? testHaptics
      : permissionCapability
        ? () => request(item.id as 'camera.capture' | 'microphone.listen' | 'notifications.send')
        : undefined;
    const actionLabel = item.id === 'haptics.vibrate' ? 'Test' : item.permission === 'granted' ? 'Granted' : 'Allow';
    const statusColor = item.available ? '#16A34A' : item.permission === 'denied' ? '#DC2626' : colors.textSecondary;

    return (
      <View key={item.id} style={[styles.capability, { borderBottomColor: colors.border }]}>
        <View style={styles.capabilityCopy}>
          <View style={styles.capabilityTitleRow}>
            <Text style={[styles.capabilityTitle, { color: colors.textPrimary }]}>{item.label}</Text>
            <View style={[styles.statusPill, { backgroundColor: item.available ? 'rgba(22,163,74,0.12)' : 'rgba(148,163,184,0.12)' }]}>
              <Text style={{ color: statusColor, fontSize: 11, fontWeight: '700' }}>{item.available ? 'READY' : permissionLabel[item.permission].toUpperCase()}</Text>
            </View>
          </View>
          <Text style={[styles.description, { color: colors.textSecondary }]}>{item.description}</Text>
          {item.privacySensitive && <Text style={styles.privacy}>Privacy-sensitive · user initiated</Text>}
        </View>
        {action && (
          <TouchableOpacity
            onPress={action}
            disabled={!!busy || (item.id !== 'haptics.vibrate' && item.permission === 'granted')}
            style={[styles.action, { borderColor: colors.border, opacity: busy ? 0.5 : 1 }]}
          >
            {busy === item.id ? <ActivityIndicator size="small" color="#8B5CF6" /> : <Text style={{ color: '#8B5CF6', fontWeight: '700' }}>{actionLabel}</Text>}
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>‹ Back</Text></TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Nova Device Runtime</Text>
        <TouchableOpacity onPress={refresh}><Text style={styles.refresh}>Refresh</Text></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.heroTop}>
            <View>
              <Text style={[styles.eyebrow, { color: '#8B5CF6' }]}>ANDROID ADAPTER · PHASE 2</Text>
              <Text style={[styles.deviceName, { color: colors.textPrimary }]}>{snapshot?.name || 'This Android phone'}</Text>
              <Text style={[styles.muted, { color: colors.textSecondary }]}>{Platform.OS} {snapshot?.osVersion || Platform.Version} · App {snapshot?.appVersion || '—'}</Text>
            </View>
            <View style={styles.deviceIcon}><Text style={{ fontSize: 25 }}>📱</Text></View>
          </View>
          <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 14 }]}>Local device identity</Text>
          <Text selectable style={[styles.deviceId, { color: colors.textPrimary }]}>{snapshot?.deviceId || 'Generating…'}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>This installation ID is stored in Android SecureStore. It is not uploaded until you choose to pair this phone.</Text>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>HARDWARE CAPABILITIES</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {loading && !snapshot ? <ActivityIndicator style={{ padding: 24 }} color="#8B5CF6" /> : snapshot?.capabilities.map(renderCapability)}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>ACCOUNT DEVICE PAIRING</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: 16 }]}>
          <Text style={[styles.capabilityTitle, { color: colors.textPrimary }]}>{pairedDevice ? 'This phone is paired' : 'Pair this phone with Nova'}</Text>
          <Text style={[styles.description, { color: colors.textSecondary, marginTop: 6 }]}>{pairedDevice ? `${pairedDevice.name} · ${pairedDevice.platform} · Account registry active` : 'Pairing adds this installation to your authenticated account device registry. It does not enable remote control.'}</Text>
          {pairError ? <Text style={[styles.description, { color: '#DC2626', marginTop: 8 }]}>{pairError}</Text> : null}
          <TouchableOpacity onPress={pairThisPhone} disabled={!snapshot || !!busy || !!pairedDevice} style={[styles.pairButton, { opacity: !snapshot || !!busy || !!pairedDevice ? 0.55 : 1 }]}>
            {busy === 'pair-device' ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.pairButtonText}>{pairedDevice ? 'Paired to account' : 'Pair this phone'}</Text>}
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>CLOUD CONNECTION</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: 16 }]}>
          <Text style={[styles.capabilityTitle, { color: colors.textPrimary }]}>Nova backend capability catalog</Text>
          <Text style={[styles.description, { color: colors.textSecondary, marginTop: 6 }]}>
            {cloudError || (cloudCatalog ? 'Connected · ' + (cloudCatalog.runtime || 'Device runtime') + ' ' + (cloudCatalog.version || '') : 'Checking cloud runtime…')}
          </Text>
          <Text style={[styles.note, { color: colors.textSecondary, marginTop: 8 }]}>The cloud catalog describes supported adapter contracts. It does not mean this phone is paired or remotely controllable yet.</Text>
        </View>

        <View style={styles.safety}>
          <Text style={styles.safetyTitle}>Privacy and safety</Text>
          <Text style={styles.safetyText}>• Permission requests happen only after you tap Allow.</Text>
          <Text style={styles.safetyText}>• Permission does not start camera or microphone capture.</Text>
          <Text style={styles.safetyText}>• The existing Visual Context and Voice Mode controls remain separate.</Text>
          <Text style={styles.safetyText}>• No remote hardware commands are enabled in this phase.</Text>
        </View>
        <Text style={[styles.note, { color: colors.textSecondary, textAlign: 'center', marginTop: 16 }]}>Last checked: {snapshot?.checkedAt ? new Date(snapshot.checkedAt).toLocaleTimeString() : '—'}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  back: { color: '#8B5CF6', fontSize: 16, width: 65 },
  title: { fontSize: 17, fontWeight: '700' },
  refresh: { color: '#8B5CF6', fontWeight: '700', width: 65, textAlign: 'right' },
  content: { padding: 14, paddingBottom: 40 },
  hero: { borderWidth: 1, borderRadius: 16, padding: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  deviceName: { fontSize: 20, fontWeight: '800', marginTop: 7 },
  muted: { fontSize: 12, marginTop: 4 },
  deviceIcon: { width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(139,92,246,0.12)' },
  deviceId: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  note: { fontSize: 11, lineHeight: 16 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1, marginTop: 22, marginBottom: 8, marginLeft: 4 },
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  capability: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  capabilityCopy: { flex: 1, paddingRight: 8 },
  capabilityTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  capabilityTitle: { fontSize: 14, fontWeight: '700' },
  description: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  privacy: { fontSize: 10, color: '#D97706', marginTop: 4 },
  statusPill: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  action: { minWidth: 66, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  pairButton: { backgroundColor: '#8B5CF6', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 14 },
  pairButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  safety: { backgroundColor: 'rgba(22,163,74,0.08)', borderColor: 'rgba(22,163,74,0.22)', borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 20 },
  safetyTitle: { color: '#16A34A', fontSize: 13, fontWeight: '800', marginBottom: 8 },
  safetyText: { color: '#64748B', fontSize: 11, lineHeight: 18 },
});
