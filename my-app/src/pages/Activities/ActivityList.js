import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch, getAssetUrl } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import { CalendarDays, Clock3, MapPin, Search } from "lucide-react";
import "./ActivityList.css";

const CATEGORIES = [
    "All",
    "Environmental",
    "Sports",
    "Educational",
    "Cultural",
    "Health",
    "Livelihood",
    "Others",
];

function ActivityList() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [activities, setActivities] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [timeFilter, setTimeFilter] = useState("all");
    const [categoryFilter, setCategoryFilter] = useState("All");
    const [searchQuery, setSearchQuery] = useState("");

    const canManage = user?.role_id === 2;

    const basePath =
        user?.role_id === 1 ? "/admin/activities" :
            user?.role_id === 2 ? "/official/activities" :
                "/youth/activities";

    const loadActivities = async () => {
        setLoading(true);
        setError("");
        try {
            const data = await apiFetch("/activities");
            setActivities(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadActivities();
    }, []);

    // Apply all filters
    const filtered = activities.filter((a) => {
        // Time filter (FIXED: Use End_Time so ongoing events stay in Upcoming)
        const actDateObj = new Date(a.Activity_End_Date || a.Activity_Date);
        const y = actDateObj.getFullYear();
        const m = String(actDateObj.getMonth() + 1).padStart(2, '0');
        const d = String(actDateObj.getDate()).padStart(2, '0');
        const localDateStr = `${y}-${m}-${d}`;
        
        // Create exact local END time
        const activityEndTime = new Date(`${localDateStr}T${a.Last_Session_End_Time || a.End_Time}`);
        const now = new Date();

        if (timeFilter === "upcoming" && activityEndTime < now) return false;
        if (timeFilter === "past" && activityEndTime >= now) return false;
        if (timeFilter === "mine" && a.Created_By !== user?.id) return false;

        // Category filter
        if (categoryFilter !== "All" && a.Category !== categoryFilter) return false;

        // Search filter (title or venue, case-insensitive)
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            const titleMatch = a.Title.toLowerCase().includes(q);
            const venueMatch = a.Venue.toLowerCase().includes(q);
            if (!titleMatch && !venueMatch) return false;
        }

        return true;
    });

    const hasActiveFilters =
        timeFilter !== "all" ||
        categoryFilter !== "All" ||
        searchQuery.trim() !== "";

    const clearAllFilters = () => {
        setTimeFilter("all");
        setCategoryFilter("All");
        setSearchQuery("");
    };

    return (
        <Layout title="Activities">
            <div className="activity-header">
                <div>
                    <h2 className="page-heading">Activities</h2>
                    <p className="page-sub">
                        {canManage
                            ? "Manage activities and track participation."
                            : "Browse upcoming and past SK activities."}
                    </p>
                </div>

                {canManage && (
                    <button
                        className="btn-create"
                        onClick={() => navigate(`${basePath}/new`)}
                    >
                        <span className="btn-create-icon">+</span>
                        New Activity
                    </button>
                )}
            </div>

            {/* Search + Category row */}
            <div className="search-row">
                <div className="search-box">
                    <span className="search-icon"><Search size={16} /></span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by title or venue..."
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
                    className="category-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                >
                    {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                            {c === "All" ? "All Categories" : c}
                        </option>
                    ))}
                </select>
            </div>

            {/* Time filter row */}
            <div className="filter-bar">
                <button
                    className={"filter-btn" + (timeFilter === "all" ? " active" : "")}
                    onClick={() => setTimeFilter("all")}
                >
                    All
                </button>
                <button
                    className={"filter-btn" + (timeFilter === "upcoming" ? " active" : "")}
                    onClick={() => setTimeFilter("upcoming")}
                >
                    Upcoming
                </button>
                <button
                    className={"filter-btn" + (timeFilter === "past" ? " active" : "")}
                    onClick={() => setTimeFilter("past")}
                >
                    Past
                </button>
                {canManage && (
                    <button
                        className={"filter-btn" + (timeFilter === "mine" ? " active" : "")}
                        onClick={() => setTimeFilter("mine")}
                    >
                        My Activities
                    </button>
                )}

                {hasActiveFilters && (
                    <button className="clear-filters" onClick={clearAllFilters}>
                        Clear all filters
                    </button>
                )}
            </div>

            {error && <div className="error-msg">{error}</div>}

            {loading ? (
                <p className="loading-text">Loading activities...</p>
            ) : filtered.length === 0 ? (
                <div className="empty-state">
                    {hasActiveFilters ? (
                        <>
                            <p>No activities match your filters.</p>
                            <button className="btn-secondary" onClick={clearAllFilters}>
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <p>No activities yet.</p>
                    )}
                </div>
            ) : (
                <div className="activity-grid">
                    {filtered.map((a) => (
                        <ActivityCard
                            key={a.Activity_ID}
                            activity={a}
                            onClick={() => navigate(`${basePath}/${a.Activity_ID}`)}
                        />
                    ))}
                </div>
            )}
        </Layout>
    );
}

function ActivityCard({ activity, onClick }) {
    const dateObj = new Date(activity.Activity_Date);
    const month = dateObj.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const day = dateObj.getDate();
    const year = dateObj.getFullYear();

    const statusClass = `status-${activity.Status.toLowerCase()}`;

    return (
        <div className="activity-card" onClick={onClick}>
            <div className="activity-card-banner">
                <span className="activity-banner-fallback">SK <span>YOUTH ACTIVITY</span></span>
                {activity.Banner_Path && <img src={getAssetUrl(activity.Banner_Path)} alt={`${activity.Title} banner`} />}
            </div>

            <div className="activity-card-content">
                <div className="activity-card-left">
                    <div className="date-badge">
                        <div className="date-month">{month}</div>
                        <div className="date-day">{day}</div>
                        <div className="date-year">{year}</div>
                    </div>
                </div>
                <div className="activity-card-body">
                <div className="activity-card-top">
                    <span className="category-tag">{activity.Category}</span>
                    <span className={"status-tag " + statusClass}>
                        {activity.Status}
                    </span>
                </div>

                <h3 className="activity-title">{activity.Title}</h3>

                <div className="activity-meta">
                    {activity.Activity_End_Date && String(activity.Activity_End_Date).slice(0, 10) !== String(activity.Activity_Date).slice(0, 10) && <span className="meta-item"><CalendarDays size={14} /> Through {new Date(activity.Activity_End_Date).toLocaleDateString()}</span>}
                    <span className="meta-item">
                        <Clock3 size={14} /> {formatTime(activity.Start_Time)} – {formatTime(activity.End_Time)}{activity.Activity_End_Date && String(activity.Activity_End_Date).slice(0, 10) !== String(activity.Activity_Date).slice(0, 10) ? " each day" : ""}
                    </span>
                    <span className="meta-item">
                        <MapPin size={14} /> {activity.Venue}
                    </span>
                </div>

                <div className="activity-creator">
                    By {activity.FirstName} {activity.LastName}
                    {activity.Extension ? ` ${activity.Extension}` : ""}
                </div>
                </div>
            </div>
        </div>
    );
}

function formatTime(time) {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
}

export default ActivityList;
