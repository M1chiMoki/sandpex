/* Synchronous, tiny preference initialization: runs before CSS and before the first paint. */
(()=>{const read=k=>{try{return localStorage.getItem('sandpex-'+k)||document.cookie.split('; ').find(x=>x.startsWith('sandpex_'+k+'='))?.split('=')[1]}catch{return null}};document.documentElement.dataset.theme=read('theme')==='dark'?'dark':'light';document.documentElement.dataset.mapFont=read('mapfont')||'minecraft';document.documentElement.style.colorScheme=document.documentElement.dataset.theme})()

// An already unlocked local tab can paint the navigation before the network response.
try{if(sessionStorage.getItem('sandpex-chess-access-v175'))document.documentElement.dataset.chessAccessHint='true'}catch{}
