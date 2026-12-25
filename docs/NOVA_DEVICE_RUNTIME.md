# Nova Device Runtime (NDR)

Nova Device Runtime is the first backend foundation for making Human-OS portable across phones, desktops, smart displays, embedded devices, robotics platforms, and supported connected accessories.

## What is implemented in this milestone

- A typed device manifest and adapter contract.
- A canonical capability catalog for camera, microphone, speaker, display, haptics, notifications, robot motion/gripper, and appliance status/control.
- An in-process registry that scopes devices to an owner.
- Permission checks before adapter execution.
- Fresh explicit confirmation for privacy-sensitive and high-risk capabilities.
- Owner-scoped emergency-stop state in the registry, including calls to registered adapters' stop() methods.
- Authenticated read-only API endpoints:
  - GET /api/devices/catalog — device classes, capabilities, and policy metadata.
  - GET /api/devices/me — devices registered to the authenticated user in this backend process.
- Unit tests for ownership isolation, permissions, confirmation gates, execution, and stop behavior.

## Current mobile hardware integrations

The existing mobile application already contains voice-session code using the Expo audio stack and a backend vision endpoint for camera image submissions. Those are existing app features; this runtime milestone does not yet wrap those mobile modules in a registered device adapter or claim remote control of a phone's sensors.

## Architecture

A trusted adapter is application code that implements the DeviceAdapter interface. It declares a manifest and implements only typed capabilities it genuinely supports. The model must never generate arbitrary shell commands, firmware instructions, or raw device API calls.

```ts
interface DeviceAdapter {
  readonly manifest: DeviceManifest;
  execute(capability: CapabilityId, payload: Record<string, unknown>): Promise<unknown>;
  stop?(): Promise<void>;
}
```

A device adapter should authenticate the physical device and bind it to one Human-OS account, publish a trusted capability manifest, check permissions at point of use, validate payloads, execute through least-privilege native APIs, report health, and stop safely when disconnected or revoked.

## Security invariants

- A device is never accessible across account boundaries.
- A capability must be declared by the registered adapter.
- A user permission must be granted before execution.
- Camera, microphone, and high-risk actions require fresh confirmation in this initial policy.
- Physical actuators require a deterministic safety controller outside the language model.
- Unknown capabilities are denied by default.
- A model API key is never treated as device permission.

## Important limitations of v0.1

This is an adapter foundation, not a production device fleet manager.

- The registry and stop state are process-local and are lost on backend restart.
- It is not yet shared across multiple Render instances.
- No physical robot, smart display, charger, appliance, or embedded driver is included.
- No device attestation, pairing flow, durable device table, remote command queue, telemetry channel, or OTA firmware mechanism is included.
- The API exposes the catalog and the authenticated user's in-process registrations; it does not expose a public endpoint to execute physical actions.
- The emergency-stop state here is a backend prototype, not a replacement for a physical emergency stop or a durable, distributed kill switch.

## Phase 2: Android device adapter

The Expo mobile app now includes a local Android adapter and Device Runtime screen. It inspects native camera, microphone, and notification permission states; exposes speaker/display/haptics capability status; requests sensitive permissions only after a user tap; and provides a haptics test. It also checks the backend capability catalog. This is local device readiness, not durable cloud pairing or remote hardware execution. See [Nova Android Device Adapter](NOVA_ANDROID_DEVICE_ADAPTER.md).

## Next engineering milestones

1. Durable device identity: pairing, credentials, ownership, revocation, and device inventory in the database.
2. Mobile adapter: wrap current Expo camera/audio/haptics/notification capabilities behind the adapter contract, preserving native permission prompts and visible recording state.
3. Local device bridge: secure WebSocket or MQTT-style connection with mutual authentication, replay protection, heartbeats, and bounded command queues.
4. First external device: select one documented target (for example, a Raspberry Pi-class edge computer or smart display) and implement a real adapter.
5. Robotics safety layer: hardware watchdogs, speed/force limits, obstacle checks where relevant, and a physical E-stop before any robot movement integration.
6. Durable distributed stop: store owner/device stop state durably and require every worker and adapter to check it before accepting commands.
7. Conformance tests: run adapter contract tests against each real device and publish a verified compatibility matrix.

## Try the API

After authenticating with the Human-OS backend:

```http
GET /api/devices/catalog
Authorization: Bearer <your-access-token>
```

```http
GET /api/devices/me
Authorization: Bearer <your-access-token>
```

The catalog is descriptive. An empty devices array means no adapter has registered a device in the current backend process.