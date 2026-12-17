import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const base=new URL('../classroom/',import.meta.url);
const pages=["dashboard.html","help-support.html","settings.html","student-calendar.html","student-lesson-room.html","student-materials.html","student-messages.html","teacher-calendar.html","teacher-dashboard.html","teacher-materials.html","teacher-messages.html","teacher-packages.html","teacher-revenue.html","teacher-settings.html","teacher-students.html","teacher-subscription.html"];
test('all teacher and student pages share the same account menu',()=>{
  for(const page of pages){
    const html=fs.readFileSync(new URL(page,base),'utf8');
    assert.equal((html.match(/data-account-menu\b/g)||[]).length,1,page);
    assert.match(html,/account-menu-chevron[^>]*><svg/,page);
    assert.match(html,/aria-expanded="false" aria-controls="(?:teacherProfileDropdown|profileDropdown)"/,page);
    assert.match(html,/account-menu-dropdown"[^>]*role="menu" hidden/,page);
    assert.equal((html.match(/role="menuitem" tabindex="-1"/g)||[]).length,2,page);
    assert.match(html,/account-menu-icon[^>]*><svg/,page);
    assert.match(html,/data-classroom-logout><span class="account-menu-icon"/,page);
    assert.match(html,/account-menu\.js\?v=/,page);
    assert.match(html,/account-menu\.css\?v=/,page);
    assert.doesNotMatch(html,/profileButton\?\.addEventListener|querySelector\('\.teacher-profile-menu'\)/,page);
  }
});
test('shared menu opens, closes, rotates state and supports keyboard navigation',()=>{
  const node=()=>({listeners:{}, attrs:{},addEventListener(k,fn){this.listeners[k]=fn},setAttribute(k,v){this.attrs[k]=v},focus(){doc.activeElement=this}, hidden:false});
  const trigger=node(),menu=node(),items=[node(),node()],outside=node();
  const root={querySelector:s=>s.includes('trigger')?trigger:menu,contains:n=>[trigger,menu,...items].includes(n)};
  menu.querySelectorAll=()=>items;
  const doc={...node(),querySelectorAll:()=>[root],activeElement:trigger};
  vm.runInNewContext(fs.readFileSync(new URL('assets/js/account-menu.js',base),'utf8'),{document:doc});
  assert.equal(menu.hidden,true);
  trigger.listeners.click();
  assert.equal(menu.hidden,false);
  assert.equal(trigger.attrs['aria-expanded'],'true');
  assert.equal(doc.activeElement,items[0]);
  menu.listeners.keydown({key:'ArrowDown',preventDefault(){}});
  assert.equal(doc.activeElement,items[1]);
  doc.listeners.keydown({key:'Escape',preventDefault(){}});
  assert.equal(menu.hidden,true);
  assert.equal(trigger.attrs['aria-expanded'],'false');
  assert.equal(doc.activeElement,trigger);
  trigger.listeners.keydown({key:'ArrowUp',preventDefault(){}});
  assert.equal(doc.activeElement,items[1]);
  doc.listeners.click({target:outside});
  assert.equal(menu.hidden,true);
  trigger.listeners.click();trigger.listeners.click();
  assert.equal(menu.hidden,true);
});
