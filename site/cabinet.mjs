import {byteSize,createVault,limits,openVault,seal} from './vault-crypto.mjs';
import {readVault,writeVault} from './storage.mjs';
import {toPicture} from './photo.mjs';

const el=id=>document.getElementById(id);
let owner=null, until=0, epoch=0, pending=false, snapshot=null, active=null, editing=null, ready=false;
let unlockTime=0, wallStart=0, lastActive=0, idleTimer, verifyAction=null;
const maxTime=2*3600000, idleTime=15*60000;
const channel=new BroadcastChannel('folio-lock-v1');
const tell=text=>{el('vaultStatus').textContent=text};
function expired(){
  return Date.now()>=until || (active && (Date.now()<wallStart || Date.now()-wallStart>=maxTime ||
    performance.now()-unlockTime>=maxTime || (el('idleLock').checked && performance.now()-lastActive>=idleTime)));
}
function fresh(n) {return n===epoch && owner!==null && !expired();}
function activity(event) {
  if(!active)return;
  if(expired()){lock();return;}
  if(event && ['pointerdown','keydown'].includes(event.type))lastActive=performance.now();
}
for(const event of ['focus','pageshow','pointerdown','keydown'])window.addEventListener(event,activity,true);
document.addEventListener('visibilitychange',activity);
el('idleLock').onchange=()=>{lastActive=performance.now();};
function endVerification(){
  verifyAction=null;el('verification').reset();el('verification').hidden=true;
}
function verifyFirst(label,action){
  if(pending || !active || !fresh(epoch))return;
  endVerification();verifyAction=action;el('verifyTitle').textContent=label;
  el('verification').hidden=false;el('verifySecret').focus();
}
el('verifyCancel').onclick=endVerification;
el('verification').onsubmit=e=>{
  e.preventDefault();const action=verifyAction;
  if(!action)return;
  operate(async n=>{
    const secret=el('verifySecret').value;el('verifySecret').value='';
    await openVault(snapshot,owner,secret,el('verifyRecovery').checked);
    if(fresh(n) && verifyAction===action){endVerification();action();}
  });
};
function labelUnlock() {
  document.querySelector('label[for=secret]').textContent=el('recover').checked?'Recovery code':'Vault passphrase';
  el('unlock').textContent=snapshot?'Unlock vault':el('restore').files.length?'Restore backup':'Create vault';
  el('unlock').disabled=!ready || pending;
}
function clearEditor() {
  editing=null;el('record').reset();el('editorTitle').textContent='New item';el('cancelEdit').hidden=true;
}
function closeView() {
  epoch++;clearInterval(idleTimer);endVerification();el('idleLock').checked=false;active=null;pending=false;ready=false;snapshot=null;
  clearEditor();el('entries').replaceChildren();el('usage').textContent='';
  el('recoveryValue').value='';el('recoveryPanel').hidden=true;
  el('unlockForm').reset();el('unlocked').hidden=true;el('unlockForm').hidden=false;
  el('save').disabled=false;labelUnlock();tell('');
}
async function reloadLocked() {
  const n=epoch;
  try {
    const backup=await readVault(owner);
    if(!fresh(n))return;
    snapshot=backup;ready=true;el('restoreOptions').hidden=Boolean(backup);labelUnlock();
  } catch { if(fresh(n))tell('Device storage is unavailable. Check browser storage permissions.'); }
}
export function setAccount(id, deadline) {
  if(owner && !id) channel.postMessage({lock:owner});
  closeView();owner=id;until=deadline;el('cabinet').hidden=!id;
  if(id)reloadLocked();
}
function lock(announce=true) {
  closeView();if(owner){if(announce)channel.postMessage({lock:owner});reloadLocked();tell('Vault locked.');}
}
channel.onmessage=e=>{if(owner && e.data?.lock===owner)lock(false)};
el('lock').onclick=()=>lock();
el('recover').onchange=labelUnlock;el('restore').onchange=labelUnlock;
el('hideRecovery').onclick=()=>{el('recoveryValue').value='';el('recoveryPanel').hidden=true;};
el('cancelEdit').onclick=clearEditor;

