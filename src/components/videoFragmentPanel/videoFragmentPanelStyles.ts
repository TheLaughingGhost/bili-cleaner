/* Bilibili Built-in Sidebar Style — Shadow-DOM styles for Right-Sidebar Video Fragment Panel */

export const VIDEO_FRAGMENT_PANEL_STYLES = /* css */ `
:host {
    display: block;
    width: 100%;
    margin: 0 0 18px 0 !important;
    box-sizing: border-box;
    pointer-events: auto !important;
    font-family:
        "PingFang SC",
        "PingFang TC",
        -apple-system,
        BlinkMacSystemFont,
        "Helvetica Neue",
        Helvetica,
        Arial,
        "Microsoft JhengHei",
        sans-serif;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
}

*,
*::before,
*::after {
    box-sizing: border-box;
}

button,
textarea {
    font: inherit;
    margin: 0;
}

button {
    cursor: pointer;
}

.bc-vfp-root[data-theme="dark"] {
    --vfp-scheme: dark;
    --vfp-surface: #24262a;
    --vfp-surface-elevated: #1c1e22;
    --vfp-surface-recessed: #1e2024;
    --vfp-surface-hover: rgba(255, 255, 255, 0.08);
    --vfp-ink: #e7e9ec;
    --vfp-ink-secondary: #a2a7ae;
    --vfp-ink-muted: #757a82;
    --vfp-border: rgba(255, 255, 255, 0.1);
    --vfp-border-strong: rgba(255, 255, 255, 0.18);
    --vfp-hairline: rgba(255, 255, 255, 0.08);
    --vfp-accent: #00aeec;
    --vfp-accent-hover: #00b8f6;
    --vfp-accent-soft: rgba(0, 174, 236, 0.15);
    --vfp-accent-ink: #23ade5;
    --vfp-ok: #2ac864;
    --vfp-warn: #ffb027;
    --vfp-danger: #f85a54;
    --vfp-danger-hover: #ff6b66;
    --vfp-danger-soft: rgba(248, 90, 84, 0.14);
    --vfp-kbd-bg: rgba(255, 255, 255, 0.09);
    --vfp-kbd-border: rgba(255, 255, 255, 0.14);
    --vfp-mono: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bc-vfp-root[data-theme="light"] {
    --vfp-scheme: light;
    --vfp-surface: #f1f2f3;
    --vfp-surface-elevated: #ffffff;
    --vfp-surface-recessed: #f1f2f3;
    --vfp-surface-hover: #e3e5e7;
    --vfp-ink: #18191c;
    --vfp-ink-secondary: #61666d;
    --vfp-ink-muted: #9499a0;
    --vfp-border: #e3e5e7;
    --vfp-border-strong: #c9ccd0;
    --vfp-hairline: #e3e5e7;
    --vfp-accent: #00aeec;
    --vfp-accent-hover: #00b8f6;
    --vfp-accent-soft: rgba(0, 174, 236, 0.1);
    --vfp-accent-ink: #00aeec;
    --vfp-ok: #2ac864;
    --vfp-warn: #f0a020;
    --vfp-danger: #f85a54;
    --vfp-danger-hover: #ff6b66;
    --vfp-danger-soft: rgba(248, 90, 84, 0.1);
    --vfp-kbd-bg: rgba(24, 25, 28, 0.06);
    --vfp-kbd-border: rgba(24, 25, 28, 0.11);
    --vfp-mono: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bc-vfp-root {
    color-scheme: var(--vfp-scheme);
    color: var(--vfp-ink);
    font-size: 13px;
}

/* Native Bilibili sidebar card (.video-pod / #danmukuBox) — flat 6px filled block, no drop shadow */
.bc-vfp-card {
    border-radius: 6px;
    background: var(--vfp-surface);
    border: none;
    box-shadow: none;
    overflow: visible;
}

/* Header — exact 44px bar height and 15px title matching Bilibili's builtin sidebar headers */
.bc-vfp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 14px;
    min-height: 44px;
}

.bc-vfp-brand {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 auto;
}

.bc-vfp-title {
    margin: 0;
    font-size: 15px;
    font-weight: 500;
    color: var(--vfp-ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.bc-vfp-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--vfp-surface-elevated);
    font-size: 12px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
    white-space: nowrap;
    flex-shrink: 0;
}

.bc-vfp-status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--vfp-ink-muted);
    flex-shrink: 0;
}

.bc-vfp-status-dot.is-ok {
    background: var(--vfp-ok);
}

.bc-vfp-status-dot.is-loading {
    background: var(--vfp-warn);
}

.bc-vfp-status-dot.is-error {
    background: var(--vfp-danger);
}

.bc-vfp-header-tools {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
}

.bc-vfp-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 4px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--vfp-ink-secondary);
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-icon-btn:hover {
    background: var(--vfp-surface-hover);
    color: var(--vfp-ink);
}

.bc-vfp-icon-btn.is-active {
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
}

.bc-vfp-icon-btn.is-danger:hover {
    background: var(--vfp-danger-soft);
    color: var(--vfp-danger);
}

.bc-vfp-icon-btn.is-delete {
    color: var(--vfp-danger);
    background: var(--vfp-danger-soft);
}

.bc-vfp-icon-btn.is-delete:hover {
    border-color: var(--vfp-danger);
    background: var(--vfp-danger);
    color: #ffffff;
}

.bc-vfp-icon-btn.is-preview {
    color: var(--vfp-accent-ink);
    background: var(--vfp-accent-soft);
    border-color: rgba(0, 174, 236, 0.28);
}

.bc-vfp-icon-btn.is-preview:hover:not(:disabled),
.bc-vfp-icon-btn.is-preview.is-active {
    border-color: var(--vfp-accent);
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-icon-btn.is-preview.is-active:hover:not(:disabled) {
    background: var(--vfp-accent-hover);
    color: #ffffff;
}

.bc-vfp-icon-btn:disabled {
    opacity: 0.38;
    cursor: not-allowed;
}

.bc-vfp-icon-btn:focus-visible,
.bc-vfp-btn:focus-visible,
.bc-vfp-tab:focus-visible,
.bc-vfp-highlight-btn:focus-visible,
.bc-vfp-chapter-item:focus-visible,
.bc-vfp-seg-head:focus-visible,
.bc-vfp-bound-text-btn:focus-visible,
.bc-vfp-frame-icon-btn:focus-visible {
    outline: 2px solid var(--vfp-accent);
    outline-offset: 1px;
}

.bc-vfp-spin {
    animation: bc-vfp-rotate 0.8s linear infinite;
}

@keyframes bc-vfp-rotate {
    from {
        transform: rotate(0deg);
    }
    to {
        transform: rotate(360deg);
    }
}

/* Body */
.bc-vfp-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 14px 12px;
}

/* Live capture bar */
.bc-vfp-recording-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--vfp-danger-soft);
    font-size: 12px;
    font-weight: 500;
    color: var(--vfp-ink);
}

.bc-vfp-recording-meta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.bc-vfp-recording-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--vfp-danger);
    flex-shrink: 0;
}

.bc-vfp-recording-time {
    font-family: var(--vfp-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-danger);
}

.bc-vfp-recording-right {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex-shrink: 0;
}

/* Primary action buttons row — matches Bilibili's flat #00AEEC + white pill controls */
.bc-vfp-actions {
    display: flex;
    align-items: center;
    gap: 6px;
}

.bc-vfp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 30px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-elevated);
    color: var(--vfp-ink);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    min-width: 0;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-btn:hover {
    border-color: var(--vfp-accent);
    color: var(--vfp-accent-ink);
}

.bc-vfp-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.bc-vfp-btn-grow {
    flex: 1 1 auto;
}

.bc-vfp-btn-fixed {
    flex-shrink: 0;
}

.bc-vfp-btn-primary {
    border-color: transparent;
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-btn-primary:hover {
    border-color: transparent;
    background: var(--vfp-accent-hover);
    color: #ffffff;
}

.bc-vfp-btn-danger {
    border-color: transparent;
    background: var(--vfp-danger);
    color: #ffffff;
}

.bc-vfp-btn-danger:hover {
    border-color: transparent;
    background: var(--vfp-danger-hover);
    color: #ffffff;
}

.bc-vfp-btn-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bc-vfp-btn-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 17px;
    height: 17px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
}

.bc-vfp-btn-primary .bc-vfp-btn-count,
.bc-vfp-btn-danger .bc-vfp-btn-count {
    background: rgba(255, 255, 255, 0.22);
    color: #ffffff;
}

.bc-vfp-btn-square {
    width: 30px;
    padding: 0;
    flex-shrink: 0;
}

.bc-vfp-btn-square.is-delete {
    border-color: rgba(248, 90, 84, 0.34);
    background: var(--vfp-danger-soft);
    color: var(--vfp-danger);
}

.bc-vfp-btn-square.is-delete:hover {
    border-color: var(--vfp-danger);
    background: var(--vfp-danger);
    color: #ffffff;
}

.bc-vfp-kbd {
    display: inline-flex;
    align-items: center;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--vfp-kbd-bg);
    border: 1px solid var(--vfp-kbd-border);
    font-family: var(--vfp-mono);
    font-size: 10px;
    font-weight: 500;
    line-height: 1.3;
    flex-shrink: 0;
}

.bc-vfp-btn-primary .bc-vfp-kbd,
.bc-vfp-btn-danger .bc-vfp-kbd {
    background: rgba(255, 255, 255, 0.18);
    border-color: rgba(255, 255, 255, 0.26);
    color: #ffffff;
}

/* Inline clear confirmation strip */
.bc-vfp-confirm {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 6px;
    background: var(--vfp-surface-elevated);
    border: 1px solid var(--vfp-border);
    font-size: 12px;
    color: var(--vfp-ink-secondary);
}

.bc-vfp-confirm-actions {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
}

.bc-vfp-btn-sm {
    height: 24px;
    padding: 0 9px;
    font-size: 11px;
    border-radius: 4px;
}

/* Highlight quick-jump button */
.bc-vfp-highlight-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: var(--vfp-surface-elevated);
    color: var(--vfp-ink);
    text-align: left;
    transition: border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-highlight-btn:hover {
    border-color: var(--vfp-accent);
    color: var(--vfp-accent-ink);
}

.bc-vfp-highlight-left {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    font-size: 12.5px;
    font-weight: 500;
}

.bc-vfp-highlight-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.bc-vfp-time-chip {
    font-family: var(--vfp-mono);
    font-size: 11.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
}

/* Segmented drawer strip */
.bc-vfp-drawer-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--vfp-hairline);
}

.bc-vfp-tabs {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex-wrap: wrap;
}

.bc-vfp-tab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--vfp-ink-secondary);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    transition: background-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-tab:hover {
    background: var(--vfp-surface-hover);
    color: var(--vfp-ink);
}

.bc-vfp-tab.is-active {
    background: var(--vfp-surface-elevated);
    color: var(--vfp-accent-ink);
}

.bc-vfp-tab-count {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
}

.bc-vfp-tab.is-active .bc-vfp-tab-count {
    color: var(--vfp-accent-ink);
}

.bc-vfp-tab-caret {
    transition: transform 0.16s ease;
}

.bc-vfp-tab.is-active .bc-vfp-tab-caret {
    transform: rotate(180deg);
}

.bc-vfp-drawer-tools {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
}

/* Integrated drawer body */
.bc-vfp-drawer {
    padding: 10px 14px 12px;
    border-top: 1px solid var(--vfp-hairline);
    background: var(--vfp-surface);
}

.bc-vfp-empty {
    padding: 6px 2px;
    font-size: 12px;
    color: var(--vfp-ink-muted);
    text-align: center;
}

/* Community segments list */
.bc-vfp-seg-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
    max-height: 224px;
    overflow-y: auto;
    padding-right: 2px;
}

.bc-vfp-seg-list::-webkit-scrollbar,
.bc-vfp-chapter-list::-webkit-scrollbar {
    width: 4px;
}

.bc-vfp-seg-list::-webkit-scrollbar-track,
.bc-vfp-chapter-list::-webkit-scrollbar-track {
    background: transparent;
}

.bc-vfp-seg-list::-webkit-scrollbar-thumb,
.bc-vfp-chapter-list::-webkit-scrollbar-thumb {
    background: var(--vfp-border-strong);
    border-radius: 999px;
}

.bc-vfp-seg-card {
    border-radius: 6px;
    border: 1px solid transparent;
    background: var(--vfp-surface-elevated);
    overflow: visible;
    transition: border-color 0.14s ease;
}

.bc-vfp-seg-card:hover {
    border-color: var(--vfp-border-strong);
}

.bc-vfp-seg-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    border: 0;
    background: transparent;
    color: var(--vfp-ink);
    text-align: left;
}

.bc-vfp-seg-head.is-active {
    color: var(--vfp-accent-ink);
}

.bc-vfp-seg-head.is-passed {
    color: var(--vfp-ink-secondary);
}

.bc-vfp-seg-label-group {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 auto;
}

.bc-vfp-cat-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
}

.bc-vfp-seg-name {
    font-size: 12.5px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bc-vfp-seg-range {
    font-family: var(--vfp-mono);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
    white-space: nowrap;
    flex-shrink: 0;
}

.bc-vfp-seg-tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    padding: 4px 8px 6px;
    border-top: 1px solid var(--vfp-hairline);
}

/* Built-in chapters list */
.bc-vfp-hint {
    font-size: 11.5px;
    color: var(--vfp-ink-muted);
    margin: 0 0 7px;
    line-height: 1.4;
}

.bc-vfp-chapter-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
    max-height: 204px;
    overflow-y: auto;
    padding-right: 2px;
}

.bc-vfp-chapter-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: var(--vfp-surface-elevated);
    color: var(--vfp-ink);
    text-align: left;
    transition: border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-chapter-item:hover {
    border-color: var(--vfp-accent);
}

.bc-vfp-chapter-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1 1 auto;
    gap: 2px;
}

.bc-vfp-chapter-title {
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.bc-vfp-chapter-time {
    font-family: var(--vfp-mono);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
}

/* Outlined Bilibili blue pill matching native sidebar subscription/action tags */
.bc-vfp-chapter-badge {
    flex: 0 0 auto;
    font-size: 11px;
    font-weight: 500;
    padding: 2px 8px;
    border-radius: 4px;
    border: 1px solid var(--vfp-accent);
    background: transparent;
    color: var(--vfp-accent-ink);
    white-space: nowrap;
}

.bc-vfp-chapter-item:hover .bc-vfp-chapter-badge {
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-chapter-item.is-marked .bc-vfp-chapter-badge {
    border-color: transparent;
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
}

/* Import drawer */
.bc-vfp-import-box {
    display: flex;
    flex-direction: column;
    gap: 7px;
}

.bc-vfp-textarea {
    width: 100%;
    min-height: 72px;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-elevated);
    color: var(--vfp-ink);
    font-family: var(--vfp-mono);
    font-size: 11.5px;
    resize: vertical;
}

.bc-vfp-textarea:focus {
    outline: none;
    border-color: var(--vfp-accent);
}

.bc-vfp-import-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
}

/* Full-video segment banner (replaces legacy CategoryPill) */
.bc-vfp-full-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 6px;
    background: var(--vfp-surface-elevated);
    border: 1px solid var(--vfp-border);
}

.bc-vfp-full-banner-info {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex: 1 1 auto;
}

.bc-vfp-full-banner-tag {
    font-size: 10.5px;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
    white-space: nowrap;
    flex-shrink: 0;
}

.bc-vfp-full-banner-name {
    font-size: 12px;
    font-weight: 500;
    color: var(--vfp-ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bc-vfp-full-banner-votes {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
}

/* Drafts / Submit drawer */
.bc-vfp-draft-toolbar {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    margin-bottom: 6px;
}

.bc-vfp-draft-tools {
    display: inline-flex;
    align-items: center;
    gap: 2px;
}

.bc-vfp-draft-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 360px;
    overflow-y: auto;
    padding-right: 2px;
}

.bc-vfp-draft-list::-webkit-scrollbar {
    width: 4px;
}

.bc-vfp-draft-list::-webkit-scrollbar-track {
    background: transparent;
}

.bc-vfp-draft-list::-webkit-scrollbar-thumb {
    background: var(--vfp-border-strong);
    border-radius: 999px;
}

.bc-vfp-draft-card {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 6px;
    border-radius: 6px;
    background: var(--vfp-surface-elevated);
    border: 1px solid var(--vfp-border);
    transition: border-color 0.14s ease;
}

.bc-vfp-draft-card.is-invalid {
    border-color: var(--vfp-warn);
}

.bc-vfp-draft-card.is-previewing {
    border-color: var(--vfp-accent);
}

.bc-vfp-draft-top {
    display: flex;
    align-items: center;
    gap: 5px;
}

.bc-vfp-select {
    flex: 1 1 auto;
    min-width: 0;
    height: 26px;
    padding: 0 7px;
    border-radius: 5px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    color: var(--vfp-ink);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
}

.bc-vfp-select:focus {
    outline: none;
    border-color: var(--vfp-accent);
}

.bc-vfp-select option.is-locked {
    color: #d97706;
}

/* Action type segmented pills */
.bc-vfp-action-pills {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex-wrap: nowrap;
}

.bc-vfp-action-pill {
    flex: 1 1 0;
    min-width: 0;
    height: 23px;
    padding: 0 7px;
    border-radius: 4px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    color: var(--vfp-ink-secondary);
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-action-pill:hover {
    border-color: var(--vfp-accent);
    color: var(--vfp-ink);
}

.bc-vfp-action-pill.is-active {
    border-color: var(--vfp-accent);
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
    font-weight: 600;
}

/* Squashed one-line Start / End boundary picker grid */
.bc-vfp-bound-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
    min-width: 0;
}

.bc-vfp-bound-grid.is-single {
    grid-template-columns: 1fr;
}

.bc-vfp-bound-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 4px;
    border-radius: 5px;
    background: var(--vfp-surface);
    border: 1px solid var(--vfp-hairline);
}

.bc-vfp-bound-head {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 3px;
    min-width: 0;
}

.bc-vfp-bound-label {
    grid-column: 2;
    justify-self: center;
    min-width: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--vfp-ink-secondary);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.bc-vfp-bound-text-btn {
    height: 20px;
    padding: 0 5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-elevated);
    color: var(--vfp-ink-secondary);
    font-size: 10px;
    font-weight: 500;
    white-space: nowrap;
    transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.bc-vfp-bound-text-btn.is-start {
    grid-column: 1;
    justify-self: start;
}

.bc-vfp-bound-text-btn.is-end {
    grid-column: 3;
    justify-self: end;
}

.bc-vfp-bound-text-btn:hover {
    border-color: var(--vfp-accent);
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
}

.bc-vfp-bound-pending-btn {
    flex: 1 1 auto;
    width: 100%;
    min-height: 24px;
    height: 24px;
    padding: 0 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: center;
}

.bc-vfp-time-editor {
    display: flex;
    align-items: stretch;
    gap: 0;
    min-width: 0;
    overflow: visible;
    border-radius: 4px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-elevated);
    transition: border-color 0.12s ease;
}

.bc-vfp-time-editor:focus-within {
    border-color: var(--vfp-accent);
}

.bc-vfp-frame-icon-btn {
    flex: 0 0 18px;
    width: 18px;
    height: 22px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0;
    border: 0;
    background: transparent;
    color: var(--vfp-ink-secondary);
    user-select: none;
    touch-action: manipulation;
    transition: background-color 0.12s ease, color 0.12s ease;
}

.bc-vfp-frame-icon-btn.is-left {
    border-right: 1px solid var(--vfp-hairline);
}

.bc-vfp-frame-icon-btn.is-right {
    border-left: 1px solid var(--vfp-hairline);
}

.bc-vfp-frame-icon-btn.is-left.is-outer {
    border-radius: 3px 0 0 3px;
}

.bc-vfp-frame-icon-btn.is-right.is-outer {
    border-radius: 0 3px 3px 0;
}

.bc-vfp-frame-icon-btn:hover {
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
}

.bc-vfp-frame-icon-btn:active,
.bc-vfp-frame-icon-btn.is-holding {
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-frame-icon-btn.is-holding:hover::after,
.bc-vfp-frame-icon-btn.is-holding:focus-visible::after {
    display: none;
}

.bc-vfp-time-input {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    height: 22px;
    padding: 0 2px;
    border-radius: 0;
    border: 0;
    background: transparent;
    color: var(--vfp-ink);
    font-family: var(--vfp-mono);
    font-size: 10.5px;
    font-weight: 500;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    text-align: center;
}

.bc-vfp-time-input:focus {
    outline: none;
}

.bc-vfp-bound-grid.is-single .bc-vfp-frame-icon-btn {
    flex: 0 0 24px;
    width: 24px;
    height: 24px;
}

.bc-vfp-bound-grid.is-single .bc-vfp-time-input {
    height: 24px;
    font-size: 11px;
    letter-spacing: 0;
}

/* Standalone ±3s Preview controls & live indicator */
.bc-vfp-preview-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    flex-shrink: 0;
    height: 23px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--vfp-accent);
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-preview-btn:hover {
    border-color: var(--vfp-accent);
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-preview-btn.is-active {
    border-color: transparent;
    background: var(--vfp-accent);
    color: #ffffff;
}

.bc-vfp-preview-btn.is-active:hover {
    background: var(--vfp-accent-hover);
    color: #ffffff;
}

.bc-vfp-preview-live {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 5px;
    background: var(--vfp-surface);
    border: 1px solid var(--vfp-hairline);
}

.bc-vfp-preview-live-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 11px;
}

.bc-vfp-phase-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 600;
    background: var(--vfp-accent-soft);
    color: var(--vfp-accent-ink);
}

.bc-vfp-phase-badge.is-inside {
    background: var(--vfp-danger-soft);
    color: var(--vfp-danger);
}

.bc-vfp-preview-live-time {
    font-family: var(--vfp-mono);
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-muted);
}

.bc-vfp-preview-track {
    position: relative;
    height: 4px;
    border-radius: 999px;
    background: var(--vfp-border);
    overflow: hidden;
}

.bc-vfp-preview-seg-band {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 999px;
    opacity: 0.78;
}

.bc-vfp-preview-playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 3px;
    border-radius: 999px;
    background: var(--vfp-ink);
    transform: translateX(-50%);
}

/* Segment-level standalone preview chip inside Segments drawer */
.bc-vfp-seg-preview-wrap {
    padding: 0 8px 7px;
}

/* Drafts options, validation, inline username & submit footer */
.bc-vfp-checkbox-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    font-size: 11.5px;
    color: var(--vfp-ink-secondary);
    cursor: pointer;
    user-select: none;
}

.bc-vfp-checkbox-row input {
    margin: 0;
    accent-color: var(--vfp-accent);
    cursor: pointer;
}

.bc-vfp-validation-warn {
    margin-top: 8px;
    padding: 6px 8px;
    border-radius: 5px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.36);
    font-size: 11.5px;
    color: var(--vfp-ink);
    line-height: 1.4;
}

.bc-vfp-username-box {
    margin-top: 8px;
    padding: 8px 9px;
    border-radius: 6px;
    background: var(--vfp-surface-elevated);
    border: 1px solid var(--vfp-accent);
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.bc-vfp-username-label {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--vfp-ink);
}

.bc-vfp-username-input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border-radius: 5px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    color: var(--vfp-ink);
    font: inherit;
    font-size: 12px;
}

.bc-vfp-username-input:focus {
    outline: none;
    border-color: var(--vfp-accent);
}

.bc-vfp-username-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
}

.bc-vfp-draft-footer {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 9px;
}

/* Instant crisp hover/focus tips text for icon-only & compact buttons */
[data-bc-tip] {
    position: relative;
}

@keyframes bc-vfp-tip-in {
    from {
        opacity: 0;
    }
    to {
        opacity: 1;
    }
}

[data-bc-tip]:hover::after,
[data-bc-tip]:focus-visible::after {
    content: attr(data-bc-tip);
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    max-width: 220px;
    padding: 4px 7px;
    border-radius: 5px;
    background: #18191c;
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-family: inherit;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.35;
    letter-spacing: 0;
    white-space: normal;
    text-align: left;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
    pointer-events: none;
    z-index: 9999;
    animation: bc-vfp-tip-in 0.12s ease both;
}

.bc-vfp-root[data-theme="dark"] [data-bc-tip]:hover::after,
.bc-vfp-root[data-theme="dark"] [data-bc-tip]:focus-visible::after {
    background: #f1f2f3;
    color: #18191c;
    border-color: rgba(24, 25, 28, 0.14);
}

[data-bc-tip][data-bc-tip-pos="bottom"]:hover::after,
[data-bc-tip][data-bc-tip-pos="bottom"]:focus-visible::after {
    bottom: auto;
    top: calc(100% + 6px);
}

[data-bc-tip][data-bc-tip-align="left"]:hover::after,
[data-bc-tip][data-bc-tip-align="left"]:focus-visible::after {
    left: 0;
    right: auto;
    transform: none;
}

[data-bc-tip][data-bc-tip-align="right"]:hover::after,
[data-bc-tip][data-bc-tip-align="right"]:focus-visible::after {
    left: auto;
    right: 0;
    transform: none;
}

@media (prefers-reduced-motion: reduce) {
    .bc-vfp-spin {
        animation: none;
    }
    * {
        transition-duration: 0.01ms !important;
    }
}
`;
