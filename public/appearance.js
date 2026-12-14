// SPDX-License-Identifier: Apache-2.0
// Load before first paint on both the public site and the manager.
(() => {
  const key = "tiffin-appearance";
  const colors = Array.from(document.querySelectorAll('meta[name="theme-color"]'), meta => [meta, meta.media]);
  const apply = value => {
    const mode = value === "dark" || value === "light" ? value : "system";
    document.documentElement.style.colorScheme = mode === "system" ? "" : mode;
    document.documentElement.dataset.appearance = mode;
    for (const [meta, original] of colors) {
      meta.media = mode === "system" ? original : original.includes(mode) ? "all" : "not all";
    }
    window.dispatchEvent(new Event("appearancechange"));
  };
  try { apply(localStorage.getItem(key)); } catch { apply("system"); }
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  window.addEventListener("change", event => {
    const picker = event.target;
    if (!(picker instanceof HTMLSelectElement) || !picker.hasAttribute("data-appearance")) return;
    apply(picker.value);
    try { localStorage.setItem(key, picker.value); } catch { /* use it for this visit */ }
  });
})();
