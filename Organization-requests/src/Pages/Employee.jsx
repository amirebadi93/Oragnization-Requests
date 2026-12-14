import { useEffect, useState } from "react";
import { Route, Routes, Navigate, Link } from "react-router";
import Styles from "../Styles/Employee.module.css";
import Sidebar from "../Components/Sidebar";
import Header from "../Components/Header";
import Dashboard from "../Components/Dashboard";
import LeaveRequest from "./LeaveRequest";
import AttendanceRequests from "../Components/AttendanceRequests";
import MyRequests from "./MyRequests";
import LeaveBalance from "./LeaveBalance";
import Profile from "./Profile";
import { api, displayRequest } from "../api";
export default function Employee({ onLogout, employee, onEmployeeChange }) {
  const [menuopen, setMenuopen] = useState(false),
    [requests, setRequests] = useState([]),
    [err, setErr] = useState("");
  useEffect(() => {
    api("/requests")
      .then((r) => setRequests(r.map(displayRequest)))
      .catch((e) => setErr(e.message));
  }, [employee.id]);
  async function addRequest(request) {
    const saved = await api("/requests", "POST", request);
    setRequests((previous) => [displayRequest(saved), ...previous]);
  }
  return (
    <div className={Styles.employee} dir="rtl">
      <Sidebar
        open={menuopen}
        onClose={() => setMenuopen(false)}
        onLogout={onLogout}
      />
      <main className={Styles.employeemain}>
        <Header
          open={menuopen}
          onToggle={() => setMenuopen((v) => !v)}
          employee={employee}
        />
        {employee.kind !== "employee" && (
          <Link to="/Admin" className={Styles.secondarybutton}>
            پنل مدیریت
          </Link>
        )}
        {err && <p role="alert">{err}</p>}
        <Routes>
          <Route index element={<Dashboard requests={requests} />} />
          <Route
            path="leave-request"
            element={<LeaveRequest onAdd={addRequest} employee={employee} />}
          />
          <Route
            path="my-requests"
            element={<MyRequests requests={requests} />}
          />
          <Route path="attendance-requests" element={<AttendanceRequests key={employee.id} employee={employee} />} />
          <Route path="leave-balance" element={<LeaveBalance />} />
          <Route
            path="profile"
            element={
              <Profile employee={employee} onChange={onEmployeeChange} />
            }
          />
          <Route path="*" element={<Navigate to="/Home" replace />} />
        </Routes>
      </main>
    </div>
  );
}
