import * as React from "react";

export type UiCleanerExampleKey =
    | "cleanerHideNavApp"
    | "cleanerHideNavMatch"
    | "cleanerHideNavShow"
    | "cleanerHideNavGame"
    | "cleanerHideNavLocation"
    | "cleanerHideSearchPlaceholder"
    | "cleanerHideSearchTrending"
    | "cleanerHideFeedAd"
    | "cleanerHideFeedCheese"
    | "cleanerHideFeedAdCreative"
    | "cleanerHideVideoAdSmall"
    | "cleanerHideVideoGameSmall"
    | "cleanerHideVideoResourceList"
    | "cleanerHideVideoCopyright"
    | "cleanerHideVideoVipEntry"
    | "cleanerHideVideoNote"
    | "cleanerHideVideoPortButton"
    | "cleanerDynamicCompactWidth"
    | "cleanerDynamicHideTrending"
    | "cleanerSpaceExpandMoreFilter";

interface UiCleanerExampleProps {
    settingKey: UiCleanerExampleKey;
    active: boolean;
}

/**
 * Miniature top navigation bar base shared across navbar icon previews.
 */
function NavBarFrame({
    highlightSlot,
    children,
}: {
    highlightSlot?: number;
    children?: React.ReactNode;
}): JSX.Element {
    const slots = [34, 56, 78, 100, 122];
    return (
        <>
            {/* Page canvas */}
            <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
            {/* Header bar */}
            <rect x="6" y="6" width="228" height="22" rx="7" className="bc-ex-bar" />
            <rect x="6" y="20" width="228" height="8" className="bc-ex-bar" />
            {/* Mini Bilibili TV logo */}
            <rect x="13" y="12" width="13" height="10" rx="2.5" className="bc-ex-brand" />
            <circle cx="17" cy="17" r="1.2" className="bc-ex-bar" />
            <circle cx="22" cy="17" r="1.2" className="bc-ex-bar" />
            {/* Generic nav pills */}
            {slots.map((x, idx) =>
                idx === highlightSlot ? null : (
                    <rect key={x} x={x} y="14" width="15" height="6" rx="3" className="bc-ex-muted" />
                )
            )}
            {/* Search bar */}
            <rect x="144" y="11" width="60" height="12" rx="6" className="bc-ex-input" />
            <circle cx="197" cy="17" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.2" className="bc-ex-icon-muted" />
            {/* User avatar */}
            <circle cx="218" cy="17" r="5" className="bc-ex-muted" />
            {/* Content skeleton below navbar */}
            <rect x="14" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
            <rect x="88" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
            <rect x="162" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
            {children}
        </>
    );
}

/**
 * Miniature homepage 3-card feed grid base.
 */
function FeedGridFrame({
    highlightCol,
    badgeText,
    icon,
}: {
    highlightCol: 0 | 1 | 2;
    badgeText: string;
    icon: React.ReactNode;
}): JSX.Element {
    const cols = [14, 88, 162];
    return (
        <>
            <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
            {cols.map((x, idx) => {
                const isTarget = idx === highlightCol;
                if (!isTarget) {
                    return (
                        <g key={x}>
                            <rect x={x} y="14" width="64" height="38" rx="5" className="bc-ex-skeleton" />
                            <rect x={x} y="57" width="52" height="5" rx="2.5" className="bc-ex-muted" />
                            <rect x={x} y="66" width="34" height="4" rx="2" className="bc-ex-skeleton" />
                        </g>
                    );
                }
                return (
                    <g key={x} className="bc-ex-target">
                        <rect x={x - 3} y="11" width="70" height="63" rx="6" className="bc-ex-callout" />
                        <rect x={x} y="14" width="64" height="38" rx="5" className="bc-ex-target-fill" />
                        <rect x={x + 4} y="18" width="26" height="10" rx="3" className="bc-ex-badge-bg" />
                        <text x={x + 17} y="25.5" textAnchor="middle" className="bc-ex-badge-text">
                            {badgeText}
                        </text>
                        <g transform={`translate(${x + 40}, 28)`}>{icon}</g>
                        <rect x={x} y="57" width="56" height="5" rx="2.5" className="bc-ex-target-line" />
                        <rect x={x} y="66" width="38" height="4" rx="2" className="bc-ex-target-line" opacity="0.65" />
                    </g>
                );
            })}
        </>
    );
}

