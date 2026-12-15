import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App.js";
import { VersionPill } from "./components/VersionPill.js";
import { ToastProvider } from "./components/Toast.js";
import { installDebugCapture } from "./lib/debugCapture.js";
import { installHaptics } from "./lib/haptics.js";
import { registerPwa } from "./lib/registerPwa.js";

installDebugCapture();
installHaptics();
registerPwa();

const el = document.getElementById("root");
if (!el) throw new Error("root missing");

createRoot(el).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
        <VersionPill />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
