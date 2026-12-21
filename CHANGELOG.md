# Changelog

All notable changes to **Bili-Cleaner** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-12-21

### Added
- **Popup Hidden-Items Inspector & Architectural Studio Redesign**: Redesigned the extension toolbar popover to match the Options page's Architectural Studio design flow—removing the personal statistics ("Your Work") section, replacing the oversized Settings block with a compact 15px Settings gear icon in the header bar, and adding a collapsible **Hidden on this page** card (collapsed by default) that lists simplified hidden items with detailed, localized hiding reasons (including exact matched text/regex rule group and pattern, charge-only mode and creator UID, duration threshold, sponsor detection type/keywords, and UI Cleaner rule section).
- **Extension Icon Hidden-Item Count Badge**: Displays a live corner count badge on the extension toolbar icon (and localized hover tooltip) showing how many items are currently hidden on the active Bilibili page across UI Cleaner, Content Cleaner, and Dynamic/Comment Sponsor Block, with deduplicated per-tab counting across Chrome (MV3), Edge (MV3), and Firefox (MV2).
- **Per-Creator Charge-Only Dynamic Status Filtering**: Extended the per-creator charge-only ("powered-only") filter (Blocklist / Allowlist mode) so hiding a creator's charge-only videos also hides their charge-only dynamic statuses (`bili-dyn-upower-common`, charge-locked `.dyn-blocked-mask` cards, upower lottery/promo cards, charge-only video posts, unlocked charge-only posts, and reposts) on both `t.bilibili.com` and `space.bilibili.com/<uid>/dynamic` — with upgraded Vue 2/3 dynamic author/charging hydration, exhaustive `assertNever` mode checks, live toggle restoration, and updated Options/Popup hint copy.

## [1.1.1] - 2026-12-15

### Fixed
- **Preserve Live Search Suggestions in `.search-panel.nav-search-panel`**: Stopped mutating Vue-owned `style.display` / `hidden` on search popovers (switching `ui-trending` hiding strictly to `[data-bc-filtered="on"]` CSS plus scoped shadow-root `<style>` injection) so saving/restoring Vue's initial unfocused `display: none` (`v-show`) never hides `.suggestions` / `.suggest-item` after typing, and explicitly protected `.suggestions` / `.history` containers against trending classification or Vue node reuse.

## [1.1.0] - 2026-12-14

### Added
- **Non-Production DEV Icon & Build Channel (`BUILD_CHANNEL=dev`)**: Automatically applies a distinct amber-gold **DEV** icon set (`assets/icons-dev/`) and `Bili-Cleaner (Dev)` manifest branding to local development builds (`--mode development`), `npm run build:test:*`, and non-release CI testing builds, while keeping production releases (`v*` tags / Chrome Web Store uploads) strictly on the cyan production icon with `verify-package.mjs --expected-channel` enforcement.
- **Per-Cleaner Sidebar Module Switches**: Placed compact toggle switches directly beside the **UI Cleaner**, **Content Cleaner**, and **Video Cleaner** sidebar menu group titles; disabling a cleaner module disables its group's menu items, redirects off disabled tabs cleanly, and immediately pauses and restores that module's runtime effects on Bilibili without reload.
- **Search Popover Trending Cleaner (`cleanerHideSearchTrending`)**: Removes the trending hot-search section (`.trending` / `.trendings-double` / `.trendings-col` / `.hot-search`) inside Bilibili search bar popovers (`.search-panel`) while preserving search history and live autocomplete suggestions, and cleanly collapses empty search popovers with restored input border radius.
- **Locked Feature Inventory (`FEATURES.md`)**: Documented all Bili-Cleaner features in [FEATURES.md](FEATURES.md), governed by a strict modify-only-on-command lock rule.
- **Inline Creator Space Video Filters**: Replaces the `More Filters` toggle button on creator upload pages (`space.bilibili.com/<uid>/upload/video`) with inline filter pills to the right of sort tabs, separated by a vertical divider.
- **Per-Creator Charge-Only Video & Selector Filter (Blocklist / Allowlist + Popup Quick Editor)**: Lets users hide charge-only ("powered-only") video cards and the Space charge-only filter pill per creator in either **Blocklist** or **Allowlist** mode, with live list editing in both **Options → Attribute Rules** and the extension toolbar **Quick Popover** (`ChargingFilterBox`).

