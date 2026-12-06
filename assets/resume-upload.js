import {state} from './common.js?v=78';
import {CONFIG} from './config.js';
const CHUNK=6*1024*1024,wait=ms=>new Promise(r=>setTimeout(r,ms)),encoder=new TextEncoder();
const b64=s=>{let str='';for(const byte of encoder.encode(String(s)))str+=String.fromCharCode(byte);return btoa(str)};
const endpoint=new URL(CONFIG.supabaseUrl);endpoint.hostname=endpoint.hostname.replace('.supabase.co','.storage.supabase.co');endpoint.pathname='/storage/v1/upload/resumable';
const fingerprint=(bucket,path,file)=>'sandpex-tus:'+bucket+':'+path+':'+file.size+':'+file.lastModified;
function storageGet(k){try{return localStorage.getItem(k)}catch{return null}}function storageSet(k,v){try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k)}catch{}}
async function auth(){const {data,error}=await state.db.auth.getSession();if(error||!data.session?.access_token)throw Error('Сессия истекла, войдите снова');return {Authorization:'Bearer '+data.session.access_token,'Tus-Resumable':'1.0.0'}}
function validateUrl(url){const u=new URL(url,endpoint);if(u.origin!==endpoint.origin||!u.pathname.startsWith('/storage/v1/upload/resumable/'))throw Error('Недопустимый адрес загрузки');return u.href}
export async function uploadWithResume(bucket,path,file,{contentType=file.type,cacheControl='60',onProgress=()=>{}}={}){
 if(file.size<CHUNK){const {error}=await state.db.storage.from(bucket).upload(path,file,{contentType,cacheControl,upsert:false});if(error)throw error;onProgress(file.size,file.size);return}
 const key=fingerprint(bucket,path,file);let url=storageGet(key),offset=0;
 const readOffset=async()=>{const r=await fetch(validateUrl(url),{method:'HEAD',headers:await auth()});if(r.status===404||r.status===410)return null;if(!r.ok)throw Error('Не удалось проверить загрузку ('+r.status+')');const n=Number(r.headers.get('Upload-Offset'));if(!Number.isInteger(n)||n<0||n>file.size)throw Error('Неверная позиция загрузки');return n};
 if(url){try{const n=await readOffset();if(n===null){url=null;storageSet(key,null)}else offset=n}catch(e){throw e}}
 if(!url){const meta={bucketName:bucket,objectName:path,contentType,cacheControl},r=await fetch(endpoint.href,{method:'POST',headers:{...await auth(),'Upload-Length':String(file.size),'Upload-Metadata':Object.entries(meta).map(([k,v])=>k+' '+b64(v)).join(','),'x-upsert':'false'}});if(!r.ok)throw Error('Не удалось начать загрузку ('+r.status+')');url=validateUrl(r.headers.get('Location'));storageSet(key,url);offset=0}
 onProgress(offset,file.size);let failures=0;
 while(offset<file.size){const end=Math.min(offset+CHUNK,file.size);try{const r=await fetch(url,{method:'PATCH',headers:{...await auth(),'Content-Type':'application/offset+octet-stream','Upload-Offset':String(offset)},body:file.slice(offset,end)});if(!r.ok)throw Error('Загрузка прервана ('+r.status+')');const n=Number(r.headers.get('Upload-Offset'));if(!Number.isInteger(n)||n<=offset||n>file.size)throw Error('Неверная позиция загрузки');offset=n;failures=0;onProgress(offset,file.size)}catch(e){if(++failures>4)throw e;await wait(700*failures);try{const n=await readOffset();if(n===null){storageSet(key,null);throw Error('Срок загрузки истёк, повторите отправку')}offset=n;onProgress(offset,file.size)}catch(e){if(failures>=4)throw e}}}
 storageSet(key,null);
}
