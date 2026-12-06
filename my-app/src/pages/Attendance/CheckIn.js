import { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../AuthContext";
import { apiFetch } from "../../api";
import AppFooter from "../../components/AppFooter";
import "./CheckIn.css";

function CheckIn() {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token");
    const sessionDate = searchParams.get("date");
    const action = searchParams.get("action") === "out" ? "out" : "in";
    const { user, loading: authLoading } = useAuth();
    const navigate = useNavigate();

    const [status, setStatus] = useState("loading"); // loading | success | error | already
    const [message, setMessage] = useState("");
    const [activityTitle, setActivityTitle] = useState("");

    useEffect(() => {
        // Wait until auth is loaded from localStorage
        if (authLoading) return;

        // Not logged in → send to login with return URL
        if (!user) {
            const returnUrl = `/check-in/${id}?token=${token}&date=${sessionDate}&action=${action}`;
            navigate(`/login?return=${encodeURIComponent(returnUrl)}`);
            return;
        }

        // Only youth can check in
        if (user.role_id !== 3) {
            setStatus("error");
            setMessage("Only youth accounts can check in to activities.");
            return;
        }

        if (!token) {
            setStatus("error");
            setMessage("Missing QR code token. Please scan the QR again.");
            return;
        }

        // Submit check-in
        (async () => {
            try {
                const res = await apiFetch("/attendance/punch", {
                    method: "POST",
                    body: JSON.stringify({
                        activityId: Number(id),
                        token,
                        date: sessionDate,
                        action,
                    }),
                });

                if (res.alreadyCheckedIn) {
                    setStatus("already");
                    setMessage(action === "out" ? "You were already checked out for this activity day." : "You were already checked in for this activity day.");
                } else {
                    setStatus("success");
                    setMessage(res.message || (action === "out" ? "You've checked out." : "You've checked in."));
                }
                setActivityTitle(res.activityTitle || "");
            } catch (err) {
                setStatus("error");
                setMessage(err.message);
            }
        })();
    }, [id, token, sessionDate, action, user, authLoading, navigate]);

    return (
        <div className="checkin-page">
            <div className="checkin-card">
                {status === "loading" && (
                    <>
                        <div className="checkin-spinner" />
                        <h2>Checking you in...</h2>
                        <p>Please wait a moment.</p>
                    </>
                )}

                {status === "success" && (
                    <>
                        <div className="checkin-icon checkin-success">✓</div>
                        <h2>{action === "out" ? "Checked Out!" : "Checked In!"}</h2>
                        <p className="checkin-activity">{activityTitle}</p>
                        <p className="checkin-message">{message}</p>
                        <Link to="/youth" className="btn-checkin">
                            Go to Dashboard
                        </Link>
                    </>
                )}

                {status === "already" && (
                    <>
                        <div className="checkin-icon checkin-info">ℹ️</div>
                        <h2>{action === "out" ? "Already Checked Out" : "Already Checked In"}</h2>
                        <p className="checkin-activity">{activityTitle}</p>
                        <p className="checkin-message">{message}</p>
                        <Link to="/youth" className="btn-checkin">
                            Go to Dashboard
                        </Link>
                    </>
                )}

                {status === "error" && (
                    <>
                        <div className="checkin-icon checkin-error">✕</div>
                        <h2>{action === "out" ? "Check-Out Failed" : "Check-In Failed"}</h2>
                        <p className="checkin-message">{message}</p>
                        <Link to="/youth/activities" className="btn-checkin">
                            Back to Activities
                        </Link>
                    </>
                )}
            </div>
            <AppFooter />
        </div>
    );
}

export default CheckIn;
