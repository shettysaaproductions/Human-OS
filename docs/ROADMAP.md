# Human-OS Roadmap

This roadmap separates current foundations from hardening and longer-term exploration. It is directional, not a promise that every item is implemented or scheduled.

## Guiding objective

Build a dependable assistant platform where useful memory and context improve continuity without compromising user control, privacy, or predictable behavior.

## Stage 1 — Make the current system understandable

- [x] Publish a clear project overview and architecture entry point.
- [x] Document the current maturity honestly.
- [ ] Add maintained screenshots and a short product walkthrough.
- [ ] Consolidate historical documentation and identify stale status reports.
- [ ] Publish a verified feature matrix tied to source paths and tests.

## Stage 2 — Reliability and correctness

- [ ] Maintain reproducible backend build and test instructions.
- [ ] Verify clean database migration and rollback/recovery procedures.
- [ ] Test memory admission, retrieval relevance, correction, and supersession.
- [ ] Test account isolation and exhaustive user-data deletion.
- [ ] Verify idempotency and retry behavior for background jobs.
- [ ] Exercise provider timeout, rate-limit, circuit-breaker, and failover scenarios.
- [ ] Add actionable diagnostics and release-level quality gates.

## Stage 3 — Privacy, safety, and user control

- [ ] Document the data inventory and retention behavior.
- [ ] Review consent and controls for proactive notifications.
- [ ] Verify that sensitive actions require explicit authorization.
- [ ] Ensure deletion behavior is complete, testable, and auditable.
- [ ] Review logs and telemetry to avoid exposing private content or secrets.
- [ ] Add a responsible vulnerability-reporting process.

## Stage 4 — Developer experience and community readiness

- [x] Add a project overview and contributor entry point.
- [x] Add security reporting guidance.
- [ ] Add an explicit open-source license chosen by the maintainer.
- [ ] Provide setup instructions for a clean development environment.
- [ ] Add issue templates and maintainer response expectations.
- [ ] Document configuration variables without exposing secret values.
- [ ] Add architecture decision records for important design choices.
- [ ] Publish a tagged release only after release checks pass.

## Longer-term research directions

These are explorations, not current product guarantees:

- Better retrieval evaluation and memory-quality measurement.
- More transparent memory provenance and correction workflows.
- User-configurable proactive behavior and quiet hours.
- More robust multi-provider routing and cost/latency observability.
- Longitudinal summaries that users can inspect and edit.
- A contributor-friendly plugin or integration boundary.

## Roadmap policy

A checkbox should only be marked complete when there is implementation evidence and an appropriate verification path. A feature described in a product vision or design document is not automatically an implemented feature.
