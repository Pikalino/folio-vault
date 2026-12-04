const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const origin='https://folio-vault-pikalino.pages.dev', auth='https://jmakolerxpfnhaxclvrr.supabase.co';
const root=path.resolve(__dirname,'../site');
const policy=fs.readFileSync(path.join(root,'_headers'),'utf8').split(/\r?\n/).filter(l=>l.includes(': ')).map(l=>l.trim().split(/: (.*)/s)).map(([k,v])=>[k,v]);
const browserPath=process.env.FOLIO_BROWSER_PATH;
(async()=>{
  const browser=await chromium.launch(browserPath?{headless:true,executablePath:browserPath}:{headless:true,channel:'msedge'});
  const errors=[],calls=[];
  const owner='11111111-1111-4111-8111-111111111111';
  async function client(width,user=owner) {
    const ctx=await browser.newContext({viewport:{width,height:850}});
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin){
        const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
        if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404});
        const ext=path.extname(file);
        return route.fulfill({headers:Object.fromEntries(policy),contentType:({'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript'})[ext],body:fs.readFileSync(file)});
      }
      if(url.origin!==auth)throw Error('Unexpected external request');
      calls.push(url.pathname);
      let json={};
      if(url.pathname.endsWith('/username-login'))json={available:false};
      else if(url.pathname.endsWith('/token')){
        assert.equal(url.searchParams.get('grant_type'),'password');assert.deepEqual(route.request().postDataJSON(),{email:'fixture@example.test',password:'synthetic account password'});json={access_token:'fixture',expires_in:14400};
      }else if(url.pathname.endsWith('/user'))json={id:user,email:'fixture@example.test',email_confirmed_at:'2026-01-01'};
      else if(!url.pathname.endsWith('/logout'))throw Error('Unexpected account route');
      return route.fulfill({contentType:'application/json',body:JSON.stringify(json)});
    });
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);
    await page.locator('#identifier').fill('fixture@example.test');await page.locator('#password').fill('synthetic account password');await page.locator('#submit').click();
    await page.locator('#unlock:enabled').waitFor();
    return {ctx,page};
  }
  try{
    const {ctx,page}=await client(390);
    const pass='long synthetic-only passphrase';
    await page.locator('#secret').fill(pass);await page.locator('#unlock').click();
    await page.locator('#recoveryValue:visible').waitFor();
    const recovery=await page.locator('#recoveryValue').inputValue();
    assert.equal(recovery.length,64);
    await page.locator('#hideRecovery').click();
    const picture=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=4;c.height=3;c.getContext('2d').fillRect(0,0,4,3);return c.toDataURL().split(',')[1];});
    await page.locator('#kind').selectOption('Receipt');await page.locator('#title').fill('Fictional receipt');await page.locator('#details').fill('Sample body');
    await page.locator('#picture').setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from(picture,'base64')});
    await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#vaultStatus').textContent!=='');
    assert.equal(await page.locator('#vaultStatus').textContent(),'Төхөөрөмжид хадгаллаа.');
    await page.getByText('Fictional receipt · Баримт',{exact:true}).waitFor();
    await page.locator('#entries summary').click();await page.locator('#entries img').waitFor();
    assert.ok(await page.locator('#entries img').evaluate(i=>i.complete && i.naturalWidth===4));
    await page.getByRole('button',{name:'Засах',exact:true}).click();await page.locator('#details').fill('Revised sample body');await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#entries p')?.textContent==='Revised sample body');
    const saved=await page.evaluate(async user=>(await import('/storage.mjs')).readVault(user),owner);
    assert.ok(!saved.includes('Fictional receipt')&&!saved.includes('Revised sample')&&!saved.includes(recovery));
    await page.locator('#export').click();await page.locator('#verifySecret').fill('wrong secret');
    await page.locator('#verifySubmit').click();await page.getByText(/Санг нээх эсвэл хадгалах/).waitFor();
    const dl=page.waitForEvent('download');await page.locator('#verifySecret').fill(pass);await page.locator('#verifySubmit').click();const downloaded=await dl;
    assert.equal(fs.readFileSync(await downloaded.path(),'utf8'),saved);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#lock').click();await page.locator('#unlock:enabled').waitFor();
    assert.equal(await page.locator('#entries').textContent(),'');assert.equal(await page.locator('#details').inputValue(),'');
    await page.locator('#secret').fill('wrong');await page.locator('#unlock').click();await page.getByText(/Санг нээх эсвэл хадгалах/).waitFor();
    await page.locator('#secret').fill(pass);await page.locator('#unlock').click();await page.locator('#entries summary').waitFor();
    await page.clock.install();await page.clock.fastForward(2*3600000+25);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('#accountForm:visible').waitFor();
    assert.equal(await page.locator('#entries').textContent(),'');
    await ctx.close();
    const {ctx:second,page:p}=await client(1100);
    const restoreFile=buffer=>p.locator('#restore').setInputFiles({name:'backup.folio',mimeType:'application/json',buffer});
    await restoreFile(Buffer.alloc(10*1024*1024+1));await p.locator('#secret').fill(pass);await p.locator('#unlock').click();await p.getByText('Нөөц файлын хэмжээ 10 МиБ-аас хэтэрсэн байна.').waitFor();
    await restoreFile(Buffer.from(saved));await p.locator('#recover').check();await p.locator('#secret').fill(recovery);await p.locator('#unlock').click();await p.locator('#entries summary').click();
    assert.equal(await p.locator('#entries p').textContent(),'Revised sample body');
    assert.equal(await p.locator('#entries img').getAttribute('alt'),'Fictional receipt — зураг');
    const limits=await p.evaluate(async()=>{
      const {createVault,seal,limits,validateItems}=await import('/vault-crypto.mjs');
      const {toPicture,canvasPicture}=await import('/photo.mjs');
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1200;
      const g=canvas.getContext('2d'),im=g.createImageData(1200,1200);
      for(let i=0;i<im.data.length;i+=65536)crypto.getRandomValues(im.data.subarray(i,i+65536));
      for(let i=3;i<im.data.length;i+=4)im.data[i]=255;
      g.putImageData(im,0,0);const photo=await canvasPicture(canvas);
      const {session}=await createVault(crypto.randomUUID(),'synthetic capacity check');
      const row=()=>({id:crypto.randomUUID(),kind:'Photo',title:'Test',body:'',photo});
      const rows=[row()];validateItems(rows);
      let accepted=0,reason;
      while(rows.length<16){try{await seal(session,rows);accepted=rows.length;}catch(e){reason=e.message;break;}rows.push(row());}
      let sourceLimit=false;try{await toPicture(new File([new Uint8Array(limits.photo+1)],'x.png'));}catch(e){sourceLimit=e.message.includes('2 MiB');}
      return {accepted,reason,sourceLimit};
    });
    assert.ok(limits.accepted>0);assert.match(limits.reason,/10 MiB/);assert.ok(limits.sourceLimit);
    const race=await p.evaluate(async()=>{
      const {readVault,writeVault}=await import('/storage.mjs');const key=crypto.randomUUID();
      const wins=await Promise.allSettled(['A','B'].map(v=>writeVault(key,null,v,()=>true)));
      return [wins.filter(r=>r.status==='fulfilled').length,await readVault(key)];
    });
    assert.equal(race[0],1);assert.ok(['A','B'].includes(race[1]));
    p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Устгах',exact:true}).click();await p.getByText(/0 \/ 50 бичлэг/).waitFor();
    await p.locator('#signOut').click();await p.locator('#accountForm:visible').waitFor();assert.equal(await p.locator('#entries').textContent(),'');
    await second.close();
    const login=await client(420), lp=login.page;
    await lp.locator('#secret').fill(pass);await lp.locator('#unlock').click();await lp.locator('#record:visible').waitFor();
    await lp.locator('#kind').selectOption('Login');await lp.locator('#title').fill('Synthetic account');await lp.locator('#details').fill('fictional testing secret');await lp.locator('#save').click();
    await lp.locator('#entries summary').click();assert.equal(await lp.locator('#entries p').textContent(),'');
    await lp.getByRole('button',{name:'Нэвтрэх мэдээллийг харах'}).click();await lp.locator('#verifySecret').fill(pass);await lp.locator('#verifySubmit').click();
    await lp.getByText('fictional testing secret',{exact:true}).waitFor();
    await lp.locator('#entries summary').click();await lp.waitForFunction(()=>document.querySelector('#entries p').textContent==='');
    const sibling=await login.ctx.newPage();await sibling.goto(origin);
    await sibling.evaluate(user=>{const c=new BroadcastChannel('folio-lock-v1');c.postMessage({lock:user});c.close();},owner);
    await lp.locator('#unlock:enabled').waitFor();
    await lp.clock.install();await lp.locator('#secret').fill(pass);await lp.locator('#unlock').click();await lp.locator('#idleLock').check();await lp.clock.fastForward(15*60000+1100);await lp.locator('#unlock:enabled').waitFor();
    await login.ctx.close();
    const other=await client(390,'22222222-2222-4222-8222-222222222222');
    await other.page.locator('#restore').setInputFiles({name:'backup.folio',mimeType:'application/json',buffer:Buffer.from(saved)});
    await other.page.locator('#secret').fill(pass);await other.page.locator('#unlock').click();await other.page.getByText(/Санг нээх эсвэл хадгалах/).waitFor();await other.ctx.close();
    assert.deepEqual(errors,[]);assert.ok(calls.includes('/auth/v1/user'));
    console.log('PASS: desktop and 390px phone, password sign-in, photo, edit, reauthenticated export and login reveal, manual/idle/cross-tab lock, expiry, clean-device recovery, quotas, concurrent write, delete and cross-account isolation.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
