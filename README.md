# Bili-Cleaner

[![Build, Test & Auto-Release](https://github.com/TheLaughingGhost/bili-cleaner/actions/workflows/build-and-release.yml/badge.svg)](https://github.com/TheLaughingGhost/bili-cleaner/actions/workflows/build-and-release.yml)
[![Latest Release](https://img.shields.io/github/v/release/TheLaughingGhost/bili-cleaner)](https://github.com/TheLaughingGhost/bili-cleaner/releases/latest)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

Open-source browser extension for Bilibili that skips unwanted video segments automatically and keeps pages clean across Chrome, Firefox, and Edge.

## Features

- **UI Cleaner** — Granular toggles (with interactive visual previews) for top navigation icons, search bar placeholders, homepage ad/promo cards, watch-page banners, dynamic feed layout, and player toolbar icons.
- **Content Cleaner** — Automatically hides unwanted comments, dynamic feed posts, short videos below your duration threshold, and recommended videos by title or uploader using your custom blocking rules with a live rule tester.
- **Video Fragments Cleaner** — Automatically skips, mutes, or fast-forwards sponsor reads, intros, outros, self-promotions, interaction reminders, filler, and highlights, with 1-click built-in Bilibili chapter marking, channel whitelisting, and frame-by-frame keyboard stepping (`,` / `.`).
- **Privacy-First & Bilingual** — Runs UI cleanup and content filtering locally in the browser with zero telemetry; segment lookups use 4-character SHA-256 video ID prefixes against the Cloudflare edge node (`https://bili-cleaner.thelaughingghost.workers.dev`). Full English (`en`) and Traditional Chinese (`zh-TW`) localization with Auto / Light / Dark themes.

## Installation

Download the verified package for your browser from [GitHub Releases](https://github.com/TheLaughingGhost/bili-cleaner/releases/latest) (each release includes `SHA256SUMS.txt`):

- **Chrome / Edge**: Download `bili-cleaner-chrome-vX.Y.Z.zip` (or `bili-cleaner-edge-vX.Y.Z.zip`), unzip it, open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, and click **Load unpacked**.
- **Firefox**: Download `bili-cleaner-firefox-vX.Y.Z.zip` and load it via `about:debugging#/runtime/this-firefox` -> **Load Temporary Add-on** (or sign via `web-ext`).

## Development & Verification

```bash
cp config.json.example config.json
npm ci

# Unit tests, OTA validation, and ESLint
npm run test:cleaner
npm run test:fragments
npm run test:cws
npm run test:pkg
npx ts-node scripts/validate-ota.ts
npm run lint

# Build & verify target packages
npm run build:chrome && npm run verify:chrome
npm run build:firefox && node scripts/verify-package.mjs dist --target=firefox
npm run build:edge && node scripts/verify-package.mjs dist --target=edge
```

## Release Workflow

This repository follows [Semantic Versioning](https://semver.org/) and maintains a strictly linear production history on `main`:

1. Trigger **Actions -> Cut & Publish Extension Release** (`prepare-release.yml`) with `patch`, `minor`, `major`, or an explicit `X.Y.Z` version (or push a signed/annotated `vX.Y.Z` tag matching `manifest/manifest.json` and `package.json`).
2. CI runs locale/CJK checks, unit tests, OTA validation, ESLint, cross-browser builds (`chrome`, `firefox`, `edge`), and strict package verification, then publishes the GitHub Release with `SHA256SUMS.txt` and (when `CWS_*` repository secrets are configured) submits the Chrome package via Chrome Web Store API v2.

See [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for release history, contribution standards, and vulnerability disclosure.

## Companion Backend Node

The federated Go + SQLite server, Cloudflare Workers + D1 edge node, and store listing assets live in [TheLaughingGhost/bili-cleaner-node](https://github.com/TheLaughingGhost/bili-cleaner-node).

## License

Licensed under the [GNU General Public License v3.0](LICENSE). Based on upstream SponsorBlock / BilibiliSponsorBlock open-source components.
