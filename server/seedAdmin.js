const bcrypt = require("bcryptjs");
const db = require("./db");

async function seed() {
    const username = process.env.ADMIN_SEED_USERNAME || "admin";
    const password = process.env.ADMIN_SEED_PASSWORD;

    if (!password || password.length < 8) {
        console.error("Set ADMIN_SEED_PASSWORD in server/.env (at least 8 characters), then run: node seedAdmin.js");
        process.exit(1);
    }

    const hash = await bcrypt.hash(password, 10);

    try {
        await db.query(
            `INSERT INTO User 
             (UserName, Password, Email, Status, FirstName, LastName, Birthday, Address, Phone_Number, ConsentGiven, Role_ID)
             VALUES (?, ?, ?, 'Verified', 'System', 'Admin', '1990-01-01', 'Bago City', '09000000000', TRUE, 1)`,
            [username, hash, "admin@sk.gov.ph"]
        );
        console.log(`Admin created: username=${username}. Use the password from ADMIN_SEED_PASSWORD.`);
    } catch (err) {
        console.error("Error:", err.message);
    } finally {
        process.exit();
    }
}

seed();
