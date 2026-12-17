// Authorization is based only on trusted studio_members rows, never OAuth metadata.
export function teacherDestination(memberships) {
  const rows = memberships || [];
  if (rows.some(m => m.status === "active" && ["owner", "teacher"].includes(m.role))) return "dashboard";
  if (rows.some(m => m.role === "student")) return "student";
  return rows.length ? "blocked" : "setup";
}

export function googleCallback(url) {
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.slice(1));
  const pending = query.get("oauth") === "google" || query.has("code");
  const error = query.get("error") || hash.get("error") || query.get("error_code") || hash.get("error_code") || query.get("error_description") || hash.get("error_description");
  return { pending: pending || Boolean(error), error: Boolean(error) };
}

export function googleRedirect(href) {
  const url = new URL("./account.html", href);
  url.searchParams.set("oauth", "google");
  return url.toString();
}
