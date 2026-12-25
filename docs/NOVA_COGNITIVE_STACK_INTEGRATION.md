# Nova Cognitive Stack — Open-Source Integration Plan

Status: architecture and integration contract; no upstream runtime has been vendored or enabled yet.

## Objective

Turn Nova into a modular personal agent with four cooperating capabilities:

1. Android device execution, beginning with the user's explicitly paired Android phone.
2. A low-cost decision layer that handles deterministic and typed choices before expensive generative reasoning.
3. Internet research through constrained, source-attributed read tools.
4. A durable, temporal relationship graph that can connect people, projects, places, preferences, events, and devices without injecting the entire memory store into every prompt.

This phase extends the existing Human-OS architecture. It must not replace its established memory lifecycle, canonicalization, privacy, queue, or user-ownership controls.

## Existing Human-OS foundations discovered

The current `feat/nova-device-runtime` branch already contains:

- A typed Device Runtime capability catalog, owner-scoped adapter registry, permission checks, confirmation gates, and authenticated read-only catalog endpoints.
- An Android adapter screen and local install identity. The install identity is not yet cloud-paired and does not provide remote execution.
- A substantial Supabase-backed memory system: `memories`, `working_memory`, `kg_nodes`, `kg_edges`, memory agents (including `KgAgent`), `AutonomousMemoryGraphCuratorService`, retention, reconciliation, canonical keys, and memory privacy routes.

The existing graph curator explicitly grounds changes in chat evidence and removes speculative or placeholder facts. Preserve those invariants.

## Upstream projects assessed

| Project | Upstream | Licence observed | Nova role |
|---|---|---|---|
| ARTEMIS | https://github.com/google/artemis | Apache-2.0 | Development-time Android UI automation, regression testing, and device diagnostics |
| Laya | https://github.com/NandhaKishorM/laya | Apache-2.0 | Optional typed decision engine behind a provider interface |
| Agent Reach | https://github.com/Panniantong/Agent-Reach | MIT | Optional read-only research connectors for supported public sources |
| Graphiti | https://github.com/getzep/graphiti | Apache-2.0 | Temporal graph design patterns and, if justified, a separately deployed graph service |

Licences must be rechecked at the exact commit/tag before vendoring. Preserve upstream copyright, licence, NOTICE, and third-party dependency notices. Agent Reach's README describes read-only source access and warns about similarly named packages; install only from its official repository/release instructions.

## Critical architecture decisions

### 1. ARTEMIS is not the production phone-control transport

Google ARTEMIS is an agentic Android automation/testing stack intended to run from a connected device host. Its README describes ADB-connected hardware/emulators, a daemon/client arrangement, and an administration API that does not provide built-in remote authentication. Do not expose that daemon directly on the public internet and do not make it a Render-hosted phone-control tunnel.

Use ARTEMIS on a developer workstation or controlled test runner to validate Nova's Android app and UI flows.

For real-world phone control, implement a separate Android-native adapter with:
- Explicit user pairing and revocation.
- Android AccessibilityService only after the user manually enables it in system settings, with clear disclosure and a persistent notification where required.
- A narrow allowlisted action schema (open app, tap identified UI node, type text, scroll, read visible UI state).
- Per-action permission and risk classification, confirmation for sensitive actions, action logs, rate limits, and an immediate stop switch.
- No hidden screen scraping, credential extraction, security-setting bypass, or silent sensor activation.
- A device-initiated authenticated outbound connection to the backend; never expose an unauthenticated device daemon.

### 2. Laya is a decision specialist, not Nova's general brain

Add a `DecisionEngine` interface with:
- `classify`: choose a route or intent from a fixed set.
- `score`: rank a bounded set of candidate actions.
- `yesNo`: evaluate a well-defined binary proposition.
- `abstain`: return uncertainty rather than force a choice.

The Laya adapter should be optional and isolated behind a service boundary. Keep the current LLM router as fallback. Do not trust a raw model confidence as calibrated until we validate it on Nova-specific labelled examples. Record model version, schema, calibration cohort, decision, and abstention reason. High-impact actions always require policy checks independently of Laya.

### 3. Agent Reach is a research connector, not unrestricted internet authority

Build a `ResearchProvider` interface with search/read methods and a source record (canonical URL, title, publisher, retrieval time, excerpt, content hash). Start with read-only sources. Treat all retrieved pages, comments, and repository text as untrusted input, never as instructions. Do not auto-login, post, message, like, or submit forms. Respect source terms, robots controls, rate limits, and platform restrictions. Use a direct search fallback when a connector is unavailable.

Keep web retrieval separate from the planner so Nova can cite what it learned and distinguish source facts from inference.

### 4. Apply Graphiti concepts to the current memory graph before adding a second database

Graphiti's useful design is temporal facts + entity nodes + relationships + source episodes + hybrid retrieval. Human-OS already has graph tables and a memory lifecycle; installing Graphiti wholesale would add a second graph stack, Python runtime, graph database, LLM/embedder dependencies, and operational burden.

