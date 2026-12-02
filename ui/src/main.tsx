import { render } from "preact";
import { App } from "./App.js";

const root = document.getElementById("app-root");
if (root) {
  render(<App />, root);
}
