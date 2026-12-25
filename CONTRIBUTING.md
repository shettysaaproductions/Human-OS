# Contributing to Human-OS

Thank you for taking an interest in Human-OS.

The project is currently maintained by one person and is in an early development stage. Contributions that improve correctness, security, reliability, documentation, and developer experience are especially welcome.

## Before starting

1. Read the [Project Overview](docs/PROJECT_OVERVIEW.md).
2. Read the [Architecture Guide](docs/ARCHITECTURE.md).
3. Check [Known Issues](KNOWN_ISSUES.md) and existing GitHub issues.
4. For a substantial change, open an issue first to discuss scope and approach.

## Contribution areas

- Bug reports with clear reproduction steps.
- Tests for memory correctness and identity isolation.
- Documentation improvements and corrections.
- Accessibility and mobile usability.
- Reliability improvements for background jobs and provider routing.
- Security fixes reported privately (see [Security](SECURITY.md)).

## Pull request expectations

- Keep changes focused and reasonably small.
- Explain the problem and why the proposed change is appropriate.
- Include tests for behavior changes where practical.
- Update documentation when behavior or configuration changes.
- Do not include credentials, private user data, production logs, or generated secrets.
- Call out migrations, environment-variable changes, and deployment implications.
- Be explicit about what you tested and what you could not test.

## Local development

The repository has separate packages:

- `backend/` — inspect `backend/package.json` for current scripts.
- `mobile/` — inspect `mobile/package.json` for current scripts.

The backend manifest currently defines scripts including `build`, `typecheck`, `doctor`, and `test`. The mobile manifest defines Expo development commands. Required environment variables and service credentials depend on the environment.

Do not use production credentials for local testing.

## Review and merge

A pull request may be reviewed for correctness, maintainability, data safety, test coverage, and scope. Please do not assume a contribution is accepted until it has been reviewed and merged.

## Code of conduct

Be respectful, constructive, and patient. Harassment, discrimination, personal attacks, and disclosure of private information are not acceptable.

## License note

The repository currently has no declared license. Until the maintainer adds one, contributions and reuse rights should not be assumed to be governed by an open-source license. Please discuss licensing before submitting contributions intended for redistribution.
