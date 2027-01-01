import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Script } from 'node:vm';
import { resolveResourceEmbed } from '../classroom/assets/js/resource-embed.js';

const ROOT = process.cwd();
const CLASSROOM = path.join(ROOT, 'classroom');
const errors = [];
const summary = { html: 0, inlineScripts: 0, javascript: 0, css: 0, localReferences: 0 };

const languageSource = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'language.js'), 'utf8');
const dictionaryStart = languageSource.indexOf('const dictionaries = {');
const noStart = languageSource.indexOf('"no": {', dictionaryStart);
const ukStart = languageSource.indexOf('"uk": {', noStart);
const ruStart = languageSource.indexOf('"ru": {', ukStart);
const firstAssignment = languageSource.indexOf('Object.assign(dictionaries.uk', ruStart);
function dictionaryKeys(block) {
  return new Set([...block.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)].map(match => {
    try { return JSON.parse('"'+match[1]+'"'); } catch { return match[1]; }
  }));
}
function assignedDictionaryKeys(language) {
  const keys = new Set();
  const expression = new RegExp('Object\\.assign\\(dictionaries\\.' + language + ',\\s*\\{', 'g');
  let match;
  while ((match = expression.exec(languageSource))) {
    const end = languageSource.indexOf('});', expression.lastIndex);
    const block = languageSource.slice(expression.lastIndex, end < 0 ? languageSource.length : end);
    for (const key of dictionaryKeys(block)) keys.add(key);
    expression.lastIndex = end < 0 ? languageSource.length : end + 3;
  }
  return keys;
}
const norwegianKeys = new Set([...dictionaryKeys(languageSource.slice(noStart, ukStart)), ...assignedDictionaryKeys('no')]);
const localeKeys = {
  uk: dictionaryKeys(languageSource.slice(ukStart, ruStart)),
  ru: dictionaryKeys(languageSource.slice(ruStart, firstAssignment)),
  en: new Set()
};
for (const language of ['uk', 'ru', 'en']) {
  for (const key of assignedDictionaryKeys(language)) localeKeys[language].add(key);
}
const dynamicLocalizationKeys = [
  'Aktivt demospråk',
  'AKTIVT',
  'Ingen treff. Prøv et annet søkeord.',
  'Mørkt tema er aktivert og lagret i denne nettleseren.',
  'Lyst tema er aktivert og lagret i denne nettleseren.'
];
for (const language of ['uk', 'ru', 'en']) {
  const missing = [...norwegianKeys, ...dynamicLocalizationKeys].filter(key => key !== 'no' && !localeKeys[language].has(key));
  if (missing.length) errors.push('Classroom ' + language + ' translations missing: ' + [...new Set(missing)].join(', '));
}

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

const htmlFiles = walk(CLASSROOM).filter(file => file.endsWith('.html'));
const markupIds = new Map();

for (const file of htmlFiles) {
  const source = fs.readFileSync(file, 'utf8');
  summary.html += 1;

  const markup = source
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  if (path.basename(file) !== 'lesson-native-prototype.html') {
    const nonTranslatable = new Set([
      'NO', 'Norsk', 'English', 'Українська', 'Русский', 'MELODY VOICE', 'Melody Voice', 'CLASSROOM',
      'Emma M.', 'Oliver S.', 'Sofia M.', '$7', '$15', '$29',
      'MELODY VOICE CLASSROOM', 'MELODY VOICE · CLASSROOM',
      'MELODY VOICE · TEACHER STUDIO', 'MELODY VOICE · STUDENT ACCESS',
      'MELODY VOICE · STUDENT PROFILE', 'MELODY VOICE SESSION',
      'MELODY VOICE / 01', 'TEACHER STUDIO / 01', 'TEACHER STUDIO · LIVE',
      'OSLO', 'OSLO · ONLINE STUDIO', '© MELODY VOICE CLASSROOM',
      'MY CLASSROOM', 'DIGITAL STUDIO', 'NATIVE VIDEO · CUSTOM UI',
      'Teacher Studio', 'Studio Pro', 'Starter', 'Teacher plan', 'LIVE',
      'MIDI', 'PDF', 'Vipps', 'Instagram', 'Facebook', 'Supabase:',
      'Netlify:', '8x8 JaaS:', 'Resend:', 'Datatilsynet',
      'melodyvoice.no@mail.com', 'Europe/Oslo (CET/CEST)', 'Europe/Kyiv',
      'UTC', '⌘ K', 'MIN', '0 PDF', '0 kr', 'C1', 'C2', 'C3', 'C4',
      'C5', 'C6', 'C7', 'C4 – B5',
      // Runtime-localized Professional Audio controls are populated by lesson-native-room.js.
      'Audio profile', 'Standard', 'Professional Audio Mode', 'Lærerens piano',
      'Juster separat mottatt pianolyd.', 'Professional Audio diagnostics',
      'Collecting audio statistics…', 'Juster volumet på det separate pianoet du mottar.',
      'Lydanalyse'
    ]);
    const visibleText = [...markup.matchAll(/>([^<>]+)</g)]
      .map(match => match[1]
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim())
      .filter(value => value.length > 1 && !/^[\d\s.,:;!?…/()\-–—+%]+$/.test(value) && !nonTranslatable.has(value));
    for (const language of ['uk', 'ru', 'en']) {
      const missing = [...new Set(visibleText.filter(value => !localeKeys[language].has(value)))];
      if (missing.length) {
        errors.push(`${path.relative(ROOT, file)}: visible ${language} text is not translated: ${missing.join(' | ')}`);
      }
    }
  }

  const ids = [...markup.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  if (duplicates.length) errors.push(`${path.relative(ROOT, file)}: duplicate HTML IDs: ${duplicates.join(', ')}`);
  markupIds.set(file, new Set(ids));

  for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(match[1])) continue;
    if (/\btype\s*=\s*["']application\/(?:ld\+)?json["']/i.test(match[1])) continue;
    summary.inlineScripts += 1;
    try {
      if (/\btype\s*=\s*["']module["']/i.test(match[1])) {
        const result = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: match[2], encoding: 'utf8' });
        if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim());
      } else {
        new Script(match[2], { filename: `${path.relative(ROOT, file)} inline script` });
      }
    } catch (error) {
      errors.push(`${path.relative(ROOT, file)}: inline JavaScript syntax error: ${error.message}`);
    }
  }

  for (const match of markup.matchAll(/\b(href|src)=["']([^"']+)["']/gi)) {
    const [, attribute, rawReference] = match;
    const reference = rawReference.trim();
    if (!reference || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference)) continue;
    if (reference.startsWith('#')) {
      const anchor = reference.slice(1);
      if (anchor && !markupIds.get(file).has(anchor)) {
        errors.push(`${path.relative(ROOT, file)}: missing in-page target: ${reference}`);
      }
      continue;
    }

    const pathname = reference.split(/[?#]/)[0];
    if (!pathname) continue;
    const target = pathname.startsWith('/')
      ? path.resolve(ROOT, `.${pathname}`)
      : path.resolve(path.dirname(file), pathname);
    summary.localReferences += 1;
    if (!fs.existsSync(target)) {
      errors.push(`${path.relative(ROOT, file)}: missing local ${attribute} target: ${reference}`);
    }
  }
}

