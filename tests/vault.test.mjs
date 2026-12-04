import test from 'node:test';
import assert from 'node:assert/strict';
import {byteSize,createVault,limits,openVault,seal,validateItems} from '../site/vault-crypto.mjs';
const owner=crypto.randomUUID(), pass='correct synthetic vault passphrase';
const created=await createVault(owner,pass);
const record=()=>({id:crypto.randomUUID(),kind:'Note',title:'Sample receipt',body:'A fictional private note',photo:null});
const item=record(), saved=await seal(created.session,[item]);
test('passphrase and independent recovery open the encrypted record',async()=>{
  for(const [secret,useRecovery] of [[pass,false],[created.recoveryCode,true]])
    assert.deepEqual((await openVault(saved,owner,secret,useRecovery)).items,[item]);
  for(const privateText of [pass,created.recoveryCode,item.title,item.body])assert.ok(!saved.includes(privateText));
});
test('wrong account, wrong passphrase and wrong recovery fail',async()=>{
  await assert.rejects(openVault(saved,crypto.randomUUID(),pass));
  await assert.rejects(openVault(saved,owner,'wrong passphrase'));
  await assert.rejects(openVault(saved,owner,'0'.repeat(64),true));
});
test('modified data, dropped fields and swapped recovery are rejected',async()=>{
  const source=JSON.parse(saved), parts=source.data.split('.');
  parts[3]=(parts[3][0]==='A'?'B':'A')+parts[3].slice(1);
  for(const env of [{...source,data:parts.join('.')},{...source,pass:undefined},{...source,recovery:(await createVault(owner,pass)).session.env.recovery}])
    await assert.rejects(openVault(JSON.stringify(env),owner,pass));
});
test('item count and UTF-8 sizes are checked before storage',async()=>{
  const fifty=Array.from({length:50},record);
  assert.equal((await openVault(await seal(created.session,fifty),owner,pass)).items.length,50);
  await assert.rejects(seal(created.session,[...fifty,record()]),/50 items/);
  assert.doesNotThrow(()=>validateItems([{...item,body:'é'.repeat(2048)}]));
  assert.throws(()=>validateItems([{...item,body:'é'.repeat(2049)}]));
  assert.throws(()=>validateItems([item,item]));
});
test('oversize backups and embedded pictures are rejected',async()=>{
  await assert.rejects(openVault('a'.repeat(limits.vault+1),owner,pass));
  const photo='data:image/webp;base64,'+'A'.repeat(4*Math.ceil(limits.photo/3)+4);
  assert.throws(()=>validateItems([{...item,photo}]),/2 MiB/);
  assert.equal(byteSize('é'),2);
});
test('new vault rejects short passphrases',async()=>{await assert.rejects(createVault(owner,'short'));});
