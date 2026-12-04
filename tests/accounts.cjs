const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../site'),origin='https://folio-vault-pikalino.pages.dev';
const service='https://jmakolerxpfnhaxclvrr.supabase.co';
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.FOLIO_BROWSER_PATH});
  try{
    const ctx=await browser.newContext({viewport:{width:360,height:800}});
    const page=await ctx.newPage(),calls=[],errors=[];let directory=true, rejectPassword=false;
    const used=new Set(),invite='1'.repeat(56),recovery='2'.repeat(56);
    const setup=(kind,token)=>origin+'/#setup='+kind+'&token_hash='+token;
    page.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin===origin){
        const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
        if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404});
        return route.fulfill({path:file,contentType:({'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html','.css':'text/css'})[path.extname(file)]});
      }
      assert.equal(u.origin,service);const body=route.request().postDataJSON(),token={access_token:'test-access',expires_in:3600};
      const key=u.pathname+u.search;calls.push({key,body,method:route.request().method()});
      assert.ok(!['/auth/v1/signup','/auth/v1/recover','/auth/v1/otp'].includes(u.pathname));
      let response={},status=200;
      if(u.pathname.endsWith('/verify')){
        const hash=body.token_hash, expected=body.type==='invite'?invite:recovery;
        if(hash!==expected || used.has(hash)){status=403;response={error_code:'otp_expired'};}
        else {used.add(hash);response=token;}
      }else if(u.pathname.endsWith('/user') && route.request().method()==='PUT' && rejectPassword){
        rejectPassword=false;status=422;response={error_code:'weak_password'};
      }else if(u.pathname.endsWith('username-login') && route.request().method()==='GET')response={available:directory};
      else if(u.pathname.endsWith('/user')&&route.request().method()==='GET')response={id:'11111111-1111-4111-8111-111111111111',email_confirmed_at:'2026-01-01',email:'demo@example.test'};
      else if(u.pathname.endsWith('username-login')||u.pathname.endsWith('/token')){
        if(body.password==='incorrect'){status=400;response={error_code:'invalid_credentials'};}else response=token;
      }
      return route.fulfill({status,contentType:'application/json',body:JSON.stringify(response)});
    });
    await page.goto(origin);assert.equal(await page.locator('html').getAttribute('lang'),'mn');assert.equal(await page.locator('header .appTitle').textContent(),'Хувийн сан');
    const openAccount=async()=>{if(!await page.locator('#accountMenu').evaluate(menu=>menu.open))await page.locator('#accountMenu > summary').click();};
    const signOut=async()=>{await openAccount();await page.locator('#signOut').click();};
    const click=id=>page.locator('#'+id).click(), fill=(id,value)=>page.locator('#'+id).fill(value);
    assert.doesNotMatch(await page.locator('body').innerText(),/туршилтын хувилбар|жишээ мэдээлэл/i);
    assert.equal(await page.locator('#signUp').count(),0);
    await click('forgot');await page.getByText(/Админтай хувийн сувгаар/).waitFor();
    await page.goto(setup('invite',invite));await page.locator('#submit').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(calls.filter(c=>c.key.endsWith('/verify')).length,0);
    assert.equal(await page.locator('#cabinet').isVisible(),false);
    await fill('password','synthetic test pass');await click('showPassword');await click('submit');
    await page.getByText(/Нууц үг хадгалагдлаа/).waitFor();
    assert.deepEqual(calls.find(c=>c.key.endsWith('/verify')).body,{type:'invite',token_hash:invite});
    assert.equal(await page.locator('#cabinet').isVisible(),false);
    await page.goto(setup('invite',invite));await fill('password','synthetic test pass');await click('submit');await page.getByText(/Холбоос хүчингүй/).waitFor();
    await fill('identifier','demo@example.test');await fill('password','synthetic test pass');await click('submit');await page.locator('#unlock:enabled').waitFor();
    await openAccount();await page.locator('#profile summary').click();await fill('handle','Бат_123');await page.locator('#handleForm button').click();await page.getByText('Нэвтрэх нэр хадгалагдлаа.').waitFor();
    assert.equal(calls.find(x=>x.key.endsWith('folio_set_username')).body.new_name,'бат_123');
    await signOut();await page.locator('#submit:enabled').waitFor();
    await fill('identifier','БАТ_123');await fill('password','incorrect');await click('submit');await page.getByText(/нууц үг буруу байна/).waitFor();
    await fill('password','synthetic test pass');await click('submit');await page.locator('#signed:visible').waitFor();
    assert.ok(calls.find(x=>x.key.endsWith('username-login')&&x.body?.username==='бат_123'));
    await signOut();await page.locator('#submit:enabled').waitFor();await click('forgot');
    await page.getByText(/Админтай хувийн сувгаар/).waitFor();
    await page.goto(setup('recovery',recovery));await page.getByRole('button',{name:'Нууц үг хадгалах'}).waitFor();
    assert.equal(await page.locator('#cabinet').isVisible(),false);
    rejectPassword=true;await fill('password','synthetic rejected password');await click('submit');await page.getByText(/урт нууц үг/).waitFor();
    await fill('password','new synthetic password');await click('submit');await page.getByText(/Нууц үг хадгалагдлаа/).waitFor();
    assert.equal(calls.filter(c=>c.body?.token_hash===recovery).length,1);
    const storage=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));assert.ok(!storage.includes(invite)&&!storage.includes(recovery));
    assert.ok(calls.find(x=>x.method==='PUT'&&x.key.endsWith('/user')&&x.body.password==='new synthetic password'));
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('synthetic')),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    directory=false;
    await page.goto(origin);await fill('identifier','demo@example.test');await fill('password','synthetic test pass');await click('submit');await page.locator('#unlock:enabled').waitFor();
    await openAccount();await page.getByText('Энэ төхөөрөмжид нэвтрэх нэр хадгалах').click();await fill('handle','Наран');await page.locator('#handleForm button').click();
    await page.getByText('Нэвтрэх нэрийг энэ төхөөрөмжид хадгаллаа.').waitFor();
    await signOut();await page.locator('#submit:enabled').waitFor();
    await page.reload();await fill('identifier','НАРАН');await fill('password','synthetic test pass');await click('submit');await page.locator('#unlock:enabled').waitFor();
    assert.equal(calls.filter(x=>x.key.includes('grant_type=password')).at(-1).body.email,'demo@example.test');
    await signOut();await page.locator('#submit:enabled').waitFor();await click('forgetHandle');
    await fill('identifier','Наран');await fill('password','synthetic test pass');await click('submit');await page.getByText(/ийм нэр хадгалаагүй/).waitFor();
    await page.goto(setup('invite','bad'));await page.getByText(/Холбоос хүчингүй/).waitFor();assert.equal(new URL(page.url()).hash,'');
    await page.goto(origin+'/404.html');await page.getByRole('heading',{name:'Хуудас олдсонгүй'}).waitFor();
    assert.deepEqual(errors,[]);console.log('PASS: Private invite and recovery, deliberate redemption, replay rejection, password retry, no email requests, named login and mobile Mongolian screens.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
