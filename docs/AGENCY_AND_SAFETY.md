# Agency, Permissions, and Safety Boundaries

Human-OS aims to build a powerful personal agent without allowing model output to become unrestricted authority.

## Core principle: the model is the brain, not the permission system

A user-configured LLM API key supplies model access and reasoning capability. It does not itself enforce safety, consent, identity, authorization, or device permissions.

**The model may propose. The application must authorize.**

All consequential actions must pass through independent application-side controls.

## Permission layers

| Layer | Responsibility |
|---|---|
| Identity and authentication | Establish which account and user session is active. |
| Capability registry | Declare which integrations and device capabilities exist. |
| OS permission state | Respect Android/iOS permissions for camera, microphone, notifications, and other protected resources. |
| Channel authorization | Link each messaging account through supported official APIs and verify the allowed scopes. |
| Application authorization | Check whether the user enabled the specific capability and scope. |
| Policy engine | Evaluate action type, risk, target, scope, and current policy. |
| Confirmation gate | Require fresh, explicit confirmation for consequential actions. |
| Execution adapter | Execute only the validated action with least privilege. |
| Audit and feedback | Record a privacy-conscious action result and explain what happened. |

## Cross-channel availability

The product vision includes reaching the same personal agent from the Human-OS app and supported messaging channels such as WhatsApp and Telegram. Each channel must use its official integration path, account linking, permission scopes, and platform policies. Availability may depend on provider approval, account type, geography, rate limits, and supported features.

A channel connection must be independently revocable. Disconnecting a channel should stop new messages and actions through that channel without silently deleting the user's underlying Human-OS memory.

## Physical devices and robotics

Hardware access is not one blanket permission. Each adapter must request and enforce capability-specific scopes. Camera capture, microphone recording, speaker output, display content, location, motion, and actuator control should be separate permissions with visible state and revocation.

For robotics or any device that can move, heat, apply force, unlock, dispense, or otherwise affect the physical world:
- Put a deterministic safety controller between agent intent and the actuator.
- Enforce hard limits, safe operating envelopes, watchdogs, and fail-safe states independently of model output.
- Require explicit, context-specific authorization for consequential physical actions.
- Provide a hardware-level emergency stop where applicable; a cloud kill switch alone is not sufficient.
- On loss of network, identity, authorization, or safety telemetry, stop or enter a predefined safe state.
- Test on actual hardware and document supported firmware and operating conditions.

## Actions that require explicit confirmation

At minimum, require explicit user confirmation immediately before:
- spending, transferring, investing, or moving money;
- making purchases or placing orders;
- sending messages, emails, posts, or other communications on the user's behalf;
- sharing personal information or files externally;
- accessing, revealing, or changing credentials or authentication settings;
- deleting data, accounts, files, or backups;
- changing security, privacy, or device settings;
- operating physical devices or initiating actions that could affect someone's safety.

A model response, prior conversation, broad setup toggle, or possession of an API key must never be treated as sufficient confirmation for these actions.

## Emergency shutdown: Mark Nova DEAD

Human-OS should provide a prominent, deliberate emergency control to mark the agent **DEAD** and stop its activity. This is a kill switch for the agent runtime—not a destructive data-deletion command.

The intended shutdown sequence is:
1. Set a durable, account-scoped shutdown state that all agent workers and channel adapters must check.
2. Reject new agent tasks and tool calls.
3. Cancel or halt in-flight work where safely possible; never assume an external action can be recalled after execution.
4. Disable scheduled jobs, proactive messages, and background loops.
5. Stop app-initiated camera, microphone, and other active device operations.
6. Suspend or revoke connected channel sessions and credentials where the integration supports it.
7. Display a clear DEAD / stopped state and require explicit reactivation by the account owner.

The implementation must address race conditions, network outages, worker restarts, queued jobs, and integrations that cannot be revoked instantly. Shutdown should fail closed: if the system cannot verify that execution is permitted, it should not initiate a new consequential action.

Marking Nova DEAD must not silently erase memories, conversation history, or account data. Data deletion is a separate, explicit workflow.

## Safe execution requirements

- Use least-privilege scopes and short-lived credentials where possible.
- Keep secrets in secure storage; never expose them in prompts, logs, screenshots, or public documentation.
- Validate action arguments and destination targets in deterministic application code.
- Use allowlists for supported actions and deny by default.
- Add idempotency, rate limits, timeouts, and cancellation for external actions.
- Separate planning from execution.
- Provide visible pause, channel-disconnect, and emergency-stop controls.
- Fail closed when authorization, identity, or policy state is uncertain.
- Make the action result and any failure clear to the user.

## Portable hardware compatibility

Human-OS may be adapted to phones, desktops, smart displays, dedicated AI devices, robotics platforms, and connected appliances only where a supported runtime and integration interface exist. Each device must declare its capabilities; the agent must not infer access from a product category or claim universal compatibility. Smart chargers and docks, for example, may expose only charging state, buttons, indicators, or a small display—and only if the manufacturer provides an API or supported runtime.

A hardware abstraction layer should enforce capability discovery, device authentication, least privilege, firmware/runtime trust, and per-device revocation. Embedded deployments must protect provider keys and user data using platform-appropriate secure storage.

## Always-available behavior and device access

"Always available" is a product aspiration, not a promise that an app can run without interruption. Mobile operating systems control background execution and restrict protected resources. Camera and microphone access must follow platform permission requirements and user-visible indicators. The app should not imply hidden or unrestricted access.

Hardware and software compatibility must be capability-based: show what a particular device, operating system, and connected service supports, request permissions in context, and degrade gracefully when a capability is unavailable.

## Memory safety

- Store only context that is useful and appropriately permissioned.
- Preserve provenance and confidence where practical.
- Distinguish user-provided facts from model-generated inferences.
- Support correction, supersession, export, and deletion.
- Enforce account and tenant isolation at every data boundary.
- Avoid placing secrets or sensitive raw content in analytics and logs.

## Development status

This document defines product and engineering requirements. It does not claim that every safeguard is already implemented or independently audited. Each requirement should be mapped to code, tests, and release evidence before being described as verified.
