/* Architectural Studio Design System — Shadow-DOM styles for Right-Sidebar Video Fragment Panel */

export const VIDEO_FRAGMENT_PANEL_STYLES = /* css */ `
:host {
    display: block;
    width: 100%;
    margin: 0 0 12px 0;
    box-sizing: border-box;
    font-family:
        "SF Pro Display",
        "SF Pro Text",
        -apple-system,
        BlinkMacSystemFont,
        "Inter",
        "Segoe UI",
        Roboto,
        "PingFang TC",
        "Noto Sans TC",
        "Microsoft JhengHei",
        sans-serif;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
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
    --vfp-surface: #181a20;
    --vfp-surface-top: #1c1f27;
    --vfp-surface-elevated: #222630;
    --vfp-surface-recessed: #111318;
    --vfp-surface-hover: rgba(255, 255, 255, 0.075);
    --vfp-ink: #f5f5f7;
    --vfp-ink-secondary: #98989f;
    --vfp-ink-muted: #6e6e76;
    --vfp-border: rgba(255, 255, 255, 0.09);
    --vfp-border-strong: rgba(255, 255, 255, 0.16);
    --vfp-hairline: rgba(255, 255, 255, 0.07);
    --vfp-specular: inset 0 1px 0 rgba(255, 255, 255, 0.065);
    --vfp-shadow: 0 1px 2px rgba(0, 0, 0, 0.45), 0 10px 24px -14px rgba(0, 0, 0, 0.65);
    --vfp-accent: #009ce0;
    --vfp-accent-top: #1ab0f0;
    --vfp-accent-soft: rgba(14, 165, 233, 0.14);
    --vfp-accent-ink: #38bdf8;
    --vfp-ok: #30d158;
    --vfp-warn: #ffb340;
    --vfp-danger: #ff453a;
    --vfp-danger-top: #ff5b52;
    --vfp-danger-soft: rgba(255, 69, 58, 0.14);
    --vfp-kbd-bg: rgba(255, 255, 255, 0.1);
    --vfp-kbd-border: rgba(255, 255, 255, 0.16);
    --vfp-mono: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bc-vfp-root[data-theme="light"] {
    --vfp-scheme: light;
    --vfp-surface: #ffffff;
    --vfp-surface-top: #ffffff;
    --vfp-surface-elevated: #f8f9fb;
    --vfp-surface-recessed: #f2f4f7;
    --vfp-surface-hover: rgba(15, 23, 42, 0.055);
    --vfp-ink: #18191c;
    --vfp-ink-secondary: #61666d;
    --vfp-ink-muted: #868b93;
    --vfp-border: rgba(15, 23, 42, 0.09);
    --vfp-border-strong: rgba(15, 23, 42, 0.16);
    --vfp-hairline: rgba(15, 23, 42, 0.07);
    --vfp-specular: inset 0 1px 0 rgba(255, 255, 255, 0.96);
    --vfp-shadow: 0 1px 2px rgba(15, 23, 42, 0.045), 0 8px 20px -12px rgba(15, 23, 42, 0.1);
    --vfp-accent: #0084c7;
    --vfp-accent-top: #149be0;
    --vfp-accent-soft: rgba(0, 132, 199, 0.1);
    --vfp-accent-ink: #0284c7;
    --vfp-ok: #248a3d;
    --vfp-warn: #c97a00;
    --vfp-danger: #d70015;
    --vfp-danger-top: #e82135;
    --vfp-danger-soft: rgba(215, 0, 21, 0.09);
    --vfp-kbd-bg: rgba(15, 23, 42, 0.07);
    --vfp-kbd-border: rgba(15, 23, 42, 0.12);
    --vfp-mono: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bc-vfp-root {
    color-scheme: var(--vfp-scheme);
    color: var(--vfp-ink);
    font-size: 12.5px;
    font-feature-settings: "cv02", "cv03", "cv04", "cv11";
}

.bc-vfp-card {
    border-radius: 12px;
    background: linear-gradient(180deg, var(--vfp-surface-top) 0%, var(--vfp-surface) 100%);
    border: 1px solid var(--vfp-border);
    box-shadow: var(--vfp-specular), var(--vfp-shadow);
    overflow: hidden;
    transition: border-color 0.16s ease;
}

/* Header */
.bc-vfp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 11px;
    min-height: 40px;
}

.bc-vfp-brand {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 auto;
}

.bc-vfp-logo {
    display: block;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    flex-shrink: 0;
}

.bc-vfp-title {
    margin: 0;
    font-size: 13px;
    font-weight: 650;
    letter-spacing: -0.015em;
    color: var(--vfp-ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.bc-vfp-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--vfp-surface-recessed);
    border: 1px solid var(--vfp-border);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-secondary);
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
    gap: 4px;
    flex-shrink: 0;
}

.bc-vfp-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--vfp-ink-secondary);
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
}

.bc-vfp-icon-btn:hover {
    background: var(--vfp-surface-hover);
    border-color: var(--vfp-border);
    color: var(--vfp-ink);
}

.bc-vfp-icon-btn:active {
    transform: scale(0.95);
}

.bc-vfp-icon-btn.is-active {
    background: var(--vfp-accent-soft);
    border-color: var(--vfp-border-strong);
    color: var(--vfp-accent-ink);
}

.bc-vfp-icon-btn.is-danger:hover {
    background: var(--vfp-danger-soft);
    color: var(--vfp-danger);
}

.bc-vfp-icon-btn:focus-visible,
.bc-vfp-btn:focus-visible,
.bc-vfp-tab:focus-visible,
.bc-vfp-highlight-btn:focus-visible,
.bc-vfp-chapter-item:focus-visible,
.bc-vfp-seg-head:focus-visible {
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
    padding: 0 11px 10px;
}

/* Live capture bar */
.bc-vfp-recording-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 8px;
    background: var(--vfp-danger-soft);
    border: 1px solid var(--vfp-border);
    font-size: 11.5px;
    font-weight: 600;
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
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-danger);
}

.bc-vfp-recording-right {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex-shrink: 0;
}

/* Primary action buttons row */
.bc-vfp-actions {
    display: flex;
    align-items: center;
    gap: 6px;
}

.bc-vfp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 32px;
    padding: 0 11px;
    border-radius: 8px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-recessed);
    color: var(--vfp-ink);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.006em;
    white-space: nowrap;
    min-width: 0;
    transition: background-color 0.14s ease, border-color 0.14s ease, filter 0.14s ease, transform 0.12s ease;
}

.bc-vfp-btn:hover {
    background: var(--vfp-surface-elevated);
    border-color: var(--vfp-border-strong);
}

.bc-vfp-btn:active {
    transform: scale(0.98);
}

.bc-vfp-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
    transform: none;
}

.bc-vfp-btn-grow {
    flex: 1 1 auto;
}

.bc-vfp-btn-fixed {
    flex-shrink: 0;
}

.bc-vfp-btn-primary {
    border-color: transparent;
    background: linear-gradient(180deg, var(--vfp-accent-top) 0%, var(--vfp-accent) 100%);
    color: #ffffff;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(0, 0, 0, 0.14);
}

.bc-vfp-btn-primary:hover {
    background: linear-gradient(180deg, var(--vfp-accent-top) 0%, var(--vfp-accent) 100%);
    border-color: transparent;
    filter: brightness(1.06);
}

.bc-vfp-btn-danger {
    border-color: transparent;
    background: linear-gradient(180deg, var(--vfp-danger-top) 0%, var(--vfp-danger) 100%);
    color: #ffffff;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 1px 2px rgba(0, 0, 0, 0.14);
}

.bc-vfp-btn-danger:hover {
    background: linear-gradient(180deg, var(--vfp-danger-top) 0%, var(--vfp-danger) 100%);
    border-color: transparent;
    filter: brightness(1.06);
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
    font-size: 10.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
}

.bc-vfp-btn-primary .bc-vfp-btn-count,
.bc-vfp-btn-danger .bc-vfp-btn-count {
    background: rgba(255, 255, 255, 0.2);
    color: #ffffff;
}

.bc-vfp-btn-square {
    width: 32px;
    padding: 0;
    flex-shrink: 0;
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
    font-weight: 600;
    line-height: 1.3;
    flex-shrink: 0;
}

.bc-vfp-btn-primary .bc-vfp-kbd,
.bc-vfp-btn-danger .bc-vfp-kbd {
    background: rgba(255, 255, 255, 0.18);
    border-color: rgba(255, 255, 255, 0.24);
    color: #ffffff;
}

/* Inline clear confirmation strip */
.bc-vfp-confirm {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    border-radius: 8px;
    background: var(--vfp-surface-recessed);
    border: 1px solid var(--vfp-border);
    font-size: 11.5px;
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
    border-radius: 6px;
}

/* Highlight quick-jump button */
.bc-vfp-highlight-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface-recessed);
    color: var(--vfp-ink);
    text-align: left;
    transition: background-color 0.14s ease, border-color 0.14s ease;
}

.bc-vfp-highlight-btn:hover {
    background: var(--vfp-surface-elevated);
    border-color: var(--vfp-border-strong);
}

.bc-vfp-highlight-left {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    font-size: 12px;
    font-weight: 600;
}

.bc-vfp-highlight-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.bc-vfp-time-chip {
    font-family: var(--vfp-mono);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-secondary);
}

/* Segmented drawer strip */
.bc-vfp-drawer-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-top: 7px;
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
    padding: 0 9px;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--vfp-ink-secondary);
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.bc-vfp-tab:hover {
    background: var(--vfp-surface-hover);
    color: var(--vfp-ink);
}

.bc-vfp-tab.is-active {
    background: var(--vfp-surface-recessed);
    border-color: var(--vfp-border-strong);
    color: var(--vfp-ink);
}

.bc-vfp-tab-count {
    font-size: 10.5px;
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

/* Recessed drawer body */
.bc-vfp-drawer {
    padding: 9px 11px 11px;
    border-top: 1px solid var(--vfp-hairline);
    background: var(--vfp-surface-recessed);
}

.bc-vfp-empty {
    padding: 6px 2px;
    font-size: 11.5px;
    color: var(--vfp-ink-secondary);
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
    width: 5px;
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
    border-radius: 8px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    overflow: hidden;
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
    padding: 6px 9px;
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
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bc-vfp-seg-range {
    font-family: var(--vfp-mono);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-secondary);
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
    font-size: 11px;
    color: var(--vfp-ink-secondary);
    margin: 0 0 7px;
    line-height: 1.38;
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
    padding: 7px 9px;
    border-radius: 8px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    color: var(--vfp-ink);
    text-align: left;
    transition: background-color 0.14s ease, border-color 0.14s ease;
}

.bc-vfp-chapter-item:hover {
    background: var(--vfp-surface-elevated);
    border-color: var(--vfp-border-strong);
}

.bc-vfp-chapter-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1 1 auto;
    gap: 2px;
}

.bc-vfp-chapter-title {
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.bc-vfp-chapter-time {
    font-family: var(--vfp-mono);
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
    color: var(--vfp-ink-secondary);
}

.bc-vfp-chapter-badge {
    flex: 0 0 auto;
    font-size: 10.5px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 999px;
    background: linear-gradient(180deg, var(--vfp-accent-top) 0%, var(--vfp-accent) 100%);
    color: #ffffff;
    white-space: nowrap;
}

.bc-vfp-chapter-item.is-marked .bc-vfp-chapter-badge {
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
    border-radius: 8px;
    border: 1px solid var(--vfp-border);
    background: var(--vfp-surface);
    color: var(--vfp-ink);
    font-family: var(--vfp-mono);
    font-size: 11px;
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

@media (prefers-reduced-motion: reduce) {
    .bc-vfp-spin {
        animation: none;
    }
    * {
        transition-duration: 0.01ms !important;
    }
}
`;
