import { formatJalali } from "../jalali";
import Styles from "../Styles/Employee.module.css";

function MyRequests({ requests }) {
  return (
    <section className={Styles.page}>
      <h1>درخواست‌های من</h1>
      <div className={Styles.card}>
        {requests.length === 0 ? (
          <p>هنوز درخواستی ثبت نشده است.</p>
        ) : (
          <div className={Styles.tablewrap}>
            <table className={Styles.table}>
              <thead>
                <tr>
                  <th>نوع مرخصی</th>
                  <th>تاریخ</th>
                  <th>جانشین</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td>{request.type === "hourly" ? "ساعتی" : "روزانه"}</td>
                    <td>
                      {formatJalali(request.date)}
                      {request.type === "daily" &&
                      request.enddate !== request.date
                        ? " تا " + formatJalali(request.enddate)
                        : ""}
                    </td>
                    <td>{request.replacement}</td>
                    <td>{request.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default MyRequests;
