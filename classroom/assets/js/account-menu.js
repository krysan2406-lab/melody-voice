(() => {
  for (const root of document.querySelectorAll("[data-account-menu]")) {
    const trigger = root.querySelector(".account-menu-trigger");
    const menu = root.querySelector(".account-menu-dropdown");
    if (!trigger || !menu) continue;
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    const setOpen = (open, focus = false) => {
      menu.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      if (focus) (open ? items[0] : trigger)?.focus();
    };
    setOpen(false);
    trigger.addEventListener("click", () => setOpen(menu.hidden, menu.hidden));
    trigger.addEventListener("keydown", event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      setOpen(true);
      (event.key === "ArrowUp" ? items.at(-1) : items[0])?.focus();
    });
    menu.addEventListener("keydown", event => {
      const active = items.indexOf(document.activeElement);
      let index;
      if (event.key === "ArrowDown") index = (active + 1) % items.length;
      else if (event.key === "ArrowUp") index = (active + items.length - 1) % items.length;
      else if (event.key === "Home") index = 0;
      else if (event.key === "End") index = items.length - 1;
      else if (event.key === "Tab") { setOpen(false, true); return; }
      else return;
      event.preventDefault();
      items[index]?.focus();
    });
    document.addEventListener("click", event => {
      if (!root.contains(event.target)) setOpen(false);
    });
    document.addEventListener("focusin", event => {
      if (!menu.hidden && !root.contains(event.target)) setOpen(false);
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !menu.hidden) {
        event.preventDefault();
        setOpen(false, root.contains(document.activeElement));
      }
    });
  }
})();
