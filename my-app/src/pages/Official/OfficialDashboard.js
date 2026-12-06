import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import "./OfficialDashboard.css";
import { Calendar, CheckCircle2, Megaphone, BarChart3, ArrowUpRight, ClipboardCheck } from "lucide-react";

function OfficialDashboard() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        (async () => {
            try {
                const res = await apiFetch("/dashboard/official");
                setData(res);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    if (loading) {
        return (
            <Layout title="SK Official Dashboard">
                <p className="loading-text">Loading dashboard...</p>
            </Layout>
        );
    }

    if (error || !data) {
        return (
            <Layout title="SK Official Dashboard">
                <div className="error-msg">{error || "Failed to load dashboard."}</div>
            </Layout>
        );
    }

    const { activities, needsAttendance, upcoming, recentAnnouncements, youth } = data;
    const todayLabel = new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric" }).format(new Date());

    return (
        <Layout title="SK Official Dashboard">
            <section className="dash-welcome official-welcome">
                <div>
                    <div className="welcome-eyebrow">SANGGUNIANG KABATAAN · BAGO CITY</div>
                    <h2>Good day,  {user?.firstName || user?.username}</h2>
                    <p>Here’s what’s happening across your youth programs.</p>
                    <div className="welcome-date">{todayLabel}</div>
                </div>
                <button className="welcome-action" onClick={() => navigate("/official/activities/new")}>
                    <Calendar size={17} /> Create an activity <ArrowUpRight size={16} />
                </button>
                <div className="welcome-orbit" aria-hidden="true"><span /><span /><span /></div>
            </section>

            {/* Needs Attendance Alert */}
            {needsAttendance.length > 0 && (
                <div className="alert-banner" onClick={() => navigate("/official/attendance")}>
                    <div className="alert-icon"><ClipboardCheck size={20} /></div>
                    <div className="alert-body">
                        <div className="alert-title">
                            {needsAttendance.length} {needsAttendance.length === 1 ? "activity" : "activities"} need attendance recorded
                        </div>
                        <div className="alert-sub">
                            Click to record attendance for past activities.
                        </div>
                    </div>
                    <div className="alert-arrow">→</div>
                </div>
            )}

            {/* Stat cards */}
            <div className="stat-grid">
                <StatCard
                    label="My Activities"
                    value={activities.total}
                    hint={activities.drafts > 0 ? `${activities.drafts} draft${activities.drafts > 1 ? "s" : ""}` : "All published"}
                    variant="primary"
                    onClick={() => navigate("/official/activities")}
                />
                <StatCard
                    label="Upcoming"
                    value={activities.upcoming}
                    hint="Scheduled ahead"
                    variant="success"
                    onClick={() => navigate("/official/activities")}
                />
                <StatCard
                    label="Needs Attendance"
                    value={needsAttendance.length}
                    hint={needsAttendance.length > 0 ? "Action needed" : "All recorded"}
                    variant={needsAttendance.length > 0 ? "warning" : "muted"}
                    onClick={() => navigate("/official/attendance")}
                />
                <StatCard
                    label="Verified Youth"
                    value={youth.total}
                    hint={`${youth.attendedThisMonth} active this month`}
                    variant="info"
                    onClick={() => navigate("/official/activities")}
                />
            </div>

            {/* Quick Actions */}
            <div className="section">
                <h3 className="section-title">Quick Actions</h3>
                <div className="quick-actions">
                    <QuickAction icon={Calendar} label="Create Activity" onClick={() => navigate("/official/activities/new")} />
                    <QuickAction icon={CheckCircle2} label="Take Attendance" onClick={() => navigate("/official/attendance")} />
                    <QuickAction icon={Megaphone} label="New Announcement" onClick={() => navigate("/official/announcements/new")} />
                    <QuickAction icon={BarChart3} label="View Reports" onClick={() => navigate("/official/reports")} />
                </div>
            </div>

            {/* Two-column grid for upcoming + announcements */}
            <div className="two-col">
                <div className="section">
                    <div className="section-header">
                        <h3 className="section-title">Upcoming Activities</h3>
                        <button
                            className="link-btn"
                            onClick={() => navigate("/official/activities")}
                        >
                            View all →
                        </button>
                    </div>
                    {upcoming.length === 0 ? (
                        <div className="empty-state">
                            <p>No upcoming activities.</p>
                            <button
                                className="btn-secondary"
                                onClick={() => navigate("/official/activities/new")}
                            >
                                + Create Activity
                            </button>
                        </div>
                    ) : (
                        <div className="card-list">
                            {upcoming.map((a) => (
                                <UpcomingCard
                                    key={a.Activity_ID}
                                    activity={a}
                                    onClick={() => navigate(`/official/activities/${a.Activity_ID}`)}
                                />
                            ))}
                        </div>
                    )}
                </div>

                <div className="section">
                    <div className="section-header">
                        <h3 className="section-title">Recent Announcements</h3>
                        <button
                            className="link-btn"
                            onClick={() => navigate("/official/announcements")}
                        >
                            View all →
                        </button>
                    </div>
                    {recentAnnouncements.length === 0 ? (
                        <div className="empty-state">
                            <p>No announcements yet.</p>
                            <button
                                className="btn-secondary"
                                onClick={() => navigate("/official/announcements/new")}
                            >
                                + Create Announcement
                            </button>
                        </div>
                    ) : (
                        <div className="card-list">
                            {recentAnnouncements.map((a) => (
                                <AnnouncementCard
                                    key={a.Announcement_ID}
                                    announcement={a}
                                    onClick={() => navigate(`/official/announcements/${a.Announcement_ID}`)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </Layout>
    );
}

function StatCard({ label, value, hint, variant = "primary", onClick }) {
    return (
        <div className={"stat-card stat-" + variant + (onClick ? " clickable" : "")} onClick={onClick}>
            <div className="stat-value">{value}</div>
            <div className="stat-label">{label}</div>
            {hint && <div className="stat-hint">{hint}</div>}
        </div>
    );
}

function QuickAction({ icon: Icon, label, onClick }) {
    return (
        <button className="quick-action" onClick={onClick}>
            <span className="qa-icon">
                <Icon size={26} strokeWidth={1.8} />
            </span>
            <span className="qa-label">{label}</span>
        </button>
    );
}

function UpcomingCard({ activity, onClick }) {
    const d = new Date(activity.Activity_Date);
    const month = d.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const day = d.getDate();

    return (
        <div className="mini-card" onClick={onClick}>
            <div className="mini-date">
                <div className="mini-month">{month}</div>
                <div className="mini-day">{day}</div>
            </div>
            <div className="mini-body">
                <div className="mini-title">{activity.Title}</div>
                <div className="mini-meta">
                    {activity.Schedule_Mode === "same" ? `${formatTime(activity.Start_Time)} daily` : "Custom daily times"} · {activity.Venue}
                </div>
                {activity.Activity_End_Date && String(activity.Activity_End_Date).slice(0, 10) !== String(activity.Activity_Date).slice(0, 10) && <div className="mini-meta">Through {new Date(activity.Activity_End_Date).toLocaleDateString()}</div>}
            </div>
        </div>
    );
}

function AnnouncementCard({ announcement, onClick }) {
    const d = new Date(announcement.Date_Posted);
    const timeStr = formatRelativeTime(d);

    return (
        <div className="mini-card mini-card-announcement" onClick={onClick}>
            <div className="mini-icon"><Megaphone size={19} /></div>
            <div className="mini-body">
                <div className="mini-title">{announcement.Title}</div>
                <div className="mini-meta">
                    By {announcement.FirstName} {announcement.LastName} · {timeStr}
                </div>
            </div>
        </div>
    );
}

function formatTime(time) {
    if (!time) return "";
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
}

function formatRelativeTime(date) {
    const now = new Date();
    const diffMs = now - date;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);

    if (diffMin < 1) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;
    return date.toLocaleDateString();
}

export default OfficialDashboard;
