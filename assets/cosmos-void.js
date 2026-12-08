// Gravitational effects are purely visual. Real coordinates are never changed.
// Build a spatial hash only when the server graph/positions change.
const LIMIT=520,MAX_SHIFT=27,TAU=Math.PI*2;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function phase(key){let h=0;for(const c of key)h=(Math.imul(h,31)+c.charCodeAt(0))|0;return ((h>>>0)%997)/997*TAU}
export function gravityField(nodes){
 const cells=new Map(),key=(x,y)=>Math.floor(x/LIMIT)+':'+Math.floor(y/LIMIT);
 for(const [id,n] of nodes)if(n.blackHole){const k=key(n.x,n.y),list=cells.get(k)||[];list.push({id,x:n.x,y:n.y,z:n.z,phase:phase(id)});cells.set(k,list)}
 const result=new Map();if(!cells.size)return result;
 for(const [id,n] of nodes){
  if(n.blackHole)continue;const ix=Math.floor(n.x/LIMIT),iy=Math.floor(n.y/LIMIT),near=[];
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)for(const p of cells.get((ix+dx)+':'+(iy+dy))||[]){
   const x=p.x-n.x,y=p.y-n.y,z=p.z-n.z,d2=Math.hypot(x,y),d3=Math.hypot(x,y,z);
   if(d2>=LIMIT||d2<.01&&d3<.01)continue;
   const amount=d=>d>0&&d<LIMIT?Math.min(MAX_SHIFT,d*.16)*Math.pow(1-(d/LIMIT)**2,2)/d:0;
   near.push({x,y,z,d2,d3,f2:amount(d2),f3:amount(d3),phase:p.phase})
  }
  if(near.length)result.set(id,near.sort((a,b)=>a.d2-b.d2).slice(0,3));
 }return result
}
export function gravityOffset(world,influences,time,flat=0){
 if(!influences?.length)return world;
 let x=0,y=0,z=0;
 for(const p of influences){
  // Smooth in-and-out pulse; the star always returns exactly to its base position.
  const wave=(1-Math.cos(time*.00085+p.phase))*.5,amount=wave*(p.f3*(1-flat)+p.f2*flat);
  x+=p.x*amount;y+=p.y*amount;z+=p.z*p.f3*wave*(1-flat);
 }
 const mag=Math.hypot(x,y,z),k=mag>MAX_SHIFT?MAX_SHIFT/mag:1;
 return [world[0]+x*k,world[1]+y*k,world[2]+z*k]
}
// Local gravitational lens approximation. Deflect projected light around the
// event horizon, not the underlying nodes. No full-screen pixel readbacks.
export function bendLight(x,y,holes,strength=1){
 let xx=x,yy=y;
 for(const h of holes){
  const dx=xx-h.x,dy=yy-h.y,r=h.radius,d=Math.hypot(dx,dy);
  if(r<3||d<.01||d>r*3.1)continue;
  const u=d/r,band=Math.max(0,1-Math.abs(u-1.08)/2.02),shift=Math.min(r*.24,30)*band*band*strength;
  xx+=dx/d*shift;yy+=dy/d*shift;
 }
 return [xx,yy]
}
let discSprite=null,orbitSprite=null;
function canvasSprite(draw){
 const c=document.createElement('canvas');c.width=c.height=384;const ctx=c.getContext('2d');ctx.translate(192,192);draw(ctx);return c
}
function ellipse(g,rx,ry,angle,start,end,color,width){
 g.beginPath();g.ellipse(0,0,rx,ry,angle,start,end);g.strokeStyle=color;g.lineWidth=width;g.stroke()
}
function buildDisc(){
 // Precompute one high-resolution emissive texture. A handful of smooth Gaussian
 // bands approximate a lensed accretion disk; the black center remains opaque.
 const c=document.createElement('canvas'),N=384;c.width=c.height=N;const g=c.getContext('2d'),img=g.createImageData(N,N),d=img.data;
 const bell=(x,w)=>Math.exp(-.5*(x/w)**2);
 for(let py=0;py<N;py++)for(let px=0;px<N;px++){
  const x=px+.5-N/2,y=py+.5-N/2,r=Math.hypot(x,y);
  if(r>191)continue;
  const az=Math.atan2(y,x),discR=Math.hypot(x/166,y/56),archR=Math.hypot(x/103,y/107),
   discDist=(discR-1)*Math.min(166,56),archDist=(archR-1)*103,
   within=r<85,texture=.9+.07*Math.sin(az*17+discR*38)+.035*Math.sin(az*41-discR*72),
   doppler=.72+.27*(1+x/190);
  // Upper rear arc is distorted up around the silhouette by the lens.
  const taper=clamp(-y/36,0,1),arch=!within&&y<0?bell(archDist,5.3)*taper*.78:0,
   discVisible=!within||y>0,disc=discVisible?bell(discDist,5.5)*texture*doppler:0,
   hot=discVisible?bell(discDist-.9,1.65)*texture*doppler:0,
   lensedHot=!within&&y<0?bell(archDist+1.6,1.6)*taper*.67:0,
   photon=bell(r-86,.93)*(.72+.18*Math.cos(az+1.2)),
   photonGlow=bell(r-86,4.2)*.34,subGlow=!within?bell(r-107,35)*.10:0,
   diskGlow=discVisible?bell(discDist,13)*.25:0,
   glow=clamp(photonGlow+subGlow+diskGlow+arch*.27,0,1),
   light=clamp(disc*.63+arch*.60+hot*.85+lensedHot*.65+photon*.8,0,1),
   white=clamp(hot*.62+lensedHot*.48+photon*.65,0,1),
   alpha=within?1:clamp(light*.92+glow*.72,0,1);
  if(alpha<.006)continue;
  // Rich ember/gold outer light, creamy photon ring, rather than a hard outlined ellipse.
  const i=(py*N+px)*4,brightness=clamp(light+glow*.46,0,1);
  if(within){d[i]=Math.round(1+254*brightness);d[i+1]=Math.round(2+brightness*(130+112*white));d[i+2]=Math.round(7+brightness*(55+162*white))}
  else{d[i]=Math.round(216+39*white);d[i+1]=Math.round(111+133*white);d[i+2]=Math.round(63+158*white)}
  d[i+3]=Math.round(255*alpha)
 }g.putImageData(img,0,0);return c
}
function buildOrbit(){
 return canvasSprite(g=>{
 const ray=g.createLinearGradient(-95,0,95,0);ray.addColorStop(0,'#fcd6a400');ray.addColorStop(.55,'#fcd6a445');ray.addColorStop(1,'#fff0c0eb');
 ellipse(g,89,89,0,-.8,.52,ray,2.1);ellipse(g,92,92,0,2.4,3.7,'#df8a5755',1.2);
 });
}
export function drawBlackHole(ctx,p,time,{reduce=false,alpha=1,angle=-.22}={}){
 const r=p.radius;if(r<.5)return;discSprite ||= buildDisc();orbitSprite ||= buildOrbit();
 const extent=384*r/85,half=extent/2;
 ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=clamp(alpha,0,1);ctx.rotate(angle);
 ctx.drawImage(discSprite,-half,-half,extent,extent);
 if(!reduce&&r>=4){ctx.rotate(time*.00020);ctx.globalAlpha=alpha*(.68+.21*Math.sin(time*.0011));ctx.drawImage(orbitSprite,-half,-half,extent,extent)}
 ctx.restore()
}
