const q=new URLSearchParams(location.search);q.set('tab','support');if(q.has('ticket'))q.set('scope','all');location.replace('messages.html?'+q.toString()+location.hash);