const jsFiles = walk(path.join(CLASSROOM, 'assets', 'js')).filter(file => file.endsWith('.js'));
for (const file of jsFiles) {
  summary.javascript += 1;
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: fs.readFileSync(file, 'utf8'), encoding: 'utf8' });
  if (result.status !== 0) {
    errors.push(`${path.relative(ROOT, file)}: JavaScript syntax check failed: ${(result.stderr || result.stdout).trim()}`);
  }
}

const cssDirectories = [
  path.join(ROOT, 'assets', 'css'),
  path.join(CLASSROOM, 'assets', 'css')
];
const cssFiles = cssDirectories.flatMap(directory => walk(directory)).filter(file => file.endsWith('.css'));
for (const file of cssFiles) {
  summary.css += 1;
  const source = fs.readFileSync(file, 'utf8');
  const structural = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  let depth = 0;
  let minimumDepth = 0;
  for (const character of structural) {
    if (character === '{') depth += 1;
    if (character === '}') depth -= 1;
    minimumDepth = Math.min(minimumDepth, depth);
  }
  if (depth !== 0 || minimumDepth < 0) {
    errors.push(`${path.relative(ROOT, file)}: unbalanced CSS braces (final depth ${depth})`);
  }
}

// The calendar opens this canonical route, so it must use the native room shell.
const lessonEntryPath = path.join(CLASSROOM, 'lesson.html');
const lessonEntrySource = fs.readFileSync(lessonEntryPath, 'utf8');
const nativeRoomSource = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-native-room.js'), 'utf8');
for (const required of ['native-camera-device', 'native-microphone-device', 'switchCameraDevice', 'switchMicrophoneDevice']) {
  if (!nativeRoomSource.includes(required)) {
    errors.push(`classroom/assets/js/lesson-native-room.js: missing in-call device selection behavior: ${required}`);
  }
}
if (!nativeRoomSource.includes('state.conference.replaceTrack(')) {
  errors.push('classroom/assets/js/lesson-native-room.js: camera switching must replace the active conference track');
}
for (const required of ['workspace-fullscreen-toggle', 'requestFullscreen', 'fullscreenchange', 'is-fullscreen']) {
  if (!nativeRoomSource.includes(required)) {
    errors.push(`classroom/assets/js/lesson-native-room.js: missing full workspace fullscreen behavior: ${required}`);
  }
}
const lessonWindowMarkup = fs.readFileSync(path.join(CLASSROOM, 'lesson.html'), 'utf8');
const lessonRoomStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'lesson-native-room.css'), 'utf8');
for (const legacyControl of ['workspace-minimize-toggle', 'workspace-close-toggle']) {
  if (lessonWindowMarkup.includes(`id="${legacyControl}"`) || nativeRoomSource.includes(legacyControl) || lessonRoomStyles.includes(legacyControl)) {
    errors.push(`Meetroom must not expose the removed minimize/close control: ${legacyControl}`);
  }
}
for (const required of ['workspace-layout-toggle', 'workspace-layout-menu', 'data-workspace-layout="video-notes"', 'data-workspace-layout="video-piano"', 'data-workspace-layout="notes-piano"']) {
  if (!lessonWindowMarkup.includes(required)) errors.push(`classroom/lesson.html: missing workspace layout preset UI: ${required}`);
}
const visiblePresetIds = [...lessonWindowMarkup.matchAll(/data-workspace-layout="([^"]+)"/g)].map(match => match[1]);
if (visiblePresetIds.join(',') !== 'video,notes-piano,materials,video-resource,video-notes,video-piano') errors.push('classroom/lesson.html: missing practical preset menu');
const workspaceLayoutSource=fs.readFileSync(path.join(CLASSROOM,'assets','js','core','workspace-layout.js'),'utf8');
for (const required of ['applyWorkspacePreset','WORKSPACE_LAYOUTS','container.dataset.layout=layout','meetingGrid.hidden=false','Object.hasOwn']) {
  if(!workspaceLayoutSource.includes(required)) errors.push('workspace-layout.js: missing preset contract: '+required);
}
for (const required of ['setWorkspaceLayout', 'lesson-workspace-layout', 'broadcastLayout']) {
  if (!nativeRoomSource.includes(required)) errors.push(`classroom/assets/js/lesson-native-room.js: missing workspace layout behavior: ${required}`);
}
if (!nativeRoomSource.includes('[ "teacher", "student" ]') && 
    !nativeRoomSource.includes('["teacher", "student"].includes(state.roomData?.role)') ||
    !nativeRoomSource.includes('Boolean(state.studioTools)')) {
  errors.push('classroom/assets/js/lesson-native-room.js: both participants must be able to change local layouts while the meeting is connected, even if Realtime drops');
}
if (!nativeRoomSource.includes('lesson-workspace-sync-status')) {
  errors.push('classroom/assets/js/lesson-native-room.js: toolbar must react to Realtime connection changes');
}
for (const required of [
  'function getRoleDashboardPath(role)',
  'if (role === "teacher") return "./teacher-dashboard.html"',
  'if (role === "student") return "./dashboard.html"',
  'await lessonInitializationPromise',
  'window.location.assign(destination)'
]) {
  if (!nativeRoomSource.includes(required)) errors.push(`classroom/assets/js/lesson-native-room.js: missing role-safe lesson return routing: ${required}`);
}
for (const id of ['lessonHomeLink', 'lessonExitLink']) {
  const linkMarkup = lessonWindowMarkup.match(new RegExp(`<a[^>]*id="${id}"[^>]*>`))?.[0] || '';
  if (!linkMarkup.includes('href="#role-pending"') || !linkMarkup.includes('aria-disabled="true"')) {
    errors.push(`classroom/lesson.html: #${id} must wait for the verified role instead of routing to the public homepage`);
  }
}
const lessonStudioToolsForLayouts = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-studio-tools.js'), 'utf8');
for (const required of ['workspace-layout', 'layoutUpdatedAt', 'role: state.role', 'WORKSPACE_MODE_LAYOUTS', 'isRealtimeConnected()', 'lesson-workspace-sync-status']) {
  if (!lessonStudioToolsForLayouts.includes(required)) errors.push(`classroom/assets/js/lesson-studio-tools.js: missing teacher layout synchronization or connection health: ${required}`);
}
for (const required of [
  '"pdf-open"', '"pdf-page"', '"pdf-stroke"', '"piano-note-on"', '"piano-note-off"',
  '"resource-link"', '"youtube-playback"', 'presenceState?.()', 'layoutUpdatedAt'
]) {
  if (!lessonStudioToolsForLayouts.includes(required)) errors.push(`classroom/assets/js/lesson-studio-tools.js: missing student collaboration event or late-join state: ${required}`);
}
const workspaceGeometry=fs.readFileSync(path.join(CLASSROOM,'assets','css','workspace-layout.css'),'utf8');
for(const required of ['#workspace-content','#meeting-grid','#lesson-studio-workspace','#lesson-tools-toolbar','grid-template-rows:minmax(0,1fr) auto','[hidden]','overflow:auto']) {
  if(!workspaceGeometry.includes(required)) errors.push('workspace-layout.css: missing isolated grid geometry: '+required);
}
if(!lessonWindowMarkup.includes('id="workspace-content"')||!lessonWindowMarkup.includes('workspace-layout.css')) errors.push('classroom/lesson.html: missing isolated workspace container or styles');
if (!nativeRoomSource.includes('tileRole === "teacher" ? "is-teacher" : "is-student"')) {
  errors.push('classroom/assets/js/lesson-native-room.js: camera tiles must keep stable teacher/student positions');
}
if (!workspaceLayoutSource.includes('meetingGrid.hidden=false;') ||
    !workspaceLayoutSource.includes('container.dataset.videoVisible="true";')) {
  errors.push('classroom/assets/js/lesson-native-room.js: teacher/student cameras must remain visible in every workspace preset');
}
for (const required of [
  '.lesson-toolbar-tool{',
  'flex-direction:column',
  '.lesson-toolbar-tool .tool-icon{font-size:17px;line-height:1}',
  '.lesson-tools-toolbar .workspace-layout-toggle{',
  'background:rgba(185,154,114,.14)!important',
  'border:1px solid rgba(185,154,114,.38)!important'
]) {
  if (!lessonRoomStyles.includes(required)) errors.push(`lesson-native-room.css: missing original labeled tool icon style or matching OPPSETT fill: ${required}`);
}
for (const required of [
  'aria-label="Velg oppsett"',
  'aria-label="Video"',
  'aria-label="Piano"',
  'aria-label="Noter"',
  'aria-label="Videoressurs"'
]) {
  if (!lessonWindowMarkup.includes(required)) errors.push(`classroom/lesson.html: missing labeled tool icon markup: ${required}`);
}
for (const [ariaLabel, visibleLabel] of [
  ['Video', 'VIDEO'],
  ['Piano', 'PIANO'],
  ['Noter', 'NOTER'],
  ['Videoressurs', 'VIDEORESSURS']
]) {
  const buttonMarkup = lessonWindowMarkup.match(
    new RegExp(`<button\\b(?=[^>]*aria-label="${ariaLabel}")[^>]*>[\\s\\S]*?<\\/button>`)
  )?.[0] || '';
  if (!buttonMarkup.includes('<span class="tool-icon" aria-hidden="true"><svg viewBox=') ||
      !buttonMarkup.includes(`<span>${visibleLabel}</span>`)) {
    errors.push(`classroom/lesson.html: ${visibleLabel} must have a labeled SVG tool icon`);
  }
}

