# Human-OS — Product Vision

## Your brain, in your palms

Human-OS is an exploration of a personal operating system built around an AI companion that can learn the shape of an individual's world and help them navigate it.

The default companion is Nova. The person should be able to rename it, shape its identity, and guide the areas where it becomes useful.

## A companion that grows with context

We use the analogy of a newborn entering a new world: at first, the assistant does not know the person's routines, preferences, interests, goals, dreams, relationships, or projects. Through conversations and user-authorized experiences, it can gradually build useful context.

The analogy describes personalization over time. It does not imply consciousness, emotions, or human-like development.

## The cognitive memory engine

A central Human-OS idea is connected memory.

Instead of treating every memory as an isolated text item, the system aims to connect facts, experiences, people, preferences, goals, and interests across a layered tree / graph-like structure. When a new question arrives, relevant connections can help assemble context for the assistant.

The Neural Galaxy is the visual exploration interface for this idea. The current app screenshot shows a 2D graph with nodes and connections, category filters, a 3D/2D switch, and zoom controls. Future work can make this view more navigable, explain why memories are connected, and support inspection, correction, and deletion.

Claims about retrieval speed or "fraction of a second" performance should be backed by reproducible benchmarks before being presented as measured results.

## Interaction modes

The product direction includes text chat, audio conversations, and video-call-style interaction. The intended assistant experience is available when enabled, while respecting mobile OS lifecycle rules and user controls.

## Permission-aware device integration

The vision includes using supported device capabilities such as camera, microphone, speaker/audio output, notifications, vibration/haptics, and app display features. Access must remain permission-based and constrained by device and operating-system rules.

## The assistant can be powerful without being in charge

Human-OS separates intelligence from authority. The language model can reason, explain, and propose. The application enforces identity, permissions, risk checks, confirmations, and audit trails before any consequential operation.

A model key is not a bank mandate. A conversation is not blanket consent. A device permission is not unlimited authority.

See [Safety, Permissions, and Action Authority](SAFETY_AND_AUTHORITY.md) for the intended control model.

## Product principles

- Personalization with user control.
- Connected memory with provenance and correction.
- Useful initiative without hidden actions.
- Multimodal interaction without covert sensing.
- Powerful tools behind narrow permissions.
- Evidence-based claims about maturity and performance.

## What success looks like

A person can understand what their assistant remembers, why a memory was retrieved, what permissions are active, what an action will do, and how to correct or revoke it. The assistant becomes more relevant over time without becoming an unaccountable actor.
