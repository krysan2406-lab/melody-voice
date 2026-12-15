
import { test, expect } from "@playwright/test";

// Real production HTML/CSS/preset/menu code; mock only conference/auth startup.
// No camera, credentials, network or Supabase data needed to test geometry.
test("all seven room presets switch and occupy distinct grid areas", async ({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/classroom/lesson.html");
  await page.evaluate(async()=>{
    const {applyWorkspacePreset,bindWorkspaceLayoutMenu}=await import("/classroom/assets/js/core/workspace-layout.js");
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=true;
    document.getElementById("native-call-controls").hidden=false;
    const meeting=document.getElementById("meeting-grid");
    for(const role of ["teacher","student"]){
      const tile=document.createElement("div");tile.className="native-video-tile is-"+role;
      const video=document.createElement("video");tile.append(video);meeting.append(tile);
    }
    const keys=document.getElementById("studio-piano-keys");
    for(let i=0;i<52;i++){const key=document.createElement("button");key.type="button";key.className="studio-piano-key studio-piano-key-white";keys.append(key);}
    const library=document.getElementById("studio-material-library-list");
    for(let i=0;i<4;i++){const item=document.createElement("button");item.className="studio-material-item";item.textContent="Example material "+i;library.append(item);}
    document.getElementById("studio-material-library-empty").hidden=true;
    const toggle=document.getElementById("workspace-layout-toggle");toggle.disabled=false;toggle.setAttribute("aria-disabled","false");
    bindWorkspaceLayoutMenu({canChange:()=>true,onChange:layout=>applyWorkspacePreset(layout)});
    applyWorkspacePreset("notes");
  });
  const toggle=page.locator("#workspace-layout-toggle");
  const menu=page.locator("#workspace-layout-menu");
  const expected={video:[],notes:["score"],piano:["piano"],materials:["link"],"video-notes":["score","link"],"video-piano":["piano","link"],"notes-piano":["score","piano"]};
  const overlap=(a,b)=>a&&b&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1;
  for(const id of ["video","notes","piano","notes-piano","materials","video-notes","video-piano","notes","materials","piano","video"]){
    await toggle.click();
    await expect(menu).toBeVisible();
    await menu.locator('[data-workspace-layout="'+id+'"]').click();
    await expect(menu).toBeHidden();
    await expect(page.locator("#jitsi-container")).toHaveAttribute("data-layout",id);
    await expect(menu.locator('[data-workspace-layout="'+id+'"]')).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#meeting-grid")).toBeVisible();
    if(["video-notes","video-piano","materials"].includes(id)){
      const resource=page.locator("#studio-link-panel");
      const library=resource.locator(".studio-material-library");
      await expect(resource.locator("#studio-link-url")).toBeVisible();
      await expect(resource.locator("details")).toHaveCount(0);
      if(id==="materials")await expect(library).toBeVisible();
      else{
        await expect(library).toBeHidden();
        expect(await library.evaluate(el=>({hidden:el.hidden,inert:el.inert,rects:el.getClientRects().length}))).toEqual({hidden:true,inert:true,rects:0});
        await expect(resource.locator("#studio-link-empty")).toBeVisible();
      }
    }
    for(const tool of ["score","piano","link"]){
      const panel=page.locator("#studio-"+tool+"-panel");
      if(expected[id].includes(tool)){
        await expect(panel,id+" "+tool).toBeVisible();
        expect(await panel.evaluate(el=>el.inert)).toBe(false);
      }else{
        await expect(panel,id+" "+tool+" must be absent").toBeHidden();
        expect(await panel.evaluate(el=>({display:getComputedStyle(el).display,rects:el.getClientRects().length,inert:el.inert}))).toEqual({display:"none",rects:0,inert:true});
      }
    }
    const camera=await page.locator("#meeting-grid").boundingBox();
    const toolbar=await page.locator("#lesson-tools-toolbar").boundingBox();
    const workspace=await page.locator("#workspace-content").boundingBox();
    expect(camera.width).toBeGreaterThan(100);
    expect(camera.height).toBeGreaterThan(90);
    expect(overlap(workspace,toolbar),id+": toolbar overlaps workspace").toBeFalsy();
    const boxes=await Promise.all(expected[id].map(tool=>page.locator("#studio-"+tool+"-panel").boundingBox()));
    for(const box of boxes){
      expect(box.width).toBeGreaterThan(100);expect(box.height).toBeGreaterThan(100);
      expect(overlap(camera,box),id+": camera overlaps tool").toBeFalsy();
    }
    if(boxes.length===2)expect(overlap(boxes[0],boxes[1]),id+": tools overlap").toBeFalsy();
    if(id==="notes-piano"||id==="video-piano"){
      const leftTool=id==="notes-piano"?"score":"link";
      const score=boxes[expected[id].indexOf(leftTool)];
      const piano=boxes[expected[id].indexOf("piano")];
      const narrow=await page.evaluate(()=>matchMedia("(max-width:760px)").matches);
      if(narrow){
        expect(piano.y).toBeGreaterThanOrEqual(score.y+score.height-1);
      }else{
        expect(piano.x).toBeGreaterThanOrEqual(score.x+score.width-1);
        expect(Math.abs(piano.y-score.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(piano.height-score.height)).toBeLessThanOrEqual(1);
      }
      const frame=page.locator("#lesson-workspace-frame");
      await frame.evaluate(el=>el.classList.add("is-fullscreen"));
      try{
        const left=await page.locator("#studio-"+leftTool+"-panel").boundingBox();
        const right=await page.locator("#studio-piano-panel").boundingBox();
        expect(overlap(left,right),"fullscreen: panels overlap").toBeFalsy();
        if(narrow)expect(right.y).toBeGreaterThanOrEqual(left.y+left.height-1);
        else{
          expect(right.x).toBeGreaterThanOrEqual(left.x+left.width-1);
          expect(Math.abs(left.y-right.y)).toBeLessThanOrEqual(1);
        }
      }finally{
        await frame.evaluate(el=>el.classList.remove("is-fullscreen"));
      }
    }
  }
  await toggle.click();await expect(menu).toBeVisible();await page.keyboard.press("Escape");await expect(menu).toBeHidden();
});

test("score library opens saved notes directly without a separate Open action",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.goto("/classroom/lesson.html");
  await page.evaluate(async()=>{
    const {applyWorkspacePreset}=await import("/classroom/assets/js/core/workspace-layout.js");
    const {renderScoreLibrary,bindScoreLibrary}=await import("/classroom/assets/js/core/score-library.js");
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=true;
    applyWorkspacePreset("notes-piano");
    const items=[{id:"a",title:"Bach – Prelude"},{id:"b",title:"<img src=x onerror=alert(1)>"}];
    window.scoreOpenRequests=[];
    renderScoreLibrary(document,items);
    bindScoreLibrary(document,id=>{
      window.scoreOpenRequests.push(id);
      renderScoreLibrary(document,items,id);
      document.getElementById("studio-score-empty").hidden=true;
      document.getElementById("studio-pdf-page-shell").hidden=false;
      document.getElementById("studio-score-tool-bar").hidden=false;
    },(target,event,handler)=>target?.addEventListener(event,handler));
  });
  const library=page.locator("#studio-score-library-list");
  await expect(library.locator("img")).toHaveCount(0);
  await expect(library.locator("button")).toHaveCount(2);
  await expect(page.locator("#studio-score-tool-bar")).toBeHidden();
  await library.getByRole("button",{name:/Bach/}).click();
  expect(await page.evaluate(()=>window.scoreOpenRequests)).toEqual(["a"]);
  await expect(page.locator("#studio-score-empty")).toBeHidden();
  await expect(page.locator("#studio-score-tool-bar")).toBeVisible();
  await expect(page.locator("#studio-material-select")).toHaveValue("a");
  await page.locator("#studio-material-select").selectOption("b");
  expect(await page.evaluate(()=>window.scoreOpenRequests)).toEqual(["a","b"]);
  await expect(page.locator("#studio-material-select")).toHaveValue("b");
  await expect(page.locator("#studio-open-pdf")).toHaveCount(0);
  expect(await page.locator("#studio-score-panel").evaluate(el=>getComputedStyle(el).display)).toBe("grid");
  const controls=await page.locator(".studio-score-controls").boundingBox();
  const viewer=await page.locator("#studio-pdf-viewport").boundingBox();
  expect(viewer.y).toBeGreaterThanOrEqual(controls.y+controls.height-1);
  expect(viewer.height).toBeGreaterThan(80);
});
