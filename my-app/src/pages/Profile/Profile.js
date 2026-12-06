import { useState, useEffect } from "react";
import { apiFetch } from "../../api";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import "./Profile.css";

const EXTENSIONS = ["", "Jr.", "Sr.", "II", "III", "IV"];

function Profile() {
    const { user } = useAuth();
    const [tab, setTab] = useState("info");

    return (
        <Layout title="My Profile">
            <div className="profile-header">
                <div className="profile-avatar">
                    {(user?.username || "?").charAt(0).toUpperCase()}
                </div>
                <div>
                    <h2 className="profile-name">{user?.username}</h2>
                    <p className="profile-role">{user?.role}</p>
                </div>
            </div>

            <div className="profile-tabs">
                <button
                    className={"profile-tab" + (tab === "info" ? " active" : "")}
                    onClick={() => setTab("info")}
                >
                    Profile Info
                </button>
                <button
                    className={"profile-tab" + (tab === "password" ? " active" : "")}
                    onClick={() => setTab("password")}
                >
                    Change Password
                </button>
            </div>

            {tab === "info" && <ProfileInfo />}
            {tab === "password" && <ChangePassword />}
        </Layout>
    );
}

/* ============================================
   Tab 1: Profile Info
============================================ */
function ProfileInfo() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});

    const [form, setForm] = useState({
        firstName: "",
        middleName: "",
        lastName: "",
        extension: "",
        email: "",
        phoneNumber: "",
    });

    // Read-only fields (shown but not editable)
    const [readOnly, setReadOnly] = useState({
        userName: "",
        birthday: "",
        address: "",
        status: "",
    });

    useEffect(() => {
        (async () => {
            try {
                const data = await apiFetch("/profile");
                setForm({
                    firstName: data.FirstName || "",
                    middleName: data.MiddleName || "",
                    lastName: data.LastName || "",
                    extension: data.Extension || "",
                    email: data.Email || "",
                    phoneNumber: data.Phone_Number || "",
                });
                setReadOnly({
                    userName: data.UserName || "",
                    birthday: data.Birthday
                        ? new Date(data.Birthday).toLocaleDateString()
                        : "",
                    address: data.Address || "",
                    status: data.Status || "",
                });
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        if (error) setError("");
        if (success) setSuccess("");
        if (fieldErrors[e.target.name]) {
            setFieldErrors({ ...fieldErrors, [e.target.name]: null });
        }
    };

    const validate = () => {
        const errs = {};
        if (!form.firstName.trim()) errs.firstName = "First name is required.";
        if (!form.lastName.trim()) errs.lastName = "Last name is required.";
        if (!form.email.trim()) errs.email = "Email is required.";
        else if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = "Invalid email format.";
        if (!form.phoneNumber.trim()) errs.phoneNumber = "Phone number is required.";
        return errs;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        const errs = validate();
        if (Object.keys(errs).length) {
            setFieldErrors(errs);
            return;
        }

        setSaving(true);
        try {
            const res = await apiFetch("/profile", {
                method: "PUT",
                body: JSON.stringify(form),
            });
            setSuccess(res.message || "Profile updated successfully.");
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <p className="loading-text">Loading profile...</p>;
    }

    return (
        <form className="profile-panel" onSubmit={handleSubmit} noValidate>
            {error && <div className="error-msg">{error}</div>}
            {success && <div className="success-msg">{success}</div>}

            <h3 className="section-title">Editable Information</h3>
            <p className="section-sub">
                You can update your name, email, and contact number. Other fields are managed by the SK/Admin.
            </p>

            <div className="form-row">
                <div className="form-group">
                    <label>First Name</label>
                    <input
                        name="firstName"
                        type="text"
                        value={form.firstName}
                        onChange={handleChange}
                        className={fieldErrors.firstName ? "error" : ""}
                    />
                    {fieldErrors.firstName && (
                        <span className="field-error">{fieldErrors.firstName}</span>
                    )}
                </div>
                <div className="form-group">
                    <label>Middle Name</label>
                    <input
                        name="middleName"
                        type="text"
                        value={form.middleName}
                        onChange={handleChange}
                        placeholder="(optional)"
                    />
                </div>
            </div>

            <div className="form-row-3">
                <div className="form-group">
                    <label>Last Name</label>
                    <input
                        name="lastName"
                        type="text"
                        value={form.lastName}
                        onChange={handleChange}
                        className={fieldErrors.lastName ? "error" : ""}
                    />
                    {fieldErrors.lastName && (
                        <span className="field-error">{fieldErrors.lastName}</span>
                    )}
                </div>
                <div className="form-group">
                    <label>Extension</label>
                    <select
                        name="extension"
                        value={form.extension}
                        onChange={handleChange}
                    >
                        {EXTENSIONS.map((ext) => (
                            <option key={ext} value={ext}>
                                {ext === "" ? "None" : ext}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="form-row">
                <div className="form-group">
                    <label>Email</label>
                    <input
                        name="email"
                        type="email"
                        value={form.email}
                        onChange={handleChange}
                        className={fieldErrors.email ? "error" : ""}
                    />
                    {fieldErrors.email && (
                        <span className="field-error">{fieldErrors.email}</span>
                    )}
                </div>
                <div className="form-group">
                    <label>Phone Number</label>
                    <input
                        name="phoneNumber"
                        type="tel"
                        value={form.phoneNumber}
                        onChange={handleChange}
                        className={fieldErrors.phoneNumber ? "error" : ""}
                    />
                    {fieldErrors.phoneNumber && (
                        <span className="field-error">{fieldErrors.phoneNumber}</span>
                    )}
                </div>
            </div>

            <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? "Saving..." : "Save Changes"}
                </button>
            </div>

            <h3 className="section-title" style={{ marginTop: 36 }}>
                Account Information
            </h3>
            <p className="section-sub">
                These fields are read-only. Contact the SK or Admin to change them.
            </p>

            <div className="readonly-grid">
                <div className="readonly-item">
                    <div className="readonly-label">Username</div>
                    <div className="readonly-value">{readOnly.userName}</div>
                </div>
                <div className="readonly-item">
                    <div className="readonly-label">Birthday</div>
                    <div className="readonly-value">{readOnly.birthday || "—"}</div>
                </div>
                <div className="readonly-item">
                    <div className="readonly-label">Status</div>
                    <div className="readonly-value">
                        <span className={"status-badge status-" + (readOnly.status || "").toLowerCase()}>
                            {readOnly.status || "—"}
                        </span>
                    </div>
                </div>
                <div className="readonly-item readonly-full">
                    <div className="readonly-label">Address</div>
                    <div className="readonly-value">{readOnly.address || "—"}</div>
                </div>
            </div>
        </form>
    );
}

/* ============================================
   Tab 2: Change Password
============================================ */
function ChangePassword() {
    const [form, setForm] = useState({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
    });
    const [showPasswords, setShowPasswords] = useState({
        currentPassword: false,
        newPassword: false,
        confirmPassword: false,
    });
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);
    const [fieldErrors, setFieldErrors] = useState({});

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        if (error) setError("");
        if (success) setSuccess("");
        if (fieldErrors[e.target.name]) {
            setFieldErrors({ ...fieldErrors, [e.target.name]: null });
        }
    };

    const toggleShow = (field) => {
        setShowPasswords((s) => ({ ...s, [field]: !s[field] }));
    };

    const validate = () => {
        const errs = {};
        if (!form.currentPassword) errs.currentPassword = "Current password is required.";
        if (!form.newPassword) errs.newPassword = "New password is required.";
        else if (form.newPassword.length < 8) errs.newPassword = "Must be at least 8 characters.";
        if (!form.confirmPassword) errs.confirmPassword = "Please confirm your new password.";
        else if (form.newPassword !== form.confirmPassword)
            errs.confirmPassword = "Passwords do not match.";
        if (form.currentPassword && form.currentPassword === form.newPassword)
            errs.newPassword = "New password must be different from current.";
        return errs;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        const errs = validate();
        if (Object.keys(errs).length) {
            setFieldErrors(errs);
            return;
        }

        setSaving(true);
        try {
            const res = await apiFetch("/profile/password", {
                method: "PUT",
                body: JSON.stringify(form),
            });
            setSuccess(res.message || "Password changed successfully.");
            setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <form className="profile-panel" onSubmit={handleSubmit} noValidate>
            {error && <div className="error-msg">{error}</div>}
            {success && <div className="success-msg">{success}</div>}

            <h3 className="section-title">Change Password</h3>
            <p className="section-sub">
                Enter your current password, then choose a new one.
            </p>

            <div className="form-group">
                <label>Current Password</label>
                <div className="password-wrap">
                    <input
                        name="currentPassword"
                        type={showPasswords.currentPassword ? "text" : "password"}
                        value={form.currentPassword}
                        onChange={handleChange}
                        className={fieldErrors.currentPassword ? "error" : ""}
                        autoComplete="current-password"
                    />
                    <button
                        type="button"
                        className="password-toggle"
                        onClick={() => toggleShow("currentPassword")}
                    >
                        {showPasswords.currentPassword ? "Hide" : "Show"}
                    </button>
                </div>
                {fieldErrors.currentPassword && (
                    <span className="field-error">{fieldErrors.currentPassword}</span>
                )}
            </div>

            <div className="form-group">
                <label>New Password</label>
                <div className="password-wrap">
                    <input
                        name="newPassword"
                        type={showPasswords.newPassword ? "text" : "password"}
                        value={form.newPassword}
                        onChange={handleChange}
                        className={fieldErrors.newPassword ? "error" : ""}
                        autoComplete="new-password"
                    />
                    <button
                        type="button"
                        className="password-toggle"
                        onClick={() => toggleShow("newPassword")}
                    >
                        {showPasswords.newPassword ? "Hide" : "Show"}
                    </button>
                </div>
                {fieldErrors.newPassword && (
                    <span className="field-error">{fieldErrors.newPassword}</span>
                )}
            </div>

            <div className="form-group">
                <label>Confirm New Password</label>
                <div className="password-wrap">
                    <input
                        name="confirmPassword"
                        type={showPasswords.confirmPassword ? "text" : "password"}
                        value={form.confirmPassword}
                        onChange={handleChange}
                        className={fieldErrors.confirmPassword ? "error" : ""}
                        autoComplete="new-password"
                    />
                    <button
                        type="button"
                        className="password-toggle"
                        onClick={() => toggleShow("confirmPassword")}
                    >
                        {showPasswords.confirmPassword ? "Hide" : "Show"}
                    </button>
                </div>
                {fieldErrors.confirmPassword && (
                    <span className="field-error">{fieldErrors.confirmPassword}</span>
                )}
            </div>

            <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? "Updating..." : "Update Password"}
                </button>
            </div>
        </form>
    );
}

export default Profile;