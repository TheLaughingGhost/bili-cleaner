# Bili-Cleaner — Feature Specification

> **Lock Notice:** This file is the authoritative inventory of all Bili-Cleaner features. **Do not modify this file unless explicitly commanded by the project owner.**

---

## 1. UI Cleaner (Page-Scoped Interface Cleanup)

All UI Cleaner toggles are grouped by Bilibili page in Options, with switch-only activation, interactive visual preview diagrams, and instant live CSS toggling (zero page reload).

### Main Page (`#ui-main`)
- **Top Navigation Bar Icons**
  - **App Download Icon** (`cleanerHideNavApp`) — Hides the Download App icon and QR code popover (`//app.bilibili.com/`).
  - **Esports Match Icon** (`cleanerHideNavMatch`) — Hides the Esports / Match navigation icon (`//www.bilibili.com/match/home/`).
  - **Member Shop / Show Icon** (`cleanerHideNavShow`) — Hides the Member Shop / Show navigation icon (`//show.bilibili.com/platform/home.html?msource=pc_web`).
  - **Game Center Icon** (`cleanerHideNavGame`) — Hides the Game Center navigation icon (`//game.bilibili.com/platform`).
  - **Event & Promo Entry Icon** (`cleanerHideNavLocation`) — Hides seasonal campaign and event entry slots (`.loc-entry`).
  - **Search Bar Placeholder** (`cleanerHideSearchPlaceholder`) — Hides trending search placeholder text (via vendor-safe `::placeholder`, `::-webkit-input-placeholder`, `::-moz-placeholder` rules) and reversibly suppresses the native `<input title>` hover tooltip across Bilibili search boxes without affecting user-typed text.
- **Feed Ad & Promo Cards**
  - **Sponsored Feed Cards** (`cleanerHideFeedAd`) — Hides sponsored recommendation cards (`.bili-video-card__info--ad`).
  - **Paid Course Cards** (`cleanerHideFeedCheese`) — Hides paid course promo cards (`.bili-video-card__info--cheese`).
  - **Creative Ad Cards** (`cleanerHideFeedAdCreative`) — Hides creative ad cards (`.bili-video-card__info--ad-creative`).

### Player Page (`#ui-player`)
- **Watch Page Sidebar & Clutter**
  - **Sidebar Video Ads** (`cleanerHideVideoAdSmall`) — Hides small sponsored ad cards in the watch-page sidebar.
  - **Sidebar Game Ads** (`cleanerHideVideoGameSmall`) — Hides small game promotion cards in the watch-page sidebar.
  - **Resource Banners** (`cleanerHideVideoResourceList`) — Hides promotional resource banner lists.
  - **Copyright Notice Row** (`cleanerHideVideoCopyright`) — Hides the repost/copyright notice row below the player.
  - **VIP Promotion Entry** (`cleanerHideVideoVipEntry`) — Hides VIP membership promotional banners.
  - **Video Note Button** (`cleanerHideVideoNote`) — Hides the note-taking entry button below the player.
  - **Port Video Button** (`cleanerHideVideoPortButton`) — Hides the port-video button.
- **Player & Popup Controls**
  - **Show Buttons On Bilibili Player** (`hideVideoPlayerControls`, inverted) — Controls the player segment-marking toolbar, with individual per-icon visibility toggles for **Info**, **Start/Stop**, **Upload**, **Delete**, and **Skip** buttons.
  - **Show Time With Skips Removed** (`showTimeWithSkips`) — Displays remaining video duration minus skipped segments in brackets beside the player timestamp.
  - **Compact Popup** (`cleanPopup`) — Hides top header sections in the toolbar popup for a compact layout.

### Dynamic Page (`#ui-dynamic`)
- **Compact Feed Width** (`cleanerDynamicCompactWidth`) — Centers and streamlines the dynamic feed column width.
- **Trending Search Sidebar** (`cleanerDynamicHideTrending`) — Hides the trending search sidebar widget on dynamic feeds.

### Creator Space (`#ui-space`)
- **Expand "More" Video Filters Inline** (`cleanerSpaceExpandMoreFilter`) — Replaces the collapsible "More" filter toggle on creator upload pages (`space.bilibili.com/<uid>/upload/video`) with inline filter pills separated from the sort tabs by a vertical divider.

---

## 2. Content Cleaner (Text Rules & Attribute Rules)

Content Cleaner uses non-destructive Vue/React-safe hiding (`[data-bc-filtered="on"]`), hiding full grid-item wrappers (such as `div.upload-video-card`, `div.items__item`, `div.feed-card`) so filtered cards leave zero blank gaps in the layout and restore immediately when toggled off.

### Text Rules (`#text-rules`)
Merges each text-based filter toggle directly with its inline keyword / regular-expression rule editor (Add, Copy, Remove, Clear Group with confirmation):
- **Common Rules** (`cleanerCustomCommonPatterns`) — Shared rules applied across Comments, Dynamic Posts, and Video Titles.
- **Filter Comments** (`cleanerFilterComments` + `cleanerCustomCommentPatterns`) — Filters matching comments and replies inside Bilibili's Shadow DOM (`bili-comments`).
- **Filter Dynamic Feed Posts** (`cleanerFilterStatuses` + `cleanerCustomStatusPatterns`) — Filters matching posts in the dynamic feed (`div.bili-dyn-list__item`).
- **Filter Videos by Title** (`cleanerFilterVideoTitles` + `cleanerCustomVideoPatterns`) — Filters recommended and Space video cards whose titles or card tags match active rules.
- **Filter Videos by Uploader** (`cleanerFilterUploaders` + `cleanerCustomUpPatterns`) — Filters video cards from uploaders matching active rules.

