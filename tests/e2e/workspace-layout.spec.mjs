
import { test, expect } from "@playwright/test";

// Real production HTML/CSS/preset/menu code; mock only conference/auth startup.
// No camera, credentials, network or Supabase data needed to test geometry.
test("six beta presets and two direct tools switch without overlap", async ({page})=>{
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
    for(const [mode,layout] of [["pdf","notes"],["piano","piano"]]){
      const button=document.querySelector('.lesson-toolbar-tool[data-room-mode="'+mode+'"]');
      button.disabled=false;button.setAttribute("aria-disabled","false");
      button.addEventListener("click",()=>applyWorkspacePreset(layout));
    }
    applyWorkspacePreset("video");
  });
  const toggle=page.locator("#workspace-layout-toggle");
  const menu=page.locator("#workspace-layout-menu");
  await expect(page.locator("#jitsi-container")).toHaveAttribute("data-layout","video");
  await expect(page.locator("#lesson-studio-workspace")).toBeHidden();
  await expect(menu.locator("[data-workspace-layout]")).toHaveCount(6);
  await expect(menu.locator('[data-workspace-layout="notes"],[data-workspace-layout="piano"]')).toHaveCount(0);
  const expected={video:[],notes:["score"],piano:["piano"],materials:["link"],"video-resource":["link"],"video-notes":["score","link"],"video-piano":["piano","link"],"notes-piano":["score","piano"]};
  const overlap=(a,b)=>a&&b&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1;
  for(const id of ["video","notes","piano","notes-piano","materials","video-resource","video-notes","video-piano","notes","materials","video-resource","piano","video"]){
    if(id==="notes"||id==="piano"){
      const direct=page.locator('.lesson-toolbar-tool[data-room-mode="'+(id==="notes"?"pdf":"piano")+'"]');
      await direct.click();
      await expect(direct).toHaveAttribute("aria-pressed","true");
    }else{
      await toggle.click();
      await expect(menu).toBeVisible();
      await menu.locator('[data-workspace-layout="'+id+'"]').click();
      await expect(menu.locator('[data-workspace-layout="'+id+'"]')).toHaveAttribute("aria-pressed","true");
    }
    await expect(menu).toBeHidden();
    await expect(page.locator("#jitsi-container")).toHaveAttribute("data-layout",id);
    await expect(page.locator("#meeting-grid")).toBeVisible();
    if(id==="materials"){
      const resource=page.locator("#studio-link-panel");
      const library=resource.locator(".studio-material-library");
      await expect(library).toBeVisible();
      await expect(library.locator(".studio-material-item")).toHaveCount(4);
      await expect(resource.locator("#studio-link-url")).toBeHidden();
      await expect(resource.locator("#studio-link-empty")).toBeHidden();
      await expect(resource).toHaveAttribute("data-resource-view","materials");
    }
    if(["video-resource","video-notes","video-piano"].includes(id)){
      const resource=page.locator("#studio-link-panel");
      const library=resource.locator(".studio-material-library");
      await expect(resource.locator("#studio-link-url")).toBeVisible();
      await expect(resource.locator("details")).toHaveCount(0);
      await expect(library).toBeHidden();
      expect(await library.evaluate(el=>({hidden:el.hidden,inert:el.inert,rects:el.getClientRects().length}))).toEqual({hidden:true,inert:true,rects:0});
      await expect(resource.locator("#studio-link-empty")).toBeVisible();
      await expect(resource).toHaveAttribute("data-resource-view","video");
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
    if(id!=="video"&&id!=="piano"){expect(camera.height).toBeLessThanOrEqual(150);expect(camera.width).toBeLessThanOrEqual(582);}
    expect(toolbar.height).toBeLessThanOrEqual(100);
    expect(overlap(workspace,toolbar),id+": toolbar overlaps workspace").toBeFalsy();
    const boxes=await Promise.all(expected[id].map(tool=>page.locator("#studio-"+tool+"-panel").boundingBox()));
    for(const box of boxes){
      expect(box.width).toBeGreaterThan(100);expect(box.height).toBeGreaterThan(100);
      expect(overlap(camera,box),id+": camera overlaps tool").toBeFalsy();
    }
    if(id==="piano"){
      const panel=page.locator("#studio-piano-panel");
      const instructions=await panel.locator(".studio-piano-instructions").boundingBox();
      const box=boxes[0];
      // The solo keyboard desk has no large unused region below its controls.
      expect(box.y+box.height-(instructions.y+instructions.height)).toBeLessThanOrEqual(30);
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

test("physical piano shortcuts follow octave, release held notes, and ignore text input",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.goto("/classroom/lesson.html");
  await page.evaluate(async()=>{
    const {applyWorkspacePreset}=await import("/classroom/assets/js/core/workspace-layout.js");
    const {bindPianoKeyboard}=await import("/classroom/assets/js/core/piano-keyboard.js");
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=true;
    applyWorkspacePreset("video-piano");
    const panel=document.getElementById("studio-piano-panel"),octave=document.getElementById("studio-piano-octave");
    octave.value="1";
    window.pianoEvents=[];
    window.pianoTest=bindPianoKeyboard({enabled:()=>!panel.hidden&&!panel.inert,octave:()=>Number(octave.value),onDown:midi=>window.pianoEvents.push(["on",midi]),onUp:midi=>window.pianoEvents.push(["off",midi])});
  });
  await page.locator("#studio-piano-audio").focus();
  await page.keyboard.press("a");
  await page.keyboard.down("w");
  await page.keyboard.down("d");
  await page.evaluate(()=>document.getElementById("studio-piano-octave").value="4");
  await page.keyboard.up("w");
  await page.keyboard.up("d");
  await page.keyboard.press("j");
  expect(await page.evaluate(()=>window.pianoEvents)).toEqual([["on",24],["off",24],["on",25],["on",28],["off",25],["off",28],["on",71],["off",71]]);
  await page.locator("#studio-link-url").focus();
  await page.keyboard.type("abc");
  await expect(page.locator("#studio-link-url")).toHaveValue("abc");
  expect(await page.evaluate(()=>window.pianoEvents.length)).toBe(8);
  await page.locator("#studio-piano-audio").focus();
  await page.keyboard.down("a");
  await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("a");
  expect(await page.evaluate(()=>window.pianoEvents.slice(-2))).toEqual([["on",60],["off",60]]);
  await page.evaluate(()=>{window.pianoTest.destroy();});
});
test("video player is fully contained below URL field in both combined presets",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.goto("/classroom/lesson.html");
  await page.evaluate(async()=>{
    const {applyWorkspacePreset}=await import("/classroom/assets/js/core/workspace-layout.js");
    window.applyTestPreset=applyWorkspacePreset;
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=true;
    document.getElementById("native-call-controls").hidden=false;
    document.getElementById("studio-link-empty").hidden=true;
    document.getElementById("studio-link-frame-wrap").hidden=false;
    document.getElementById("studio-link-status").textContent="YouTube er klar.";
    document.getElementById("studio-link-new-tab").disabled=false;
  });
  for(const preset of ["video-piano","video-notes"]){
    await page.evaluate(id=>window.applyTestPreset(id),preset);
    const sizes=await page.evaluate(()=>{
      const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
      return {panel:box("studio-link-panel"),form:box("studio-link-form"),wrap:box("studio-link-frame-wrap"),frame:box("studio-resource-frame"),status:box("studio-link-status"),scroll:document.getElementById("studio-link-panel").scrollTop};
    });
    expect(sizes.frame.w).toBeGreaterThan(100);
    expect(sizes.frame.h).toBeGreaterThan(80);
    expect(Math.abs(sizes.frame.w/sizes.frame.h-16/9)).toBeLessThan(.04);
    expect(sizes.wrap.y).toBeGreaterThanOrEqual(sizes.form.bottom-1);
    expect(sizes.frame.y).toBeGreaterThanOrEqual(sizes.wrap.y-1);
    expect(sizes.frame.x).toBeGreaterThanOrEqual(sizes.wrap.x-1);
    expect(sizes.frame.bottom).toBeLessThanOrEqual(sizes.wrap.bottom+1);
    expect(sizes.frame.right).toBeLessThanOrEqual(sizes.wrap.right+1);
    expect(sizes.wrap.bottom).toBeLessThanOrEqual(sizes.status.y+1);
    expect(sizes.status.bottom).toBeLessThanOrEqual(sizes.panel.bottom+1);
    expect(sizes.scroll).toBe(0);
  }
});

test("compact meeting controls retain device selection and close settings on Escape",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.goto("/classroom/lesson.html");
  await page.evaluate(async()=>{
    const {applyWorkspacePreset,bindRoomDeviceMenu}=await import("/classroom/assets/js/core/workspace-layout.js");
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=true;
    document.getElementById("native-call-controls").hidden=false;
    applyWorkspacePreset("notes-piano");
    bindRoomDeviceMenu();
    document.getElementById("native-camera-device").add(new Option("Test camera","camera"));
    document.getElementById("native-microphone-device").add(new Option("Test microphone","mic"));
  });
  const devices=page.locator("#room-device-settings");
  await expect(page.locator("#native-camera-device")).toBeHidden();
  await devices.locator("summary").click();
  await expect(page.locator("#native-camera-device")).toBeVisible();
  await expect(page.locator("#native-microphone-device")).toBeVisible();
  await page.locator("#native-camera-device").selectOption("camera");
  await page.locator("#native-microphone-device").selectOption("mic");
  await page.keyboard.press("Escape");
  await expect(page.locator("#native-camera-device")).toBeHidden();
  await expect(page.locator("#native-camera-device")).toHaveValue("camera");
  await expect(page.locator("#native-mic-toggle")).toBeVisible();
  await expect(page.locator("#native-camera-toggle")).toBeVisible();
  await expect(page.locator("#native-leave")).toBeVisible();
});

