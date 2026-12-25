<div align="center">

# HUMAN-OS

### A persistent, memory-centric AI companion platform

**From isolated conversations to continuity over time.**

[Architecture](docs/ARCHITECTURE.md) · [Project overview](docs/PROJECT_OVERVIEW.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

</div>

---

> **Project status:** Active independent development · Early-stage / personal alpha  
> **Maintainer:** [@shettysaaproductions](https://github.com/shettysaaproductions)  
> **Adoption:** Currently used by the maintainer for development and testing; no external user base is claimed.

## The idea

Most AI chat experiences are organized around individual prompts and sessions. Human-OS explores a different product direction: an assistant that can maintain useful continuity across conversations by combining conversational context, persistent memory, structured life information, and background workflows.

The project is built around **Nova**, the companion experience within Human-OS.

The long-term question behind the project is simple:

**What would an AI assistant look like if it could remember relevant context, understand how that context changes, and help users follow through over time?**

Human-OS is an experiment in building toward that idea. It is not presented as human-like consciousness, and its planned capabilities should not be confused with independently validated outcomes.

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

See [the architecture guide](docs/ARCHITECTURE.md) for the system map and [the project overview](docs/PROJECT_OVERVIEW.md) for design principles and scope.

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

The roadmap is deliberately separated into implemented foundations, hardening work, and longer-term exploration. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Contributing

Human-OS is currently maintained by one person, but thoughtful external contributions are welcome. Before opening a large pull request, please start a discussion or issue describing the problem and proposed change.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and expectations.

## License

**No open-source license has been declared yet.** Until a license is added, the repository should not be treated as granting general permission to reuse, modify, or redistribute its code. See [the GitHub licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).

---

<div align="center">

**Human-OS · An independent exploration of persistent, context-aware AI companions**

Built and maintained by [@shettysaaproductions](https://github.com/shettysaaproductions)

</div>
