# Contributing to Bili-Cleaner

Thank you for helping improve Bili-Cleaner. This repository is managed as a production project following Semantic Versioning and clean Git practices.

## Workflow & Git Hygiene

- Never force-push or rewrite history on `main` or published `v*` release tags.
- Open focused pull requests targeting `main` with clear commit messages (e.g. `feat:`, `fix:`, `docs:`, `chore:`).
- Keep releases versioned cleanly via `scripts/bump-version.mjs` or the `Cut & Publish Extension Release` GitHub Action so `manifest/manifest.json` and `package.json` stay in sync.

## Locale & Code Policies

- **Zero CJK outside Traditional Chinese locale**: All source code, HTML, CSS, tests, scripts, docs, and `public/_locales/en/messages.json` must remain strictly English (0 CJK characters).
- **Traditional Chinese (`zh-TW`) only**: Translations belong exclusively in `public/_locales/zh_TW/messages.json` with 100% key parity against `en` and zero Simplified-only characters.
- **Zero personal blocklists**: Never commit personal keyword lists or hardcoded user filters.
- **Zero secrets**: Never commit API keys, OAuth tokens, or personal credentials.

## Local Verification Checklist

Before opening a pull request, run:

```bash
cp -n config.json.example config.json
npm run test:cleaner
npm run test:fragments
npm run test:cws
npm run test:pkg
npx ts-node scripts/validate-ota.ts
npm run lint
npm run build:chrome && npm run verify:chrome
```

## License

By contributing, you agree that your contributions are licensed under the [GNU General Public License v3.0](LICENSE).
