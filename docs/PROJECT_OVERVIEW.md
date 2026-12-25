# Human-OS — Project Overview

> **Your brain. Your rules. Your AI.** A mobile-first personal agent designed to help people connect their world and move their dreams forward.

- **Project:** Human-OS
- **Default agent identity:** Nova (renameable and personalizable)
- **Maintainer:** [@shettysaaproductions](https://github.com/shettysaaproductions)
- **Stage:** Early-stage independent development / personal alpha
- **Audience:** Developers exploring personal AI agents, connected memory, mobile AI, and permission-aware tool execution

## 1. The ambition

Human-OS is intended to be more than a chatbot. It is a personal operating system centered on an agent that can maintain useful context, understand what a person is working toward, and help translate ambitions into practical steps.

The product promise is not that software can guarantee anyone's dreams. It is that a useful, personalized agent can help a person plan, learn, explore options, notice connections, and follow through.

## 2. Nova: one personal agent, many ways to reach it

Nova is the default agent identity built on Human-OS. The person should be able to rename and personalize it, configure the model that powers it where supported, and choose which capabilities it may use.

The product direction includes a persistent companion experience, a mobile app, and channel adapters for supported services such as WhatsApp and Telegram. Each channel requires its own supported integration, account linking, permissions, and platform compliance. Universal access from installation alone is not promised.

## 3. Connected cognitive memory

Human-OS explores a layered tree-and-graph memory model that connects people, experiences, interests, routines, preferences, and goals. The Neural Galaxy is the visual interface for exploring those connections.

The intended value is context: a question about a current project may relate to a past idea, a skill the person wants to learn, a goal they set, or a person they know. Connected memory aims to make those relationships available to the assistant when relevant.

## 4. Help turn dreams into action

The agent is intended to help users:
- clarify what they want to achieve;
- break ambitions into milestones and practical next steps;
- create routines and reminders;
- identify skills, resources, and people that may help;
- connect interests and opportunities across domains;
- review progress and adapt plans when circumstances change.

The user remains the decision-maker. The agent supports action; it does not own the person's goals.

## 5. Device and software capabilities

The product vision includes integrations with supported device capabilities and external software. Access must be capability-based, permissioned, visible, and revocable. Actual compatibility depends on hardware, operating-system version, platform policy, integration APIs, and implementation status.

## 6. Portable hardware and device embodiments

The mobile app is the current primary experience. The maintainer reports that it already uses phone microphone, speaker/audio, and camera capabilities, subject to platform permissions and device availability.

The broader vision is to make Human-OS portable to compatible hardware: dedicated AI companions, smart displays, desktops, robotics platforms, embedded devices, and connected accessories or appliances. A hardware abstraction layer and device adapters should let the same personal agent use each device's supported sensors, outputs, compute, and controls without assuming universal compatibility.

A smart charger or dock, for example, could host a limited assistant surface only if it exposes the required compute, connectivity, and supported APIs. A robot requires a separate robotics runtime and safety controller. These are future integration targets, not claims of current universal support.

## 7. Intelligence is not authority

A user-selected model or API key supplies reasoning capability. It does not authorize spending money, using credentials, sending messages, deleting data, or controlling hardware.

The application must enforce identity, least-privilege permissions, risk policies, confirmations, and audit trails. See [Agency, Permissions, and Safety Boundaries](AGENCY_AND_SAFETY.md).

## 8. Emergency stop

The product requirements include a prominent **Mark Nova DEAD** kill switch intended to stop agent loops, tool execution, proactive jobs, and connected sessions where supported. This must be implemented and tested across workers and integrations before being claimed as a verified feature. It is separate from deleting stored memories or account data.

## 9. What Human-OS is not

- It is not a claim to have created artificial consciousness.
- It does not guarantee that users will achieve every goal or dream.
- It is not unrestricted or covert access to all device hardware or software.
- It is not a general-purpose autonomous agent with unlimited authority.
- It is not yet a mature, community-adopted open-source platform.
- It is not a guarantee that every feature in the product vision is currently enabled in production.

## 10. How to evaluate the project

A useful evaluation should inspect:
1. The actual implementation in `backend/src/` and `mobile/`.
2. Database migrations and data ownership boundaries.
3. Tests for memory correctness, identity isolation, and deletion.
4. Provider routing and failure handling.
5. Channel integrations and their platform permissions.
6. Emergency-stop behavior across API requests, workers, and connected channels.
7. Deployment workflows and their required secrets.

Human-OS should earn trust through reproducible behavior, clear controls, and honest release evidence—not ambitious wording alone.
