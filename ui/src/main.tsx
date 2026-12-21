import { render } from "preact";
import { App } from "./App.js";
import { initBootLoader } from "./boot.js";

// Paint the boot splash before mounting the workbench so every host panel
// (single-file, Magpie page, Orca sidebar) shows the same startup experience.
initBootLoader();

const root = document.getElementById("app-root");
if (root) {
  render(<App />, root);
}
