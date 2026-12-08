// Lightweight 2D constellation, rendered only on demand. No WebGL, secondary
// canvases, shaders, shadows, background particles, timers or animated sprites.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const blend=(a,b,t=.5)=>{
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
 const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('')
};
export function drawLiteScene(ctx,{W,H,nodes,edges,center,zoom,selected,root,linkFrom,linkPointer,placementPointer,colorFor,radiusFor}){
 ctx.globalAlpha=1;ctx.fillStyle='#081220';ctx.fillRect(0,0,W,H);
 const scale=Math.min(W,H)/650*zoom,points=new Map(),screen=[],labels=new Set(),styles=new Map();
 for(const [key,n] of nodes){
  const x=W/2+(n.x-center[0])*scale,y=H/2+(n.y-center[1])*scale,r=radiusFor(key,{s:scale,z:0},W,H),color=colorFor(key);
  points.set(key,{x,y,r,n,key,color,visible:x+r+25>=0&&x-r-25<=W&&y+r+25>=0&&y-r-25<=H})
 }
 // Gradient-free distant links are batched by color/opacity; a selected link
 // retains a real color gradient and clear emphasis.
 ctx.lineCap='round';
 const buckets=new Map(),highlights=[];
 for(const e of edges.values()){
  const a=points.get(e.a),b=points.get(e.b);if(!a||!b)continue;
  if(Math.max(a.x,b.x)<0||Math.min(a.x,b.x)>W||Math.max(a.y,b.y)<0||Math.min(a.y,b.y)>H)continue;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<3)continue;
  const isSelected=selected===e.a||selected===e.b,d=Math.hypot(a.n.x-b.n.x,a.n.y-b.n.y,a.n.z-b.n.z),
   strength=.025+.975/(1+(Math.max(0,d-280)/720)**3.4),alpha=isSelected?.64:Math.max(.025,.43*strength*(selected?.5:1));
  // Stop at the edge of each disc so lines never overlap the star surface.
  const start=Math.min(a.r/len,.48),end=1-Math.min(b.r/len,.48);if(end<=start)continue;
  const path=[a.x+dx*start,a.y+dy*start,a.x+dx*end,a.y+dy*end];
  if(isSelected){highlights.push({path,ca:a.color,cb:b.color,alpha});continue}
  const bucketAlpha=Math.max(.025,Math.round(alpha*12)/12),pair=[a.color,b.color].sort().join(','),ink=styles.get(pair)||blend(a.color,b.color);styles.set(pair,ink);
  const k=ink+':'+bucketAlpha;let bucket=buckets.get(k);if(!bucket)buckets.set(k,bucket={ink,alpha:bucketAlpha,paths:[]});bucket.paths.push(path);
 }
 for(const b of buckets.values()){ctx.strokeStyle=b.ink;ctx.globalAlpha=b.alpha;ctx.lineWidth=.85;ctx.beginPath();for(const p of b.paths){ctx.moveTo(p[0],p[1]);ctx.lineTo(p[2],p[3])}ctx.stroke()}
 for(const {path,ca,cb,alpha} of highlights){const grad=ctx.createLinearGradient(...path);grad.addColorStop(0,ca);grad.addColorStop(1,cb);ctx.strokeStyle=grad;ctx.globalAlpha=alpha;ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(path[0],path[1]);ctx.lineTo(path[2],path[3]);ctx.stroke()}
 ctx.globalAlpha=1;
 if(linkFrom&&linkPointer&&points.has(linkFrom)){const p=points.get(linkFrom);ctx.strokeStyle='#e3c9f3';ctx.lineWidth=1;ctx.globalAlpha=.72;ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(linkPointer.x,linkPointer.y);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1}
 if(placementPointer){const q=placementPointer;ctx.strokeStyle='#dac9f3';ctx.lineWidth=1;ctx.beginPath();ctx.arc(q.x,q.y,11,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#e2d4ff';ctx.fillRect(q.x-1,q.y-1,2,2)}
 const ordered=[...points.values()].filter(p=>p.visible).sort((a,b)=>Number(!!a.n.blackHole)-Number(!!b.n.blackHole)||Number(a.key===selected)-Number(b.key===selected));
 // Solid, softly colored 2D discs. A secondary flat center keeps their colors
 // distinct without blur, shadows or GPU texture work.
 for(const p of ordered){
  const {x,y,r,n,color}=p;
  if(n.blackHole){ctx.fillStyle='#020409';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#d99a62';ctx.lineWidth=clamp(r*.055,.65,2);ctx.beginPath();ctx.arc(x,y,r-.3,.2,Math.PI*1.35);ctx.stroke()}
  else{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();if(r>=2.6){ctx.globalAlpha=.75;ctx.fillStyle='#f7faff';ctx.beginPath();ctx.arc(x,y,r*.54,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}}
  if(p.key===selected||p.key===linkFrom){ctx.strokeStyle='#d3c7e9';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,r+4,0,Math.PI*2);ctx.stroke()}
 }
 const holes=ordered.filter(p=>p.n.blackHole);
 for(const p of ordered){
  const {x,y,r,n,key}=p;
  if(!n.blackHole&&holes.some(h=>Math.hypot(x-h.x,y-h.y)<h.r*.92)&&key!==selected)continue;
  const important=key===selected||key===root||key===linkFrom||n.blackHole,labelY=y+r+6,cell=Math.floor(x/100)+':'+Math.floor(y/25);
  let tw=0;
  if(important||(scale>.30&&!labels.has(cell))){labels.add(cell);ctx.font=(key===selected?'650 ':'500 ')+Math.round(clamp(12*scale,11,16))+'px system-ui';ctx.textAlign='center';ctx.textBaseline='top';ctx.fillStyle=important?'#f1f5ff':'#b9c9df';tw=ctx.measureText(n.name).width;ctx.fillText(n.name,x,labelY)}
  screen.push({key,x,y,r:Math.max(12,r+5),tw,labelY})
 }
 return screen
}
