
import { useState } from "react";
import { Route, Routes, Navigate } from "react-router";
import Styles from "../Styles/Employee.module.css";
import Sidebar from "../Components/Sidebar";
import Header from "../Components/Header";
import Dashboard from "../Components/Dashboard";
import LeaveRequest from "./LeaveRequest";
import MyRequests from "./MyRequests";
import LeaveBalance from "./LeaveBalance";
import Profile from "./Profile";
import VideoBackground from "../Components/VideoBackground";

function Employee({ onLogout, employee }) {
  const [menuopen, setMenuopen] = useState(false);
  const [requests, setRequests] = useState([]);

  function addRequest(request) {
    setRequests((previous) => [
      ...previous,
      {
        ...request,
        id: crypto.randomUUID(),
        status: "در انتظار بررسی",
      },
    ]);
  }

  return (
    <div className={Styles.employee} dir="rtl">

      <VideoBackground />

      <Sidebar
        open={menuopen}
        onClose={() => setMenuopen(false)}
        onLogout={onLogout}
      />

      <main className={Styles.employeemain}>
        <Header
          open={menuopen}
          onToggle={() => setMenuopen((value) => !value)}
          employee={employee}
        />

        <Routes>
          <Route index element={<Dashboard requests={requests} />} />
          <Route path="leave-request" element={<LeaveRequest onAdd={addRequest} />} />
          <Route path="my-requests" element={<MyRequests requests={requests} />} />
          <Route path="leave-balance" element={<LeaveBalance />} />
          <Route path="profile" element={<Profile employee={employee} />} />
          <Route path="*" element={<Navigate to="/Home" replace />} />
        </Routes>

      </main>
    </div>
  );
}

export default Employee;