async function operate(fn) {
  if(pending || !fresh(epoch))return;
  const n=epoch;pending=true;labelUnlock();el('save').disabled=true;tell('');
  try {await fn(n);}
  catch(error){
    if(fresh(n)){
      // Only display validation messages written by Folio. Provider errors never contain user-facing data here.
      const allowed=/^(Each picture|Choose a JPEG|A vault can|Encrypted vault|Give the item|Content exceeds|Use a vault passphrase|Vault changed|Device storage|Backup exceeds|Select a backup|Create a vault|Invalid picture)/;
      tell(allowed.test(error.message)?error.message:'Could not open or save this vault. Check the account, secret, file and available space.');
    }
  } finally {if(n===epoch){pending=false;labelUnlock();el('save').disabled=false;}}
}
el('unlockForm').onsubmit=e=>{
  e.preventDefault();
  if(!ready)return;
  operate(async n=>{
    const id=owner, previous=snapshot, file=el('restore').files[0], recovery=el('recover').checked;
    const secret=el('secret').value;el('secret').value='';
    let current, text=previous, code='';
    if(!previous && file) {
      if(file.size>limits.vault)throw Error('Backup exceeds 10 MiB.');
      text=await file.text();
    }
    if(text!==null) current=await openVault(text,id,secret,recovery);
    else {
      if(recovery)throw Error('Select a backup to restore with a recovery code.');
      const created=await createVault(id,secret);
      current=created.session;text=created.backup;code=created.recoveryCode;
    }
    if(!fresh(n))return;
    if(previous===null)await writeVault(id,null,text,()=>fresh(n));
    if(!fresh(n))return;
    active=current;unlockTime=lastActive=performance.now();wallStart=Date.now();idleTimer=setInterval(activity,1000);snapshot=text;el('unlockForm').reset();el('unlockForm').hidden=true;el('unlocked').hidden=false;
    el('recoveryValue').value=code;el('recoveryPanel').hidden=!code;renderItems();tell('Vault open on this device.');
  });
};
function makeButton(label,click) {
  const b=document.createElement('button');b.className='secondary';b.type='button';b.textContent=label;b.onclick=click;return b;
}
function renderItems() {
  const list=el('entries');list.replaceChildren();
  el('usage').textContent=active.items.length+' / 50 items · '+(byteSize(snapshot)/1024**2).toFixed(2)+' / 10 MiB encrypted';
  for(const item of active.items){
    const li=document.createElement('li'), details=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent=item.title+' · '+item.kind;details.append(summary);
    const body=document.createElement('p');
    const pic=item.photo?document.createElement('img'):null;
    if(pic)pic.alt='Picture for '+item.title;
    if(item.kind==='Login'){
      const reveal=makeButton('Reveal login details',()=>verifyFirst('Verify your vault secret to reveal this login',()=>{
        body.textContent=item.body;if(pic)pic.src=item.photo;reveal.hidden=true;
      }));details.append(reveal);
      details.ontoggle=()=>{if(!details.open){body.textContent='';if(pic)pic.removeAttribute('src');reveal.hidden=false;endVerification();}};
    } else body.textContent=item.body;
    details.append(body);
    if(pic){if(item.kind!=='Login')pic.src=item.photo;details.append(pic);}
    const bar=document.createElement('div');bar.className='tools';
    const edit=()=>{
      if(!fresh(epoch))return;
      clearEditor();editing=item.id;el('kind').value=item.kind;el('title').value=item.title;el('details').value=item.body;
      el('editorTitle').textContent='Edit item';el('cancelEdit').hidden=false;el('title').focus();
    };
    bar.append(makeButton('Edit',()=>item.kind==='Login'?verifyFirst('Verify your vault secret to edit this login',edit):(!pending && edit())),makeButton('Delete',()=>{
      if(!pending && fresh(epoch) && confirm('Delete this item from this device? Existing backups retain their copy.'))
        operate(n=>saveItems(active.items.filter(record=>record.id!==item.id),n));
    }));details.append(bar);li.append(details);list.append(li);
  }
}
async function saveItems(items,n) {
  if(!fresh(n) || !active)return;
  const previous=snapshot, id=owner;
  const next=await seal(active,items);
  if(!fresh(n))return;
  await writeVault(id,previous,next,()=>fresh(n));
  if(!fresh(n))return;
  snapshot=next;active.items=items;clearEditor();renderItems();tell('Saved on this device.');
}
el('record').onsubmit=e=>{
  e.preventDefault();operate(async n=>{
    const id=editing,old=active.items.find(i=>i.id===id),file=el('picture').files[0];
    const item={id:id??crypto.randomUUID(),kind:el('kind').value,title:el('title').value.trim(),body:el('details').value,photo:old?.photo??null};
    if(file)item.photo=await toPicture(file);
    if(fresh(n))await saveItems(id?active.items.map(i=>i.id===id?item:i):[...active.items,item],n);
  });
};
el('export').onclick=()=>verifyFirst('Verify your vault secret to download a backup',()=>{
  if(!active || !fresh(epoch))return;
  const url=URL.createObjectURL(new Blob([snapshot],{type:'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download='folio-encrypted.folio';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);tell('Encrypted backup prepared. Keep your recovery code separately.');
});