const lessonHtml = fs.readFileSync(path.join(CLASSROOM, 'lesson.html'), 'utf8');
const pianoToolsSource = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-studio-tools.js'), 'utf8');
const pianoStylesSource = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'lesson-studio-tools.css'), 'utf8');
if (!lessonHtml.includes('id="workspace-splitter"') || !lessonHtml.includes('role="separator"')) {
  errors.push('classroom/lesson.html: missing accessible draggable workspace splitter');
}
const nativeRoomForSplitter = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-native-room.js'), 'utf8');
if (!nativeRoomForSplitter.includes('initializeWorkspaceSplitter') || !nativeRoomForSplitter.includes('aria-valuenow')) {
  errors.push('classroom/assets/js/lesson-native-room.js: missing keyboard-accessible workspace splitter behavior');
}
if (!pianoStylesSource.includes('.workspace-splitter') || !pianoStylesSource.includes('inset:var(--workspace-video-height,48%) 0 0')) {
  errors.push('classroom/assets/css/lesson-studio-tools.css: missing responsive video/workspace splitter layout');
}
if (lessonHtml.includes('id="studio-piano-size"') || lessonHtml.includes('STØRRELSE')) {
  errors.push('classroom/lesson.html: obsolete duplicate piano size slider must be removed');
}
if (pianoToolsSource.includes('applyPianoSize') || pianoToolsSource.includes('--piano-keyboard-height')) {
  errors.push('classroom/assets/js/lesson-studio-tools.js: obsolete independent piano sizing logic must be removed');
}
for (const required of ['max-height:min(34vh,230px)', 'overflow-y:auto']) {
  if (!pianoStylesSource.includes(required)) {
    errors.push(`classroom/assets/css/lesson-studio-tools.css: missing responsive piano layout rule: ${required}`);
  }
}

