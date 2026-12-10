import * as React from "react";
import { ContributionStats, CONTRIBUTION_DISPLAY_DEFAULTS as defaults, duration, number, segmentTime, segmentVideoUrl } from "./model";
import { shortCategoryName } from "../utils/categoryUtils";

export function LifetimeOverview({ data }: { data: ContributionStats }) {
    const total = data.lifetime;
    const today = data.impact.find((point) => point.date === data.today);
    return (
        <section className="summary-grid lifetime-summary" aria-label="Lifetime contributions">
            <article className="summary-card">
                <span>Total Skips</span>
                <strong>{total ? number(total.skips) : "-"} <small>times</small></strong>
                {today?.skips >= defaults.todaySkips && <small>Today +{number(today.skips)}</small>}
            </article>
            <article className="summary-card accent">
                <span>Total Time Saved</span>
                <strong>{total ? duration(total.savedMs) : "-"}</strong>
                {today?.savedMs >= defaults.todaySavedMs && <small>Today +{duration(today.savedMs)}</small>}
            </article>
            <article className="summary-card">
                <span>Total Submitted</span>
                <strong>{total ? number(total.submissions) : "-"} <small>segments</small></strong>
                {total && total.skipSegments > 0 && <small>{number(total.usedSegments)} / {number(total.skipSegments)} skip segments used</small>}
                {data.todaySubmissions >= defaults.todaySubmissions && <small>Today +{number(data.todaySubmissions)} segments</small>}
            </article>
        </section>
    );
}

export function RecentFeedback({ data }: { data: ContributionStats }) {
    const [expanded, setExpanded] = React.useState(false);
    if (!data.recentSubmissions) return null;
    const all = data.recentSubmissions;
    const rows = expanded ? all : all.slice(0, defaults.recentVisible);
    return (
        <section className="panel recent-feedback" aria-label="Recent submissions">
            <div className="section-head">
                <h2>Recent Submissions</h2>
                {data.lifetime?.positiveSegments > 0 && <span className="feedback-positive">{number(data.lifetime.positiveSegments)} upvoted segments</span>}
            </div>
            {rows.length === 0 ? (
                <p className="recent-empty">No segments submitted yet</p>
            ) : (
                <ul className="feedback-list">
                    {rows.map((row) => {
                        const url = segmentVideoUrl(row.videoID, row.startTime, row.part);
                        const title = row.title || row.videoID;
                        return (
                            <li key={row.uuid}>
                                <div className="feedback-info">
                                    {url ? <a href={url} target="_blank" rel="noopener noreferrer" title={title}>{title}</a> : <span title={title}>{title}</span>}
                                    <small>{new Date(row.timeSubmitted).toLocaleDateString("en-US")} | {shortCategoryName(row.category) || row.category}{row.actionType !== "full" ? ` | ${segmentTime(row.startTime)}-${segmentTime(row.endTime)}` : ""}</small>
                                </div>
                                <div className="feedback-result">
                                    <strong>
                                        {row.skips > 0
                                            ? `Skipped ${number(row.skips)} times`
                                            : row.actionType === "skip"
                                                ? (Date.parse(`${data.today}T00:00:00Z`) - row.timeSubmitted >= 14 * 86400000 ? "Not skipped yet" : "Pending feedback")
                                                : "Submitted"}
                                    </strong>
                                    {row.status === "hidden" ? <small>Hidden</small> : row.positive ? <small className="feedback-positive">Upvoted</small> : null}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
            {all.length > defaults.recentVisible && (
                <button className="feedback-more" onClick={() => setExpanded(!expanded)}>{expanded ? "Show less" : "Show more"}</button>
            )}
        </section>
    );
}
