import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";

// The fonts are served from this site, never from Google Fonts: no visitor
// address goes to an outside host for them.
import "@fontsource-variable/fredoka";
import "@fontsource-variable/nunito-sans";

import "./styles.css";

const root = document.querySelector("#root");

if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
