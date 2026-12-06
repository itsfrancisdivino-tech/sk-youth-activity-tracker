import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import { FileText, Megaphone, Link2, Sparkles, Send } from "lucide-react";
import "./AnnouncementForm.css";

const STATUSES = ["Draft", "Published", "Archived"];

function AnnouncementForm() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams();
    const isEdit = Boolean(id);

    const basePath = "/official/announcements";

    const [form, setForm] = useState({
        title: "",
        content: "",
        status: "Draft",
        activityId: "",
    });

    const [activities, setActivities] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadingData, setLoadingData] = useState(isEdit);
    const [error, setError] = useState("");

    // Load existing if editing, and load list of activities for linking
    useEffect(() => {
        (async () => {
            try {
                // Load activities (for the "link to activity" dropdown)
                const acts = await apiFetch("/activities");
                // Only show SK's own activities (they can only link to own)
                setActivities(acts.filter(a => a.Created_By === user?.id));

                // If editing, load the announcement
                if (isEdit) {
                    const data = await apiFetch(`/announcements/${id}`);
                    setForm({
                        title: data.Title || "",
                        content: data.Content || "",
                        status: data.Status || "Draft",
                        activityId: data.Activity_ID || "",
                    });
                }
            } catch (err) {
                setError(err.message);
            } finally {
                setLoadingData(false);
            }
        })();
    }, [id, isEdit, user?.id]);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        if (error) setError("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!form.title.trim() || !form.content.trim()) {
            setError("Title and content are required.");
            return;
        }

        setLoading(true);

        try {
            const payload = {
                title: form.title,
                content: form.content,
                status: form.status,
                activityId: form.activityId ? Number(form.activityId) : null,
            };

            if (isEdit) {
                await apiFetch(`/announcements/${id}`, {
                    method: "PUT",
                    body: JSON.stringify(payload),
                });
            } else {
                await apiFetch("/announcements", {
                    method: "POST",
                    body: JSON.stringify(payload),
                });
            }

            navigate(basePath);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    if (loadingData) {
        return (
            <Layout title={isEdit ? "Edit Announcement" : "New Announcement"}>
                <p className="loading-text">Loading...</p>
            </Layout>
        );
    }

    return (
        <Layout title={isEdit ? "Edit Announcement" : "New Announcement"}>
            <div className="announcement-form-heading">
                <div className="announcement-form-heading-icon"><Megaphone size={23} /></div>
                <div className="announcement-form-heading-copy">
                    <span className="announcement-form-eyebrow">COMMUNITY UPDATES</span>
                    <h2 className="page-heading">{isEdit ? "Edit Announcement" : "Create an Announcement"}</h2>
                    <p className="page-sub">{isEdit ? "Make updates before sharing this announcement with the community." : "Share useful news, reminders, and opportunities with your SK community."}</p>
                </div>
                <div className="announcement-form-badge"><Sparkles size={15} /> Keep your community in the loop</div>
            </div>

            {error && <div className="error-msg">{error}</div>}

            <div className="announcement-form-layout">
                <form className="form-card announcement-editor-card" onSubmit={handleSubmit} noValidate>
                    <section className="announcement-editor-section">
                        <div className="announcement-section-heading"><span>01</span><div><h3>Announcement details</h3><p>Give your update a clear title and message.</p></div></div>
                        <div className="form-group">
                            <label htmlFor="announcement-title">Title <span className="announcement-required">Required</span></label>
                            <input id="announcement-title" name="title" type="text" value={form.title} onChange={handleChange} placeholder="e.g., SK Registration Now Open" maxLength={150} autoFocus />
                            <div className="announcement-field-hint"><span>Use a short title that tells readers what this is about.</span><span>{form.title.length}/150</span></div>
                        </div>
                        <div className="form-group">
                            <label htmlFor="announcement-content">Message <span className="announcement-required">Required</span></label>
                            <textarea id="announcement-content" name="content" value={form.content} onChange={handleChange} placeholder="Write the details your community needs to know..." rows={7} />
                            <div className="announcement-field-hint"><span>Include dates, locations, or next steps when helpful.</span><span>{form.content.length} characters</span></div>
                        </div>
                    </section>

                    <section className="announcement-editor-section announcement-editor-options">
                        <div className="announcement-section-heading"><span>02</span><div><h3>Sharing options</h3><p>Choose how this update is saved and connect it to an activity if needed.</p></div></div>
                        <div className="announcement-options-grid">
                            <div className="form-group"><label htmlFor="announcement-status">Status</label><select id="announcement-status" name="status" value={form.status} onChange={handleChange}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select><span className="announcement-control-help">Drafts stay private until published.</span></div>
                            <div className="form-group"><label htmlFor="announcement-activity">Link to activity <span className="announcement-optional">Optional</span></label><select id="announcement-activity" name="activityId" value={form.activityId} onChange={handleChange}><option value="">No linked activity</option>{activities.map((a) => <option key={a.Activity_ID} value={a.Activity_ID}>{a.Title}</option>)}</select><span className="announcement-control-help">Help readers find the related program.</span></div>
                        </div>
                    </section>

                    <div className="form-actions">
                        <button type="button" className="btn-secondary" onClick={() => navigate(basePath)} disabled={loading}>Cancel</button>
                        <button type="submit" className="btn-primary" disabled={loading}><Send size={15} />{loading ? "Saving..." : isEdit ? "Save Changes" : form.status === "Draft" ? "Save as Draft" : form.status === "Archived" ? "Archive Announcement" : "Publish Announcement"}</button>
                    </div>
                </form>

                <aside className="announcement-preview-column">
                    <div className="announcement-preview-main">
                        <div className="announcement-preview-heading"><span><FileText size={15} /> LIVE PREVIEW</span><small>How youth will see it</small></div>
                        <section className="announcement-preview-card">
                            <div className="announcement-card-top">
                                <span className="announcement-mark"><Megaphone size={16} /></span>
                                <span className={`status-tag status-${form.status.toLowerCase()}`}>{form.status}</span>
                            </div>
                            <h3 className="announcement-title">{form.title.trim() || "Your announcement title"}</h3>
                            <p className="announcement-preview">{form.content.trim() || "Your announcement message will appear here as you write it."}</p>
                            {form.activityId && <div className="announcement-preview-linked"><Link2 size={14} />{activities.find((item) => String(item.Activity_ID) === String(form.activityId))?.Title || "Linked activity"}</div>}
                        </section>
                    </div>
                    <div className="announcement-writing-tip"><span><Sparkles size={16} /></span><div><strong>A helpful update is easy to act on</strong><p>Put the most important information first, then add any details people need to participate.</p></div></div>
                </aside>
            </div>
        </Layout>
    );
}

export default AnnouncementForm;
