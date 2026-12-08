/* Synchronous, tiny preference initialization: runs before CSS and before the first paint. */
(()=>{const read=k=>{try{return localStorage.getItem('sandpex-'+k)||document.cookie.split('; ').find(x=>x.startsWith('sandpex_'+k+'='))?.split('=')[1]}catch{return null}};document.documentElement.dataset.theme=read('theme')==='dark'?'dark':'light';document.documentElement.dataset.mapFont=read('mapfont')||'minecraft';document.documentElement.style.colorScheme=document.documentElement.dataset.theme})()

// An already unlocked local tab can paint the navigation before the network response.
try{if(sessionStorage.getItem('sandpex-chess-access-v175'))document.documentElement.dataset.chessAccessHint='true'}catch{}

// Apply before first paint; local preference also works without a signed-in account.
(()=>{
 const root=document.documentElement,script=document.currentScript;
 function apply(){
  let low=false;try{low=(localStorage.getItem('sandpex-performance')||document.cookie.split('; ').find(x=>x.startsWith('sandpex_performance='))?.split('=')[1])==='low'}catch{}
  const next=low?'low':'full',changed=root.dataset.performance!==next;
  root.dataset.performance=next;
  if(low&&!document.querySelector('link[data-sandpex-performance]')){
   const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('performance.css?v=111',script?.src||new URL('assets/bootstrap.js',location.href)).href;link.dataset.sandpexPerformance='';document.head.append(link)
  }
  if(changed)window.dispatchEvent(new Event('sandpex:performance'))
 }
 apply();window.addEventListener('storage',e=>{if(e.key==='sandpex-performance'||e.key===null)apply()});
 window.addEventListener('sandpex:performance-setting',apply);
})();
