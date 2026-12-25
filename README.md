<div align="center">

![Human-OS — your personal AI, connected to your world](assets/human-os-hero.svg)

# HUMAN-OS

### YOUR BRAIN. YOUR RULES. YOUR AI.

**An always-available personal agent designed to help you turn ambitions into action.**

**Always living. Always learning. Always yours.**

[Vision](docs/PRODUCT_PHILOSOPHY.md) · [Architecture](docs/ARCHITECTURE.md) · [Project overview](docs/PROJECT_OVERVIEW.md) · [Roadmap](docs/ROADMAP.md) · [Safety & kill switch](docs/AGENCY_AND_SAFETY.md) · [Contributing](CONTRIBUTING.md)

</div>

---

> **Project status:** Active independent development · Early-stage / personal alpha  
> **Maintainer:** [@shettysaaproductions](https://github.com/shettysaaproductions)  
> **Adoption:** Currently used by the maintainer for development and testing; no external user base is claimed.

## Your brain, in your palms.

**Your AI lives in your palm. If it ever stops following your heart, you can shut that brain down—instantly.**

Your dreams deserve more than a list of reminders. They deserve an intelligent execution partner.

**Human-OS** is a mobile-first personal AI operating system built around a persistent, customizable agent. **Nova** is its default identity—but it is your agent, so its name, personality, focus, and connected model can be yours to choose.

Nova is designed to learn the context you choose to share: your routines, relationships, interests, ambitions, projects, and the small details that make your world yours. It can use that context to help you plan, learn, explore opportunities, connect ideas, and make progress toward the things that matter to you.

**One brain. Your world. More ways to move forward.**

## The powers we're building toward

- **Dream-to-action support:** Turn ambitions into goals, plans, milestones, reminders, and practical next steps. Help the person move from “one day” to “what can I do today?”
- **A persistent personal agent:** An always-available companion experience when enabled, with clear active, paused, and stopped states. Real availability is subject to Android/iOS background-execution rules.
- **A brain you choose:** Configure the model/provider that powers your assistant where supported. Your API key supplies model intelligence; it does not grant the agent authority over your accounts or devices.
- **Cognitive Memory Engine:** Connect people, events, preferences, routines, goals, and interests in a layered tree-and-graph memory model. The Neural Galaxy makes those connections explorable.
- **Cross-domain discovery:** Find useful links between different parts of your life—projects, skills, people, interests, and goals—to spark ideas and informed next steps.
- **One agent, multiple channels:** The product direction is to make Nova reachable through the Human-OS mobile app and supported messaging channels such as WhatsApp and Telegram, subject to each platform's official APIs, account linking, permissions, availability, and policies. These integrations are not represented as universally available today.
- **Multimodal interaction:** Text, voice, and video-call-style experiences as supported by the implementation, device, and platform permissions.
- **Device and software integrations:** A permission-based capability system for supported hardware and software—such as camera, microphone, notifications, audio, haptics, and approved app integrations. Access is never assumed to be unrestricted or universal.
- **Your control stays yours:** Pause, revoke access, require confirmation, or trigger the emergency kill switch. Intelligence is not authority.

## The Human-OS mobile experience

Human-OS is being developed as a **mobile application**, with Nova as the personal agent at its center.

- **Nova Chat:** A mobile conversation interface with assistant presence, quick actions, and voice controls.
- **Neural Galaxy:** An interactive memory map with 2D / 3D exploration, domain filters, connected nodes, and zoom / pan navigation.
- **Personal memory views:** Galaxy, Tree, Emotions, Goals, and Timeline.
- **Personal workflows:** The product direction includes routines, goals, reminders, and personalized planning.

### Mobile experience screenshots

The project maintainer has shared screenshots of the Android app showing Nova Chat, the Neural Galaxy, and the Human-OS app identity. The original captures should be added under `docs/assets/screenshots/` and embedded here once the binary image files are committed. No illustrative mockup is presented as a real app screenshot.

| Experience | What the real app capture shows |
|---|---|
| Nova Chat | Mobile assistant header, online state, conversation bubble, response state, quick actions, and voice controls. |
| Neural Galaxy | Memory nodes and links, 2D / 3D switch, category filters, zoom controls, and bottom navigation. |
| Human-OS app identity | Android app icon and launcher presence. |

## Connected cognitive memory

![Conceptual connected-memory model](docs/assets/cognitive-memory-map.svg)

The Neural Galaxy is the in-app visualization concept for exploring memory nodes and their relationships. The diagram above is an explanatory illustration, not a screenshot or benchmark.

## Safety: powerful enough to act, disciplined enough to ask

**Your AI. Your permissions. Your control.**

Human-OS separates intelligence from authority. The model can reason, plan, and propose. The application must independently enforce identity, permissions, risk checks, confirmation, and auditability before consequential actions.

- No spending, transfers, purchases, or financial changes without explicit transaction-specific authorization.
- No sending messages, publishing content, or sharing files without the required user approval.
- No exposing raw credentials to the model or treating an API key as blanket consent.
- No covert camera or microphone access; device permissions and platform indicators must be respected.
- A prominent **Mark Nova DEAD** emergency control is a design requirement: it should immediately stop agent activity and tool execution, disable active automations, and revoke or disconnect integrations according to a defined shutdown procedure. It must not silently erase memories; data deletion is a separate, deliberate operation.

Read [Agency, Permissions, and Safety Boundaries](docs/AGENCY_AND_SAFETY.md) for the intended authority model. These are requirements and product direction, not a claim that every safeguard or integration is already implemented.

## Architecture at a glance

```mermaid
flowchart TD
    U[Person] --> APP[Human-OS mobile app]
    U --> CH[Connected channels<br/>planned: WhatsApp / Telegram]
    APP --> API[Backend API]
    CH --> GW[Channel adapters / webhook gateway]
    GW --> API
    API --> CORE[Nova agent orchestration]
    CORE --> CTX[Context assembly]
    CTX --> MEM[Connected cognitive memory]
    CTX --> GOALS[Goals / routines / reminders]
    CORE --> MODEL[User-configured model provider]
    CORE --> POLICY[Permission and policy gate]
    POLICY --> TOOLS[Approved tools and integrations]
    POLICY --> STOP[Emergency stop / kill switch]
    MEM --> DB[(Supabase / PostgreSQL)]
    GOALS --> DB
```

This is a conceptual view of the intended product boundaries. Channel adapters, device integrations, and emergency-stop behavior must be verified individually before being described as available in a release.

## What the system is designed to bring together

| Area | Purpose |
|---|---|
| Personal agent | Maintain continuity and help translate user ambitions into next steps. |
| Cognitive memory | Connect selected memories across people, experiences, interests, and goals. |
| Context and life-state | Organize goals, routines, reminders, and changing user context. |
| Channel adapters | Provide a consistent agent experience across supported interfaces where integrations are available. |
| Model routing | Connect to configured model providers and handle provider failures. |
| Permission engine | Separate model reasoning from user authorization and tool execution. |
| Mobile experience | Deliver the companion interface on Android/iOS using React Native and Expo. |
| Operations and diagnostics | Support migrations, health checks, logging, tests, and deployment workflows. |

## Current implementation vs. product vision

Human-OS is an early-stage independent project. Some foundations and interfaces exist in the repository; other items are design goals. Always check the source, tests, platform constraints, and release notes before assuming a feature is live. In particular, do not infer that always-on execution, WhatsApp/Telegram connectivity, universal hardware access, or emergency-stop guarantees are fully implemented merely because they appear in this vision.

## License

Human-OS is licensed under the [Apache License 2.0](LICENSE). See the license for its copyright and patent terms.
