# Security Policy

## Reporting a Vulnerability

Please open a private security advisory under **Security -> Advisories -> New draft security advisory** on [TheLaughingGhost/bili-cleaner](https://github.com/TheLaughingGhost/bili-cleaner/security/advisories), or open a GitHub issue for non-sensitive bugs.

## Scope & Privacy Guarantees

- All UI cleaning CSS, DOM/Shadow DOM filters, and frame-stepper controls execute locally in the browser with zero external telemetry.
- Video segment lookups query the federated edge node (`https://bili-cleaner.thelaughingghost.workers.dev`) using 4-character SHA-256 video ID prefixes (k-anonymity).
- Never commit API tokens, OAuth refresh tokens, or raw user credentials to this repository.
