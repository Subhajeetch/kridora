import "@fontsource-variable/fredoka";
import "@fontsource-variable/inter";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import App from "./App.tsx";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster } from "@/components/ui/toaster";
import { GameLayoutProvider } from "@/providers/GameLayoutProvider";
import { initChunkErrorRecovery } from "@/lib/chunk-reload";
import { initOverlayScrollbars } from "@/lib/overlay-scrollbars";

// Automatically recover from stale chunk hashes across deployments
initChunkErrorRecovery();

// Replace desktop native scrollbars with lightweight, auto-hiding overlay pill bars
initOverlayScrollbars();

// Platform UI uses the warm cozy light palette by default.
// Active gameplay scopes `.dark` locally on InGameContainer.
document.documentElement.classList.remove("dark");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Toaster />
      <BrowserRouter>
        <GameLayoutProvider>
          <App />
        </GameLayoutProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
