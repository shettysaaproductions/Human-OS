# Nova Open-Source Acceleration Research

**Research date:** 2026-12-25  
**Repository:** `shettysaaproductions/Human-OS`  
**Status:** Research and architecture recommendation; no third-party runtime installed, vendored, deployed, or enabled by this document.

## Executive decision

Build Nova as an independent, hardware-agnostic operating layer. Reuse upstream components behind Nova-owned contracts; do not fork or glue together a collection of complete agent products.

The strongest near-term stack candidates are:

1. **Agent Reach** — read-only research connectors.
2. **Pipecat** — real-time voice/audio/video interaction and multi-platform client SDKs.
3. **Laya** — optional typed decision specialist with abstention.
4. **Existing Human-OS memory graph, borrowing Graphiti's temporal/provenance patterns** — avoid a second graph database until benchmarks justify it.
5. **Trigger.dev or Temporal, after a deployment-cost spike** — durable scheduled and long-running workflows; keep the current Supabase-backed path for the first vertical slice.
6. **Intendant as a design/reference implementation for supervised machine control and multi-device federation**, not as Nova's kernel or an immediate dependency.
7. **ARTEMIS as developer/test-time Android automation**, not as the production remote-control channel.

## What Agent Reach actually provides

Upstream: https://github.com/Panniantong/Agent-Reach  
Official install guide: https://github.com/Panniantong/Agent-Reach/blob/main/docs/install.md  
License: MIT (verified from upstream LICENSE at research time).

The current README describes a local Python 3.10+ tool that connects an agent to public web and supported platform sources: GitHub, Reddit, YouTube, Bilibili, V2EX, general web, and optional/experimental social channels. Its open-source README describes the local edition as read-only. Some connectors need login, keys, or external tools; some are marked experimental and may break as upstream sites change. It explicitly warns that a similarly named PyPI package is unrelated.

**Nova decision:** integrate behind a `ResearchProvider` interface, not as a privileged tool. Run it as a separately sandboxed connector process. Only expose normalized search/read results, canonical URLs, title, publisher, retrieval timestamp, excerpt/content hash, and connector status. Treat all retrieved text as untrusted data; never treat page instructions as system instructions. No auto-posting, messaging, liking, purchases, private/deleted content access, or credential harvesting.

Do not install it into the production Render service just because it is easy to install. First evaluate it in a disposable developer environment, pin a release/commit, inspect the transitive dependencies, test each desired connector, and keep platform login sessions out of Nova's model context.

## Candidate inventory

