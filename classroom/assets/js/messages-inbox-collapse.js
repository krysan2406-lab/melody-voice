(() => {
  const workspace = document.querySelector(".messages-workspace");
  const inbox = workspace?.querySelector(".messages-inbox");
  const toggle = inbox?.querySelector("[data-inbox-toggle]");
  if (!workspace || !inbox || !toggle) return;

  const storageKey = Boolean(document.getElementById("studentTeacherContact"))
    ? "melodyVoiceStudentMessagesInboxCollapsedV1"
    : "melodyVoiceTeacherMessagesInboxCollapsedV1";
  const desktop = () => window.matchMedia("(min-width: 651px)").matches;
  const icon = (collapsed) => collapsed
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';

  let saved = false;
  try {
    saved = localStorage.getItem(storageKey) === "1";
  } catch {
    // Keep the inbox expanded when browser storage is unavailable.
  }

  function apply(collapsed) {
    const active = collapsed && desktop();
    workspace.classList.toggle("is-inbox-collapsed", active);
    toggle.setAttribute("aria-expanded", String(!active));
    toggle.setAttribute("aria-label", active ? "Vis innboks" : "Skjul innboks");
    toggle.title = active ? "Vis innboks" : "Skjul innboks";
    toggle.innerHTML = icon(active);
  }

  apply(saved);
  toggle.addEventListener("click", () => {
    if (!desktop()) return;
    saved = !workspace.classList.contains("is-inbox-collapsed");
    try {
      localStorage.setItem(storageKey, saved ? "1" : "0");
    } catch {
      // The current page still responds if persistence is unavailable.
    }
    apply(saved);
  });

  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      apply(saved);
    });
  });
})();
