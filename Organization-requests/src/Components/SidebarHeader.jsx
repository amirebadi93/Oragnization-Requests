import Styles from "../Styles/Sidebar.module.css";

function SidebarHeader() {
  return (
    <div className={Styles.sidebarlogo}>
      <div className={Styles.sidebarlogosvg}>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 21v-8l-5-3V4a2 2 0 0 0-4 0v6l-5 3v8l5-3v2l-1 1v1l3-1 3 1v-1l-1-1v-2z" transform="rotate(45 12 12)" />
        </svg>
      </div>
      <div className={Styles.sidebarlogotext}>
        <h4>گــروه نــادیــا</h4>
        <p lang="en" dir="ltr">Employee Portal</p>
      </div>
    </div>
  );
}

export default SidebarHeader;
