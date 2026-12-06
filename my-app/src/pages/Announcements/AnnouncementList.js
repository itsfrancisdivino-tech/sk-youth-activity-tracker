import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import { Megaphone, Search, ArrowUpRight, CalendarDays } from "lucide-react";
import "./AnnouncementList.css";

function AnnouncementList() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [announcements, setAnnouncements] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const canManage = user?.role_id === 2;

    const basePath =
        user?.role_id === 1 ? "/admin/announcements" :
            user?.role_id === 2 ? "/official/announcements" :
                "/youth/announcements";

    const loadAnnouncements = async () => {
        setLoading(true);
        setError("");
        try {
            const data = await apiFetch("/announcements");
            setAnnouncements(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAnnouncements();
    }, []);

    const filtered = announcements.filter((a) => {

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            const titleMatch = a.Title.toLowerCase().includes(q);
            const contentMatch = a.Content.toLowerCase().includes(q);
            if (!titleMatch && !contentMatch) return false;
        }

        return true;
    });

    const hasActiveFilters = searchQuery.trim() !== "";

    const clearAllFilters = () => {
        setSearchQuery("");
    };

    return (
        <Layout title="Announcements">
            <div className="announcement-header">
                <div>
                    <h2 className="page-heading">Announcements</h2>
                    <p className="page-sub">
                        {canManage
                            ? "Post and manage announcements for the community."
                            : "Stay updated with the latest news and updates."}
                    </p>
                </div>

                {canManage && (
                    <button
                        className="btn-create"
                        onClick={() => navigate(`${basePath}/new`)}
                    >
                        <span className="btn-create-icon">+</span>
                        New Announcement
                    </button>
                )}
            </div>

            <div className="search-row">
                <div className="search-box">
                    <span className="search-icon"><Search size={16} /></span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search announcements..."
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

                {hasActiveFilters && (
                    <button className="clear-filters" onClick={clearAllFilters}>
                        Clear filters
                    </button>
                )}
            </div>

            {error && <div className="error-msg">{error}</div>}

            {loading ? (
                <p className="loading-text">Loading announcements...</p>
            ) : filtered.length === 0 ? (
                <div className="empty-state">
                    {hasActiveFilters ? (
                        <>
                            <p>No announcements match your filters.</p>
                            <button className="btn-secondary" onClick={clearAllFilters}>
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <p>No announcements yet.</p>
                    )}
                </div>
            ) : (
                <div className="announcement-list">
                    {filtered.map((a) => (
                        <AnnouncementCard
                            key={a.Announcement_ID}
                            announcement={a}
                            onClick={() => navigate(`${basePath}/${a.Announcement_ID}`)}
                        />
                    ))}
                </div>
            )}
        </Layout>
    );
}

function AnnouncementCard({ announcement, onClick }) {
    const dateObj = new Date(announcement.Date_Posted);
    const dateStr = dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });

    const statusClass = `status-${announcement.Status.toLowerCase()}`;

    // Truncate content
    const preview = announcement.Content.length > 140
        ? announcement.Content.slice(0, 140) + "..."
        : announcement.Content;

    return (
        <article className="announcement-card" onClick={onClick} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); } }} role="link" tabIndex={0}>
            <div className="announcement-card-top">
                <span className="announcement-mark"><Megaphone size={16} /></span>
                <span className={"status-tag " + statusClass}>
                    {announcement.Status}
                </span>
            </div>

            <h3 className="announcement-title">{announcement.Title}</h3>
            <p className="announcement-preview">{preview}</p>

            <div className="announcement-footer">
                <span className="announcement-meta">
                    By {announcement.FirstName} {announcement.LastName}
                    {announcement.Extension ? ` ${announcement.Extension}` : ""}
                </span>
                <span className="announcement-date"><CalendarDays size={13} />{dateStr}</span>
            </div>
            <span className="announcement-read-more">Read announcement <ArrowUpRight size={14} /></span>
        </article>
    );
}

export default AnnouncementList;
