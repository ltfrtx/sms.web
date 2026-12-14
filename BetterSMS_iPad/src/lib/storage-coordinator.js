/* Serialize same-origin state updates between 1.5+ tabs. No records are stored in IndexedDB. */
(function attachStorageCoordinator(root) {
 'use strict';
 function create(){
  let tail=Promise.resolve(),dbPromise=null;
  function database(){
   if(dbPromise)return dbPromise;
   dbPromise=new Promise((resolve,reject)=>{
    if(!root.indexedDB){reject(Error('此瀏覽器沒有安全的分頁協調功能。'));return;}
    let request;try{request=root.indexedDB.open('betterSmsIpadLocalLockV1',1);}catch(error){reject(error);return;}
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('lock'))request.result.createObjectStore('lock');};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
    request.onerror=()=>reject(request.error||Error('無法開啟分頁協調儲存。'));
    request.onblocked=()=>reject(Error('分頁協調被其他頁面阻擋。'));
   }).catch(error=>{dbPromise=null;throw error;});return dbPromise;
  }
  async function viaDatabase(operation){
   const db=await database();return new Promise((resolve,reject)=>{
    let transaction,result,operationError;
    try{transaction=db.transaction('lock','readwrite');const store=transaction.objectStore('lock'),request=store.get('state');
     request.onsuccess=()=>{try{result=operation();if(result&&typeof result.then==='function')throw Error('State operation must be synchronous.');store.put(0,'state');}catch(error){operationError=error;try{transaction.abort();}catch(_){}}};
     request.onerror=()=>{operationError=request.error;};
    }catch(error){reject(error);return;}
    transaction.oncomplete=()=>resolve(result);transaction.onabort=()=>reject(operationError||transaction.error||Error('分頁協調已取消。'));
    transaction.onerror=()=>{};
   });
  }
  // Always use the same IndexedDB lock, even if Web Locks also exists; mixing
  // two locking schemes across tabs would not serialize their writes.
  async function acquire(operation){return viaDatabase(operation);}
  function run(operation){const result=tail.catch(()=>{}).then(()=>acquire(operation));tail=result.catch(()=>{});return result;}
  return {run};
 }
 root.BetterSMSStorageCoordinator={create};
})(globalThis);
