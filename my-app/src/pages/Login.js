import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { apiFetch } from "../api";
import "./Login.css";
import "./AuthHomeLink.css";
import cityhallBg from "../assets/bagocity_hall.webp";

function Login() {
    const { login } = useAuth();
    const navigate = useNavigate();

    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!username.trim() || !password) {
            setError("Username and password are required.");
            return;
        }

        setLoading(true);

        try {
            const data = await apiFetch("/login", {
                method: "POST",
                body: JSON.stringify({
                    username: username.trim(),
                    password,
                }),
            });

            login(data.user, data.token);

            switch (data.user.role_id) {
                case 1: navigate("/admin"); break;
                case 2: navigate("/official"); break;
                case 3: navigate("/youth"); break;
                default: setError("Unknown role. Contact the administrator.");
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page" style={{ backgroundImage: `url(${cityhallBg})` }}>
            <div className="login-overlay" />
            <Link className="auth-home-link" to="/">← Back to home</Link>
            <main className="login-main">
                <div className="login-card">
                    <div className="login-logo">
                        <img
                            src="/sk-logo.png"
                            alt="SK Logo"
                            onError={(e) => { e.target.style.display = "none"; }}
                        />
                    </div>
    
                    <h1 className="login-title">SK Youth Activity Tracker</h1>
                    <p className="login-subtitle">Sangguniang Kabataan · Bago City</p>
    
                    {error && <div className="alert alert-error">{error}</div>}
    
                    <form onSubmit={handleSubmit} noValidate>
                        <div className="form-group">
                            <label htmlFor="username">Username</label>
                            <input
                                id="username"
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="Enter your username"
                                autoComplete="username"
                                autoFocus
                            />
                        </div>
    
                        <div className="form-group">
                            <label htmlFor="password">Password</label>
                            <div className="password-wrap">
                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter your password"
                                    autoComplete="current-password"
                                />
                                <button
                                    type="button"
                                    className="password-toggle"
                                    onClick={() => setShowPassword((s) => !s)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? "Hide" : "Show"}
                                </button>
                            </div>
                        </div>
    
                        <button
                            type="submit"
                            className="btn-primary"
                            disabled={loading}
                        >
                            {loading ? "Signing in…" : "Sign In"}
                        </button>
                    </form>
    
                    <p className="login-footer">
                        Don't have an account? <Link to="/signup">Create one</Link>
                    </p>
                </div>
            </main>
        </div>
    );
}

export default Login;
