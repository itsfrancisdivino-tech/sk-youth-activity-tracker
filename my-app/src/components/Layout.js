import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../api";
import { useAuth } from "../AuthContext";
import Sidebar from "./Sidebar";
import AppFooter from "./AppFooter";
import { Bell, Menu } from "lucide-react";
import "./Layout.css";

function Layout({ children, title }) {
    const { user } = useAuth();
    const navigate = useNavigate();
    // Read the saved preference before the first render. Layout remounts when
    // navigating between pages, so restoring it in an effect briefly expands
    // the sidebar and causes a visible flicker.
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sidebar_collapsed") === "true");
    const [mobileOpen, setMobileOpen] = useState(false);
    
    // Notification states
    const [notifications, setNotifications] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);

    // Fetch notifications if user is youth (Role_ID === 3)
    useEffect(() => {
        if (user?.role_id === 3) {
            fetchNotifications();
        }
    }, [user]);

    const fetchNotifications = async () => {
        try {
            const data = await apiFetch("/notifications");
            setNotifications(data);
        } catch (err) {
            console.error("Failed to load notifications", err);
        }
    };

    const handleNotificationClick = async (notif) => {
        try {
            // Mark as read in backend
            await apiFetch(`/notifications/${notif.Notification_ID}/read`, {
                method: "PUT",
            });
            
            // Update local state
            setNotifications(notifications.map(n => 
                n.Notification_ID === notif.Notification_ID ? { ...n, Is_Read: 1 } : n
            ));
            setShowDropdown(false);

            // Navigate based on type
            if (notif.Type === "Activity") {
                navigate(`/youth/activities/${notif.Reference_ID}`);
            } else if (notif.Type === "Announcement") {
                navigate(`/youth/announcements/${notif.Reference_ID}`);
            }
        } catch (err) {
            console.error("Error marking notification read", err);
        }
    };

    const unreadCount = notifications.filter(n => !n.Is_Read).length;

    const toggleCollapse = () => {
        const next = !collapsed;
        setCollapsed(next);
        localStorage.setItem("sidebar_collapsed", String(next));
    };

    const toggleMobile = () => setMobileOpen((v) => !v);
    const closeMobile = () => setMobileOpen(false);

    return (
        <div className="layout">
            {mobileOpen && (
                <div className="sidebar-backdrop" onClick={closeMobile} />
            )}

            <Sidebar
                collapsed={collapsed}
                onToggleCollapse={toggleCollapse}
                mobileOpen={mobileOpen}
                onCloseMobile={closeMobile}
            />

            <div className="main">
                <div className="topbar">
                    <button
                        className="mobile-toggle"
                        onClick={toggleMobile}
                        aria-label="Open menu"
                    >
                        <Menu size={20} />
                    </button>
                    <div className="topbar-heading-group">
                        <span className="topbar-context">Bago City · Youth Programs</span>
                        <h1 className="topbar-title">{title || "Dashboard"}</h1>
                    </div>

                    {/* Notification Bell (Only for Youth) */}
                    {user?.role_id === 3 && (
                        <div className="notification-container">
                            <button
                                className="notification-bell-btn"
                                onClick={() => setShowDropdown(!showDropdown)}
                                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                            >
                                <Bell size={19} />
                                {unreadCount > 0 && (
                                    <span className="notification-count">
                                        {unreadCount}
                                    </span>
                                )}
                            </button>

                            {/* Dropdown Menu */}
                            {showDropdown && (
                                <div className="notification-dropdown">
                                    <div className="notification-heading">Notifications</div>
                                    {notifications.length === 0 ? (
                                        <div className="notification-empty">
                                            No notifications yet.
                                        </div>
                                    ) : (
                                        notifications.map((n) => (
                                            <div
                                                key={n.Notification_ID}
                                                onClick={() => handleNotificationClick(n)}
                                                className={`notification-item${n.Is_Read ? " is-read" : ""}`}
                                            >
                                                <div className="notification-title">
                                                    {n.Title}
                                                </div>
                                                <div className="notification-message">
                                                    {n.Message}
                                                </div>
                                                <div className="notification-time">
                                                    {new Date(n.Created_At).toLocaleString()}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="content">{children}</div>
                <AppFooter />
            </div>
        </div>
    );
}

export default Layout;
