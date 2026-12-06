import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch, getAssetUrl } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import ConfirmModal from "../../components/ConfirmModal";
import "./ActivityDetail.css";
import "../DetailActions.css";

function ActivityDetail() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams();

    const [activity, setActivity] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [confirmAction, setConfirmAction] = useState(null); // 'cancel' | 'delete' | null
    const [summary, setSummary] = useState(null);

    const basePath =
        user?.role_id === 1 ? "/admin/activities" :
            user?.role_id === 2 ? "/official/activities" :
                "/youth/activities";

    const canManage = user?.role_id === 2;
    const isOwner = canManage && activity?.Created_By === user?.id;
    const canEdit = isOwner && activity?.Status !== "Cancelled";
    const canCancel = isOwner && activity?.Status !== "Cancelled" && activity?.Status !== "Completed";
    const canDelete = isOwner;

    useEffect(() => {
        (async () => {
            try {
                const data = await apiFetch(`/activities/${id}`);
                setActivity(data);

                // Fetch summary only for SK + Admin
                if (user?.role_id === 1 || user?.role_id === 2) {
                    try {
                        const sum = await apiFetch(`/activities/${id}/attendance-summary`);
                        setSummary(sum);
                    } catch (_) {
                        // Non-critical
                    }
                }
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [id, user?.role_id]);

    const handleCancel = async () => {
        setActionError("");
        setConfirmAction(null);
        try {
            await apiFetch(`/activities/${id}`, {
                method: "PUT",
                body: JSON.stringify({
                    title: activity.Title,
                    description: activity.Description,
                    category: activity.Category,
                    activityDate: activity.Activity_Date.split("T")[0],
                    activityEndDate: String(activity.Activity_End_Date || activity.Activity_Date).split("T")[0],
                    scheduleMode: activity.Schedule_Mode || "same",
                    dailySchedule: (activity.Daily_Schedule || []).map((day) => ({
                        date: String(day.Session_Date).slice(0, 10),
                        startTime: day.Start_Time,
                        endTime: day.End_Time,
                    })),
                    startTime: activity.Start_Time,
                    endTime: activity.End_Time,
                    venue: activity.Venue,
                    status: "Cancelled",
                }),
            });
            // Reload
            const updated = await apiFetch(`/activities/${id}`);
            setActivity(updated);
        } catch (err) {
            setActionError(err.message);
        }
    };

    const handleDelete = async () => {
        setActionError("");
        setConfirmAction(null);
        try {
            await apiFetch(`/activities/${id}`, { method: "DELETE" });
            navigate(basePath);
        } catch (err) {
            setActionError(err.message);
        }
    };

    if (loading) {
        return (
            <Layout title="Activity Details">
                <p className="loading-text">Loading...</p>
            </Layout>
        );
    }

    if (error || !activity) {
        return (
            <Layout title="Activity Details">
                <div className="error-msg">{error || "Activity not found."}</div>
                <button className="btn-secondary" onClick={() => navigate(basePath)}>
                    ← Back to Activities
                </button>
            </Layout>
        );
    }

    const dateObj = new Date(activity.Activity_Date);
    const month = dateObj.toLocaleString("en-US", { month: "long" });
    const day = dateObj.getDate();
    const year = dateObj.getFullYear();

    const statusClass = `status-${activity.Status.toLowerCase()}`;

    return (
        <Layout title="Activity Details">
            <button className="back-link" onClick={() => navigate(basePath)}>
                ← Back to Activities
            </button>

            <div className="detail-card">
                <div className="activity-detail-banner">
                    <span className="activity-banner-fallback">SK <span>YOUTH ACTIVITY</span></span>
                    {activity.Banner_Path && <img src={getAssetUrl(activity.Banner_Path)} alt={`${activity.Title} banner`} />}
                </div>
                <div className="detail-header">
                    <div className="detail-header-left">
                        <div className="detail-badges">
                            <span className="category-tag">{activity.Category}</span>
                            <span className={"status-tag " + statusClass}>
                                {activity.Status}
                            </span>
                        </div>
                        <h1 className="detail-title">{activity.Title}</h1>
                        <p className="detail-creator">
                            Created by {activity.CreatorFirst} {activity.CreatorLast}
                            {activity.CreatorExt ? ` ${activity.CreatorExt}` : ""}
                        </p>
                    </div>

                    {isOwner && activity.Status !== "Cancelled" && activity.Status !== "Completed" && (
                        <div className="detail-actions">
                            {canEdit && (
                                <button className="btn-primary" onClick={() => navigate(`${basePath}/${id}/edit`)}>
                                    Edit
                                </button>
                            )}
                            {canCancel && (
                                <button className="btn-warning" onClick={() => setConfirmAction("cancel")}>
                                    Cancel Activity
                                </button>
                            )}
                            {canDelete && (
                                <button className="btn-danger" onClick={() => setConfirmAction("delete")}>
                                    Delete
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {actionError && <div className="error-msg" style={{ marginTop: 16 }}>{actionError}</div>}

                <div className="detail-grid">
                    <div className="detail-info">
                        <div className="info-item">
                            <div className="info-label">Date</div>
                            <div className="info-value">
                                {month} {day}, {year}{activity.Activity_End_Date && String(activity.Activity_End_Date).slice(0, 10) !== String(activity.Activity_Date).slice(0, 10) && <> – {new Date(activity.Activity_End_Date).toLocaleDateString()}</>}
                            </div>
                        </div>
                        <div className="info-item">
                            <div className="info-label">Time</div>
                            <div className="info-value">
                                {activity.Schedule_Mode === "custom" ? "Custom times by day" : `${formatTime(activity.Start_Time)} – ${formatTime(activity.End_Time)}${activity.Daily_Schedule?.length > 1 ? " each day" : ""}`}
                            </div>
                        </div>
                        {activity.Daily_Schedule?.length > 1 && <div className="info-item activity-daily-schedule">
                            <div className="info-label">Daily schedule</div>
                            <div className="info-value">{activity.Daily_Schedule.map((session) => <div key={String(session.Session_Date)}>{new Date(`${String(session.Session_Date).slice(0, 10)}T12:00:00`).toLocaleDateString()} · {formatTime(session.Start_Time)} – {formatTime(session.End_Time)}</div>)}</div>
                        </div>}
                        <div className="info-item">
                            <div className="info-label">Venue</div>
                            <div className="info-value">{activity.Venue}</div>
                        </div>
                    </div>

                    {summary && (
                        <div className="attendance-summary">
                            <div className="summary-header">
                                <h3 className="summary-title">Attendance Summary</h3>
                                {user?.role_id === 2 && (
                                    <button
                                        className="btn-view-attendance"
                                        onClick={() => navigate(`/official/attendance?activity=${id}`)}
                                    >
                                        Take Attendance
                                    </button>
                                )}
                            </div>
                            <div className="summary-chips">
                                <div className="summary-chip chip-present">
                                    <span className="chip-value">{summary.present}</span>
                                    <span className="chip-label">Present</span>
                                </div>
                                <div className="summary-chip chip-late">
                                    <span className="chip-value">{summary.late}</span>
                                    <span className="chip-label">Late</span>
                                </div>
                                <div className="summary-chip chip-absent">
                                    <span className="chip-value">{summary.absent}</span>
                                    <span className="chip-label">Absent</span>
                                </div>
                                <div className="summary-chip chip-excused">
                                    <span className="chip-value">{summary.excused}</span>
                                    <span className="chip-label">Excused</span>
                                </div>
                                <div className="summary-chip chip-muted">
                                    <span className="chip-value">{summary.notMarked}</span>
                                    <span className="chip-label">Not Marked</span>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="detail-description">
                        <div className="info-label">Description</div>
                        <p className="description-text">
                            {activity.Description || "No description provided."}
                        </p>
                    </div>
                </div>
            </div>

            <ConfirmModal
                open={confirmAction === "cancel"}
                title="Cancel this activity?"
                message="The activity will be marked as Cancelled. It will remain in the list for record-keeping. You can no longer edit it after cancelling."
                confirmText="Yes, Cancel"
                cancelText="Keep It"
                variant="warning"
                onConfirm={handleCancel}
                onCancel={() => setConfirmAction(null)}
            />

            <ConfirmModal
                open={confirmAction === "delete"}
                title="Delete this activity permanently?"
                message="This action cannot be undone. All data for this activity will be removed."
                confirmText="Delete Permanently"
                cancelText="Cancel"
                variant="danger"
                onConfirm={handleDelete}
                onCancel={() => setConfirmAction(null)}
            />
        </Layout>
    );
}

function formatTime(time) {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
}

export default ActivityDetail;
