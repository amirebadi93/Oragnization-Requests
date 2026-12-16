import { Link } from "react-router";
import Styles from "../Styles/Employee.module.css";
import DepartmentDashboard from "./DepartmentDashboard";

function Dashboard({ requests, employee }) {
  return (
    <section className={Styles.page}>
      <div className={Styles.welcome}>
        <p>فضای کاری نادیا</p>
        <h1>روز بخیر، همکار عزیز</h1>
        <span>درخواست‌ها و امور پرسنلی خود را مدیریت کنید.</span>
      </div>
      {Boolean(employee.manages_department)&&<DepartmentDashboard key={employee.id}/>}
      <div className={Styles.cards}>
        <div className={Styles.card}><p>درخواست‌های من</p><h2>{requests.length.toLocaleString("fa-IR")}</h2></div>
        <div className={Styles.card}><p>در انتظار بررسی</p><h2>{requests.filter((r) => ["pending_head","pending_hr"].includes(r.status)).length.toLocaleString("fa-IR")}</h2></div>
      </div>
      <div className={Styles.card}>
        <h2>ثبت درخواست جدید</h2>
        <div className={Styles.actions}>
          <Link className={Styles.primarybutton} to="/Home/leave-request?type=hourly">مرخصی ساعتی</Link>
          <Link className={Styles.secondarybutton} to="/Home/leave-request?type=daily">مرخصی روزانه</Link>
          <Link className={Styles.secondarybutton} to="/Home/leave-request?type=forgotten">درخواست فراموشی تردد</Link>
          <Link className={Styles.secondarybutton} to="/Home/leave-request?type=mission">درخواست مأموریت</Link>
        </div>
      </div>
    </section>
  );
}

export default Dashboard;
