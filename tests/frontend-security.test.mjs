import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { escapeHtml, safeExternalUrl } from "../classroom/assets/js/core/security.js";
import { normalizeResourceUrl, resolveResourceEmbed } from "../classroom/assets/js/resource-embed.js";
import { validateWorkspacePayload, createWorkspaceRateLimiter, createWorkspaceListeners } from "../classroom/assets/js/core/workspace-realtime.js";

test("HTML text and quoted attributes escape all five special characters", () => {
  assert.equal(escapeHtml("<>&\"'"), "&lt;&gt;&amp;&quot;&#39;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml("Åse & Олена"), "Åse &amp; Олена");
  assert.equal(escapeHtml(42), "42");
});
test("markup and attribute breakouts remain escaped text", () => {
  for (const input of ['<img src=x onerror=alert(1)>','"><svg onload=alert(1)>',"' onclick='alert(1)",'&lt;script&gt;']) {
    const output=escapeHtml(input);
    assert.ok(!/[<>"']/.test(output));
    assert.ok(output.includes("&"));
  }
});
test("external resource URL accepts only absolute credential-free HTTPS", () => {
  for (const input of ["javascript:alert(1)","JaVaScRiPt:alert(1)","data:text/html,<svg>","http://example.com","//example.com","/lesson.html","https://user:pass@example.com","https://user@example.com","https://","https:\\\\example.com","https://example.com/\n","https://example.com/\t",null,42,{}, "https://example.com/"+ "a".repeat(4096)]) assert.equal(safeExternalUrl(input),null,String(input));
  assert.equal(safeExternalUrl(" https://example.com/a?x=1&y=2 "), "https://example.com/a?x=1&y=2");
  assert.equal(safeExternalUrl("HTTPS://EXAMPLE.COM"), "https://example.com/");
});
test("resource embedding rejects unsafe schemes and keeps valid YouTube playback", () => {
  assert.throws(()=>normalizeResourceUrl("javascript:alert(1)"));
  assert.throws(()=>resolveResourceEmbed("data:text/html,test"));
  const result=resolveResourceEmbed("https://youtu.be/dQw4w9WgXcQ?t=30");
  assert.equal(result.type,"youtube");
  assert.equal(result.videoId,"dQw4w9WgXcQ");
  assert.equal(result.startSeconds,30);
  assert.equal(new URL(result.embedUrl).hostname,"www.youtube-nocookie.com");
  assert.equal(resolveResourceEmbed("https://example.com/notes").type,"website");
});
const localId="00000000-0000-4000-8000-000000000001",remoteId="00000000-0000-4000-8000-000000000002",lessonId="00000000-0000-4000-8000-000000000003";
const ctx={localId,remoteId,remoteRole:"student",lessonId};
test("Realtime resource links use the same URL security boundary",()=>{
  assert.equal(validateWorkspacePayload("resource-link",{userId:remoteId,url:"javascript:alert(1)"},ctx),false);
  assert.equal(validateWorkspacePayload("resource-link",{userId:remoteId,url:"https://example.com"},ctx),true);
  assert.equal(validateWorkspacePayload("resource-link",{userId:localId,url:"https://example.com"},ctx),false);
});
test("Realtime rejects invalid notes and unauthorized clear commands",()=>{
  assert.equal(validateWorkspacePayload("piano-note-on",{userId:remoteId,midi:60},ctx),true);
  assert.equal(validateWorkspacePayload("piano-note-on",{userId:remoteId,midi:Infinity},ctx),false);
  assert.equal(validateWorkspacePayload("pdf-clear-page",{userId:remoteId,materialId:lessonId,pageNumber:1},ctx),false);
});
test("Realtime rate limits reset without blocking normal piano releases",()=>{
  let now=0;const limiter=createWorkspaceRateLimiter(()=>now);
  for(let i=0;i<35;i++)assert.equal(limiter.allow("pdf-stroke-preview"),true);
  assert.equal(limiter.allow("pdf-stroke-preview"),false);
  assert.equal(limiter.allow("piano-note-off"),true);
  now=1001;assert.equal(limiter.allow("pdf-stroke-preview"),true);
  limiter.reset();assert.equal(limiter.allow("pdf-stroke-preview"),true);
});
test("workspace event listeners are removed on destroy",()=>{
  const target=new EventTarget();const listeners=createWorkspaceListeners();let count=0;
  listeners.on(target,"test",()=>count++);target.dispatchEvent(new Event("test"));listeners.destroy();target.dispatchEvent(new Event("test"));assert.equal(count,1);
});
test("both material libraries validate stored URLs before producing links",()=>{
  for(const name of ["teacher-materials-live","student-materials-live"]){
    const source=readFileSync(new URL("../classroom/assets/js/"+name+".js",import.meta.url),"utf8");
    assert.ok(source.includes("safeExternalUrl(item.external_url)"));
    assert.ok(!source.includes('href="${esc(item.external_url)}"'));
  }
});
test("Classroom CSP enforces safe style/font rules while staging script and network policy",()=>{
  const h=readFileSync(new URL("../_headers",import.meta.url),"utf8");
  assert.match(h,/^\/classroom\/\*/m);
  assert.match(h,/X-Content-Type-Options: nosniff/);
  assert.match(h,/X-Frame-Options: DENY/);
  const enforced=h.split("\n").filter(l=>l.includes("Content-Security-Policy:")&&!l.includes("Report-Only"));
  assert.equal(enforced.length,2);
  const classroomPolicy=enforced.find(l=>l.includes("style-src"));
  assert.ok(classroomPolicy);
  assert.match(classroomPolicy,/object-src 'none'; base-uri 'self'; frame-ancestors 'none'/);
  assert.match(classroomPolicy,/script-src-attr 'none'/);
  assert.match(classroomPolicy,/style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
  assert.match(classroomPolicy,/font-src 'self' https:\/\/fonts\.gstatic\.com data:/);
  assert.doesNotMatch(classroomPolicy,/script-src 'self'/);
  const report=h.split("\n").find(l=>l.includes("Content-Security-Policy-Report-Only:"));
  assert.ok(report);assert.match(report,/script-src-attr 'none'/);
  assert.doesNotMatch(report.match(/script-src [^;]+/)[0],/unsafe-inline|unsafe-eval|https:\s/);
  assert.match(report,/connect-src [^;]*wss:\/\/ljnxozzpbbrtwhthjsdi\.supabase\.co/);
});

test("both PDF readers disable PDF.js code evaluation and XFA rendering",()=>{
  for(const name of ["lesson-studio-tools","student-material-pdf"]){
    const source=readFileSync(new URL("../classroom/assets/js/"+name+".js",import.meta.url),"utf8");
    assert.match(source,/getDocument\(\{[^}]*isEvalSupported\s*:\s*false[^}]*enableXfa\s*:\s*false/);
  }
});
test("both Classroom routes enforce blocking inline event handler attributes",()=>{
  const h=readFileSync(new URL("../_headers",import.meta.url),"utf8");
  const policies=h.split("\n").filter(l=>l.includes("Content-Security-Policy:"));
  assert.equal(policies.length,2);
  for(const policy of policies) assert.match(policy,/script-src-attr 'none'/);
});
