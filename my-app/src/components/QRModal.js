import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { apiFetch } from "../api";
import "./QRModal.css";

function QRModal({ activityId, activityTitle, sessionDate, onClose }) {
    const [token, setToken] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [regenerating, setRegenerating] = useState(false);
    const [phase, setPhase] = useState("in");

    const generateToken = async () => {
        setRegenerating(true);
        setError("");
        try {
            const res = await apiFetch(`/activities/${activityId}/generate-qr`, {
                method: "POST",
                body: JSON.stringify({ date: sessionDate }),
            });
            setToken(res.token);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
            setRegenerating(false);
        }
    };

    useEffect(() => {
        generateToken();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activityId, sessionDate]);

    const appUrl = (process.env.REACT_APP_PUBLIC_URL || window.location.origin).replace(/\/$/, "");
    const checkInUrl = token
        ? `${appUrl}/check-in/${activityId}?token=${encodeURIComponent(token)}&date=${encodeURIComponent(sessionDate)}&action=${phase}`
        : "";

    return (
        <div className="qr-modal-backdrop" onClick={onClose}>
            <div className="qr-modal" onClick={(e) => e.stopPropagation()}>
                <button className="qr-close" onClick={onClose} aria-label="Close">✕</button>

                <div className="qr-modal-header">
                    <div className="qr-label">Attendance QR Code</div>
                    <h2 className="qr-title">{activityTitle}</h2>
                    {sessionDate && <p className="qr-sub">Session date: {new Date(`${sessionDate}T12:00:00`).toLocaleDateString()}</p>}
                    <div className="qr-actions">
                        <button className="btn-qr-secondary" onClick={() => setPhase("in")}>Time In</button>
                        <button className="btn-qr-secondary" onClick={() => setPhase("out")}>Time Out</button>
                    </div>
                    <p className="qr-sub">Display the matching code during the check-in or checkout window.</p>
                </div>

                {loading ? (
                    <div className="qr-loading">
                        <div className="qr-spinner" />
                        <p>Generating QR code...</p>
                    </div>
                ) : error ? (
                    <div className="qr-error">{error}</div>
                ) : (
                    <>
                        <div className="qr-box">
                            <QRCodeSVG
                                value={checkInUrl}
                                size={280}
                                level="H"
                                includeMargin={true}
                            />
                        </div>
                        <p className="qr-sub"><strong>{phase === "in" ? "TIME IN" : "TIME OUT"}</strong></p>

                        <div className="qr-url-box">
                            <div className="qr-url-label">Or open this link:</div>
                            <div className="qr-url">{checkInUrl}</div>
                        </div>

                        <div className="qr-actions">
                            <button
                                className="btn-qr-secondary"
                                onClick={generateToken}
                                disabled={regenerating}
                            >
                                {regenerating ? "Regenerating..." : "🔄 New Code"}
                            </button>
                            <button className="btn-qr-primary" onClick={onClose}>
                                Done
                            </button>
                        </div>

                        <p className="qr-tip">
                            💡 Keep this screen open during the activity. Regenerating invalidates the old code.
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}

export default QRModal;
