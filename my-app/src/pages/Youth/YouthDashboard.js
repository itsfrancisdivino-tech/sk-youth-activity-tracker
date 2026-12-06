import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import "./YouthDashboard.css";
import { Calendar, BarChart3, Megaphone } from "lucide-react";

function YouthDashboard() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        (async () => {
            try {
                const res = await apiFetch("/dashboard/youth");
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
            <Layout title="Youth Dashboard">
                <p className="loading-text">Loading dashboard...</p>
            </Layout>
        );
    }

    if (error || !data) {
        return (
            <Layout title="Youth Dashboard">
                <div className="error-msg">{error || "Failed to load dashboard."}</div>
            </Layout>
        );
    }

    const { summary, thisMonth, upcoming, announcements, recent } = data;

    return (
        <Layout title="Youth Dashboard">
            <section className="dash-welcome youth-welcome">
                <div>
                    <div className="welcome-eyebrow">BAGO CITY · YOUTH PROGRAMS</div>
                    <h2>Make your next move,  {user?.firstName || user?.username}.</h2>
                    <p>Find a community activity, stay in the loop, and keep track of the work you’re part of.</p>
                </div>
                <button className="welcome-action" onClick={() => navigate("/youth/activities")}>
                    <Calendar size={17} /> Explore activities <span aria-hidden="true">→</span>
                </button>
                <div className="youth-welcome-mark" aria-hidden="true"><span>SK</span></div>
            </section>

            {/* Stat cards */}
            <div className="stat-grid">
                <StatCard
                    label="Activities Joined"
                    value={summary.attended}
                    hint={`of ${summary.total} recorded`}
                    variant="primary"
                    onClick={() => navigate("/youth/participation")}
                />
                <StatCard
                    label="Attendance Rate"
                    value={summary.attendanceRate + "%"}
                    hint={
                        summary.attendanceRate >= 80
                            ? "Great job!"
                            : summary.attendanceRate >= 50
                                ? "Keep going"
                                : "Room to improve"
                    }
                    variant={
                        summary.attendanceRate >= 80
                            ? "success"
                            : summary.attendanceRate >= 50
                                ? "warning"
                                : "error"
                    }
                    onClick={() => navigate("/youth/participation")}
                />
                <StatCard
                    label="This Month"
                    value={thisMonth.attended}
                    hint={`of ${thisMonth.total} this month`}
                    variant="info"
                    onClick={() => navigate("/youth/participation")}
                />
                <StatCard
                    label="Upcoming"
                    value={upcoming.length}
                    hint="Activities ahead"
                    variant="primary"
                    onClick={() => navigate("/youth/activities")}
                />
            </div>

            {/* Quick Actions */}
            <div className="section">
                <h3 className="section-title">Quick Actions</h3>
                <div className="quick-actions">
                    <QuickAction icon={Calendar} label="Browse Activities" onClick={() => navigate("/youth/activities")} />
                    <QuickAction icon={BarChart3} label="My Participation" onClick={() => navigate("/youth/participation")} />
                    <QuickAction icon={Megaphone} label="Announcements" onClick={() => navigate("/youth/announcements")} />
                </div>
            </div>

            {/* Two-column */}
            <div className="two-col">
                <div className="section">
                    <div className="section-header">
                        <h3 className="section-title">Upcoming Activities</h3>
                        <button className="link-btn" onClick={() => navigate("/youth/activities")}>
                            View all →
                        </button>
                    </div>
                    {upcoming.length === 0 ? (
                        <div className="empty-state">
                            <p>No upcoming activities right now.</p>
                        </div>
                    ) : (
                        <div className="card-list">
                            {upcoming.map((a) => (
                                <UpcomingCard
                                    key={a.Activity_ID}
                                    activity={a}
                                    onClick={() => navigate(`/youth/activities/${a.Activity_ID}`)}
                                />
                            ))}
                        </div>
                    )}
                </div>

                <div className="section">
                    <div className="section-header">
                        <h3 className="section-title">Recent Announcements</h3>
                        <button className="link-btn" onClick={() => navigate("/youth/announcements")}>
                            View all →
                        </button>
                    </div>
                    {announcements.length === 0 ? (
                        <div className="empty-state">
                            <p>No announcements yet.</p>
                        </div>
                    ) : (
                        <div className="card-list">
                            {announcements.map((a) => (
                                <AnnouncementCard
                                    key={a.Announcement_ID}
                                    announcement={a}
                                    onClick={() => navigate(`/youth/announcements/${a.Announcement_ID}`)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* My Recent Participation */}
            <div className="section">
                <div className="section-header">
                    <h3 className="section-title">My Recent Participation</h3>
                    <button className="link-btn" onClick={() => navigate("/youth/participation")}>
                        View all →
                    </button>
                </div>
                {recent.length === 0 ? (
                    <div className="empty-state">
                        <p>You haven't joined any activities yet.</p>
                        <button
                            className="btn-secondary"
                            onClick={() => navigate("/youth/activities")}
                        >
                            Browse Activities
                        </button>
                    </div>
                ) : (
                    <div className="participation-list">
                        {recent.map((r) => (
                            <ParticipationRow
                                key={r.Attendance_ID}
                                record={r}
                                onClick={() => navigate(`/youth/activities/${r.Activity_ID}`)}
                            />
                        ))}
                    </div>
                )}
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
        <div className="mini-card" onClick={onClick}>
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

function ParticipationRow({ record, onClick }) {
    const d = new Date(record.Attendance_Date || record.Activity_Date);
    const dateStr = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const statusClass = "status-" + record.Status.toLowerCase();

    return (
        <div className="part-row" onClick={onClick}>
            <div className="part-info">
                <div className="part-title">{record.Title}</div>
                <div className="part-meta">{record.Category} · {dateStr} · {record.Venue}</div>
            </div>
            <span className={"status-badge " + statusClass}>{record.Status}</span>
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

export default YouthDashboard;
