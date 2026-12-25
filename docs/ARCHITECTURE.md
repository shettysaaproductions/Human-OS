# Human-OS Architecture

This guide gives new developers a high-level map of the current repository. It summarizes documented boundaries; trace the source, migrations, and tests before relying on any specific runtime guarantee.

## System context

```mermaid
flowchart TB
    PERSON[User] --> APP[Mobile client<br/>Expo + React Native]
    APP --> HTTP[Backend API<br/>Node.js + TypeScript + Express]
    HTTP --> ORCH[NovaBrain / conversation orchestration]
    ORCH --> CONTEXT[Context assembly]
    CONTEXT --> MEMORY[Memory services]
    CONTEXT --> LIFE[Life-state and situational context]
    ORCH --> ROUTING[Model routing and provider clients]
    ROUTING --> PROVIDERS[Configured AI providers]
    ORCH --> ASYNC[Background actions / jobs]
    ASYNC --> MEMORY
    ASYNC --> LIFE
    HTTP --> DATA[(Supabase / PostgreSQL)]
    MEMORY --> DATA
    LIFE --> DATA
```

## Portable runtime and hardware abstraction vision

The current repository documents a mobile client and backend. The longer-term architecture should separate the personal-agent core from the device it inhabits:

```mermaid
flowchart TB
    PERSON[Person] --> CONTROL[Human-OS control app]
    CONTROL --> ID[Agent identity, memory and policy]
    ID --> ROUTER[Capability and device router]
    ROUTER --> PHONE[Phone adapter]
    ROUTER --> DISPLAY[Smart display adapter]
    ROUTER --> DESKTOP[Desktop / edge adapter]
    ROUTER --> ROBOT[Robotics adapter + safety controller]
    ROUTER --> IOT[Connected appliance / accessory adapter]
    ID --> CLOUD[Cloud model]
    ID --> EDGE[Local / on-device model]
```

This is a target architecture, not a statement that all adapters exist today.

### Hardware abstraction layer (HAL)

Each device adapter should publish a trusted capability manifest: device identity, supported sensors and outputs, permission requirements, firmware/runtime version, safety constraints, and supported commands. The agent should call typed capabilities rather than arbitrary device APIs. Unknown capabilities must be unavailable by default.

### Device classes

| Device class | Possible capabilities, only when actually exposed |
|---|---|
| Phone | Camera, microphone, speaker, display, notifications, haptics, network. |
| Smart display | Screen, microphone, speaker, touch/buttons, camera if present. |
| Desktop / edge computer | Local inference, storage, microphone, speaker, camera, connected peripherals. |
| Robotics platform | Sensors, movement, navigation, grippers or other actuators behind independent safety controls. |
| Smart charger / dock / appliance | Status, buttons, indicator lights, charging telemetry, or display where manufacturer APIs expose them. |

### Local, cloud, and hybrid intelligence

Compatible devices may use a cloud model, a local model, or a hybrid approach. The choice depends on compute and memory capacity, latency, network availability, energy use, privacy, and operating cost. Provider credentials must not be exposed to untrusted firmware or model context.

### Physical action safety

Robotics and other actuators require deterministic bounds outside the language model: speed/force limits, obstacle checks where relevant, safe states on connectivity loss, hardware emergency stops, watchdogs, and human confirmation for high-impact actions. A language model must never be the sole safety controller.

## Main layers

### Mobile application

The `mobile/` directory contains the Expo / React Native client. Its responsibilities include the user interface, navigation, local interaction state, and communication with the backend.

The mobile package manifest lists Expo, React Native, navigation, audio, notifications, secure storage, updates, and visualization-related libraries. Exact versions are defined in `mobile/package.json`.

### Backend API

The `backend/` directory contains the TypeScript backend. Its manifest identifies Node.js, Express, Supabase, PostgreSQL, AI client libraries, validation, logging, and Jest-based testing.

### Conversation orchestration

The Nova conversation path is centered around NovaBrain and chat-related services. The current NovaBrain service imports prompt construction, context packets, cognitive routing, background actions, and inspection components.

```mermaid
sequenceDiagram
    participant U as User
    participant M as Mobile
    participant A as Backend API
    participant C as Context / Memory
    participant N as NovaBrain
    participant P as Model Provider
    participant B as Background Services
    participant D as Database

    U->>M: Send message
    M->>A: Message request
    A->>D: Validate / persist as implemented
    A->>C: Assemble relevant context
    C->>D: Retrieve memory and state
    C-->>N: Context packet
    N->>P: Generate response
    P-->>N: Model output
    N-->>A: Processed reply
    A-->>M: Response
    A->>B: Schedule eligible background work
    B->>D: Persist extracted context / task state
```

This is a conceptual flow, not a promise about exact ordering, transaction semantics, or response timing. Verify those guarantees in the current route and service code.

### Memory and context

Repository documentation describes several memory concepts:

| Concept | Intended purpose |
|---|---|
| Conversation history | Preserve the message record. |
| Working memory | Keep currently relevant context available. |
| Episodic memory | Represent meaningful events or experiences. |
| Semantic memory | Store durable facts and preferences. |
| Life threads | Track goals and ongoing themes. |
| Knowledge graph | Represent relationships between entities. |
| Reflections | Capture generated summaries or longitudinal insights. |

A memory system is only as trustworthy as its admission, retrieval, update, provenance, and deletion rules.

### Model routing and resilience

The backend includes provider integration and routing logic. The documented design separates user-facing model work from background/extraction workloads and includes fallback behavior for provider errors and rate limits.

Provider behavior depends on environment configuration, account quotas, model availability, and network conditions. A code path existing does not mean a provider is currently available or that every failover path has been verified in production.

### Background work

Background services are intended for extraction, proactive follow-ups, reflections, and maintenance tasks. Reliability properties include idempotency, bounded retries, durable persistence where required, explicit authorization for consequential actions, and useful failure diagnostics.

### Data and infrastructure

Deployment notes describe Supabase/PostgreSQL as the persistence layer, Render as a backend hosting target, and Expo Application Services for mobile builds and updates. Follow current environment-specific runbooks before changing infrastructure. Never copy production secrets into source files or public documentation.

## Repository entry points

| Area | Start here |
|---|---|
| Backend dependencies and scripts | `backend/package.json` |
| Mobile dependencies and scripts | `mobile/package.json` |
| Nova conversation orchestration | `backend/src/services/NovaBrainService.ts` |
| Provider routing | `backend/src/lib/nvidia.ts` |
| Model routing notes | `MODEL_ROUTER.md` |
| Nova architecture notes | `NOVA_ARCHITECTURE.md` |
| Data boundaries | `DATA_BOUNDARIES.md` |
| Deployment runbook | `DEPLOYMENT.md` |

## Architecture cautions

- Some root-level architecture documents are historical design records and may describe earlier plans.
- When documents disagree, prefer current source code, migrations, tests, and deployment workflows.
- Do not assume an engine is enabled merely because it appears in a design document.
- Do not claim production readiness without a current, reproducible release audit.
