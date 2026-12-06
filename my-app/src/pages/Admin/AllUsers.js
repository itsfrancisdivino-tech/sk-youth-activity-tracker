import { useState, useEffect } from "react";
import { apiFetch } from "../../api";
import Layout from "../../components/Layout";
import "./AllUsers.css";

const ROLE_LABELS = {
    1: "System Admin",
    2: "SK Official",
    3: "Youth",
};

const ROLE_FILTERS = [
    { value: "", label: "All Roles" },
    { value: "1", label: "System Admins" },
    { value: "2", label: "SK Officials" },
    { value: "3", label: "Youth" },
];

const STATUS_FILTERS = [
    { value: "", label: "All Statuses" },
    { value: "Verified", label: "Verified" },
    { value: "Pending", label: "Pending" },
    { value: "Rejected", label: "Rejected" },
    { value: "Inactive", label: "Inactive" },
];

function AllUsers() {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [roleFilter, setRoleFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const loadUsers = async () => {
        setLoading(true);
        setError("");
        try {
            // Build query string from filters
            const params = new URLSearchParams();
            if (roleFilter) params.append("role", roleFilter);
            if (statusFilter) params.append("status", statusFilter);
            if (searchQuery.trim()) params.append("q", searchQuery.trim());

            const url = `/admin/users${params.toString() ? "?" + params.toString() : ""}`;
            const data = await apiFetch(url);
            setUsers(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadUsers();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roleFilter, statusFilter]);

    // Debounced search
    useEffect(() => {
        const timer = setTimeout(() => {
            loadUsers();
        }, 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery]);

    const clearFilters = () => {
        setRoleFilter("");
        setStatusFilter("");
        setSearchQuery("");
    };

    const hasFilters = roleFilter || statusFilter || searchQuery.trim();

    // Counts
    const counts = {
        total: users.length,
        admin: users.filter((u) => u.Role_ID === 1).length,
        sk: users.filter((u) => u.Role_ID === 2).length,
        youth: users.filter((u) => u.Role_ID === 3).length,
    };

    // Handler to deactivate a user account
    const handleDeactivate = async (userId) => {
        if (!window.confirm("Are you sure you want to deactivate this account? They will no longer be able to log in.")) {
            return;
        }
        try {
            const data = await apiFetch(`/admin/deactivate/${userId}`, {
                method: "POST",
            });
            alert(data.message || "Account deactivated successfully.");
            loadUsers(); // Refresh the user list
        } catch (err) {
            alert(err.message || "Failed to deactivate account.");
        }
    };

    // Handler to reactivate a user account
    const handleReactivate = async (userId) => {
        if (!window.confirm("Are you sure you want to reactivate this account?")) {
            return;
        }
        try {
            const data = await apiFetch(`/admin/reactivate/${userId}`, {
                method: "POST",
            });
            alert(data.message || "Account reactivated successfully.");
            loadUsers(); // Refresh the user list
        } catch (err) {
            alert(err.message || "Failed to reactivate account.");
        }
    };

    return (
        <Layout title="All Users">
            <div className="users-header">
                <div>
                    <h2 className="page-heading">All Users</h2>
                    <p className="page-sub">
                        Every account registered in the system.
                    </p>
                </div>
            </div>

            {/* Stat cards */}
            <div className="stat-row">
                <div className="stat-card">
                    <div className="stat-value">{counts.total}</div>
                    <div className="stat-label">Total</div>
                </div>
                <div className="stat-card stat-admin">
                    <div className="stat-value">{counts.admin}</div>
                    <div className="stat-label">Admins</div>
                </div>
                <div className="stat-card stat-sk">
                    <div className="stat-value">{counts.sk}</div>
                    <div className="stat-label">SK Officials</div>
                </div>
                <div className="stat-card stat-youth">
                    <div className="stat-value">{counts.youth}</div>
                    <div className="stat-label">Youth</div>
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
                        placeholder="Search by name, username, or email..."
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
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                >
                    {ROLE_FILTERS.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                </select>

                <select
                    className="filter-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                >
                    {STATUS_FILTERS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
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
                <p className="loading-text">Loading users...</p>
            ) : users.length === 0 ? (
                <div className="empty-state">
                    {hasFilters ? (
                        <>
                            <p>No users match your filters.</p>
                            <button className="btn-secondary" onClick={clearFilters}>
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <p>No users yet.</p>
                    )}
                </div>
            ) : (
                <div className="table-wrap">
                    <table className="users-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Username</th>
                                <th>Role</th>
                                <th>Status</th>
                                <th>Details</th>
                                <th>Verified</th>
                                <th>Last Active</th>
                                <th>Actions</th> {/* <-- ADDED: Actions Header */}
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((u) => (
                                <tr key={u.User_ID}>
                                    <td>
                                        <div className="user-name">
                                            {u.FirstName} {u.MiddleName ? `${u.MiddleName} ` : ""}{u.LastName}
                                            {u.Extension ? ` ${u.Extension}` : ""}
                                        </div>
                                        <div className="user-email">{u.Email}</div>
                                    </td>
                                    <td>
                                        <span className="username">@{u.UserName}</span>
                                    </td>
                                    <td>
                                        <span className={"role-badge role-" + u.Role_ID}>
                                            {ROLE_LABELS[u.Role_ID]}
                                        </span>
                                    </td>
                                    <td>
                                        <span className={"status-badge status-" + u.Status.toLowerCase()}>
                                            {u.Status}
                                        </span>
                                    </td>
                                    <td className="details-cell">
                                        {u.Role_ID === 3 && u.Purok && (
                                            <>
                                                <div>{u.Purok}</div>
                                                <div className="sub-detail">{u.Youth_Classification}</div>
                                            </>
                                        )}
                                        {u.Role_ID === 2 && u.Position && (
                                            <>
                                                <div>{u.Position}</div>
                                                <div className="sub-detail">{u.Term}</div>
                                            </>
                                        )}
                                        {u.Role_ID === 1 && (
                                            <span className="sub-detail">—</span>
                                        )}
                                    </td>
                                    <td className="verified-cell">
                                        {u.Verified_At
                                            ? new Date(u.Verified_At).toLocaleDateString()
                                            : <span className="sub-detail">—</span>}
                                    </td>

                                    {/* In your table data cells (<tbody>) */}
                                    <td className="verified-cell">
                                        {u.Last_Login ? (
                                            <div>{new Date(u.Last_Login).toLocaleDateString()}</div>
                                        ) : (
                                            <span className="sub-detail" style={{ color: "#e11d48" }}>Never logged in</span>
                                        )}
                                    </td>
                                    {/* <-- ADDED: Actions Cell with Conditional Buttons --> */}
                                    <td className="actions-cell">
                                        {u.Status === "Inactive" ? (
                                            <button
                                                className="btn-reactivate"
                                                onClick={() => handleReactivate(u.User_ID)}
                                            >
                                                Reactivate
                                            </button>
                                        ) : u.Status === "Verified" ? (
                                            <button
                                                className="btn-deactivate"
                                                onClick={() => handleDeactivate(u.User_ID)}
                                            >
                                                Deactivate
                                            </button>
                                        ) : (
                                            <span className="sub-detail">—</span>
                                        )}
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

export default AllUsers;