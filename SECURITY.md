# Security policy

Desk Remote can move the pointer and type on your computer, so we take security seriously.

## Reporting a vulnerability

Please **don't** open a public issue. Instead, report it privately through GitHub:
**[Report a vulnerability](https://github.com/ChromaDiv/mac-remote/security/advisories/new)**.

Include what you found, how to reproduce it, and what an attacker could do with it. You'll get a reply as soon as possible, and credit in the release notes if you'd like.

## Supported versions

Only the [latest release](https://github.com/ChromaDiv/mac-remote/releases/latest) gets security fixes. To update, run the install command again.

## How Desk Remote protects you

- Phone and computer are paired with a random 256-bit token, shown only as a QR code on your computer.
- Connections are end-to-end encrypted (WebRTC/DTLS). The relay only passes setup messages, which are themselves encrypted and authenticated with a key derived from the token, so it can't read or alter them.
- The agent only accepts connections that prove they hold the token, with rate limits and lockout after repeated failures.
- Installers download only from this repository's releases and verify SHA-256 checksums.

The full design is in [docs/architecture.md](docs/architecture.md#reliability-and-safety).
