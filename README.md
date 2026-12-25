<div align="center">

![Human-OS — your personal AI, connected to your world](assets/human-os-hero.svg)

# HUMAN-OS

### A persistent, memory-centric AI companion platform

**From isolated conversations to continuity over time.**

[Product philosophy](docs/PRODUCT_PHILOSOPHY.md) · [Architecture](docs/ARCHITECTURE.md) · [Project overview](docs/PROJECT_OVERVIEW.md) · [Roadmap](docs/ROADMAP.md) · [Safety](docs/AGENCY_AND_SAFETY.md) · [Contributing](CONTRIBUTING.md)

</div>

---

> **Project status:** Active independent development · Early-stage / personal alpha  
> **Maintainer:** [@shettysaaproductions](https://github.com/shettysaaproductions)  
> **Adoption:** Currently used by the maintainer for development and testing; no external user base is claimed.

## The idea: a personal operating system for your life

Human-OS explores a different direction for AI: not a disposable chatbot, but a **personal AI agent that learns the shape of your world over time**.

Its default companion is **Nova**—a name and identity the person can personalize or rename. The intended experience begins like a newborn entering a new world: it does not know your routines, preferences, ambitions, interests, or working style in advance. With permission and through ongoing interaction, it can learn from the context you choose to share, build a picture of what matters to you, and become more useful in the areas that matter in your life.

The goal is not to imitate a human being. It is to build a software companion whose usefulness can grow through relevant experience, connected memory, and user direction.

**The central question:** What if your AI assistant could understand not only what you ask today, but how today's question connects to the goals, people, interests, and experiences that matter to you?

## The Human-OS experience

- **Personalized identity:** Nova is the default assistant identity, designed to be renamed and shaped by the person using it.
- **Learning over time:** Build an evolving understanding of routines, preferences, interests, goals, dreams, and areas where the person wants to grow.
- **Cognitive memory engine:** Explore a connected-memory model in which related experiences and facts link to one another across layers, like a navigable tree or knowledge network. The aim is to make context retrieval more relevant and efficient—not merely store a long transcript.
- **Discover connections:** Use relationships between memories and interests to surface potentially useful connections, ideas, and next steps.
- **Multiple interaction modes:** The product vision includes text chat, voice conversations, and video-call-style interaction.
- **A present companion:** The vision includes an always-available assistant experience when enabled, designed around explicit permissions, user controls, and the practical limits of mobile operating systems.
- **Device-aware assistance:** With explicit operating-system permissions, the app may interact with supported device capabilities such as camera, microphone, audio output, notifications, vibration/haptics, and display-related app features. This is not unrestricted hardware access; availability depends on the device, OS, permission state, and app implementation.

These are product goals and capability areas at different stages of development. They should not be read as a claim that every interaction mode, always-on behavior, or hardware integration is currently implemented or enabled in production.

## What the system is designed to bring together

| Area | Purpose |
|---|---|
| Conversational core | Deliver the user-facing assistant experience and coordinate response generation. |
| Persistent memory | Preserve selected facts, events, preferences, and useful context beyond a single chat. |
| Context and life-state | Organize goals, reminders, relationships, and changing user context. |
| Background work | Run non-blocking extraction, follow-ups, reflections, and other scheduled tasks. |
| Model resilience | Route model requests and handle provider failures with controlled fallbacks. |
| Mobile experience | Provide the companion interface on Android/iOS using React Native and Expo. |
| Operations and diagnostics | Support migrations, health checks, logging, tests, and deployment workflows. |

See [the product philosophy](docs/PRODUCT_PHILOSOPHY.md) for the vision, [the architecture guide](docs/ARCHITECTURE.md) for the system map, and [the project overview](docs/PROJECT_OVERVIEW.md) for design principles and scope.

### Connected cognitive memory

![Conceptual connected-memory model](docs/assets/cognitive-memory-map.svg)

The Neural Galaxy is the in-app visualization concept for exploring memory nodes and their relationships. The diagram above is an explanatory illustration, not a screenshot or benchmark.

## Architecture at a glance

```mermaid
flowchart TD
    U[Person using Nova] --> M[Mobile app<br/>React Native + Expo]
    M --> API[Backend API<br/>Node.js + TypeScript + Express]
    API --> CORE[Conversation / NovaBrain orchestration]
    CORE --> CTX[Context assembly]
    CTX --> MEM[Persistent memory]
    CTX --> STATE[Life state / goals / reminders]
    CORE --> ROUTER[Model routing and provider resilience]
    ROUTER --> LLM[Configured model providers]
    CORE --> BG[Background jobs and cognitive services]
    BG --> MEM
    BG --> STATE
    API --> DB[(Supabase / PostgreSQL)]
    MEM --> DB
    STATE --> DB
```

This is a conceptual view of the documented system boundaries, not a claim that every planned subsystem is complete or independently production-validated.

## Mobile application

Human-OS is being developed as a **mobile-first personal AI companion application**. Nova is the default assistant identity and is designed to be renameable and personalized by the person using it.

The mobile experience is intended to bring conversation, connected memory exploration, and personal context into one place:

- **Nova Chat:** a mobile conversation interface with assistant presence, chat, and quick actions.
- **Neural Galaxy:** an interactive memory map with 2D / 3D exploration, category filters, connected nodes, and zoom / pan navigation.
- **Personal memory views:** Galaxy, Tree, Emotions, Goals, and Timeline.
- **Multimodal direction:** chat, audio conversations, and video-call-style interaction as supported by the current implementation and device permissions.

### Mobile experience screenshots

The screenshots below are from the Human-OS Android application shared by the project maintainer. They show the current product interface, rather than conceptual mockups.

> **Screenshot assets are being prepared for repository upload.** Until the original image files are committed, use the maintainer-shared captures as the visual reference; this README does not embed placeholder or fabricated screenshots.

| Experience | What it demonstrates |
|---|---|
| Nova Chat | Mobile assistant header, online state, conversation bubble, response state, quick actions, and voice controls. |
| Neural Galaxy | Mobile memory graph, 2D / 3D switch, memory-domain filters, node connections, zoom controls, and bottom navigation. |
| Human-OS app identity | Android app icon and launcher presence. |

## Safety and user authority

Human-OS is designed around a strict separation between intelligence and authority. The model can reason and propose; the application must independently enforce identity, scoped permissions, risk checks, confirmation, and auditability before consequential actions. An LLM API key is not permission to spend money, reveal credentials, or operate a device.

Read [Agency, Permissions, and Safety Boundaries](docs/AGENCY_AND_SAFETY.md).

## Technology

The repository currently documents and configures:

- **Backend:** TypeScript, Node.js, Express
- **Mobile:** React Native, Expo
- **Data:** Supabase, PostgreSQL, and pgvector-related memory infrastructure
- **AI integrations:** OpenAI-compatible client integration, NVIDIA NIM integration, and Google Gemini packages
- **Quality:** Jest-based backend tests, TypeScript checks, diagnostics scripts, and GitHub Actions workflows

Versions and implementation details can change. The package manifests in `backend/` and `mobile/` are the source of truth.

## Repository map

| Path | What you'll find |
|---|---|
| `backend/` | API, services, model integration, jobs, migrations, and backend tests |
| `mobile/` | Expo / React Native application |
| `supabase/` | Database migrations and Supabase-related assets |
| `.github/workflows/` | CI and deployment workflows |
| `docs/` | Public-facing project and architecture documentation |
| `*.md` at root | Operational notes, implementation records, and project-specific documentation |

The repository contains a substantial working knowledge base. The public guides linked above are intended to be the clearest starting point for new readers.

## Current maturity and honest status

Human-OS is an **early-stage, independently maintained project**. It is being developed and tested primarily by its maintainer.

- The repository is public and actively maintained.
- The codebase contains backend and mobile application components.
- Architecture and operational documents describe implemented systems alongside historical decisions and planned work.
- Some internal status reports are snapshots from earlier development stages; they are not a substitute for a fresh end-to-end release audit.
- There is currently no public claim of external adoption, community scale, or a stable general-availability release.

For a more precise breakdown, read [Project status](docs/PROJECT_STATUS.md).

## Getting started

Human-OS depends on external services and environment configuration. Do not expect the app to run from a clone without credentials and setup.

1. Read [the project overview](docs/PROJECT_OVERVIEW.md).
2. Review [the architecture guide](docs/ARCHITECTURE.md).
3. Inspect `backend/package.json` and `mobile/package.json` for the current scripts and dependencies.
4. Configure your own development environment and service credentials.
5. Follow the deployment and database notes relevant to your environment.

**Never commit API keys, access tokens, database passwords, production credentials, or real user data.** See [Security](SECURITY.md).

## Roadmap

The product philosophy is documented in [docs/PRODUCT_PHILOSOPHY.md](docs/PRODUCT_PHILOSOPHY.md). The roadmap is deliberately separated into implemented foundations, hardening work, and longer-term exploration. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Contributing

Human-OS is currently maintained by one person, but thoughtful external contributions are welcome. Before opening a large pull request, please start a discussion or issue describing the problem and proposed change.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and expectations.

## License

Human-OS is licensed under the **Apache License 2.0**. See [LICENSE](LICENSE).

Apache-2.0 permits use, modification, and redistribution under its terms and includes an express patent license from contributors for patent claims necessarily infringed by their contributions. It does not grant rights to the project's trademarks or guarantee patent protection for the project itself. Third-party dependencies and assets remain subject to their own licenses.

---

<div align="center">

**Human-OS · An independent exploration of persistent, context-aware AI companions**

Built and maintained by [@shettysaaproductions](https://github.com/shettysaaproductions)

</div>