/**
 * Miniature video watch page base (left player + title/actions, right sidebar).
 */
function WatchPageFrame({ children }: { children: React.ReactNode }): JSX.Element {
    return (
        <>
            <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
            {/* Video title bar */}
            <rect x="14" y="12" width="110" height="6" rx="3" className="bc-ex-muted" />
            {/* Video player area */}
            <rect x="14" y="24" width="132" height="40" rx="5" className="bc-ex-player" />
            <polygon points="76,38 76,50 87,44" className="bc-ex-play-tri" />
            {/* Action bar under player */}
            <circle cx="22" cy="71" r="3" className="bc-ex-muted" />
            <circle cx="34" cy="71" r="3" className="bc-ex-muted" />
            <circle cx="46" cy="71" r="3" className="bc-ex-muted" />
            <circle cx="58" cy="71" r="3" className="bc-ex-muted" />
            {/* Right sidebar skeleton */}
            <rect x="156" y="42" width="70" height="13" rx="3" className="bc-ex-skeleton" />
            <rect x="156" y="59" width="70" height="13" rx="3" className="bc-ex-skeleton" />
            {children}
        </>
    );
}

function renderDiagram(settingKey: UiCleanerExampleKey): JSX.Element {
    switch (settingKey) {
        case "cleanerHideNavApp":
            return (
                <NavBarFrame highlightSlot={4}>
                    <g className="bc-ex-target">
                        <rect x="112" y="9" width="28" height="60" rx="5" className="bc-ex-callout" />
                        {/* Phone icon in navbar */}
                        <rect x="122" y="12" width="8" height="11" rx="1.6" className="bc-ex-target-fill" />
                        <circle cx="126" cy="20.5" r="0.9" className="bc-ex-bar" />
                        {/* QR popover below */}
                        <rect x="115" y="29" width="22" height="36" rx="4" className="bc-ex-target-fill" />
                        <rect x="119" y="34" width="14" height="14" rx="1.5" className="bc-ex-bar" />
                        <rect x="121" y="36" width="4" height="4" className="bc-ex-target-line" />
                        <rect x="127" y="36" width="4" height="4" className="bc-ex-target-line" />
                        <rect x="121" y="42" width="4" height="4" className="bc-ex-target-line" />
                        <rect x="119" y="52" width="14" height="3.5" rx="1.5" className="bc-ex-bar" />
                        <rect x="121" y="58" width="10" height="3" rx="1.5" className="bc-ex-bar" opacity="0.7" />
                    </g>
                </NavBarFrame>
            );

        case "cleanerHideNavMatch":
            return (
                <NavBarFrame highlightSlot={1}>
                    <g className="bc-ex-target">
                        <rect x="51" y="9" width="24" height="16" rx="4" className="bc-ex-callout" />
                        {/* Trophy icon */}
                        <path d="M59 13h8v3.5a4 4 0 0 1-8 0V13Z" className="bc-ex-target-fill" />
                        <path d="M63 20v2.5M60 22.5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="bc-ex-target-stroke" />
                    </g>
                </NavBarFrame>
            );

        case "cleanerHideNavShow":
            return (
                <NavBarFrame highlightSlot={2}>
                    <g className="bc-ex-target">
                        <rect x="73" y="9" width="24" height="16" rx="4" className="bc-ex-callout" />
                        {/* Shopping bag icon */}
                        <rect x="80" y="14.5" width="10" height="8" rx="1.5" className="bc-ex-target-fill" />
                        <path d="M82.5 14.5v-1.2a2.5 2.5 0 0 1 5 0v1.2" fill="none" stroke="currentColor" strokeWidth="1.3" className="bc-ex-target-stroke" />
                    </g>
                </NavBarFrame>
            );

        case "cleanerHideNavGame":
            return (
                <NavBarFrame highlightSlot={3}>
                    <g className="bc-ex-target">
                        <rect x="95" y="9" width="24" height="16" rx="4" className="bc-ex-callout" />
                        {/* Gamepad icon */}
                        <rect x="100" y="13.5" width="14" height="7.5" rx="3.5" className="bc-ex-target-fill" />
                        <circle cx="104.5" cy="17.2" r="1.1" className="bc-ex-bar" />
                        <circle cx="110" cy="16.5" r="0.9" className="bc-ex-bar" />
                        <circle cx="111.5" cy="18.2" r="0.9" className="bc-ex-bar" />
                    </g>
                </NavBarFrame>
            );

        case "cleanerHideNavLocation":
            return (
                <NavBarFrame highlightSlot={0}>
                    <g className="bc-ex-target">
                        <rect x="30" y="9" width="23" height="16" rx="4" className="bc-ex-callout" />
                        {/* Sparkle / campaign badge */}
                        <path d="M41.5 11.5l1.5 3.8 3.8 1.5-3.8 1.5-1.5 3.8-1.5-3.8-3.8-1.5 3.8-1.5 1.5-3.8Z" className="bc-ex-target-fill" />
                    </g>
                </NavBarFrame>
            );

        case "cleanerHideSearchPlaceholder":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    <rect x="6" y="6" width="228" height="32" rx="7" className="bc-ex-bar" />
                    <rect x="6" y="28" width="228" height="10" className="bc-ex-bar" />
                    <rect x="16" y="16" width="14" height="11" rx="2.5" className="bc-ex-brand" />
                    {/* Zoomed-in search bar */}
                    <rect x="44" y="12" width="152" height="20" rx="10" className="bc-ex-input" />
                    <g className="bc-ex-target">
                        <rect x="52" y="15" width="108" height="14" rx="5" className="bc-ex-callout" />
                        <rect x="58" y="20" width="70" height="4" rx="2" className="bc-ex-target-line" />
                        <rect x="133" y="19" width="20" height="6" rx="3" className="bc-ex-badge-bg" />
                        <text x="143" y="23.8" textAnchor="middle" className="bc-ex-badge-text">
                            HOT
                        </text>
                    </g>
                    <circle cx="182" cy="22" r="4" fill="none" stroke="currentColor" strokeWidth="1.5" className="bc-ex-icon-muted" />
                    <line x1="185" y1="25" x2="188.5" y2="28.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="bc-ex-icon-muted" />
                    <circle cx="216" cy="22" r="6" className="bc-ex-muted" />
                    {/* Below skeleton */}
                    <rect x="16" y="46" width="64" height="26" rx="4" className="bc-ex-skeleton" />
                    <rect x="88" y="46" width="64" height="26" rx="4" className="bc-ex-skeleton" />
                    <rect x="160" y="46" width="64" height="26" rx="4" className="bc-ex-skeleton" />
                </>
            );

        case "cleanerHideSearchTrending":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    <rect x="6" y="6" width="228" height="24" rx="7" className="bc-ex-bar" />
                    <rect x="6" y="22" width="228" height="8" className="bc-ex-bar" />
                    <rect x="16" y="13" width="12" height="9" rx="2" className="bc-ex-brand" />
                    <circle cx="218" cy="17.5" r="5" className="bc-ex-muted" />
                    {/* Focused search input + dropdown popover */}
                    <rect x="44" y="10" width="152" height="15" rx="6" className="bc-ex-input" />
                    <circle cx="186" cy="17.5" r="3" fill="none" stroke="currentColor" strokeWidth="1.3" className="bc-ex-icon-muted" />
                    <line x1="188.3" y1="19.8" x2="191" y2="22.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" className="bc-ex-icon-muted" />
                    {/* Popover container */}
                    <rect x="44" y="25" width="152" height="50" rx="5" className="bc-ex-input" />
                    {/* Kept search history row */}
                    <rect x="52" y="30" width="24" height="6" rx="3" className="bc-ex-skeleton" />
                    <rect x="80" y="30" width="32" height="6" rx="3" className="bc-ex-skeleton" />
                    <rect x="116" y="30" width="22" height="6" rx="3" className="bc-ex-skeleton" />
                    {/* Target trending ("Hot Search") section inside popover */}
                    <g className="bc-ex-target">
                        <rect x="50" y="40" width="140" height="31" rx="4" className="bc-ex-callout" />
                        <rect x="56" y="44" width="20" height="6" rx="3" className="bc-ex-badge-bg" />
                        <text x="66" y="48.8" textAnchor="middle" className="bc-ex-badge-text">
                            HOT
                        </text>
                        <rect x="56" y="54" width="56" height="4" rx="2" className="bc-ex-target-line" />
                        <rect x="122" y="54" width="56" height="4" rx="2" className="bc-ex-target-line" />
                        <rect x="56" y="62" width="48" height="4" rx="2" className="bc-ex-target-line" />
                        <rect x="122" y="62" width="52" height="4" rx="2" className="bc-ex-target-line" />
                    </g>
                </>
            );

        case "cleanerHideFeedAd":
            return (
                <FeedGridFrame
                    highlightCol={1}
                    badgeText="AD"
                    icon={
                        <rect x="0" y="2" width="16" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" className="bc-ex-target-stroke" />
                    }
                />
            );

        case "cleanerHideFeedCheese":
            return (
                <FeedGridFrame
                    highlightCol={2}
                    badgeText="PAID"
                    icon={
                        <path d="M8 1L0 5.5L8 10L16 5.5L8 1ZM3 8.2V12.2C3 13.5 5.2 14.5 8 14.5C10.8 14.5 13 13.5 13 12.2V8.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className="bc-ex-target-stroke" />
                    }
                />
            );

        case "cleanerHideFeedAdCreative":
            return (
                <FeedGridFrame
                    highlightCol={0}
                    badgeText="PROMO"
                    icon={
                        <path d="M1 8.5h3.5l7.5 4.5V2L4.5 6.5H1v2Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className="bc-ex-target-stroke" />
                    }
                />
            );

        case "cleanerHideVideoAdSmall":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="153" y="10" width="76" height="28" rx="5" className="bc-ex-callout" />
                        <rect x="156" y="13" width="70" height="22" rx="4" className="bc-ex-target-fill" />
                        <rect x="160" y="17" width="22" height="9" rx="2.5" className="bc-ex-badge-bg" />
                        <text x="171" y="23.8" textAnchor="middle" className="bc-ex-badge-text">
                            AD
                        </text>
                        <rect x="187" y="18" width="33" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="187" y="25" width="22" height="3.5" rx="1.75" className="bc-ex-bar" opacity="0.7" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerHideVideoGameSmall":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="153" y="10" width="76" height="28" rx="5" className="bc-ex-callout" />
                        <rect x="156" y="13" width="70" height="22" rx="4" className="bc-ex-target-fill" />
                        <rect x="161" y="18" width="16" height="10" rx="4.5" className="bc-ex-bar" />
                        <circle cx="165.5" cy="23" r="1.2" className="bc-ex-target-line" />
                        <circle cx="172.5" cy="22" r="1" className="bc-ex-target-line" />
                        <circle cx="174" cy="24" r="1" className="bc-ex-target-line" />
                        <rect x="182" y="18" width="38" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="182" y="25" width="24" height="3.5" rx="1.75" className="bc-ex-bar" opacity="0.7" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerHideVideoResourceList":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="153" y="10" width="76" height="30" rx="5" className="bc-ex-callout" />
                        <rect x="156" y="13" width="70" height="24" rx="4" className="bc-ex-target-fill" />
                        <rect x="161" y="17" width="38" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="161" y="24" width="58" height="3" rx="1.5" className="bc-ex-bar" opacity="0.75" />
                        <rect x="161" y="30" width="46" height="3" rx="1.5" className="bc-ex-bar" opacity="0.75" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerHideVideoCopyright":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    {/* Larger title & metadata header */}
                    <rect x="14" y="11" width="146" height="7" rx="3.5" className="bc-ex-muted" />
                    <rect x="14" y="23" width="26" height="4" rx="2" className="bc-ex-skeleton" />
                    <rect x="45" y="23" width="26" height="4" rx="2" className="bc-ex-skeleton" />
                    {/* Highlighted copyright badge */}
                    <g className="bc-ex-target">
                        <rect x="77" y="19" width="78" height="13" rx="4" className="bc-ex-callout" />
                        <circle cx="85" cy="25.5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.3" className="bc-ex-target-stroke" />
                        <line x1="82.8" y1="23.3" x2="87.2" y2="27.7" stroke="currentColor" strokeWidth="1.3" className="bc-ex-target-stroke" />
                        <rect x="92" y="23.5" width="57" height="4" rx="2" className="bc-ex-target-line" />
                    </g>
                    {/* Player below */}
                    <rect x="14" y="36" width="150" height="38" rx="5" className="bc-ex-player" />
                    <polygon points="84,49 84,61 95,55" className="bc-ex-play-tri" />
                    <rect x="172" y="12" width="54" height="62" rx="4" className="bc-ex-skeleton" />
                </>
            );

        case "cleanerHideVideoVipEntry":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="153" y="10" width="76" height="27" rx="5" className="bc-ex-callout" />
                        <rect x="156" y="13" width="70" height="21" rx="4" className="bc-ex-target-fill" />
                        <rect x="161" y="18" width="24" height="11" rx="3" className="bc-ex-badge-bg" />
                        <text x="173" y="26" textAnchor="middle" className="bc-ex-badge-text">
                            VIP
                        </text>
                        <rect x="189" y="20" width="31" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="189" y="26" width="22" height="3" rx="1.5" className="bc-ex-bar" opacity="0.75" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerHideVideoNote":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="153" y="10" width="76" height="27" rx="5" className="bc-ex-callout" />
                        <rect x="156" y="13" width="70" height="21" rx="4" className="bc-ex-target-fill" />
                        {/* Notebook icon */}
                        <rect x="162" y="17" width="11" height="13" rx="2" className="bc-ex-bar" />
                        <line x1="165" y1="21" x2="170" y2="21" stroke="currentColor" strokeWidth="1.2" className="bc-ex-target-stroke" />
                        <line x1="165" y1="24.5" x2="170" y2="24.5" stroke="currentColor" strokeWidth="1.2" className="bc-ex-target-stroke" />
                        <rect x="178" y="19" width="42" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="178" y="26" width="28" height="3" rx="1.5" className="bc-ex-bar" opacity="0.7" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerHideVideoPortButton":
            return (
                <WatchPageFrame>
                    <g className="bc-ex-target">
                        <rect x="115" y="64" width="33" height="14" rx="4" className="bc-ex-callout" />
                        <rect x="118" y="67" width="27" height="8" rx="3" className="bc-ex-target-fill" />
                        <path d="M126 71h11M134 69l2.5 2-2.5 2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="bc-ex-bar-stroke" />
                    </g>
                </WatchPageFrame>
            );

        case "cleanerDynamicCompactWidth":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    {/* Left & right side gutters */}
                    <rect x="14" y="14" width="44" height="58" rx="4" className="bc-ex-skeleton" opacity="0.45" />
                    <rect x="182" y="14" width="44" height="58" rx="4" className="bc-ex-skeleton" opacity="0.45" />
                    {/* Inward centering arrows */}
                    <path d="M40 43h18M54 39l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="bc-ex-layout-accent" />
                    <path d="M200 43h-18M186 39l-4 4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="bc-ex-layout-accent" />
                    {/* Centered 45% feed column */}
                    <rect x="66" y="12" width="108" height="62" rx="6" className="bc-ex-layout-box" />
                    <rect x="74" y="19" width="92" height="19" rx="4" className="bc-ex-muted" />
                    <rect x="74" y="43" width="92" height="23" rx="4" className="bc-ex-muted" opacity="0.8" />
                </>
            );

        case "cleanerDynamicHideTrending":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    {/* Left profile card */}
                    <rect x="14" y="14" width="42" height="36" rx="5" className="bc-ex-skeleton" />
                    {/* Center feed column */}
                    <rect x="64" y="14" width="94" height="26" rx="5" className="bc-ex-muted" />
                    <rect x="64" y="46" width="94" height="26" rx="5" className="bc-ex-muted" opacity="0.8" />
                    {/* Highlighted right trending sidebar */}
                    <g className="bc-ex-target">
                        <rect x="164" y="11" width="64" height="62" rx="6" className="bc-ex-callout" />
                        <rect x="167" y="14" width="58" height="56" rx="4" className="bc-ex-target-fill" />
                        <rect x="172" y="19" width="28" height="9" rx="2.5" className="bc-ex-badge-bg" />
                        <text x="186" y="25.5" textAnchor="middle" className="bc-ex-badge-text">
                            HOT
                        </text>
                        <rect x="172" y="34" width="46" height="4" rx="2" className="bc-ex-bar" />
                        <rect x="172" y="43" width="40" height="4" rx="2" className="bc-ex-bar" opacity="0.85" />
                        <rect x="172" y="52" width="44" height="4" rx="2" className="bc-ex-bar" opacity="0.7" />
                        <rect x="172" y="61" width="32" height="4" rx="2" className="bc-ex-bar" opacity="0.55" />
                    </g>
                </>
            );

        case "cleanerSpaceExpandMoreFilter":
            return (
                <>
                    <rect x="6" y="6" width="228" height="74" rx="7" className="bc-ex-page" />
                    {/* Sort pills on the left */}
                    <rect x="14" y="15" width="32" height="12" rx="4" className="bc-ex-brand" />
                    <rect x="50" y="15" width="30" height="12" rx="4" className="bc-ex-muted" />
                    <rect x="84" y="15" width="30" height="12" rx="4" className="bc-ex-muted" />
                    {/* Highlighted vertical divider + expanded inline filter options */}
                    <line
                        x1="122"
                        y1="16"
                        x2="122"
                        y2="26"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        className="bc-ex-layout-accent"
                    />
                    <rect x="128" y="12" width="76" height="18" rx="5" className="bc-ex-layout-box" />
                    <rect x="132" y="16" width="28" height="10" rx="3" className="bc-ex-muted" />
                    <rect x="164" y="16" width="36" height="10" rx="3" className="bc-ex-muted" opacity="0.85" />
                    {/* Grid/list switcher icon on far right */}
                    <rect x="214" y="15" width="12" height="12" rx="3" className="bc-ex-skeleton" />
                    {/* Video grid below */}
                    <rect x="14" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
                    <rect x="88" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
                    <rect x="162" y="36" width="64" height="36" rx="4" className="bc-ex-skeleton" />
                </>
            );
    }
}

export function UiCleanerExample({ settingKey, active }: UiCleanerExampleProps): JSX.Element {
    return (
        <div
            className={`bc-ui-example ${active ? "bc-ui-example-active" : ""}`}
            data-example-for={settingKey}
            aria-hidden="true"
        >
            <svg viewBox="0 0 240 86" className="bc-ui-example-svg" role="presentation">
                {renderDiagram(settingKey)}
            </svg>
        </div>
    );
}
