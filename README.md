# Bili-Cleaner

Open-source (GPL-3.0) browser extension combining:

1. **Video Fragments Skipper** - Automatically skips or mutes sponsor reads, intros, outros, self-promotions, interaction reminders, filler, and highlights, powered by a federated Cloudflare Workers + D1 edge node (`https://bili-cleaner.thelaughingghost.workers.dev`).
2. **UI Elements Cleaner** - Independently toggleable CSS rules hiding ad/sponsored cards, video-page clutter, top-bar promotional popovers, compact dynamic feed layout, and trending search placeholders.
3. **Content Filters & Custom Regex Patterns** - Event-driven `MutationObserver` + Shadow DOM filtering for spam comments, dynamic statuses, short videos, titles, and uploaders, editable in a standard tabbed Preferences UI.
4. **Frame-by-Frame Player Stepper** - Precision Comma (`,`) / Period (`.`) keyboard stepping with configurable FPS.

## Build from Source

```bash
cp config.json.example config.json
npm ci
npm run build:chrome
```

Load the compiled `dist/` directory in Chrome via `chrome://extensions` -> **Developer mode** -> **Load unpacked**.

## Federated Backend Node & Chrome Web Store Assets

Server source, Cloudflare Workers + D1 deployment scripts, Chrome Web Store submission kit (`store-assets/STORE_LISTING.md`), and edge shard tooling live in [TheLaughingGhost/bili-cleaner-node](https://github.com/TheLaughingGhost/bili-cleaner-node).

## License

Licensed under the [GNU General Public License v3.0](LICENSE). Based on upstream SponsorBlock / BilibiliSponsorBlock open-source components.
