import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch, getAssetUrl } from "../../api";
import { CalendarDays, Clock3, ImagePlus, Lightbulb, MapPin, Sparkles, UploadCloud } from "lucide-react";
import { useAuth } from "../../AuthContext";
import Layout from "../../components/Layout";
import ConfirmModal from "../../components/ConfirmModal";
import "./ActivityForm.css";

const CATEGORIES = ["Environmental", "Sports", "Educational", "Cultural", "Health", "Livelihood", "Others"];
const STATUSES = ["Draft", "Published"];
const MAX_BANNER_BYTES = 2 * 1024 * 1024;
const BANNER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const dateString = (value) => {
    if (!value) return "";
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const date = new Date(value);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const datesBetween = (start, end) => {
    if (!start || !end || end < start) return [];
    const dates = [];
    const cursor = new Date(`${start}T12:00:00`);
    const last = new Date(`${end}T12:00:00`);
    while (cursor <= last) {
        dates.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`);
        cursor.setDate(cursor.getDate() + 1);
    }
    return dates;
};
const formatTime = (value) => {
    if (!value) return "";
    const [hours, minutes] = value.split(":");
    const hour = Number(hours);
    return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? "PM" : "AM"}`;
};
const formatDateRange = (start, end) => {
    if (!start) return "Add activity dates";
    const first = new Date(`${start}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    if (!end || end === start) return first;
    return `${first} – ${new Date(`${end}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
};

function ActivityForm() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams();
    const isEdit = Boolean(id);
    const basePath = user?.role_id === 1 ? "/admin/activities" : user?.role_id === 2 ? "/official/activities" : "/youth/activities";
    const [form, setForm] = useState({ title: "", description: "", category: "Environmental", activityDate: "", activityEndDate: "", scheduleMode: "same", startTime: "", endTime: "", venue: "", status: "Draft", dailySchedule: [], bannerDataUrl: "", bannerPreview: "", existingBannerPath: "", removeBanner: false });
    const bannerInputRef = useRef(null);
    const [loading, setLoading] = useState(false);
    const [loadingData, setLoadingData] = useState(isEdit);
    const [error, setError] = useState("");
    const [bannerDragging, setBannerDragging] = useState(false);
    const [showWarning, setShowWarning] = useState(false);
    const [warningType, setWarningType] = useState("");
    const [pendingPayload, setPendingPayload] = useState(null);
    const scheduleDates = useMemo(() => datesBetween(form.activityDate, form.activityEndDate), [form.activityDate, form.activityEndDate]);
    const previewStartTime = form.scheduleMode === "same" ? form.startTime : form.dailySchedule.find((day) => day.startTime)?.startTime;
    const previewEndTime = form.scheduleMode === "same" ? form.endTime : form.dailySchedule.find((day) => day.endTime)?.endTime;

    useEffect(() => {
        if (!isEdit) return;
        (async () => {
            try {
                const data = await apiFetch(`/activities/${id}`);
                const start = dateString(data.Activity_Date);
                const end = dateString(data.Activity_End_Date || data.Activity_Date);
                setForm({ title: data.Title || "", description: data.Description || "", category: data.Category || "Environmental", activityDate: start, activityEndDate: end, scheduleMode: data.Schedule_Mode || "same", startTime: (data.Start_Time || "").slice(0, 5), endTime: (data.End_Time || "").slice(0, 5), venue: data.Venue || "", status: data.Status || "Draft", dailySchedule: (data.Daily_Schedule || []).map((day) => ({ date: dateString(day.Session_Date), startTime: (day.Start_Time || "").slice(0, 5), endTime: (day.End_Time || "").slice(0, 5) })), bannerPreview: data.Banner_Path ? getAssetUrl(data.Banner_Path) : "", existingBannerPath: data.Banner_Path || "", bannerDataUrl: "", removeBanner: false });
            } catch (err) { setError(err.message); }
            finally { setLoadingData(false); }
        })();
    }, [id, isEdit]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm((prev) => {
            const next = { ...prev, [name]: value };
            if (name === "activityDate" && (!prev.activityEndDate || prev.activityEndDate < value)) next.activityEndDate = value;
            if (name === "activityDate" || name === "activityEndDate") {
                const start = name === "activityDate" ? value : prev.activityDate;
                const end = name === "activityEndDate" ? value : next.activityEndDate;
                const previous = new Map(prev.dailySchedule.map((day) => [dateString(day.Session_Date || day.date), day]));
                next.dailySchedule = datesBetween(start, end).map((date) => {
                    const existing = previous.get(date);
                    return { date, startTime: (existing?.Start_Time || existing?.startTime || prev.startTime || "").slice(0, 5), endTime: (existing?.End_Time || existing?.endTime || prev.endTime || "").slice(0, 5) };
                });
            }
            if (name === "startTime" || name === "endTime") {
                next.dailySchedule = prev.dailySchedule.map((day) => ({ ...day, [name]: value }));
            }
            return next;
        });
        if (error) setError("");
    };

    const handleDailyTime = (date, name, value) => setForm((prev) => ({ ...prev, dailySchedule: prev.dailySchedule.map((day) => day.date === date ? { ...day, [name]: value } : day) }));

    const handleBannerFile = (file) => {
        if (!file) return;
        if (!BANNER_TYPES.includes(file.type)) { setError("Choose a JPG, PNG, or WebP image."); return; }
        if (file.size > MAX_BANNER_BYTES) { setError("Banner image must be 2 MB or smaller."); return; }
        const reader = new FileReader();
        reader.onload = () => setForm((prev) => ({ ...prev, bannerDataUrl: reader.result, bannerPreview: reader.result, removeBanner: false }));
        reader.onerror = () => setError("The selected image could not be read. Please choose another file.");
        reader.readAsDataURL(file);
        setError("");
    };

    const handleBannerChange = (e) => {
        handleBannerFile(e.target.files?.[0]);
        e.target.value = "";
    };

    const handleBannerDrop = (e) => {
        e.preventDefault();
        setBannerDragging(false);
        handleBannerFile(e.dataTransfer.files?.[0]);
    };

    const handleRemoveBanner = () => {
        setForm((prev) => ({ ...prev, bannerDataUrl: "", bannerPreview: "", removeBanner: Boolean(prev.existingBannerPath) }));
        if (bannerInputRef.current) bannerInputRef.current.value = "";
    };

    const handleSubmit = (e) => {
        e.preventDefault(); setError("");
        if (!form.title || !form.category || !form.activityDate || !form.activityEndDate || !form.venue) { setError("Please fill in all required fields."); return; }
        if (form.activityEndDate < form.activityDate) { setError("The end date must be the same as or after the start date."); return; }
        const schedule = form.scheduleMode === "same" ? scheduleDates.map((date) => ({ date, startTime: form.startTime, endTime: form.endTime })) : form.dailySchedule;
        if (schedule.some((day) => !day.startTime || !day.endTime || day.startTime >= day.endTime)) { setError("Enter a valid start and end time for every day. End time must be after start time."); return; }
        const first = schedule[0];
        const last = schedule[schedule.length - 1];
        const now = new Date();
        if (new Date(`${last.date}T${last.endTime}`) < now) { setError("You cannot schedule an activity that ends in the past."); return; }
        const payload = { title: form.title, description: form.description, category: form.category, activityDate: form.activityDate, activityEndDate: form.activityEndDate, scheduleMode: form.scheduleMode, dailySchedule: schedule.map((day) => ({ date: day.date, startTime: `${day.startTime}:00`, endTime: `${day.endTime}:00` })), startTime: `${first.startTime}:00`, endTime: `${first.endTime}:00`, venue: form.venue, status: form.status, ...(form.bannerDataUrl ? { bannerDataUrl: form.bannerDataUrl } : {}), ...(form.removeBanner ? { removeBanner: true } : {}) };
        const firstStart = new Date(`${first.date}T${first.startTime}`);
        const firstEnd = new Date(`${first.date}T${first.endTime}`);
        const duration = (firstEnd - firstStart) / 60000;
        const timeUntil = (firstStart - now) / 60000;
        if (duration > 0 && duration <= 60) { setWarningType("short"); setPendingPayload(payload); setShowWarning(true); return; }
        if (timeUntil > 0 && timeUntil <= 120) { setWarningType("soon"); setPendingPayload(payload); setShowWarning(true); return; }
        submitData(payload);
    };

    const submitData = async (payload) => {
        setShowWarning(false); setLoading(true);
        try {
            await apiFetch(isEdit ? `/activities/${id}` : "/activities", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
            navigate(basePath);
        } catch (err) { setError(err.message); }
        finally { setLoading(false); }
    };

    if (loadingData) return <Layout title={isEdit ? "Edit Activity" : "Create Activity"}><p className="loading-text">Loading...</p></Layout>;
    return (
        <Layout title={isEdit ? "Edit Activity" : "Create Activity"}>
            <div className="activity-form-heading">
                <div className="activity-heading-icon"><CalendarDays size={24} /></div>
                <div className="activity-heading-copy">
                    <span className="activity-heading-eyebrow">SK PROGRAM BUILDER</span>
                    <h2 className="page-heading">{isEdit ? "Edit Activity" : "Create Activity"}</h2>
                    <p className="page-sub">{isEdit ? "Update the details and schedule for this activity." : "Bring your next youth activity to life. Add the details, set the schedule, and publish when ready."}</p>
                </div>
                <div className="activity-heading-badge"><Sparkles size={15} /> Made for the community</div>
            </div>
            {error && <div className="error-msg">{error}</div>}
            <div className="activity-form-layout">
                <form className="form-card activity-form-card" onSubmit={handleSubmit} noValidate>
                    <section className="activity-form-section">
                        <div className="form-section-heading"><span className="form-section-number">01</span><div><h3>Activity details</h3><p>Give your activity a name and a little context.</p></div></div>
                        <div className="form-group"><label htmlFor="activityTitle">Activity title <span className="required-mark">Required</span></label><input id="activityTitle" name="title" value={form.title} onChange={handleChange} placeholder="e.g., Coastal Clean-Up Drive" autoFocus /></div>
                        <div className="form-group"><label htmlFor="activityDescription">Description <span className="optional-mark">Optional</span></label><textarea id="activityDescription" name="description" value={form.description} onChange={handleChange} placeholder="What will happen? Who can join? Add details youth should know." rows={4} /></div>
                        <div className="form-group banner-upload-group">
                            <div className="banner-label-row"><div><label>Activity banner <span className="optional-mark">Optional</span></label><p className="banner-help">A banner makes your activity stand out on the activity page.</p></div><ImagePlus size={20} /></div>
                            {form.bannerPreview ? <div className="banner-preview-card"><img className="banner-preview" src={form.bannerPreview} alt="Activity banner preview" /><div className="banner-preview-actions"><div><strong>Banner ready</strong><span>JPG, PNG, or WebP · up to 2 MB</span></div><div className="banner-preview-buttons"><button type="button" className="banner-change" onClick={() => bannerInputRef.current?.click()}>Replace</button><button type="button" className="banner-remove" onClick={handleRemoveBanner}>Remove</button></div></div></div> : <label className={`banner-dropzone${bannerDragging ? " is-dragging" : ""}`} htmlFor="activityBanner" role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); bannerInputRef.current?.click(); } }} onDragOver={(e) => { e.preventDefault(); setBannerDragging(true); }} onDragLeave={() => setBannerDragging(false)} onDrop={handleBannerDrop}>
                                <span className="banner-upload-icon"><UploadCloud size={22} /></span><strong>Drop your image here</strong><span>or <b>browse files</b> on your device</span><small>JPG, PNG, or WebP · Maximum 2 MB</small>
                            </label>}
                            <input className="banner-file-input" ref={bannerInputRef} id="activityBanner" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleBannerChange} aria-label="Choose an optional activity banner" tabIndex={-1} />
                        </div>
                    </section>

                    <section className="activity-form-section schedule-form-section">
                        <div className="form-section-heading"><span className="form-section-number">02</span><div><h3>When and where</h3><p>Set the activity dates, times, and meeting place.</p></div></div>
                        <div className="form-row"><div className="form-group"><label htmlFor="activityCategory">Category</label><select id="activityCategory" name="category" value={form.category} onChange={handleChange}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div><div className="form-group"><label htmlFor="activityStatus">Status</label><select id="activityStatus" name="status" value={form.status} onChange={handleChange}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div></div>
                        <div className="form-row"><div className="form-group"><label htmlFor="activityStartDate">Start date <span className="required-mark">Required</span></label><input id="activityStartDate" name="activityDate" type="date" value={form.activityDate} onChange={handleChange} /></div><div className="form-group"><label htmlFor="activityEndDate">End date <span className="required-mark">Required</span></label><input id="activityEndDate" name="activityEndDate" type="date" min={form.activityDate || undefined} value={form.activityEndDate} onChange={handleChange} /></div></div>
                        <div className="form-group"><label htmlFor="activityVenue">Venue <span className="required-mark">Required</span></label><div className="input-with-icon"><MapPin size={17} /><input id="activityVenue" name="venue" value={form.venue} onChange={handleChange} placeholder="e.g., Bago City Shoreline" /></div></div>
                        <div className="schedule-mode-card"><div className="schedule-mode-icon"><Clock3 size={19} /></div><div className="schedule-mode-control"><label htmlFor="scheduleMode">Daily schedule</label><select id="scheduleMode" name="scheduleMode" value={form.scheduleMode} onChange={handleChange}><option value="same">Same time each day</option><option value="custom">Set times for each day</option></select><p className="schedule-help">Choose how start and end times work across this activity's dates.</p></div></div>
                        {form.scheduleMode === "same" ? <div className="form-row time-fields"><div className="form-group"><label htmlFor="activityStartTime">Start time <span className="required-mark">Required</span><span className="time-context">Each day</span></label><input id="activityStartTime" name="startTime" type="time" value={form.startTime} onChange={handleChange} /></div><div className="form-group"><label htmlFor="activityEndTime">End time <span className="required-mark">Required</span><span className="time-context">Each day</span></label><input id="activityEndTime" name="endTime" type="time" value={form.endTime} onChange={handleChange} /></div></div> : <div className="daily-schedule-list"><h3>Time for each day</h3>{scheduleDates.length === 0 ? <p className="schedule-help">Select a valid start and end date to set daily times.</p> : scheduleDates.map((date) => { const day = form.dailySchedule.find((item) => item.date === date) || {}; return <div className="daily-schedule-row" key={date}><strong>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</strong><label>Start<input type="time" value={day.startTime || ""} onChange={(e) => handleDailyTime(date, "startTime", e.target.value)} /></label><label>End<input type="time" value={day.endTime || ""} onChange={(e) => handleDailyTime(date, "endTime", e.target.value)} /></label></div>; })}</div>}
                    </section>
                    <div className="form-actions"><button type="button" className="btn-secondary" onClick={() => navigate(basePath)} disabled={loading}>Cancel</button><button type="submit" className="btn-primary" disabled={loading}>{loading ? "Saving..." : isEdit ? "Save Changes" : "Create Activity"}</button></div>
                </form>

                <aside className="activity-preview-column">
                    <div className="activity-live-preview">
                        <div className="live-preview-heading"><span><Sparkles size={16} /> LIVE PREVIEW</span><small>How youth will see it</small></div>
                        <div className="live-preview-banner"><span className="live-preview-fallback">SK <small>YOUTH ACTIVITY</small></span>{form.bannerPreview && <img src={form.bannerPreview} alt="" />}</div>
                        <div className="live-preview-content">
                            <div className="live-preview-tags"><span>{form.category || "CATEGORY"}</span><span className={`preview-status status-${form.status.toLowerCase()}`}>{form.status}</span></div>
                            <h3>{form.title.trim() || "Your activity title"}</h3>
                            <p className="live-preview-description">{form.description.trim() || "Your activity description will appear here."}</p>
                            <div className="live-preview-meta"><span><CalendarDays size={15} />{formatDateRange(form.activityDate, form.activityEndDate)}</span><span><Clock3 size={15} />{form.scheduleMode === "custom" ? "Custom times by day" : previewStartTime && previewEndTime ? `${formatTime(previewStartTime)} – ${formatTime(previewEndTime)}` : "Add activity time"}</span><span><MapPin size={15} />{form.venue.trim() || "Add a venue"}</span></div>
                        </div>
                    </div>
                    <div className="activity-setup-tip"><span className="setup-tip-icon"><Lightbulb size={18} /></span><div><strong>A little planning goes a long way</strong><p>Clear dates, times, and venue details help youth know exactly how to join.</p></div></div>
                </aside>
            </div>
            <ConfirmModal open={showWarning} title={warningType === "short" ? "Short Duration Warning" : "Activity Starts Too Soon"} message={warningType === "short" ? "This activity is scheduled to last less than 1 hour per day. Are you sure you want to save?" : "This activity is starting in less than 2 hours. Are you sure you want to save?"} confirmText="Yes, Proceed" cancelText="No, Let me fix it" variant="warning" onConfirm={() => submitData(pendingPayload)} onCancel={() => setShowWarning(false)} />
        </Layout>
    );
}
export default ActivityForm;
