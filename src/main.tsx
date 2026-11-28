import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SynapseApp } from "./components/synapse/App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SynapseApp />
  </StrictMode>,
);
