import { useState } from "react";
import { apiFetch } from "../../api";
import Layout from "../../components/Layout";
import "./CreateOfficial.css";

const POSITIONS = [
    "SK Chairperson",
    "SK Kagawad",
    "SK Secretary",
    "SK Treasurer",
    "SK Auditor",
    "SK PRO",
    "SK Sergeant-at-Arms",
];

const EXTENSIONS = ["", "Jr.", "Sr.", "II", "III", "IV"];

function CreateOfficial() {
    const [form, setForm] = useState({
        username: "",
        email: "",
        password: "",
        confirmPassword: "",
        firstName: "",
        middleName: "",
        lastName: "",
        extension: "",
        birthday: "",
        phoneNumber: "",
        address: "",
        roleId: 2,
        position: "SK Chairperson",
        term: "2026-2029",
    });

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        if (error) setError("");
        if (success) setSuccess("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        // Validation
        if (!form.username || !form.password || !form.email || !form.firstName || !form.lastName) {
            setError("Please fill in all required fields.");
            return;
        }
        if (form.password.length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }
        if (form.password !== form.confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setLoading(true);
        try {
            // Don't send confirmPassword to the backend
            const { confirmPassword, ...payload } = form;
            const data = await apiFetch("/admin/create-official", {
                method: "POST",
                body: JSON.stringify({ ...payload, roleId: Number(payload.roleId) }),
            });

            setSuccess(`✅ ${data.username} created successfully.`);

            // Reset form
            setForm({
                username: "", email: "", password: "", confirmPassword: "",
                firstName: "", middleName: "", lastName: "", extension: "",
                birthday: "", phoneNumber: "", address: "",
                roleId: 2, position: "SK Chairperson", term: "2026-2029",
            });
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Layout title="Create Official Account">
            <h2 className="page-heading">Create Official Account</h2>
            <p className="page-sub">
                Only the System Admin can create accounts for SK Officials and other Admins.
            </p>

            {error && <div className="error-msg">{error}</div>}
            {success && <div className="action-msg">{success}</div>}

            <form className="form-card" onSubmit={handleSubmit} noValidate>
                <h3 className="form-section">Account Type</h3>

                <div className="form-group">
                    <label>Role</label>
                    <select name="roleId" value={form.roleId} onChange={handleChange}>
                        <option value={2}>SK Official</option>
                        <option value={1}>System Admin</option>
                    </select>
                </div>

                {Number(form.roleId) === 2 && (
                    <div className="form-row">
                        <div className="form-group">
                            <label>Position</label>
                            <select name="position" value={form.position} onChange={handleChange}>
                                {POSITIONS.map((p) => (
                                    <option key={p} value={p}>{p}</option>
                                ))}
                            </select>
                        </div>
                        <div className="form-group">
                            <label>Term</label>
                            <input
                                name="term"
                                type="text"
                                value={form.term}
                                onChange={handleChange}
                                placeholder="e.g., 2026-2029"
                            />
                        </div>
                    </div>
                )}

                <h3 className="form-section">Login Credentials</h3>

                <div className="form-row">
                    <div className="form-group">
                        <label>Username</label>
                        <input
                            name="username"
                            type="text"
                            value={form.username}
                            onChange={handleChange}
                            placeholder="Choose a unique username"
                            autoComplete="off"
                        />
                    </div>
                    <div className="form-group">
                        <label>Email</label>
                        <input
                            name="email"
                            type="email"
                            value={form.email}
                            onChange={handleChange}
                            placeholder="official@bago.gov.ph"
                            autoComplete="off"
                        />
                    </div>
                </div>

                <div className="form-row">
                    <div className="form-group">
                        <label>Password</label>
                        <input
                            name="password"
                            type="password"
                            value={form.password}
                            onChange={handleChange}
                            placeholder="Min 8 characters"
                            autoComplete="new-password"
                        />
                    </div>
                    <div className="form-group">
                        <label>Confirm Password</label>
                        <input
                            name="confirmPassword"
                            type="password"
                            value={form.confirmPassword}
                            onChange={handleChange}
                            placeholder="Re-type the password"
                            autoComplete="new-password"
                        />
                    </div>
                </div>

                <h3 className="form-section">Personal Information</h3>

                <div className="form-row">
                    <div className="form-group">
                        <label>First Name</label>
                        <input
                            name="firstName"
                            type="text"
                            value={form.firstName}
                            onChange={handleChange}
                            placeholder="Maria"
                        />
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
                            placeholder="Reyes"
                        />
                    </div>
                    <div className="form-group">
                        <label>Extension <span className="hint-inline">(optional)</span></label>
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
                    <div className="form-group">
                        <label>Birthday</label>
                        <input
                            name="birthday"
                            type="date"
                            value={form.birthday}
                            onChange={handleChange}
                        />
                    </div>
                </div>

                <div className="form-row">
                    <div className="form-group">
                        <label>Phone Number</label>
                        <input
                            name="phoneNumber"
                            type="tel"
                            value={form.phoneNumber}
                            onChange={handleChange}
                            placeholder="09XXXXXXXXX"
                        />
                    </div>
                    <div className="form-group">
                        <label>Address</label>
                        <input
                            name="address"
                            type="text"
                            value={form.address}
                            onChange={handleChange}
                            placeholder="Barangay Hall, Bago City"
                        />
                    </div>
                </div>

                <div className="form-actions">
                    <button type="submit" className="btn-primary" disabled={loading}>
                        {loading ? "Creating..." : "Create Account"}
                    </button>
                </div>
            </form>
        </Layout>
    );
}

export default CreateOfficial;