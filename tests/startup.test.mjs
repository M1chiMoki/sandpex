import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {createClient} from '../assets/vendor/supabase-2.120.0.js';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const common=read('assets/common.js');
const storage=()=>{const entries=new Map();return {getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,String(value)),removeItem:key=>entries.delete(key)}};
const sessionStorage=storage(),localStorage=storage();
const state={user:null,profile:null,staff:false,admin:false,owner:false,terms:false};
const context={state,sessionStorage,localStorage,URL,Date,CONFIG:{supabaseUrl:'https://test.supabase.co'}};
vm.createContext(context);
vm.runInContext(common.slice(common.indexOf('const headerHintKey='),common.indexOf('function hintAvatar('))+'\nthis.hints={readHeaderHint,saveHeaderHint,eraseHeaderHint}',context);
const h=context.hints;
assert.equal(h.readHeaderHint(),null);
state.user={id:'u'};state.profile={id:'u',nickname:'SandPex user',avatar_path:'u/p.png',role:'admin'};h.saveHeaderHint();
assert.equal(h.readHeaderHint(),null,'a hint alone is not a session');
localStorage.setItem('sb-test-auth-token',JSON.stringify({user:{id:'u'},access_token:'not-cached-in-hint'}));
assert.equal(h.readHeaderHint().nickname,'SandPex user');
assert.equal(h.readHeaderHint().staff,true);
assert(!sessionStorage.getItem('sandpex-header-v1').includes('not-cached-in-hint'));
state.profile=null;state.user=null;assert.equal(state.admin,false);assert.equal(state.staff,false);
assert.equal(h.readHeaderHint().nickname,'SandPex user','display hint can survive pending verification');
assert.equal(state.profile,null,'reading a hint cannot restore privileges');
localStorage.setItem('sb-test-auth-token',JSON.stringify({user:{id:'another'}}));
assert.equal(h.readHeaderHint(),null,'never show the previous account after a switch');
localStorage.setItem('sb-test-auth-token',JSON.stringify({user:{id:'u'}}));h.eraseHeaderHint();assert.equal(h.readHeaderHint(),null,'sign out invalidates the hint');
assert(!/captchaWidget|captchaToken|cdn\.jsdelivr\.net/.test(common));
const db=createClient('https://test.supabase.co','sb_publishable_test',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
assert.equal(typeof db.auth.getSession,'function');assert.equal(typeof db.rpc,'function');
for(const filename of fs.readdirSync(new URL('../',import.meta.url)).filter(s=>s.endsWith('.html'))){
 const html=read(filename),map=html.match(/<script type="importmap">(.*?)<\/script>/s);
 if(!map)continue;
 const hash=createHash('sha256').update(map[1]).digest('base64');
 assert(html.includes('sha256-'+hash),filename+' import map CSP hash');
 const imports=JSON.parse(map[1]).imports;assert.equal(new Set(Object.entries(imports).filter(([k])=>k.includes('/common.js?')).map(([,v])=>v)).size,1,filename+' single auth module');
 assert(!html.includes('challenges.cloudflare.com'),filename+' no CAPTCHA scripts');
}
const manifest=JSON.parse(read('manifest.webmanifest'));
for(const icon of manifest.icons){const bytes=fs.readFileSync(new URL('../'+icon.src.split('?')[0],import.meta.url));assert.equal(bytes.readUInt32BE(16),Number(icon.sizes.split('x')[0]));assert.equal(bytes.readUInt32BE(20),Number(icon.sizes.split('x')[1]));}
assert(manifest.icons.some(i=>i.purpose==='maskable'));
assert(!/next-challenge|Следующее испытание|gd\.html/.test(read('file1.html')));
assert(!/next-challenge|Следующее испытание|gd\.html/.test(read('file2.html')));
console.log('PASS local SDK, account-specific display-only header cache, CSP, removed CAPTCHA and game links, install icons');
