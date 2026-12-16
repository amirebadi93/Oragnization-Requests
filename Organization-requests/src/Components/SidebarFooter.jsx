import { Link } from "react-router";
import Styles from "../Styles/Sidebar.module.css";

function SidebarFooter({ onLogout, switchTo, onNavigate }) {
  return (
    <div className={Styles.sidebarfooter}>
      {switchTo && <Link className={Styles.workspaceSwitch} to={switchTo === "admin" ? "/Admin" : "/Home"} onClick={onNavigate}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/></svg>
        <span><small>تغییر فضای کاری</small><strong>{switchTo === "admin" ? "پنل مدیریت" : "فضای کاری من"}</strong></span>
        <svg className={Styles.switchArrow} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>
      </Link>}
      <button type="button" className={Styles.sidebarlogout} onClick={onLogout} disabled={!onLogout}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4" /></svg>
        <span>خروج از حساب</span>
      </button>
      <p dir="ltr">© 2026 NADIA HOLDING</p>
    </div>
  );
}

export default SidebarFooter;
