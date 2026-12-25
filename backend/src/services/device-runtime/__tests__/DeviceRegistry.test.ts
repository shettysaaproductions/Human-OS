import { DeviceRegistry } from '../DeviceRegistry';
import { DeviceAdapter, DeviceManifest } from '../types';

function makeAdapter(
  overrides: Partial<DeviceManifest> = {},
  execute = jest.fn(async () => ({ ok: true })),
  stop = jest.fn(async () => undefined),
): DeviceAdapter {
  const manifest: DeviceManifest = {
    id: 'phone-1',
    ownerId: 'user-1',
    name: 'Test phone',
    kind: 'phone',
    capabilities: ['speaker.output', 'camera.capture', 'robot.motion'],
    runtimeVersion: 'test',
    ...overrides,
  };
  return { manifest, execute, stop };
}

describe('DeviceRegistry', () => {
  it('lists only devices owned by the requested account', () => {
    const registry = new DeviceRegistry();
    registry.register(makeAdapter());
    registry.register(makeAdapter({ id: 'phone-2', ownerId: 'user-2' }));

    expect(registry.listForOwner('user-1').map((device) => device.id)).toEqual(['phone-1']);
  });

  it('snapshots the registered manifest so later mutation cannot change ownership or capabilities', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    adapter.manifest.ownerId = 'user-2';
    adapter.manifest.capabilities.push('appliance.control');

    expect(registry.listForOwner('user-1')).toHaveLength(1);
    expect(registry.listForOwner('user-2')).toHaveLength(0);
    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'appliance.control',
      payload: { enabled: true },
      permissionGranted: true,
      confirmedByUser: true,
    })).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
  });

  it('requires a granted permission before adapter execution', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: { text: 'Hello' },
      permissionGranted: false,
    })).rejects.toMatchObject({ code: 'PERMISSION_REQUIRED' });
    expect(adapter.execute).not.toHaveBeenCalled();
  });

  it('requires fresh confirmation for camera and high-risk movement', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'camera.capture',
      payload: {},
      permissionGranted: true,
    })).rejects.toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'robot.motion',
      payload: { distanceMeters: 0.1 },
      permissionGranted: true,
    })).rejects.toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    expect(adapter.execute).not.toHaveBeenCalled();
  });

  it('rejects cross-account device access', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    await expect(registry.execute({
      ownerId: 'user-2',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: {},
      permissionGranted: true,
    })).rejects.toMatchObject({ code: 'OWNER_MISMATCH' });
  });

  it('executes an allowed low-risk capability after permission', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    const result = await registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: { text: 'Hello Nova' },
      permissionGranted: true,
    });

    expect(result.accepted).toBe(true);
    expect(adapter.execute).toHaveBeenCalledWith('speaker.output', { text: 'Hello Nova' });
  });

  it('stops owner execution and asks owned adapters to stop', async () => {
    const registry = new DeviceRegistry();
    const adapter = makeAdapter();
    registry.register(adapter);

    await registry.stopOwner('user-1');
    expect(registry.isOwnerStopped('user-1')).toBe(true);
    expect(adapter.stop).toHaveBeenCalled();

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: {},
      permissionGranted: true,
    })).rejects.toMatchObject({ code: 'AGENT_STOPPED' });

    registry.reactivateOwner('user-1');
    expect(registry.isOwnerStopped('user-1')).toBe(false);
  });

  it('does not let an owner unregister another account device', () => {
    const registry = new DeviceRegistry();
    registry.register(makeAdapter());
    expect(registry.unregister('phone-1', 'user-2')).toBe(false);
    expect(registry.listForOwner('user-1')).toHaveLength(1);
  });

  it('blocks execution when the durable account emergency stop is active', async () => {
    const durableStopCheck = jest.fn(async () => true);
    const registry = new DeviceRegistry(durableStopCheck);
    const adapter = makeAdapter();
    registry.register(adapter);

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: { text: 'must not run' },
      permissionGranted: true,
    })).rejects.toMatchObject({ code: 'AGENT_STOPPED' });

    expect(durableStopCheck).toHaveBeenCalledWith('user-1');
    expect(adapter.execute).not.toHaveBeenCalled();
  });

  it('fails closed when the durable emergency-stop check is unavailable', async () => {
    const durableStopCheck = jest.fn(async () => {
      throw new Error('database unavailable');
    });
    const registry = new DeviceRegistry(durableStopCheck);
    const adapter = makeAdapter();
    registry.register(adapter);

    await expect(registry.execute({
      ownerId: 'user-1',
      deviceId: 'phone-1',
      capability: 'speaker.output',
      payload: {},
      permissionGranted: true,
    })).rejects.toThrow('database unavailable');

    expect(adapter.execute).not.toHaveBeenCalled();
  });

});
