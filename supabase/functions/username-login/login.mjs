const origin='https://folio-vault-pikalino.pages.dev';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'apikey, content-type','Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
const answer=(status,body)=>new Response(JSON.stringify(body),{status,headers});
async function readLogin(request){
  const reader=request.body?.getReader();
  if(!reader)throw Error();
  const decoder=new TextDecoder('utf-8',{fatal:true});let text='',bytes=0;
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      bytes+=value.length;if(bytes>4096){await reader.cancel();throw Error();}
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }finally{reader.releaseLock();}
}
export function createLoginHandler({url,anon,service},send=fetch){
  return async request=>{
    if(request.headers.get('origin')!==origin)return answer(403,{code:'invalid_credentials'});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method==='GET'){
      if(!url||!service)return answer(503,{available:false});
      try{
        const probe=await send(url+'/rest/v1/rpc/folio_login_target',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({login_name:''}),redirect:'error',signal:AbortSignal.timeout(4000)});
        return answer(probe.ok?200:503,{available:probe.ok});
      }catch{return answer(503,{available:false});}
    }
    if(request.method!=='POST')return answer(405,{code:'method'});
    if(!url||!anon||!service)return answer(503,{code:'username_unavailable'});
    let form;try{form=await readLogin(request);}catch{return answer(400,{code:'invalid_credentials'});}
    if(typeof form?.username!=='string'||!/^[a-zа-яёөү0-9_]{3,32}$/u.test(form.username)||
       typeof form.password!=='string'||form.password.length<1||form.password.length>256)return answer(401,{code:'invalid_credentials'});
    const post=(path,body,headers)=>send(url+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
    try{
      const lookup=await post('/rest/v1/rpc/folio_login_target',{login_name:form.username},{apikey:service,Authorization:'Bearer '+service});
      if(!lookup.ok)return answer(503,{code:'username_unavailable'});
      const [target]=await lookup.json();
      if(target?.status==='limited')return answer(429,{code:'rate_limited'});
      const known=target?.status==='found' && typeof target.address==='string' && !!target.account_id;
      const grant=await post('/auth/v1/token?grant_type=password',{email:known?target.address:'unassigned-login@folio.invalid',password:form.password},{apikey:anon});
      if(grant.status===429)return answer(429,{code:'rate_limited'});
      if(grant.status>=500)return answer(503,{code:'username_unavailable'});
      if(!grant.ok||!known)return answer(401,{code:'invalid_credentials'});
      const token=await grant.json();
      if(token.user?.id!==target.account_id||!token.access_token||!token.expires_in)return answer(401,{code:'invalid_credentials'});
      return answer(200,{access_token:token.access_token,expires_in:token.expires_in});
    }catch{return answer(503,{code:'username_unavailable'});}
  };
}