test("compact prejoin keeps camera preview and device settings accessible without joining",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith("/lesson-native-room.js")||url.pathname.endsWith("/auth-logout.js"))return route.fulfill({contentType:"application/javascript",body:"export {};"});
    return route.continue();
  });
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/classroom/lesson.html");
  await page.evaluate(()=>{
    document.getElementById("lesson-room-placeholder").hidden=true;
    document.getElementById("lesson-prejoin").hidden=false;
    document.getElementById("prejoin-join").disabled=false;
  });
  const prejoin=page.locator("#lesson-prejoin");
  await expect(prejoin).toBeVisible();
  await expect(page.locator(".stage-topline")).toBeHidden();
  await expect(page.locator("#prejoin-video")).toBeHidden();
  await expect(page.locator("#prejoin-preview-empty")).toBeVisible();
  await expect(page.locator("#prejoin-camera-toggle")).toHaveAttribute("aria-pressed","false");
  await expect(page.locator("#prejoin-mic-toggle")).toHaveAttribute("aria-pressed","false");
  await page.locator("#prejoin-name").fill("Test lærer");
  await expect(page.locator("#prejoin-name")).toHaveValue("Test lærer");
  const preview=await page.locator(".prejoin-preview-wrap").boundingBox();
  const settings=await page.locator(".prejoin-settings").boundingBox();
  const narrow=await page.evaluate(()=>matchMedia("(max-width:700px)").matches);
  if(narrow)expect(settings.y).toBeGreaterThanOrEqual(preview.y+preview.height-1);
  else expect(settings.x).toBeGreaterThanOrEqual(preview.x+preview.width-1);
  for(const id of ["prejoin-camera","prejoin-microphone","prejoin-join"]){
    const el=page.locator("#"+id);await expect(el).toBeVisible();
    await el.scrollIntoViewIfNeeded();
    expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(38);
  }
  expect(await prejoin.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});
