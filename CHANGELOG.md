# Changelog

All notable changes to **Bili-Cleaner** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Non-Production DEV Icon & Build Channel (`BUILD_CHANNEL=dev`)**: Automatically applies a distinct amber-gold **DEV** icon set (`assets/icons-dev/`) and `Bili-Cleaner (Dev)` manifest branding to local development builds (`--mode development`), `npm run build:test:*`, and non-release CI testing builds, while keeping production releases (`v*` tags / Chrome Web Store uploads) strictly on the cyan production icon with `verify-package.mjs --expected-channel` enforcement.
- **Per-Cleaner Sidebar Module Switches**: Placed compact toggle switches directly beside the **UI Cleaner**, **Content Cleaner**, and **Video Cleaner** sidebar menu group titles; disabling a cleaner module disables its group's menu items, redirects off disabled tabs cleanly, and immediately pauses and restores that module's runtime effects on Bilibili without reload.
- **Search Popover Trending Cleaner (`cleanerHideSearchTrending`)**: Removes the trending hot-search section (`.trending` / `.trendings-double` / `.trendings-col` / `.hot-search`) inside Bilibili search bar popovers (`.search-panel`) while preserving search history and live autocomplete suggestions, and cleanly collapses empty search popovers with restored input border radius.
- **Locked Feature Inventory (`FEATURES.md`)**: Documented all Bili-Cleaner features in [FEATURES.md](FEATURES.md), governed by a strict modify-only-on-command lock rule.
- **Inline Creator Space Video Filters**: Replaces the `More Filters` toggle button on creator upload pages (`space.bilibili.com/<uid>/upload/video`) with inline filter pills to the right of sort tabs, separated by a vertical divider.
- **Per-Creator Charge-Only Video & Selector Filter (Blocklist / Allowlist + Popup Quick Editor)**: Lets users hide charge-only ("powered-only") video cards and the Space charge-only filter pill per creator in either **Blocklist** or **Allowlist** mode, with live list editing in both **Options → Attribute Rules** and the extension toolbar **Quick Popover** (`ChargingFilterBox`).

### Changed
- **Rspack Build Pipeline**: Migrated extension bundling from a 5-file manual Webpack configuration to a concise single-file **Rspack** configuration (`rspack.config.mjs`) with built-in Rust `builtin:swc-loader`, `CopyRspackPlugin`, `?raw` CSS imports, `TsCheckerRspackPlugin`, and external MV2 `document.js` injection (`chrome.runtime.getURL`).
- **Merged Text Rules & Dedicated Attribute Rules Pages**: Split **Content Cleaner** into **Text Rules** (`#text-rules`, merging each text filter toggle directly with its inline keyword/regex editor + **Common Rules**, and removing the live rule tester input boxes) and **Attribute Rules** (`#attribute-rules`, grouping Charge-Only Videos by Creator and Short Videos by Duration).
- **Page-Scoped UI Cleaner & Dedicated Skipping Tips Tab**: Split `UI Cleaner` settings by Bilibili page (**Main Page**, **Player Page** including player toolbar & popup controls, **Dynamic Page**, and **Creator Space**) and moved on-player **Skipping Tips** (`Skip Notice`) settings into the **Video Cleaner** sidebar group.
- **Native Browser Extension Toggling**: Removed redundant global extension on/off switches from Options (`Page & Content Cleaner`) and Popup (`Skipping is enabled`) and replaced them with direct guidance and an **Open Extensions** shortcut (`chrome://extensions`, `edge://extensions`, or `about:addons`), automatically resetting any legacy paused config flags on upgrade.

### Fixed
- **Zero Blank Grid Gaps When Hiding Video Cards**: Added `div.items__item`, `div.video-list__item`, automatic single-card grid wrapper promotion (`resolveCardHideTarget`), and `:has(> [data-bc-filtered="on"])` CSS collapse rules so hiding charge-only or filtered video cards across Space Home, Space Upload, Space Lists, and Homepage never leaves empty white grid cells.
- **Reliable Space Upload Charge-Only Filter Suppression**: Expanded Space type-filter detection (matching both charge icons and localized charge labels) and directly hide `.video-type-filter` and `.video-type-filter-switcher` when hiding charge-only videos leaves `<= 1` remaining filter option.
- **Search Bar Placeholder Cleaner**: Scoped the 3 vendor-safe `!important` placeholder rules (`::placeholder`, `::-webkit-input-placeholder`, `::-moz-placeholder`) and reversible `<input title>` suppression strictly to the top main navigation search box (`#nav-searchform input`, `.bili-header input.nav-search-input`, `.center-search-container input.nav-search-input`, `.nav-search-content > input.nav-search-input`), overriding Bilibili's `(0,5,1)` specificity header stylesheet without hiding helpful tip placeholders inside creator Space inner search boxes (`label.nav-bar-search > input.nav-search-input`).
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
