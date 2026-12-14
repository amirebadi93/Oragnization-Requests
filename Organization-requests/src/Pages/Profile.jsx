import { useState } from "react";
import Styles from "../Styles/Employee.module.css";
import { api } from "../api";
export default function Profile({ employee, onChange }) {
  const [msg, setMsg] = useState("");
  return (
    <section className={Styles.page}>
      <h1>پروفایل من</h1>
      <div className={Styles.card}>
        <form
          className={Styles.requestform}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              onChange(
                await api(
                  "/profile",
                  "PATCH",
                  Object.fromEntries(new FormData(e.currentTarget)),
                ),
              );
              setMsg("ذخیره شد");
            } catch (x) {
              setMsg(x.message);
            }
          }}
        >
          <label>
            نام
            <input
              name="first_name"
              defaultValue={employee.first_name}
              required
            />
          </label>
          <label>
            نام خانوادگی
            <input
              name="last_name"
              defaultValue={employee.last_name}
              required
            />
          </label>
          <p>واحد: {employee.department || "—"}</p>
          <p>نقش: {employee.role}</p>
          <p>شناسه تردد: {employee.punch_id}</p>
          <p>ایمیل: {employee.email}</p>
          <button className={Styles.primarybutton}>ذخیره</button>
        </form>
        <p role="status">{msg}</p>
      </div>
    </section>
  );
}