if (!lessonEntrySource.includes('lesson-native-room.js')) {
  errors.push('classroom/lesson.html: canonical lesson route must load lesson-native-room.js');
}
if (lessonEntrySource.includes('assets/js/lesson-room.js')) {
  errors.push('classroom/lesson.html: legacy iframe room script must not be loaded on the canonical lesson route');
}
for (const id of ['meeting-grid', 'native-audio-host', 'native-mic-toggle', 'native-camera-toggle', 'native-leave', 'lesson-studio-workspace', 'studio-piano-keyboard', 'studio-annotation-canvas']) {
  if (!lessonEntrySource.includes(`id="${id}"`) && !lessonEntrySource.includes(`id='${id}'`)) {
    errors.push(`classroom/lesson.html: native room element is missing: #${id}`);
  }
}
const studioToolsSource = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-studio-tools.js'), 'utf8');
if (!studioToolsSource.includes('remoteVisualNotes: new Set()')) {
  errors.push('classroom/assets/js/lesson-studio-tools.js: remote piano note state must be initialized');
}
for (const required of ['.on("presence", { event: "sync" }', 'channel.track(', 'piano-state-request', 'clearRemoteUserState']) {
  if (!studioToolsSource.includes(required)) {
    errors.push(`classroom/assets/js/lesson-studio-tools.js: missing collaboration recovery behavior: ${required}`);
  }
}
// Exercise the shared resource resolver so common video links cannot regress to raw iframe URLs.
const youtubeShare = resolveResourceEmbed('https://youtu.be/dQw4w9WgXcQ?si=classroom');
if (youtubeShare.type !== 'youtube' || youtubeShare.videoId !== 'dQw4w9WgXcQ' || youtubeShare.embedUrl !== 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0&controls=1') {
  errors.push('classroom/assets/js/resource-embed.js: youtu.be links must resolve to the privacy-enhanced YouTube embed player');
}
const youtubeWatch = resolveResourceEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
if (youtubeWatch.type !== 'youtube' || !youtubeWatch.embedUrl.endsWith('&start=90')) {
  errors.push('classroom/assets/js/resource-embed.js: YouTube watch links must preserve the video start time');
}
const youtubeShort = resolveResourceEmbed('https://youtube.com/shorts/dQw4w9WgXcQ');
if (youtubeShort.type !== 'youtube' || !youtubeShort.embedUrl.includes('/embed/dQw4w9WgXcQ?')) {
  errors.push('classroom/assets/js/resource-embed.js: YouTube Shorts links must resolve to an embeddable player');
}
const genericResource = resolveResourceEmbed('https://example.com/practice');
if (genericResource.type !== 'website' || genericResource.embedUrl !== 'https://example.com/practice') {
  errors.push('classroom/assets/js/resource-embed.js: generic HTTPS resources must retain their original URL');
}
let rejectedInvalidYoutubeId = false;
try {
  resolveResourceEmbed('https://youtu.be/1234567890');
} catch {
  rejectedInvalidYoutubeId = true;
}
if (!rejectedInvalidYoutubeId) {
  errors.push('classroom/assets/js/resource-embed.js: malformed YouTube video IDs must show a helpful validation error');
}
let rejectedInsecureResource = false;
try {
  resolveResourceEmbed('http://example.com/practice');
} catch {
  rejectedInsecureResource = true;
}
if (!rejectedInsecureResource) {
  errors.push('classroom/assets/js/resource-embed.js: insecure HTTP resources must be rejected');
}


for (const required of ['new YT.Player(frame', 'enablejsapi', 'youtube-playback', 'youtube-state-request', 'player.playVideo()', 'player.pauseVideo()', 'player.seekTo(']) {
  if (!studioToolsSource.includes(required)) {
    errors.push(`classroom/assets/js/lesson-studio-tools.js: missing synchronized YouTube playback behavior: ${required}`);
  }
}

for (const required of ['note >= 21 && note <= 108', 'Array.from({ length: 88 }, (_, index) => 21 + index)', 'studio-piano-prev-octave', 'studio-piano-next-octave', 'studio-piano-octave', 'scrollToOctave', 'pointercancel', 'elementFromPoint']) {
  if (!studioToolsSource.includes(required)) {
    errors.push(`classroom/assets/js/lesson-studio-tools.js: missing full piano octave navigation behavior: ${required}`);
  }
}

const hasMixedPianoAudio =
  nativeRoomSource.includes('if (state.audioMode === "mixed")') &&
  nativeRoomSource.includes('pianoOutput.connect(pianoSendGain)') &&
  nativeRoomSource.includes('pianoSendGain.connect(mixDestination)');
const hasSeparateRealtimePiano =
  nativeRoomSource.includes('pianoDestination: state.audioMode === "separate" ? state.pianoMonitorGain : state.pianoOutput') &&
  nativeRoomSource.includes('remotePianoDestination: state.remotePianoGain') &&
  studioToolsSource.includes('state.audioMode = audioMode === "separate" ? "separate" : "mixed"') &&
  studioToolsSource.includes('SampleLoader(state.audioContext)') &&
  studioToolsSource.includes('state.remotePianoInstrument = SplendidGrandPiano') &&
  nativeRoomSource.includes('prejoin-audio-mode') &&
  nativeRoomSource.includes('updateProfessionalAudioDiagnostics') &&
  studioToolsSource.includes('state.remotePianoAudioViaMeeting = counterpart') &&
  studioToolsSource.includes('counterpart.audioMode !== "separate"') &&
  studioToolsSource.includes('piano-latency-ping') &&
  studioToolsSource.includes('piano-latency-pong');
