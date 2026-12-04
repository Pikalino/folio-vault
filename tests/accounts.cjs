const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../site'),origin='https://folio-vault-pikalino.pages.dev';
const service='https://jmakolerxpfnhaxclvrr.supabase.co';
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.FOLIO_BROWSER_PATH});
  try{
    const ctx=await browser.newContext({viewport:{width:360,height:800}});
    const page=await ctx.newPage(),calls=[],errors=[];let directory=true, limitNextSignup=false;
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
      if(limitNextSignup && u.pathname.endsWith('/signup')){
        limitNextSignup=false;
        return route.fulfill({status:429,headers:{'Content-Type':'application/json','Retry-After':'90','Access-Control-Expose-Headers':'Retry-After'},body:JSON.stringify({error_code:'over_email_send_rate_limit'})});
      }
      let response={},status=200;
      if(u.pathname.endsWith('username-login') && route.request().method()==='GET')response={available:directory};
      else if(u.pathname.endsWith('/user')&&route.request().method()==='GET')response={id:'11111111-1111-4111-8111-111111111111',email_confirmed_at:'2026-01-01',email:'demo@example.test'};
      else if(u.pathname.endsWith('username-login')||u.pathname.endsWith('/token')){
        if(body.password==='incorrect'){status=400;response={error_code:'invalid_credentials'};}else response=token;
      }
      return route.fulfill({status,contentType:'application/json',body:JSON.stringify(response)});
    });
    await page.goto(origin);assert.equal(await page.locator('html').getAttribute('lang'),'mn');assert.equal(await page.locator('header').textContent(),'Хувийн сан');
    const click=id=>page.locator('#'+id).click(), fill=(id,value)=>page.locator('#'+id).fill(value);
    assert.doesNotMatch(await page.locator('body').innerText(),/туршилтын хувилбар|жишээ мэдээлэл/i);
    await click('signUp');await fill('identifier','demo@example.test');await fill('password','synthetic test pass');
    await click('showPassword');assert.equal(await page.locator('#password').getAttribute('type'),'text');await click('submit');
    await page.getByText(/Имэйлээ шалгана уу/).waitFor();
    assert.ok(calls.find(x=>x.key.includes('/signup?')&&x.body.code_challenge_method==='s256'));
    const accepted=await page.evaluate(()=>localStorage.getItem('folio-vault.auth.pkce.v1'));
    await page.clock.install();limitNextSignup=true;
    await click('signUp');await fill('password','synthetic test pass');await click('submit');
    await page.getByText(/Имэйл илгээх хязгаарт хүрлээ/).waitFor();
    assert.equal(await page.locator('#submit').isDisabled(),true);
    assert.match(await page.locator('#submit').innerText(),/цагаас дахин оролдох/);
    assert.equal(await page.evaluate(()=>localStorage.getItem('folio-vault.auth.pkce.v1')),accepted);
    const afterLimit=calls.filter(c=>c.key.includes('/signup?')).length;
    await page.locator('#accountForm').evaluate(form=>form.requestSubmit());
    await page.reload();await click('signUp');assert.equal(await page.locator('#submit').isDisabled(),true);
    await click('signIn');assert.equal(await page.locator('#submit').isEnabled(),true);
    await click('forgot');assert.equal(await page.locator('#submit').isDisabled(),true);
    await page.clock.fastForward(91000);await page.locator('#submit:enabled').waitFor();
    assert.equal(calls.filter(c=>c.key.includes('/signup?')).length,afterLimit);
    await page.goto(origin+'/?code=test-signup');await page.locator('#unlock:enabled').waitFor();assert.equal(new URL(page.url()).search,'');
    assert.equal(calls.find(c=>c.key.includes('grant_type=pkce')).body.code_verifier,JSON.parse(accepted).verifier);
    await page.locator('#profile summary').click();await fill('handle','Бат_123');await page.locator('#handleForm button').click();await page.getByText('Нэвтрэх нэр хадгалагдлаа.').waitFor();
    assert.equal(calls.find(x=>x.key.endsWith('folio_set_username')).body.new_name,'бат_123');
    await click('signOut');await page.locator('#submit:enabled').waitFor();
    await fill('identifier','БАТ_123');await fill('password','incorrect');await click('submit');await page.getByText(/нууц үг буруу байна/).waitFor();
    await fill('password','synthetic test pass');await click('submit');await page.locator('#signed:visible').waitFor();
    assert.ok(calls.find(x=>x.key.endsWith('username-login')&&x.body?.username==='бат_123'));
    await click('signOut');await page.locator('#submit:enabled').waitFor();await click('forgot');
    await fill('identifier','demo@example.test');await click('submit');await page.getByText(/сэргээх холбоос очно/).waitFor();
    await page.goto(origin+'/?code=test-recovery');await page.getByRole('button',{name:'Нууц үг хадгалах'}).waitFor();
    assert.equal(await page.locator('#cabinet').isVisible(),false);
    await fill('password','new synthetic password');await click('submit');await page.getByText(/Нууц үг шинэчлэгдлээ/).waitFor();
    assert.ok(calls.find(x=>x.method==='PUT'&&x.key.endsWith('/user')&&x.body.password==='new synthetic password'));
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('synthetic')),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    directory=false;
    await page.goto(origin);await fill('identifier','demo@example.test');await fill('password','synthetic test pass');await click('submit');await page.locator('#unlock:enabled').waitFor();
    await page.getByText('Энэ төхөөрөмжид нэвтрэх нэр хадгалах').click();await fill('handle','Наран');await page.locator('#handleForm button').click();
    await page.getByText('Нэвтрэх нэрийг энэ төхөөрөмжид хадгаллаа.').waitFor();
    await click('signOut');await page.locator('#submit:enabled').waitFor();
    await page.reload();await fill('identifier','НАРАН');await fill('password','synthetic test pass');await click('submit');await page.locator('#unlock:enabled').waitFor();
    assert.equal(calls.filter(x=>x.key.includes('grant_type=password')).at(-1).body.email,'demo@example.test');
    await click('signOut');await page.locator('#submit:enabled').waitFor();await click('forgetHandle');
    await fill('identifier','Наран');await fill('password','synthetic test pass');await click('submit');await page.getByText(/ийм нэр хадгалаагүй/).waitFor();
    await page.goto(origin+'/404.html');await page.getByRole('heading',{name:'Хуудас олдсонгүй'}).waitFor();
    assert.deepEqual(errors,[]);console.log('PASS: Mongolian account screens without sample notice, signup throttling, preserved confirmation link and callback, named login, bad password, recovery, mobile width, logo removal and 404.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
