import { Link } from "react-router";
import Styles from "../Styles/Employee.module.css";

function Dashboard({ requests }) {
  return (
    <section className={Styles.page}>
      <div className={Styles.welcome}>
        <p>فضای کاری نادیا</p>
        <h1>روز بخیر، همکار عزیز</h1>
        <span>درخواست‌ها و امور پرسنلی خود را مدیریت کنید.</span>
      </div>
      <div className={Styles.cards}>
        <div className={Styles.card}><p>درخواست‌های من</p><h2>{requests.length.toLocaleString("fa-IR")}</h2></div>
        <div className={Styles.card}><p>در انتظار بررسی</p><h2>{requests.filter((r) => r.status === "در انتظار بررسی").length.toLocaleString("fa-IR")}</h2></div>
      </div>
      <div className={Styles.card}>
        <div className={Styles.actions}>
          <Link className={Styles.primarybutton} to="/Home/leave-request?type=hourly">ثبت درخواست جدید</Link>
        </div>
      </div>
    </section>
  );
}

export default Dashboard;
