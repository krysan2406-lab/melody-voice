// HTML text/quoted attribute escaping. Not a URL, CSS or JavaScript sanitizer.
const HTML_ENTITIES = Object.freeze({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"});
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => HTML_ENTITIES[char]);
}

// Only absolute HTTPS URLs without embedded credentials. Validate again on read:
// records written by older clients or via the API are also untrusted.
export function safeExternalUrl(value) {
  if (typeof value !== "string" || value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const raw = value.trim();
  if (!/^https:\/\//i.test(raw) || raw.includes("\\")) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
