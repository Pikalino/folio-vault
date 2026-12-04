let connection;
function database() {
  if (!connection) connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open('folio-local-v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('vaults');
    request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();connection=null};resolve(request.result)};
    request.onerror=()=>{connection=null;reject(request.error)};
  });
  return connection;
}
export async function readVault(owner) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const req=db.transaction('vaults').objectStore('vaults').get(owner);
    req.onsuccess=()=>resolve(req.result??null);
    req.onerror=()=>reject(req.error);
  });
}
export async function writeVault(owner,previous,next,stillUnlocked) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('vaults','readwrite');
    const store=tx.objectStore('vaults'), req=store.get(owner);
    req.onsuccess=()=>{
      if (!stillUnlocked() || (req.result??null)!==previous) { tx.abort();return; }
      store.put(next,owner);
    };
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(Error('Vault changed or locked. Lock and reopen it to continue.'));
    tx.onerror=()=>reject(Error('Device storage could not save this change.'));
  });
}
