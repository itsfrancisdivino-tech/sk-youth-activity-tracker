import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import ConfirmModal from "../../components/ConfirmModal";
import "./AnnouncementDetail.css";
import "../DetailActions.css";

function AnnouncementDetail() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams();

    const [announcement, setAnnouncement] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);

    const basePath =
        user?.role_id === 1 ? "/admin/announcements" :
        user?.role_id === 2 ? "/official/announcements" :
        "/youth/announcements";

    const isOwner = user?.role_id === 2 && announcement?.Created_By === user?.id;

    useEffect(() => {
        (async () => {
            try {
                const data = await apiFetch(`/announcements/${id}`);
                setAnnouncement(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [id]);

    const handleDelete = async () => {
        setActionError("");
        setConfirmDelete(false);
        try {
            await apiFetch(`/announcements/${id}`, { method: "DELETE" });
            navigate(basePath);
        } catch (err) {
            setActionError(err.message);
        }
    };

    if (loading) {
        return (
            <Layout title="Announcement">
                <p className="loading-text">Loading...</p>
            </Layout>
        );
    }

    if (error || !announcement) {
        return (
            <Layout title="Announcement">
                <div className="error-msg">{error || "Not found."}</div>
                <button className="btn-secondary" onClick={() => navigate(basePath)}>
                    ← Back
                </button>
            </Layout>
        );
    }

    const dateObj = new Date(announcement.Date_Posted);
    const dateStr = dateObj.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });

    const statusClass = `status-${announcement.Status.toLowerCase()}`;

    return (
        <Layout title="Announcement">
            <button className="back-link" onClick={() => navigate(basePath)}>
                ← Back to Announcements
            </button>

            <div className="detail-card">
                <div className="detail-header">
                    <div className="detail-badges">
                        <span className={"status-tag " + statusClass}>
                            {announcement.Status}
                        </span>
                    </div>

                    {isOwner && (
                        <div className="detail-actions">
                            <button
                                className="btn-primary"
                                onClick={() => navigate(`${basePath}/${id}/edit`)}
                            >
                                Edit
                            </button>
                            <button
                                className="btn-danger"
                                onClick={() => setConfirmDelete(true)}
                            >
                                Delete
                            </button>
                        </div>
                    )}
                </div>

                <h1 className="detail-title">{announcement.Title}</h1>

                <p className="detail-meta">
                    Posted by <strong>{announcement.CreatorFirst} {announcement.CreatorLast}{announcement.CreatorExt ? ` ${announcement.CreatorExt}` : ""}</strong> on {dateStr}
                </p>

                {announcement.RelatedActivityTitle && (
                    <div className="related-activity">
                        <span className="related-label">Related Activity:</span>
                        <span className="related-title">{announcement.RelatedActivityTitle}</span>
                    </div>
                )}

                {actionError && <div className="error-msg">{actionError}</div>}

                <div className="detail-content">
                    {announcement.Content}
                </div>
            </div>

            <ConfirmModal
                open={confirmDelete}
                title="Delete this announcement?"
                message="This action cannot be undone. The announcement will be permanently removed."
                confirmText="Delete Permanently"
                cancelText="Cancel"
                variant="danger"
                onConfirm={handleDelete}
                onCancel={() => setConfirmDelete(false)}
            />
        </Layout>
    );
}

export default AnnouncementDetail;
