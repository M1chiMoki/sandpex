// Memory-only, authorization-scoped signing queue. No images are modified or
// stored in localStorage. Concurrent views of an original reuse one signed URL.
export function createMediaSigner({scope,sign,validate,now=()=>Date.now(),ttl=25*60000,batchSize=50,cacheLimit=1200}){
 let active=scope(),generation=0,timer=null,queue=[],cache=new Map(),pending=new Map();
 const sync=()=>{const current=scope();if(current!==active){active=current;generation++;cache.clear()}return generation};
 const key=(bucket,path)=>bucket+'\n'+path;
 function resolve(bucket,path,{force=false}={}){
  const current=sync(),k=key(bucket,path),cached=cache.get(k),id=current+'\n'+k;
  if(!force&&cached&&cached.until>now()){cache.delete(k);cache.set(k,cached);return Promise.resolve(cached.url)}
  if(force)cache.delete(k);
  if(pending.has(id))return pending.get(id).promise;
  let ok,fail;const promise=new Promise((yes,no)=>{ok=yes;fail=no});
  const entry={id,k,bucket,path,scope:current,promise,ok,fail};pending.set(id,entry);queue.push(entry);
  if(timer===null)timer=setTimeout(flush,0);return promise
 }
 function finish(e,url,error){pending.delete(e.id);if(error||sync()!==e.scope){e.fail(error||Error('Сессия изменилась'));return}cache.set(e.k,{url,until:now()+ttl});while(cache.size>cacheLimit)cache.delete(cache.keys().next().value);e.ok(url)}
 async function flush(){
  timer=null;const work=queue;queue=[];const groups=new Map();
  for(const e of work){if(e.scope!==sync()){finish(e,null,Error('Сессия изменилась'));continue}const group=groups.get(e.bucket)||[];group.push(e);groups.set(e.bucket,group)}
  const batches=[];for(const [bucket,entries] of groups)for(let i=0;i<entries.length;i+=batchSize)batches.push({bucket,entries:entries.slice(i,i+batchSize)});
  let cursor=0;async function worker(){while(cursor<batches.length){const {bucket,entries}=batches[cursor++];try{
   const {data,error}=await sign(bucket,entries.map(e=>e.path));if(error)throw error;
   const byPath=new Map((data||[]).map(d=>[d.path,d]));for(const e of entries){const d=byPath.get(e.path);if(d?.error||!d?.signedUrl||!validate(d.signedUrl))finish(e,null,Error('Вложение недоступно'));else finish(e,d.signedUrl)}
  }catch(err){for(const e of entries)finish(e,null,err)}}}
  await Promise.all(Array.from({length:Math.min(3,batches.length)},worker))
 }
 return {resolve,sync};
}
