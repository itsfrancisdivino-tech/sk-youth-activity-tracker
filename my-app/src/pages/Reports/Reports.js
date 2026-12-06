import { useState, useEffect, useId, useRef } from "react";
import { apiFetch } from "../../api";
import Layout from "../../components/Layout";
import { Activity, Check, ChevronDown, Search, UsersRound } from "lucide-react";
import "./Reports.css";

const TABS = [
    { id: "activity", label: "By Activity" },
    { id: "youth",    label: "By Youth" },
    { id: "purok",    label: "By Purok" },
];

function Reports() {
    const [tab, setTab] = useState("activity");

    return (
        <Layout title="Reports">
            <div className="reports-header">
                <div>
                    <h2 className="page-heading">Reports</h2>
                    <p className="page-sub">
                        Generate attendance and participation reports. Export to CSV for offline use.
                    </p>
                </div>
            </div>

            <div className="tabs">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        className={"tab-btn" + (tab === t.id ? " active" : "")}
                        onClick={() => setTab(t.id)}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === "activity" && <ActivityReport />}
            {tab === "youth" && <YouthReport />}
            {tab === "purok" && <PurokReport />}
        </Layout>
    );
}

/* ============================================
   TAB 1: Activity Report
============================================ */
function ActivityReport() {
    const [activities, setActivities] = useState([]);
    const [selectedId, setSelectedId] = useState("");
    const [dailySchedule, setDailySchedule] = useState([]);
    const [sessionDate, setSessionDate] = useState("");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadingList, setLoadingList] = useState(true);
    const [error, setError] = useState("");

    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const activityOptions = activities.map((activity) => {
        const start = String(activity.Activity_Date || "").slice(0, 10);
        const end = String(activity.Activity_End_Date || activity.Activity_Date || "").slice(0, 10);
        const group = activity.Status === "Completed" || end < todayKey ? "Completed" : start <= todayKey && end >= todayKey ? "In progress" : "Upcoming";
        const dateLabel = start === end
            ? formatReportDate(start)
            : `${formatReportDate(start)} – ${formatReportDate(end)}`;
        return {
            value: String(activity.Activity_ID),
            label: activity.Title,
            detail: [activity.Category, dateLabel].filter(Boolean).join(" · "),
            badge: group,
            group,
            sortDate: start,
            icon: Activity,
        };
    }).sort((a, b) => {
        const rank = { "In progress": 0, Upcoming: 1, Completed: 2 };
        if (rank[a.group] !== rank[b.group]) return rank[a.group] - rank[b.group];
        return a.group === "Completed" ? b.sortDate.localeCompare(a.sortDate) : a.sortDate.localeCompare(b.sortDate);
    });

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const list = await apiFetch("/activities");
                if (!cancelled) setActivities(list.filter((activity) => ["Published", "Completed"].includes(activity.Status)));
            } catch (err) {
                if (!cancelled) setError(err.message);
            } finally {
                if (!cancelled) setLoadingList(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        if (!selectedId) {
            setData(null);
            setDailySchedule([]);
            setSessionDate("");
            setLoading(false);
            return () => { cancelled = true; };
        }
        (async () => {
            setLoading(true);
            setError("");
            setData(null);
            try {
                const activity = await apiFetch(`/activities/${selectedId}`);
                if (cancelled) return;
                const schedule = activity.Daily_Schedule || [];
                setDailySchedule(schedule);
                const dates = schedule.map((day) => String(day.Session_Date).slice(0, 10));
                const today = new Date();
                const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
                const previousDays = dates.filter((date) => date < todayKey);
                const date = sessionDate && dates.includes(sessionDate)
                    ? sessionDate
                    : dates.includes(todayKey) ? todayKey : previousDays[previousDays.length - 1] || dates[0] || "";
                if (!date) { setData(null); return; }
                if (date !== sessionDate) setSessionDate(date);
                const res = await apiFetch(`/reports/activity/${selectedId}?date=${date}`);
                if (!cancelled) setData(res);
            } catch (err) {
                if (!cancelled) setError(err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [selectedId, sessionDate]);

    const exportCSV = () => {
        if (!data) return;
        const rows = [
            ["Name", "Purok", "Classification", "Status", "Time In", "Time Out", "Time In Method", "Time Out Method", "Correction Reason", "Recorded By"],
            ...data.roster.map((r) => [
                `${r.FirstName} ${r.MiddleName || ""} ${r.LastName} ${r.Extension || ""}`.trim(),
                r.Purok || "",
                r.Youth_Classification || "",
                r.Report_Status || "Not Yet Recorded",
                r.Time_In_At ? new Date(r.Time_In_At).toLocaleString() : "",
                r.Time_Out_At ? new Date(r.Time_Out_At).toLocaleString() : "",
                r.Time_In_Method || "",
                r.Time_Out_Method || "",
                r.Correction_Reason || "",
                r.RecordedByFirst ? `${r.RecordedByFirst} ${r.RecordedByLast}` : "",
            ]),
        ];
        downloadCSV(rows, `activity-${data.activity.Activity_ID}-roster.csv`);
    };

    const selectedActivity = activities.find((activity) => String(activity.Activity_ID) === String(selectedId));

    return (
        <div className="report-panel">
            <div className={`report-selection-controls${selectedId && dailySchedule.length > 1 ? " has-session-day" : ""}`}>
                <div className="report-controls report-picker-control">
                    <label className="control-label" id="activity-report-picker-label">Select Activity</label>
                    {loadingList ? <p className="loading-text">Loading activities...</p> : activities.length === 0 ? <p className="report-picker-empty">No published or completed activities are available.</p> : <ReportPicker
                        labelId="activity-report-picker-label"
                        placeholder="Choose an activity to report on"
                        searchPlaceholder="Search by activity name, category, or date…"
                        options={activityOptions}
                        value={selectedId}
                        onChange={setSelectedId}
                    />}
                </div>

                {selectedId && dailySchedule.length > 1 && <div className="report-controls report-session-control">
                    <label className="control-label" htmlFor="report-session-date">Activity day</label>
                    <select id="report-session-date" className="report-select" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)}>
                        {dailySchedule.map((day) => { const date = String(day.Session_Date).slice(0, 10); return <option key={date} value={date}>{formatReportDate(date)}</option>; })}
                    </select>
                </div>}
            </div>

            {selectedActivity && <div className="report-selected-summary">
                <span className="report-selected-icon"><Activity size={18} /></span>
                <div className="report-selected-copy">
                    <span className="report-selected-eyebrow">Activity selected</span>
                    <strong>{selectedActivity.Title}</strong>
                    <span>{formatActivityRange(selectedActivity)}</span>
                </div>
                <span className={`report-picker-badge ${activityBadgeClass(activityOptions.find((option) => option.value === selectedId)?.badge)}`}>
                    {activityOptions.find((option) => option.value === selectedId)?.badge}
                </span>
            </div>}

            {error && <div className="error-msg">{error}</div>}
            {loading && <p className="loading-text">Generating report...</p>}

            {data && (
                <>
                    <div className="report-meta">
                        <div>
                            <h3 className="report-title">{data.activity.Title}</h3>
                            <p className="report-sub">
                                {new Date(`${data.activity.Session_Date}T12:00:00`).toLocaleDateString()} · {data.activity.Venue}
                            </p>
                    <p className="report-scope-note">Youth verified by this session date are included. A session with no check-in is marked missed after its scheduled end.</p>
                        </div>
                        <button className="btn-export" onClick={exportCSV}>
                            ⬇ Export CSV
                        </button>
                    </div>

                    <div className="summary-grid">
                        <SummaryCard label="Total Youth" value={data.summary.total} />
                        <SummaryCard label="Present" value={data.summary.present} variant="success" />
                        <SummaryCard label="Late" value={data.summary.late} variant="warning" />
                        <SummaryCard label="Absent" value={data.summary.absent} variant="error" />
                        <SummaryCard label="Excused" value={data.summary.excused} variant="info" />
                        <SummaryCard label="Missed Check-in" value={data.summary.missedCheckIn} variant="error" />
                        <SummaryCard label="Not Yet Recorded" value={data.summary.notMarked} variant="muted" />
                    </div>

                    <div className="table-wrap">
                        <table className="report-table activity-report-table">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Purok</th>
                                    <th>Classification</th>
                                    <th>Time In</th>
                                    <th>Time Out</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.roster.map((r) => (
                                    <tr key={r.User_ID}>
                                        <td>
                                            {r.FirstName} {r.MiddleName ? `${r.MiddleName} ` : ""}{r.LastName}
                                            {r.Extension ? ` ${r.Extension}` : ""}
                                        </td>
                                        <td>{r.Purok || "—"}</td>
                                        <td>{r.Youth_Classification || "—"}</td>
                                        <td className="dim">{formatPunchTime(r.Time_In_At)}</td>
                                        <td className="dim">{formatPunchTime(r.Time_Out_At)}</td>
                                        <td><span className={"status-badge status-" + statusClass(r.Report_Status)}>{r.Report_Status}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}

/* ============================================
   TAB 2: Youth Report
============================================ */
function YouthReport() {
    const [youth, setYouth] = useState([]);
    const [selectedId, setSelectedId] = useState("");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadingList, setLoadingList] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const list = await apiFetch("/reports/youth-list");
                if (!cancelled) setYouth(list);
            } catch (err) {
                if (!cancelled) setError(err.message);
            } finally {
                if (!cancelled) setLoadingList(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        if (!selectedId) {
            setData(null);
            setLoading(false);
            return () => { cancelled = true; };
        }
        (async () => {
            setLoading(true);
            setError("");
            setData(null);
            try {
                const res = await apiFetch(`/reports/youth/${selectedId}`);
                if (!cancelled) setData(res);
            } catch (err) {
                if (!cancelled) setError(err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [selectedId]);

    const exportCSV = () => {
        if (!data) return;
        const rows = [
            ["Activity", "Category", "Session Date", "Venue", "Time In", "Time Out", "Status"],
            ...data.records.map((r) => [
                r.Title,
                r.Category,
                new Date(`${String(r.Attendance_Date).slice(0, 10)}T12:00:00`).toLocaleDateString(),
                r.Venue,
                r.Time_In_At ? new Date(r.Time_In_At).toLocaleString() : "",
                r.Time_Out_At ? new Date(r.Time_Out_At).toLocaleString() : "",
                r.Report_Status,
            ]),
        ];
        downloadCSV(rows, `youth-${data.youth.User_ID}-participation.csv`);
    };

    return (
        <div className="report-panel">
            <div className="report-controls">
                <label className="control-label" id="youth-report-picker-label">Select Youth</label>
                {loadingList ? (
                    <p className="loading-text">Loading youth list...</p>
                ) : youth.length === 0 ? (
                    <p className="report-picker-empty">No verified youth are available for reporting.</p>
                ) : (
                    <ReportPicker
                        labelId="youth-report-picker-label"
                        placeholder="Choose a youth to view participation"
                        searchPlaceholder="Search by name, Purok, or classification…"
                        options={youth.map((y) => ({
                            value: String(y.User_ID),
                            label: `${y.LastName}, ${y.FirstName}${y.MiddleName ? ` ${y.MiddleName}` : ""}${y.Extension ? ` ${y.Extension}` : ""}`,
                            detail: [y.Purok || "Purok not set", y.Youth_Classification || "Classification not set"].join(" · "),
                            icon: UsersRound,
                        }))}
                        value={selectedId}
                        onChange={setSelectedId}
                    />
                )}
            </div>

            {error && <div className="error-msg">{error}</div>}
            {loading && <p className="loading-text">Generating report...</p>}

            {data && (
                <>
                    <div className="report-meta">
                        <div>
                            <h3 className="report-title">
                                {data.youth.FirstName} {data.youth.MiddleName ? `${data.youth.MiddleName} ` : ""}{data.youth.LastName}
                                {data.youth.Extension ? ` ${data.youth.Extension}` : ""}
                            </h3>
                            <p className="report-sub">{data.youth.Purok} · {data.youth.Youth_Classification} · @{data.youth.UserName}</p>
                            <p className="report-scope-note">Completed session days · all time · excused sessions excluded from attendance rate</p>
                        </div>
                        <button className="btn-export" onClick={exportCSV}>
                            ⬇ Export CSV
                        </button>
                    </div>

                    <div className="summary-grid">
                        <SummaryCard label="Completed Sessions" value={data.summary.total} />
                        <SummaryCard label="Present" value={data.summary.present} variant="success" />
                        <SummaryCard label="Late" value={data.summary.late} variant="warning" />
                        <SummaryCard label="Absent" value={data.summary.absent} variant="error" />
                        <SummaryCard label="Missed Check-in" value={data.summary.missedCheckIn} variant="error" />
                        <SummaryCard label="Excused" value={data.summary.excused} variant="info" />
                        <SummaryCard label="Attendance Rate" value={data.summary.attendanceRate === null ? "—" : `${data.summary.attendanceRate}%`} variant="primary" />
                    </div>

                    <div className="table-wrap">
                        <table className="report-table youth-report-table">
                            <thead>
                                <tr>
                                    <th>Activity</th>
                                    <th>Category</th>
                                    <th>Date</th>
                                    <th>Venue</th>
                                    <th>Time In</th>
                                    <th>Time Out</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.records.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="dim" style={{ textAlign: "center", padding: "30px" }}>
                                            No completed activity sessions are available for this youth yet.
                                        </td>
                                    </tr>
                                ) : (
                                    data.records.map((r) => (
                                        <tr key={`${r.Activity_ID}-${r.Attendance_Date}`}>
                                            <td>{r.Title}</td>
                                            <td>{r.Category}</td>
                                            <td>{new Date(`${String(r.Attendance_Date).slice(0, 10)}T12:00:00`).toLocaleDateString()}</td>
                                            <td>{r.Venue}</td>
                                            <td className="dim">{formatPunchTime(r.Time_In_At)}</td>
                                            <td className="dim">{formatPunchTime(r.Time_Out_At)}</td>
                                            <td><span className={"status-badge status-" + statusClass(r.Report_Status)}>{r.Report_Status}</span></td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}

/* ============================================
   TAB 3: Purok Report
============================================ */
function PurokReport() {
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        (async () => {
            try {
                const res = await apiFetch("/reports/purok");
                setData(res);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    const exportCSV = () => {
        const rows = [
            ["Purok", "Verified Youth", "Expected Youth-Sessions", "Recorded Punch Rows", "Present", "Late", "Absent", "Missed Check-in", "Excused", "Participation Rate"],
            ...data.map((p) => [
                p.Purok,
                p.total_youth,
                p.expected_sessions,
                p.recorded_records,
                p.present_count,
                p.late_count,
                p.absent_count,
                p.missed_checkin_count,
                p.excused_count,
                p.participation_rate === null ? "N/A" : p.participation_rate + "%",
            ]),
        ];
        downloadCSV(rows, `purok-summary.csv`);
    };

    return (
        <div className="report-panel">
            <div className="report-meta">
                <div>
                    <h3 className="report-title">Participation by Purok</h3>
                    <p className="report-sub">Completed session days · all time · grouped by current Purok · excused sessions excluded from rate</p>
                    <p className="report-scope-note">Expected sessions count one youth’s opportunity to attend one scheduled day.</p>
                </div>
                {data.length > 0 && (
                    <button className="btn-export" onClick={exportCSV}>
                        ⬇ Export CSV
                    </button>
                )}
            </div>

            {error && <div className="error-msg">{error}</div>}
            {loading ? (
                <p className="loading-text">Generating report...</p>
            ) : data.length === 0 ? (
                <div className="empty-state">No purok data yet.</div>
            ) : (
                <div className="table-wrap">
                    <table className="report-table purok-report-table">
                        <thead>
                            <tr>
                                <th>Purok</th>
                                <th style={{ textAlign: "center" }}>Youth</th>
                                <th style={{ textAlign: "center" }}>Expected Youth-Sessions</th>
                                <th style={{ textAlign: "center" }}>Present</th>
                                <th style={{ textAlign: "center" }}>Late</th>
                                <th style={{ textAlign: "center" }}>Absent</th>
                                <th style={{ textAlign: "center" }}>Missed Check-in</th>
                                <th style={{ textAlign: "center" }}>Excused</th>
                                <th style={{ textAlign: "center" }}>Participation</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.map((p) => (
                                <tr key={p.Purok}>
                                    <td style={{ fontWeight: 600 }}>{p.Purok}</td>
                                    <td style={{ textAlign: "center" }}>{p.total_youth}</td>
                                    <td style={{ textAlign: "center" }}>{p.expected_sessions}</td>
                                    <td style={{ textAlign: "center" }}>{p.present_count}</td>
                                    <td style={{ textAlign: "center" }}>{p.late_count}</td>
                                    <td style={{ textAlign: "center" }}>{p.absent_count}</td>
                                    <td style={{ textAlign: "center" }}>{p.missed_checkin_count}</td>
                                    <td style={{ textAlign: "center" }}>{p.excused_count}</td>
                                    <td style={{ textAlign: "center" }}>
                                        <span className="rate-badge">{p.participation_rate === null ? "N/A" : `${p.participation_rate}%`}</span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

/* ============================================
   Shared helpers
============================================ */
function formatPunchTime(value) {
    if (!value) return "—";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatReportDate(value) {
    if (!value) return "Date not set";
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    return Number.isNaN(date.getTime()) ? "Date not set" : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function formatActivityRange(activity) {
    const start = String(activity.Activity_Date || "").slice(0, 10);
    const end = String(activity.Activity_End_Date || activity.Activity_Date || "").slice(0, 10);
    return start === end ? formatReportDate(start) : `${formatReportDate(start)} – ${formatReportDate(end)}`;
}

function activityBadgeClass(badge) {
    return badge === "Completed" ? "badge-completed" : badge === "In progress" ? "badge-in-progress" : "badge-upcoming";
}

function ReportPicker({ labelId, placeholder, searchPlaceholder, options, value, onChange }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(0);
    const pickerId = useId();
    const rootRef = useRef(null);
    const inputRef = useRef(null);
    const triggerRef = useRef(null);
    const selectedOption = options.find((option) => String(option.value) === String(value));
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const filteredOptions = options.filter((option) => [option.label, option.detail, option.group, option.badge]
        .filter(Boolean).join(" ").toLocaleLowerCase().includes(normalizedQuery));
    const groupedOptions = filteredOptions.reduce((groups, option) => {
        const group = option.group || "";
        if (!groups[group]) groups[group] = [];
        groups[group].push(option);
        return groups;
    }, {});
    const showGroupLabels = Object.keys(groupedOptions).some(Boolean) && Object.keys(groupedOptions).length > 1;
    const activeOption = filteredOptions[activeIndex];

    useEffect(() => {
        if (!open) return undefined;
        const closeOnOutsideClick = (event) => {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", closeOnOutsideClick);
        inputRef.current?.focus();
        return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
    }, [open]);

    useEffect(() => setActiveIndex(0), [query]);

    const choose = (option) => {
        onChange(option?.value || "");
        setOpen(false);
        setQuery("");
        triggerRef.current?.focus();
    };

    const handleInputKeyDown = (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((index) => filteredOptions.length ? (index + 1) % filteredOptions.length : 0);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => filteredOptions.length ? (index - 1 + filteredOptions.length) % filteredOptions.length : 0);
        } else if (event.key === "Enter" && activeOption) {
            event.preventDefault();
            choose(activeOption);
        } else if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
            triggerRef.current?.focus();
        }
    };

    const PickerIcon = selectedOption?.icon || (labelId.startsWith("activity") ? Activity : UsersRound);

    return (
        <div className="report-picker" ref={rootRef}>
            <button
                className={`report-picker-trigger${open ? " is-open" : ""}`}
                type="button"
                ref={triggerRef}
                aria-labelledby={labelId}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen((wasOpen) => { if (!wasOpen) setQuery(""); return !wasOpen; })}
                onKeyDown={(event) => {
                    if (["Enter", " ", "ArrowDown"].includes(event.key)) { event.preventDefault(); setOpen(true); }
                }}
            >
                <span className="report-picker-trigger-icon"><PickerIcon size={18} /></span>
                <span className="report-picker-trigger-copy">
                    <strong>{selectedOption?.label || placeholder}</strong>
                    <span>{selectedOption?.detail || "Search and select from the available records"}</span>
                </span>
                <ChevronDown size={18} className="report-picker-chevron" />
            </button>

            {open && <div className="report-picker-popover">
                <div className="report-picker-search">
                    <Search size={17} aria-hidden="true" />
                    <input
                        ref={inputRef}
                        role="combobox"
                        aria-autocomplete="list"
                        aria-controls={`${pickerId}-listbox`}
                        aria-expanded="true"
                        aria-activedescendant={activeOption ? `${pickerId}-option-${activeIndex}` : undefined}
                        aria-labelledby={labelId}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={handleInputKeyDown}
                        placeholder={searchPlaceholder}
                    />
                </div>
                {selectedOption && <button className="report-picker-clear" type="button" onClick={() => choose(null)}>Clear selection</button>}
                <div className="report-picker-options" id={`${pickerId}-listbox`} role="listbox" aria-labelledby={labelId}>
                    {filteredOptions.length === 0 ? <div className="report-picker-no-results">No matching records found.</div> :
                        Object.entries(groupedOptions).map(([group, groupOptions]) => {
                            const offset = filteredOptions.indexOf(groupOptions[0]);
                            return <div className="report-picker-group" key={group || "all-options"}>
                                {showGroupLabels && <div className="report-picker-group-label">{group}</div>}
                                {groupOptions.map((option, index) => {
                                    const optionIndex = offset + index;
                                    const OptionIcon = option.icon || PickerIcon;
                                    return <button
                                        id={`${pickerId}-option-${optionIndex}`}
                                        key={option.value}
                                        type="button"
                                        role="option"
                                        aria-selected={String(option.value) === String(value)}
                                        className={`report-picker-option${optionIndex === activeIndex ? " is-active" : ""}`}
                                        onMouseEnter={() => setActiveIndex(optionIndex)}
                                        onClick={() => choose(option)}
                                    >
                                        <span className="report-picker-option-icon"><OptionIcon size={16} /></span>
                                        <span className="report-picker-option-copy"><strong>{option.label}</strong><span>{option.detail}</span></span>
                                        {option.badge && <span className={`report-picker-badge ${activityBadgeClass(option.badge)}`}>{option.badge}</span>}
                                        {String(option.value) === String(value) && <Check size={16} className="report-picker-check" />}
                                    </button>;
                                })}
                            </div>;
                        })}
                </div>
                <div className="report-picker-footer">{filteredOptions.length} {filteredOptions.length === 1 ? "record" : "records"} available</div>
            </div>}
        </div>
    );
}

function statusClass(value) {
    return String(value || "unknown").toLowerCase().replace(/[^a-z]/g, "");
}

function SummaryCard({ label, value, variant = "" }) {
    return (
        <div className={"summary-card " + (variant ? "sum-" + variant : "")}>
            <div className="summary-value">{value}</div>
            <div className="summary-label">{label}</div>
        </div>
    );
}

function downloadCSV(rows, filename) {
    const csv = rows
        .map((row) =>
            row
                .map((cell) => {
                    const s = String(cell ?? "");
                    return s.includes(",") || s.includes('"') || s.includes("\n")
                        ? `"${s.replace(/"/g, '""')}"`
                        : s;
                })
                .join(",")
        )
        .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

export default Reports;
