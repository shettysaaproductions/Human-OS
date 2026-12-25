# Agency, Permissions, and Safety Boundaries

Human-OS aims to make a capable personal AI agent useful without allowing model output to become unrestricted authority.

## Core principle: the model is the brain, not the permission system

A user-configured LLM API key supplies model access and reasoning capability. It does not itself enforce safety, consent, identity, authorization, or device permissions.

All consequential actions must pass through independent application-side controls.

## Permission layers

| Layer | Responsibility |
|---|---|
| Identity and authentication | Establish which account and user session is active. |
| Capability registry | Declare which integrations and device capabilities exist. |
| OS permission state | Respect Android/iOS permissions for camera, microphone, notifications, and other protected resources. |
| Application authorization | Check whether the user enabled the specific capability and scope. |
| Policy engine | Evaluate action type, risk, target, scope, and current policy. |
| Confirmation gate | Require a fresh, explicit confirmation for consequential actions. |
| Execution adapter | Execute only the validated action with least privilege. |
| Audit and feedback | Record a privacy-conscious action result and explain what happened. |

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

## Safe execution requirements

- Use least-privilege scopes and short-lived credentials where possible.
- Keep secrets in secure storage; never expose them in prompts, logs, screenshots, or public documentation.
- Validate action arguments and destination targets in deterministic application code.
- Use allowlists for supported actions and deny by default.
- Add idempotency, rate limits, timeouts, and cancellation for external actions.
- Separate planning from execution.
- Provide a visible stop/pause control.
- Fail closed when authorization, identity, or policy state is uncertain.
- Make the action result and any failure clear to the user.

## Always-available behavior and device access

"Always available" is a product aspiration, not a promise that an app can run without interruption. Mobile operating systems control background execution and restrict protected resources. Camera and microphone access must follow platform permission requirements and user-visible indicators. The app should not imply hidden or unrestricted access.

The user must be able to see and control active listening, recording, camera use, background operation, and notifications.

## Memory safety

- Store only context that is useful and appropriately permissioned.
- Preserve provenance and confidence where practical.
- Distinguish user-provided facts from model-generated inferences.
- Support correction, supersession, export, and deletion.
- Enforce account and tenant isolation at every data boundary.
- Avoid placing secrets or sensitive raw content in analytics and logs.

## Development status

This document defines product and engineering requirements. It does not claim that every safeguard is already implemented or independently audited. Each requirement should be mapped to code, tests, and release evidence before being described as verified.
