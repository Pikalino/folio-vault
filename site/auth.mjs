import {setAccount} from './cabinet.mjs';

const origin='https://folio-vault-pikalino.pages.dev';
const server='https://jmakolerxpfnhaxclvrr.supabase.co';
const publicKey='sb_publishable_csVm1nzS39U9xMk4hW2JVQ_9JTkWMPz';
const pkceKey='folio-vault.auth.pkce.v1', hour=3600000;
const el=id=>document.getElementById(id);
const labels={signin:'Нэвтрэх',signup:'Бүртгүүлэх',forgot:'Нууц үг сэргээх',reset:'Шинэ нууц үг'};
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
  const actions=error.code==='over_email_send_rate_limit' && ['signup','forgot'].includes(action)?['signup','forgot']:[action];
  for(const name of actions){
    const until=Math.max(retryDeadline(name),error.retryAt);
    retryTimes.set(name,until);
    try{sessionStorage.setItem(retryKey(name),String(until));}catch{}
  }
}
function retryTime(ms){return new Intl.DateTimeFormat('mn-MN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(ms);}
function say(message, error=false){el('status').textContent=message;el('status').classList.toggle('error',error);}
const localNameKey='folio.account.device-name.v1';
let globalNames=false;
function deviceName(){
  try{
    const saved=JSON.parse(localStorage.getItem(localNameKey));
    return saved && handlePattern.test(saved.name) && typeof saved.email==='string' && saved.email.includes('@') ? saved : null;
  }catch{return null;}
}
function render(){
  const signed=!!session && mode!=='reset', emailMode=['signup','forgot'].includes(mode);
  const password=el('password'), ident=el('identifier');
  el('heading').textContent=signed?'Миний бүртгэл':labels[mode];
  el('intro').textContent=({signin:'Хэрэглэгчийн нэр эсвэл имэйл, нууц үгээ оруулна уу.',signup:'Имэйл болон нууц үгээр бүртгэл үүсгэнэ. Хэрэглэгчийн нэрээ нэвтэрсний дараа сонгож болно.',forgot:'Бүртгэлтэй имэйлээ оруулна уу. Ирсэн холбоосыг энэ хөтчөөр нээгээрэй.',reset:'Шинэ нууц үгээ оруулна уу.'})[mode];
  const remembered=deviceName();
  if(mode==='signin' && !globalNames){
    el('intro').textContent=remembered?'Энэ төхөөрөмжид хадгалсан нэр эсвэл имэйлээрээ нэвтэрнэ үү.':'Имэйл болон нууц үгээ оруулна уу.';
  }
  el('identifierLabel').textContent=emailMode || (!globalNames && !remembered)?'Имэйл хаяг':'Хэрэглэгчийн нэр эсвэл имэйл';
  el('forgetHandle').hidden=!remembered || mode!=='signin';
  el('nameScope').textContent=globalNames?'Энэ нэрээр өөр төхөөрөмжөөс ч нэвтэрч болно.':'Энэ хөтөч таны сонгосон нэр, имэйл хаягийг хадгална. Бусад төхөөрөмж дээр имэйлээрээ нэвтэрнэ үү.';
  if(mode==='signin' && globalNames && remembered)el('intro').textContent='Энэ төхөөрөмжид хадгалсан нэр тухайн бүртгэлээр нэвтэрнэ. Өөр бүртгэлээр нэвтрэх бол имэйлээ ашиглана уу.';
  el('profileTitle').textContent=globalNames?'Нэвтрэх нэр тохируулах':'Энэ төхөөрөмжид нэвтрэх нэр хадгалах';
  ident.type=emailMode?'email':'text';ident.autocomplete=emailMode?'email':'username';
  ident.hidden=el('identifierLabel').hidden=mode==='reset';ident.required=mode!=='reset';
  el('passwordRow').hidden=mode==='forgot';password.required=mode!=='forgot';
  password.autocomplete=mode==='signin'?'current-password':'new-password';
  password.minLength=['signup','reset'].includes(mode)?8:1;
  el('submit').textContent=busy?'Түр хүлээнэ үү…':mode==='forgot'?'Сэргээх холбоос авах':mode==='reset'?'Нууц үг хадгалах':labels[mode];
  el('identity').textContent=signed?session.email:'';
  document.querySelector('.toggle').hidden=signed||mode==='reset';
  el('signed').hidden=!signed;el('profile').hidden=!signed;
  el('accountForm').hidden=signed;el('forgot').hidden=signed||mode!=='signin';
  for(const id of ['signIn','signUp','submit','identifier','password','showPassword','forgot'])el(id).disabled=busy;
  clearTimeout(retryTimer);
  const until=retryDeadline(mode), wait=until-Date.now();
  if(!signed && wait>0){
    el('submit').disabled=true;
    el('submit').textContent=retryTime(until)+' цагаас дахин оролдох';
    retryTimer=setTimeout(render,Math.min(wait+10,2147483647));
  }
  el('signIn').setAttribute('aria-pressed',String(mode==='signin'));el('signUp').setAttribute('aria-pressed',String(mode==='signup'));
}
function hidePassword(){el('password').type='password';el('showPassword').textContent='Харуулах';el('showPassword').setAttribute('aria-pressed','false');}
function choose(next){mode=next;el('password').value='';hidePassword();el('identifier').setCustomValidity('');el('password').setCustomValidity('');say('');render();}
function clear(){
  generation++;clearTimeout(expiry);session=null;mode='signin';setAccount(null,0);
  el('accountForm').reset();el('handleForm').reset();el('profile').open=false;hidePassword();render();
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
    if(['signup','forgot'].includes(action)){
      const reason=e.code==='over_email_send_rate_limit'?'Имэйл илгээх хязгаарт хүрлээ.':'Хүсэлтийн тоо хязгаарт хүрлээ.';
      return reason+' Ирсэн имэйл болон спам хавтсаа шалгана уу. '+wait;
    }
    return 'Хэт олон оролдлого хийсэн байна. '+wait;
  }
  if(e.code==='email_not_confirmed')return 'Имэйл хаягаа баталгаажуулаад дахин нэвтэрнэ үү.';
  if(e.code==='email_address_not_authorized')return 'Имэйл илгээх үйлчилгээ энэ хаяг руу илгээхийг зөвшөөрсөнгүй. Сайтын админтай холбогдоно уу.';
  if(e.code==='weak_password')return 'Таахад хэцүү, илүү урт нууц үг сонгоно уу.';
  if(e.code==='username_unavailable'||e.code==='PGRST202'||e.usernameService && (e.status===503||e.status===404))return 'Хэрэглэгчийн нэрээр нэвтрэх үйлчилгээ одоогоор бэлэн болоогүй байна. Имэйлээрээ нэвтэрнэ үү.';
  if(action==='signin' && [400,401,403].includes(e.status))return 'Нэр, имэйл эсвэл нууц үг буруу байна.';
  return 'Хүсэлтийг гүйцэтгэж чадсангүй. Холболтоо шалгаад дахин оролдоно уу.';
}
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
async function challenge(purpose){
  const verifier=b64(crypto.getRandomValues(new Uint8Array(48)));
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  return {record:JSON.stringify({verifier,issued:Date.now(),purpose}),fields:{code_challenge:b64(new Uint8Array(digest)),code_challenge_method:'s256'}};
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
  say(reset?'Имэйлийг баталгаажууллаа. Шинэ нууц үгээ сонгоно уу.':'');render();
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
      expires();if(!session||n!==generation)return;
      await api('/auth/v1/user',{method:'PUT',token:session.token,body:{password}});
      if(n===generation){clear();say('Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү.');}
    }else{
      const {fields,record}=await challenge(action);
      const target=action==='signup'?'signup':'recover';
      const previous=localStorage.getItem(pkceKey);
      localStorage.setItem(pkceKey,record);
      let result;
      try{
        result=await api('/auth/v1/'+target+'?redirect_to='+encodeURIComponent(origin),{body:{email:identifier,...(action==='signup'?{password}:{}),...fields}});
      }catch(error){
        // A refused request sent no replacement link. Keep the previous link usable.
        if(error.status>=400 && error.status<500 && error.status!==408 && localStorage.getItem(pkceKey)===record){
          if(previous===null)localStorage.removeItem(pkceKey);else localStorage.setItem(pkceKey,previous);
        }
        throw error;
      }
      if(n!==generation)return;
      if(action==='signup' && result?.access_token){localStorage.removeItem(pkceKey);await start(result,false,n);}
      else{choose('signin');say(action==='signup'?'Имэйлээ шалгана уу. Баталгаажуулах холбоос ирсэн бол энэ хөтчөөр нээгээрэй.':'Хэрэв энэ имэйл бүртгэлтэй бол сэргээх холбоос очно.');}
    }
  }catch(err){if(n===generation){if(err.status===429)rememberLimit(err,action);say(problem(err,action),true);}}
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
el('handleForm').onsubmit=async e=>{
  e.preventDefault();expires();if(busy||!session)return;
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
for(const [id,next] of [['signIn','signin'],['signUp','signup'],['forgot','forgot']])el(id).onclick=()=>{choose(next);el('identifier').focus();};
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
const url=new URL(location.href),code=url.searchParams.get('code'),failed=url.searchParams.has('error')||/(?:error|access_token)=/.test(url.hash);
// An absent private directory still permits ordinary email login and explicit device-local names.
api('/functions/v1/username-login').then(info=>{if(info?.available===true){globalNames=true;render();}}).catch(()=>{});
if(code||failed){history.replaceState(null,'',location.pathname);callback(code,failed);}else render();
