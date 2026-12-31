/**
 * Extract Supabase email confirmation hashes from both standard and malformed
 * redirect URLs. Some Auth email templates append ?token_hash after a
 * redirect URL that already contains a query string.
 */
export function extractEmailConfirmationTokenHash(search = "") {
  const raw = String(search || "");
  const match = raw.match(/(?:[?&])token_hash=([a-f0-9]{32,128})(?=$|[&#])/i);
  return match ? match[1].toLowerCase() : "";
}
