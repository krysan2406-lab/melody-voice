const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com"
]);

const SHORT_YOUTUBE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

export function normalizeResourceUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("Lim inn en nettadresse først.");

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Skriv inn en gyldig nettadresse som begynner med https://.");
  }

  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Bare sikre HTTPS-lenker støttes.");
  }

  return url.href;
}

function parseStartTime(value) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);

  const match = String(value).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match || !match.slice(1).some(Boolean)) return 0;

  return Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
}

function readYouTubeVideoId(url) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (SHORT_YOUTUBE_HOSTS.has(host)) {
    return { isYouTube: true, videoId: url.pathname.split("/").filter(Boolean)[0] || "" };
  }
  if (!YOUTUBE_HOSTS.has(host)) return { isYouTube: false, videoId: "" };

  const parts = url.pathname.split("/").filter(Boolean);
  if (url.pathname === "/watch" || url.pathname === "/watch/") {
    return { isYouTube: true, videoId: url.searchParams.get("v") || "" };
  }
  if (["shorts", "embed", "live"].includes(parts[0])) {
    return { isYouTube: true, videoId: parts[1] || "" };
  }

  return { isYouTube: false, videoId: "" };
}

export function resolveResourceEmbed(value) {
  const normalizedUrl = normalizeResourceUrl(value);
  const url = new URL(normalizedUrl);
  const { isYouTube, videoId } = readYouTubeVideoId(url);

  if (!isYouTube) {
    return { url: normalizedUrl, embedUrl: normalizedUrl, type: "website" };
  }

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    throw new Error("Fant ikke en gyldig YouTube-video. Kopier lenken på nytt fra Del → Kopier lenke.");
  }

  const startSeconds = parseStartTime(url.searchParams.get("start") || url.searchParams.get("t"));
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    controls: "1"
  });
  if (startSeconds > 0) params.set("start", String(startSeconds));

  return {
    url: normalizedUrl,
    videoId,
    startSeconds,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`,
    type: "youtube"
  };
}