### Changed
- **Rspack Build Pipeline**: Migrated extension bundling from a 5-file manual Webpack configuration to a concise single-file **Rspack** configuration (`rspack.config.mjs`) with built-in Rust `builtin:swc-loader`, `CopyRspackPlugin`, `?raw` CSS imports, `TsCheckerRspackPlugin`, and external MV2 `document.js` injection (`chrome.runtime.getURL`).
- **User-Faced Options Redesign**: Cardified each sidebar menu group (`UI Cleaner`, `Content Cleaner`, `Video Cleaner`, `Settings`) into concentric elevated cards with active-group rim highlights and quieted disabled states; split **UI Cleaner** into dedicated **Title Bar Icons** (`#ui-header`), **Main Page** (`#ui-main`), **Video Page** (`#ui-video`), **Dynamic Page** (`#ui-dynamic`), and **Creator Space** (`#ui-space`) views; moved **Player & Popup** (`#skip-controls`) skipper controls into the **Video Cleaner** group; restored horizontal group tabs (`Common`, `Comments`, `Dynamic Posts`, `Video Titles`, `Uploaders`) inside **Content Cleaner → Text Rules** (`#text-rules`); and removed the settings search box and native browser Extensions toggler guide banners from Options and Popup.
- **Merged Text Rules & Dedicated Attribute Rules Pages**: Split **Content Cleaner** into **Text Rules** (`#text-rules`, merging each text filter toggle directly with its inline keyword/regex editor + **Common Rules**, and removing the live rule tester input boxes) and **Attribute Rules** (`#attribute-rules`, grouping Charge-Only Videos by Creator and Short Videos by Duration).

### Fixed
- **Prevent `TypeError` Reading `color` on Skip Notices (`SkipNoticeComponent` & `categoryColors`)**: Guarded `barTypes[category]` color lookups with default/fallback colors in `SkipNoticeComponent`, `setCategoryColorCSSVariables`, and `CategorySkipOptionsComponent`, and hardened `decodeBarColors` so `null` slots in synced storage never delete built-in default category colors.
- **Active Reversible Search Bar Placeholder & Hot-Search ("Trending") Cleaners**: Upgraded both cleaners to combined CSS + synchronous reversible DOM enforcement across white-bg-bar/menu-center headers, homepage, video watch pages, dynamic/history/watchlater pages, open shadow roots, and `search.bilibili.com` (`.search-input-wrap input.search-input-el`), initializing UI Cleaner before skipper bootstrap with `DOMContentLoaded`/`load` recovery, applying reversible inline `display: none !important` to `.trending`/empty `.search-panel.nav-search-panel`, restoring both `#nav-searchform.is-focus` border radius and bottom border when collapsed, reacting synchronously to placeholder/popover mutations and async focus updates, and preserving Creator Space's inner search tip.
- **Zero Blank Grid Gaps When Hiding Video Cards**: Added `div.items__item`, `div.video-list__item`, automatic single-card grid wrapper promotion (`resolveCardHideTarget`), and `:has(> [data-bc-filtered="on"])` CSS collapse rules so hiding charge-only or filtered video cards across Space Home, Space Upload, Space Lists, and Homepage never leaves empty white grid cells.
- **Reliable Space Upload Charge-Only Filter Suppression**: Expanded Space type-filter detection (matching both charge icons and localized charge labels) and directly hide `.video-type-filter` and `.video-type-filter-switcher` when hiding charge-only videos leaves `<= 1` remaining filter option.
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
