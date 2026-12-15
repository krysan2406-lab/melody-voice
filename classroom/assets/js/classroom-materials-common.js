import { safeExternalUrl } from "./core/security.js";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./core/supabase-client.js";

export const MATERIAL_BUCKET = "classroom-materials";
export const MAX_MATERIAL_BYTES = 50 * 1024 * 1024;
const TUS_THRESHOLD = 6 * 1024 * 1024;
const EXTENSIONS = {
  pdf: ["document", "application/pdf"],
  doc: ["document", "application/msword"],
  docx: ["document", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  odt: ["document", "application/vnd.oasis.opendocument.text"],
  rtf: ["document", "application/rtf"],
  txt: ["document", "text/plain"],
  md: ["document", "text/markdown"],
  ppt: ["document", "application/vnd.ms-powerpoint"],
  pptx: ["document", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  xls: ["document", "application/vnd.ms-excel"],
  xlsx: ["document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  csv: ["document", "text/csv"],
  mp3: ["audio", "audio/mpeg"],
  wav: ["audio", "audio/wav"],
  m4a: ["audio", "audio/mp4"],
  aac: ["audio", "audio/aac"],
  ogg: ["audio", "audio/ogg"],
  oga: ["audio", "audio/ogg"],
  flac: ["audio", "audio/flac"],
  aiff: ["audio", "audio/aiff"],
  aif: ["audio", "audio/aiff"],
  opus: ["audio", "audio/opus"],
  mp4: ["video", "video/mp4"],
  mov: ["video", "video/quicktime"],
  m4v: ["video", "video/x-m4v"],
  webm: ["video", "video/webm"],
  png: ["image", "image/png"],
  jpg: ["image", "image/jpeg"],
  jpeg: ["image", "image/jpeg"],
  webp: ["image", "image/webp"],
  heic: ["image", "image/heic"],
  svg: ["image", "image/svg+xml"],
  musicxml: ["sheet_music", "application/vnd.recordare.musicxml+xml"],
  xml: ["sheet_music", "application/xml"],
  mxl: ["sheet_music", "application/vnd.recordare.musicxml"],
  mscz: ["sheet_music", "application/octet-stream"],
  mscx: ["sheet_music", "application/octet-stream"],
  sib: ["sheet_music", "application/octet-stream"],
  mus: ["sheet_music", "application/octet-stream"],
  musx: ["sheet_music", "application/octet-stream"],
  ly: ["sheet_music", "text/plain"],
  abc: ["sheet_music", "text/plain"],
  gp: ["sheet_music", "application/octet-stream"],
  gp3: ["sheet_music", "application/octet-stream"],
  gp4: ["sheet_music", "application/octet-stream"],
  gp5: ["sheet_music", "application/octet-stream"],
  gp6: ["sheet_music", "application/octet-stream"],
  gp7: ["sheet_music", "application/octet-stream"],
  gp8: ["sheet_music", "application/octet-stream"],
  mid: ["midi", "audio/midi"],
  midi: ["midi", "audio/midi"],
  zip: ["archive", "application/zip"],
  rar: ["archive", "application/vnd.rar"],
  "7z": ["archive", "application/x-7z-compressed"]
};

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createMaterialId() {
  return createId();
}

export function inspectMaterialFile(file) {
  if (!(file instanceof File)) throw new Error("Velg en fil først.");
  const extension = String(file.name.split(".").pop() || "").toLocaleLowerCase("en");
  const details = EXTENSIONS[extension];
  if (!details) {
    throw new Error("Denne filtypen støttes ikke. Velg PDF, Office-dokument, noter, MIDI, lyd, video, bilde eller ZIP.");
  }
  if (file.size <= 0) throw new Error("Filen er tom.");
  if (file.size > MAX_MATERIAL_BYTES) {
    throw new Error("Filen er større enn 50 MB. Velg en mindre fil.");
  }
  return {
    extension,
    resourceType: details[0],
    // Use the extension map as the canonical MIME type so browser-specific values do not conflict with the private bucket allowlist.
    mimeType: details[1] || file.type || "application/octet-stream"
  };
}

export function makeMaterialStoragePath(studioId, materialId, details) {
  return `${studioId}/${materialId}/${createId()}.${details.extension}`;
}

export function formatMaterialSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function materialTypeLabel(type) {
  return ({
    document: "PDF / dokument",
    sheet_music: "Noter / partiturer",
    audio: "Lyd / opptak",
    video: "Video",
    image: "Bilde",
    midi: "MIDI",
    archive: "ZIP / arkiv",
    exercise: "Øvelse / oppgave",
    link: "YouTube / ekstern lenke",
    other: "Annet"
  })[type] || "Ressurs";
}

export function isYouTubeUrl(value) {
  try {
    const safe = safeExternalUrl(value);
    if (!safe) return false;
    const url = new URL(safe);
    const host = url.hostname.toLowerCase().replace(/\\.$/, "");
    return host === "youtu.be"
      || host === "youtube.com"
      || host.endsWith(".youtube.com")
      || host === "youtube-nocookie.com"
      || host.endsWith(".youtube-nocookie.com");
  } catch {
    return false;
  }
}

const MATERIAL_ICONS = {
  document: '<path d="M14 5.5h13l7 7V42H14z"/><path d="M27 5.5V13h7M19 21h10M19 27h10M19 33h10"/>',
  audio: '<path d="M8 20v8M14 14v20M20 9v30M26 16v16M32 11v26M38 20v8"/>',
  video: '<rect x="6.5" y="11" width="35" height="26" rx="4"/><path d="m21 18 11 6-11 6z" fill="currentColor" stroke="none"/>',
  sheet_music: '<path d="M7 13h34M7 19h34M7 25h34M7 31h34M7 37h34"/><path d="M29 10v18M38 7v18"/><ellipse cx="26" cy="30" rx="4" ry="3" fill="currentColor" stroke="none"/><ellipse cx="35" cy="27" rx="4" ry="3" fill="currentColor" stroke="none"/>',
  link: '<path d="M19 29 15 33a7 7 0 0 1-10-10l8-8a7 7 0 0 1 10 0"/><path d="m29 19 4-4a7 7 0 0 1 10 10l-8 8a7 7 0 0 1-10 0"/><path d="m16 32 16-16"/>',
  exercise: '<rect x="10" y="7" width="28" height="35" rx="3"/><path d="M18 17h13M18 25h13M18 33h8"/><path d="m14 24 2 2 4-5"/>',
  midi: '<rect x="5.5" y="13" width="37" height="23" rx="2"/><path d="M13 13v13M20 13v13M27 13v13M34 13v13M13 26h7M27 26h7M20 26v10M34 26v10"/><path d="M13 13v7h4v-7M27 13v7h4v-7"/>',
  archive: '<path d="M7 15h34v26H7z"/><path d="M5 8h38v7H5zM19 21h10v5H19zM19 31h10"/>',
  image: '<rect x="6" y="8" width="36" height="32" rx="3"/><circle cx="17" cy="19" r="3"/><path d="m9 35 11-11 7 7 5-5 7 9"/>',
  other: '<path d="m24 5 3.5 13.5L41 22l-13.5 3.5L24 39l-3.5-13.5L7 22l13.5-3.5z"/><path d="m37 31 1.5 5.5L44 38l-5.5 1.5L37 45l-1.5-5.5L30 38l5.5-1.5z"/>'
};

export function materialIcon(type, subject, externalUrl = "") {
  const iconType = type === "link" && isYouTubeUrl(externalUrl) ? "video" : type;
  const icon = Object.hasOwn(MATERIAL_ICONS, iconType) ? MATERIAL_ICONS[iconType] : MATERIAL_ICONS.other;
  return `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
}

export async function uploadMaterialFile(file, storagePath, onProgress = () => {}) {
  const details = inspectMaterialFile(file);
  if (file.size <= TUS_THRESHOLD) {
    const { error } = await supabase.storage.from(MATERIAL_BUCKET).upload(storagePath, file, {
      cacheControl: "3600",
      contentType: details.mimeType,
      upsert: false
    });
    if (error) throw error;
    onProgress(100);
    return details;
  }

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.access_token) throw new Error("Økten er utløpt. Logg inn på nytt.");

  const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
  const endpoint = `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
  const { Upload } = await import("https://esm.sh/tus-js-client@4.3.1");

  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      storeFingerprintForResuming: false,
      metadata: {
        bucketName: MATERIAL_BUCKET,
        objectName: storagePath,
        contentType: details.mimeType,
        cacheControl: "3600"
      },
      chunkSize: TUS_THRESHOLD,
      onError: reject,
      onProgress(bytesUploaded, bytesTotal) {
        onProgress(Math.min(100, Math.round((bytesUploaded / bytesTotal) * 100)));
      },
      onSuccess: resolve
    });
    upload.start();
  });

  return details;
}

export async function downloadMaterialFile(storagePath, fileName) {
  const { data, error } = await supabase.storage.from(MATERIAL_BUCKET).download(storagePath);
  if (error) throw error;
  if (!data) throw new Error("Filen ble ikke funnet.");
  const objectUrl = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName || "Melody-Voice-material";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

export async function removeMaterialFile(storagePath) {
  if (!storagePath) return;
  const { error } = await supabase.storage.from(MATERIAL_BUCKET).remove([storagePath]);
  if (error) throw error;
}

export function explainMaterialError(error) {
  const text = String(error?.message || "");
  if (/row-level security|permission denied|not authorized/i.test(text)) {
    return "Du har ikke tilgang til denne ressursen. Oppdater siden og prøv igjen.";
  }
  if (/file size|too large|payload too large/i.test(text)) {
    return "Filen er større enn tillatt grense på 50 MB.";
  }
  if (/already exists/i.test(text)) return "Denne filen er allerede lastet opp. Prøv igjen.";
  if (/network|fetch|timeout|timed out/i.test(text)) {
    return "Tilkoblingen ble avbrutt. Kontroller internett og prøv igjen.";
  }
  return text || "Noe gikk galt. Prøv igjen.";
}
