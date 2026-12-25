# Nova Android Device Adapter

Phase 2 adds the first local Android adapter inside the Human-OS Expo app.

## Implemented

- A stable per-install device identifier stored with Expo SecureStore.
- A native capability inspection service for camera, microphone, speaker, display, haptics, and notifications.
- Permission-state inspection using expo-camera, expo-audio, and expo-notifications.
- Explicit, user-initiated native permission requests from the Device Runtime screen.
- A user-triggered vibration test using React Native Vibration.
- An Android Device Runtime dashboard accessible from Settings.
- A cloud capability-catalog check against GET /api/devices/catalog.
- A mobile TypeScript validation script and pull-request CI workflow.

## What this phase deliberately does not do

- It does not silently start camera or microphone capture.
- It does not add an always-on background listener or bypass Android foreground-service restrictions.
- It does not register the local device ID as a durable cloud-paired device. The backend registry from phase 1 is process-local and no persistent pairing endpoint exists yet.
- It does not provide remote execution of camera, microphone, speaker, or other hardware commands.
- It does not claim a permission is equivalent to an active sensor session.

## How to test on Android

1. Install a development or preview APK containing this change.
2. Open Settings → Android Device Runtime.
3. Review the generated local device ID and current capability states.
4. Tap Allow on Camera, Microphone, or Notifications and accept or deny Android's native prompt.
5. Tap Test for Haptics and confirm the phone vibrates.
6. Tap Refresh and verify the updated permission states.
7. Confirm the cloud catalog reports the backend runtime. A cloud pairing state is intentionally not shown yet.

## Next phase

1. Durable device pairing: create a database-backed device record with ownership, public-key identity, revocation, and last-seen metadata.
2. Authenticated pairing endpoint: register this device ID and a signed device credential; never accept an arbitrary user ID from the client.
3. Mobile-to-cloud secure bridge: authenticated WebSocket with heartbeat, replay protection, request expiry, and explicit capability grants.
4. Command UX: show each incoming request, its requested capability, source, and payload; require a user tap for camera/microphone and all high-risk operations.
5. Bind the approved request to the existing native camera/voice APIs, with visible active indicators and immediate stop controls.
6. Add device contract tests and run the Android APK on a physical phone before declaring the integration production-ready.

## Important Android note

Android permissions are necessary but not sufficient. Background camera/microphone access is constrained by Android OS policy and app lifecycle rules. Nova must use visible foreground experiences and the appropriate foreground service types for any future background audio feature. This adapter currently makes no background sensor claim.