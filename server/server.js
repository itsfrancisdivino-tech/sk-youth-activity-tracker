// ==================================================
// SERVER GUIDE
// 1. Setup, shared utilities, and access middleware
// 2. Authentication: sign in and current session
// 3. Registration, approvals, and account creation
// 4. Activities
// 5. Announcements
// 6. Attendance sessions, corrections, and participation history
// 7. Admin users and audit logs
// 8. Reports
// 9. Dashboards
// 10. QR code generation and legacy check-in
// 11. Profile
// 12. Notifications
// 13. Server startup
// ==================================================

// SERVER SETUP AND DEPENDENCIES
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "3mb" }));

const MIN_PASSWORD_LENGTH = 8;
const PUBLIC_PATHS = new Set(["/login", "/signup", "/check-in"]);
const activityBannerDirectory = path.join(__dirname, "uploads", "activity-banners");
app.use("/uploads/activity-banners", express.static(activityBannerDirectory, { fallthrough: false, maxAge: "7d" }));

const ACTIVITY_BANNER_MAX_BYTES = 2 * 1024 * 1024;
const ACTIVITY_BANNER_TYPES = {
    "image/jpeg": { extension: "jpg", signature: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
    "image/png": { extension: "png", signature: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
    "image/webp": { extension: "webp", signature: (buffer) => buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
};

// ACTIVITY BANNER FILE HELPERS
function decodeActivityBanner(dataUrl) {
    if (!dataUrl) return null;
    if (typeof dataUrl !== "string") throw new Error("Invalid banner image.");
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/);
    if (!match) throw new Error("Choose a JPG, PNG, or WebP image.");
    const [, mimeType, encoded] = match;
    const buffer = Buffer.from(encoded, "base64");
    const type = ACTIVITY_BANNER_TYPES[mimeType];
    if (!buffer.length || buffer.length > ACTIVITY_BANNER_MAX_BYTES) throw new Error("Banner image must be 2 MB or smaller.");
    if (!type.signature(buffer)) throw new Error("The selected file is not a valid image of that type.");
    return { buffer, extension: type.extension };
}

async function saveActivityBanner(dataUrl) {
    const decoded = decodeActivityBanner(dataUrl);
    if (!decoded) return null;
    await fs.promises.mkdir(activityBannerDirectory, { recursive: true });
    const fileName = `${crypto.randomUUID()}.${decoded.extension}`;
    await fs.promises.writeFile(path.join(activityBannerDirectory, fileName), decoded.buffer, { flag: "wx" });
    return `/uploads/activity-banners/${fileName}`;
}

async function removeActivityBanner(bannerPath) {
    if (!bannerPath || typeof bannerPath !== "string") return;
    const fileName = path.basename(bannerPath);
    if (fileName !== bannerPath.replace(/^\/uploads\/activity-banners\//, "")) return;
    await fs.promises.unlink(path.join(activityBannerDirectory, fileName)).catch((err) => {
        if (err.code !== "ENOENT") console.error("Could not remove activity banner:", err);
    });
}

// REQUEST BODY COMPATIBILITY MIDDLEWARE
// Ensure req.body is always an object (Express 5 fix)
app.use((req, res, next) => {
    if (req.body === undefined) req.body = {};
    next();
});

// AUDIT LOGGING HELPERS
async function recordAudit(executor, { userId, action, entity, entityId, targetLabel, details = {} }) {
    await executor.query(
        `INSERT INTO AuditLog (User_ID, Action, Entity, Entity_ID, Target_Label, Details)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, action, entity, entityId, targetLabel || null, JSON.stringify(details)]
    );
}

function auditFieldChanges(before, after, fields) {
    return fields.flatMap(([key, label, includeValues = true]) => {
        const oldValue = before[key] ?? null;
        const newValue = after[key] ?? null;
        const normalize = (value) => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "");
        if (normalize(oldValue) === normalize(newValue)) return [];
        return [{ field: label, ...(includeValues ? { from: oldValue, to: newValue } : { changed: true }) }];
    });
}

function displayPersonName(user) {
    return [user.FirstName, user.MiddleName, user.LastName, user.Extension].filter(Boolean).join(" ").trim() || user.UserName || `User #${user.User_ID}`;
}
// DATE AND ACTIVITY SCHEDULE HELPERS
function dateOnly(value) {
    if (value instanceof Date) {
        return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
    }
    return String(value || "").slice(0, 10);
}

// Automatically marks past published activities as Completed.
async function autoCompletePastActivities() {
    try {
        await db.query(
            `UPDATE Activity 
             SET Status = 'Completed' 
             WHERE Status = 'Published' 
               AND COALESCE((SELECT TIMESTAMP(ds.Session_Date, ds.End_Time) FROM ActivityDaySchedule ds WHERE ds.Activity_ID = Activity.Activity_ID ORDER BY ds.Session_Date DESC LIMIT 1), TIMESTAMP(Activity_End_Date, End_Time)) < NOW()`
        );
    } catch (err) {
        console.error("Auto-complete error:", err);
    }
}

// SESSION LOOKUP AND ROLE-ACCESS MIDDLEWARE
async function loadSessionUser(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        const error = new Error("No token provided.");
        error.status = 401;
        throw error;
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        const error = new Error("Invalid or expired token.");
        error.status = 401;
        throw error;
    }

    if (!decoded.user_id) {
        const error = new Error("Invalid or expired token.");
        error.status = 401;
        throw error;
    }

    const [rows] = await db.query(
        `SELECT u.User_ID, u.UserName, u.Status, u.Role_ID, r.RoleName, u.FirstName
         FROM User u
         JOIN Role r ON u.Role_ID = r.Role_ID
         WHERE u.User_ID = ?`,
        [decoded.user_id]
    );

    if (!rows.length) {
        const error = new Error("Account not found.");
        error.status = 401;
        throw error;
    }

    const user = rows[0];
    if (user.Status !== "Verified") {
        const messages = {
            Pending: "Your account is pending approval.",
            Rejected: "Your account was rejected.",
            Inactive: "Your account is inactive.",
        };
        const error = new Error(messages[user.Status] || "Your account cannot sign in.");
        error.status = 403;
        throw error;
    }

    return {
        user_id: user.User_ID,
        role_id: user.Role_ID,
        username: user.UserName,
        firstName: user.FirstName,
        role: user.RoleName,
        status: user.Status,
    };
}

function sendAuthError(res, err) {
    return res.status(err.status || 401).json({ message: err.message || "Unauthorized." });
}

async function requireSession(req, res, next) {
    try {
        req.user = req.user && req.user.user_id ? req.user : await loadSessionUser(req);
        next();
    } catch (err) {
        return sendAuthError(res, err);
    }
}

// Middleware: only allow admins
async function requireAdmin(req, res, next) {
    try {
        req.user = req.user && req.user.user_id ? req.user : await loadSessionUser(req);
        if (req.user.role_id !== 1) {
            return res.status(403).json({ message: "Admin access required." });
        }
        next();
    } catch (err) {
        return sendAuthError(res, err);
    }
}

function isCompleteSchedule(startDate, endDate, sessions) {
    if (!Array.isArray(sessions) || !sessions.length) return false;
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const expectedCount = Math.round((end - start) / 86400000) + 1;
    if (!Number.isFinite(expectedCount) || expectedCount < 1 || sessions.length !== expectedCount) return false;
    return sessions.every((day, index) => {
        const expected = new Date(start.getTime() + index * 86400000).toISOString().slice(0, 10);
        return day.date === expected && day.startTime && day.endTime && day.startTime < day.endTime;
    });
}

// Middleware: SK Officials only
async function requireSK(req, res, next) {
    try {
        req.user = req.user && req.user.user_id ? req.user : await loadSessionUser(req);
        if (req.user.role_id !== 2) {
            return res.status(403).json({ message: "SK Official access required." });
        }
        next();
    } catch (err) {
        return sendAuthError(res, err);
    }
}

// Middleware: allows either SK Official OR Admin
async function requireSK_OR_admin(req, res, next) {
    try {
        req.user = req.user && req.user.user_id ? req.user : await loadSessionUser(req);
        if (req.user.role_id !== 1 && req.user.role_id !== 2) {
            return res.status(403).json({ message: "SK Official or Admin access required." });
        }
        next();
    } catch (err) {
        return sendAuthError(res, err);
    }
}

app.use(async (req, res, next) => {
    if (PUBLIC_PATHS.has(req.path) || req.path.startsWith("/uploads/")) return next();
    if (req.method === "GET" && req.path === "/") return next();

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return next();

    try {
        req.user = await loadSessionUser(req);
        next();
    } catch (err) {
        return sendAuthError(res, err);
    }
});

// ==================================================
// AUTHENTICATION — SIGN IN AND CURRENT SESSION
// ==================================================
// POST /login — Sign in and return an authenticated session.
app.post("/login", async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ message: "Username and password required." });
    }

    try {
        const [rows] = await db.query(
            `SELECT u.User_ID, u.UserName, u.Password, u.Status, u.Role_ID, r.RoleName, u.FirstName
             FROM User u
             JOIN Role r ON u.Role_ID = r.Role_ID
             WHERE u.UserName = ?`,
            [username]
        );

        if (rows.length === 0) {
            return res.status(401).json({ message: "Invalid username or password." });
        }

        const user = rows[0];

        // Check password
        const passwordMatch = await bcrypt.compare(password, user.Password);
        if (!passwordMatch) {
            return res.status(401).json({ message: "Invalid username or password." });
        }

        // Check account status
        if (user.Status === "Pending") {
            return res.status(403).json({ message: "Your account is pending approval." });
        }
        if (user.Status === "Rejected") {
            return res.status(403).json({ message: "Your account was rejected." });
        }
        if (user.Status === "Inactive") {
            return res.status(403).json({ message: "Your account is inactive." });
        }

        await db.query(
            `UPDATE User SET Last_Login = NOW() WHERE User_ID = ?`,
            [user.User_ID]
        );

        // Generate token
        const token = jwt.sign(
            { user_id: user.User_ID, role_id: user.Role_ID },
            process.env.JWT_SECRET,
            { expiresIn: "8h" }
        );

        res.json({
            token,
            user: {
                id: user.User_ID,
                username: user.UserName,
                firstName: user.FirstName,
                role_id: user.Role_ID,
                role: user.RoleName,
            },
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /auth/me — Return the current signed-in user's account details.
app.get("/auth/me", requireSession, (req, res) => {
    res.json({
        user: {
            id: req.user.user_id,
            username: req.user.username,
            firstName: req.user.firstName,
            role_id: req.user.role_id,
            role: req.user.role,
        },
    });
});

// ==================================================
// REGISTRATION, APPROVALS, AND ACCOUNT CREATION
// ==================================================
// POST /signup — Register a youth account for admin approval.
app.post("/signup", async (req, res) => {
    const {
        username,
        password,
        email,
        firstName,
        middleName,
        lastName,
        extension,
        birthday,
        address,
        phoneNumber,
        purok,
        youthClassification,
        guardianName,
        guardianContact,
    } = req.body;

    // Validate required fields
    if (!username || !password || !email || !firstName || !lastName || !birthday || !address || !phoneNumber || !purok || !youthClassification) {
        return res.status(400).json({ message: "Please fill in all required fields." });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (!/^[a-zA-Z0-9]+$/.test(username)) {
        return res.status(400).json({ message: "Username can contain only letters and numbers." });
    }

    if (!/^09\d{9}$/.test(String(phoneNumber))) {
        return res.status(400).json({ message: "Enter a valid 11-digit mobile number starting with 09." });
    }

    if (guardianContact && !/^09\d{9}$/.test(String(guardianContact))) {
        return res.status(400).json({ message: "Guardian contact must be an 11-digit mobile number starting with 09." });
    }

    const conn = await db.getConnection();

    try {
        // Check if username or email already exists
        const [existing] = await conn.query(
            "SELECT User_ID FROM User WHERE UserName = ? OR Email = ?",
            [username, email]
        );

        if (existing.length > 0) {
            conn.release();
            return res.status(409).json({ message: "Username or email is already taken." });
        }

        // Hash the password
        const hash = await bcrypt.hash(password, 10);

        await conn.beginTransaction();

        // Insert into User
        const [userResult] = await conn.query(
            `INSERT INTO User 
            (UserName, Password, Email, Status, FirstName, MiddleName, LastName, Extension, Birthday, Address, Phone_Number, ConsentGiven, ConsentDate, Role_ID)
            VALUES (?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, TRUE, NOW(), 3)`,
            [username, hash, email, firstName, middleName || null, lastName, extension || null, birthday, address, phoneNumber]
        );

        const userId = userResult.insertId;

        // Insert into YouthProfile
        await conn.query(
            `INSERT INTO YouthProfile 
             (User_ID, Youth_Classification, Purok, GuardianName, GuardianContact)
             VALUES (?, ?, ?, ?, ?)`,
            [userId, youthClassification, purok, guardianName || null, guardianContact || null]
        );

        await recordAudit(conn, { userId, action: "CREATE", entity: "User", entityId: userId, targetLabel: `${firstName} ${lastName} (@${username})`, details: { event: "Youth account registered", changes: [{ field: "Account status", to: "Pending approval" }] } });

        await conn.commit();
        conn.release();

        res.status(201).json({
            message: "Account created. Please wait for admin approval."
        });
    } catch (err) {
        await conn.rollback();
        conn.release();
        console.error(err);
        res.status(500).json({ message: "Server error. Please try again." });
    }
});

// GET /pending — List youth accounts awaiting approval (Admin only).
app.get("/pending", requireAdmin, async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT 
                u.User_ID, u.UserName, u.Email, u.FirstName, u.MiddleName, u.LastName,
                u.Birthday, u.Address, u.Phone_Number, u.ConsentDate,
                yp.Purok, yp.Youth_Classification, yp.GuardianName, yp.GuardianContact
             FROM User u
             JOIN YouthProfile yp ON u.User_ID = yp.User_ID
             WHERE u.Status = 'Pending' AND u.Role_ID = 3
             ORDER BY u.User_ID DESC`
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /approve/:userId — Approve a pending account (Admin only).
app.post("/approve/:userId", requireAdmin, async (req, res) => {
    const { userId } = req.params;

    try {
        const [result] = await db.query(
            `UPDATE User 
             SET Status = 'Verified', Verified_By = ?, Verified_At = NOW()
             WHERE User_ID = ? AND Status = 'Pending' AND Role_ID = 3`,
            [req.user.user_id, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Pending account not found." });
        }

        // Log the action
        const [targetUserRows] = await db.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?", [userId]);
        await recordAudit(db, { userId: req.user.user_id, action: "APPROVE", entity: "User", entityId: userId, targetLabel: `${displayPersonName(targetUserRows[0] || { User_ID: userId })} (youth)`, details: { event: "Youth account approved", changes: [{ field: "Account status", from: "Pending", to: "Verified" }] } });

        res.json({ message: "Account approved successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /reject/:userId — Reject a pending account (Admin only).
app.post("/reject/:userId", requireAdmin, async (req, res) => {
    const { userId } = req.params;

    try {
        const [result] = await db.query(
            `UPDATE User 
             SET Status = 'Rejected', Verified_By = ?, Verified_At = NOW()
             WHERE User_ID = ? AND Status = 'Pending' AND Role_ID = 3`,
            [req.user.user_id, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Pending account not found." });
        }

        const [targetUserRows] = await db.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?", [userId]);
        await recordAudit(db, { userId: req.user.user_id, action: "REJECT", entity: "User", entityId: userId, targetLabel: `${displayPersonName(targetUserRows[0] || { User_ID: userId })} (youth)`, details: { event: "Youth account rejected", changes: [{ field: "Account status", from: "Pending", to: "Rejected" }] } });

        res.json({ message: "Account rejected." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /admin/create-official — Create an SK Official or Admin account (Admin only).
app.post("/admin/create-official", requireAdmin, async (req, res) => {
    const {
        username,
        password,
        email,
        firstName,
        middleName,
        lastName,
        birthday,
        address,
        phoneNumber,
        roleId,      // 1 = Admin, 2 = SK Official
        position,    // only for SK Officials
        term,        // only for SK Officials
    } = req.body;

    // Validate
    if (!username || !password || !email || !firstName || !lastName || !birthday || !address || !phoneNumber || !roleId) {
        return res.status(400).json({ message: "Please fill in all required fields." });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (roleId !== 1 && roleId !== 2) {
        return res.status(400).json({ message: "Invalid role." });
    }

    if (roleId === 2 && (!position || !term)) {
        return res.status(400).json({ message: "Position and term are required for SK Officials." });
    }

    const conn = await db.getConnection();

    try {
        // Duplicate check
        const [existing] = await conn.query(
            "SELECT User_ID FROM User WHERE UserName = ? OR Email = ?",
            [username, email]
        );

        if (existing.length > 0) {
            conn.release();
            return res.status(409).json({ message: "Username or email is already taken." });
        }

        const hash = await bcrypt.hash(password, 10);

        await conn.beginTransaction();

        // Insert User — status is 'Verified' because Admin creates them directly
        const [userResult] = await conn.query(
            `INSERT INTO User 
             (UserName, Password, Email, Status, Verified_By, Verified_At, FirstName, MiddleName, LastName, Extension, Birthday, Address, Phone_Number, ConsentGiven, ConsentDate, Role_ID)
             VALUES (?, ?, ?, 'Verified', ?, NOW(), ?, ?, ?, NULL, ?, ?, ?, TRUE, NOW(), ?)`,
            [username, hash, email, req.user.user_id, firstName, middleName || null, lastName, birthday, address, phoneNumber, roleId]
        );

        const newUserId = userResult.insertId;

        // If SK Official, insert into SKOfficialProfile
        if (roleId === 2) {
            await conn.query(
                `INSERT INTO SKOfficialProfile (User_ID, Position, Term)
                 VALUES (?, ?, ?)`,
                [newUserId, position, term]
            );
        }

        // Audit log
        await recordAudit(conn, { userId: req.user.user_id, action: "CREATE", entity: "User", entityId: newUserId, targetLabel: `${firstName} ${lastName} (@${username})`, details: { event: roleId === 2 ? "SK official account created" : "Admin account created", summary: `Created with status Verified.` } });

        await conn.commit();
        conn.release();

        res.status(201).json({
            message: "Account created successfully.",
            userId: newUserId,
            username,
        });
    } catch (err) {
        await conn.rollback();
        conn.release();
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// ACTIVITIES
// ==================================================
// POST /activities — Create an activity (SK Official).
app.post("/activities", requireSK, async (req, res) => {
    const {
        title,
        description,
        category,
        activityDate,
        activityEndDate,
        scheduleMode,
        dailySchedule,
        startTime,
        endTime,
        venue,
        status,
        bannerDataUrl,
    } = req.body;

    // Validate required fields
    if (!title || !category || !activityDate || !activityEndDate || !startTime || !endTime || !venue) return res.status(400).json({ message: "Please fill in all required fields." });
    if (activityEndDate < activityDate) return res.status(400).json({ message: "End date must be on or after start date." });
    const sessions = Array.isArray(dailySchedule) ? dailySchedule : [];
    if (!isCompleteSchedule(activityDate, activityEndDate, sessions)) return res.status(400).json({ message: "A valid time schedule is required for every activity day." });

    // Validate status
    const allowedStatuses = ["Draft", "Published", "Cancelled", "Completed"];
    const finalStatus = status || "Draft";
    if (!allowedStatuses.includes(finalStatus)) {
        return res.status(400).json({ message: "Invalid status." });
    }

    const finalSession = sessions[sessions.length - 1];
    const combinedEndDateTime = new Date(`${finalSession.date}T${finalSession.endTime}`);
    const now = new Date();
    if (combinedEndDateTime < now) {
        return res.status(400).json({ message: "You cannot create an activity that ends in the past." });
    }
    try { decodeActivityBanner(bannerDataUrl); } catch (err) { return res.status(400).json({ message: err.message }); }
    // ----------------------

    let savedBannerPath = null;
    let activityCreated = false;
    try {
        savedBannerPath = await saveActivityBanner(bannerDataUrl);
        const [result] = await db.query(
            `INSERT INTO Activity 
             (Title, Description, Category, Activity_Date, Activity_End_Date, Start_Time, End_Time, Schedule_Mode, Venue, Status, Created_By, Banner_Path)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                title,
                description || null,
                category,
                activityDate,
                activityEndDate,
                startTime,
                endTime,
                scheduleMode === "custom" ? "custom" : "same",
                venue,
                finalStatus,
                req.user.user_id,
                savedBannerPath,
            ]
        );

        const newActivityId = result.insertId;
        activityCreated = true;
        for (const day of sessions) await db.query("INSERT INTO ActivityDaySchedule (Activity_ID, Session_Date, Start_Time, End_Time) VALUES (?, ?, ?, ?)", [newActivityId, day.date, day.startTime, day.endTime]);

        // Audit log
        await recordAudit(db, { userId: req.user.user_id, action: "CREATE", entity: "Activity", entityId: newActivityId, targetLabel: title, details: { event: finalStatus === "Published" ? "Activity published" : "Activity created", summary: `${category} · ${activityDate}${activityEndDate !== activityDate ? ` to ${activityEndDate}` : ""} · ${finalStatus}` } });

        // --- NOTIFICATION BROADCAST LOGIC ---
        if (finalStatus === "Published") {
            const [youthList] = await db.query(
                "SELECT User_ID FROM User WHERE Role_ID = 3 AND Status = 'Verified'"
            );

            for (const y of youthList) {
                await db.query(
                    `INSERT INTO Notification (User_ID, Title, Message, Type, Reference_ID)
                     VALUES (?, ?, ?, 'Activity', ?)`,
                    [
                        y.User_ID,
                        `New Activity: ${title}`,
                        `A new activity "${title}" has been scheduled at ${venue}.`,
                        newActivityId
                    ]
                );
            }
        }
        // ------------------------------------

        res.status(201).json({
            message: "Activity created successfully.",
            activityId: newActivityId,
        });
    } catch (err) {
        if (!activityCreated) await removeActivityBanner(savedBannerPath);
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /activities — List activities visible to the signed-in user.
// Optional query parameters: status=Published and mine=true.
app.get("/activities", async (req, res) => {
    await autoCompletePastActivities();
    // Require any valid token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const { status, mine } = req.query;

    let sql = `
        SELECT 
            a.Activity_ID,
            a.Title,
            a.Description,
            a.Category,
            a.Activity_Date,
            a.Activity_End_Date,
            a.Schedule_Mode,
            a.Start_Time,
            a.End_Time,
            (SELECT ds.End_Time FROM ActivityDaySchedule ds WHERE ds.Activity_ID = a.Activity_ID ORDER BY ds.Session_Date DESC LIMIT 1) AS Last_Session_End_Time,
            a.Venue,
            a.Banner_Path,
            a.Status,
            a.Created_By,
            u.FirstName,
            u.LastName,
            u.Extension
        FROM Activity a
        JOIN User u ON a.Created_By = u.User_ID
        WHERE 1=1
    `;
    const params = [];

    // Non-admin, non-official users only see Published activities
    if (decoded.role_id === 3) {
        sql += " AND a.Status IN ('Published', 'Completed', 'Cancelled')";
    } else if (status) {
        sql += " AND a.Status = ?";
        params.push(status);
    }

    // Optional: only show activities created by the current user
    if (mine === "true" && (decoded.role_id === 1 || decoded.role_id === 2)) {
        sql += " AND a.Created_By = ?";
        params.push(decoded.user_id);
    }

    sql += " ORDER BY a.Activity_Date DESC, a.Start_Time DESC";

    try {
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /activities/:id — Return one activity's details.
app.get("/activities/:id", async (req, res) => {
    await autoCompletePastActivities();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const { id } = req.params;

    try {
        const [rows] = await db.query(
            `SELECT 
                a.Activity_ID,
                a.Title,
                a.Description,
                a.Category,
                a.Activity_Date,
            a.Activity_End_Date,
            a.Schedule_Mode,
            a.Start_Time,
                a.End_Time,
                a.Venue,
                a.Banner_Path,
                a.Status,
                a.Created_By,
                u.FirstName AS CreatorFirst,
                u.LastName AS CreatorLast,
                u.Extension AS CreatorExt
             FROM Activity a
             JOIN User u ON a.Created_By = u.User_ID
             WHERE a.Activity_ID = ?`,
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        // Youth can view Published, Completed, and Cancelled (but NOT Drafts)
        if (decoded.role_id === 3 && rows[0].Status === "Draft") {
            return res.status(403).json({ message: "This activity is not available." });
        }

        const [dailySchedule] = await db.query("SELECT DATE_FORMAT(Session_Date, '%Y-%m-%d') AS Session_Date, Start_Time, End_Time FROM ActivityDaySchedule WHERE Activity_ID = ? ORDER BY Session_Date", [id]);
        rows[0].Daily_Schedule = dailySchedule;
        res.json(rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// PUT /activities/:id — Update an activity (SK Official).
app.put("/activities/:id", requireSK, async (req, res) => {
    const { id } = req.params;
    const {
        title,
        description,
        category,
        activityDate,
        activityEndDate,
        scheduleMode,
        dailySchedule,
        startTime,
        endTime,
        venue,
        status,
        bannerDataUrl,
        removeBanner,
    } = req.body;

    if (!title || !category || !activityDate || !activityEndDate || !startTime || !endTime || !venue) return res.status(400).json({ message: "Please fill in all required fields." });
    if (activityEndDate < activityDate) return res.status(400).json({ message: "End date must be on or after start date." });
    const sessions = Array.isArray(dailySchedule) ? dailySchedule : [];
    if (!isCompleteSchedule(activityDate, activityEndDate, sessions)) return res.status(400).json({ message: "A valid time schedule is required for every activity day." });

    const allowedStatuses = ["Draft", "Published", "Cancelled", "Completed"];
    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid status." });
    }

    const finalSession = sessions[sessions.length - 1];
    const combinedEndDateTime = new Date(`${finalSession.date}T${finalSession.endTime}`);
    const now = new Date();
    if (combinedEndDateTime < now && status !== "Completed") {
        return res.status(400).json({ message: "You cannot edit an activity to end in the past." });
    }
    try { decodeActivityBanner(bannerDataUrl); } catch (err) { return res.status(400).json({ message: err.message }); }
    // ----------------------

    let newlySavedBannerPath = null;
    let activityUpdated = false;
    try {
        // Check ownership — SK can only edit their own, Admin can edit any
        const [existing] = await db.query(
            "SELECT Created_By, Banner_Path, Title, Description, Category, Activity_Date, Activity_End_Date, Start_Time, End_Time, Schedule_Mode, Venue, Status FROM Activity WHERE Activity_ID = ?",
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        if (req.user.role_id === 2 && existing[0].Created_By !== req.user.user_id) {
            return res.status(403).json({ message: "You can only edit your own activities." });
        }

        const oldBannerPath = existing[0].Banner_Path;
        const [oldDailySchedule] = await db.query("SELECT DATE_FORMAT(Session_Date, '%Y-%m-%d') AS Session_Date, Start_Time, End_Time FROM ActivityDaySchedule WHERE Activity_ID = ? ORDER BY Session_Date", [id]);
        let newBannerPath = oldBannerPath;
        if (bannerDataUrl) {
            newlySavedBannerPath = await saveActivityBanner(bannerDataUrl);
            newBannerPath = newlySavedBannerPath;
        } else if (removeBanner === true) {
            newBannerPath = null;
        }

        await db.query(
            `UPDATE Activity
             SET Title = ?, Description = ?, Category = ?, Activity_Date = ?, Activity_End_Date = ?, Start_Time = ?, End_Time = ?, Schedule_Mode = ?, Venue = ?, Status = ?, Banner_Path = ?
             WHERE Activity_ID = ?`,
            [title, description || null, category, activityDate, activityEndDate, startTime, endTime, scheduleMode === "custom" ? "custom" : "same", venue, status, newBannerPath, id]
        );
        activityUpdated = true;

        await db.query("DELETE FROM ActivityDaySchedule WHERE Activity_ID = ?", [id]);
        for (const day of sessions) await db.query("INSERT INTO ActivityDaySchedule (Activity_ID, Session_Date, Start_Time, End_Time) VALUES (?, ?, ?, ?)", [id, day.date, day.startTime, day.endTime]);

        const changes = auditFieldChanges(existing[0], { Title: title, Description: description || null, Category: category, Activity_Date: activityDate, Activity_End_Date: activityEndDate, Start_Time: startTime, End_Time: endTime, Schedule_Mode: scheduleMode === "custom" ? "custom" : "same", Venue: venue, Status: status }, [["Title", "Title"], ["Description", "Description", false], ["Category", "Category"], ["Activity_Date", "Start date"], ["Activity_End_Date", "End date"], ["Start_Time", "Start time"], ["End_Time", "End time"], ["Schedule_Mode", "Schedule mode"], ["Venue", "Venue"], ["Status", "Status"]]);
        const oldScheduleDetail = oldDailySchedule.map((day) => `${day.Session_Date} ${String(day.Start_Time).slice(0, 5)}–${String(day.End_Time).slice(0, 5)}`);
        const newScheduleDetail = sessions.map((day) => `${day.date} ${day.startTime}–${day.endTime}`);
        if (JSON.stringify(oldScheduleDetail) !== JSON.stringify(newScheduleDetail)) changes.push({ field: "Daily schedule", from: oldScheduleDetail, to: newScheduleDetail });
        if (oldBannerPath !== newBannerPath) changes.push({ field: "Banner image", changed: true });
        const event = existing[0].Status !== status && status === "Cancelled" ? "Activity cancelled" : existing[0].Status !== status && status === "Published" ? "Activity published" : "Activity updated";
        await recordAudit(db, { userId: req.user.user_id, action: "UPDATE", entity: "Activity", entityId: id, targetLabel: title, details: { event, summary: changes.length ? `${changes.length} field${changes.length === 1 ? "" : "s"} changed.` : "Saved without field changes.", changes } });

        if (oldBannerPath && oldBannerPath !== newBannerPath) await removeActivityBanner(oldBannerPath);

        res.json({ message: "Activity updated successfully." });
    } catch (err) {
        if (!activityUpdated) await removeActivityBanner(newlySavedBannerPath);
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// DELETE /activities/:id — Delete an activity (SK Official; ownership is checked).
app.delete("/activities/:id", requireSK, async (req, res) => {
    const { id } = req.params;

    try {
        const [existing] = await db.query(
            "SELECT Created_By, Title, Banner_Path FROM Activity WHERE Activity_ID = ?",
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        // SK can only delete their own
        if (req.user.role_id === 2 && existing[0].Created_By !== req.user.user_id) {
            return res.status(403).json({ message: "You can only delete your own activities." });
        }

        // Check if activity has attendance records
        const [attendanceCheck] = await db.query(
            "SELECT COUNT(*) AS count FROM Attendance WHERE Activity_ID = ?",
            [id]
        );

        if (attendanceCheck[0].count > 0) {
            return res.status(400).json({
                message: "Cannot delete an activity that already has attendance records. Cancel it instead."
            });
        }

        await db.query("DELETE FROM Activity WHERE Activity_ID = ?", [id]);
        await removeActivityBanner(existing[0].Banner_Path);

        await recordAudit(db, { userId: req.user.user_id, action: "DELETE", entity: "Activity", entityId: id, targetLabel: existing[0].Title || `Activity #${id}`, details: { event: "Activity deleted", summary: "The activity and its schedule were removed." } });

        res.json({ message: "Activity deleted successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// ANNOUNCEMENTS
// ==================================================

// POST /announcements — Create an announcement (SK Official).
app.post("/announcements", requireSK, async (req, res) => {
    const { title, content, status, activityId } = req.body;

    if (!title || !content) {
        return res.status(400).json({ message: "Title and content are required." });
    }

    const allowedStatuses = ["Draft", "Published", "Archived"];
    const finalStatus = status || "Draft";

    if (!allowedStatuses.includes(finalStatus)) {
        return res.status(400).json({ message: "Invalid status." });
    }

    try {
        if (activityId) {
            const [check] = await db.query(
                "SELECT Activity_ID FROM Activity WHERE Activity_ID = ?",
                [activityId]
            );
            if (check.length === 0) {
                return res.status(400).json({ message: "Activity not found." });
            }
        }

        const [result] = await db.query(
            `INSERT INTO Announcement 
            (Title, Content, Status, Audience, Date_Posted, Created_By, Activity_ID)
            VALUES (?, ?, ?, 'All', NOW(), ?, ?)`,
            [title, content, finalStatus, req.user.user_id, activityId || null]
        );

        const newAnnouncementId = result.insertId;

        await recordAudit(db, { userId: req.user.user_id, action: "CREATE", entity: "Announcement", entityId: newAnnouncementId, targetLabel: title, details: { event: finalStatus === "Published" ? "Announcement published" : "Announcement created", summary: `Status: ${finalStatus}${activityId ? ` · linked activity #${activityId}` : ""}` } });

        // --- NOTIFICATION BROADCAST LOGIC FOR ANNOUNCEMENTS ---
        if (finalStatus === "Published") {
            const [youthList] = await db.query(
                "SELECT User_ID FROM User WHERE Role_ID = 3 AND Status = 'Verified'"
            );

            for (const y of youthList) {
                await db.query(
                    `INSERT INTO Notification (User_ID, Title, Message, Type, Reference_ID)
                     VALUES (?, ?, ?, 'Announcement', ?)`,
                    [
                        y.User_ID,
                        `New Announcement: ${title}`,
                        `An announcement was posted by your SK Officials.`,
                        newAnnouncementId
                    ]
                );
            }
        }
        // ------------------------------------------------------

        res.status(201).json({
            message: "Announcement created successfully.",
            announcementId: newAnnouncementId,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /announcements — List announcements visible to the signed-in user.
app.get("/announcements", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const role = decoded.role_id;
    const userId = decoded.user_id;

    let sql = `
        SELECT 
            a.Announcement_ID,
            a.Title,
            a.Content,
            a.Status,
            a.Audience,
            a.Date_Posted,
            a.Created_By,
            a.Activity_ID,
            u.FirstName,
            u.LastName,
            u.Extension
        FROM Announcement a
        JOIN User u ON a.Created_By = u.User_ID
        WHERE 1=1
    `;
    const params = [];

    // Admin sees everything
    if (role === 1) {
        // no filter
    }
    // SK Official: own drafts + published announcements targeted at them
    else if (role === 2) {
        sql += ` AND (
            a.Created_By = ?
            OR a.Status = 'Published'
        )`;
        params.push(userId);
    }
    // Youth: only Published announcements with audience All or Youth
    else {
        sql += ` AND a.Status = 'Published'`;
    }

    sql += " ORDER BY a.Date_Posted DESC";

    try {
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /announcements/:id — Return one announcement's details.
app.get("/announcements/:id", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const { id } = req.params;

    try {
        const [rows] = await db.query(
            `SELECT 
                a.Announcement_ID,
                a.Title,
                a.Content,
                a.Status,
                a.Audience,
                a.Date_Posted,
                a.Created_By,
                a.Activity_ID,
                u.FirstName AS CreatorFirst,
                u.LastName AS CreatorLast,
                u.Extension AS CreatorExt,
                act.Title AS RelatedActivityTitle
             FROM Announcement a
             JOIN User u ON a.Created_By = u.User_ID
             LEFT JOIN Activity act ON a.Activity_ID = act.Activity_ID
             WHERE a.Announcement_ID = ?`,
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "Announcement not found." });
        }

        const ann = rows[0];

        // Youth can only view Published with audience All/Youth
        if (decoded.role_id === 3) {
            if (ann.Status !== "Published") {
                return res.status(403).json({ message: "This announcement is not available." });
            }
        }
        // SK can only view own drafts + published targeted ones
        else if (decoded.role_id === 2) {
            const isOwn = ann.Created_By === decoded.user_id;
            const isPublished = ann.Status === "Published";
            if (!isOwn && !isPublished) {
                return res.status(403).json({ message: "This announcement is not available." });
            }
        }

        res.json(ann);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// PUT /announcements/:id — Update an announcement (owner SK Official).
app.put("/announcements/:id", requireSK, async (req, res) => {
    const { id } = req.params;
    const { title, content, status, activityId } = req.body;

    if (!title || !content) {
        return res.status(400).json({ message: "Title and content are required." });
    }

    const allowedStatuses = ["Draft", "Published", "Archived"];

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid status." });
    }

    try {
        const [existing] = await db.query(
            "SELECT Created_By, Title, Content, Status, Activity_ID FROM Announcement WHERE Announcement_ID = ?",
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Announcement not found." });
        }

        if (existing[0].Created_By !== req.user.user_id) {
            return res.status(403).json({ message: "You can only edit your own announcements." });
        }

        await db.query(
            `UPDATE Announcement
             SET Title = ?, Content = ?, Status = ?, Activity_ID = ?
             WHERE Announcement_ID = ?`,
            [title, content, status, activityId || null, id]
        );

        const changes = auditFieldChanges(existing[0], { Title: title, Status: status, Activity_ID: activityId || null }, [["Title", "Title"], ["Status", "Status"], ["Activity_ID", "Linked activity"]]);
        if ((existing[0].Content || "") !== content) changes.push({ field: "Content", changed: true });
        const event = existing[0].Status !== status && status === "Published" ? "Announcement published" : existing[0].Status !== status && status === "Archived" ? "Announcement archived" : "Announcement updated";
        await recordAudit(db, { userId: req.user.user_id, action: "UPDATE", entity: "Announcement", entityId: id, targetLabel: title, details: { event, summary: changes.length ? `${changes.length} field${changes.length === 1 ? "" : "s"} changed.` : "Saved without field changes.", changes } });

        res.json({ message: "Announcement updated successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// DELETE /announcements/:id — Delete an announcement (owner SK Official).
app.delete("/announcements/:id", requireSK, async (req, res) => {
    const { id } = req.params;

    try {
        const [existing] = await db.query(
            "SELECT Created_By, Title, Content, Status, Activity_ID FROM Announcement WHERE Announcement_ID = ?",
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Announcement not found." });
        }

        if (existing[0].Created_By !== req.user.user_id) {
            return res.status(403).json({ message: "You can only delete your own announcements." });
        }

        await db.query("DELETE FROM Announcement WHERE Announcement_ID = ?", [id]);

        await recordAudit(db, { userId: req.user.user_id, action: "DELETE", entity: "Announcement", entityId: id, targetLabel: existing[0].Title || `Announcement #${id}`, details: { event: "Announcement deleted" } });

        res.json({ message: "Announcement deleted successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// ATTENDANCE, PARTICIPATION HISTORY, AND QR CHECK-IN
// ==================================================
// GET /attendance/sessions — List activity sessions and punch totals (SK Official or Admin).
app.get("/attendance/sessions", requireSK_OR_admin, async (req, res) => {
    const { date, range = "today" } = req.query;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ message: "A valid session date is required." });
    const rangeSql = {
        today: "ds.Session_Date = ?",
        past: "ds.Session_Date < ?",
        upcoming: "ds.Session_Date > ? AND ds.Session_Date <= DATE_ADD(CAST(? AS DATE), INTERVAL 30 DAY)",
    }[range];
    if (!rangeSql) return res.status(400).json({ message: "Choose today, past, or upcoming sessions." });
    const params = range === "upcoming" ? [date, date] : [date];
    const sortOrder = range === "past" ? "DESC" : "ASC";

    try {
        const [rows] = await db.query(
            `SELECT a.Activity_ID, a.Title, a.Category, a.Venue, a.Banner_Path, a.Status,
                    DATE_FORMAT(ds.Session_Date, '%Y-%m-%d') AS Session_Date,
                    TIME_FORMAT(ds.Start_Time, '%H:%i:%s') AS Start_Time,
                    TIME_FORMAT(ds.End_Time, '%H:%i:%s') AS End_Time,
                    (SELECT COUNT(*) FROM User u WHERE u.Role_ID = 3 AND u.Status = 'Verified') AS Total_Youth,
                    (SELECT COUNT(*) FROM Attendance att WHERE att.Activity_ID = a.Activity_ID AND att.Attendance_Date = ds.Session_Date AND att.Time_In_At IS NOT NULL) AS Checked_In,
                    (SELECT COUNT(*) FROM Attendance att WHERE att.Activity_ID = a.Activity_ID AND att.Attendance_Date = ds.Session_Date AND att.Time_Out_At IS NOT NULL) AS Checked_Out,
                    (SELECT COUNT(*) FROM Attendance att WHERE att.Activity_ID = a.Activity_ID AND att.Attendance_Date = ds.Session_Date AND att.Time_In_At IS NOT NULL AND att.Status = 'Late') AS Late_Count
             FROM Activity a
             JOIN ActivityDaySchedule ds ON ds.Activity_ID = a.Activity_ID
             WHERE a.Status IN ('Published', 'Completed') AND ${rangeSql}
             ORDER BY ds.Session_Date ${sortOrder}, ds.Start_Time ASC
             LIMIT 60`,
            params
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Could not load attendance sessions." });
    }
});

// GET /activities/:id/youth-list — List youth and their attendance statuses for an activity.
app.get("/activities/:id/youth-list", async (req, res) => {
    const sessionDate = req.query.date;
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    try {
        jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const { id } = req.params;

    try {
        // 1. Check activity exists
        const [activityCheck] = await db.query(
            "SELECT Activity_ID, Title, Status, Activity_Date, Activity_End_Date FROM Activity WHERE Activity_ID = ?",
            [id]
        );

        if (activityCheck.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        const day = sessionDate || dateOnly(activityCheck[0].Activity_Date);
        const [schedule] = await db.query("SELECT DATE_FORMAT(Session_Date, '%Y-%m-%d') AS Session_Date, Start_Time, End_Time FROM ActivityDaySchedule WHERE Activity_ID = ? AND Session_Date = ?", [id, day]);
        if (!schedule.length) return res.status(400).json({ message: "There is no session scheduled for that date." });

        // Get verified youth and attendance for the selected activity date.
        const [rows] = await db.query(
            `SELECT 
                u.User_ID,
                u.UserName,
                u.FirstName,
                u.MiddleName,
                u.LastName,
                u.Extension,
                yp.Purok,
                yp.Youth_Classification,
                att.Attendance_ID,
                att.Status AS Attendance_Status,
                att.Entry_Method,
                att.Timestamp,
                att.Time_In_At,
                att.Time_Out_At,
                att.Recorded_By
             FROM User u
             JOIN YouthProfile yp ON u.User_ID = yp.User_ID
             LEFT JOIN Attendance att 
                ON att.User_ID = u.User_ID AND att.Activity_ID = ? AND att.Attendance_Date = ?
             WHERE u.Role_ID = 3 
               AND u.Status = 'Verified'
             ORDER BY u.LastName ASC, u.FirstName ASC`,
            [id, day]
        );

        res.json({
            activity: {
                Activity_ID: activityCheck[0].Activity_ID,
                Title: activityCheck[0].Title,
                Status: activityCheck[0].Status,
                Activity_Date: activityCheck[0].Activity_Date,
                Activity_End_Date: activityCheck[0].Activity_End_Date,
                Session_Date: day,
                Start_Time: schedule[0].Start_Time,
                End_Time: schedule[0].End_Time,
            },
            youth: rows,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /activities/:id/attendance — Legacy manual attendance endpoint (currently disabled).
app.post("/activities/:id/attendance", requireSK, async (req, res) => {
    return res.status(410).json({ message: "Manual attendance marking is disabled. Use QR check-in/check-out or an official correction with a reason." });
});
// POST /attendance/correct — Correct attendance with a reason (SK Official).
app.post("/attendance/correct", requireSK, async (req, res) => {
    const { activityId, userId, date, action, correctedTime } = req.body;
    const reason = String(req.body.reason || "").trim();
    if (!activityId || !userId || !date || !["in", "out"].includes(action) || !reason) return res.status(400).json({ message: "Activity, youth, date, correction action, and reason are required." });
    if (correctedTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(correctedTime)) return res.status(400).json({ message: "Correction time must use HH:MM (24-hour time)." });
    const correctedAt = correctedTime ? `${date} ${correctedTime}:00` : null;
    let conn;
    try {
        conn = await db.getConnection();
        const [schedule] = await conn.query("SELECT Session_Date FROM ActivityDaySchedule WHERE Activity_ID = ? AND Session_Date = ?", [activityId, date]);
        const [activityRows] = await conn.query("SELECT Title FROM Activity WHERE Activity_ID = ?", [activityId]);
        if (!schedule.length) return res.status(400).json({ message: "There is no session scheduled for that date." });
        const [youthRows] = await conn.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ? AND Role_ID = 3 AND Status = 'Verified'", [userId]);
        if (!youthRows.length) return res.status(400).json({ message: "The selected youth account is not verified." });

        await conn.beginTransaction();
        let attendanceId;
        const [existing] = await conn.query("SELECT Attendance_ID, Time_In_At, Time_Out_At, Status FROM Attendance WHERE Activity_ID = ? AND User_ID = ? AND Attendance_Date = ? FOR UPDATE", [activityId, userId, date]);
        if (action === "in") {
            if (existing.length) {
                // Entry_Method is a legacy enum; the specific method belongs in Time_In_Method.
                await conn.query("UPDATE Attendance SET Time_In_At = COALESCE(?, NOW()), Time_In_Method = 'Official correction', Correction_Reason = ?, Status = 'Late', Entry_Method = 'Manual', Recorded_By = ? WHERE Attendance_ID = ?", [correctedAt, reason, req.user.user_id, existing[0].Attendance_ID]);
                attendanceId = existing[0].Attendance_ID;
            } else {
                const [result] = await conn.query("INSERT INTO Attendance (Activity_ID, Attendance_Date, User_ID, Status, Entry_Method, Recorded_By, Time_In_At, Time_In_Method, Correction_Reason) VALUES (?, ?, ?, 'Late', 'Manual', ?, COALESCE(?, NOW()), 'Official correction', ?)", [activityId, date, userId, req.user.user_id, correctedAt, reason]);
                attendanceId = result.insertId;
            }
        } else {
            if (!existing.length || !existing[0].Time_In_At) {
                await conn.rollback();
                return res.status(400).json({ message: "Record the youth's check-in before correcting checkout." });
            }
            await conn.query("UPDATE Attendance SET Time_Out_At = COALESCE(?, NOW()), Time_Out_Method = 'Official correction', Correction_Reason = ?, Recorded_By = ? WHERE Attendance_ID = ?", [correctedAt, reason, req.user.user_id, existing[0].Attendance_ID]);
            attendanceId = existing[0].Attendance_ID;
        }
        const [correctedRows] = await conn.query("SELECT Time_In_At, Time_Out_At, Status FROM Attendance WHERE Attendance_ID = ?", [attendanceId]);
        const correctedField = action === "in" ? "Time_In_At" : "Time_Out_At";
        const correctedLabel = action === "in" ? "Check-in time" : "Check-out time";
        await recordAudit(conn, { userId: req.user.user_id, action: "UPDATE", entity: "Attendance", entityId: attendanceId, targetLabel: `${displayPersonName(youthRows[0])} · ${activityRows[0]?.Title || `Activity #${activityId}`} · ${date}`, details: { event: action === "in" ? "Check-in corrected" : "Check-out corrected", summary: "Attendance time was corrected by an SK official.", changes: [{ field: correctedLabel, from: existing[0]?.[correctedField] || null, to: correctedRows[0]?.[correctedField] || correctedAt || "Recorded now" }], reason } });
        await conn.commit();
        res.json({ message: "Attendance correction saved with an audit reason." });
    } catch (err) {
        if (conn) await conn.rollback().catch(() => {});
        console.error("Attendance correction failed:", err);
        res.status(500).json({ message: "Could not save the attendance correction. Check the server log for the specific database error." });
    } finally {
        if (conn) conn.release();
    }
});

// POST /attendance/punch — Record a youth QR check-in or check-out.
app.post("/attendance/punch", async (req, res) => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return res.status(401).json({ message: "No token provided." });
    let youth;
    try { youth = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET); }
    catch { return res.status(401).json({ message: "Invalid or expired token." }); }
    if (youth.role_id !== 3) return res.status(403).json({ message: "Only youth accounts can use attendance QR codes." });
    const { activityId, token, date: sessionDate, action } = req.body;
    if (!activityId || !token || !sessionDate || !["in", "out"].includes(action)) return res.status(400).json({ message: "Activity, QR, date, and punch action are required." });
    try {
        const [acts] = await db.query("SELECT Title, Status, CheckIn_Token FROM Activity WHERE Activity_ID = ?", [activityId]);
        const [youthRows] = await db.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?", [youth.user_id]);
        if (!acts.length) return res.status(404).json({ message: "Activity not found." });
        if (!["Published", "Completed"].includes(acts[0].Status) || acts[0].CheckIn_Token !== token) return res.status(400).json({ message: "This QR code is invalid or the activity is not open for attendance." });
        const [windows] = await db.query(
            `SELECT TIMESTAMP(Session_Date, Start_Time) AS start_at, TIMESTAMP(Session_Date, End_Time) AS end_at,
                    TIMESTAMPADD(MINUTE, -30, TIMESTAMP(Session_Date, Start_Time)) AS in_open,
                    TIMESTAMPADD(SECOND, TIMESTAMPDIFF(SECOND, TIMESTAMP(Session_Date, Start_Time), TIMESTAMP(Session_Date, End_Time)) DIV 2, TIMESTAMP(Session_Date, Start_Time)) AS in_close,
                    TIMESTAMPADD(MINUTE, -60, TIMESTAMP(Session_Date, End_Time)) AS out_open,
                    TIMESTAMPADD(MINUTE, 30, TIMESTAMP(Session_Date, End_Time)) AS out_close,
                    NOW() AS now_at
             FROM ActivityDaySchedule WHERE Activity_ID = ? AND Session_Date = ?`, [activityId, sessionDate]);
        if (!windows.length) return res.status(400).json({ message: "There is no session scheduled for that date." });
        const w = windows[0];
        const [existing] = await db.query("SELECT Attendance_ID, Time_In_At, Time_Out_At FROM Attendance WHERE Activity_ID = ? AND User_ID = ? AND Attendance_Date = ?", [activityId, youth.user_id, sessionDate]);
        if (action === "in") {
            if (acts[0].Status !== "Published") return res.status(403).json({ message: "Check-in is closed for this activity." });
            if (w.now_at < w.in_open) return res.status(403).json({ message: "Check-in opens 30 minutes before the session starts." });
            if (w.now_at >= w.in_close) return res.status(403).json({ message: "The check-in window has closed. Ask an SK official to record a correction with a reason." });
            if (existing.length && existing[0].Time_In_At) return res.json({ message: "You are already checked in for this session.", already: true, activityTitle: acts[0].Title });
            const late = w.now_at > new Date(new Date(w.start_at).getTime() + 30 * 60000);
            let attendanceId;
            if (existing.length) {
                await db.query("UPDATE Attendance SET Time_In_At = NOW(), Time_In_Method = 'QR', Status = ?, Entry_Method = 'QR', Recorded_By = ? WHERE Attendance_ID = ?", [late ? "Late" : "Present", youth.user_id, existing[0].Attendance_ID]);
                attendanceId = existing[0].Attendance_ID;
            } else {
                const [result] = await db.query("INSERT INTO Attendance (Activity_ID, Attendance_Date, User_ID, Status, Entry_Method, Recorded_By, Time_In_At, Time_In_Method) VALUES (?, ?, ?, ?, 'QR', ?, NOW(), 'QR')", [activityId, sessionDate, youth.user_id, late ? "Late" : "Present", youth.user_id]);
                attendanceId = result.insertId;
            }
            await recordAudit(db, { userId: youth.user_id, action: existing.length ? "UPDATE" : "CREATE", entity: "Attendance", entityId: attendanceId, targetLabel: `${displayPersonName(youthRows[0] || { User_ID: youth.user_id })} · ${acts[0].Title} · ${sessionDate}`, details: { event: "Youth checked in via QR", summary: late ? "Recorded as Late." : "Recorded as Present.", changes: [{ field: "Check-in", from: "Not recorded", to: late ? "Late" : "Present" }] } });
            return res.status(201).json({ message: late ? "Checked in late." : "Checked in on time.", activityTitle: acts[0].Title, late });
        }
        if (!existing.length || !existing[0].Time_In_At) return res.status(400).json({ message: "Check in before you check out." });
        if (existing[0].Time_Out_At) return res.json({ message: "You are already checked out.", already: true, activityTitle: acts[0].Title });
        if (w.now_at < w.out_open) return res.status(403).json({ message: "Checkout is not open yet. Checking out more than one hour early requires an SK official's approval and reason." });
        if (w.now_at >= w.out_close) return res.status(403).json({ message: "This session is locked. Ask an SK official to record a checkout correction with a reason." });
        await db.query("UPDATE Attendance SET Time_Out_At = NOW(), Time_Out_Method = 'QR' WHERE Attendance_ID = ?", [existing[0].Attendance_ID]);
        await recordAudit(db, { userId: youth.user_id, action: "UPDATE", entity: "Attendance", entityId: existing[0].Attendance_ID, targetLabel: `${displayPersonName(youthRows[0] || { User_ID: youth.user_id })} · ${acts[0].Title} · ${sessionDate}`, details: { event: "Youth checked out via QR", summary: "Check-out recorded successfully.", changes: [{ field: "Check-out", from: "Not recorded", to: w.now_at }] } });
        return res.json({ message: "Checked out successfully.", activityTitle: acts[0].Title });
    } catch (err) { console.error(err); return res.status(500).json({ message: "Server error." }); }
});

// GET /attendance/mine — Return the signed-in youth's participation history.
app.get("/attendance/mine", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    // Only Youth (role_id 3) have "participation history" in this context
    if (decoded.role_id !== 3) {
        return res.status(403).json({ message: "This feature is for youth accounts only." });
    }

    try {
        const [rows] = await db.query(
            `SELECT 
                att.Attendance_ID,
                att.Status,
                att.Entry_Method,
                att.Timestamp,
                att.Time_In_At,
                att.Time_Out_At,
                a.Activity_ID,
                a.Title,
                a.Description,
                a.Category,
                a.Banner_Path,
                a.Activity_Date,
                a.Activity_End_Date,
                att.Attendance_Date,
                ds.Start_Time,
                ds.End_Time,
                a.Venue,
                a.Status AS Activity_Status
             FROM Attendance att
             JOIN Activity a ON att.Activity_ID = a.Activity_ID
             JOIN ActivityDaySchedule ds ON ds.Activity_ID = att.Activity_ID AND ds.Session_Date = att.Attendance_Date
             WHERE att.User_ID = ?
             ORDER BY att.Attendance_Date DESC, ds.Start_Time DESC`,
            [decoded.user_id]
        );

        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /activities/:id/attendance-summary — Return attendance counts grouped by status.
app.get("/activities/:id/attendance-summary", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    try {
        jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const { id } = req.params;

    try {
        const [rows] = await db.query(
            `SELECT 
                SUM(CASE WHEN Status = 'Present' THEN 1 ELSE 0 END) AS present_count,
                SUM(CASE WHEN Status = 'Late'    THEN 1 ELSE 0 END) AS late_count,
                SUM(CASE WHEN Status = 'Absent'  THEN 1 ELSE 0 END) AS absent_count,
                SUM(CASE WHEN Status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
                COUNT(*) AS total_marked
             FROM Attendance
             WHERE Activity_ID = ?`,
            [id]
        );

        // Also count total verified youth for "not yet marked" context
        const [youthCount] = await db.query(
            "SELECT COUNT(*) AS total_youth FROM User WHERE Role_ID = 3 AND Status = 'Verified'"
        );

        const summary = rows[0];
        const totalYouth = youthCount[0].total_youth;
        const marked = Number(summary.total_marked) || 0;

        res.json({
            present: Number(summary.present_count) || 0,
            late: Number(summary.late_count) || 0,
            absent: Number(summary.absent_count) || 0,
            excused: Number(summary.excused_count) || 0,
            totalMarked: marked,
            totalYouth: totalYouth,
            notMarked: totalYouth - marked,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// ADMIN USERS AND AUDIT LOGS
// ==================================================
// GET /admin/users — List users with optional role, status, and search filters (Admin only).
app.get("/admin/users", requireAdmin, async (req, res) => {
    const { role, status, q } = req.query;

    let sql = `
        SELECT 
            u.User_ID,
            u.UserName,
            u.Email,
            u.FirstName,
            u.MiddleName,
            u.LastName,
            u.Extension,
            u.Birthday,
            u.Phone_Number,
            u.Status,
            u.Verified_At,
            u.Last_Login,
            u.Role_ID,
            r.RoleName,
            yp.Purok,
            yp.Youth_Classification,
            sp.Position,
            sp.Term
        FROM User u
        JOIN Role r ON u.Role_ID = r.Role_ID
        LEFT JOIN YouthProfile yp ON u.User_ID = yp.User_ID
        LEFT JOIN SKOfficialProfile sp ON u.User_ID = sp.User_ID
        WHERE 1=1
    `;
    const params = [];

    // Filter by role
    if (role && ["1", "2", "3"].includes(String(role))) {
        sql += " AND u.Role_ID = ?";
        params.push(Number(role));
    }

    // Filter by status
    const allowedStatuses = ["Verified", "Pending", "Rejected", "Inactive"];
    if (status && allowedStatuses.includes(status)) {
        sql += " AND u.Status = ?";
        params.push(status);
    }

    // Search by name, username, or email
    if (q && q.trim()) {
        sql += ` AND (
            u.FirstName LIKE ? OR 
            u.LastName LIKE ? OR 
            u.UserName LIKE ? OR 
            u.Email LIKE ?
        )`;
        const like = `%${q.trim()}%`;
        params.push(like, like, like, like);
    }

    sql += " ORDER BY u.Role_ID ASC, u.LastName ASC, u.FirstName ASC";

    try {
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /admin/logs — View the audit trail with optional action, entity, user, and search filters (Admin only).
app.get("/admin/logs", requireAdmin, async (req, res) => {
    const { action, entity, userId, q } = req.query;

    let sql = `
        SELECT 
            l.Log_ID,
            l.Action,
            l.Entity,
            l.Entity_ID,
            l.Target_Label,
            l.Details,
            l.Timestamp,
            u.User_ID,
            u.UserName,
            u.FirstName,
            u.MiddleName,
            u.LastName,
            u.Extension,
            u.Role_ID
        FROM AuditLog l
        JOIN User u ON l.User_ID = u.User_ID
        WHERE 1=1
    `;
    const params = [];

    const allowedActions = ["CREATE", "UPDATE", "DELETE", "APPROVE", "REJECT"];
    const allowedEntities = ["User", "Activity", "Announcement", "Attendance"];

    if (action && allowedActions.includes(action)) {
        sql += " AND l.Action = ?";
        params.push(action);
    }

    if (entity && allowedEntities.includes(entity)) {
        sql += " AND l.Entity = ?";
        params.push(entity);
    }

    if (userId) {
        sql += " AND l.User_ID = ?";
        params.push(userId);
    }

    if (q && q.trim()) {
        sql += ` AND (
            u.FirstName LIKE ? OR
            u.LastName LIKE ? OR
            u.UserName LIKE ? OR
            l.Target_Label LIKE ? OR
            CAST(l.Details AS CHAR) LIKE ?
        )`;
        const like = `%${q.trim()}%`;
        params.push(like, like, like, like, like);
    }

    sql += " ORDER BY l.Log_ID DESC LIMIT 500"; // cap for performance

    try {
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /admin/deactivate/:userId — Deactivate a user account (Admin only).
app.post("/admin/deactivate/:userId", requireAdmin, async (req, res) => {
    const { userId } = req.params;

    try {
        const [result] = await db.query(
            `UPDATE User 
             SET Status = 'Inactive'
             WHERE User_ID = ?`,
            [userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        // Log the deactivation in the audit trail
        const [targetUserRows] = await db.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?", [userId]);
        await recordAudit(db, { userId: req.user.user_id, action: "UPDATE", entity: "User", entityId: userId, targetLabel: `${displayPersonName(targetUserRows[0] || { User_ID: userId })} (account)`, details: { event: "Account deactivated", changes: [{ field: "Account status", from: "Verified", to: "Inactive" }] } });

        res.json({ message: "Account has been deactivated successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /admin/reactivate/:userId — Reactivate a user account (Admin only).
app.post("/admin/reactivate/:userId", requireAdmin, async (req, res) => {
    const { userId } = req.params;

    try {
        const [result] = await db.query(
            `UPDATE User 
             SET Status = 'Verified'
             WHERE User_ID = ?`,
            [userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        // Log the reactivation in the audit trail
        const [targetUserRows] = await db.query("SELECT User_ID, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?", [userId]);
        await recordAudit(db, { userId: req.user.user_id, action: "UPDATE", entity: "User", entityId: userId, targetLabel: `${displayPersonName(targetUserRows[0] || { User_ID: userId })} (account)`, details: { event: "Account reactivated", changes: [{ field: "Account status", from: "Inactive", to: "Verified" }] } });

        res.json({ message: "Account has been reactivated successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// REPORTS
// ==================================================
// GET /reports/activity/:id — Return an activity's attendance roster (SK Official or Admin).
app.get("/reports/activity/:id", requireSK_OR_admin, async (req, res) => {
    const { id } = req.params;
    const requestedDate = req.query.date;

    try {
        // Get activity info
        const [activityRows] = await db.query(
            `SELECT 
                a.Activity_ID, a.Title, a.Category, a.Activity_Date, a.Activity_End_Date, a.Status AS Activity_Status,
                a.Start_Time, a.End_Time, a.Venue, a.Status,
                u.FirstName AS CreatorFirst, u.LastName AS CreatorLast
             FROM Activity a
             JOIN User u ON a.Created_By = u.User_ID
             WHERE a.Activity_ID = ?`,
            [id]
        );

        if (activityRows.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        const sessionDate = requestedDate || dateOnly(activityRows[0].Activity_Date);
        const [session] = await db.query(
            "SELECT DATE_FORMAT(Session_Date, '%Y-%m-%d') AS Session_Date, Start_Time, End_Time, (TIMESTAMP(Session_Date, End_Time) <= NOW()) AS Session_Ended FROM ActivityDaySchedule WHERE Activity_ID = ? AND Session_Date = ?",
            [id, sessionDate]
        );
        if (!session.length) return res.status(400).json({ message: "There is no session scheduled for that date." });
        activityRows[0].Session_Date = sessionDate;
        activityRows[0].Session_Start_Time = session[0].Start_Time;
        activityRows[0].Session_End_Time = session[0].End_Time;

        // Get full roster (all verified youth + their attendance if any)
        const [roster] = await db.query(
            `SELECT 
                u.User_ID,
                u.FirstName, u.MiddleName, u.LastName, u.Extension,
                yp.Purok,
                yp.Youth_Classification,
                att.Status AS Attendance_Status,
                att.Entry_Method,
                att.Timestamp,
                att.Time_In_At,
                att.Time_Out_At,
                att.Time_In_Method,
                att.Time_Out_Method,
                att.Correction_Reason,
                rb.FirstName AS RecordedByFirst,
                rb.LastName  AS RecordedByLast
             FROM User u
             JOIN YouthProfile yp ON u.User_ID = yp.User_ID
             LEFT JOIN Attendance att ON att.User_ID = u.User_ID AND att.Activity_ID = ? AND att.Attendance_Date = ?
             LEFT JOIN User rb ON att.Recorded_By = rb.User_ID
             WHERE u.Role_ID = 3 AND u.Status = 'Verified'
               AND (u.Verified_At IS NULL OR DATE(u.Verified_At) <= ?)
             ORDER BY u.LastName, u.FirstName`,
            [id, sessionDate, sessionDate]
        );

        // Compute summary
        const sessionEnded = session[0].Session_Ended === true || Number(session[0].Session_Ended) === 1;
        const activityCancelled = activityRows[0].Activity_Status === "Cancelled";
        const summary = {
            present: 0, late: 0, absent: 0, excused: 0, missedCheckIn: 0, notMarked: 0, total: roster.length,
        };
        for (const r of roster) {
            if (!r.Attendance_Status && activityCancelled) r.Report_Status = "Cancelled";
            else if (!r.Attendance_Status && sessionEnded) { r.Report_Status = "Missed Check-in"; summary.missedCheckIn++; }
            else if (!r.Attendance_Status) { r.Report_Status = "Not Yet Recorded"; summary.notMarked++; }
            else r.Report_Status = r.Attendance_Status;

            if (!r.Attendance_Status) continue;
            if (r.Attendance_Status === "Present") summary.present++;
            else if (r.Attendance_Status === "Late") summary.late++;
            else if (r.Attendance_Status === "Absent") summary.absent++;
            else if (r.Attendance_Status === "Excused") summary.excused++;
        }

        res.json({
            activity: activityRows[0],
            summary,
            roster,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /reports/youth/:id — Return one youth's participation history (SK Official or Admin).
app.get("/reports/youth/:id", requireSK_OR_admin, async (req, res) => {
    const { id } = req.params;

    try {
        // Get youth info
        const [youthRows] = await db.query(
            `SELECT 
                u.User_ID, u.UserName, u.FirstName, u.MiddleName, u.LastName, u.Extension,
                u.Email, u.Status, u.Verified_At,
                yp.Purok, yp.Youth_Classification, yp.GuardianName, yp.GuardianContact
             FROM User u
             JOIN YouthProfile yp ON u.User_ID = yp.User_ID
             WHERE u.User_ID = ? AND u.Role_ID = 3`,
            [id]
        );

        if (youthRows.length === 0) {
            return res.status(404).json({ message: "Youth not found." });
        }

        // Get their participation records
        const [records] = await db.query(
            `SELECT
                att.Attendance_ID, att.Status, att.Entry_Method, att.Timestamp,
                att.Time_In_At, att.Time_Out_At, att.Time_In_Method, att.Time_Out_Method,
                a.Activity_ID, a.Title, a.Category, a.Activity_Date, a.Venue,
                DATE_FORMAT(ds.Session_Date, '%Y-%m-%d') AS Attendance_Date,
                ds.Start_Time, ds.End_Time,
                CASE WHEN att.Attendance_ID IS NULL THEN 'Missed Check-in' ELSE att.Status END AS Report_Status
             FROM ActivityDaySchedule ds
             JOIN Activity a ON a.Activity_ID = ds.Activity_ID AND a.Status IN ('Published', 'Completed')
             JOIN User eligible ON eligible.User_ID = ? AND eligible.Role_ID = 3 AND eligible.Status = 'Verified'
               AND (eligible.Verified_At IS NULL OR DATE(eligible.Verified_At) <= ds.Session_Date)
             LEFT JOIN Attendance att ON att.Activity_ID = ds.Activity_ID AND att.Attendance_Date = ds.Session_Date AND att.User_ID = ?
             WHERE ds.Session_Date < CURDATE() OR (ds.Session_Date = CURDATE() AND ds.End_Time <= CURTIME())
             ORDER BY ds.Session_Date DESC, ds.Start_Time DESC`,
            [id, id]
        );

        // Summary
        const summary = {
            total: records.length,
            present: records.filter(r => r.Status === "Present").length,
            late: records.filter(r => r.Status === "Late").length,
            absent: records.filter(r => r.Status === "Absent").length,
            excused: records.filter(r => r.Status === "Excused").length,
            missedCheckIn: records.filter(r => r.Report_Status === "Missed Check-in").length,
        };
        summary.attended = summary.present + summary.late;
        summary.eligibleSessions = summary.total - summary.excused;
        summary.attendanceRate = summary.eligibleSessions > 0
            ? Math.round((summary.attended / summary.eligibleSessions) * 100)
            : null;

        res.json({
            youth: youthRows[0],
            summary,
            records,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /reports/youth-list — List verified youth for report filters (SK Official or Admin).
app.get("/reports/youth-list", requireSK_OR_admin, async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT u.User_ID, u.UserName, u.FirstName, u.MiddleName, u.LastName, u.Extension, yp.Purok, yp.Youth_Classification
             FROM User u
             JOIN YouthProfile yp ON u.User_ID = yp.User_ID
             WHERE u.Role_ID = 3 AND u.Status = 'Verified'
             ORDER BY u.LastName ASC, u.FirstName ASC`
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /reports/purok — Return participation summaries grouped by Purok (SK Official or Admin).
app.get("/reports/purok", requireSK_OR_admin, async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT
                yp.Purok,
                COUNT(DISTINCT u.User_ID) AS total_youth,
                SUM(CASE WHEN sessions.Activity_ID IS NOT NULL THEN 1 ELSE 0 END) AS expected_sessions,
                COUNT(att.Attendance_ID) AS recorded_records,
                SUM(CASE WHEN att.Status = 'Present' THEN 1 ELSE 0 END) AS present_count,
                SUM(CASE WHEN att.Status = 'Late' THEN 1 ELSE 0 END) AS late_count,
                SUM(CASE WHEN att.Status = 'Absent' THEN 1 ELSE 0 END) AS absent_count,
                SUM(CASE WHEN att.Status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
                SUM(CASE WHEN sessions.Activity_ID IS NOT NULL AND att.Attendance_ID IS NULL THEN 1 ELSE 0 END) AS missed_checkin_count
             FROM YouthProfile yp
             JOIN User u ON yp.User_ID = u.User_ID AND u.Role_ID = 3 AND u.Status = 'Verified'
             LEFT JOIN (
                 SELECT ds.Activity_ID, ds.Session_Date
                 FROM ActivityDaySchedule ds
                 JOIN Activity a ON a.Activity_ID = ds.Activity_ID AND a.Status IN ('Published', 'Completed')
                 WHERE ds.Session_Date < CURDATE() OR (ds.Session_Date = CURDATE() AND ds.End_Time <= CURTIME())
             ) sessions ON u.Verified_At IS NULL OR DATE(u.Verified_At) <= sessions.Session_Date
             LEFT JOIN Attendance att ON att.User_ID = u.User_ID AND att.Activity_ID = sessions.Activity_ID AND att.Attendance_Date = sessions.Session_Date
             GROUP BY yp.Purok
             ORDER BY yp.Purok ASC`
        );

        // Compute participation rate per purok
        const enriched = rows.map(r => {
            const expected = Number(r.expected_sessions) || 0;
            const excused = Number(r.excused_count) || 0;
            const attended = (Number(r.present_count) || 0) + (Number(r.late_count) || 0);
            return {
                ...r,
                total_youth: Number(r.total_youth),
                expected_sessions: expected,
                recorded_records: Number(r.recorded_records) || 0,
                present_count: Number(r.present_count) || 0,
                late_count: Number(r.late_count) || 0,
                absent_count: Number(r.absent_count) || 0,
                excused_count: excused,
                missed_checkin_count: Number(r.missed_checkin_count) || 0,
                participation_rate: expected > excused ? Math.round((attended / (expected - excused)) * 100) : null,
            };
        });

        res.json(enriched);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// DASHBOARDS
// ==================================================
// GET /dashboard/admin — Return system overview metrics (Admin only).
app.get("/dashboard/admin", requireAdmin, async (req, res) => {
    try {
        // 1. User counts
        const [userCounts] = await db.query(
            `SELECT 
                COUNT(*) AS total_users,
                SUM(CASE WHEN Role_ID = 1 THEN 1 ELSE 0 END) AS total_admins,
                SUM(CASE WHEN Role_ID = 2 THEN 1 ELSE 0 END) AS total_sk,
                SUM(CASE WHEN Role_ID = 3 AND Status = 'Verified' THEN 1 ELSE 0 END) AS total_youth,
                SUM(CASE WHEN Role_ID = 3 AND Status = 'Pending'  THEN 1 ELSE 0 END) AS pending_youth,
                SUM(CASE WHEN Role_ID = 3 AND Status = 'Rejected' THEN 1 ELSE 0 END) AS rejected_youth
             FROM User`
        );

        // 2. Recent audit log (last 5)
        const [recentLogs] = await db.query(
            `SELECT 
                l.Log_ID,
                l.Action,
                l.Entity,
                l.Entity_ID,
                l.Target_Label,
            l.Details,
            l.Timestamp,
                u.UserName,
                u.FirstName,
                u.LastName,
                u.Role_ID
             FROM AuditLog l
             JOIN User u ON l.User_ID = u.User_ID
             ORDER BY l.Log_ID DESC
             LIMIT 5`
        );

        // 3. Content counts (for quick overview)
        const [contentCounts] = await db.query(
            `SELECT 
                (SELECT COUNT(*) FROM Activity) AS total_activities,
                (SELECT COUNT(*) FROM Announcement) AS total_announcements
            `
        );

        res.json({
            users: userCounts[0],
            content: contentCounts[0],
            recentLogs,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /dashboard/official — Return the SK Official's dashboard metrics.
app.get("/dashboard/official", requireSK, async (req, res) => {
    await autoCompletePastActivities();
    const userId = req.user.user_id;

    try {
        // 1. My activity counts
        const [activityCounts] = await db.query(
            `SELECT 
                COUNT(*) AS total,
                SUM(CASE WHEN Activity_End_Date >= CURDATE() AND Status = 'Published' THEN 1 ELSE 0 END) AS upcoming,
                SUM(CASE WHEN Status = 'Draft' THEN 1 ELSE 0 END) AS drafts,
                SUM(CASE WHEN Status = 'Completed' THEN 1 ELSE 0 END) AS completed
             FROM Activity
             WHERE Created_By = ?`,
            [userId]
        );

        // 2. Activities needing attendance (past activities with no attendance records yet)
        const [needsAttendance] = await db.query(
            `SELECT a.Activity_ID, a.Title, ds.Session_Date AS Activity_Date, a.Venue
             FROM Activity a
             JOIN ActivityDaySchedule ds ON ds.Activity_ID = a.Activity_ID
             LEFT JOIN Attendance att ON att.Activity_ID = a.Activity_ID AND att.Attendance_Date = ds.Session_Date
             WHERE a.Created_By = ? AND a.Status = 'Published'
               AND ds.Session_Date <= CURDATE() AND att.Attendance_ID IS NULL
             ORDER BY ds.Session_Date DESC LIMIT 5`,
            [userId]
        );

        // 3. Next 3 upcoming activities (own)
        const [upcoming] = await db.query(
            `SELECT 
                Activity_ID, Title, Category, Activity_Date, Activity_End_Date, Schedule_Mode, Start_Time, End_Time, Venue, Status
             FROM Activity
             WHERE Created_By = ?
               AND Activity_End_Date >= CURDATE()
               AND Status = 'Published'
             ORDER BY Activity_Date ASC, Start_Time ASC
             LIMIT 3`,
            [userId]
        );

        // 4. Recent announcements (all published, most recent 3)
        const [recentAnnouncements] = await db.query(
            `SELECT 
                a.Announcement_ID, a.Title, a.Date_Posted,
                u.FirstName, u.LastName
             FROM Announcement a
             JOIN User u ON a.Created_By = u.User_ID
             WHERE a.Status = 'Published'
             ORDER BY a.Date_Posted DESC
             LIMIT 3`
        );

        // 5. Verified youth count
        const [youthCount] = await db.query(
            `SELECT COUNT(*) AS total_youth
             FROM User
             WHERE Role_ID = 3 AND Status = 'Verified'`
        );

        // 6. Youth attendance this month (all activities, distinct youth who attended)
        const [thisMonth] = await db.query(
            `SELECT 
                COUNT(DISTINCT att.User_ID) AS youth_attended,
                COUNT(*) AS total_records
             FROM Attendance att
             JOIN Activity a ON att.Activity_ID = a.Activity_ID
             WHERE a.Created_By = ?
               AND MONTH(att.Attendance_Date) = MONTH(CURDATE())
               AND YEAR(att.Attendance_Date) = YEAR(CURDATE())
               AND att.Status IN ('Present', 'Late')`,
            [userId]
        );

        res.json({
            activities: activityCounts[0],
            needsAttendance,
            upcoming,
            recentAnnouncements,
            youth: {
                total: youthCount[0].total_youth,
                attendedThisMonth: thisMonth[0].youth_attended,
            },
            thisMonth: thisMonth[0],
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// GET /dashboard/youth — Return the signed-in youth's dashboard metrics.
app.get("/dashboard/youth", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    if (decoded.role_id !== 3) {
        return res.status(403).json({ message: "This dashboard is for youth accounts only." });
    }

    const userId = decoded.user_id;

    try {
        // 1. My participation summary
        const [summary] = await db.query(
            `SELECT 
                COUNT(*) AS total_records,
                SUM(CASE WHEN Status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS attended,
                SUM(CASE WHEN Status = 'Absent'  THEN 1 ELSE 0 END) AS absent,
                SUM(CASE WHEN Status = 'Excused' THEN 1 ELSE 0 END) AS excused
             FROM Attendance
             WHERE User_ID = ?`,
            [userId]
        );

        const total = Number(summary[0].total_records) || 0;
        const attended = Number(summary[0].attended) || 0;
        const attendanceRate = total > 0 ? Math.round((attended / total) * 100) : 0;

        // 2. This month's stats
        const [thisMonth] = await db.query(
            `SELECT 
                COUNT(*) AS total,
                SUM(CASE WHEN att.Status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS attended
             FROM Attendance att
             JOIN Activity a ON att.Activity_ID = a.Activity_ID
             WHERE att.User_ID = ?
               AND MONTH(att.Attendance_Date) = MONTH(CURDATE())
               AND YEAR(att.Attendance_Date) = YEAR(CURDATE())`,
            [userId]
        );

        // 3. Upcoming activities (next 3, published)
        const [upcoming] = await db.query(
            `SELECT 
                Activity_ID, Title, Category, Activity_Date, Activity_End_Date, Schedule_Mode, Start_Time, End_Time, Venue
             FROM Activity
             WHERE Status = 'Published'
               AND Activity_End_Date >= CURDATE()
             ORDER BY Activity_Date ASC, Start_Time ASC
             LIMIT 3`
        );

        // 4. Recent announcements (last 3, published)
        const [announcements] = await db.query(
            `SELECT 
                a.Announcement_ID, a.Title, a.Date_Posted,
                u.FirstName, u.LastName
             FROM Announcement a
             JOIN User u ON a.Created_By = u.User_ID
             WHERE a.Status = 'Published'
             ORDER BY a.Date_Posted DESC
             LIMIT 3`
        );

        // 5. My recent participation (last 3)
        const [recent] = await db.query(
            `SELECT 
                att.Attendance_ID, att.Status, att.Attendance_Date,
                a.Activity_ID, a.Title, a.Category, a.Activity_Date, a.Venue
             FROM Attendance att
             JOIN Activity a ON att.Activity_ID = a.Activity_ID
             JOIN ActivityDaySchedule ds ON ds.Activity_ID = att.Activity_ID AND ds.Session_Date = att.Attendance_Date
             WHERE att.User_ID = ?
             ORDER BY att.Attendance_Date DESC
             LIMIT 3`,
            [userId]
        );

        res.json({
            summary: {
                total: total,
                attended: attended,
                absent: Number(summary[0].absent) || 0,
                excused: Number(summary[0].excused) || 0,
                attendanceRate: attendanceRate,
            },
            thisMonth: {
                total: Number(thisMonth[0].total) || 0,
                attended: Number(thisMonth[0].attended) || 0,
            },
            upcoming,
            announcements,
            recent,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// QR CODE GENERATION AND LEGACY CHECK-IN
// ==================================================
// POST /activities/:id/generate-qr — Generate an attendance QR code (SK Official).
app.post("/activities/:id/generate-qr", requireSK, async (req, res) => {
    const { id } = req.params;
    const sessionDate = req.body.date;
    if (!sessionDate) return res.status(400).json({ message: "A session date is required." });

    try {
        // Verify activity exists and belongs to this SK
        const [existing] = await db.query(
            "SELECT Activity_ID, Title, Status, Created_By, CheckIn_Token FROM Activity WHERE Activity_ID = ?",
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Activity not found." });
        }

        const activity = existing[0];

        if (activity.Created_By !== req.user.user_id) {
            return res.status(403).json({ message: "You can only generate QR for your own activities." });
        }

        if (activity.Status === "Cancelled") {
            return res.status(400).json({ message: "Cannot generate QR for a cancelled activity." });
        }

        const [scheduledDay] = await db.query(
            "SELECT Session_Date FROM ActivityDaySchedule WHERE Activity_ID = ? AND Session_Date = ?",
            [id, sessionDate]
        );
        if (!scheduledDay.length) return res.status(400).json({ message: "There is no session scheduled for that date." });

        const token = crypto.randomBytes(24).toString("hex");

        await db.query(
            "UPDATE Activity SET CheckIn_Token = ? WHERE Activity_ID = ?",
            [token, id]
        );

        await recordAudit(db, { userId: req.user.user_id, action: "UPDATE", entity: "Activity", entityId: id, targetLabel: activity.Title, details: { event: "Attendance QR generated", summary: `QR attendance opened for ${sessionDate}.` } });

        res.json({
            message: "QR token generated.",
            token,
            activityId: Number(id),
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// POST /check-in — Legacy check-in endpoint (currently disabled).
app.post("/check-in", (req, res) => {
    res.status(410).json({ message: "This check-in link is outdated. Scan the current attendance QR code." });
});

// ==================================================
// PROFILE
// ==================================================
// GET /profile — Return the signed-in user's profile.
app.get("/profile", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    try {
        const [rows] = await db.query(
            `SELECT 
                User_ID, UserName, Email,
                FirstName, MiddleName, LastName, Extension,
                Birthday, Address, Phone_Number,
                Role_ID, Status
             FROM User
             WHERE User_ID = ?`,
            [decoded.user_id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        res.json(rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// PUT /profile — Update the signed-in user's profile details.
app.put("/profile", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const body = req.body || {};
    const { firstName, middleName, lastName, extension, email, phoneNumber } = body;

    if (!firstName || !lastName || !email || !phoneNumber) {
        return res.status(400).json({ message: "First name, last name, email, and phone number are required." });
    }

    if (!/^\S+@\S+\.\S+$/.test(email)) {
        return res.status(400).json({ message: "Please enter a valid email address." });
    }

    try {
        // Check for duplicate email (belonging to a DIFFERENT user)
        const [dup] = await db.query(
            "SELECT User_ID FROM User WHERE Email = ? AND User_ID != ?",
            [email, decoded.user_id]
        );

        if (dup.length > 0) {
            return res.status(409).json({ message: "That email is already used by another account." });
        }

        const [profileRows] = await db.query("SELECT UserName, FirstName, MiddleName, LastName, Extension, Email, Phone_Number FROM User WHERE User_ID = ?", [decoded.user_id]);

        await db.query(
            `UPDATE User 
             SET FirstName = ?, MiddleName = ?, LastName = ?, Extension = ?,
                 Email = ?, Phone_Number = ?
             WHERE User_ID = ?`,
            [
                firstName,
                middleName || null,
                lastName,
                extension || null,
                email,
                phoneNumber,
                decoded.user_id,
            ]
        );

        const changes = auditFieldChanges(profileRows[0] || {}, { FirstName: firstName, MiddleName: middleName || null, LastName: lastName, Extension: extension || null, Email: email, Phone_Number: phoneNumber }, [["FirstName", "First name", false], ["MiddleName", "Middle name", false], ["LastName", "Last name", false], ["Extension", "Name extension", false], ["Email", "Email", false], ["Phone_Number", "Phone number", false]]);
        await recordAudit(db, { userId: decoded.user_id, action: "UPDATE", entity: "User", entityId: decoded.user_id, targetLabel: `${displayPersonName({ FirstName: firstName, MiddleName: middleName, LastName: lastName, Extension: extension })} (profile)`, details: { event: "Profile updated", summary: changes.length ? `${changes.length} profile field${changes.length === 1 ? "" : "s"} changed.` : "Saved without field changes.", changes } });

        res.json({ message: "Profile updated successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// PUT /profile/password — Change the signed-in user's password.
app.put("/profile/password", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    const body = req.body || {};
    const { currentPassword, newPassword, confirmPassword } = body;

    if (!currentPassword || !newPassword || !confirmPassword) {
        return res.status(400).json({ message: "All password fields are required." });
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (newPassword !== confirmPassword) {
        return res.status(400).json({ message: "New passwords do not match." });
    }

    if (currentPassword === newPassword) {
        return res.status(400).json({ message: "New password must be different from the current one." });
    }

    try {
        // Fetch current hashed password
        const [rows] = await db.query(
            "SELECT Password, UserName, FirstName, MiddleName, LastName, Extension FROM User WHERE User_ID = ?",
            [decoded.user_id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        // Verify current password
        const match = await bcrypt.compare(currentPassword, rows[0].Password);
        if (!match) {
            return res.status(401).json({ message: "Current password is incorrect." });
        }

        // Hash and save new password
        const hash = await bcrypt.hash(newPassword, 10);
        await db.query(
            "UPDATE User SET Password = ? WHERE User_ID = ?",
            [hash, decoded.user_id]
        );

        await recordAudit(db, { userId: decoded.user_id, action: "UPDATE", entity: "User", entityId: decoded.user_id, targetLabel: `${displayPersonName(rows[0])} (account)`, details: { event: "Password changed", summary: "Password values are intentionally not recorded." } });

        res.json({ message: "Password changed successfully." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// NOTIFICATIONS
// ==================================================
// GET /notifications — List notifications for the signed-in user.
app.get("/notifications", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    try {
        const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
        const [rows] = await db.query(
            `SELECT * FROM Notification 
             WHERE User_ID = ? 
             ORDER BY Created_At DESC 
             LIMIT 20`,
            [decoded.user_id]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// PUT /notifications/:id/read — Mark one of the signed-in user's notifications as read.
app.put("/notifications/:id/read", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "No token provided." });
    }

    try {
        const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
        await db.query(
            `UPDATE Notification SET Is_Read = TRUE 
             WHERE Notification_ID = ? AND User_ID = ?`,
            [req.params.id, decoded.user_id]
        );
        res.json({ message: "Marked as read." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error." });
    }
});

// ==================================================
// SERVER STARTUP
// ==================================================
const PORT = process.env.PORT || 5000;
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

