import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Router from "./Routes/Router.jsx";
import { BrowserRouter } from "react-router";
import "./Styles/global.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <Router />
    </BrowserRouter>
  </StrictMode>,
);