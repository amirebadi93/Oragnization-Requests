import Styles from "../Styles/Sidebar.module.css";
import SidebarHeader from "./SidebarHeader";
import SidebarNav from "./SidebarNav";
import SidebarFooter from "./SidebarFooter";

function Sidebar({ open, onClose, onLogout, canManage }) {
  return (
    <aside id="employeesidebar" className={`${Styles.sidebar} ${open ? Styles.open : ""}`}>
      <SidebarHeader />
      <button type="button" className={Styles.sidebarclose} onClick={onClose} aria-label="بستن منو">×</button>
      <SidebarNav onNavigate={onClose} />
      <SidebarFooter onLogout={onLogout} switchTo={canManage ? "admin" : null} onNavigate={onClose} />
    </aside>
  );
}

export default Sidebar;
