import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch, getAssetUrl } from "../../api";
import Layout from "../../components/Layout";
import { Clock3, MapPin } from "lucide-react";
import "./MyParticipation.css";

function MyParticipation() {
    const navigate = useNavigate();

    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [filter, setFilter] = useState("all"); // all | attended | absent

    useEffect(() => {
        (async () => {
            try {
                const data = await apiFetch("/attendance/mine");
                setRecords(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    const filtered = records.filter((r) => {
        if (filter === "attended") return ["Present", "Late"].includes(r.Status);
        if (filter === "absent") return ["Absent", "Excused"].includes(r.Status);
        return true;
    });

    const stats = {
        total: records.length,
        attended: records.filter((r) => ["Present", "Late"].includes(r.Status)).length,
        absent: records.filter((r) => r.Status === "Absent").length,
        excused: records.filter((r) => r.Status === "Excused").length,
    };

    return (
        <Layout title="My Participation">
            <div className="part-header">
                <div>
                    <h2 className="page-heading">My Participation</h2>
                    <p className="page-sub">
                        Your attendance history across all SK activities.
                    </p>
                </div>
            </div>

            {/* Stats row */}
            <div className="stats-row">
                <div className="stat-card">
                    <div className="stat-value">{stats.total}</div>
                    <div className="stat-label">Activity Days</div>
                </div>
                <div className="stat-card stat-success">
                    <div className="stat-value">{stats.attended}</div>
                    <div className="stat-label">Attended</div>
                </div>
                <div className="stat-card stat-error">
                    <div className="stat-value">{stats.absent}</div>
                    <div className="stat-label">Absent</div>
                </div>
                <div className="stat-card stat-info">
                    <div className="stat-value">{stats.excused}</div>
                    <div className="stat-label">Excused</div>
                </div>
            </div>

            {/* Filter tabs */}
            <div className="filter-bar">
                <button
                    className={"filter-btn" + (filter === "all" ? " active" : "")}
                    onClick={() => setFilter("all")}
                >
                    All ({stats.total})
                </button>
                <button
                    className={"filter-btn" + (filter === "attended" ? " active" : "")}
                    onClick={() => setFilter("attended")}
                >
                    Attended ({stats.attended})
                </button>
                <button
                    className={"filter-btn" + (filter === "absent" ? " active" : "")}
                    onClick={() => setFilter("absent")}
                >
                    Absent / Excused ({stats.absent + stats.excused})
                </button>
            </div>

            {error && <div className="error-msg">{error}</div>}

            {loading ? (
                <p className="loading-text">Loading your participation history...</p>
            ) : filtered.length === 0 ? (
                <div className="empty-state">
                    {records.length === 0 ? (
                        <p>You haven't participated in any activities yet.</p>
                    ) : (
                        <p>No records match this filter.</p>
                    )}
                </div>
            ) : (
                <div className="records-list">
                    {filtered.map((r) => (
                        <RecordCard
                            key={r.Attendance_ID}
                            record={r}
                            onClick={() => navigate(`/youth/activities/${r.Activity_ID}`)}
                        />
                    ))}
                </div>
            )}
        </Layout>
    );
}

function RecordCard({ record, onClick }) {
    const dateObj = new Date(record.Attendance_Date || record.Activity_Date);
    const month = dateObj.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const day = dateObj.getDate();
    const year = dateObj.getFullYear();

    const statusClass = `status-${record.Status.toLowerCase()}`;

    return (
        <article className="participation-card" onClick={onClick} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); } }} role="link" tabIndex={0}>
            <div className="participation-card-banner">
                <span className="participation-banner-fallback">SK <span>YOUTH ACTIVITY</span></span>
                {record.Banner_Path && <img src={getAssetUrl(record.Banner_Path)} alt={`${record.Title} banner`} />}
            </div>

            <div className="participation-card-content">
                <div className="participation-date">
                    <div className="participation-month">{month}</div>
                    <div className="participation-day">{day}</div>
                    <div className="participation-year">{year}</div>
                </div>
                <div className="participation-card-body">
                    <div className="participation-card-top">
                        <span className="participation-category">{record.Category}</span>
                        <span className={"participation-status " + statusClass}>{record.Status}</span>
                    </div>
                    <h3 className="participation-title">{record.Title}</h3>
                    <div className="participation-meta">
                        <span><Clock3 size={14} /> {formatTime(record.Start_Time)} – {formatTime(record.End_Time)}</span>
                        <span><MapPin size={14} /> {record.Venue}</span>
                    </div>
                    <div className="participation-punches">
                        <span>Time in: {formatPunch(record.Time_In_At)}</span>
                        <span>Time out: {formatPunch(record.Time_Out_At)}</span>
                    </div>
                </div>
            </div>
        </article>
    );
}

function formatTime(time) {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
}

function formatPunch(value) {
    return value ? new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Not recorded";
}

export default MyParticipation;
