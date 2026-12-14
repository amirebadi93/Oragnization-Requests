import { useState } from "react";
import { api } from "../api";
import S from "../Styles/Admin.module.css";
export default function AccountSecurity({ onChange, onLogout }) {
  const [err, setErr] = useState("");
  return (
    <main dir="rtl" className={S.shell}>
      <section className={S.card}>
        <h1>تغییر رمز عبور</h1>
        <form
          className={S.form}
          onSubmit={async (e) => {
            e.preventDefault();
            const b = Object.fromEntries(new FormData(e.currentTarget));
            try {
              onChange(await api("/password", "POST", b));
            } catch (x) {
              setErr(x.message);
            }
          }}
        >
          <label>
            رمز فعلی
            <input
              type="password"
              name="current"
              required
              autoComplete="current-password"
            />
          </label>
          <label>
            رمز جدید
            <input
              type="password"
              name="password"
              minLength={12}
              required
              autoComplete="new-password"
            />
          </label>
          <button>ذخیره</button>
        </form>
        {err && <p role="alert">{err}</p>}
        <button onClick={onLogout}>خروج</button>
      </section>
    </main>
  );
}