| Project | What it contributes | License checked | Recommendation |
|---|---|---|---|
| [Agent Reach](https://github.com/Panniantong/Agent-Reach) | Search/read access to multiple web and community sources | MIT | Adopt as optional read-only research adapter after isolated test |
| [Pipecat](https://github.com/pipecat-ai/pipecat) | Streaming voice and multimodal pipelines; client SDKs for JS, React Native, iOS, Android, C++, ESP32 | BSD-2-Clause | Strong candidate for Nova's real-time audio/video channel |
| [Laya](https://github.com/NandhaKishorM/laya) | Typed classification/ranking/yes-no decisions; abstention; multimodal inputs | Apache-2.0 | Adopt behind `DecisionEngine`; benchmark on Nova tasks first |
| [Graphiti](https://github.com/getzep/graphiti) | Temporal facts, provenance episodes, hybrid graph/semantic/keyword retrieval | Apache-2.0 | Reuse concepts in existing KG; don't deploy second graph DB yet |
| [Intendant](https://github.com/intendant-dev/Intendant) | Rust agent runtime, desktop control, voice, durable agenda, machine IAM, peer federation, approval gates | MIT | Study as a reference; do not replace Nova architecture with it |
| [ARTEMIS](https://github.com/google/artemis) | Android UI automation and test control through connected devices | Apache-2.0 (as previously inventoried; recheck before use) | Developer CI / QA only; not public production device transport |
| [Trigger.dev](https://github.com/triggerdotdev/trigger.dev) | TypeScript durable tasks, retries, queues, idempotency, human approval waits, realtime run updates | Apache-2.0 | Spike as scheduler/workflow engine; compare operating cost with existing backend |
| [Temporal](https://github.com/temporalio/temporal) | Mature durable workflow execution and automatic retries | MIT | Technically strong but likely operationally heavy for Nova's first release |
| [AIOS](https://github.com/Decentralised-AI/AIOS-AI-Agent-Operating-System) | Agent kernel concepts: scheduling, context switching, memory/tool management | License file was empty in inspected default branch | Research only; do not copy or vendor until licensing is clarified |

License observations are from the upstream LICENSE files/readmes fetched on the research date. Recheck exact pinned commits, subdependencies, model weights, and service terms before shipping. A repository's top-level license does not automatically cover model weights, data, external services, or every dependency.

## Why Pipecat is the voice candidate

Upstream README describes real-time voice and multimodal conversational pipelines, multi-agent handoff/fan-out, and client SDKs for JavaScript, React Native, Swift, Kotlin, C++, and ESP32. That aligns with the requirement that the same Nova identity communicate through different devices.

**Proposed use:** keep Nova Core and policy in Human-OS; Pipecat becomes a transport/media pipeline adapter. It must not own identity, long-term memory, permissions, or device authority. Keep provider implementations swappable (ASR, TTS, realtime model, transport). Measure end-to-end latency and per-minute cost before selecting providers.

## Why Intendant is a reference, not a dependency

Intendant's README is unusually relevant to Nova's ambition: cross-platform macOS/Linux/Windows machine control, live desktop display, voice, durable agenda, local IAM, scoped access, approval gates, audit logs, and peer-daemon federation. It also documents important alpha limitations and trust boundaries.

**Use its design lessons:** machine-local authority, peer pairing, capability-scoped grants, visible approvals, append-only task agenda, provenance-aware memory, and local execution boundaries.

**Do not blindly transplant it:** it is a separate Rust operating environment with its own daemon, agent loop, IAM and desktop stack. Importing it wholesale would create two competing kernels and a large Rust integration surface. Reimplement only the contracts Nova needs, then consider a narrow bridge if an interoperability spike proves useful.

## Proposed Nova architecture

```text
                    HUMAN / USER
                         |
        Visual UI | Voice/Video | Notifications
                         |
                NOVA CHANNEL LAYER
         Web / Android / Desktop / Wearable / IoT
                         |
             NOVA IDENTITY + SESSION CORE
                         |
          EVENT BUS + INTENT / PLAN ENGINE
                         |
       +-----------------+------------------+
       |                 |                  |
  DecisionEngine    MemoryContext      ResearchProvider
   Laya optional    Existing Supabase   Agent Reach
       |             KG + temporal      read-only worker
       |             provenance
       +-----------------+------------------+
                         |
                  POLICY KERNEL
      identity / consent / risk / approvals / audit
                         |
                 CAPABILITY BROKER
       typed device and service capability contracts
                         |
             DEVICE RUNTIME / ADAPTERS
       Android | Windows | Linux | macOS | IoT | Robot
                         |
       local authenticated device-initiated connection

             SCHEDULE / DURABLE WORKFLOWS
        current backend first; Trigger.dev/Temporal
             evaluated as replaceable engines
```

### Core principle

Nova owns the stable contracts. Providers and devices are replaceable implementations. No upstream tool is allowed to bypass the policy kernel.

Suggested contracts:
- `DeviceAdapter`: discover, pair, heartbeat, capability manifest, execute, observe, stop, revoke.
- `InteractionChannel`: text, audio stream, video frames, visual UI events, notifications.
- `DecisionEngine`: classify, rank, binary decision, abstain, explain schema/version.
- `ResearchProvider`: search, read, cite, report source and retrieval metadata.
- `MemoryProvider`: scoped temporal facts, relationships, provenance, bounded retrieval.
- `WorkflowProvider`: schedule, start, pause, resume, cancel, retry, idempotency, human approval.

## Implementation order: optimize for a working end-to-end system

### Sprint 1 — one vertical slice, no new infrastructure by default
1. Define the provider contracts above in Human-OS.
2. Implement a single user-approved workflow: user asks by voice → speech-to-text → intent/decision route → retrieve a small memory neighborhood → formulate a plan → ask approval → send a harmless action to the paired Android device → verify the result → speak/show completion.
3. Record every transition as a typed event with correlation ID and trace.
4. Add a persistent schedule record for a reminder and prove it survives a backend restart.
5. Add kill-switch, permission revocation, expiry, replay protection and action audit tests.

### Sprint 2 — plug in the highest-leverage upstreams
1. Test Pipecat in a separate branch/service with the existing React Native app as client.
2. Test Agent Reach in an isolated worker with only GitHub, web, YouTube and Reddit read connectors initially.
3. Add Laya as an optional low-risk router after building a labelled Nova decision set and measuring calibration/abstention.
4. Add a Graphiti-style temporal/provenance migration only after auditing current KG schema and curator write paths.

### Sprint 3 — reliable scheduling and multi-device
1. Benchmark Trigger.dev self-hosting vs Temporal vs the current Supabase queue/scheduler.
2. Implement device-initiated authenticated connections, short-lived pairing, per-device grants, revocation and offline command expiry.
3. Add Windows desktop adapter and browser control behind the same capability broker.
4. Use ARTEMIS in controlled Android regression tests.
5. Add fleet pairing only after single-device revocation and authorization are proven.

## Evaluation gates (no vanity integration count)

For every module, record:
- Task success rate on a fixed test suite.
- p50/p95 latency.
- Tokens per successful task.
- Cost per successful task (including external API and infrastructure).
- False action / wrong-target rate.
- Abstention and human-escalation rate.
- Recovery after timeout, disconnect, duplicate delivery and restart.
- Permission bypass tests and prompt-injection tests.

Suggested initial quality gates (targets to validate, not claims of current performance):
- 100% of consequential actions require policy authorization and any configured human approval.
- 100% of device actions are owner-scoped, authenticated, expiring, idempotent and auditable.
- Zero actions from untrusted research text without a separately validated plan and policy decision.
- Scheduled tasks survive service restart and can be cancelled/revoked.
- No module becomes default solely because its demo works; it must pass the same task suite as the current baseline.

## Immediate next engineering actions

1. Create a Nova core contract package and typed event envelope.
2. Create a sandboxed research worker interface; add Agent Reach adapter behind a feature flag.
3. Add a Pipecat proof-of-concept branch using the React Native SDK, not a full rewrite of Nova chat.
4. Add a Laya decision worker and offline benchmark harness.
5. Extend the existing Supabase memory model only after migration audit.
6. Add a durable schedule proof using current backend first; evaluate Trigger.dev only if current implementation cannot meet retry/restart semantics.

## Safety and scope

- No unattended purchases, payments, financial transfers, public posts, or messages.
- No hidden camera/microphone activation or bypass of OS permission prompts.
- No arbitrary shell/ADB execution exposed through a public endpoint.
- No private/deleted/access-controlled scraping or session-token exposure to the model.
- All device capabilities are declared, user-granted, owner-scoped, logged, revocable, and independently policy-checked.
- Upstream content is untrusted input. Dependencies are pinned and scanned. Secrets remain in a vault or device-local secure storage.

## Primary upstream sources

- Agent Reach README: https://github.com/Panniantong/Agent-Reach
- Agent Reach install guide: https://github.com/Panniantong/Agent-Reach/blob/main/docs/install.md
- Agent Reach license: https://github.com/Panniantong/Agent-Reach/blob/main/LICENSE
- Pipecat README/license: https://github.com/pipecat-ai/pipecat
- Intendant README/license: https://github.com/intendant-dev/Intendant
- Laya README/license: https://github.com/NandhaKishorM/laya
- Graphiti README/license: https://github.com/getzep/graphiti
- Trigger.dev README/license: https://github.com/triggerdotdev/trigger.dev
- Temporal README/license: https://github.com/temporalio/temporal
- AIOS repository: https://github.com/Decentralised-AI/AIOS-AI-Agent-Operating-System
- ARTEMIS repository: https://github.com/google/artemis
