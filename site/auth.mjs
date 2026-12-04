import {setAccount} from './cabinet.mjs';

const origin='https://folio-vault-pikalino.pages.dev';
const server='https://jmakolerxpfnhaxclvrr.supabase.co';
const publicKey='sb_publishable_csVm1nzS39U9xMk4hW2JVQ_9JTkWMPz';
const pkceKey='folio-vault.auth.pkce.v1', hour=3600000;
const el=id=>document.getElementById(id);
let privateLink=null;
const badLink='Холбоос хүчингүй, ашиглагдсан эсвэл хугацаа нь дууссан байна. Админаас шинэ холбоос авна уу.';
const handlePattern=/^[a-zа-яёөү0-9_]{3,32}$/u;
let mode='signin', session=null, busy=false, expiry, retryTimer, generation=0;
const retryKey=action=>'folio.auth.retry.'+action;
const retryTimes=new Map();
function retryDeadline(action){
  let saved=0;
  try{saved=Number(sessionStorage.getItem(retryKey(action)))||0;}catch{}
  return Math.max(saved,retryTimes.get(action)||0);
}
function providerDeadline(value){
  if(!value)return 0;
  const time=/^\d+$/.test(value)?Date.now()+Number(value)*1000:Date.parse(value);
  return Number.isFinite(time) && time>Date.now() && time<=8640000000000000 ? time : 0;
}
function rememberLimit(error,action){
  if(!error.retryAt)return;
  const until=Math.max(retryDeadline(action),error.retryAt);
  retryTimes.set(action,until);
  try{sessionStorage.setItem(retryKey(action),String(until));}catch{}
}
function retryTime(ms){return new Intl.DateTimeFormat('mn-MN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(ms);}
function say(message, error=false){
  const target=session && mode!=='reset'?'accountStatus':'status';
  for(const id of ['status','accountStatus']){
    el(id).textContent=id===target?message:'';
    el(id).classList.toggle('error',id===target && error);
  }
}
const localNameKey='folio.account.device-name.v1';
let globalNames=false;
function deviceName(){
  try{
    const saved=JSON.parse(localStorage.getItem(localNameKey));
    return saved && handlePattern.test(saved.name) && typeof saved.email==='string' && saved.email.includes('@') ? saved : null;
  }catch{return null;}
}
function render(){
  const setup=mode==='reset', signed=!!session && !setup;
  const password=el('password'), ident=el('identifier');
  el('heading').textContent=signed?'Миний бүртгэл':setup?'Нууц үг тохируулах':'Нэвтрэх';
  el('intro').textContent=setup?'Зөвхөн өөрийн мэдэх шинэ нууц үгээ сонгоно уу.':'Хэрэглэгчийн нэр эсвэл имэйл, нууц үгээ оруулна уу.';
  const remembered=deviceName();
  if(mode==='signin' && !globalNames){
    el('intro').textContent=remembered?'Энэ төхөөрөмжид хадгалсан нэр эсвэл имэйлээрээ нэвтэрнэ үү.':'Имэйл болон нууц үгээ оруулна уу.';
  }
  el('identifierLabel').textContent=(!globalNames && !remembered)?'Имэйл хаяг':'Хэрэглэгчийн нэр эсвэл имэйл';
  el('forgetHandle').hidden=!remembered || mode!=='signin';
  el('nameScope').textContent=globalNames?'Энэ нэрээр өөр төхөөрөмжөөс ч нэвтэрч болно.':'Энэ хөтөч таны сонгосон нэр, имэйл хаягийг хадгална. Бусад төхөөрөмж дээр имэйлээрээ нэвтэрнэ үү.';
  if(mode==='signin' && globalNames && remembered)el('intro').textContent='Энэ төхөөрөмжид хадгалсан нэр тухайн бүртгэлээр нэвтэрнэ. Өөр бүртгэлээр нэвтрэх бол имэйлээ ашиглана уу.';
  el('profileTitle').textContent=globalNames?'Нэвтрэх нэр тохируулах':'Энэ төхөөрөмжид нэвтрэх нэр хадгалах';
  ident.hidden=el('identifierLabel').hidden=setup;ident.required=!setup;
  password.autocomplete=setup?'new-password':'current-password';password.minLength=setup?8:1;
  el('submit').textContent=busy?'Түр хүлээнэ үү…':setup?'Нууц үг хадгалах':'Нэвтрэх';
  el('identity').textContent=signed?session.email:'';
  el('inviteHelp').hidden=signed||setup;
  el('welcome').hidden=signed;
  const handleHost=el(signed?'manageHandle':'signinHandle');
  if(el('forgetHandle').parentElement!==handleHost)handleHost.append(el('forgetHandle'));
  el('signed').hidden=!signed;el('profile').hidden=!signed;
  el('accountForm').hidden=signed;el('forgot').hidden=signed||mode!=='signin';
  for(const id of ['submit','identifier','password','showPassword','forgot'])el(id).disabled=busy;
  clearTimeout(retryTimer);
  const until=retryDeadline(mode), wait=until-Date.now();
  if(!signed && wait>0){
    el('submit').disabled=true;
    el('submit').textContent=retryTime(until)+' цагаас дахин оролдох';
    retryTimer=setTimeout(render,Math.min(wait+10,2147483647));
  }
}
function hidePassword(){el('password').type='password';el('showPassword').textContent='Харуулах';el('showPassword').setAttribute('aria-pressed','false');}
function clear(){
  generation++;clearTimeout(expiry);privateLink=null;session=null;mode='signin';setAccount(null,0);
  el('accountForm').reset();el('handleForm').reset();el('profile').open=false;el('accountMenu').open=false;say('');hidePassword();render();
}
async function api(path,{body,method,token}={}){
  const headers={apikey:publicKey};if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  const response=await fetch(server+path,{method:method??(body?'POST':'GET'),headers,body:body?JSON.stringify(body):undefined,
    credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Object.assign(Error('request'),{status:response.status,code:data?.error_code??data?.code,retryAt:response.status===429?providerDeadline(response.headers.get('Retry-After')):0});
  return data;
}
function problem(e,action){
  if(e.status===429){
    const wait=e.retryAt?retryTime(e.retryAt)+' цагаас дахин оролдоно уу.':'Түр хүлээгээд дахин оролдоно уу.';
    return 'Хэт олон оролдлого хийсэн байна. '+wait;
  }
  if(e.code==='email_not_confirmed')return 'Бүртгэлээ идэвхжүүлэхийн тулд админаас хувийн холбоос авна уу.';
  if(e.code==='weak_password')return 'Таахад хэцүү, илүү урт нууц үг сонгоно уу.';
  if(e.code==='username_unavailable'||e.code==='PGRST202'||e.usernameService && (e.status===503||e.status===404))return 'Хэрэглэгчийн нэрээр нэвтрэх үйлчилгээ одоогоор бэлэн болоогүй байна. Имэйлээрээ нэвтэрнэ үү.';
  if(action==='signin' && [400,401,403].includes(e.status))return 'Нэр, имэйл эсвэл нууц үг буруу байна.';
  return 'Хүсэлтийг гүйцэтгэж чадсангүй. Холболтоо шалгаад дахин оролдоно уу.';
}
async function start(token,reset,n){
  if(typeof token?.access_token!=='string' || !(Number(token.expires_in)>0))throw Error('session');
  const user=await api('/auth/v1/user',{token:token.access_token});
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(user?.id)||!user.email_confirmed_at||!user.email)throw Error('account');
  if(n!==generation)return;
  const duration=Math.min(2*hour,Number(token.expires_in)*1000);
  session={token:token.access_token,email:user.email,id:user.id,until:Date.now()+duration};
  el('identifier').value='';el('password').value='';hidePassword();
  mode=reset?'reset':'signin';
  expiry=setTimeout(expires,duration);
  if(!reset)setAccount(user.id,session.until);
  say('');render();
}
function expires(){if(session && Date.now()>=session.until){clear();say('Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.');}}
function normalizeHandle(value){return value.trim().normalize('NFC').toLowerCase();}
async function submit(e){
  e.preventDefault();if(busy || retryDeadline(mode)>Date.now() || location.origin!==origin || !el('accountForm').reportValidity())return;
  const n=generation,action=mode,identifier=el('identifier').value.trim(),password=el('password').value;
  busy=true;render();say('');
  try{
    if(action==='signin'){
      let result;
      if(identifier.includes('@'))result=await api('/auth/v1/token?grant_type=password',{body:{email:identifier,password}});
      else{
        const username=normalizeHandle(identifier);
        if(!handlePattern.test(username))throw Object.assign(Error('credentials'),{status:401});
        const remembered=deviceName();
        if(remembered?.name===username)result=await api('/auth/v1/token?grant_type=password',{body:{email:remembered.email,password}});
        else if(globalNames){
          try{result=await api('/functions/v1/username-login',{body:{username,password}});}
          catch(error){error.usernameService=true;throw error;}
        }
        else{say('Энэ төхөөрөмжид ийм нэр хадгалаагүй байна. Имэйлээрээ нэвтэрнэ үү.',true);return;}
      }
      await start(result,false,n);
    }else if(action==='reset'){
      if(privateLink && !session){
        const token=await api('/auth/v1/verify',{body:privateLink});
        if(n!==generation)return;
        privateLink=null;
        try{await start(token,true,n);}catch{if(n===generation){clear();say(badLink,true);}return;}
      }
      expires();if(!session || n!==generation)return;
      const token=session.token;
      await api('/auth/v1/user',{method:'PUT',token,body:{password}});
      if(n!==generation)return;
      clear();
      try{await api('/auth/v1/logout?scope=local',{method:'POST',token});}catch{}
      say('Нууц үг хадгалагдлаа. Одоо имэйл болон шинэ нууц үгээрээ нэвтэрнэ үү.');
    }
  }catch(err){if(n===generation){if(err.status===429)rememberLimit(err,action);if(action==='reset' && (err.code==='otp_expired' || (!session && [400,401,403].includes(err.status)))){clear();say(badLink,true);}else say(problem(err,action),true);}}
  finally{el('password').value='';hidePassword();busy=false;render();}
}
async function callback(code,failed){
  const n=generation;busy=true;render();
  try{
    const saved=JSON.parse(localStorage.getItem(pkceKey)||'null');
    if(failed||!code||!saved||!Number.isFinite(saved.issued)||Date.now()<saved.issued||Date.now()-saved.issued>=hour||!/^[\w-]{64}$/.test(saved.verifier))throw Error('callback');
    const token=await api('/auth/v1/token?grant_type=pkce',{body:{auth_code:code,code_verifier:saved.verifier}});
    localStorage.removeItem(pkceKey);await start(token,saved.purpose==='forgot',n);
  }catch{say('Холбоос хүчингүй эсвэл хугацаа нь дууссан байна. Шинэ холбоос хүсээд энэ хөтчөөр нээнэ үү.',true);}
  finally{busy=false;render();}
}
document.addEventListener('pointerdown',event=>{
  if(!el('accountMenu').contains(event.target))el('accountMenu').open=false;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && el('accountMenu').open){
    el('accountMenu').open=false;
    el('accountMenu').querySelector('summary').focus();
  }
});
el('handleForm').onsubmit=async e=>{
  e.preventDefault();expires();if(busy||!session||mode==='reset')return;
  const username=normalizeHandle(el('handle').value);
  if(!handlePattern.test(username)){say('Нэрээ 3–32 тэмдэгтээр оруулна уу. Үсэг, тоо, доогуур зураас ашиглаж болно.',true);return;}
  const n=generation;busy=true;
  try{
    if(globalNames){await api('/rest/v1/rpc/folio_set_username',{token:session.token,body:{new_name:username}});}
    else{
      const saved=deviceName();
      if(saved && saved.email!==session.email){say('Энэ хөтөч өөр бүртгэлийн нэр хадгалсан байна. Хадгалсан нэрийг эхлээд арилгана уу.',true);return;}
      localStorage.setItem(localNameKey,JSON.stringify({name:username,email:session.email}));
    }
    if(n===generation)say(globalNames?'Нэвтрэх нэр хадгалагдлаа.':'Нэвтрэх нэрийг энэ төхөөрөмжид хадгаллаа.');
  }
  catch(err){if(n===generation)say(err.code==='23505'?'Энэ нэрийг өөр хүн ашиглаж байна. Өөр нэр сонгоно уу.':problem(err),true);}
  finally{busy=false;render();}
};
el('forgetHandle').onclick=()=>{
  try{localStorage.removeItem(localNameKey);render();say('Энэ төхөөрөмжид хадгалсан нэвтрэх нэрийг арилгалаа.');}
  catch{say('Хөтчийн хадгалах зөвшөөрлийг шалгана уу.',true);}
};
el('showPassword').onclick=()=>{if(el('password').type==='text')hidePassword();else{el('password').type='text';el('showPassword').textContent='Нуух';el('showPassword').setAttribute('aria-pressed','true');}};
el('forgot').onclick=()=>say('Админтай хувийн сувгаар холбогдож нууц үг сэргээх холбоос авна уу. Сангийн нууц хэллэг, сэргээх кодоо бусдад бүү дамжуулаарай.');
el('accountForm').onsubmit=submit;
el('signOut').onclick=async()=>{if(!session)return;const token=session.token;clear();busy=true;render();
  try{await api('/auth/v1/logout?scope=local',{method:'POST',token});say('Бүртгэлээс гарлаа.');}
  catch{say('Энэ хөтчөөс гарлаа. Сервертэй холбогдож чадсангүй.');}finally{busy=false;render();}};
document.addEventListener('invalid',e=>{
  const f=e.target;if(!f.setCustomValidity)return;
  if(f.validity.valueMissing)f.setCustomValidity('Энэ талбарыг бөглөнө үү.');
  else if(f.validity.typeMismatch)f.setCustomValidity('Имэйл хаягаа зөв оруулна уу.');
  else if(f.validity.tooShort)f.setCustomValidity('Хамгийн багадаа '+f.minLength+' тэмдэгт оруулна уу.');
},true);
document.addEventListener('input',e=>e.target.setCustomValidity?.(''));
for(const event of ['focus','pageshow'])window.addEventListener(event,expires);
document.addEventListener('visibilitychange',expires);window.addEventListener('pagehide',clear);
function init(){
  const url=new URL(location.href);
  const fragment=new URLSearchParams(url.hash.slice(1));
  const code=url.searchParams.get('code');
  if(url.hash || url.search)history.replaceState(null,'',location.pathname);
  if(fragment.has('setup')){
    const type=fragment.get('setup'),hash=fragment.get('token_hash');
    if(location.origin===origin && !url.search && fragment.size===2 && ['invite','recovery'].includes(type) && /^[a-f0-9]{56,64}$/.test(hash??'')){
      privateLink={type,token_hash:hash};mode='reset';
    }else say(badLink,true);
    render();return;
  }
  // Honor an outstanding email link issued before registration became invitation-only.
  if(code || url.searchParams.has('error') || /(?:error|access_token)=/.test(url.hash)){
    callback(code,!code || url.searchParams.has('error') || !!url.hash);return;
  }
  render();
}
window.addEventListener('hashchange',()=>{if(location.hash){clear();init();}});
init();
api('/functions/v1/username-login').then(info=>{if(info?.available===true){globalNames=true;render();}}).catch(()=>{});