if (!hasMixedPianoAudio || !hasSeparateRealtimePiano) {
  errors.push('classroom/assets/js/lesson-native-room.js: mixed fallback and separate Realtime piano prototype must both remain available');
}
const roomTokenPath = path.join(ROOT, 'supabase', 'functions', 'create-lesson-room-token', 'index.ts');
if (fs.existsSync(roomTokenPath)) {
  const roomTokenSource = fs.readFileSync(roomTokenPath, 'utf8');
  if (!roomTokenSource.includes('`lesson-${lesson.id}`')) {
    errors.push('create-lesson-room-token: teacher and student must receive the same room name for a scheduled lesson');
  }
}

const migrationDirectory = path.join(ROOT, 'supabase', 'migrations');
const presenceMigrationPath = walk(migrationDirectory).find(file => file.endsWith('_enable_lesson_workspace_presence.sql'));
if (!presenceMigrationPath) {
  errors.push('supabase/migrations: lesson workspace Presence migration is missing');
} else {
  const presenceMigrationSource = fs.readFileSync(presenceMigrationPath, 'utf8');
  const policyCount = presenceMigrationSource.split("extension in ('broadcast', 'presence')").length - 1;
  if (policyCount < 2) {
    errors.push('supabase/migrations: Presence must be authorized for both SELECT and INSERT');
  }
}

// Piano resize must use a real full-width grid split with the handle directly attached to the piano panel.
const nativeRoomCss = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'lesson-native-room.css'), 'utf8');
const nativeRoomJs = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'lesson-native-room.js'), 'utf8');
for (const required of ['grid-template-rows:minmax(120px,1fr) 14px var(--workspace-piano-height,270px) 66px', 'grid-row:3!important', 'grid-row:2!important', 'width:100%!important;height:auto!important']) {
  if (!nativeRoomCss.includes(required)) errors.push(`lesson-native-room.css: missing full-width grid piano resize layout: ${required}`);
}
for (const required of ['surface.style.setProperty("--workspace-piano-height"', 'bounds.bottom - toolbarHeight() - panelTop']) {
  if (!nativeRoomJs.includes(required)) errors.push(`lesson-native-room.js: missing safe splitter sizing or preset-mode visibility behavior: ${required}`);
}
if (!nativeRoomJs.includes('return setWorkspaceLayout(layout, announce);')) {
  errors.push('lesson-native-room.js: tool buttons must preserve the shared preset grid instead of switching to legacy single-panel modes');
}


if (!lessonHtml.includes("studio-upload-pdf-button") || !lessonHtml.includes("studio-material-select")) errors.push("lesson.html: missing student PDF library controls");
if (!pianoToolsSource.includes("uploadPdfToStudentLibrary") || !pianoToolsSource.includes("classroom_material_assignments") || !pianoToolsSource.includes("materials-refresh")) errors.push("lesson-studio-tools.js: missing student-specific PDF upload and assignment workflow");


// Count badges must show the exact database value (1, 9, 10), never zero-pad it.
const countDisplayFiles = [
  'assets/js/student-roster.js',
  'assets/js/student-message-count.js',
  'assets/js/teacher-student-count.js',
  'assets/js/teacher-message-count.js',
  'assets/js/student-dashboard-notifications.js',
  'assets/js/student-messages-live.js',
  'assets/js/teacher-messages-live.js',
  'assets/js/teacher-calendar-live.js',
  'assets/js/student-calendar-live.js',
  'assets/js/teacher-packages-live.js',
  'assets/js/teacher-dashboard-live.js'
];
for (const relative of countDisplayFiles) {
  const file = path.join(CLASSROOM, relative);
  if (!fs.existsSync(file)) {
    errors.push(`classroom/${relative}: count display module is missing`);
    continue;
  }
  const source = fs.readFileSync(file, 'utf8');
  const paddedCountLine = source.split('\n').find(line =>
    line.includes('.padStart') && /(?:Count|count|unread|upcoming|students\.length|weekLessons\.length|activePackages|endingPackages|activePaid)/.test(line)
  );
  if (paddedCountLine) {
    errors.push(`classroom/${relative}: database-backed counts must not be zero-padded`);
  }
}

// Every relative JS import must resolve to a tracked local module.
for (const file of jsFiles) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1];
    if (/\/core\/supabase-client\.js[?#]/.test(specifier)) {
      errors.push(`${path.relative(ROOT, file)}: use the canonical Supabase client import without a query or fragment`);
    }
    if (!specifier.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), specifier.split(/[?#]/)[0]);
    if (!fs.existsSync(target)) {
      errors.push(`${path.relative(ROOT, file)}: unresolved local JavaScript import: ${specifier}`);
    }
  }
}

// Keep the foreign-key performance fixes represented in version control.
const fkIndexMigration = path.join(migrationDirectory, '20261211155258_add_missing_foreign_key_indexes.sql');
if (!fs.existsSync(fkIndexMigration)) {
  errors.push('supabase/migrations: missing foreign-key index migration');
} else {
  const source = fs.readFileSync(fkIndexMigration, 'utf8');
  const requiredIndexes = [
    'classroom_materials (reviewed_by)',
    'classroom_materials (uploaded_by)',
    'classroom_messages (sender_user_id)',
    'classroom_messages (student_profile_id)',
    'lesson_history (actor_user_id)',
    'lesson_history (student_profile_id)',
    'lesson_package_ledger (created_by)',
    'lesson_packages (created_by)',
    'lesson_packages (student_profile_id)',
    'lessons (cancelled_by)',
    'lessons (created_by)',
    'student_notifications (lesson_id)'
  ];
  for (const required of requiredIndexes) {
    if (!source.includes(required)) errors.push(`foreign-key index migration: missing index for ${required}`);
  }
}


/* Public student administration must not expose internal demo/Supabase implementation notes. */
const publicStudentRosterMarkup = fs.readFileSync(path.join(CLASSROOM, 'teacher-students.html'), 'utf8');
const publicStudentRosterStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'teacher-students.css'), 'utf8');
if (publicStudentRosterMarkup.includes('students-demo-note') ||
    /Elevlisten viser aktive kontoer som er knyttet til dette studioet|Undervisningsfag, pakker og timehistorikk blir synlige/.test(publicStudentRosterMarkup)) {
  errors.push('teacher-students.html: remove internal demo and unfinished-module explanation from the public student page');
}
if (publicStudentRosterStyles.includes('.students-demo-note')) {
  errors.push('teacher-students.css: remove unused internal demo-note styles');
}

