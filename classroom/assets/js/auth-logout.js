import { supabase } from "./core/supabase-client.js?v=20261209-2";

const logoutSelectors = [".signout-link", ".teacher-profile-logout", "[data-classroom-logout]"];
const logoutLinks = document.querySelectorAll(logoutSelectors.join(","));

logoutLinks.forEach((link) => {
  link.addEventListener("click", async (event) => {
    event.preventDefault();
    if (link.dataset.loggingOut === "true") return;
    link.dataset.loggingOut = "true";
    link.setAttribute("aria-disabled", "true");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      location.replace("./index.html?logged_out=1");
    } catch (error) {
      console.error("Classroom logout failed", { message: error?.message || "Unknown error" });
      link.dataset.loggingOut = "false";
      link.removeAttribute("aria-disabled");
      alert("Kunne ikke logge ut akkurat nå. Prøv igjen.");
    }
  });
});
