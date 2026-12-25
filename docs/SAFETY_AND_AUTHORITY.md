# Safety, Permissions, and Action Authority

Human-OS is intended to become a capable personal assistant. Capability must never be confused with authority.

## Core principle

**The model may propose; the application must authorize.**

An LLM API key supplies access to a model. It does not grant permission to spend money, access credentials, delete data, control accounts, or operate device hardware. The model provider's content policies are an additional layer, not a replacement for application-level security.

## Authority layers

1. **Identity and session:** Authenticate the person and bind every request to the correct account.
2. **Capability registry:** Expose only tools and device capabilities that are implemented, available, and explicitly enabled.
3. **Permission checks:** Verify user consent and scope for each capability at execution time—not only when a prompt is assembled.
4. **Risk classification:** Classify actions by impact, reversibility, and sensitivity.
5. **Confirmation:** Require a clear, informed confirmation for consequential actions.
6. **Execution boundary:** Execute through a narrow, typed service with validation, rate limits, and idempotency where appropriate.
7. **Audit and revocation:** Record action metadata safely, provide a way to revoke permissions, and stop future execution after revocation.

## Action classes

| Class | Examples | Expected control |
|---|---|---|
| Read-only, low risk | Read app-local preferences or a user-authorized note | Scoped permission; minimize returned data. |
| Reversible, low impact | Create a draft reminder or organize a local note | User-configured permission and clear undo path. |
| External or consequential | Send a message, publish content, book or purchase something | Show the exact action and target; require explicit confirmation unless a narrowly scoped user-approved automation policy exists. |
| Financial | Transfer money, make purchases, change payment settings | Never infer authorization from conversation context; require strong, transaction-specific confirmation and platform-approved flows. |
| Credentials and security | Reveal secrets, export tokens, change authentication or security settings | Do not expose raw secrets to the model; use scoped secret handles and dedicated authorization. |
| Destructive or safety-critical | Delete accounts/data, disable protections, operate safety-sensitive hardware | Strong confirmation, safeguards, recovery where possible; deny unsafe or unauthorized requests. |

This table is a design policy, not a claim that all these controls are already implemented.

## Device permissions

Camera, microphone, location, notifications, audio output, vibration/haptics, and other device features are governed by mobile operating-system permissions and hardware availability.

Human-OS must:
- Request permission in context and explain why it is needed.
- Respect denial and revocation immediately.
- Show when sensitive sensors are active where platform capabilities allow.
- Avoid covert recording or background capture.
- Avoid claiming unrestricted access to a device.
- Respect OS background-execution, battery, and privacy limits.

## Always-available companion

"Always awake" is a product aspiration for an available companion experience, not a promise of an immortal process or unrestricted background execution. The app must explain its active state, respect user controls and quiet hours, and comply with Android/iOS lifecycle and background policies.

## API keys and provider safety

- Keep provider keys on a trusted backend or platform secret store.
- Never embed unrestricted provider secrets in a public mobile bundle or repository.
- Use separate keys, quotas, and least-privilege credentials for environments.
- Do not assume provider-side refusal will catch every unsafe action.
- Treat model output, tool arguments, retrieved memory, and external content as untrusted input.
- Validate tool arguments server-side and re-check authorization immediately before execution.

## Required verification before calling a capability production-ready

- Negative tests for missing, revoked, expired, and cross-account permissions.
- Tests proving the model cannot bypass the tool authorization layer.
- Confirmation tests for altered target, amount, recipient, and action parameters.
- Idempotency and retry tests for external actions.
- Audit-log privacy review.
- Device permission and background-state tests on supported OS versions.
- Recovery and cancellation behavior for interrupted actions.

## Current project status

This document defines the intended safety architecture. It does not certify that every control described above is implemented. Each capability should be marked implemented only when source code, tests, and a reproducible verification record demonstrate it.
