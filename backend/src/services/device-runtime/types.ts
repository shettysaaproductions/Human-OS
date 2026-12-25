/**
 * Nova Device Runtime contracts.
 *
 * Device adapters are trusted application code. Never load arbitrary driver
 * code or execute model-generated shell commands through this interface.
 */

export type DeviceKind =
  | 'phone'
  | 'desktop'
  | 'smart_display'
  | 'robot'
  | 'smart_accessory'
  | 'appliance'
  | 'embedded';

export type CapabilityId =
  | 'camera.capture'
  | 'microphone.listen'
  | 'speaker.output'
  | 'display.render'
  | 'haptics.vibrate'
  | 'notifications.send'
  | 'robot.motion'
  | 'robot.gripper'
  | 'appliance.read'
  | 'appliance.control';

export type CapabilityRisk = 'informational' | 'low' | 'medium' | 'high';

export interface DeviceCapability {
  id: CapabilityId;
  label: string;
  description: string;
  risk: CapabilityRisk;
  requiresExplicitConfirmation: boolean;
}

export interface DeviceManifest {
  id: string;
  ownerId: string;
  name: string;
  kind: DeviceKind;
  capabilities: CapabilityId[];
  firmwareVersion?: string;
  runtimeVersion: string;
}

export interface CapabilityRequest {
  ownerId: string;
  deviceId: string;
  capability: CapabilityId;
  payload: Record<string, unknown>;
  permissionGranted: boolean;
  confirmedByUser?: boolean;
}

export interface DeviceExecutionResult {
  accepted: boolean;
  deviceId: string;
  capability: CapabilityId;
  message: string;
  output?: unknown;
}

export interface DeviceAdapter {
  readonly manifest: DeviceManifest;
  execute(
    capability: CapabilityId,
    payload: Record<string, unknown>,
  ): Promise<unknown>;
  stop?(): Promise<void>;
}

export class DeviceRuntimeError extends Error {
  constructor(
    public readonly code:
      | 'DEVICE_NOT_FOUND'
      | 'OWNER_MISMATCH'
      | 'CAPABILITY_UNAVAILABLE'
      | 'PERMISSION_REQUIRED'
      | 'CONFIRMATION_REQUIRED'
      | 'AGENT_STOPPED'
      | 'DUPLICATE_DEVICE',
    message: string,
  ) {
    super(message);
    this.name = 'DeviceRuntimeError';
  }
}
