import {
  CapabilityRequest,
  DeviceAdapter,
  DeviceExecutionResult,
  DeviceManifest,
  DeviceRuntimeError,
} from './types';
import { DEVICE_CAPABILITIES } from './capabilities';
import { deviceRuntimeStateService } from './DeviceRuntimeStateService';

/**
 * Process-local first iteration of Nova's device registry.
 *
 * This is an adapter contract and policy gate, not a durable production
 * device fleet manager. Persisted registrations, distributed kill-state,
 * device attestation, and real hardware drivers are separate milestones.
 */
export class DeviceRegistry {
  constructor(private readonly durableStopCheck: (ownerId: string) => Promise<boolean> = async () => false) {}

  private readonly devices = new Map<string, DeviceAdapter>();
  private readonly stoppedOwners = new Set<string>();

  register(adapter: DeviceAdapter): DeviceManifest {
    const manifest = adapter.manifest;

    if (!manifest.id.trim() || !manifest.ownerId.trim()) {
      throw new Error('Device id and owner id are required');
    }
    if (this.devices.has(manifest.id)) {
      throw new DeviceRuntimeError(
        'DUPLICATE_DEVICE',
        'A device with this id is already registered.',
      );
    }

    // Reject unknown capability identifiers even if a caller bypasses TS.
    for (const capability of manifest.capabilities) {
      if (!Object.prototype.hasOwnProperty.call(DEVICE_CAPABILITIES, capability)) {
        throw new Error(`Unsupported device capability: ${capability}`);
      }
    }

    // Snapshot identity and capabilities at registration. A retained adapter
    // must not be able to rewrite its owner or expand its permissions later.
    const registeredManifest: DeviceManifest = {
      ...manifest,
      capabilities: [...manifest.capabilities],
    };
    const registeredAdapter: DeviceAdapter = {
      manifest: registeredManifest,
      execute: (capability, payload) => adapter.execute(capability, payload),
      ...(adapter.stop ? { stop: () => adapter.stop!() } : {}),
    };

    this.devices.set(registeredManifest.id, registeredAdapter);
    return { ...registeredManifest, capabilities: [...registeredManifest.capabilities] };
  }

  listForOwner(ownerId: string): DeviceManifest[] {
    return [...this.devices.values()]
      .filter((device) => device.manifest.ownerId === ownerId)
      .map((device) => ({
        ...device.manifest,
        capabilities: [...device.manifest.capabilities],
      }));
  }

  async execute(request: CapabilityRequest): Promise<DeviceExecutionResult> {
    // Fail closed if durable account safety state cannot be read.
    const durablyStopped = await this.durableStopCheck(request.ownerId);
    if (durablyStopped || this.stoppedOwners.has(request.ownerId)) {
      throw new DeviceRuntimeError(
        'AGENT_STOPPED',
        'Nova is stopped for this account. Reactivate the agent before using devices.',
      );
    }

    const adapter = this.devices.get(request.deviceId);
    if (!adapter) {
      throw new DeviceRuntimeError('DEVICE_NOT_FOUND', 'Device is not registered.');
    }

    if (adapter.manifest.ownerId !== request.ownerId) {
      throw new DeviceRuntimeError('OWNER_MISMATCH', 'Device belongs to another account.');
    }

    if (!adapter.manifest.capabilities.includes(request.capability)) {
      throw new DeviceRuntimeError(
        'CAPABILITY_UNAVAILABLE',
        'This device has not declared the requested capability.',
      );
    }

    if (!request.permissionGranted) {
      throw new DeviceRuntimeError(
        'PERMISSION_REQUIRED',
        'The user has not granted this capability permission.',
      );
    }

    const policy = DEVICE_CAPABILITIES[request.capability];
    if (
      (policy.requiresExplicitConfirmation || policy.risk === 'high') &&
      request.confirmedByUser !== true
    ) {
      throw new DeviceRuntimeError(
        'CONFIRMATION_REQUIRED',
        'This action requires fresh, explicit user confirmation.',
      );
    }

    const output = await adapter.execute(request.capability, request.payload);
    return {
      accepted: true,
      deviceId: request.deviceId,
      capability: request.capability,
      message: 'Capability request completed by the registered device adapter.',
      output,
    };
  }

  /**
   * Process-local emergency stop. It blocks new calls immediately and asks
   * registered adapters to stop. This is not yet durable across restarts or
   * multiple server instances; physical devices still need local E-stops.
   */
  async stopOwner(ownerId: string): Promise<void> {
    this.stoppedOwners.add(ownerId);
    const owned = [...this.devices.values()].filter(
      (device) => device.manifest.ownerId === ownerId,
    );
    await Promise.all(
      owned.map(async (device) => {
        if (device.stop) await device.stop();
      }),
    );
  }

  reactivateOwner(ownerId: string): void {
    this.stoppedOwners.delete(ownerId);
  }

  isOwnerStopped(ownerId: string): boolean {
    return this.stoppedOwners.has(ownerId);
  }

  unregister(deviceId: string, ownerId: string): boolean {
    const adapter = this.devices.get(deviceId);
    if (!adapter || adapter.manifest.ownerId !== ownerId) return false;
    this.devices.delete(deviceId);
    return true;
  }
}

export const deviceRegistry = new DeviceRegistry(async (ownerId) => {
  const state = await deviceRuntimeStateService.getForOwner(ownerId);
  return state.agentStopped;
});
