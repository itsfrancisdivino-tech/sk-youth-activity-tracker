import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import "./AdminDashboard.css";
import { UserPlus, Shield, Users, ClipboardCheck, AlertTriangle } from "lucide-react";

function AdminDashboard() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        (async () => {
            try {
                const res = await apiFetch("/dashboard/admin");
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
            <Layout title="Admin Dashboard">
                <p className="loading-text">Loading dashboard...</p>
            </Layout>
        );
    }

    if (error || !data) {
        return (
            <Layout title="Admin Dashboard">
                <div className="error-msg">{error || "Failed to load dashboard."}</div>
            </Layout>
        );
    }

    const { users, content, recentLogs } = data;

    return (
        <Layout title="Admin Dashboard">
            <section className="dash-welcome admin-welcome">
                <div>
                    <div className="welcome-eyebrow">SYSTEM ADMINISTRATION · BAGO CITY</div>
                    <h2>Welcome back, {user?.firstName || user?.username}.</h2>
                    <p>Keep the youth activity network organized, verified, and running smoothly.</p>
                </div>
                <div className="admin-welcome-mark" aria-hidden="true"><Shield size={46} /></div>
            </section>

            {/* Pending approvals alert */}
            {Number(users.pending_youth) > 0 && (
                <div className="alert-banner" onClick={() => navigate("/admin/approvals")}>
                    <div className="alert-icon"><AlertTriangle size={19} /></div>
                    <div className="alert-body">
                        <div className="alert-title">
                            {users.pending_youth} pending {users.pending_youth === 1 ? "account" : "accounts"} waiting for approval
                        </div>
                        <div className="alert-sub">
                            Click to review and approve new youth registrations.
                        </div>
                    </div>
                    <div className="alert-arrow">→</div>
                </div>
            )}

            {/* Stat cards */}
            <div className="stat-grid">
                <StatCard
                    label="Total Users"
                    value={users.total_users}
                    hint={`${users.total_admins} admin · ${users.total_sk} SK · ${users.total_youth} youth`}
                    variant="primary"
                    onClick={() => navigate("/admin/users")}
                />
                <StatCard
                    label="Verified Youth"
                    value={users.total_youth}
                    hint="Active youth accounts"
                    variant="success"
                    onClick={() => navigate("/admin/users?role=3")}
                />
                <StatCard
                    label="Pending Approvals"
                    value={users.pending_youth}
                    hint={Number(users.pending_youth) > 0 ? "Action needed" : "All clear"}
                    variant={Number(users.pending_youth) > 0 ? "warning" : "muted"}
                    onClick={() => navigate("/admin/approvals")}
                />
                <StatCard
                    label="Total Activities"
                    value={content.total_activities}
                    hint={`${content.total_announcements} announcements`}
                    variant="info"
                    onClick={() => navigate("/admin/activities")}
                />
            </div>

            {/* Quick actions */}
            <div className="section">
                <h3 className="section-title">Quick Actions</h3>
                <div className="quick-actions">
                    <QuickAction icon={UserPlus} label="Create SK Official" onClick={() => navigate("/admin/create-official")} />
                    <QuickAction icon={Shield} label="Audit Logs" onClick={() => navigate("/admin/logs")} />
                    <QuickAction icon={Users} label="All Users" onClick={() => navigate("/admin/users")} />
                    <QuickAction icon={ClipboardCheck} label="Pending Approvals" onClick={() => navigate("/admin/approvals")} />
                </div>
            </div>

            {/* Recent activity */}
            <div className="section">
                <h3 className="section-title">Recent Activity</h3>
                {recentLogs.length === 0 ? (
                    <div className="empty-state">
                        <p>No activity recorded yet.</p>
                    </div>
                ) : (
                    <div className="activity-list">
                        {recentLogs.map((log) => (
                            <ActivityRow key={log.Log_ID} log={log} />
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

function ActivityRow({ log }) {
    const actionClass = "action-" + log.Action.toLowerCase();
    const timeStr = formatRelativeTime(log.Timestamp);

    return (
        <div className="activity-row">
            <span className={"action-badge " + actionClass}>{log.Action}</span>
            <span className="activity-entity">
                {log.Entity} #{log.Entity_ID}
            </span>
            <span className="activity-user">
                by <strong>{log.FirstName} {log.LastName}</strong>
            </span>
            <span className="activity-time">{timeStr}</span>
        </div>
    );
}

function formatRelativeTime(iso) {
    const now = new Date();
    const then = new Date(iso);
    const diffMs = now - then;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);

    if (diffMin < 1) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;
    return then.toLocaleDateString();
}

export default AdminDashboard;
