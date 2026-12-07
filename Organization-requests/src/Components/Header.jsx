import Styles from "../Styles/Employee.module.css";

function Header({ open, onToggle, employee }) {
  return (
    <header className={Styles.header}>
      <div className={Styles.headeridentity}>
        <button type="button" className={Styles.menubutton} onClick={onToggle} aria-controls="employeesidebar" aria-expanded={open} aria-label="منوی پرسنلی">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16 M4 12h16 M4 18h16" /></svg>
        </button>
        <span>سامانه جامع پرسنلی</span>
      </div>
      <span>{employee?.name || "همکار نادیا"}</span>
    </header>
  );
}

export default Header;
