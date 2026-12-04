import {byteSize,createVault,limits,openVault,seal} from './vault-crypto.mjs';
import {readVault,writeVault} from './storage.mjs';
import {toPicture} from './photo.mjs';

const categoryNames={
  "Note": "Тэмдэглэл",
  "Receipt": "Баримт",
  "Contact": "Холбоо барих хүн",
  "Login": "Нэвтрэх мэдээлэл",
  "Photo": "Зураг"
};
const validationMessages=new Map(Object.entries({
  "Each picture must fit in 2 MiB.": "Зураг бүрийн хэмжээ 2 МиБ-аас хэтрэхгүй байх ёстой.",
  "Choose a JPEG or PNG up to 2 MiB.": "2 МиБ хүртэлх JPEG эсвэл PNG зураг сонгоно уу.",
  "Choose a JPEG or PNG of up to 24 megapixels.": "24 мегапиксел хүртэлх JPEG эсвэл PNG зураг сонгоно уу.",
  "Choose a browser with WebP support.": "WebP зураг дэмждэг хөтөч ашиглана уу.",
  "A vault can hold up to 50 items.": "Санд 50 хүртэл бичлэг хадгалж болно.",
  "Encrypted vault exceeds 10 MiB.": "Шифрлэгдсэн сангийн хэмжээ 10 МиБ-аас хэтэрсэн байна.",
  "Give the item a title.": "Гарчиг оруулна уу.",
  "Content exceeds the size limit.": "Мэдээллийн хэмжээ хэтэрсэн байна. Гарчиг эсвэл бичвэрээ богиносгоно уу.",
  "Use a vault passphrase of 16 to 256 characters.": "Сангийн нууц хэллэг 16–256 тэмдэгттэй байх ёстой.",
  "Vault changed or locked. Lock and reopen it to continue.": "Сан өөрчлөгдсөн эсвэл түгжигдсэн байна. Санг дахин нээнэ үү.",
  "Device storage could not save this change.": "Төхөөрөмжид хадгалах зай болон хөтчийн зөвшөөрлийг шалгана уу.",
  "Backup exceeds 10 MiB.": "Нөөц файлын хэмжээ 10 МиБ-аас хэтэрсэн байна.",
  "Select a backup to restore with a recovery code.": "Сэргээх код ашиглах бол нөөц файлаа сонгоно уу.",
  "Invalid picture.": "Зургийн файл гэмтсэн эсвэл дэмжигдэхгүй байна.",
  "Invalid picture frame.": "Зургийн файл гэмтсэн эсвэл дэмжигдэхгүй байна.",
  "Invalid picture length.": "Зургийн файлын хэмжээ буруу байна.",
  "Invalid picture dimensions.": "Зургийн өргөн эсвэл өндөр хэтэрсэн байна.",
  "Animated pictures are unsupported.": "Хөдөлгөөнт зураг дэмжихгүй."
}));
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
  document.querySelector('label[for=secret]').textContent=el('recover').checked?'Сэргээх код':'Сангийн нууц хэллэг';
  el('unlock').textContent=snapshot?'Сангаа нээх':el('restore').files.length?'Нөөцөөс сэргээх':'Сан үүсгэх';
  el('unlock').disabled=!ready || pending;
}
function clearEditor() {
  editing=null;el('record').reset();el('pictureName').textContent='';el('editorTitle').textContent='Шинэ бичлэг';el('cancelEdit').hidden=true;
}
function closeView() {
  epoch++;clearInterval(idleTimer);endVerification();el('idleLock').checked=false;active=null;pending=false;ready=false;snapshot=null;
  clearEditor();el('entries').replaceChildren();el('usage').textContent='';
  el('recoveryValue').value='';el('recoveryPanel').hidden=true;
  el('unlockForm').reset();el('restoreName').textContent='';el('unlocked').hidden=true;el('unlockForm').hidden=false;
  el('save').disabled=false;labelUnlock();tell('');
}
async function reloadLocked() {
  const n=epoch;
  try {
    const backup=await readVault(owner);
    if(!fresh(n))return;
    snapshot=backup;ready=true;el('restoreOptions').hidden=Boolean(backup);labelUnlock();
  } catch { if(fresh(n))tell('Төхөөрөмжид хадгалах боломжгүй байна. Хөтчийн хадгалах зөвшөөрлийг шалгана уу.'); }
}
export function setAccount(id, deadline) {
  if(owner && !id) channel.postMessage({lock:owner});
  closeView();owner=id;until=deadline;el('cabinet').hidden=!id;
  if(id)reloadLocked();
}
function lock(announce=true) {
  closeView();if(owner){if(announce)channel.postMessage({lock:owner});reloadLocked();tell('Сан түгжигдлээ.');}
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
      tell(validationMessages.get(error.message) ?? 'Санг нээх эсвэл хадгалах боломжгүй байна. Нууц хэллэг, файл болон сул зайгаа шалгана уу.');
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
    active=current;unlockTime=lastActive=performance.now();wallStart=Date.now();idleTimer=setInterval(activity,1000);snapshot=text;el('unlockForm').reset();el('restoreName').textContent='';el('unlockForm').hidden=true;el('unlocked').hidden=false;
    el('recoveryValue').value=code;el('recoveryPanel').hidden=!code;renderItems();tell('Сан нээгдлээ.');
  });
};
function makeButton(label,click) {
  const b=document.createElement('button');b.className='secondary';b.type='button';b.textContent=label;b.onclick=click;return b;
}
function renderItems() {
  const list=el('entries');list.replaceChildren();
  el('usage').textContent=active.items.length+' / 50 бичлэг · '+(byteSize(snapshot)/1024**2).toFixed(2)+' / 10 МиБ ашигласан';
  for(const item of active.items){
    const li=document.createElement('li'), details=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent=item.title+' · '+categoryNames[item.kind];details.append(summary);
    const body=document.createElement('p');
    const pic=item.photo?document.createElement('img'):null;
    if(pic)pic.alt=item.title+' — зураг';
    if(item.kind==='Login'){
      const reveal=makeButton('Нэвтрэх мэдээллийг харах',()=>verifyFirst('Мэдээллийг харахын тулд сангийн нууц хэллэгээ оруулна уу',()=>{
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
      el('editorTitle').textContent='Бичлэг засах';el('cancelEdit').hidden=false;el('title').focus();
    };
    bar.append(makeButton('Засах',()=>item.kind==='Login'?verifyFirst('Засахын тулд сангийн нууц хэллэгээ оруулна уу',edit):(!pending && edit())),makeButton('Устгах',()=>{
      if(!pending && fresh(epoch) && confirm('Энэ бичлэгийг төхөөрөмжөөс устгах уу? Өмнө татсан нөөц файлд хуулбар нь үлдэнэ.'))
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
  snapshot=next;active.items=items;clearEditor();renderItems();tell('Төхөөрөмжид хадгаллаа.');
}
el('record').onsubmit=e=>{
  e.preventDefault();operate(async n=>{
    const id=editing,old=active.items.find(i=>i.id===id),file=el('picture').files[0];
    const item={id:id??crypto.randomUUID(),kind:el('kind').value,title:el('title').value.trim(),body:el('details').value,photo:old?.photo??null};
    if(file)item.photo=await toPicture(file);
    if(fresh(n))await saveItems(id?active.items.map(i=>i.id===id?item:i):[...active.items,item],n);
  });
};
el('export').onclick=()=>verifyFirst('Нөөц татахын тулд сангийн нууц хэллэгээ оруулна уу',()=>{
  if(!active || !fresh(epoch))return;
  const url=URL.createObjectURL(new Blob([snapshot],{type:'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download='хувийн-сан.folio';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);tell('Шифрлэсэн нөөц бэлэн боллоо. Сэргээх кодоо тусад нь хадгалаарай.');
});
for(const id of ['restore','picture'])el(id).addEventListener('change',()=>{el(id+'Name').textContent=el(id).files[0]?.name??'';});
