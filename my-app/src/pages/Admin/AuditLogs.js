import { useState, useEffect } from "react";
import { apiFetch } from "../../api";
import Layout from "../../components/Layout";
import "./AuditLogs.css";

const ACTION_FILTERS = [
    { value: "", label: "All Actions" },
    { value: "CREATE", label: "Create" },
    { value: "UPDATE", label: "Update" },
    { value: "DELETE", label: "Delete" },
    { value: "APPROVE", label: "Approve" },
    { value: "REJECT", label: "Reject" },
];

const ENTITY_FILTERS = [
    { value: "", label: "All Entities" },
    { value: "User", label: "User" },
    { value: "Activity", label: "Activity" },
    { value: "Announcement", label: "Announcement" },
    { value: "Attendance", label: "Attendance" },
];

const ROLE_LABELS = {
    1: "System Admin",
    2: "SK Official",
    3: "Youth",
};

function parseDetails(value) {
    if (!value) return {};
    if (typeof value === "object") return value;
    try { return JSON.parse(value); } catch { return {}; }
}

function getActionLabel(action, entity) {
    const a = String(action || "").toLowerCase();
    const e = String(entity || "").toLowerCase();
    if (e === "activity") return ({ create: "Created activity", update: "Updated activity", delete: "Deleted activity" })[a] || `${action} ${entity}`;
    if (e === "attendance") return ({ create: "Recorded attendance", update: "Updated attendance" })[a] || `${action} ${entity}`;
    if (e === "announcement") return ({ create: "Posted announcement", update: "Updated announcement", delete: "Deleted announcement" })[a] || `${action} ${entity}`;
    if (e === "user") return ({ approve: "Approved account", reject: "Rejected account", create: "Created account", update: "Updated account" })[a] || `${action} ${entity}`;
    return `${action} ${entity}`;
}

function formatAuditValue(value) {
    if (value === null || value === undefined || value === "") return "empty";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(" · ");
    return String(value);
}

function AuditLogs() {
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [actionFilter, setActionFilter] = useState("");
    const [entityFilter, setEntityFilter] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const loadLogs = async () => {
        setLoading(true);
        setError("");
        try {
            const params = new URLSearchParams();
            if (actionFilter) params.append("action", actionFilter);
            if (entityFilter) params.append("entity", entityFilter);
            if (searchQuery.trim()) params.append("q", searchQuery.trim());

            const url = `/admin/logs${params.toString() ? "?" + params.toString() : ""}`;
            const data = await apiFetch(url);
            setLogs(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadLogs();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [actionFilter, entityFilter]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadLogs();
        }, 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery]);

    const clearFilters = () => {
        setActionFilter("");
        setEntityFilter("");
        setSearchQuery("");
    };

    const hasFilters = actionFilter || entityFilter || searchQuery.trim();

    return (
        <Layout title="Audit Logs">
            <div className="logs-header">
                <div>
                    <h2 className="page-heading">Audit Logs</h2>
                    <p className="page-sub">
                        Every action recorded in the system, newest first.
                    </p>
                </div>
            </div>

            {/* Filters */}
            <div className="filter-row">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by actor or target..."
                    />
                    {searchQuery && (
                        <button
                            className="search-clear"
                            onClick={() => setSearchQuery("")}
                            aria-label="Clear search"
                        >
                            ✕
                        </button>
                    )}
                </div>

                <select
                    className="filter-select"
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                >
                    {ACTION_FILTERS.map((a) => (
                        <option key={a.value} value={a.value}>{a.label}</option>
                    ))}
                </select>

                <select
                    className="filter-select"
                    value={entityFilter}
                    onChange={(e) => setEntityFilter(e.target.value)}
                >
                    {ENTITY_FILTERS.map((e) => (
                        <option key={e.value} value={e.value}>{e.label}</option>
                    ))}
                </select>

                {hasFilters && (
                    <button className="btn-clear" onClick={clearFilters}>
                        Clear
                    </button>
                )}
            </div>

            {error && <div className="error-msg">{error}</div>}

            {loading ? (
                <p className="loading-text">Loading logs...</p>
            ) : logs.length === 0 ? (
                <div className="empty-state">
                    {hasFilters ? (
                        <>
                            <p>No log entries match your filters.</p>
                            <button className="btn-secondary" onClick={clearFilters}>
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <p>No activity recorded yet.</p>
                    )}
                </div>
            ) : (
                <div className="table-wrap">
                    <table className="logs-table">
                        <thead>
                            <tr>
                                <th style={{ width: 140 }}>When</th>
                                <th>Who</th>
                                <th>Action Details</th>
                                <th style={{ width: 100 }}>Target ID</th>
                            </tr>
                        </thead>
                        <tbody>
                            {logs.map((log) => (
                                <tr key={log.Log_ID}>
                                    <td className="timestamp-cell">
                                        {formatDateTime(log.Timestamp)}
                                    </td>
                                    <td>
                                        <div className="user-name">
                                            {log.FirstName} {log.MiddleName ? `${log.MiddleName} ` : ""}{log.LastName}
                                            {log.Extension ? ` ${log.Extension}` : ""}
                                        </div>
                                        <div className="user-meta">
                                            <span className="username">@{log.UserName}</span>
                                            <span className={"role-mini role-" + log.Role_ID}>
                                                {ROLE_LABELS[log.Role_ID]}
                                            </span>
                                        </div>
                                    </td>
                                                                        <td>
                                        {(() => {
                                            const details = parseDetails(log.Details);
                                            const changes = Array.isArray(details.changes) ? details.changes : [];
                                            return <div className="audit-action-cell">
                                                <span className={"action-badge action-" + String(log.Action || "").toLowerCase()}>
                                                    {details.event || getActionLabel(log.Action, log.Entity)}
                                                </span>
                                                <div className="audit-target-label">{log.Target_Label || `${log.Entity} #${log.Entity_ID}`}</div>
                                                {details.summary && <div className="audit-summary">{details.summary}</div>}
                                                {(changes.length > 0 || details.reason) && <details className="audit-detail-toggle">
                                                    <summary>View details{changes.length ? ` (${changes.length})` : ""}</summary>
                                                    {changes.length > 0 && <ul>{changes.map((change, index) => <li key={`${change.field}-${index}`}>
                                                        <strong>{change.field}</strong>{change.changed ? " changed" : `: ${formatAuditValue(change.from)} → ${formatAuditValue(change.to)}`}
                                                    </li>)}</ul>}
                                                    {details.reason && <p><strong>Reason:</strong> {details.reason}</p>}
                                                </details>}
                                            </div>;
                                        })()}
                                    </td>
                                    <td className="entity-id">
                                        #{log.Entity_ID}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Layout>
    );
}

function formatDateTime(iso) {
    const d = new Date(iso);
    const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return `${date} · ${time}`;
}

export default AuditLogs;