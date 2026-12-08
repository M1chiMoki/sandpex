// Gravitational effects are purely visual. Real coordinates are never changed.
// Build a spatial hash only when the server graph/positions change.
const LIMIT=620,MAX_SHIFT=43,TAU=Math.PI*2;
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
   const amount=d=>d>0&&d<LIMIT?Math.min(MAX_SHIFT,d*.23)*Math.pow(1-(d/LIMIT)**2,2)/d:0;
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
// The accretion disc is a plane in world space, not a camera-facing texture.
// Precompute the Schwarzschild null-orbit equation in the ray's orbital plane.
// b is in apparent shadow radii; u=1/r (Schwarzschild radius units).
// u''+u=1.5u². Integrate once, then intersect the curved ray with the 3D disc.
const EXTENT=4.6,BINS=384,STEPS=448,ANGLE=2*Math.PI,CRIT=3*Math.sqrt(3)/2;
let orbit=null,orbitBytes=null;
function orbits(){
 if(orbit)return orbit;
 orbit=new Float32Array(BINS*STEPS);orbitBytes=new Uint8Array(BINS*STEPS*4);
 const h=ANGLE/(STEPS-1),acc=u=>1.5*u*u-u;
 for(let i=0;i<BINS;i++){
  const b=Math.max(.006,i/(BINS-1)*EXTENT),v0=1/(b*CRIT);let u=0,v=v0,done=false;
  for(let j=0;j<STEPS;j++){
   const k=j*BINS+i;
   if(!done&&u>=0&&u<1){orbit[k]=u;const code=Math.round(u*65535);orbitBytes[k*4]=code>>8;orbitBytes[k*4+1]=code&255;orbitBytes[k*4+3]=255}
   if(done)continue;
   const midU=u+v*h*.5,midV=v+acc(u)*h*.5;
   u+=midV*h;v+=acc(midU)*h;
   if(u<0||u>=1||!Number.isFinite(u))done=true;
  }
 }return orbit
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d)};
// Near edge-on disk, seen straight from the side in 2D with a slight roll.
const FLAT_NORMAL=norm([.055,-.996,.065]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function discOrientation(basis,view,key=''){
 const b=basis||{right:[1,0,0],down:[0,1,0],forward:[0,0,1]},f=norm(view||b.forward),
  r=norm(b.right.map((x,i)=>x-f[i]*dot(b.right,f))),d=norm(cross(f,r));
 // Stable orientation for each hole, independent of observer and rotation.
 const a=phase(key)*.35,normal=norm([.26*Math.cos(a)-.05,-.94,.30+.12*Math.sin(a)]);
 return [dot(normal,r),dot(normal,d),dot(normal,f)];
}
// Sample a curve at an intersection with the disc. Use nearest b to avoid
// interpolating captured and escaping rays across the photon sphere.
function orbitAt(b,a){
 const i=clamp(Math.round(b/EXTENT*(BINS-1)),0,BINS-1),j=clamp(a/ANGLE*(STEPS-1),0,STEPS-1),low=Math.floor(j),data=orbits(),u=data[low*BINS+i],v=data[Math.min(STEPS-1,low+1)*BINS+i];
 return u>0&&v>0?u+(v-u)*(j-low):j-low<.5?u:v
}
function smooth(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
function discLight(b,x,y,n,t){
 if(b<=.993)return [0,0,0,1];
 const r=Math.max(b,.00001),rad=[x/r,y/r],nz=Math.abs(n[2])<.025?(n[2]<0?-.025:.025):n[2],
  nr=n[0]*rad[0]+n[1]*rad[1];
 let a=Math.atan2(nz,nr);if(a<0)a+=Math.PI;
 let energy=0,heat=0;
 for(let k=1;k>=0;k--){
  const theta=a+k*Math.PI,u=orbitAt(b,theta);if(u<=0)continue;
  const radius=1/(u*CRIT),envelope=smooth(1.13,1.30,radius)*(1-smooth(2.62,3.8,radius));if(envelope<.001)continue;
  const az=Math.atan2(rad[1]*Math.sin(theta),rad[0]*Math.sin(theta)),side=rad[0]*n[1]-rad[1]*n[0],
   flow=t*.20/Math.pow(radius,.7),swirl=az+radius*.64-flow,
   texture=.78+.12*Math.sin(radius*29+Math.sin(swirl*5)*3.1-swirl*7)+.07*Math.sin(radius*53-swirl*13)+.10*Math.sin(swirl*7+radius*8),
   doppler=.66+.58*(.5+.5*side*Math.sign(Math.sin(theta))),
   glow=envelope*Math.pow(1.16/radius,1.45)*texture*doppler*(k?.76:1);
  energy=energy*(1-envelope*.85)+glow;
  heat=Math.max(heat,glow*(1-smooth(1.3,2.4,radius)));
 }
 // Thin photon emission just outside the shadow with asymmetric brightness.
 // No foreground accretion light cuts across the silhouette.
 const outside=smooth(1.005,1.025,b),azimuth=Math.atan2(y,x),brightness=.78+.17*Math.cos(azimuth-.8)+.05*Math.sin(azimuth*3+t*.08),
  ring=Math.exp(-Math.pow((b-1.036)/.023,2))*.46*brightness,
  halo=Math.exp(-Math.abs(b-1.043)*24)*.12*brightness;
 energy=(energy+ring+halo)*outside;heat=(heat+ring*.7)*outside;
 const cover=1-smooth(.993,1.007,b),aout=clamp(cover+(1-cover)*(1-Math.exp(-energy*2.7)),0,1),
  light=1-Math.exp(-energy*3.1),white=clamp(heat*1.6,0,1);
 return [(.99*light)*aout,(light*(.32+.61*white))*aout,(light*(.105+.71*white))*aout,aout]
}
const vertex=`
attribute vec2 aPos;
uniform vec4 uBounds;
varying vec2 vPoint;
void main(){
 gl_Position=vec4(aPos.x,-aPos.y,0.,1.);
 vPoint=mix(uBounds.xy,uBounds.zw,aPos*.5+.5);
}`;
const fragment=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vPoint;
uniform sampler2D uOrbit;
uniform vec3 uNormal;
uniform float uTime;
const float PI=3.14159265359,CRIT=2.598076211,EXTENT=4.6;
float orbitAt(float b,float a){
 float x=(floor(clamp(b/EXTENT,0.,1.)*383.+.5)+.5)/384.;
 float j=clamp(a/(2.*PI),0.,1.)*447.,lo=floor(j),f=fract(j);
 vec2 k=vec2(.9961089494,.0038910506);
 float u=dot(texture2D(uOrbit,vec2(x,(lo+.5)/448.)).rg,k),v=dot(texture2D(uOrbit,vec2(x,(min(447.,lo+1.)+.5)/448.)).rg,k);
 return u>0.&&v>0.?mix(u,v,f):f<.5?u:v;
}
void main(){
 float b=length(vPoint);
 if(b>EXTENT){gl_FragColor=vec4(0.);return;}
 if(b<=.993){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec2 rad=vPoint/max(b,.00001);
 float nz=abs(uNormal.z)<.025?(uNormal.z<0.?-.025:.025):uNormal.z;
 float nr=dot(uNormal.xy,rad);
 float a=atan(nz,nr);if(a<0.)a+=PI;
 float energy=0.,heat=0.;
 for(int k=1;k>=0;k--){
  float theta=a+float(k)*PI,u=orbitAt(b,theta);
  if(u>0.){
   float radius=1./(u*CRIT),envelope=smoothstep(1.13,1.30,radius)*(1.-smoothstep(2.62,3.8,radius));
   if(envelope>.001){
    float az=atan(rad.y*sin(theta),rad.x*sin(theta)),side=rad.x*uNormal.y-rad.y*uNormal.x;
    float swirl=az+radius*.64-uTime*.20/pow(radius,.7);
    float tex=.78+.12*sin(radius*29.+sin(swirl*5.)*3.1-swirl*7.)+.07*sin(radius*53.-swirl*13.)+.10*sin(swirl*7.+radius*8.);
    float doppler=.66+.58*(.5+.5*side*sign(sin(theta)));
    float glow=envelope*pow(1.16/radius,1.45)*tex*doppler*(k==1?.76:1.);
    energy=energy*(1.-envelope*.85)+glow;
    heat=max(heat,glow*(1.-smoothstep(1.3,2.4,radius)));
   }
  }
 }
 float outside=smoothstep(1.005,1.025,b),azimuth=atan(vPoint.y,vPoint.x);
 float brightness=.78+.17*cos(azimuth-.8)+.05*sin(azimuth*3.+uTime*.08);
 float ring=exp(-pow(abs(b-1.036)/.023,2.))*.46*brightness;
 float halo=exp(-abs(b-1.043)*24.)*.12*brightness;
 energy=(energy+ring+halo)*outside;heat=(heat+ring*.7)*outside;
 float cover=1.-smoothstep(.993,1.007,b);
 float alpha=clamp(cover+(1.-cover)*(1.-exp(-energy*2.7)),0.,1.);
 float light=1.-exp(-energy*3.1),white=clamp(heat*1.6,0.,1.);
 gl_FragColor=vec4(vec3(.99*light,light*(.32+.61*white),light*(.105+.71*white))*alpha,alpha);
}`;
let renderer,failed=false;
function setup(){
 orbits();
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
 if(!gl)throw Error('WebGL unavailable');
 const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 const vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,fragment),p=gl.createProgram();
 gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 gl.deleteShader(vs);gl.deleteShader(fs);gl.useProgram(p);
 const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const a=gl.getAttribLocation(p,'aPos');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
 const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,BINS,STEPS,0,gl.RGBA,gl.UNSIGNED_BYTE,orbitBytes);
 const u=Object.fromEntries(['uOrbit','uBounds','uNormal','uTime'].map(k=>[k,gl.getUniformLocation(p,k)]));gl.uniform1i(u.uOrbit,0);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true});return {canvas,gl,u,p,buffer,tex}
}
// Canvas fallback uses the same orbit intersections, cached by inclination.
// Rotating the projection axes is lossless; no fixed edge-on sprite is reused.
const fallbackCache=new Map();
function fallback(n,t,res){
 const a=Math.round(n[2]*45)/45,key=a+':'+res+':'+Math.floor(t/3);
 if(fallbackCache.has(key))return fallbackCache.get(key);
 const c=document.createElement('canvas');c.width=c.height=res;const g=c.getContext('2d'),img=g.createImageData(res,res),d=img.data,normal=[0,-Math.sqrt(Math.max(0,1-a*a)),a];
 for(let y=0;y<res;y++)for(let x=0;x<res;x++){
  const xx=(2*(x+.5)/res-1)*EXTENT,yy=(2*(y+.5)/res-1)*EXTENT,b=Math.hypot(xx,yy);if(b>EXTENT)continue;
  const [red,green,blue,alpha]=discLight(b,xx,yy,normal,Math.floor(t/3)*3),i=(y*res+x)*4;
  if(alpha<.001)continue;d[i]=red/alpha*255;d[i+1]=green/alpha*255;d[i+2]=blue/alpha*255;d[i+3]=alpha*255
 }g.putImageData(img,0,0);if(fallbackCache.size>=24)fallbackCache.delete(fallbackCache.keys().next().value);fallbackCache.set(key,c);return c
}
export function drawBlackHole(ctx,p,time,{reduce=false,alpha=1,basis,view,key='',flat=false,lowPower=false,W=ctx.canvas.width,H=ctx.canvas.height}={}){
 const r=p.radius;if(r<.5)return;if(r<6){ctx.save();ctx.globalAlpha=clamp(alpha,0,1);ctx.fillStyle='#080308';ctx.strokeStyle='#c98550';ctx.lineWidth=.65;ctx.beginPath();ctx.arc(p.x,p.y,r,0,TAU);ctx.fill();ctx.stroke();ctx.restore();return}const n=flat?FLAT_NORMAL:discOrientation(basis,view,key),t=reduce?0:(time%300000)/1000,extent=EXTENT*r,
  left=Math.max(0,p.x-extent),right=Math.min(W,p.x+extent),top=Math.max(0,p.y-extent),bottom=Math.min(H,p.y+extent);
 if(right<=left||bottom<=top)return;
 ctx.save();ctx.globalAlpha=clamp(alpha,0,1);
 if(!failed)try{
  renderer ||= setup();
  const {canvas,gl,u}=renderer;if(gl.isContextLost())throw Error('WebGL lost');
  const scale=Math.min(lowPower?.9:1.5,Math.sqrt((lowPower?110000:420000)/((right-left)*(bottom-top))));
  const w=Math.max(1,Math.ceil((right-left)*scale)),h=Math.max(1,Math.ceil((bottom-top)*scale));if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform4f(u.uBounds,(left-p.x)/r,(top-p.y)/r,(right-p.x)/r,(bottom-p.y)/r);gl.uniform3fv(u.uNormal,n);gl.uniform1f(u.uTime,t);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  ctx.drawImage(canvas,0,0,w,h,left,top,right-left,bottom-top);ctx.restore();return
 }catch(e){failed=true}
 const res=lowPower?128:r>85?288:r>28?224:128,sprite=fallback(n,t,res),angle=Math.atan2(n[1],n[0])+Math.PI/2;
 ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.drawImage(sprite,-extent,-extent,extent*2,extent*2);ctx.restore();
}
export const HOLE_EXTENT=EXTENT;
