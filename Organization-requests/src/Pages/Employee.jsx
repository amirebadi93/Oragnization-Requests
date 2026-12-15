import { useEffect, useState } from "react";
import { Route, Routes, Navigate, Link, useLocation, useSearchParams } from "react-router";
import Styles from "../Styles/Employee.module.css";
import Sidebar from "../Components/Sidebar";
import Header from "../Components/Header";
import Dashboard from "../Components/Dashboard";
import LeaveRequest from "./LeaveRequest";
import AttendanceRequests from "../Components/AttendanceRequests";
import MyRequests from "./MyRequests";
import LeaveBalance from "./LeaveBalance";
import AttendanceDashboard from "./AttendanceDashboard";
import Profile from "./Profile";
import { api, displayRequest } from "../api";
function RequestPage({employee,onAdd,onSaved}) {
  const [params]=useSearchParams();
  const type=params.get("type");
  return ["forgotten","mission"].includes(type)
    ? <AttendanceRequests key={employee.id} employee={employee} onSaved={onSaved}/>
    : <LeaveRequest onAdd={onAdd} employee={employee}/>;
}
function LegacyAttendanceRoute() {
  const [params]=useSearchParams();
  return <Navigate to={"/Home/leave-request?type="+(params.get("kind")==="mission"?"mission":"forgotten")} replace/>;
}
export default function Employee({ onLogout, employee, onEmployeeChange }) {
  const [menuopen, setMenuopen] = useState(false),
    [requests, setRequests] = useState([]),
    [err, setErr] = useState("");
  const location=useLocation();
  useEffect(() => {
    let alive=true;
    Promise.all([api("/requests"),api("/attendance/requests")])
      .then(([leave,attendance]) => {
        if(alive)setRequests([...leave,...attendance].map(displayRequest));
      })
      .catch(e=>{if(alive)setErr(e.message)});
    return()=>{alive=false};
  }, [employee.id,location.key]);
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
            element={<RequestPage onAdd={addRequest} onSaved={saved=>setRequests(previous=>[displayRequest(saved),...previous])} employee={employee} />}
          />
          <Route
            path="my-requests"
            element={<MyRequests requests={requests} />}
          />
          <Route path="attendance-requests" element={<LegacyAttendanceRoute />} />
          <Route path="leave-balance" element={<LeaveBalance />} />
          <Route path="attendance" element={<AttendanceDashboard key={employee.id}/>} />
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
