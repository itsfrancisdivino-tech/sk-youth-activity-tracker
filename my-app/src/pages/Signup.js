import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { apiFetch } from "../api";
import "./Signup.css";
import "./AuthHomeLink.css";
import cityhallBg from "../assets/bagocity_hall.webp";

const STEPS = [
    { id: 1, label: "Personal" },
    { id: 2, label: "Youth Info" },
    { id: 3, label: "Account" },
];

const ADDRESS = {
    region: "Negros Island Region",
    province: "Negros Occidental",
    city: "Bago City",
    barangays: [
        "Abuanan", "Alianza", "Atipuluan", "Bacong-Montilla", "Bagroy", "Balingasag",
        "Binubuhan", "Busay", "Calumangan", "Caridad", "Dulao", "Ilijan", "Lag-Asan",
        "Ma-ao Barrio", "Jorge L. Araneta", "Mailum", "Malingin", "Napoles", "Pacol",
        "Poblacion", "Sagasa", "Tabunan", "Taloc", "Sampinit",
    ],
};

function Signup() {
    const navigate = useNavigate();

    const [step, setStep] = useState(1);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);

    const [form, setForm] = useState({
        // Account
        username: "",
        email: "",
        password: "",
        confirmPassword: "",
        // Personal
        firstName: "",
        middleName: "",
        lastName: "",
        birthday: "",
        phoneNumber: "",
        houseStreet: "",
        region: "",
        province: "",
        city: "",
        barangay: "",
        // Youth
        purok: "",
        youthClassification: "In-School",
        guardianName: "",
        guardianContact: "",
    });

    const handleChange = (e) => {
        const { name, value } = e.target;
        const cleanValue = name === "username"
            ? value.replace(/[^a-zA-Z0-9]/g, "")
            : ["phoneNumber", "guardianContact"].includes(name)
                ? value.replace(/\D/g, "").slice(0, 11)
                : value;
        setForm((current) => ({ ...current, [name]: cleanValue }));
        if (error) setError("");
    };

    const validateStep = () => {
        if (step === 1) { // <-- PERSONAL
            if (!form.firstName.trim()) return "First name is required.";
            if (!form.lastName.trim()) return "Last name is required.";
            if (!form.birthday) return "Birthday is required.";
            if (!form.phoneNumber.trim()) return "Phone number is required.";
            if (!/^09\d{9}$/.test(form.phoneNumber)) return "Enter a valid 11-digit mobile number starting with 09.";
            if (!form.houseStreet.trim()) return "House number or street is required.";
            if (!form.barangay) return "Please select your barangay.";
        }
        if (step === 2) { // <-- YOUTH INFO
            if (!form.purok.trim()) return "Purok is required.";
            if (!form.youthClassification) return "Youth classification is required.";
            if (form.guardianContact && !/^09\d{9}$/.test(form.guardianContact)) return "Guardian contact must be an 11-digit mobile number starting with 09.";
        }

        if (step === 3) { // <-- ACCOUNT
            if (!form.username.trim()) return "Username is required.";
            if (!/^[a-zA-Z0-9]+$/.test(form.username)) return "Username can contain only letters and numbers.";
            if (!form.email.trim()) return "Email is required.";
            if (!/^\S+@\S+\.\S+$/.test(form.email)) return "Please enter a valid email.";
            if (!form.password) return "Password is required.";
            if (form.password.length < 8) return "Password must be at least 8 characters.";
            if (form.password !== form.confirmPassword) return "Passwords do not match.";
        }
        return null;
    };

    const handleNext = () => {
        const err = validateStep();
        if (err) { setError(err); return; }
        setError("");
        setStep(step + 1);
    };

    const handleBack = () => {
        setError("");
        setStep(step - 1);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        // Enter can submit a form implicitly; before the last step, treat it as Next.
        if (step < STEPS.length) {
            const stepError = validateStep();
            if (stepError) { setError(stepError); return; }
            setError("");
            setStep((current) => current + 1);
            return;
        }
        const err = validateStep();
        if (err) { setError(err); return; }

        setError("");
        setLoading(true);

        try {
            const { confirmPassword, ...formPayload } = form;
            const payload = {
                ...formPayload,
                address: `Negros Island Region, Negros Occidental, Bago City, ${form.barangay}, ${form.houseStreet.trim()}`
            };
            delete payload.houseStreet;
            delete payload.region;
            delete payload.province;
            delete payload.city;
            delete payload.barangay;
            const data = await apiFetch("/signup", {
                method: "POST",
                body: JSON.stringify(payload),
            });

            setSuccess(data.message || "Account created! Please wait for admin approval.");
            setTimeout(() => navigate("/login"), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="signup-page" style={{ backgroundImage: `url(${cityhallBg})` }}>
            <div className="signup-overlay" />
            <Link className="auth-home-link" to="/">← Back to home</Link>
            <div className="signup-card">
                <div className="signup-logo">
                    <img
                        src="/sk-logo.png"
                        alt="SK Logo"
                        onError={(e) => { e.target.style.display = "none"; }}
                    />
                </div>

                <h1 className="signup-title">Create your account</h1>
                <p className="signup-subtitle">
                    Step {step} of {STEPS.length} — {STEPS[step - 1].label}
                </p>

                {/* Progress indicator */}
                <div className="progress-steps">
                    {STEPS.map((s) => (
                        <div
                            key={s.id}
                            className={
                                "progress-step" +
                                (s.id === step ? " active" : "") +
                                (s.id < step ? " done" : "")
                            }
                        >
                            <div className="progress-circle">
                                {s.id < step ? "✓" : s.id}
                            </div>
                            <span className="progress-label">{s.label}</span>
                        </div>
                    ))}
                    <div className="progress-line" />
                </div>

                {error && <div className="alert alert-error">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}

                <form onSubmit={(e) => e.preventDefault()} noValidate>
                    {/* STEP 1: PERSONAL INFO */}
                    {step === 1 && (
                        <>
                            <div className="form-row">
                                <div className="form-group">
                                    <label>First Name</label>
                                    <input name="firstName" type="text" value={form.firstName} onChange={handleChange} placeholder="Juan" />
                                </div>
                                <div className="form-group">
                                    <label>Middle Name</label>
                                    <input name="middleName" type="text" value={form.middleName} onChange={handleChange} placeholder="(optional)" />
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Last Name</label>
                                <input name="lastName" type="text" value={form.lastName} onChange={handleChange} placeholder="Dela Cruz" />
                            </div>
                            <div className="form-row">
                                <div className="form-group">
                                    <label>Birthday</label>
                                    <input name="birthday" type="date" value={form.birthday} onChange={handleChange} />
                                </div>
                                <div className="form-group">
                                    <label>Phone Number</label>
                                    <input name="phoneNumber" type="tel" value={form.phoneNumber} onChange={handleChange} placeholder="09XXXXXXXXX" inputMode="numeric" maxLength={11} />
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Complete Address</label>
                                <div className="unified-address-picker">
                                    <select name="barangay" value={form.barangay} onChange={handleChange} className="unified-barangay-select" required>
                                        <option value="">Select Barangay</option>
                                        {ADDRESS.barangays.map((barangay) => (
                                            <option key={barangay} value={barangay}>{barangay}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                                                        <div className="form-group">
                                <label>House Number / Street</label>
                                <input name="houseStreet" type="text" value={form.houseStreet} onChange={handleChange} placeholder="House number, street, or subdivision" />
                            </div>
                        </>
                    )}

                    {/* STEP 2: YOUTH INFO */}
                    {step === 2 && (
                        <>
                            <div className="form-group">
                                <label>Purok</label>
                                <input name="purok" type="text" value={form.purok} onChange={handleChange} placeholder="e.g., Purok 3, Phase 2" />
                            </div>
                            <div className="form-group">
                                <label>Youth Classification</label>
                                <select name="youthClassification" value={form.youthClassification} onChange={handleChange}>
                                    <option value="In-School">In-School Youth</option>
                                    <option value="Out-of-School">Out-of-School Youth</option>
                                    <option value="Working">Working Youth</option>
                                    <option value="Out-of-School Youth">Out-of-School Youth (OSY)</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label>Guardian Name <span className="hint">(if minor)</span></label>
                                <input name="guardianName" type="text" value={form.guardianName} onChange={handleChange} placeholder="Parent or guardian's full name" />
                            </div>
                            <div className="form-group">
                                <label>Guardian Contact</label>
                                <input name="guardianContact" type="tel" value={form.guardianContact} onChange={handleChange} placeholder="09XXXXXXXXX" inputMode="numeric" maxLength={11} />
                            </div>
                        </>
                    )}

                    {/* STEP 3: ACCOUNT */}
                    {step === 3 && (
                        <>
                            <div className="form-group">
                                <label>Username</label>
                                <input name="username" type="text" value={form.username} onChange={handleChange} placeholder="Choose a unique username" title="Letters and numbers only" autoComplete="username" autoFocus />
                            </div>
                            <div className="form-group">
                                <label>Email</label>
                                <input name="email" type="email" value={form.email} onChange={handleChange} placeholder="you@example.com" autoComplete="email" />
                            </div>
                            <div className="form-group">
                                <label>Password</label>
                                <input name="password" type="password" value={form.password} onChange={handleChange} placeholder="At least 8 characters" autoComplete="new-password" />
                            </div>
                            <div className="form-group">
                                <label>Confirm Password</label>
                                <input name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} placeholder="Re-type your password" autoComplete="new-password" />
                            </div>
                        </>
                    )}

                    <div className="form-actions">
                        {step > 1 && (
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={handleBack}
                                disabled={loading}
                            >
                                Back
                            </button>
                        )}
                        {step < STEPS.length ? (
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={handleNext}
                            >
                                Next
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={handleSubmit}
                                disabled={loading}
                            >
                                {loading ? "Creating account…" : "Create Account"}
                            </button>
                        )}
                    </div>
                </form>

                <p className="signup-footer">
                    Already have an account? <Link to="/login">Sign in</Link>
                </p>
            </div>
        </div>
    );
}

export default Signup;