/* Keep the student invite CTA aligned with the shared teacher-studio button system. */
const studentRosterMarkup = fs.readFileSync(path.join(CLASSROOM, 'teacher-students.html'), 'utf8');
const studentInviteStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'student-invitations.css'), 'utf8');
if (!studentRosterMarkup.includes('<button class="teacher-primary-button" type="button" id="openStudentInvite">')) {
  errors.push('teacher-students.html: Invite student action must use the shared teacher-primary-button');
}
if (!studentInviteStyles.includes('.students-welcome-actions .teacher-primary-button') ||
    studentInviteStyles.includes('.students-welcome-actions .teacher-secondary-button')) {
  errors.push('student-invitations.css: Invite student CTA must not use the custom pill/secondary button styling');
}

/* Dashboard route, button-label and reduced-motion regression checks. */
const teacherNavigationPages = [
  'teacher-dashboard.html',
  'teacher-calendar.html',
  'teacher-materials.html',
  'teacher-messages.html',
  'teacher-packages.html',
  'teacher-settings.html',
  'teacher-students.html',
  'teacher-subscription.html'
];
for (const page of teacherNavigationPages) {
  const source = fs.readFileSync(path.join(CLASSROOM, page), 'utf8');
  if (source.includes('Згорнути меню') || source.includes('Розгорнути меню')) {
    errors.push(`classroom/${page}: Norwegian teacher navigation must not contain Ukrainian sidebar labels`);
  }
  if (!source.includes('Skjul meny') || !source.includes('Vis meny')) {
    errors.push(`classroom/${page}: missing Norwegian collapsed/expanded sidebar labels`);
  }
  const materialLinkIndex = source.indexOf('href="./teacher-materials.html"');
  const materialLinkStart = materialLinkIndex >= 0 ? source.lastIndexOf('<a', materialLinkIndex) : -1;
  const materialLinkEnd = materialLinkIndex >= 0 ? source.indexOf('</a>', materialLinkIndex) : -1;
  const materialLink = materialLinkStart >= 0 && materialLinkEnd >= 0
    ? source.slice(materialLinkStart, materialLinkEnd + 4)
    : '';
  const materialIconHasBookDetails =
    materialLink.includes('<path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20') &&
    materialLink.includes('<path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8m-8 4h7">');
  if (!materialIconHasBookDetails) {
    errors.push(`classroom/${page}: Materiell must use the complete, consistent book icon`);
  }
  const messagesLinkIndex = source.indexOf('href="./teacher-messages.html"');
  const messagesLinkStart = messagesLinkIndex >= 0 ? source.lastIndexOf('<a', messagesLinkIndex) : -1;
  const messagesLinkEnd = messagesLinkIndex >= 0 ? source.indexOf('</a>', messagesLinkIndex) : -1;
  const messagesLink = messagesLinkStart >= 0 && messagesLinkEnd >= 0
    ? source.slice(messagesLinkStart, messagesLinkEnd + 4)
    : '';
  if (!messagesLink.includes('<path d="M8 9h8M8 13h5">') ||
      !messagesLink.includes('id="teacherMessageNavCount" data-count-ready="false">…')) {
    errors.push(`classroom/${page}: Meldinger icon or loading-safe unread badge is inconsistent`);
  }
  const settingsLinkIndex = source.indexOf('href="./teacher-settings.html"');
  const settingsLinkStart = settingsLinkIndex >= 0 ? source.lastIndexOf('<a', settingsLinkIndex) : -1;
  const settingsLinkEnd = settingsLinkIndex >= 0 ? source.indexOf('</a>', settingsLinkIndex) : -1;
  const settingsLink = settingsLinkStart >= 0 && settingsLinkEnd >= 0
    ? source.slice(settingsLinkStart, settingsLinkEnd + 4)
    : '';
  if (!settingsLink.includes('<circle cx="12" cy="12" r="3">') ||
      settingsLink.includes('transform="translate(-1 -1) scale(1.08)"')) {
    errors.push(`classroom/${page}: Innstillinger gear must remain centered without SVG translation`);
  }
  const logoutLinkIndex = source.indexOf('data-classroom-logout');
  const logoutLinkStart = logoutLinkIndex >= 0 ? source.lastIndexOf('<a', logoutLinkIndex) : -1;
  const logoutLinkEnd = logoutLinkIndex >= 0 ? source.indexOf('</a>', logoutLinkIndex) : -1;
  const logoutLink = logoutLinkStart >= 0 && logoutLinkEnd >= 0
    ? source.slice(logoutLinkStart, logoutLinkEnd + 4)
    : '';
  if (!logoutLink.includes('<path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6">')) {
    errors.push(`classroom/${page}: Logg ut must use the complete, consistent logout icon and handler`);
  }
}

const teacherDashboardMarkup = fs.readFileSync(path.join(CLASSROOM, 'teacher-dashboard.html'), 'utf8');
if (!teacherDashboardMarkup.includes('href="./teacher-students.html"')) {
  errors.push('classroom/teacher-dashboard.html: Students navigation must use the relative teacher-students route');
}
if (teacherDashboardMarkup.includes('href="/classroom/teacher-students.html"')) {
  errors.push('classroom/teacher-dashboard.html: remove the root-absolute Students route to preserve subpath-safe navigation');
}

const teacherDashboardStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'teacher-dashboard.css'), 'utf8');
if (!teacherDashboardStyles.includes('.teacher-calendar-nav{display:grid;place-items:center;')) {
  errors.push('teacher-dashboard.css: teacher calendar arrow buttons must center their icon glyphs');
}
const teacherCalendarStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'teacher-calendar.css'), 'utf8');
if (teacherCalendarStyles.includes(':root[data-theme="dark"] :root[data-theme="dark"] .calendar-event')) {
  errors.push('teacher-calendar.css: duplicated :root selector makes the dark-mode calendar event rule unreachable');
}
for (const required of [
  '.calendar-month-control>button{display:grid;place-items:center;',
  '.date-picker-header button{display:grid;place-items:center;',
  '.lesson-modal-close{position:absolute;top:12px;right:14px;display:grid;place-items:center;'
]) {
  if (!teacherCalendarStyles.includes(required)) errors.push(`teacher-calendar.css: missing centered calendar control style: ${required}`);
}
if (!teacherCalendarStyles.includes(':root[data-theme="dark"] .calendar-event{')) {
  errors.push('teacher-calendar.css: dark-mode calendar events need a reachable theme selector');
}

const studentCalendarStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'student-calendar.css'), 'utf8');
const reducedMotionRule = studentCalendarStyles.match(/@media\s*\(prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([^}]+)\}/)?.[1] || '';
for (const selector of ['.student-calendar-panel', '.student-calendar-note', '.student-reschedule-dialog', '.student-reschedule-card']) {
  if (!reducedMotionRule.includes(selector)) {
    errors.push(`student-calendar.css: reduced-motion rule must disable the ${selector} animation`);
  }
}

const teacherStatIcons = [...teacherDashboardMarkup.matchAll(/<span class="stat-icon" aria-hidden="true">([\s\S]*?)<\/span>/g)].map(match => match[1]);
if (teacherStatIcons.length !== 4 || teacherStatIcons.some(icon => !icon.includes('<svg') || !icon.includes('fill="none"') || !icon.includes('stroke='))) {
  errors.push('teacher-dashboard.html: all four statistic icons must use unfilled monoline SVGs');
}
if (teacherDashboardMarkup.includes('class="teacher-stat-trend"')) {
  errors.push('teacher-dashboard.html: remove the redundant arrow from the active students statistic');
}
const teacherDashboardLive = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'teacher-dashboard-live.js'), 'utf8');
const teacherDashboardLayout = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'teacher-dashboard-layout.js'), 'utf8');
const studentDashboardScript = fs.readFileSync(path.join(CLASSROOM, 'dashboard.html'), 'utf8');
const studentCalendarLive = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'student-calendar-live.js'), 'utf8');
const studentNotificationScript = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'student-dashboard-notifications.js'), 'utf8');
const teacherDashboardScript = fs.readFileSync(path.join(CLASSROOM, 'teacher-dashboard.html'), 'utf8');
for (const required of ['teacherCalendarPrev', 'teacherCalendarNext', 'teacherCalendarToday', 'data-calendar-view']) {
  if (!teacherDashboardLive.includes(required)) errors.push(`teacher-dashboard-live.js: missing teacher calendar button behavior: ${required}`);
}
// Dashboard widgets are intentionally fixed; protect the current design rather than the removed editor.
if (!teacherDashboardLayout.includes('initialOrder') || !teacherDashboardLayout.includes('placeWidget') ||
    /addButton\.addEventListener|draggable\s*=\s*true/.test(teacherDashboardLayout)) {
  errors.push('teacher-dashboard-layout.js: preserve the fixed widget order without drag or add controls');
}
const sharedAccountMenu = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'account-menu.js'), 'utf8');
if (!teacherDashboardScript.includes('data-account-menu') ||
    !teacherDashboardScript.includes('account-menu-trigger') ||
    !teacherDashboardScript.includes('account-menu-dropdown') ||
    !teacherDashboardScript.includes('/account-menu.js') ||
    !sharedAccountMenu.includes('trigger.addEventListener("click"') ||
    !sharedAccountMenu.includes('menu.hidden = !open') ||
    !sharedAccountMenu.includes('trigger.setAttribute("aria-expanded"')) {
  errors.push('teacher-dashboard.html: teacher profile menu must have a working shared toggle');
}
if (!teacherDashboardScript.includes('teacherMobileMenu') || !teacherDashboardScript.includes("menuButton?.addEventListener('click'")) {
  errors.push('teacher-dashboard.html: teacher mobile navigation button must open and close the sidebar');
}
if (!fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'preferences.js'), 'utf8').includes("button.addEventListener('click'")) {
  errors.push('preferences.js: teacher theme buttons must have click handlers');
}
for (const required of ['studentCalendarPrev', 'studentCalendarNext', 'studentCalendarToday', 'data-student-view']) {
  if (!studentCalendarLive.includes(required)) errors.push(`student-calendar-live.js: missing student calendar button behavior: ${required}`);
}
for (const required of ['profileMenuButton', 'menuButton?.addEventListener', 'mobileMenu']) {
  if (!studentDashboardScript.includes(required)) {
    errors.push(`dashboard.html: missing student dashboard button behavior: ${required}`);
  }
}
if (!studentCalendarLive.includes('#studentNotificationsMarkAllRead') ||
    !studentCalendarLive.includes('addEventListener("click", markAllStudentNotificationsRead)') ||
    !studentDashboardScript.includes('id="studentNotificationsMarkAllRead"')) {
  errors.push('student dashboard: mark-all-read button must be connected to its calendar notification handler');
}
if (!studentNotificationScript.includes('action.addEventListener("click"') ||
    !studentNotificationScript.includes('markRead(item.id, action)')) {
  errors.push('student-dashboard-notifications.js: per-notification read buttons must have click handlers');
}

const teacherStudentStyles = fs.readFileSync(path.join(CLASSROOM, 'assets', 'css', 'teacher-students.css'), 'utf8');
const studentModalKeyframes = [...teacherStudentStyles.matchAll(/@keyframes\s+student-modal-in\b/g)].length;
if (studentModalKeyframes !== 1) {
  errors.push(`teacher-students.css: expected one active student-modal-in keyframe definition, found ${studentModalKeyframes}`);
}

