import Styles from "../Styles/Sidebar.module.css";

function SidebarFooter({ onLogout }) {
  return (
    <div className={Styles.sidebarfooter}>
      <button type="button" className={Styles.sidebarlogout} onClick={onLogout} disabled={!onLogout}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4" /></svg>
        <span>خروج از حساب</span>
      </button>
      <p dir="ltr">© 2026 NADIA HOLDING</p>
    </div>
  );
}

export default SidebarFooter;
