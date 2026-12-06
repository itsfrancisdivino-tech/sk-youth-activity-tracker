import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Auth
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import LandingPage from "./pages/LandingPage";

// Shared
import ActivityList from "./pages/Activities/ActivityList";

// Admin
import AdminDashboard from "./pages/Admin/AdminDashboard";
import CreateOfficial from "./pages/Admin/CreateOfficial";

// SK Official
import OfficialDashboard from "./pages/Official/OfficialDashboard";

// Youth
import YouthDashboard from "./pages/Youth/YouthDashboard";
import ActivityForm from "./pages/Activities/ActivityForm";
import ActivityDetail from "./pages/Activities/ActivityDetail";
import AnnouncementList from "./pages/Announcements/AnnouncementList";
import AnnouncementForm from "./pages/Announcements/AnnouncementForm";
import AnnouncementDetail from "./pages/Announcements/AnnouncementDetail";
import TakeAttendance from "./pages/Attendance/TakeAttendance";
import MyParticipation from "./pages/Youth/MyParticipation";
import AllUsers from "./pages/Admin/AllUsers";
import AuditLogs from "./pages/Admin/AuditLogs";
import Reports from "./pages/Reports/Reports";
import PendingApprovals from "./pages/Admin/PendingApprovals";
import Profile from "./pages/Profile/Profile";
import CheckIn from "./pages/Attendance/CheckIn";

function App() {
    const { user, loading } = useAuth();

    if (loading) {
        return <div style={{ padding: "40px" }}>Loading...</div>;
    }

    return (
        <Routes>
            {/* Public landing page; signed-in users continue to their role dashboard. */}
            <Route
                path="/"
                element={
                    user
                        ? user.role_id === 1
                            ? <Navigate to="/admin" />
                            : user.role_id === 2
                                ? <Navigate to="/official" />
                                : <Navigate to="/youth" />
                        : <LandingPage />
                }
            />

            {/* Public account routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/check-in/:id" element={<CheckIn />} />

            {/* Shared (any logged-in user) */}
            <Route
                path="/profile"
                element={user ? <Profile /> : <Navigate to="/login" />}
            />

            {/* ========== ADMIN (role_id 1) ========== */}
            <Route
                path="/admin"
                element={user?.role_id === 1 ? <AdminDashboard /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/approvals"
                element={user?.role_id === 1 ? <PendingApprovals /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/create-official"
                element={user?.role_id === 1 ? <CreateOfficial /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/users"
                element={user?.role_id === 1 ? <AllUsers /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/activities"
                element={user?.role_id === 1 ? <ActivityList /> : <Navigate to="/login" />}
            />

            <Route
                path="/admin/logs"
                element={user?.role_id === 1 ? <AuditLogs /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/activities/:id"
                element={user?.role_id === 1 ? <ActivityDetail /> : <Navigate to="/login" />}
            />

            {/* ========== SK OFFICIAL (role_id 2) ========== */}
            <Route
                path="/official"
                element={user?.role_id === 2 ? <OfficialDashboard /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/activities"
                element={user?.role_id === 2 ? <ActivityList /> : <Navigate to="/login" />}
            />

            <Route
                path="/official/attendance"
                element={user?.role_id === 2 ? <TakeAttendance /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/reports"
                element={user?.role_id === 2 ? <Reports /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/activities/new"
                element={user?.role_id === 2 ? <ActivityForm /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/activities/:id/edit"
                element={user?.role_id === 2 ? <ActivityForm /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/activities/:id"
                element={user?.role_id === 2 ? <ActivityDetail /> : <Navigate to="/login" />}
            />
            {/* ========== YOUTH (role_id 3) ========== */}
            <Route
                path="/youth"
                element={user?.role_id === 3 ? <YouthDashboard /> : <Navigate to="/login" />}
            />
            <Route
                path="/youth/activities"
                element={user?.role_id === 3 ? <ActivityList /> : <Navigate to="/login" />}
            />

            <Route
                path="/youth/participation"
                element={user?.role_id === 3 ? <MyParticipation /> : <Navigate to="/login" />}
            />

            <Route
                path="/youth/activities/:id"
                element={user?.role_id === 3 ? <ActivityDetail /> : <Navigate to="/login" />}
            />

            {/* ========== Announcement route ========== */}

            <Route
                path="/admin/announcements"
                element={user?.role_id === 1 ? <AnnouncementList /> : <Navigate to="/login" />}
            />
            <Route
                path="/admin/announcements/:id"
                element={user?.role_id === 1 ? <AnnouncementDetail /> : <Navigate to="/login" />}
            />

            <Route
                path="/official/announcements"
                element={user?.role_id === 2 ? <AnnouncementList /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/announcements/new"
                element={user?.role_id === 2 ? <AnnouncementForm /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/announcements/:id/edit"
                element={user?.role_id === 2 ? <AnnouncementForm /> : <Navigate to="/login" />}
            />
            <Route
                path="/official/announcements/:id"
                element={user?.role_id === 2 ? <AnnouncementDetail /> : <Navigate to="/login" />}
            />

            <Route
                path="/youth/announcements"
                element={user?.role_id === 3 ? <AnnouncementList /> : <Navigate to="/login" />}
            />
            <Route
                path="/youth/announcements/:id"
                element={user?.role_id === 3 ? <AnnouncementDetail /> : <Navigate to="/login" />}
            />

            {/* ========== DEFAULT / WILDCARD ========== */}
            <Route
                path="*"
                element={
                    user
                        ? user.role_id === 1
                            ? <Navigate to="/admin" />
                            : user.role_id === 2
                                ? <Navigate to="/official" />
                                : <Navigate to="/youth" />
                        : <Navigate to="/login" />
                }
            />
        </Routes>
    );
}

export default App;
