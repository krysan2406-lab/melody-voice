const runs = new WeakMap();
export function renderSharedOdometer(element, value, { fullCycle = false } = {}) {
  if (!element) return;
  const raw = String(value ?? "").trim();
  const target = /^[0-9]+$/.test(raw) ? String(Number(raw)) : raw;
  const prior = runs.get(element);
  if (prior?.target === target) return;
  prior?.animations.forEach(a => a.cancel());
  const run = {target, animations: []};
  runs.set(element, run);
  element.textContent = target;
  element.setAttribute("aria-label", target);
  if (!/^[0-9]+$/.test(target)) return;
  const size = parseFloat(getComputedStyle(element).fontSize);
  const height = Math.ceil(size * 1.25);
  Object.assign(element.style,{display:"flex",alignItems:"center",height:height+"px",minHeight:height+"px",lineHeight:height+"px",overflow:"hidden",flexShrink:"0",fontVariantNumeric:"tabular-nums"});
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || (target === "0" && !fullCycle) || !element.animate) return;
  element.replaceChildren();
  for (const digit of target) {
    const viewport = document.createElement("span");
    viewport.setAttribute("aria-hidden","true");
    Object.assign(viewport.style,{display:"block",height:height+"px",overflow:"hidden",clipPath:"inset(0)",flex:"0 0 auto",font:"inherit",width:"1ch",textAlign:"center",fontVariantNumeric:"tabular-nums"});
    const reel = document.createElement("span");
    Object.assign(reel.style,{display:"flex",flexDirection:"column",font:"inherit",margin:"0",padding:"0"});
    const steps = Number(digit) + (fullCycle ? 10 : 0);
    for(let i=0;i<=steps;i++){
      const cell = document.createElement("span");
      cell.textContent = String(i%10);
      Object.assign(cell.style,{display:"block",font:"inherit",height:height+"px",lineHeight:height+"px",flex:"0 0 "+height+"px",margin:"0",padding:"0",overflow:"hidden",textAlign:"center"});
      reel.append(cell);
    }
    viewport.append(reel);
    element.append(viewport);
    run.animations.push(reel.animate([{transform:"translateY(0)"},{transform:"translateY(-"+steps*height+"px)"}],{duration:1100,easing:"cubic-bezier(.16,1,.3,1)",fill:"forwards"}));
  }
  Promise.all(run.animations.map(a=>a.finished)).then(()=>{
    if(runs.get(element)!==run)return;
    for (const viewport of element.children) {
      const reel = viewport.firstElementChild;
      const finalCell = reel?.lastElementChild;
      if (finalCell) viewport.replaceChildren(finalCell);
    }
    run.animations.forEach(a=>a.cancel());
  }).catch(()=>{});
}
