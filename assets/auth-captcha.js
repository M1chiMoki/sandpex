import {CAPTCHA_SITE_KEY} from './captcha-config.js?v=113';
let loader;
function load(){if(window.turnstile)return Promise.resolve(window.turnstile);if(!loader)loader=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.defer=true;s.onload=()=>window.turnstile?resolve(window.turnstile):reject(Error('Капча не загрузилась'));s.onerror=()=>reject(Error('Капча недоступна'));document.head.append(s)}).catch(e=>{loader=null;throw e});return loader}
export function captchaWidget(){
 if(!CAPTCHA_SITE_KEY)return {node:null,token:()=>undefined,reset:()=>{},destroy:()=>{}};
 const node=document.createElement('div');node.className='auth-captcha';node.textContent='Подключаем проверку безопасности…';let id=null,captcha=null,token=null,destroyed=false;
 load().then(api=>{if(destroyed||!node.isConnected)return;captcha=api;node.replaceChildren();id=api.render(node,{sitekey:CAPTCHA_SITE_KEY,theme:'auto',language:'ru',callback:v=>{token=v},'expired-callback':()=>{token=null},'error-callback':()=>{token=null;return true}})}).catch(()=>{node.textContent='Проверка безопасности не загрузилась. Обновите страницу.'});
 return {node,token:()=>{if(!token)throw Error('Пройдите проверку безопасности');return token},reset:()=>{token=null;if(id!==null)try{captcha.reset(id)}catch{}},destroy:()=>{destroyed=true;token=null;if(id!==null)try{captcha.remove(id)}catch{}}}
}
