// SPDX-License-Identifier: Apache-2.0
import { mount } from "svelte";
import "./app.css";
import "./lib/page/ui-v1.css";
import App from "./App.svelte";

export default mount(App, { target: document.getElementById("app")! });

// installable, and offline after the first visit (the built site only)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined));
}
