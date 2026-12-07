import Styles from "../Styles/Employee.module.css";

function Profile({ employee }) {
  return (
    <section className={Styles.page}>
      <h1>پروفایل من</h1>
      <div className={Styles.card}>
        <p>نام و نام خانوادگی: {employee?.name || "—"}</p>
        <p>سمت سازمانی: {employee?.position || "—"}</p>
        <p>واحد سازمانی: {employee?.department || "—"}</p>
      </div>
    </section>
  );
}

export default Profile;
