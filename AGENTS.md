## Repository Guidelines

Bili-Cleaner is a production browser extension (Chrome MV3, Edge MV3, Firefox MV2) built with TypeScript, React, and Rspack.

- **Git Policy**: Never force-push or rewrite history on `main` or published `v*` release tags. Use linear commits and Semantic Versioning (`manifest/manifest.json` + `package.json` in lockstep).
- **Locale Policy**: English (`en`) and Traditional Chinese (`zh_TW`) only. Zero CJK characters outside `public/_locales/zh_TW/messages.json`, zero Simplified-only characters inside `zh_TW`, and 100% key parity.
- **TypeScript Policy**: Avoid the TypeScript `as` keyword (type assertions). Prefer explicit type annotations, type guards (`in`, `instanceof`), generic helpers, `assertNever` for exhaustive mode/enum switches, and ambient declarations in `src/globals.d.ts`.
- **Code Editing Protocol**: For every code edit, strictly follow these 5 steps: (1) analyze the local logic, (2) analyze the relevant parts of global logic, (3) design the edit plan, (4) verify the local logic makes sense after editing, and (5) verify the affected parts of global logic still make sense.
- **Feature Inventory Lock**: `FEATURES.md` maintains the authoritative list of features. Never modify `FEATURES.md` unless the user explicitly commands updating it.
- **Verification**: Always run `npm run test:cleaner`, `npm run test:fragments`, `npm run test:cws`, `npm run test:pkg`, `npx ts-node scripts/validate-ota.ts`, `npm run lint`, and `npm run build:chrome && npm run verify:chrome` before merging or releasing.
