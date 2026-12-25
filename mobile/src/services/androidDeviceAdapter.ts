/**
 * Nova Android Device Adapter — local capability and permission boundary.
 *
 * This module reports capabilities actually exposed by the installed Expo
 * native modules. It never starts sensors in the background. Each permission
 * request is initiated by a visible user action in DeviceRuntimeScreen.
 */
import { Platform, Vibration } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as Camera from 'expo-camera';
import * as Audio from 'expo-audio';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api } from './api';

const DEVICE_ID_KEY = 'nova_android_device_id';

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export interface AndroidCapabilityStatus {
  id: string;
  label: string;
  description: string;
  permission: PermissionState;
  available: boolean;
  privacySensitive: boolean;
}

export interface AndroidDeviceSnapshot {
  deviceId: string;
  name: string;
  platform: string;
  osVersion: string;
  appVersion: string;
  capabilities: AndroidCapabilityStatus[];
  checkedAt: string;
}

function normalizePermission(result: any): PermissionState {
  if (!result) return 'unavailable';
  if (result.granted || result.status === 'granted') return 'granted';
  if (result.status === 'undetermined') return 'undetermined';
  return 'denied';
}

async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (existing) return existing;
  const created = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
  return created;
}

export const androidDeviceAdapter = {
  async inspect(): Promise<AndroidDeviceSnapshot> {
    const deviceId = await getDeviceId();
    const [camera, microphone, notifications] = await Promise.all([
      Camera.Camera.getCameraPermissionsAsync().catch(() => null),
      Audio.getRecordingPermissionsAsync().catch(() => null),
      Notifications.getPermissionsAsync().catch(() => null),
    ]);

    const cameraState = normalizePermission(camera);
    const microphoneState = normalizePermission(microphone);
    const notificationState = normalizePermission(notifications);

    return {
      deviceId,
      name: Constants.deviceName || 'Android phone',
      platform: Platform.OS,
      osVersion: String(Platform.Version),
      appVersion: Constants.expoConfig?.version || 'unknown',
      checkedAt: new Date().toISOString(),
      capabilities: [
        {
          id: 'camera.capture',
          label: 'Camera',
          description: 'Capture a photo only after an explicit in-app action.',
          permission: Platform.OS === 'web' ? 'unavailable' : cameraState,
          available: Platform.OS === 'android' && cameraState === 'granted',
          privacySensitive: true,
        },
        {
          id: 'microphone.listen',
          label: 'Microphone',
          description: 'Use the existing Nova voice session while visibly active.',
          permission: Platform.OS === 'web' ? 'unavailable' : microphoneState,
          available: Platform.OS === 'android' && microphoneState === 'granted',
          privacySensitive: true,
        },
        {
          id: 'speaker.output',
          label: 'Speaker',
          description: 'Output audio through the existing Nova voice playback path.',
          permission: 'granted',
          available: Platform.OS === 'android',
          privacySensitive: false,
        },
        {
          id: 'display.render',
          label: 'Display',
          description: 'Render Nova interface and status on this phone.',
          permission: 'granted',
          available: true,
          privacySensitive: false,
        },
        {
          id: 'haptics.vibrate',
          label: 'Haptics',
          description: 'Trigger a short vibration after you tap Test.',
          permission: 'granted',
          available: Platform.OS === 'android',
          privacySensitive: false,
        },
        {
          id: 'notifications.send',
          label: 'Notifications',
          description: 'Use the existing Expo notification integration.',
          permission: notificationState,
          available: Platform.OS === 'android' && notificationState === 'granted',
          privacySensitive: true,
        },
      ],
    };
  },

  async requestPermission(capability: 'camera.capture' | 'microphone.listen' | 'notifications.send'): Promise<PermissionState> {
    if (Platform.OS !== 'android') return 'unavailable';
    if (capability === 'camera.capture') {
      return normalizePermission(await Camera.Camera.requestCameraPermissionsAsync());
    }
    if (capability === 'microphone.listen') {
      return normalizePermission(await Audio.requestRecordingPermissionsAsync());
    }
    return normalizePermission(await Notifications.requestPermissionsAsync());
  },

  async testHaptics(): Promise<void> {
    if (Platform.OS !== 'android') return;
    Vibration.vibrate([0, 80, 60, 80]);
  },


  async registerDevice(snapshot: AndroidDeviceSnapshot): Promise<any> {
    const response = await api.post('/devices/register', {
      deviceId: snapshot.deviceId,
      name: snapshot.name,
      kind: 'phone',
      platform: snapshot.platform,
      osVersion: snapshot.osVersion,
      appVersion: snapshot.appVersion,
    });
    return response.data;
  },

  async getPairedDevices(): Promise<any[]> {
    const response = await api.get('/devices/paired');
    return response.data.devices || [];
  },

  async getCloudCatalog(): Promise<any> {
    const response = await api.get('/devices/catalog');
    return response.data;
  },
};
