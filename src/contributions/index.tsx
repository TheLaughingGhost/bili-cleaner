import { LifetimeOverview, RecentFeedback } from "./ContributionOverview";
import ContributionTrend from "./ContributionTrend";
import CommunityPanel from "./CommunityPanel";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import Config from "../config";
import { getHash } from "../utils/hash";
import { shortCategoryName } from "../utils/categoryUtils";
import { asyncRequestToServer } from "../requests/requests";
import {
    contributionCalendarDates,
    calendarRangeLabel,
    ContributionStats,
    duration,
    intensity,
    number,
    segmentTime,
    segmentVideoUrl,
    isContributionCalendar,
    isContributionStats,
} from "./model";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const categoryLabel = (category: string): string => shortCategoryName(category) || category;
const localToday = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

function Calendar({ data, dates, loading = false }: { data: ContributionStats; dates: string[]; loading?: boolean }) {
    const submissions = data.submissions.filter((d) => d.date >= dates[0] && d.date <= dates[dates.length - 1]);
    const counts = new Map(submissions.map((d) => [d.date, d.count]));
    const initial = data.year === Number(data.today.slice(0, 4)) ? data.today : dates[dates.length - 1];
    const [selected, setSelected] = React.useState(initial);
    const buttons = React.useRef<Record<string, HTMLButtonElement>>({});
    const [hovered, setHovered] = React.useState<string | null>(null);
    const [focused, setFocused] = React.useState<string | null>(null);
    const tooltipDate = loading ? null : hovered ?? focused;
    const tooltipID = React.useId();
    const tooltip = React.useRef<HTMLDivElement>(null);
    const [position, setPosition] = React.useState<{ left: number; top: number } | null>(null);

    React.useLayoutEffect(() => {
        if (!tooltipDate) return undefined;
        const place = () => {
            const button = buttons.current[tooltipDate];
            if (!button || !tooltip.current) return;
            const anchor = button.getBoundingClientRect();
            const box = tooltip.current.getBoundingClientRect();
            const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, anchor.left + anchor.width / 2 - box.width / 2));
            const above = anchor.top - box.height - 8;
            const top = Math.max(8, Math.min(window.innerHeight - box.height - 8, above >= 8 ? above : anchor.bottom + 8));
            setPosition({ left, top });
        };
        place();
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [tooltipDate, data]);

    React.useEffect(() => {
        const button = buttons.current[selected];
        const scroller = button?.closest(".calendar-scroll") as HTMLElement | null;
        if (!button || !scroller) return undefined;
        const reveal = () => {
            if (selected === dates[dates.length - 1]) scroller.scrollLeft = scroller.scrollWidth;
            else if (scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft +=
                button.getBoundingClientRect().left - scroller.getBoundingClientRect().left - scroller.clientWidth / 2;
        };
        reveal();
        const observer = new ResizeObserver(reveal);
        observer.observe(scroller);
        return () => observer.disconnect();
    }, [selected, dates[0], dates[dates.length - 1]]);

    const offset = (new Date(`${dates[0]}T00:00:00Z`).getUTCDay() + 6) % 7;
    const chosen = data.impact.find((d) => d.date === tooltipDate);

    return (
        <>
            <div className="calendar-scroll">
                <div className="calendar-inner">
                    <div className="month-row" style={{ gridTemplateColumns: `repeat(${Math.ceil((offset + dates.length) / 7)}, minmax(0, 1fr))` }}>
                        {dates.map((date, index) => ({ date, index }))
                            .filter(({ date, index }) => date.endsWith("-01") || (index === 0 && Number(date.slice(8)) <= 21))
                            .map(({ date, index }) => (
                                <span
                                    key={date}
                                    style={{
                                        gridColumn: `${Math.min(Math.floor((offset + index) / 7) + 1, Math.ceil((offset + dates.length) / 7) - 2)} / span 3`,
                                        textAlign: index > dates.length - 14 ? "right" : undefined
                                    }}
                                >
                                    {MONTHS[Number(date.slice(5, 7)) - 1] || date.slice(5, 7)}
                                </span>
                            ))}
                    </div>
                    <div className="calendar-body">
                        <div className="week-labels">
                            {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((v, i) => (
                                <span key={i}>{v}</span>
                            ))}
                        </div>
                        <div className="heatmap" style={{ gridTemplateColumns: `repeat(${Math.ceil((offset + dates.length) / 7)}, minmax(0, 1fr))` }} aria-label={`Submission calendar from ${dates[0]} to ${dates[dates.length - 1]}`}>
                            {Array.from({ length: offset }, (_, i) => (
                                <span key={`blank${i}`} />
                            ))}
                            {dates.map((date, i) => (
                                <button
                                    key={date}
                                    ref={(el) => {
                                        buttons.current[date] = el;
                                    }}
                                    className={`day level-${intensity(counts.get(date) ?? 0)} ${date === selected ? "selected" : ""}`}
                                    disabled={loading || date > data.today}
                                    tabIndex={date === selected ? 0 : -1}
                                    aria-label={loading ? `${date}, not loaded` : `${date}, ${counts.get(date) ?? 0} segments submitted`}
                                    aria-pressed={date === selected}
                                    aria-describedby={tooltipDate === date ? tooltipID : undefined}
                                    onMouseEnter={() => setHovered(date)}
                                    onMouseLeave={() => setHovered(null)}
                                    onFocus={() => setFocused(date)}
                                    onBlur={() => setFocused(null)}
                                    onClick={() => { setSelected(date); setFocused(date); }}
                                    onKeyDown={(event) => {
                                        if (event.key === "Escape") {
                                            setHovered(null);
                                            setFocused(null);
                                        }
                                        const delta = { ArrowRight: 7, ArrowLeft: -7, ArrowUp: -1, ArrowDown: 1 }[event.key];
                                        if (delta !== undefined) {
                                            event.preventDefault();
                                            setHovered(null);
                                            const next = dates[i + delta];
                                            if (next && next <= data.today) {
                                                setSelected(next);
                                                buttons.current[next]?.focus();
                                            }
                                        }
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                </div>
            </div>
            <div className="calendar-bottom">
                <div className="legend">
                    Less{" "}
                    {[0, 1, 2, 3, 4].map((i) => (
                        <i key={i} className={`level-${i}`} title={["0", "1-2", "3-5", "6-9", "10+"][i]} />
                    ))}{" "}
                    More
                </div>
            </div>
            {tooltipDate && createPortal(
                <div ref={tooltip} id={tooltipID} className="calendar-tooltip" role="tooltip" style={{ ...position, visibility: position ? "visible" : "hidden" }}>
                    <strong>{tooltipDate}</strong>
                    <span>Submitted <b>{number(counts.get(tooltipDate) ?? 0)}</b> segments</span>
                    {chosen?.skips != null && chosen.savedMs != null && (
                        <span>Skipped {number(chosen.skips)} times | {duration(chosen.savedMs)}</span>
                    )}
                </div>,
                document.body,
            )}
        </>
    );
}

async function requestCalendar(publicUserID: string, year: number): Promise<Pick<ContributionStats, "submissions">> {
    const response = await asyncRequestToServer("GET", "/api/contributionStats", { publicUserID, year, fields: "calendar" });
    if (response.status !== 200) throw new Error("Failed to load calendar. Please retry.");
    const value: unknown = JSON.parse(response.responseText);
    if (!isContributionCalendar(value, publicUserID, year)) throw new Error("Invalid calendar data.");
    return value;
}

async function requestContributionStats(publicUserID: string, year: number): Promise<ContributionStats> {
    const response = await asyncRequestToServer("GET", "/api/contributionStats", { publicUserID, year });
    if (response.status !== 200) throw new Error(
        response.status === 404 ? "This node does not support contribution stats yet."
            : response.status === 429 ? "Too many requests. Please try again later."
                : response.status === 503 ? "Stats service temporarily unavailable." : "Failed to load contribution stats.",
    );
    const result: unknown = JSON.parse(response.responseText);
    if (!isContributionStats(result, publicUserID, year)) throw new Error("Unexpected response format from server.");
    return result;
}

function CalendarPanel({ data, refreshing }: { data: ContributionStats; refreshing: boolean }) {
    const currentYear = Number(data.today.slice(0, 4));
    const [historicalYear, setHistoricalYear] = React.useState<number | null>(null);
    const year = historicalYear ?? currentYear;
    const [view, setView] = React.useState<{ data: ContributionStats; dates: string[] } | null>(null);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState("");
    const [retry, setRetry] = React.useState(0);

    React.useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        const dates = contributionCalendarDates(year, data.today);
        const years = [...new Set(dates.map((date) => Number(date.slice(0, 4))))];
        void Promise.all(years.map((partYear) => partYear === data.year ? Promise.resolve(data) : requestCalendar(data.publicUserID, partYear)))
            .then((parts) => {
                if (active) setView({ data: { ...data, year, submissions: parts.flatMap((part) => part.submissions) }, dates });
            })
            .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Failed to load calendar."); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [data, year, retry]);

    const dates = view?.dates ?? contributionCalendarDates(year, data.today);
    const calendarData = view?.data ?? { ...data, year, submissions: [] };
    const pending = loading || refreshing;
    const submissions = calendarData.submissions.filter((day) => day.date >= dates[0] && day.date <= dates[dates.length - 1]);
    const total = submissions.reduce((sum, day) => sum + day.count, 0);

    return (
        <section className="panel calendar-panel" aria-busy={pending}>
            <div className="calendar-layout">
                <div className="calendar-content">
                    <div className="section-head">
                        <div className="calendar-title">
                            <h2>Submission Calendar</h2>
                            <span className="calendar-range">{calendarRangeLabel(dates)}</span>
                            <div className="calendar-summary">
                                <strong>{pending ? "-" : number(total)} <span>segments</span></strong>
                            </div>
                        </div>
                    </div>
                    {error && <div className="calendar-feedback" role="alert">{error}<button onClick={() => setRetry((n) => n + 1)}>Retry</button></div>}
                    <Calendar key={`${dates[0]}:${dates[dates.length - 1]}`} data={calendarData} dates={dates} loading={pending} />
                </div>
                <nav className="calendar-years" aria-label="Calendar years">
                    {Array.from({ length: Math.max(0, currentYear - 2023) }, (_, i) => currentYear - i).map((option) => (
                        <button key={option} aria-pressed={year === option} onClick={() => setHistoricalYear(option === currentYear ? null : option)}>{option}</button>
                    ))}
                </nav>
            </div>
        </section>
    );
}

function LoadingDashboard({ loading }: { loading: boolean }) {
    return (
        <div className="loading-dashboard" aria-busy={loading} aria-label={loading ? "Loading contribution stats" : "Contribution stats not loaded"}>
            <section className="summary-grid" aria-label="Lifetime summary">
                {["Total Skips", "Time Saved", "Used Segments"].map((label) => (
                    <article className="summary-card" key={label}><span>{label}</span><div className="skeleton skeleton-number" /></article>
                ))}
            </section>
            <section className="panel recent-feedback"><div className="section-head"><h2>Recent Submissions</h2></div>{Array.from({ length: 5 }, (_, i) => <div className="skeleton skeleton-row" key={i} />)}</section>
            <section className="panel"><div className="section-head"><h2>Impact Trend</h2></div><div className="skeleton skeleton-trend" /></section>
            <section className="details-grid">
                <div className="panel"><div className="section-head"><h2>My Segments</h2></div>{Array.from({ length: 10 }, (_, i) => <div className="skeleton skeleton-row" key={i} />)}</div>
                <div className="panel"><div className="section-head"><h2>Community Today</h2></div><div className="skeleton skeleton-trend" /></div>
            </section>
        </div>
    );
}

function App() {
    const [data, setData] = React.useState<ContributionStats | null>(null);
    const [error, setError] = React.useState("");
    const [loading, setLoading] = React.useState(true);
    const [retry, setRetry] = React.useState(0);
    const [rankingRange, setRankingRange] = React.useState<"lifetime" | "week">("lifetime");
    const [calendarMounted, setCalendarMounted] = React.useState(false);
    const [topMetric, setTopMetric] = React.useState<"bySkips" | "bySavedMs">("bySkips");

    React.useEffect(() => {
        let active = true;
        const applyTheme = () => {
            if (!active) return;
            const prefersDark =
                typeof window !== "undefined" &&
                typeof window.matchMedia === "function" &&
                window.matchMedia("(prefers-color-scheme: dark)").matches;
            const mode = Config.config.themeMode;
            const effective =
                mode === "light" ? "light" : mode === "dark" ? "dark" : prefersDark ? "dark" : "light";
            document.documentElement.dataset.theme = effective;
            document.documentElement.style.colorScheme = effective;
        };
        const mq = typeof window !== "undefined" && typeof window.matchMedia === "function"
            ? window.matchMedia("(prefers-color-scheme: dark)")
            : null;
        void Config.ready.then(() => {
            if (!active) return;
            applyTheme();
            Config.configSyncListeners.push(applyTheme);
            mq?.addEventListener?.("change", applyTheme);
        });
        return () => {
            active = false;
            const index = Config.configSyncListeners.indexOf(applyTheme);
            if (index >= 0) Config.configSyncListeners.splice(index, 1);
            mq?.removeEventListener?.("change", applyTheme);
        };
    }, []);

    React.useEffect(() => {
        const changed = (changes: Record<string, unknown>) => {
            if (["userID", "serverPreferences", "officialServers"].some((key) => key in changes)) {
                setData(null);
                setRetry((n) => n + 1);
            }
        };
        Config.configSyncListeners.push(changed);
        Config.configLocalListeners.push(changed);
        return () => {
            for (const listeners of [Config.configSyncListeners, Config.configLocalListeners]) {
                const index = listeners.indexOf(changed);
                if (index >= 0) listeners.splice(index, 1);
            }
        };
    }, []);

    React.useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        (async () => {
            await Config.ready;
            if (!Config.config.userID) throw new Error("No contributor identity yet. Use Bili-Cleaner on a video page first.");
            const publicUserID = await getHash(Config.config.userID);
            const result = await requestContributionStats(publicUserID, Number(localToday().slice(0, 4)));
            if (active) setData(result);
        })()
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Network error. Please try again.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [retry]);

    React.useEffect(() => {
        if (!data || loading) return undefined;
        const refresh = () => setRetry((n) => n + 1);
        const onVisible = () => {
            if (document.visibilityState === "visible" && (localToday() !== data.today || Date.now() - Date.parse(data.generatedAt) >= 300000)) {
                refresh();
            }
        };
        const nextDay = Date.parse(`${localToday()}T00:00:00+08:00`) + 86400000;
        const timer = window.setTimeout(() => {
            if (document.visibilityState === "visible") refresh();
        }, Math.max(50, nextDay - Date.now() + 50));
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [data, loading]);

    const topSegments = (rankingRange === "lifetime" ? data?.historicalTopSegments : data?.topSegments)?.[topMetric] ?? [];

    return (
        <main>
            <header className="topbar">
                <div className="brand">
                    <img src="../icons/IconSponsorBlocker64px.png" alt="" />
                    Bili-Cleaner
                </div>
                <nav className="page-links" aria-label="Navigation">
                    <a href="../options/options.html">Options</a>
                    <a href="https://github.com/TheLaughingGhost/bili-cleaner" target="_blank" rel="noopener noreferrer">GitHub</a>
                </nav>
            </header>
            <section className="intro">
                <div>
                    <h1>My Contributions</h1>
                    <p title={data?.userName}>{data ? `User: ${data.userName}` : "Track submitted segments, daily skips, and total time saved."}</p>
                </div>
                <div className="updated">
                    <span>
                        {data ? `Updated ${new Date(data.generatedAt).toLocaleTimeString("en-US", { hour12: false })}` : "-"}
                    </span>
                    <button disabled={loading} onClick={() => setRetry((n) => n + 1)}>Refresh</button>
                    <div className="load-feedback" aria-live="polite" hidden={!error}>
                        {error ? (
                            <div role="alert">
                                <span>{error}{data ? " Showing previously loaded data." : ""}</span>
                                <button onClick={() => setRetry((n) => n + 1)}>Reload</button>
                            </div>
                        ) : null}
                    </div>
                </div>
            </section>
            {!data && <LoadingDashboard loading={loading} />}
            {data && (
                <div className="dashboard" aria-busy={loading}>
                    <LifetimeOverview data={data} />
                    <RecentFeedback key={data.publicUserID} data={data} />
                    <ContributionTrend data={data} />
                    <section className="details-grid">
                        <div className="panel segment-ranking">
                            <div className="section-head">
                                <div><h2>My Segments</h2></div>
                                <div className="ranking-controls">
                                    <select aria-label="Ranking range" value={rankingRange} onChange={(event) => setRankingRange(event.target.value as "lifetime" | "week")}>
                                        <option value="lifetime">Lifetime</option>
                                        <option value="week">Last 7d</option>
                                    </select>
                                    <select aria-label="Sort by" value={topMetric} onChange={(e) => setTopMetric(e.target.value as "bySkips" | "bySavedMs")}>
                                        <option value="bySkips">Most Skips</option>
                                        <option value="bySavedMs">Most Time Saved</option>
                                    </select>
                                </div>
                            </div>
                            <div className="ranking-scroll">
                                <table aria-label={rankingRange === "lifetime" ? "Lifetime top segments" : "Weekly top segments"}>
                                    <thead>
                                        <tr>
                                            <th scope="col">#</th>
                                            <th scope="col">Segment</th>
                                            <th scope="col" aria-sort={topMetric === "bySkips" ? "descending" : "none"}>Skips</th>
                                            <th scope="col" aria-sort={topMetric === "bySavedMs" ? "descending" : "none"}>Time Saved</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topSegments.map((segment, index) => {
                                            const url = segmentVideoUrl(segment.videoID, segment.startTime, segment.part);
                                            return (
                                                <tr key={segment.uuid}>
                                                    <td className="rank-number">{index + 1}</td>
                                                    <td className="segment-info">
                                                        {url ? (
                                                            <a href={url} target="_blank" rel="noopener noreferrer" title={`${segment.title || segment.videoID} | ${segment.part ? `Part ${segment.part}` : "Video page"}`}>
                                                                {segment.title || segment.videoID}
                                                            </a>
                                                        ) : (
                                                            <span>{segment.videoID}</span>
                                                        )}
                                                        <small>
                                                            {segment.part ? `P${segment.part} | ` : ""}
                                                            {segmentTime(segment.startTime)}-{segmentTime(segment.endTime)} | {categoryLabel(segment.category)}
                                                        </small>
                                                    </td>
                                                    <td>{number(segment.skips)}</td>
                                                    <td>{duration(segment.savedMs)}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {!topSegments.length && (
                                <p className="ranking-empty">{rankingRange === "lifetime" ? "No segment stats yet" : "No segment stats in the last 7 days"}</p>
                            )}
                        </div>
                        <CommunityPanel refreshToken={retry} />
                    </section>
                    <details className="panel contribution-disclosure calendar-disclosure" onToggle={(event) => { if (event.currentTarget.open) setCalendarMounted(true); }}>
                        <summary>Submission Calendar</summary>
                        {calendarMounted && <CalendarPanel data={data} refreshing={loading} />}
                    </details>
                </div>
            )}
            <footer>Bili-Cleaner | My Contributions</footer>
        </main>
    );
}

void Config.ready
    .then(() => import("../utils/i18n").then((m) => m.applyLanguagePreference(Config.config?.language)))
    .finally(() => {
        createRoot(document.getElementById("app")).render(<App />);
    });
