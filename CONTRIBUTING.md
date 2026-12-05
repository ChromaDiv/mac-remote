# Contributing to Desk Remote

Thanks for helping make Desk Remote better! Bug reports, ideas, docs fixes and code are all welcome.

## Ways to help

- **🐛 Report a bug:** [open a bug report](https://github.com/ChromaDiv/mac-remote/issues/new?template=bug_report.yml). Include your computer (Mac/Windows and version), phone, and what you expected.
- **💡 Suggest a feature:** [open a feature request](https://github.com/ChromaDiv/mac-remote/issues/new?template=feature_request.yml).
- **📝 Improve the docs:** typo fixes and clearer wording are always appreciated.
- **🧑‍💻 Write code:** see below.

For security issues, please **don't** open a public issue; follow [SECURITY.md](SECURITY.md) instead.

## Getting set up

You need Node.js 20 or later.

```bash
git clone https://github.com/ChromaDiv/mac-remote.git
cd mac-remote
npm install
npm run dev:web                          # phone app at http://localhost:3000
open "http://localhost:3000/?mock"       # demo mode: no computer agent needed
```

Demo mode simulates a computer, so most phone-app work needs nothing else. For the Mac helper, the Windows app, self-hosting and releases, see [docs/development.md](docs/development.md).

| Folder | What it is |
|---|---|
| `web/` | The phone app (Next.js, Tailwind) |
| `protocol/` | Messages shared by the phone app and the agent |
| `agent/` | The Node.js agent and the macOS Swift helper |
| `app/` | The Mac menu bar app (Swift) |
| `windows/` | The Windows tray app (C#) |
| `signal/` | The Cloudflare relay |

## Before you open a pull request

```bash
npm run typecheck
npm test
```

- Keep each pull request focused on one change, and describe what it does and how you tested it.
- For UI changes, add a screenshot (light and dark if it matters).
- Check it on a real phone if you can. If something is Mac-only or Windows-only, say which you tested.
- CI builds the Mac and Windows apps on every pull request.

## Style

- TypeScript is strict; let `npm run typecheck` guide you.
- Match the code around you: small functions, comments that explain *why*.
- User-facing text is short and plain: say what happens and what to do next.

## Code of conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
