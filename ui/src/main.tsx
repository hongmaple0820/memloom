import { render } from "preact";
import { App } from "./App.js";
import { isWebStudio } from "./api/client.js";
import { initBootLoader } from "./boot.js";

// Scrub one-time session token from the browser URL bar once meta tag bootstrap succeeded.
if (isWebStudio && typeof window !== "undefined") {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // ignore sandboxed history errors
  }
}

// Paint the boot splash before mounting the workbench so every host panel
// (single-file, Magpie page, Orca sidebar) shows the same startup experience.
initBootLoader();

const root = document.getElementById("app-root");
if (root) {
  render(<App />, root);
}
