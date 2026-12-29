// The terrain texture uses a 15 x 15 Web Mercator tile mosaic, zoom 9.
// Track coordinates and the camera are in pixels of the same mosaic.
const $=s=>document.querySelector(s), land=$('#land'), canvas=$('#overlay'),ctx=canvas.getContext('2d');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
const cam={x:2048,y:2000,zoom:1,angle:-.51,tilt:.68};
let W,H,ox,oy,dpr,drawTerrain,terrainDirty=true,heights;
function image(src){return new Promise((resolve,reject)=>{let im=new Image;im.onload=()=>resolve(im);im.onerror=reject;im.src=src})}
function world(lon,lat){return [(lon+180)*131072/360-91136,65536*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)-58368]}
function zAt(x,y){
 if(!heights)return 0;
 x=clamp(x/5,0,766.99);y=clamp(y/5,0,766.99);
 let k=Math.floor(y)*768+Math.floor(x),u=x%1,v=y%1;
 return mix(mix(heights[k],heights[k+1],u),mix(heights[k+768],heights[k+769],u),v);
}
function project([x,y]){
 let z=zAt(x,y);x-=cam.x;y-=cam.y;
 const c=Math.cos(cam.angle),s=Math.sin(cam.angle);
 return [ox+cam.zoom*(x*c-y*s),oy+cam.zoom*((y*c+x*s)*Math.cos(cam.tilt)-z*Math.sin(cam.tilt))];
}
function inverse(dx,dy){
 let c=Math.cos(cam.angle),s=Math.sin(cam.angle);dx/=cam.zoom;dy/=cam.zoom*Math.cos(cam.tilt);
 return [dx*c+dy*s,-dx*s+dy*c];
}
function initTerrain(tex,hm){
 let gl=land.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
 if(!gl){
  const flat=land.getContext('2d');drawTerrain=()=>{flat.setTransform(dpr,0,0,dpr,0,0);flat.fillStyle='#dae8d2';flat.fillRect(0,0,W,H);flat.translate(ox,oy);flat.scale(cam.zoom,cam.zoom*Math.cos(cam.tilt));flat.rotate(cam.angle);flat.drawImage(tex,-cam.x,-cam.y)};return;
 }
 const temp=document.createElement('canvas');temp.width=temp.height=768;
 const reader=temp.getContext('2d');reader.drawImage(hm,0,0);let data=reader.getImageData(0,0,768,768).data;
 heights=new Float32Array(768*768);
 for(let i=0;i<heights.length;i++)heights[i]=data[4*i]*.205;
 const prog=gl.createProgram();
 function shader(type,src){
  let sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(prog,sh);
 }
 shader(gl.VERTEX_SHADER,`#version 300 es
 layout(location=0) in vec3 pt;
 uniform vec4 view, rotation, bounds;
 uniform float zoom;
 out vec2 uv;
 void main(){
  uv=pt.xy/3840.;
  vec2 xy=pt.xy-view.xy;
  float x=dot(xy,vec2(rotation.x,-rotation.y));
  float y=dot(xy,rotation.yx);
  vec2 screen=view.zw+zoom*vec2(x,y*rotation.z-pt.z*rotation.w);
  gl_Position=vec4(screen/bounds.xy*vec2(2.,-2.)+vec2(-1.,1.),-(y*rotation.w+pt.z*rotation.z)/7000.,1.);
 }`);
 shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in vec2 uv;
 uniform sampler2D map;
 out vec4 color;
 void main(){color=texture(map,uv);}`);
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
 const n=384,pts=new Float32Array(n*n*3),idx=new Uint32Array((n-1)*(n-1)*6);
 let j=0;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  let i=y*n+x;pts.set([x*10,y*10,heights[y*1536+x*2]],i*3);
  if(y<n-1&&x<n-1){idx.set([i,i+n,i+1,i+1,i+n,i+n+1],j);j+=6}
 }
 for(const [type,buf] of [[gl.ARRAY_BUFFER,pts],[gl.ELEMENT_ARRAY_BUFFER,idx]]){
  gl.bindBuffer(type,gl.createBuffer());gl.bufferData(type,buf,gl.STATIC_DRAW)
 }
 gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,tex);
 gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.enable(gl.DEPTH_TEST);
 const u=k=>gl.getUniformLocation(prog,k);
 drawTerrain=()=>{
  gl.viewport(0,0,land.width,land.height);gl.clearColor(.85,.91,.82,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform4f(u('bounds'),W,H,0,0);gl.uniform4f(u('view'),cam.x,cam.y,ox,oy);
  gl.uniform4f(u('rotation'),Math.cos(cam.angle),Math.sin(cam.angle),Math.cos(cam.tilt),Math.sin(cam.tilt));gl.uniform1f(u('zoom'),cam.zoom);
  gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_INT,0);
 };
}
// Project each carriage as a solid, orienting its wheelbase along the track.
function carriage(x,y,theta,scale,cab,blue){
 let c=Math.cos(theta),s=Math.sin(theta),ct=Math.cos(cam.tilt),st=Math.sin(cam.tilt);
 function P(a,b,h){return [x+scale*(a*c-b*s),y+scale*((a*s+b*c)*ct-h*st)]}
 const face=(col,...points)=>{ctx.fillStyle=col;ctx.beginPath();points.forEach(p=>ctx.lineTo(...P(...p)));ctx.closePath();ctx.fill()};
 const side=(a,b,l,r,z,col)=>face(col,[a,z,l],[b,z,l],[b,z,r],[a,z,r]);
 const roof=(a,b,l,r,h,col)=>face(col,[a,l,h],[b,l,h],[b,r,h],[a,r,h]);
 const end=(a,b,l,r,z,col)=>face(col,[z,a,l],[z,b,l],[z,b,r],[z,a,r]);
 let red=blue?'#235bca':'#cc3028',trim=blue?'#f7fbff':'#ffd56e',z=c>0?6:-6,k=s>0?15:-15;
 roof(-16,16,-7,7,0,'#1720356b');
 side(-15,15,1,5,z,'#1f2939');side(-15,15,4,15,z,red);side(-15,15,5,6,z,trim);
 if(cab){side(8,14,9,14,z,'#112541');for(let i=-13;i<7;i+=3)side(i,i+1.6,8,13,z,'#852727')}
 else for(let i=-13;i<13;i+=4)side(i,i+2.9,8,13,z,'#152a41');
 end(-6,6,1,15,k,red);end(-6,6,1,4,k,'#263444');end(-6,6,6,7,k,trim);
 if(cab&&k>0){end(-5,-.4,9,14,k,'#0d2136');end(.4,5,9,14,k,'#0d2136');end(-2,2,7,9,k,'#ffedab')}
 roof(-15,15,-6,6,15,cab?red:'#dae1e7');roof(-13,13,-4.7,4.7,15.1,cab?'#515a64':'#f4f6f6');
 for(let i=-11;i<10;i+=8)roof(i,i+4,-3.4,3.4,15.3,cab?'#aebac3':'#bbc7d1')
}
