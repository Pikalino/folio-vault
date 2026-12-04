const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const home = 'https://pikalino.github.io/folio-vault/';
const auth = 'https://jmakolerxpfnhaxclvrr.supabase.co/auth/v1/';
const publicDir = path.resolve(__dirname, '../docs');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css'};

(async () => {
  const browser = await chromium.launch(process.env.FOLIO_BROWSER_PATH
    ? {executablePath:process.env.FOLIO_BROWSER_PATH,headless:true} : {channel:'msedge',headless:true});
  const context = await browser.newContext({viewport:{width:1280,height:850}});
  const page = await context.newPage();
  const issues = [], calls = [];
  page.on('pageerror', e=>issues.push(e.message));
  let failure = 0;
  await context.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(url.href.startsWith(home)){
      const name=url.pathname.slice('/folio-vault/'.length)||'index.html';
      if(!['index.html','guest-chat.html','vault.html','auth.js','styles.css'].includes(name)) return route.fulfill({status:404});
      return route.fulfill({contentType:types[path.extname(name)],body:fs.readFileSync(path.join(publicDir,name))});
    }
    if(!url.href.startsWith(auth)){issues.push('Unexpected request: '+url.origin);return route.abort()}
    const op=url.pathname.slice('/auth/v1/'.length);
    const req=route.request(),body=req.postDataJSON()||{};
    calls.push({op,url,body});
    assert.match(req.headers().apikey,/^sb_publishable_/);
    if(failure){const status=failure;failure=0;return route.fulfill({status,json:{error_code:'test_error'}})}
    if(op==='token')return route.fulfill({json:{access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}});
    if(op==='user')return route.fulfill({json:{id:'fixture-user',email:'tester@example.test',email_confirmed_at:'2026-12-04T00:00:00Z'}});
    if(op==='otp'||op==='logout')return route.fulfill({json:{}});
    issues.push('Unexpected API method: '+op);return route.abort();
  });
  try {
    await page.goto(home);
    const submit=page.locator('#submit'),status=page.locator('#status');
    await page.locator('#email').fill('tester@example.test');
    await submit.click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('If this address'));
    assert.equal(calls.at(-1).body.create_user,false);
    assert.equal(calls.at(-1).url.searchParams.get('redirect_to'),home);
    await page.locator('#signUp').click();await submit.click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('finish signup'));
    const request=calls.at(-1);assert.equal(request.body.create_user,true);
    const challenge=request.body.code_challenge;
    await page.goto(home+'?code=fixture-code');
    await page.locator('#identity').getByText('tester@example.test').waitFor();
    assert.equal(page.url(),home);
    const exchange=calls.find(x=>x.op==='token');
    assert.equal(exchange.body.auth_code,'fixture-code');
    assert.equal(createHash('sha256').update(exchange.body.code_verifier).digest('base64url'),challenge);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    await page.locator('#signOut').click();await status.getByText('Signed out.',{exact:true}).waitFor();
    assert.equal(calls.at(-1).op,'logout');
    await page.goto(home+'?code=stale');await status.getByText(/could not be verified/).waitFor();
    await page.locator('#email').fill('test@example.test');failure=429;await submit.click();await status.getByText(/Too many requests/).waitFor();
    console.log('Passed sign-in, distinct signup, PKCE challenge/exchange, callback cleanup, verified identity, sign-out, stale link and rate limit.');
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.getByRole('link',{name:/Try the guest chat/}).click();
    async function invite(){
      await page.getByRole('button',{name:'Create guest invite',exact:true}).click();
      await page.getByRole('button',{name:'Preview sending invite'}).click();
    }
    await invite();
    await page.locator('#guestName').fill('a'.repeat(33));await page.getByRole('button',{name:'Join chat'}).click();
    assert.match(await page.locator('#nameError').innerText(),/32/);
    const name='Энх <Mira>';
    await page.locator('#guestName').fill('  '+name+'  ');await page.getByRole('button',{name:'Join chat'}).click();
    assert.equal(await page.locator('#guestBadge').innerText(),name);
    await page.locator('#guest textarea').fill('Hello');await page.locator('#guest').getByRole('button',{name:'Send in preview'}).click();
    assert.equal(await page.locator('#owner .bubble small').innerText(),name+' · Guest');
    await page.getByRole('button',{name:'Preview chat expiry'}).click();assert.equal(await page.locator('#guestBadge').innerText(),'Guest');
    await page.getByRole('button',{name:'Restart demo'}).click();await invite();await page.getByRole('button',{name:'Join chat'}).click();
    assert.equal(await page.locator('#owner h2').innerText(),'Chat with Guest');
    await page.goto(home+'vault.html');await page.locator('#phrase').fill('folio-demo');await page.locator('#unlock').click();
    await page.locator('[data-page="chat"]').click();await page.locator('#owner h2').getByText('Invite a guest').waitFor();
    assert.deepEqual(issues,[]);
    console.log('Passed optional Unicode display names, length limit, role labels, expiry cleanup, anonymous fallback, vault navigation and four viewport widths.');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