/* Transactional email notifications for classroom messages. */
const emailWorkerPath = path.join(ROOT, 'supabase', 'functions', 'send-classroom-message-emails', 'index.ts');
const emailMigrationPath = path.join(ROOT, 'supabase', 'migrations', '20261213155627_add_classroom_message_email_notifications.sql');
const emailDispatchMigrationPath = path.join(ROOT, 'supabase', 'migrations', '20261213160059_use_vault_token_for_classroom_email_dispatch.sql');
const emailWorker = fs.existsSync(emailWorkerPath) ? fs.readFileSync(emailWorkerPath, 'utf8') : '';
const emailMigration = fs.existsSync(emailMigrationPath) ? fs.readFileSync(emailMigrationPath, 'utf8') : '';
const emailDispatchMigration = fs.existsSync(emailDispatchMigrationPath) ? fs.readFileSync(emailDispatchMigrationPath, 'utf8') : '';
const studentMessagesLive = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'student-messages-live.js'), 'utf8');
const teacherMessagesLive = fs.readFileSync(path.join(CLASSROOM, 'assets', 'js', 'teacher-messages-live.js'), 'utf8');
for (const required of [
  'classroom_message_email_outbox',
  'classroom_messages_enqueue_email_notifications',
  'after insert on public.classroom_messages',
  "member.role in ('owner', 'teacher')",
  'public.claim_classroom_message_email_outbox',
  'vault.decrypted_secrets'
]) {
  if (!emailMigration.toLowerCase().replace(/,\s*/g, ", ").includes(required.toLowerCase().replace(/,\s*/g, ", "))) {
    errors.push(`classroom email migration: missing secure outbox/recipient dispatch behavior: ${required}`);
  }
}
for (const required of [
  'x-classroom-email-hook-secret',
  'verify_classroom_message_email_hook_secret',
  'claim_classroom_message_email_outbox',
  'RESEND_API_KEY',
  'RESEND_FROM_EMAIL',
  'APP_BASE_URL',
  'Idempotency-Key',
  'text: email.text',
  'white-space:pre-wrap',
  'student-messages.html',
  'teacher-messages.html?student='
]) {
  if (!emailWorker.includes(required)) errors.push(`send-classroom-message-emails: missing secure/full-message email behavior: ${required}`);
}
if (emailWorker.includes('Authorization")') || emailWorker.includes('student_profiles.email')) {
  errors.push('send-classroom-message-emails: do not trust browser-provided recipient identity or require a public API key when using the Vault hook token');
}
if (!emailDispatchMigration.includes('x-classroom-email-hook-secret') ||
    emailDispatchMigration.includes('classroom_message_email_anon_key')) {
  errors.push('classroom email dispatch migration: invoke the worker using only the private Vault hook token');
}

const emailConsolidationPath = path.join(ROOT, 'supabase', 'migrations', '20261213160636_consolidate_classroom_message_email_notifications.sql');
const emailConsolidation = fs.existsSync(emailConsolidationPath) ? fs.readFileSync(emailConsolidationPath, 'utf8') : '';
for (const required of [
  'drop trigger if exists classroom_messages_enqueue_email',
  'drop table if exists public.classroom_message_email_outbox',
  'student_member.invited_by',
  'assigned_staff.user_id = v_student_invited_by',
  'classroom-message-email-dispatch'
]) {
  if (!emailConsolidation.includes(required)) {
    errors.push(`classroom email consolidation migration: missing duplicate prevention or assigned-teacher routing: ${required}`);
  }
}
if (fs.existsSync(path.join(ROOT, 'supabase', 'functions', 'send-classroom-message-email', 'index.ts'))) {
  errors.push('supabase/functions: remove the superseded singular classroom email endpoint source; use send-classroom-message-emails only');
}
if (!emailWorker.includes('Idempotency-Key') ||
    !emailWorker.includes('message_body') ||
    !emailWorker.includes('white-space:pre-wrap')) {
  errors.push('send-classroom-message-emails: preserve full message body and provider idempotency');
}
if (!emailConsolidation.includes('(v_student_invited_by is null or staff.user_id = v_student_invited_by)')) {
  errors.push('classroom email consolidation migration: student messages must notify the assigned active teacher first');
}
if (!studentMessagesLive.includes('.from("classroom_messages").insert') ||
    !teacherMessagesLive.includes('.from("classroom_messages").insert')) {
  errors.push('classroom messages: both student and teacher must continue writing to the same database message table');
}

// Security regression checks: use the actual applied migration versions.
const lessonHardening = fs.readFileSync(path.join(migrationDirectory, '20261215163525_harden_lesson_insert_and_column_privileges.sql'), 'utf8').toLowerCase();
for (const required of ["status = 'scheduled'", 'new_lesson_must_be_scheduled', 'lessons_legacy_teacher_note_empty', 'grant update (read_at) on public.classroom_messages', 'revoke truncate, references, trigger']) {
  if (!lessonHardening.includes(required)) errors.push('lesson security migration: missing ' + required);
}
const lookupHardening = fs.readFileSync(path.join(migrationDirectory, '20261215163559_rate_limit_student_invitation_lookup.sql'), 'utf8').toLowerCase();
const lookupEdge = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'get-student-invitation-details', 'index.ts'), 'utf8');
for (const required of ['enable row level security', 'limits.request_count < 600', 'limits.request_count < 30', 'pt429', 'to service_role']) {
  if (!lookupHardening.includes(required)) errors.push('invitation lookup migration: missing ' + required);
}
if (!lookupEdge.includes('PT429') || !lookupEdge.includes('Retry-After')) errors.push('invitation lookup edge: missing 429 response');

if (errors.length) {
  console.error(errors.map(error => `✗ ${error}`).join('\n'));
  process.exit(1);
}

console.log(`✓ Classroom HTML: ${summary.html} pages, unique markup IDs`);
console.log(`✓ Inline JavaScript syntax: ${summary.inlineScripts} blocks`);
console.log(`✓ External JavaScript syntax: ${summary.javascript} files`);
console.log(`✓ Project CSS structure: ${summary.css} files`);
console.log(`✓ Local HTML/CSS/JS/image references: ${summary.localReferences} checked`);
