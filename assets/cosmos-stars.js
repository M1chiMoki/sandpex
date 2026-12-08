// One batched, clipped WebGL layer for all stellar discs. The far LOD uses no
// procedural noise; only near stellar surfaces and their narrow corona do.
export const STELLAR_VERTEX = `
attribute vec2 aPosition;
attribute vec2 aLocal;
attribute vec4 aColor;
attribute vec4 aDetail;
varying vec2 vLocal;
varying vec4 vColor;
varying vec4 vDetail;
void main(){
 gl_Position=vec4(aPosition,0.0,1.0);
 vLocal=aLocal; vColor=aColor; vDetail=aDetail;
}`;
export const STELLAR_FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
 precision highp float;
#else
 precision mediump float;
#endif
varying vec2 vLocal;
varying vec4 vColor;
varying vec4 vDetail;
uniform vec3 uRight;
uniform vec3 uDown;
uniform vec3 uForward;
uniform float uTime;
uniform float uPixels;
float hash31(vec3 p){
 p=fract(p*0.1031);
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
 vec3 i=floor(p),f=fract(p);
 f=f*f*(3.0-2.0*f);
 return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),
   mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),
   mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main(){
 float r=length(vLocal);
 float px=max(1.0,vDetail.x*uPixels);
 float aa=max(0.003,0.80/px);
 vec3 base=vColor.rgb;
 vec3 hot=mix(base,vec3(1.0,0.99,0.96),0.72);
 vec3 corona=mix(base,hot,0.22);
 float detail=smoothstep(8.0,24.0,vDetail.x);
 float edge=r-1.0;
 // Compact atmospheric glow, not a featureless bloom or diffraction spikes.
 float haze=0.105*exp(-max(edge,0.0)*4.8);
 float rim=0.29*exp(-max(edge,0.0)*15.0);
 float flare=0.0;
 if(detail>0.0 && r>0.94 && r<1.25){
  vec2 dir=vLocal/max(r,0.0001);
  vec3 arc=uRight*dir.x+uDown*dir.y+vec3(vDetail.y*0.73);
  float surge=noise3(arc*19.0+uForward*edge*15.0+vec3(0.0,0.0,uTime*0.055));
  float thread=noise3(arc*35.0+uForward*edge*48.0);
  float width=0.025+0.075*surge*surge;
  flare=detail*0.36*smoothstep(0.47,0.83,surge+thread*0.21)
     *exp(-abs(edge-0.025)/width)*(1.0-smoothstep(1.10,1.25,r));
 }
 float halo=(haze+rim+flare)*(1.0-smoothstep(2.1,3.0,r));
 if(r>1.0+aa){
  float a=halo*vColor.a;
  gl_FragColor=vec4(corona*a,a); return;
 }
 float mu=sqrt(max(0.0,1.0-r*r));
 float limb=0.60+0.40*pow(mu,0.58);
 vec3 surface=mix(base,hot,0.47+0.53*mu)*limb;
 if(detail>0.0){
  // Normal reconstructed from the visible sphere and rotated to world space.
  // The granulation and active areas are anchored to the star, not the screen.
  vec3 view=normalize(uForward+uRight*vDetail.z+uDown*vDetail.w);
  vec3 sr=normalize(uRight-view*dot(view,uRight));
  vec3 sd=normalize(uDown-view*dot(view,uDown)-sr*dot(sr,uDown));
  vec3 n=sr*vLocal.x+sd*vLocal.y-view*mu;
  vec3 seed=vec3(vDetail.y*0.83,vDetail.y*0.53,vDetail.y*0.37);
  vec3 p=n+seed;
  float large=noise3(p*5.0);
  float medium=noise3(p*15.0+vec3(large*1.35));
  vec3 flow=p*39.0+vec3(medium*2.7,large*2.2,-medium*2.3);
  float cells=noise3(flow+vec3(0.0,0.0,uTime*0.035));
  float seams=1.0-smoothstep(0.03,0.19,abs(cells-0.50));
  float fine=noise3(p*94.0+vec3(cells*1.6));
  float facula=smoothstep(0.68,0.92,medium)*smoothstep(0.30,0.67,cells);
  float spots=smoothstep(0.70,0.86,large)*smoothstep(0.48,0.72,medium);
  float temp=clamp(0.28+0.42*medium+0.24*cells+0.11*fine+facula*0.23-seams*0.14-spots*0.47,0.0,1.0);
  vec3 cool=mix(base*0.37,base*0.72,0.38+0.35*medium);
  vec3 plasma=mix(cool,hot,smoothstep(0.05,0.94,temp));
  plasma*=limb*(0.83+0.26*fine+0.19*facula-0.23*spots);
  plasma+=base*0.12*pow(1.0-mu,3.0);
  surface=mix(surface,plasma,detail);
 }
 float cover=1.0-smoothstep(1.0-aa,1.0+aa,r);
 // Premultiply only once, so this layer composites correctly onto the map.
 float a=(cover+(1.0-cover)*halo)*vColor.a;
 vec3 c=(surface*cover+corona*halo*(1.0-cover))*vColor.a;
 gl_FragColor=vec4(c,a);
}`;

export class StellarRenderer {
 constructor(){
  this.canvas=document.createElement('canvas');
  this.failed=false;this.gl=null;this.capacity=0;
  this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.failed=true});
 }
 setup(){
  try{
   const gl=this.canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
   if(!gl)throw Error('WebGL unavailable');
   const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
   const vs=shader(gl.VERTEX_SHADER,STELLAR_VERTEX),fs=shader(gl.FRAGMENT_SHADER,STELLAR_FRAGMENT),p=gl.createProgram();
   gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
   gl.deleteShader(vs);gl.deleteShader(fs);this.gl=gl;this.program=p;this.buffer=gl.createBuffer();
   this.attributes=['aPosition','aLocal','aColor','aDetail'].map(n=>gl.getAttribLocation(p,n));
   this.uniforms=Object.fromEntries(['uRight','uDown','uForward','uTime','uPixels'].map(n=>[n,gl.getUniformLocation(p,n)]));
   return true;
  }catch(e){this.failed=true;return false}
 }
 draw(ctx,items,W,H,basis,t,lowPower=false){
  if(this.failed||!items.length)return false;
  if(!this.gl&&!this.setup())return false;
  const gl=this.gl;
  if(gl.isContextLost()){this.failed=true;return false}
  // Limit fill rate, particularly on high-DPI phones and when flying past a giant.
  const scale=Math.min(lowPower?1:1.5,Math.sqrt((lowPower?720000:1800000)/(W*H)));
  const w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));
  if(this.canvas.width!==w)this.canvas.width=w;
  if(this.canvas.height!==h)this.canvas.height=h;
  const count=items.length*6*12;
  if(count>this.capacity){this.capacity=Math.max(count,1024,this.capacity*2);this.data=new Float32Array(this.capacity)}
  let offset=0;
  for(const item of items){
   const {x,y,radius,opacity,color,seed}=item,extent=3.0;
   // Clamp quad to the viewport, including huge close stars.
   const l=Math.max(-extent,-x/radius),r=Math.min(extent,(W-x)/radius);
   const top=Math.max(-extent,-y/radius),bottom=Math.min(extent,(H-y)/radius);
   if(l>=r||top>=bottom)continue;
   for(const [u,v] of [[l,top],[l,bottom],[r,top],[r,top],[l,bottom],[r,bottom]]){
    const data=this.data;
    data[offset++]=(x+u*radius)*2/W-1;data[offset++]=1-(y+v*radius)*2/H;
    data[offset++]=u;data[offset++]=v;data[offset++]=color[0]/255;data[offset++]=color[1]/255;data[offset++]=color[2]/255;data[offset++]=opacity;
    data[offset++]=radius;data[offset++]=seed;data[offset++]=item.viewX||0;data[offset++]=item.viewY||0;
   }
  }
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(this.program);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,this.data.subarray(0,offset),gl.STREAM_DRAW);
  const sizes=[2,2,4,4],positions=[0,2,4,8];
  for(let i=0;i<4;i++){gl.enableVertexAttribArray(this.attributes[i]);gl.vertexAttribPointer(this.attributes[i],sizes[i],gl.FLOAT,false,48,positions[i]*4)}
  const u=this.uniforms;gl.uniform3fv(u.uRight,basis.right);gl.uniform3fv(u.uDown,basis.down);gl.uniform3fv(u.uForward,basis.forward);gl.uniform1f(u.uTime,(t%300000)/1000);gl.uniform1f(u.uPixels,scale);
  gl.drawArrays(gl.TRIANGLES,0,offset/12);
  ctx.drawImage(this.canvas,0,0,w,h,0,0,W,H);return true;
 }
}
