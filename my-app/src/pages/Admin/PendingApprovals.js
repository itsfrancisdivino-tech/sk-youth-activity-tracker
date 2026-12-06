import { useState, useEffect } from "react";
import { apiFetch } from "../../api";
import Layout from "../../components/Layout";
import "./PendingApprovals.css";

function PendingApprovals() {
    const [pending, setPending] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionMsg, setActionMsg] = useState("");

    const loadPending = async () => {
        setLoading(true);
        setError("");
        try {
            const data = await apiFetch("/pending");
            setPending(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadPending();
    }, []);

    const handleApprove = async (userId, userName) => {
        setActionMsg("");
        try {
            await apiFetch(`/approve/${userId}`, { method: "POST" });
            setActionMsg(`✅ ${userName} has been approved.`);
            loadPending();
        } catch (err) {
            setActionMsg(`❌ ${err.message}`);
        }
    };

    const handleReject = async (userId, userName) => {
        if (!window.confirm(`Reject ${userName}'s account?`)) return;
        setActionMsg("");
        try {
            await apiFetch(`/reject/${userId}`, { method: "POST" });
            setActionMsg(`⚠️ ${userName} has been rejected.`);
            loadPending();
        } catch (err) {
            setActionMsg(`❌ ${err.message}`);
        }
    };

    return (
        <Layout title="Pending Approvals">
            <h2 className="dashboard-heading">Pending Youth Accounts</h2>
            <p className="dashboard-sub">Review and approve new youth registrations.</p>

            {actionMsg && <div className="action-msg">{actionMsg}</div>}
            {error && <div className="error-msg">{error}</div>}

            {loading ? (
                <p className="loading-text">Loading pending accounts...</p>
            ) : pending.length === 0 ? (
                <div className="empty-state">
                    <p>No pending accounts. 🎉</p>
                </div>
            ) : (
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Username</th>
                                <th>Purok</th>
                                <th>Classification</th>
                                <th>Birthday</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pending.map((p) => (
                                <tr key={p.User_ID}>
                                    <td>{p.FirstName} {p.MiddleName} {p.LastName}</td>
                                    <td>{p.UserName}</td>
                                    <td>{p.Purok}</td>
                                    <td>{p.Youth_Classification}</td>
                                    <td>{new Date(p.Birthday).toLocaleDateString()}</td>
                                    <td>
                                        <button
                                            onClick={() => handleApprove(p.User_ID, p.UserName)}
                                            className="btn-approve"
                                        >
                                            Approve
                                        </button>
                                        <button
                                            onClick={() => handleReject(p.User_ID, p.UserName)}
                                            className="btn-reject"
                                        >
                                            Reject
                                        </button>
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

export default PendingApprovals;