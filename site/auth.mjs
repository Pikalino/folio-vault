import {setAccount} from './cabinet.mjs';

const authBase = 'https://jmakolerxpfnhaxclvrr.supabase.co/auth/v1';
const publishableKey = 'sb_publishable_csVm1nzS39U9xMk4hW2JVQ_9JTkWMPz';
const pagesHome = 'https://folio-vault-pikalino.pages.dev';
const verifierKey = 'folio-vault.auth.pkce.v1';
const oneHour = 60 * 60 * 1000;
const byId = id => document.getElementById(id);
let mode = 'signin';
let busy = false;
let session = null;
let expiryTimer;

function announce(message, error = false) {
  byId('status').textContent = message;
  byId('status').classList.toggle('error', error);
}

function render() {
  const signed = Boolean(session);
  const create = mode === 'signup';
  for (const [id, active] of [['signIn', !create], ['signUp', create]]) {
    byId(id).setAttribute('aria-pressed', String(active));
    byId(id).disabled = busy;
  }
  document.querySelector('.toggle').hidden = signed;
  byId('heading').replaceChildren(signed ? 'Signed in' : create ? 'Create an account' : 'Welcome back', Object.assign(document.createElement('span'), {textContent:'.'}));
  byId('intro').textContent = signed ? 'Open your encrypted vault on this device.' :
    create ? 'Confirm your email to create a Folio account.' : 'Use your email to sign in to Folio.';
  byId('accountForm').hidden = signed;
  byId('signed').hidden = !signed;
  byId('identity').textContent = session?.email || '';
  byId('email').disabled = busy;
  byId('submit').disabled = busy;
  byId('submit').textContent = create ? 'Email me a signup link' : 'Email me a sign-in link';
}

async function api(path, options = {}) {
  const headers = {apikey:publishableKey};
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers.Authorization = 'Bearer ' + options.accessToken;
  const resp = await fetch(authBase + path, {
    method: options.method || 'GET', headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(15000)
  });
  if (!resp.ok) {
    const detail = await resp.json().catch(()=>({}));
    throw Object.assign(new Error('Auth request failed'), {status:resp.status, code:detail.error_code || detail.code});
  }
  return resp.status === 204 ? {} : resp.json().catch(()=>({}));
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

function clearSession() {
  clearTimeout(expiryTimer);
  session = null;
  setAccount(null,0);
  render();
}

async function requestLink(event) {
  event.preventDefault();
  if (busy || session || !byId('accountForm').reportValidity()) return;
  if (location.origin !== new URL(pagesHome).origin || new URL('.',location.href).pathname !== new URL(pagesHome).pathname) {
    announce('Email sign-in is available on the published Folio site.', true); return;
  }
  const email = byId('email').value.trim();
  const create = mode === 'signup';
  busy = true; render(); announce('Requesting your email link…');
  let verifier;
  try {
    verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    // A confirmation email may open another tab in the same browser.
    localStorage.setItem(verifierKey, JSON.stringify({verifier,issued:Date.now()}));
    await api('/otp?redirect_to='+encodeURIComponent(pagesHome), {method:'POST',body:{
      email,create_user:create,code_challenge:base64url(new Uint8Array(digest)),code_challenge_method:'s256'
    }});
    announce(create ? 'Check your email and open the newest link in this browser to finish signup.' :
      'If this address can sign in, you’ll receive a link. Open the newest link in this browser.');
  } catch (error) {
    // Keep the verifier on an ambiguous network failure: the email may still arrive.
    if (error.status===429) announce('Too many requests. Please wait before requesting another link.',true);
    else if (error.code==='email_address_not_authorized') announce('Email delivery is currently limited to approved testers.',true);
    else if (!create && error.code==='otp_disabled') announce('If this address can sign in, you’ll receive a link. New to Folio? Choose Create account.');
    else announce('The email request could not be confirmed. Check your connection and inbox before retrying.',true);
  } finally {busy=false;render()}
}

async function finishSignIn(code) {
  busy = true; render(); announce('Verifying your email link…');
  try {
    const saved = JSON.parse(localStorage.getItem(verifierKey) || 'null');
    if (!saved || !Number.isFinite(saved.issued) || Date.now()<saved.issued || Date.now()-saved.issued>=oneHour ||
        !/^[A-Za-z0-9_-]{64}$/.test(saved.verifier))
      throw new Error('Missing verification request');
    const token = await api('/token?grant_type=pkce',{method:'POST',body:{auth_code:code,code_verifier:saved.verifier}});
    if (!token.access_token || !(Number(token.expires_in)>0)) throw new Error('Invalid session');
    const user = await api('/user',{accessToken:token.access_token});
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(user.id) || !user.email || !user.email_confirmed_at) throw new Error('Unconfirmed account');
    localStorage.removeItem(verifierKey);
    const duration = Math.min(Number(token.expires_in)*1000,2*oneHour);
    session = {token:token.access_token,email:user.email,until:Date.now()+duration};
    setAccount(user.id,session.until);
    expiryTimer=setTimeout(()=>{clearSession();announce('Your account session ended. Sign in again.')},duration);
    byId('email').value='';
    announce('Email verified. Your account session stays in this tab.');
  } catch {announce('This link could not be verified. Use the same browser and the latest email, or request a new link.',true)}
  finally {busy=false;render()}
}

async function signOut() {
  if (!session) return;
  const token = session.token;
  busy=true;clearSession();
  try {await api('/logout?scope=local',{method:'POST',accessToken:token});announce('Signed out.')}
  catch {announce('Signed out of this tab. Server sign-out could not be confirmed.',true)}
  finally {busy=false;render()}
}
for (const [id,next] of [['signIn','signin'],['signUp','signup']]) byId(id).onclick=()=>{
  mode=next; announce(''); render();byId('email').focus();
};
byId('accountForm').onsubmit=requestLink;
byId('signOut').onclick=signOut;
function checkExpiry(){if(session && Date.now()>=session.until){clearSession();announce('Your account session ended. Sign in again.')}}
window.addEventListener('focus',checkExpiry);
document.addEventListener('visibilitychange',checkExpiry);
window.addEventListener('pageshow',checkExpiry);
window.addEventListener('pagehide',clearSession);
const callback=new URL(location.href);
const code=callback.searchParams.get('code');
const failed=callback.searchParams.has('error') || /(?:error|access_token)=/.test(callback.hash);
if(code || failed){
  history.replaceState(null,'',location.pathname);
  if(code && !failed) finishSignIn(code);
  else {render();announce('This link could not be verified. Request a new email link.',true)}
} else render();
