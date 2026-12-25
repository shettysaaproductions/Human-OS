import { Router, Request, Response } from 'express';
import {
  DEVICE_CAPABILITIES,
  DEVICE_KIND_LABELS,
  DeviceKind,
  deviceRegistry,
  getCapabilitiesForDevice,
} from '../services/device-runtime';
import { deviceRuntimeStateService } from '../services/device-runtime/DeviceRuntimeStateService';

export const deviceRuntimeRouter: Router = Router();

const DEVICE_KINDS: DeviceKind[] = [
  'phone',
  'desktop',
  'smart_display',
  'robot',
  'smart_accessory',
  'appliance',
  'embedded',
];

function ownerIdFromRequest(req: Request, res: Response): string | null {
  const ownerId = (req as any).user?.id as string | undefined;
  if (!ownerId) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  return ownerId;
}

/**
 * Describes the adapter contract and device classes supported by the runtime.
 * This is a capability catalog, not a claim that a physical device is paired.
 */
deviceRuntimeRouter.get('/catalog', (_req: Request, res: Response): void => {
  res.status(200).json({
    runtime: 'Nova Device Runtime',
    version: '0.1.0',
    stage: 'adapter-foundation',
    deviceClasses: DEVICE_KINDS.map((kind) => ({
      kind,
      label: DEVICE_KIND_LABELS[kind],
      capabilities: getCapabilitiesForDevice(kind),
    })),
    capabilityPolicy: Object.values(DEVICE_CAPABILITIES),
    notes: [
      'A catalog entry does not mean a device is connected or supported by the current deployment.',
      'Every physical device requires a trusted adapter and device-specific validation.',
      'High-risk and privacy-sensitive capabilities require explicit user confirmation.',
      'Robotics and physical actuators require independent hardware safety controls.',
    ],
  });
});

/** Returns process-local adapter registrations and durable account safety state. */
deviceRuntimeRouter.get('/me', async (req: Request, res: Response): Promise<void> => {
  const ownerId = ownerIdFromRequest(req, res);
  if (!ownerId) return;

  try {
    const state = await deviceRuntimeStateService.getForOwner(ownerId);
    res.status(200).json({
      runtime: 'Nova Device Runtime',
      stage: 'adapter-foundation',
      persistence: {
        registrations: 'process-local-prototype',
        emergencyStop: 'durable-account-state',
      },
      devices: deviceRegistry.listForOwner(ownerId),
      agentStopped: state.agentStopped || deviceRegistry.isOwnerStopped(ownerId),
      stoppedAt: state.stoppedAt,
    });
  } catch {
    res.status(503).json({ error: 'Device runtime safety state is unavailable.' });
  }
});

/** Persist the account kill switch before attempting best-effort local adapter stops. */
deviceRuntimeRouter.post('/stop', async (req: Request, res: Response): Promise<void> => {
  const ownerId = ownerIdFromRequest(req, res);
  if (!ownerId) return;

  try {
    const state = await deviceRuntimeStateService.stopOwner(ownerId);
    try {
      await deviceRegistry.stopOwner(ownerId);
    } catch {
      // The durable stop remains active even if a local adapter stop hook fails.
    }
    res.status(200).json({ success: true, ...state });
  } catch {
    res.status(503).json({ error: 'Emergency stop could not be persisted; device actions must remain unavailable.' });
  }
});

/** Reactivation is an explicit authenticated action by the account owner. */
deviceRuntimeRouter.post('/reactivate', async (req: Request, res: Response): Promise<void> => {
  const ownerId = ownerIdFromRequest(req, res);
  if (!ownerId) return;

  try {
    const state = await deviceRuntimeStateService.reactivateOwner(ownerId);
    deviceRegistry.reactivateOwner(ownerId);
    res.status(200).json({ success: true, ...state });
  } catch {
    res.status(503).json({ error: 'Device runtime could not be reactivated because safety state is unavailable.' });
  }
});
