import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./core/supabase-client.js?v=20261209-2";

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
    document: "Dokument",
    sheet_music: "Noter / partiturer",
    audio: "Lyd / opptak",
    video: "Video",
    image: "Bilde",
    midi: "MIDI",
    archive: "ZIP / arkiv",
    exercise: "Øvelse / oppgave",
    link: "Ekstern lenke",
    other: "Annet"
  })[type] || "Ressurs";
}

export function materialIcon(type, subject) {
  if (type === "audio" || type === "midi") return "♫";
  if (type === "video") return "▷";
  if (type === "image") return "▧";
  if (type === "sheet_music" || subject === "piano") return "♬";
  if (type === "archive") return "▣";
  return "▤";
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
