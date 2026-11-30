import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import * as Updates from 'expo-updates';
import { chatService } from '../services/chatService';
import { useSettingsStore } from '../store/useSettingsStore';
import { outreachCheckInService } from '../services/outreachCheckInService';

export function DiagnosticsScreen({ navigation }: any) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [todayCheckIns, setTodayCheckIns] = useState<number>(0);

  const voiceprintEnrolled = useSettingsStore((s) => s.voiceprintEnrolled);
  const ambientEarEnabled = useSettingsStore((s) => s.ambientEarEnabled);

  const fetchDiagnostics = async () => {
    setLoading(true);
    setError('');
    try {
      const [diag, checkIns] = await Promise.all([
        chatService.getDiagnostics().catch((e) => {
          setError(e?.message || 'Failed to load backend diagnostics');
          return null;
        }),
        outreachCheckInService.getTodayCheckInCount(),
      ]);
      if (diag) setData(diag);
      setTodayCheckIns(checkIns);
    } catch (e: any) {
      setError(e.message || 'Failed to load diagnostics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDiagnostics();
  }, []);

  const otaId = Updates.updateId
    ? `${Updates.updateId.slice(0, 8)}...`
    : Updates.isEmbeddedLaunch
    ? 'Embedded Launch'
    : 'Development';
  const otaChannel = Updates.channel || (Updates.isEmbeddedLaunch ? 'production' : 'development');

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>System Diagnostics</Text>
        <TouchableOpacity onPress={fetchDiagnostics}>
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <Text style={styles.sectionTitle}>AI & Outreach Status</Text>
        <Text style={styles.text}>OTA Update ID: {otaId}</Text>
        <Text style={styles.text}>Release Channel: {otaChannel}</Text>
        <Text style={styles.text}>
          Voiceprint: {voiceprintEnrolled ? '✅ Enrolled (Boss Profile)' : '⚠️ Not Enrolled'}
        </Text>
        <Text style={styles.text}>
          Today's Outreach Check-Ins: {todayCheckIns} (max 2 per unanswered msg)
        </Text>
        <Text style={styles.text}>
          Ambient Ear: {ambientEarEnabled ? 'Active (Smart Check-In)' : 'Disabled'}
        </Text>

        {loading ? (
          <ActivityIndicator size="large" style={{ marginTop: 30 }} />
        ) : error && !data ? (
          <Text style={styles.error}>{error}</Text>
        ) : data ? (
          <>
            <Text style={styles.sectionTitle}>Environment</Text>
            <Text style={styles.text}>Env: {data.environment}</Text>
            <Text style={styles.text}>Latency: {data.latency_ms}ms</Text>

            <Text style={styles.sectionTitle}>Status</Text>
            <Text style={styles.text}>Supabase: {data.status?.supabase}</Text>
            <Text style={styles.text}>NVIDIA API: {data.status?.nvidia_api}</Text>
            <Text style={styles.text}>Render: {data.status?.render}</Text>

            <Text style={styles.sectionTitle}>User Data</Text>
            <Text style={styles.text}>User ID: {data.user_id}</Text>
            <Text style={styles.text}>JWT Status: {data.jwt_status}</Text>

            <Text style={styles.sectionTitle}>Metrics</Text>
            <Text style={styles.text}>Total Memories: {data.metrics?.memory_count}</Text>
            <Text style={styles.text}>Total Chat Messages: {data.metrics?.chat_message_count}</Text>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9f9f9' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingTop: 50,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  title: { fontSize: 18, fontWeight: 'bold' },
  backBtn: { padding: 8 },
  backText: { color: '#007AFF', fontSize: 16 },
  refreshText: { color: '#007AFF', fontSize: 16 },
  content: { padding: 16 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#888',
    marginTop: 20,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  text: { fontSize: 16, marginBottom: 4, color: '#333' },
  error: { color: 'red', margin: 16, textAlign: 'center' },
});
