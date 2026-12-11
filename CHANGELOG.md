# Changelog

All notable changes to **Bili-Cleaner** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- **Content Cleaner on Space Upload & Modern Video Cards**: Extended video card discovery and metadata extraction in `uiCleaner` to support Bilibili Space upload cards (`div.upload-video-card`, `.bili-cover-card__stat` durations, `.bili-video-card__title`, `.bili-cover-card__tag` badges, and Space owner fallback `.upinfo-detail__top .nickname`), homepage `.feed-card`, and standalone `.bili-video-card` layouts, using non-destructive Vue-safe hiding (`[data-bc-filtered="on"]`) with live pagination re-evaluation and instant toggle restore.
- **Host Page Font Isolation**: Prevent `applyLanguagePreference` and `localizeHtmlPage` from overwriting `<html lang>` on host websites (such as Bilibili), and scope `popup.css` base font rules to `#sponsorBlockPopupBody` so Bilibili's native typography and CJK font shaping are never impacted.
- **Zero-Flash Light Theme Startup**: Eliminate the dark-mode flash when opening Options, Popup, Welcome, or Contributions in Light mode by applying the saved theme synchronously in `<head>` (`theme-init.js`), mirroring theme mode into same-origin `localStorage`, adding CSS `prefers-color-scheme: light` fallbacks, and dynamically updating `MessageNotice` theme on switch.

## [1.0.0] - 2026-12-10

### Added
- **User-Grouped Options UI**: Four intuitive sidebar sections (`UI Cleaner`, `Content Cleaner`, `Video Cleaner`, `Settings`) across 9 uniform-width views with bottom-pinned language and Auto / Light / Dark theme controls.
- **Interactive Page Element Cleaner**: 18 granular toggles across navigation icons, feed promo cards, watch-page clutter, and dynamic feed layout—each paired with a live interactive visual preview diagram.
- **Content Cleaner & Custom Blocking Rules**: Local filtering for comments, dynamic feed posts, short videos by minimum duration, video titles, and uploaders, with direct `Manage Rules` quick-jump links and a live rule tester.
- **Video Cleaner & Built-in Chapter Marking**: Automatic segment skipping, muting, and fast-forwarding backed by the Cloudflare Workers + D1 edge node (`https://bili-cleaner.thelaughingghost.workers.dev`), 1-click built-in Bilibili chapter marking, Channel Whitelist management, and keyboard frame-by-frame stepping.
- **Full English & Traditional Chinese (`zh-TW`) Localization**: 100% key parity across Options, Popup, Welcome page, and in-page notices, with live language switching.
- **Cross-Browser Production Packaging & CI**: Automated verification, unit test suites, ESLint, and reproducible builds for Chrome (MV3), Edge (MV3), and Firefox (MV2) with `SHA256SUMS.txt` and Chrome Web Store API v2 publishing support.
