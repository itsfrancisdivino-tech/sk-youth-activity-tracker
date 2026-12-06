import { NavLink, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../AuthContext";
import ConfirmModal from "./ConfirmModal";
import {
    LayoutDashboard,
    Users,
    Calendar,
    Megaphone,
    ClipboardCheck,
    BarChart3,
    History,
    Shield,
    LogOut,
    PanelLeftClose,
    PanelLeftOpen,
    UserPlus,
    User,
} from "lucide-react";

// Menu items per role
const MENUS = {
    1: [
        { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true, section: "Overview" },
        { to: "/admin/approvals", label: "Pending Approvals", icon: ClipboardCheck, section: "People" },
        { to: "/admin/users", label: "All Users", icon: Users, section: "People" },
        { to: "/admin/create-official", label: "Create Official", icon: UserPlus, section: "People" },
        { to: "/admin/activities", label: "Activities", icon: Calendar, section: "Community" },
        { to: "/admin/announcements", label: "Announcements", icon: Megaphone, section: "Community" },
        { to: "/admin/logs", label: "Audit Logs", icon: Shield, section: "System" },
        { to: "/profile", label: "My Profile", icon: User, section: "Account" },
    ],
    2: [
        { to: "/official", label: "Dashboard", icon: LayoutDashboard, end: true, section: "Overview" },
        { to: "/official/activities", label: "My Activities", icon: Calendar, section: "Programs" },
        { to: "/official/announcements", label: "Announcements", icon: Megaphone, section: "Programs" },
        { to: "/official/attendance", label: "Take Attendance", icon: ClipboardCheck, section: "Operations" },
        { to: "/official/reports", label: "Reports", icon: BarChart3, section: "Operations" },
        { to: "/profile", label: "My Profile", icon: User, section: "Account" },
    ],
    3: [
        { to: "/youth", label: "Dashboard", icon: LayoutDashboard, end: true, section: "Overview" },
        { to: "/youth/activities", label: "Activities", icon: Calendar, section: "Explore" },
        { to: "/youth/announcements", label: "Announcements", icon: Megaphone, section: "Explore" },
        { to: "/youth/participation", label: "My Participation", icon: History, section: "My SK" },
        { to: "/profile", label: "My Profile", icon: User, section: "My SK" },
    ],
};

function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

    const menu = MENUS[user?.role_id] || MENUS[3];
    const initial = (user?.username || "?").charAt(0).toUpperCase();

    const handleLogoutClick = () => {
        setShowLogoutConfirm(true); // Opens the modal
    };

    const confirmLogout = () => {
        setShowLogoutConfirm(false); // Closes the modal
        logout();                    // Clears auth context
        navigate("/login");          // Redirects
    };

    const handleNavClick = () => {
        // Close mobile sidebar when a link is clicked
        if (mobileOpen) onCloseMobile();
    };

    return (
        <>
            <aside
                className={
                    "sidebar" +
                    (collapsed ? " collapsed" : "") +
                    (mobileOpen ? " open" : "")
                }
            >
                <div className="sidebar-header">
                    <div className="sidebar-logo">
                        <img
                            src="/sk-logo.png"
                            alt="SK"
                            onError={(e) => { e.target.style.display = "none"; }}
                        />
                    </div>
                    <div className="sidebar-brand">
                        <div className="sidebar-brand-title">SK Youth Activity Tracker</div>
                        <div className="sidebar-brand-sub">Bago City · SK</div>
                    </div>
                    <button
                        className="sidebar-toggle"
                        onClick={onToggleCollapse}
                        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        title={collapsed ? "Expand" : "Collapse"}
                    >
                        {collapsed
                            ? <PanelLeftOpen size={18} />
                            : <PanelLeftClose size={18} />}
                    </button>
                </div>

                <nav className="sidebar-nav">
                    {menu.map((item, index) => {
                        const Icon = item.icon;
                        const showSection = index === 0 || menu[index - 1].section !== item.section;
                        return <div key={item.to} className="nav-group">
                            {showSection && <div className="nav-section-label">{item.section}</div>}
                            <NavLink to={item.to} end={item.end} onClick={handleNavClick} className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
                                <span className="icon"><Icon size={18} /></span>
                                <span className="nav-label">{item.label}</span>
                            </NavLink>
                        </div>;
                    })}
                </nav>

                <div className="sidebar-footer">
                    <div className="sidebar-user">
                        <div className="sidebar-avatar">{initial}</div>
                        <div className="sidebar-user-info">
                            <div className="sidebar-user-name">{user?.username}</div>
                            <div className="sidebar-user-role">{user?.role}</div>
                        </div>
                    </div>
                    <button className="sidebar-logout" onClick={handleLogoutClick}>
                        <span className="icon">
                            <LogOut size={18} />
                        </span>
                        <span className="nav-label">Logout</span>
                    </button>
                </div>
            </aside>

            <ConfirmModal
                open={showLogoutConfirm}
                title="Log out?"
                message="Are you sure you want to log out of your account?"
                confirmText="Yes, Log Out"
                cancelText="Cancel"
                variant="danger"
                onConfirm={confirmLogout}
                onCancel={() => setShowLogoutConfirm(false)}
            />
        </>
    );
}

export default Sidebar;
