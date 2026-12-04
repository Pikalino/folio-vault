import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoginHandler} from '../supabase/functions/username-login/login.mjs';
const origin='https://folio-vault-pikalino.pages.dev', password='synthetic password';
const make=(name='бат_123',site=origin)=>new Request(origin,{method:'POST',headers:{origin:site},body:JSON.stringify({username:name,password})});
function fixture(target='found',opts={}){
  const requests=[];
  const handler=createLoginHandler({url:'https://test.invalid',service:'server-key',anon:'public-key'},async(url,init)=>{
    const body=JSON.parse(init.body);requests.push({url,body,headers:init.headers});
    if(url.includes('/rpc/'))return Response.json([{status:target,account_id:'id',address:'sample@example.test'}]);
    return Response.json({access_token:'access',refresh_token:'private-refresh',expires_in:3600,user:{id:opts.id??'id'}},{status:opts.status??200});
  });
  return {handler,requests};
}
test('resolves a private username only server-side and returns a short-lived session',async()=>{
  const {handler,requests}=fixture();
  const resp=await handler(make());assert.equal(resp.status,200);assert.equal(resp.headers.get('Cache-Control'),'no-store');
  assert.deepEqual(await resp.json(),{access_token:'access',expires_in:3600});
  assert.deepEqual(requests[0].body,{login_name:'бат_123'});assert.equal(requests[0].headers.apikey,'server-key');
  assert.deepEqual(requests[1].body,{email:'sample@example.test',password});assert.equal(requests[1].headers.apikey,'public-key');
});
test('unknown handle, mismatched account and wrong password share a generic failure',async()=>{
  for(const mock of [fixture('absent'),fixture('found',{id:'another account'}),fixture('found',{status:400})]){
    const resp=await mock.handler(make());assert.equal(resp.status,401);assert.deepEqual(await resp.json(),{code:'invalid_credentials'});
  }
});
test('limits, disallowed origin, invalid form and preflight',async()=>{
  const {handler,requests}=fixture('limited');assert.equal((await handler(make())).status,429);assert.equal(requests.length,1);
  assert.equal((await handler(make('foo','https://wrong.invalid'))).status,403);
  assert.equal((await handler(make('x'))).status,401);
  assert.equal((await handler(make('x'.repeat(5000)))).status,400);
  assert.equal((await handler(new Request(origin,{method:'OPTIONS',headers:{origin}}))).status,204);
  assert.equal(requests.length,1);
});
