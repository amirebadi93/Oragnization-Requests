import { Navigate, Route, Routes } from "react-router";
import Employee from "../Pages/Employee";
import Login from "../Pages/Login";

function Router() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/Home/*" element={<Employee />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default Router;
