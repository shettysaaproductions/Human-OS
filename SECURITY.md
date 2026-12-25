# Security Policy

Human-OS handles application accounts and personal context. Security and privacy issues should be reported responsibly.

## Reporting a vulnerability

**Please do not publish secrets, exploit details, private user data, or an unpatched vulnerability in a public issue.**

Use GitHub's private vulnerability reporting feature for this repository if it is enabled. Otherwise, contact the maintainer privately through the GitHub profile and request a secure reporting channel.

Include, where safe:

- A concise description of the issue.
- The affected component or file.
- Reproduction steps or a proof of concept that does not expose real user data.
- Potential impact and any suggested mitigation.

Please allow time for investigation before public disclosure.

## Secret handling

Never commit:

- API keys or provider tokens;
- Supabase service-role keys or database passwords;
- Expo/EAS access tokens;
- signing keys, private certificates, or session secrets;
- real user conversations, memory exports, or production database dumps.

Use local environment files and repository/environment secret stores. Keep secret values out of logs and screenshots.

## Data safety

Changes involving authentication, account isolation, memory access, deletion, or background actions should include tests for authorization and failure cases.

Treat user memory and conversation content as sensitive. Avoid collecting more data than required, and do not use production data in test fixtures.

## Scope and status

This policy is maintained on a best-effort basis by an independent project maintainer. It is not a guarantee of a formal security response SLA or a completed third-party security audit.
