import { Router, Request, Response } from 'express';
import {
  DEVICE_CAPABILITIES,
  DEVICE_KIND_LABELS,
  DeviceKind,
  deviceRegistry,
  getCapabilitiesForDevice,
} from '../services/device-runtime';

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

/** Returns only devices registered to the authenticated account in this process. */
deviceRuntimeRouter.get('/me', (req: Request, res: Response): void => {
  const ownerId = (req as any).user?.id as string | undefined;
  if (!ownerId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  res.status(200).json({
    runtime: 'Nova Device Runtime',
    stage: 'adapter-foundation',
    persistence: 'process-local-prototype',
    devices: deviceRegistry.listForOwner(ownerId),
    agentStopped: deviceRegistry.isOwnerStopped(ownerId),
  });
});
