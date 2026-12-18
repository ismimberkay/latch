import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/index.css";

const params = new URLSearchParams(window.location.search);
const motionParam = params.get("motion");
const langParam = params.get("lang");
const prefersReducedMotion =
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

document.documentElement.dataset.motion =
  motionParam === "off" || (motionParam !== "full" && prefersReducedMotion)
    ? "off"
    : "full";

if (langParam === "en" || langParam === "tr") {
  document.documentElement.lang = langParam;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