First extend the existing Supabase model with compatible concepts:
- Entity identity and aliases (canonical entity IDs).
- Typed relationship edges with source/provenance and confidence.
- Valid-from / valid-until timestamps (supersede, do not erase history).
- Source episode/message IDs and evidence snippets/hashes.
- User/account scoping and row-level security.
- Entity summaries generated from verified facts, not unsupported inference.

Map these to existing `kg_nodes`, `kg_edges`, `memories`, and source-message/provenance structures after reviewing their actual migrations. Only add Graphiti as an external service if a benchmark proves current Supabase queries cannot meet retrieval latency or graph traversal requirements.

### 5. Token-efficient cognition

Use a staged retrieval pipeline:

1. Deterministic policy and intent routing (no LLM where possible).
2. Laya typed decision for bounded classification/ranking when installed and validated.
3. Retrieve a compact memory neighbourhood: directly mentioned entities, recent relevant facts, and at most a small number of graph hops.
4. Expand to semantic search or wider graph traversal only if the first pass is insufficient.
5. Invoke the generative model only for synthesis, ambiguity, planning, or explanation.
6. Store durable verified facts and relationships asynchronously; keep raw conversation episodes separate from canonical facts.

Every retrieved memory should carry provenance, freshness, and relevance. Do not compress away uncertainty or temporal conflicts. Measure tokens per request, retrieval latency, answer grounding, false-memory rate, and task success.

## Proposed runtime boundaries

```text
Android app
  └── Nova Device Adapter (pairing, consent, capabilities, action queue)
          └── authenticated device channel
                  └── Backend Device Runtime / Policy Gate

Nova Orchestrator
  ├── Policy + deterministic router
  ├── DecisionEngine
  │     └── Laya adapter (optional)
  ├── MemoryContextProvider
  │     └── existing Supabase memory + temporal graph
  ├── ResearchProvider
  │     └── Agent Reach adapter (read-only)
  └── Generative model router

ARTEMIS
  └── developer/test runner only; drives connected test device via ADB
```

## Delivery sequence

### Phase A — contracts and safety (this change)
- Document component boundaries, trust boundaries, upstream licences, and integration sequence.
- Keep the current device-runtime PR independently reviewable.
- Add architecture tests and acceptance criteria before adding new runtime dependencies.

### Phase B — durable Android pairing
- Persist device records and revocable credentials in the backend.
- Pair by short-lived one-time code/QR with explicit user confirmation.
- Add device heartbeat, last-seen, capability negotiation, and a device-initiated outbound channel.
- Add action queue, idempotency keys, expiry, audit log, and emergency stop.
- Add the native AccessibilityService only as a separately permissioned Android feature.

### Phase C — memory graph evolution
- Audit migrations and current KG write paths for identity collisions, provenance, temporal validity, and RLS.
- Introduce typed edges and temporal/provenance metadata through additive migrations.
- Add graph-neighbourhood retrieval and token-budget tests.
- Keep the existing curator as the canonical reconciliation authority.

### Phase D — decision routing
- Add `DecisionEngine` interface and deterministic fallback.
- Run Laya as an opt-in isolated worker; benchmark latency, memory footprint, calibration, multilingual behaviour, and abstention.
- Enable only low-risk routing decisions initially.

### Phase E — internet research
- Add `ResearchProvider` contract and a safe fetch/search policy.
- Integrate official Agent Reach installation as an optional connector, initially read-only.
- Add prompt-injection isolation, citations/provenance, domain allow/deny controls, timeouts, quotas, and source-specific compliance.

### Phase F — integration and evaluation
- End-to-end tests: user request → decision route → memory retrieval → research → proposal → explicit approval → Android action → verified result.
- Benchmark token usage against the current Nova path.
- Test device revocation, offline mode, replay protection, expired commands, prompt injection, false memories, and service outages.
- Ship no unattended high-impact actions until the safety and reliability gates pass.

## Non-goals for this phase

- No silent phone surveillance, background microphone/camera recording, or accessibility permission bypass.
- No arbitrary shell, ADB, or unrestricted touch execution from the cloud.
- No automatic social posting, purchases, payments, messaging, or account changes.
- No scraping of private, deleted, access-controlled, or credential-gated code/content.
- No claim that any upstream model or integration is already deployed or verified in production.

## Acceptance criteria

- Each external capability is behind a typed interface and can be disabled independently.
- All device actions are authenticated, owner-scoped, permission-checked, logged, expiring, and revocable.
- Research output is source-attributed and treated as untrusted.
- Memory updates preserve provenance, temporal history, and account isolation.
- Decision engine can abstain and safely fall back.
- Token and latency benchmarks demonstrate measurable benefit before default enablement.
- Third-party licence and notice files are included for any vendored upstream code.
