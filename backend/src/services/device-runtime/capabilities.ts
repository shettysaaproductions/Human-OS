import { CapabilityId, DeviceCapability, DeviceKind } from './types';

/**
 * Canonical capability catalog. Adapters may expose only these typed
 * operations. High-impact physical actions always require fresh confirmation.
 */
export const DEVICE_CAPABILITIES: Record<CapabilityId, DeviceCapability> = {
  'camera.capture': {
    id: 'camera.capture',
    label: 'Camera capture',
    description: 'Capture an image using a device camera.',
    risk: 'medium',
    requiresExplicitConfirmation: true,
  },
  'microphone.listen': {
    id: 'microphone.listen',
    label: 'Microphone input',
    description: 'Capture audio while the user-visible microphone session is active.',
    risk: 'medium',
    requiresExplicitConfirmation: true,
  },
  'speaker.output': {
    id: 'speaker.output',
    label: 'Speaker output',
    description: 'Play user-approved audio through a device speaker.',
    risk: 'low',
    requiresExplicitConfirmation: false,
  },
  'display.render': {
    id: 'display.render',
    label: 'Display output',
    description: 'Render approved content on a connected display.',
    risk: 'low',
    requiresExplicitConfirmation: false,
  },
  'haptics.vibrate': {
    id: 'haptics.vibrate',
    label: 'Haptic feedback',
    description: 'Use a supported vibration or haptic actuator.',
    risk: 'low',
    requiresExplicitConfirmation: false,
  },
  'notifications.send': {
    id: 'notifications.send',
    label: 'Local notification',
    description: 'Show a notification through an authorized device integration.',
    risk: 'medium',
    requiresExplicitConfirmation: true,
  },
  'robot.motion': {
    id: 'robot.motion',
    label: 'Robot movement',
    description: 'Request bounded movement through an independent safety controller.',
    risk: 'high',
    requiresExplicitConfirmation: true,
  },
  'robot.gripper': {
    id: 'robot.gripper',
    label: 'Robot gripper',
    description: 'Request gripper operation through an independent safety controller.',
    risk: 'high',
    requiresExplicitConfirmation: true,
  },
  'appliance.read': {
    id: 'appliance.read',
    label: 'Appliance status',
    description: 'Read status exposed by a supported appliance API.',
    risk: 'informational',
    requiresExplicitConfirmation: false,
  },
  'appliance.control': {
    id: 'appliance.control',
    label: 'Appliance control',
    description: 'Control a supported appliance through a bounded device adapter.',
    risk: 'high',
    requiresExplicitConfirmation: true,
  },
};

export const DEVICE_KIND_LABELS: Record<DeviceKind, string> = {
  phone: 'Mobile phone',
  desktop: 'Desktop / edge computer',
  smart_display: 'Smart display',
  robot: 'Robotics platform',
  smart_accessory: 'Smart accessory / charger / dock',
  appliance: 'Connected appliance',
  embedded: 'Embedded AI device',
};

export function getCapabilitiesForDevice(kind: DeviceKind): DeviceCapability[] {
  const allowed: Record<DeviceKind, CapabilityId[]> = {
    phone: [
      'camera.capture',
      'microphone.listen',
      'speaker.output',
      'display.render',
      'haptics.vibrate',
      'notifications.send',
    ],
    desktop: [
      'camera.capture',
      'microphone.listen',
      'speaker.output',
      'display.render',
      'notifications.send',
    ],
    smart_display: [
      'microphone.listen',
      'speaker.output',
      'display.render',
    ],
    robot: [
      'camera.capture',
      'microphone.listen',
      'speaker.output',
      'display.render',
      'robot.motion',
      'robot.gripper',
    ],
    smart_accessory: [
      'speaker.output',
      'display.render',
      'haptics.vibrate',
      'appliance.read',
    ],
    appliance: ['appliance.read', 'appliance.control'],
    embedded: [
      'microphone.listen',
      'speaker.output',
      'display.render',
      'appliance.read',
    ],
  };

  return allowed[kind].map((id) => DEVICE_CAPABILITIES[id]);
}
