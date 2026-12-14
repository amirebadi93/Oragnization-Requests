import { NavLink } from "react-router";
import Styles from "../Styles/Sidebar.module.css";
import { motion, LayoutGroup } from "motion/react";

const items = [
  {
    title: "پیشخوان",
    to: "/Home",
    end: true,
    icon: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  },
  {
    title: "ثبت درخواست",
    to: "/Home/leave-request",
    icon: "M6 3h9l4 4v14H6z M12 10v7 M8.5 13.5h7",
  },
  {
    title: "درخواست‌های من",
    to: "/Home/my-requests",
    icon: "M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4",
  },
  {
    title: "درخواست فراموشی تردد و مأموریت",
    to: "/Home/attendance-requests",
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 2",
  },
  {
    title: "مانده مرخصی",
    to: "/Home/leave-balance",
    icon: "M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18 M8 15h2 M14 15h2",
  },
  {
    title: "پروفایل من",
    to: "/Home/profile",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-2a8 8 0 0 1 16 0v2",
  },
];

function SidebarNav({ onNavigate }) {
  return (
    <nav className={Styles.sidebarnav} aria-label="منوی پرسنلی">
      <p className={Styles.sidebarlabel}>فضای کاری من</p>

      <LayoutGroup id="employee-sidebar">
        <ul className={Styles.sidebarlist}>
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `${Styles.sidebarlink} ${isActive ? Styles.active : ""}`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.div
                        layoutId="sidebar-highlight"
                        className={Styles.activeIndicator}
                        transition={{
                          type: "spring",
                          stiffness: 350,
                          damping: 30,
                          mass: 0.8,
                        }}
                      />
                    )}

                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={item.icon} />
                    </svg>

                    <span>{item.title}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </LayoutGroup>
    </nav>
  );
}
export default SidebarNav;
