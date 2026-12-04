import {CompactEncrypt} from './vendor/jose/jwe/compact/encrypt.js';
import {compactDecrypt} from './vendor/jose/jwe/compact/decrypt.js';

export const limits = Object.freeze({items:50, photo:2 * 1024 ** 2, vault:10 * 1024 ** 2});
export const kinds = ['Note','Receipt','Contact','Login','Photo'];
const utf8 = new TextEncoder();
const decode = new TextDecoder('utf-8', {fatal:true});
const passwordAlg = 'PBES2-HS512+A256KW';
const iterations = 250000;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
export const byteSize = value => utf8.encode(value).length;
function requireThat(ok, message) { if (!ok) throw Error(message); }
function exact(object, fields) {
  return object && typeof object === 'object' && Object.keys(object).sort().join('|') === fields.split(' ').sort().join('|');
}
function bounded(text, max) {
  requireThat(typeof text === 'string' && text.length <= max && byteSize(text) <= max, 'Content exceeds the size limit.');
}
export function validateItems(items) {
  requireThat(Array.isArray(items) && items.length <= limits.items, 'A vault can hold up to 50 items.');
  const ids = new Set();
  for (const item of items) {
    requireThat(exact(item,'id kind title body photo') && uuid.test(item.id) && !ids.has(item.id) && kinds.includes(item.kind), 'Invalid vault item.');
    ids.add(item.id);
    bounded(item.title,160); bounded(item.body,4096);
    requireThat(item.title.trim().length > 0, 'Give the item a title.');
    if (item.photo === null) continue;
    const prefix = 'data:image/webp;base64,';
    requireThat(typeof item.photo === 'string' && item.photo.startsWith(prefix) &&
      item.photo.length <= prefix.length + 4*Math.ceil(limits.photo/3), 'Each picture must fit in 2 MiB.');
    const raw = atob(item.photo.slice(prefix.length));
    requireThat(raw.length <= limits.photo && raw.slice(0,4) === 'RIFF' && raw.slice(8,12) === 'WEBP', 'Invalid picture.');
    const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    requireThat(view.getUint32(4,true)+8 === bytes.length, 'Invalid picture length.');
    // Folio stores a single, canvas-generated WebP image. Accept one bounded still frame only.
    let offset=12, frames=0;
    while (offset+8 <= bytes.length) {
      const tag = raw.slice(offset,offset+4), size = view.getUint32(offset+4,true), pos=offset+8;
      requireThat(pos+size <= bytes.length && ['VP8 ','VP8L','ALPH','VP8X'].includes(tag), 'Invalid picture frame.');
      let width, height;
      if (tag==='VP8 ') {
        requireThat(size>=10 && raw.slice(pos+3,pos+6)==='\x9d\x01\x2a','Invalid picture frame.');
        width=view.getUint16(pos+6,true)&16383; height=view.getUint16(pos+8,true)&16383; frames++;
      } else if (tag==='VP8L') {
        requireThat(size>=5 && bytes[pos]===47,'Invalid picture frame.');
        const bits=view.getUint32(pos+1,true); width=1+(bits&16383);height=1+((bits>>>14)&16383); frames++;
      } else if (tag==='VP8X') {
        requireThat(size===10 && !(bytes[pos]&2),'Animated pictures are unsupported.');
        const uint24 = i => bytes[i]+256*bytes[i+1]+65536*bytes[i+2];
        width=1+uint24(pos+4);height=1+uint24(pos+7);
      }
      if (width !== undefined) requireThat(width>0 && width<=1600 && height>0 && height<=1600, 'Invalid picture dimensions.');
      offset=pos+size+(size%2);
    }
    requireThat(offset===bytes.length && frames===1, 'Invalid picture frame.');
  }
}
function parseEnvelope(text, owner) {
  bounded(text, limits.vault);
  const env = JSON.parse(text);
  requireThat(exact(env,'v owner id pass recovery data') && env.v===1 && uuid.test(owner) && env.owner===owner && uuid.test(env.id), 'Backup does not match this account or format.');
  bounded(env.pass,1500);bounded(env.recovery,1000);bounded(env.data,limits.vault);
  return env;
}
function headerFor(env, role, alg) { return {alg,enc:'A256GCM',typ:'folio-v1',owner:env.owner,id:env.id,role}; }
async function encrypt(bytes, key, env, role, alg='dir') {
  const op=new CompactEncrypt(bytes).setProtectedHeader(headerFor(env,role,alg));
  if (alg===passwordAlg) op.setKeyManagementParameters({p2c:iterations});
  return op.encrypt(key);
}
async function decrypt(text, key, env, role, alg='dir') {
  const dot=text.indexOf('.');
  requireThat(dot>0 && dot<1024, 'Invalid encryption header.');
  const h=JSON.parse(atob(text.slice(0,dot).replaceAll('-','+').replaceAll('_','/')));
  const expected=headerFor(env,role,alg);
  requireThat(exact(h,Object.keys(expected).join(' ')+(alg===passwordAlg?' p2c p2s':'')) &&
    Object.entries(expected).every(([k,v])=>h[k]===v) &&
    (alg!=='dir' ? h.p2c===iterations && /^[\w-]{22}$/.test(h.p2s) : true), 'Invalid encryption parameters.');
  const result=await compactDecrypt(text,key,{keyManagementAlgorithms:[alg],contentEncryptionAlgorithms:['A256GCM'],maxPBES2Count:iterations});
  return result.plaintext;
}
async function binding(env) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify([env.pass,env.recovery])))));
}
async function asKey(bytes) {
  try { return await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']); }
  finally { bytes.fill(0); }
}
export async function createVault(owner, passphrase) {
  requireThat(uuid.test(owner),'Invalid account.');
  requireThat(typeof passphrase==='string' && passphrase.length>=16 && passphrase.length<=256, 'Use a vault passphrase of 16 to 256 characters.');
  const env={v:1,owner,id:crypto.randomUUID()};
  const master=crypto.getRandomValues(new Uint8Array(32));
  const recovery=crypto.getRandomValues(new Uint8Array(32));
  try {
    env.pass=await encrypt(master,utf8.encode(passphrase),env,'pass',passwordAlg);
    env.recovery=await encrypt(master,recovery,env,'recovery');
    const session={env,key:await asKey(master),items:[]};
    return {session,backup:await seal(session,[]),recoveryCode:hex(recovery)};
  } finally { master.fill(0);recovery.fill(0); }
}
export async function seal(session, items) {
  validateItems(items);
  const payload=JSON.stringify({binding:await binding(session.env),items});
  requireThat(byteSize(payload)<=limits.vault,'Encrypted vault exceeds 10 MiB.');
  const data=await encrypt(utf8.encode(payload),session.key,session.env,'data');
  const backup=JSON.stringify({...session.env,data});
  requireThat(byteSize(backup)<=limits.vault,'Encrypted vault exceeds 10 MiB.');
  return backup;
}
export async function openVault(text, owner, secret, useRecovery=false) {
  const env=parseEnvelope(text,owner);
  requireThat(typeof secret==='string' && secret.length<=256,'Invalid unlock secret.');
  if(useRecovery) requireThat(/^[a-f\d]{64}$/i.test(secret),'Invalid recovery code.');
  const credential=useRecovery ? Uint8Array.from(secret.match(/../g),s=>parseInt(s,16)) : utf8.encode(secret);
  try {
    const raw=await decrypt(useRecovery?env.recovery:env.pass,credential,env,useRecovery?'recovery':'pass',useRecovery?'dir':passwordAlg);
    const key=await asKey(raw);
    const bytes=await decrypt(env.data,key,env,'data');
    let payload;
    try { payload=JSON.parse(decode.decode(bytes)); } finally { bytes.fill(0); }
    requireThat(exact(payload,'binding items') && payload.binding===await binding(env),'Backup verification failed.');
    validateItems(payload.items);
    return {env,key,items:payload.items};
  } finally { credential.fill(0); }
}
