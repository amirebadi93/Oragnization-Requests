import { useState } from "react";
import { api } from "../api";
import Styles from "../Styles/Login.module.css";

function Login({ onLogin }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(
        await api(
          "/login",
          "POST",
          Object.fromEntries(new FormData(e.currentTarget)),
        ),
      );
    } catch (x) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={Styles.login}>
      <div className={Styles.loginlogo}>
        <div className={Styles.loginlogoimage}></div>
        <div className={Styles.loginlogofooter}>
          <p>NADIA . 2026</p>
          <h4>فراتر از یک مسیر</h4>
        </div>
      </div>
      <div className={Styles.loginline}></div>
      <div className={Styles.loginform}>
        <div className={Styles.loginformheader}>
          <div className={Styles.loginformsvg}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="-4 -4 32 32"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path
                d="M17 21v-8l-5-3V4a2 2 0 0 0-4 0v6l-5 3v8l5-3v2l-1 1v1l3-1 3 1v-1l-1-1v-2z"
                transform="rotate(45 12 12)"
              />
            </svg>
          </div>

          <div className={Styles.loginformtext}>
            <h4>نــادیــا هولدینگ</h4>
            <h3>Nadia Holding</h3>
            <span className={Styles.logindivider}></span>
            <p>سامانه جامع پرسنلی</p>
          </div>
        </div>

        <div className={Styles.loginformbody} dir="rtl">
          <div className={Styles.loginformtitle}>
            <h2>ورود به سامانه</h2>
            <p>به فضای کاری نادیا خوش آمدید.</p>
          </div>

          <form className={Styles.loginforminputs} onSubmit={submit}>
            {error && <p role="alert">{error}</p>}
            <div className={Styles.loginforminput}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
              </svg>

              <input
                type="text"
                name="username"
                placeholder="نام کاربری"
                aria-label="نام کاربری"
                autoComplete="username"
                required
              />
            </div>

            <div className={Styles.loginforminput}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>

              <input
                type="password"
                name="password"
                placeholder="رمز عبور"
                aria-label="رمز عبور"
                autoComplete="current-password"
                required
              />
            </div>

            <div className={Styles.loginformoptions}>
              <label className={Styles.loginformremember}>
                <input
                  type="checkbox"
                  name="remember"
                  disabled
                  title="فعلا فعال نیست"
                />
                <span>مرا به خاطر بسپار</span>
              </label>

              <a href="/forgot-password">فراموشی رمز عبور؟</a>
            </div>

            <button
              type="submit"
              disabled={busy}
              className={Styles.loginformbutton}
            >
              <span>ورود</span>

              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M19 12H5" />
                <path d="M12 19l-7-7 7-7" />
              </svg>
            </button>
          </form>
        </div>

        <div className={Styles.loginformfooter}>
          <p>© 2026 NADIA HOLDING</p>
        </div>
      </div>
    </div>
  );
}

export default Login;
