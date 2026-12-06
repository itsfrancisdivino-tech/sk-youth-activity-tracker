import "./AppFooter.css";

function AppFooter({ variant = "" }) {
    const currentYear = new Date().getFullYear();

    return (
        <footer className={`app-footer${variant ? ` app-footer--${variant}` : ""}`}>
            <div className="app-footer-inner">
                <div className="app-footer-brand">
                    <span className="app-footer-mark" aria-hidden="true"><span /></span>
                    <div className="app-footer-brand-copy">
                        <strong>SK Youth Activity Tracker</strong>
                        <span>Sangguniang Kabataan · Bago City</span>
                    </div>
                </div>
                <div className="app-footer-note">
                    <span>© {currentYear}</span>
                    <span className="app-footer-separator" aria-hidden="true">·</span>
                    <span>For official community use</span>
                </div>
            </div>
        </footer>
    );
}

export default AppFooter;
