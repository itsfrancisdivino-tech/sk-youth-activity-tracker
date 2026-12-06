import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch, getAssetUrl } from "../../api";
import Layout from "../../components/Layout";
import "./TakeAttendance.css";
import QRModal from "../../components/QRModal";
import { Activity, ArrowRight, CalendarDays, CheckCircle2, Clock3, MapPin, QrCode, Timer, UsersRound } from "lucide-react";

const localDateString = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const displayDate = (value, options = { weekday: "short", month: "short", day: "numeric" }) => new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, options);
const displayTime = (value) => {
    if (!value) return "—";
    const [hourText, minute] = String(value).slice(0, 5).split(":");
    const hour = Number(hourText);
    return `${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
};

function getSessionPhase(session, today, now) {
    if (session.Status === "Completed" || session.Session_Date < today) return { key: "completed", label: "Completed", detail: "Session has ended" };
    if (session.Session_Date > today) return { key: "upcoming", label: "Upcoming", detail: `Starts ${displayDate(session.Session_Date)}` };
    const start = new Date(`${session.Session_Date}T${session.Start_Time}`);
    const end = new Date(`${session.Session_Date}T${session.End_Time}`);
    const openAt = new Date(start.getTime() - 30 * 60000);
    const checkInClose = new Date(start.getTime() + (end - start) / 2);
    const checkOutOpen = new Date(end.getTime() - 60 * 60000);
    const checkOutClose = new Date(end.getTime() + 30 * 60000);
    if (now < openAt) return { key: "upcoming", label: "Upcoming", detail: `Opens at ${displayTime(openAt.toTimeString())}` };
    if (now >= checkOutClose) return { key: "completed", label: "Completed", detail: "Attendance window is closed" };
    if (now >= checkOutOpen) return { key: "checkout", label: "Time out open", detail: "Youth can check out now" };
    if (now >= checkInClose) return { key: "progress", label: "In progress", detail: "Check-in window has closed" };
    return { key: "checkin", label: "Check-in open", detail: "Youth can check in now" };
}

function TakeAttendance() {
    const [searchParams, setSearchParams] = useSearchParams();

    const [activities, setActivities] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [view, setView] = useState("today");
    const [selectedActivityId, setSelectedActivityId] = useState("");
    const [sessionDate, setSessionDate] = useState("");
    const [activityInfo, setActivityInfo] = useState(null);
    const [youth, setYouth] = useState([]);
    const [searchQuery, setSearchQuery] = useState("");

    const [loadingSessions, setLoadingSessions] = useState(true);
    const [loadingYouth, setLoadingYouth] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [showQR, setShowQR] = useState(false);
    const [isLocked, setIsLocked] = useState(false);
    const [clockNow, setClockNow] = useState(() => new Date());
    const today = localDateString(clockNow);

    // Keep session status current while an official leaves the page open.
    useEffect(() => {
        const timer = setInterval(() => setClockNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);

    // Keep the page behind the roster modal from scrolling and support Escape.
    useEffect(() => {
        if (!selectedActivityId) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const closeOnEscape = (event) => {
            if (event.key === "Escape") {
                setSelectedActivityId("");
                setSessionDate("");
                setActivityInfo(null);
                setYouth([]);
                setSearchParams({});
            }
        };
        window.addEventListener("keydown", closeOnEscape);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", closeOnEscape);
        };
    }, [selectedActivityId, setSearchParams]);

    // Load the sessions shown in the selected date view.
    useEffect(() => {
        let cancelled = false;
        setLoadingSessions(true);
        apiFetch(`/attendance/sessions?range=${view}&date=${today}`)
            .then((data) => { if (!cancelled) setSessions(data); })
            .catch((err) => { if (!cancelled) setError(err.message); })
            .finally(() => { if (!cancelled) setLoadingSessions(false); });
        return () => { cancelled = true; };
    }, [view, today]);

    // Load eligible activities for the activity detail and correction workflow.
    useEffect(() => {
        (async () => {
            try {
                const data = await apiFetch("/activities");
                const eligible = data.filter(
                    (a) => a.Status === "Published" || a.Status === "Completed"
                );
                setActivities(eligible);
                const fromUrl = new URLSearchParams(window.location.search).get("activity");
                if (fromUrl) setSelectedActivityId(fromUrl);
            } catch (err) {
                setError(err.message);
            }
        })();
    }, []);

    // Load the daily schedule and default to today when the activity is running.
    useEffect(() => {
        if (!selectedActivityId) {
            setYouth([]);
            setActivityInfo(null);
            setSessionDate("");
            setIsLocked(false); // Reset locked state
            return;
        }

        setActivityInfo(null);
        setSessionDate("");
        setYouth([]);

        (async () => {
            try {
                const activity = await apiFetch(`/activities/${selectedActivityId}`);
                setActivityInfo(activity);
                const dates = (activity.Daily_Schedule || []).map((day) => String(day.Session_Date).slice(0, 10));
                const queryDate = searchParams.get("date");
                setSessionDate(dates.includes(queryDate) ? queryDate : (dates.includes(today) ? today : (dates[0] || "")));
            } catch (err) { setError(err.message); }
        })();
    }, [selectedActivityId, searchParams, today]);

    // Load youth + existing attendance for the selected activity day.
    useEffect(() => {
        if (!selectedActivityId || !sessionDate || !activityInfo?.Daily_Schedule) {
            setYouth([]);
            setIsLocked(true);
            return;
        }

        const selectedAct = activities.find(a => String(a.Activity_ID) === String(selectedActivityId));
        let locked = false;

        if (selectedAct) {
            // 1. If the status is Completed or Cancelled, ALWAYS lock it
            if (selectedAct.Status === "Completed" || selectedAct.Status === "Cancelled") {
                locked = true;
            } 
            // 2. Otherwise, check the time
            else {
                // Parse the UTC date string into a local Date object
                const daySchedule = activityInfo.Daily_Schedule.find((day) => String(day.Session_Date).slice(0, 10) === sessionDate);
                if (!daySchedule) { setIsLocked(true); return; }
                const start = new Date(`${sessionDate}T${daySchedule.Start_Time}`);
                const end = new Date(`${sessionDate}T${daySchedule.End_Time}`);
                const now = new Date();
                const openAt = new Date(start.getTime() - 30 * 60000);
                const checkInClose = new Date(start.getTime() + (end - start) / 2);
                const checkOutOpen = new Date(end.getTime() - 60 * 60000);
                const checkOutClose = new Date(end.getTime() + 30 * 60000);
                const inWindow = now >= openAt && now < checkInClose;
                const outWindow = now >= checkOutOpen && now < checkOutClose;
                locked = !inWindow && !outWindow;
            }
        } else {
            // If the activity is not found in the eligible list (e.g., Draft), lock it
            locked = true;
        }
        setIsLocked(locked);
        (async () => {
            setLoadingYouth(true);
            setError("");
            setSuccess("");
            try {
                const data = await apiFetch(`/activities/${selectedActivityId}/youth-list?date=${sessionDate}`);
                setYouth(data.youth);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoadingYouth(false);
            }
        })();
    }, [selectedActivityId, sessionDate, activities, activityInfo]);

    const correctAttendance = async (record, action) => {
        const reason = window.prompt(`Reason for this official ${action === "in" ? "check-in" : "checkout"} correction (required):`);
        if (!reason || !reason.trim()) return;
        const correctedTime = window.prompt("Actual time (24-hour HH:MM). Leave blank to use the current time:");
        if (correctedTime === null) return;
        const normalizedTime = correctedTime.trim();
        if (normalizedTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(normalizedTime)) {
            setError("Enter the time in 24-hour HH:MM format, such as 15:00 for 3:00 PM.");
            setSuccess("");
            return;
        }
        setError("");
        setSuccess("");
        try {
            await apiFetch("/attendance/correct", {
                method: "POST", body: JSON.stringify({ activityId: Number(selectedActivityId), userId: record.User_ID, date: sessionDate, action, reason: reason.trim(), correctedTime: normalizedTime || null }),
            });
            const data = await apiFetch(`/activities/${selectedActivityId}/youth-list?date=${sessionDate}`);
            setYouth(data.youth);
            setSuccess("Attendance correction saved with an audit reason.");
        } catch (err) {
            setError(err.message);
        }
    };

    const filteredYouth = youth.filter((y) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        const name = `${y.FirstName} ${y.MiddleName || ""} ${y.LastName}`.toLowerCase();
        const purok = (y.Purok || "").toLowerCase();
        return name.includes(q) || purok.includes(q);
    });

    const sessionItems = sessions.map((session) => ({ ...session, phase: getSessionPhase(session, today, clockNow) }));
    const openSessionCount = sessionItems.filter((item) => item.phase.key === "checkin" || item.phase.key === "checkout").length;
    const checkedInCount = sessionItems.reduce((total, item) => total + Number(item.Checked_In || 0), 0);
    const completedSessionCount = sessionItems.filter((item) => item.phase.key === "completed").length;
    const activeSession = sessionItems.find((item) => String(item.Activity_ID) === String(selectedActivityId) && item.Session_Date === sessionDate);
    const openAttendance = (session) => {
        setSelectedActivityId(String(session.Activity_ID));
        setSessionDate(session.Session_Date);
        setShowQR(false);
        setSearchParams({ activity: String(session.Activity_ID), date: session.Session_Date });
    };
    const clearAttendanceSelection = () => {
        setSelectedActivityId("");
        setSessionDate("");
        setActivityInfo(null);
        setYouth([]);
        setSearchParams({});
    };


    return (
        <Layout title="Take Attendance">
            <div className="attendance-page-heading">
                <div className="attendance-heading-icon"><CheckCircle2 size={24} /></div>
                <div><span className="attendance-eyebrow">OFFICIAL WORKSPACE</span><h2 className="page-heading">Take Attendance</h2><p className="page-sub">Your daily view of youth check-ins, checkouts, and completed sessions.</p></div>
                <div className="attendance-today-date"><CalendarDays size={17} /><span>{displayDate(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span></div>
            </div>

            {error && !selectedActivityId && <div className="error-msg" role="alert">{error}</div>}
            {success && !selectedActivityId && <div className="success-msg" role="status">{success}</div>}

            <section className="attendance-overview">
                <div className="attendance-overview-copy"><div className="overview-kicker"><Activity size={15} /> DAILY ATTENDANCE</div><h3>{view === "today" ? "Today's sessions" : view === "upcoming" ? "Coming up" : "Completed sessions"}</h3><p>{view === "today" ? "See what is happening today and jump into a session." : view === "upcoming" ? "Plan ahead for sessions scheduled in the next 30 days." : "Review previous sessions and their attendance records."}</p></div>
                <div className="overview-decoration"><CheckCircle2 size={68} /></div>
            </section>

            <div className="attendance-stat-grid">
                <div className="attendance-stat"><span className="attendance-stat-icon stat-calendar"><CalendarDays size={18} /></span><div><strong>{loadingSessions ? "—" : sessions.length}</strong><span>{view === "today" ? "Sessions today" : "Sessions shown"}</span></div></div>
                <div className="attendance-stat"><span className="attendance-stat-icon stat-open"><Timer size={18} /></span><div><strong>{loadingSessions ? "—" : openSessionCount}</strong><span>Open punch windows</span></div></div>
                <div className="attendance-stat"><span className="attendance-stat-icon stat-people"><UsersRound size={18} /></span><div><strong>{loadingSessions ? "—" : checkedInCount}</strong><span>Youth checked in</span></div></div>
                <div className="attendance-stat"><span className="attendance-stat-icon stat-done"><CheckCircle2 size={18} /></span><div><strong>{loadingSessions ? "—" : completedSessionCount}</strong><span>Completed sessions</span></div></div>
            </div>

            <div className="attendance-session-toolbar">
                <div className="attendance-view-tabs" role="tablist" aria-label="Attendance session dates">
                    {[{ key: "today", label: "Today" }, { key: "upcoming", label: "Upcoming" }, { key: "past", label: "Completed" }].map((tab) => <button key={tab.key} type="button" role="tab" aria-selected={view === tab.key} className={view === tab.key ? "active" : ""} onClick={() => { setView(tab.key); setSelectedActivityId(""); setSessionDate(""); setSearchParams({}); }}>{tab.label}</button>)}
                </div>
                <span className="session-count-label">{loadingSessions ? "Loading sessions…" : `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`}</span>
            </div>

            {loadingSessions ? <div className="attendance-loading"><span className="loading-spinner" />Loading attendance sessions…</div> : sessions.length === 0 ? <div className="attendance-empty-state"><div className="attendance-empty-icon"><CalendarDays size={24} /></div><h3>{view === "today" ? "No sessions scheduled today" : view === "upcoming" ? "Nothing scheduled in the next 30 days" : "No completed sessions yet"}</h3><p>{view === "today" ? "When an activity is scheduled for today, it will appear here with its attendance status." : view === "upcoming" ? "Newly scheduled sessions will show up here so you can prepare ahead." : "Completed activity days will be available here for attendance review."}</p></div> : <div className="attendance-session-grid">
                {sessionItems.map((session) => <AttendanceSessionCard key={`${session.Activity_ID}-${session.Session_Date}`} session={session} selected={String(selectedActivityId) === String(session.Activity_ID) && sessionDate === session.Session_Date} onOpen={() => openAttendance(session)} />)}
            </div>}

            {selectedActivityId && (
                <div className="attendance-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) clearAttendanceSelection(); }}>
                <section className="attendance-records-section" role="dialog" aria-modal="true" aria-labelledby="attendance-modal-title">
                    <div className="attendance-records-heading">
                        <div className="attendance-modal-title-group"><button className="btn-back-sessions" type="button" onClick={clearAttendanceSelection} autoFocus><ArrowRight size={16} /> Back to sessions</button><span className="attendance-eyebrow">SESSION ROSTER</span><h3 id="attendance-modal-title">{activityInfo?.Title || "Loading session…"}</h3><p>{sessionDate ? displayDate(sessionDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "Loading session date…"}{activeSession ? ` · ${displayTime(activeSession.Start_Time)} – ${displayTime(activeSession.End_Time)}` : ""}</p></div>
                        <div className="attendance-records-actions">{activityInfo && activeSession?.phase.key !== "completed" && <button className="btn-qr" type="button" onClick={() => setShowQR(true)}><QrCode size={17} /> Show Attendance QR</button>}</div>
                    </div>
                    {error && <div className="error-msg attendance-modal-message" role="alert">{error}</div>}
                    {success && <div className="success-msg attendance-modal-message" role="status">{success}</div>}
                    {isLocked && <div className="attendance-locked-note"><Clock3 size={16} /><span>This session’s QR window is closed. You can still review records and make official corrections with a reason.</span></div>}
                    {loadingYouth ? <div className="attendance-loading"><span className="loading-spinner" />Loading youth attendance…</div> : youth.length === 0 ? <div className="empty-state"><p>No verified youth in the system.</p></div> : <>
                        <div className="toolbar"><div className="toolbar-left">Attendance is recorded through youth QR punches.</div><div className="toolbar-right"><span className="progress-label">{filteredYouth.length} of {youth.length} youth</span><input type="text" placeholder="Search name or purok..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="search-input" /></div></div>
                        <div className={"table-wrap" + (isLocked ? " locked-fade" : "")}><table className="att-table"><thead><tr><th style={{ width: 40 }}>#</th><th>Name</th><th>Purok</th><th>Time In</th><th>Time Out</th><th>Status</th><th>Official correction</th></tr></thead><tbody>
                            {filteredYouth.map((y, i) => { const current = y.Attendance_Status || ""; return <tr key={y.User_ID} className={current ? "row-marked" : ""}><td className="cell-num">{i + 1}</td><td><div className="youth-name">{y.FirstName} {y.MiddleName ? `${y.MiddleName} ` : ""}{y.LastName}{y.Extension ? ` ${y.Extension}` : ""}</div><div className="youth-username">@{y.UserName}</div></td><td>{y.Purok || "—"}</td><td>{y.Time_In_At ? new Date(y.Time_In_At).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Not recorded"}</td><td>{y.Time_Out_At ? new Date(y.Time_Out_At).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Not recorded"}</td><td>{current || (y.Time_In_At ? "Incomplete" : "Missed check-in")}</td><td>{!y.Time_In_At ? <button type="button" className="btn-tool" onClick={() => correctAttendance(y, "in")}>Correct missed check-in</button> : !y.Time_Out_At ? <button type="button" className="btn-tool" onClick={() => correctAttendance(y, "out")}>Record checkout</button> : "—"}</td></tr>; })}
                        </tbody></table></div>
                    </>}
                </section>
                </div>
            )}

            {showQR && activityInfo && (
                <QRModal
                    activityId={selectedActivityId}
                    activityTitle={activityInfo.Title}
                    sessionDate={sessionDate}
                    onClose={() => setShowQR(false)}
                />
            )}
        </Layout>
    );
}

export default TakeAttendance;

function AttendanceSessionCard({ session, selected, onOpen }) {
    const checkedIn = Number(session.Checked_In || 0);
    const checkedOut = Number(session.Checked_Out || 0);
    const totalYouth = Number(session.Total_Youth || 0);
    const progress = totalYouth ? Math.min(100, Math.round((checkedIn / totalYouth) * 100)) : 0;
    const sessionDate = new Date(`${String(session.Session_Date).slice(0, 10)}T12:00:00`);
    const month = sessionDate.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const day = sessionDate.getDate();
    const year = sessionDate.getFullYear();
    return (
        <article className={`attendance-session-card${selected ? " is-selected" : ""}`}>
            <div className="session-card-banner">
                <span className="activity-banner-fallback">SK <span>YOUTH ACTIVITY</span></span>
                {session.Banner_Path && <img src={getAssetUrl(session.Banner_Path)} alt="" />}
            </div>
            <div className="session-card-content">
                <div className="session-date-badge" aria-label={displayDate(session.Session_Date, { month: "long", day: "numeric", year: "numeric" })}>
                    <div className="session-date-month">{month}</div>
                    <div className="session-date-day">{day}</div>
                    <div className="session-date-year">{year}</div>
                </div>
                <div className="session-card-body">
                    <div className="session-card-top">
                        <span className="session-card-category">{session.Category || "SK Activity"}</span>
                        <span className={`session-status status-${session.phase.key}`}>{session.phase.label}</span>
                    </div>
                    <h3>{session.Title}</h3>
                    <p className="session-card-status-detail">{session.phase.detail}</p>
                    <div className="session-card-meta"><span><Clock3 size={14} />{displayTime(session.Start_Time)} – {displayTime(session.End_Time)}</span><span className="session-venue-meta"><MapPin size={14} />{session.Venue}</span></div>
                    <div className="session-attendance-progress"><div className="session-progress-label"><span><UsersRound size={14} /> Checked in</span><strong>{checkedIn}<small> / {totalYouth}</small></strong></div><div className="session-progress-track"><span style={{ width: `${progress}%` }} /></div><div className="session-progress-footer"><span>{session.Late_Count || 0} late</span><span>{checkedOut} checked out</span></div></div>
                    <button type="button" className="session-open-button" onClick={onOpen}>{session.phase.key === "completed" ? "View attendance records" : "Open attendance roster"}<ArrowRight size={16} /></button>
                </div>
            </div>
        </article>
    );
}