### Attribute Rules (`#attribute-rules`)
Filters videos by non-text video attributes:
- **Filter Charge-Only Videos by Creator** (`cleanerHideChargingVideos`, `cleanerChargingListMode`, `cleanerChargingUpList`)
  - Supports **Blocklist** (hide only for listed creators) and **Allowlist** (hide for all creators except listed ones) modes.
  - Hides both charge-only ("powered-only") video cards and the charge-only filter option on that creator's Space upload page (automatically switching back to a non-charging tab if the charge-only option was selected).
  - Editable in both **Options → Attribute Rules** and the **Toolbar Popup Quick Editor** (`ChargingFilterBox`), supporting UID, Space URL, or uploader name entry.
- **Filter Short Videos by Duration** (`cleanerFilterShortVideos`, `cleanerMinVideoDuration`)
  - Hides videos shorter than the configured threshold (slider, numeric input, and quick presets: Off, 15s, 30s, 60s, 2m, 5m).

---

## 3. Video Cleaner (Segment Skipping & Playback Tools)

### Segment Skipping (`#behavior`)
- Automatic or manual skipping, muting, and fast-forwarding of community-submitted segments (`sponsor`, `selfpromo`, `interaction`, `intro`, `outro`, `preview`, `music_offtopic`, `poi_highlight`, `filler`, `jumpscare`, `padding`) backed by the Cloudflare Workers + D1 edge node (`https://bili-cleaner.thelaughingghost.workers.dev`).
- Color-coded progress bar overlays, chapter bar integration, and danmaku time-skip support.
- Segment submission workflow requiring a user-chosen username, supporting both manual start/end picking and **1-click built-in Bilibili video chapter/fragment marking**.
- Upvoting/downvoting and community contribution stats.

### Skipping Tips (`#skip-notices`)
- Dedicated settings panel for on-player skip notice popups: visibility toggle (`dontShowNotice`), display duration (`skipNoticeDuration`), advance skip notice (`advanceSkipNotice`), and advance notice duration (`skipNoticeDurationBefore`).

### Channel Whitelist (`#whitelist`)
- Per-uploader skip whitelist manageable from both Options and the toolbar popup (`Whitelist Channel` / `Remove from Whitelist`).

### Frame Stepping (`#player-tools`)
- Keyboard frame-by-frame stepping (`cleanerFrameStepper`, `cleanerFrameStepFps`: 24 / 30 / 60 / 120 FPS) via Comma (`,`) and Period (`.`), automatically pausing playback, ignoring editable text fields, and supporting both `<video>` and Bilibili `<bwp-video>` elements.

---

## 4. Extension Popup & Native Browser Control

- **Current Video Segments Panel** (`VideoInfo`): Shows detected segments for the active Bilibili video with voting and jump controls.
- **Quick Action Bar** (`ControlMenu`):
  - **Whitelist Channel** (shown on video pages).
  - **Manage Extension** shortcut + browser guidance hint (`chrome://extensions/?id=<id>`, `edge://extensions/?id=<id>`, or `about:addons` on Firefox) — global extension toggling uses the browser's built-in Extensions page instead of redundant in-extension global kill switches.
  - **Options** quick-open button.
- **Charge-Only Quick Editor** (`ChargingFilterBox`): Toggle charge-only filtering, switch Blocklist/Allowlist mode, 1-click toggle for the current page's creator, and expand/edit the saved creator list directly in the popup.
- **Submit Segment Box** (`SubmitBox`) & **User Stats / Username Editor** (`UserWork`) & **Footer Links** (`PopupFooter`).

---

## 5. Settings, Theming & Localization

- **Shortcuts** (`#keybinds`): Customizable keyboard shortcuts for skipping, segment marking, previewing, submitting, frame stepping, and closing notices.
- **Server & Data** (`#advanced`): Custom server address, automatic live server health probing (no manual refresh button), local cache management, and debug logging.
- **Zero-Flash Theming**: Bottom-pinned **Light / Dark / Auto** theme selector (defaults to `Auto`), synchronous pre-paint initialization (`theme-init.js` + `localStorage` hint + `prefers-color-scheme` fallback), Obsidian Studio (Dark) and Ceramic Daylight (Light) themes, uniform panel width across all 12 sidebar views, and randomized outer-padding `TheLaughingGhost` backdrop stamps.
- **Localization (`en` & `zh_TW`)**: Bottom-pinned language switcher (`Auto`, `English`, `Traditional Chinese`) with 100% key parity across Options, Popup, Welcome page, and in-page notices, strictly preserving host website `<html lang>` and font shaping on Bilibili.
- **Welcome / Onboarding Page** (`public/help/index.html`): Themed and localized post-install guide.

---

## 6. Build, Packaging & Release Channels

- **Rspack Single-File Build** (`rspack.config.mjs`): Rust-powered `builtin:swc-loader` bundling for Chrome (MV3), Edge (MV3), Firefox (MV2), and Safari (MV2), with external MV2 MAIN-world `document.js` injection.
- **Production vs Non-Production Icon Separation**: Production releases (`v*` tags / Chrome Web Store uploads) ship the cyan production icon (`public/icons/`) with zero extra dev bytes; local dev builds (`--mode development`), `npm run build:test:*`, and non-release CI testing artifacts automatically overlay the amber-gold **DEV** icon set (`assets/icons-dev/`) and `Bili-Cleaner (Dev)` manifest branding, enforced by `scripts/verify-package.mjs --expected-channel=prod|dev`.
- **Automated Verification & Publishing**: Unit tests, ESLint (with TypeScript `as` assertions banned in first-party modules), OTA regex validation, locale & CJK policy checks, package verifier, GitHub Releases, and Chrome Web Store API v2 publishing.
