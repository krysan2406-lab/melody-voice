// Public landing only: no authenticated services or database requests.
(() => {
  const root = document.documentElement;
  const key = "melodyVoiceClassroomTheme";
  const toggle = document.getElementById("publicThemeToggle");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  function applyTheme(theme) {
    const dark = theme === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    toggle?.setAttribute("aria-pressed", String(dark));
    if (themeMeta) themeMeta.content = dark ? "#211f1c" : "#fbf9f5";
  }
  applyTheme(root.dataset.theme);
  toggle?.addEventListener("click", () => {
    const theme = root.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    try { localStorage.setItem(key, theme); } catch {}
  });
  window.addEventListener("storage", event => {
    if (event.key === key) applyTheme(event.newValue);
  });
  const buttons = [...document.querySelectorAll("[data-demo]")];
  const panels = new Map([...document.querySelectorAll("[data-demo-panel]")].map(panel => [panel.dataset.demoPanel, panel]));
  function select(button) {
    const panel = panels.get(button.dataset.demo);
    if (!panel || button.getAttribute("aria-pressed") === "true") return;
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    for (const item of panels.values()) {
      item.getAnimations?.().forEach(animation => animation.cancel());
      item.hidden = item !== panel;
    }
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      panel.animate?.([{opacity: .35}, {opacity: 1}], {duration: 320, easing: "ease-out"});
    }
  }
  buttons.forEach(button => button.addEventListener("click", () => select(button)));
})();
