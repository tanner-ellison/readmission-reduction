import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import HRRPCalculator from "./HRRPCalculator.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <HRRPCalculator />
  </StrictMode>
);
