import { Link } from "react-router-dom";
import { Activity, Megaphone, ClipboardCheck, Eye } from "lucide-react";
import cityhallBg from "../assets/bagocity_hall.webp";
import "./LandingPage.css";

const SYSTEM_FEATURES = [
    {
        icon: Activity,
        title: "Youth activities",
        description: "Keep activity schedules, venues, and program details in one place.",
    },
    {
        icon: Megaphone,
        title: "Community announcements",
        description: "Share important updates and reminders with the youth community.",
    },
    {
        icon: ClipboardCheck,
        title: "Participation records",
        description: "Record attendance and help youth keep track of their participation.",
    },
];

function LandingPage() {
    return (
        <div className="landing-page" style={{ backgroundImage: `url(${cityhallBg})` }}>
            <div className="landing-overlay" />

            <header className="landing-header">
                <Link className="landing-brand" to="/" aria-label="SK Youth Activity Tracker home">
                    <img src="/sk-logo.png" alt="" />
                    <span>
                        <strong>SK Youth Activity Tracker</strong>
                        <small>Bago City</small>
                    </span>
                </Link>
                <nav className="landing-nav" aria-label="Main navigation">
                    <a href="#about">About</a>
                    <Link className="landing-login" to="/login">Login</Link>
                    <Link className="landing-signup" to="/signup">Signup</Link>
                </nav>
            </header>

            <main className="landing-main">
                <section className="landing-hero" aria-labelledby="landing-title">
                    <div className="landing-hero-copy">
                        <span className="landing-eyebrow">SANGGUNIANG KABATAAN · BAGO CITY</span>
                        <h1 id="landing-title">A clearer view of youth programs and participation.</h1>
                        <p>
                            The SK Youth Activity Tracker helps organize youth activities,
                            community announcements, and attendance records in one organized system.
                        </p>
                        <span className="landing-caption">For the youth and the Bago City community.</span>
                    </div>

                    <aside className="landing-purpose-card" aria-label="System purpose">
                        <div className="landing-purpose-icon"><Eye size={21} /></div>
                        <span className="landing-card-label">OUR PURPOSE</span>
                        <h2>Organized programs. Accountable participation.</h2>
                        <p>
                            Keep program information clear, help officials manage attendance,
                            and let youth review their own participation history.
                        </p>
                    </aside>
                </section>

                <section className="landing-about" id="about" aria-labelledby="landing-about-title">
                    <div className="landing-about-heading">
                        <span className="landing-about-kicker">ONE PLACE FOR SK PROGRAMS</span>
                        <h2 id="landing-about-title">How the tracker helps</h2>
                        <p>Clear updates and organized records support better youth programs.</p>
                    </div>
                    <div className="landing-feature-grid">
                        {SYSTEM_FEATURES.map(({ icon: Icon, title, description }) => (
                            <article className="landing-feature" key={title}>
                                <span className="landing-feature-icon"><Icon size={19} /></span>
                                <div>
                                    <h3>{title}</h3>
                                    <p>{description}</p>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>
            </main>

            <footer className="landing-footer">
                <span>SK Youth Activity Tracker</span>
                <span>Sangguniang Kabataan · Bago City</span>
            </footer>
        </div>
    );
}

export default LandingPage;
