// Track-level 3D engine with bespoke station architecture for all 52 stops,
// dynamic time-of-day sky (Auto / Day / Sunset / Night), coastal palms, night lighting & glowing beams.
const Ride=(()=>{
 const screen=$('#scene'),context=screen.getContext('2d',{alpha:false}),store=new Map(),cache=new Map();
 const buildings=new Map();
 const M=296,PI=Math.PI,{sin,cos,hypot,floor,round,abs,min,max,sqrt}=Math;
 let wasm,F,U,C,count=0,staticCount=0,loader,index,ready3=false,prev=null,anchor,section,base,ux,uz,zero,skyMode='auto',lastTOD='day',skyCache={},ratio,bg,img,iw,ih;
 let angle=-.81,pitch=.226,radius=36,pan=-9,mode='front',tween;
 let requestId=0,red=0xc02825,engine=0xf3f1de,isNight=false,isSunset=false;
 const view=$('#rideMessage');
 function rng(x,z,n=0){let v=Math.imul(x,73856093)^Math.imul(z,19349663)^Math.imul(n,83492791);v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);return ((v^(v>>>16))>>>0)/4294967296}
 const normalize=([x,y,z])=>{let r=hypot(x,y,z)||1;return [x/r,y/r,z/r]};
 const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
 const tint=(c,f)=>min(255,max(0,(c>>16&255)*f))<<16|min(255,max(0,(c>>8&255)*f))<<8|min(255,max(0,(c&255)*f));
 function lightFactor(){return isNight?.46:isSunset?.86:1}
 function put(a,b,c,color,emissive=false){
  if(count>=309500)return;
  let k=count++*10;
  F[k]=a[0];F[k+1]=a[1];F[k+2]=a[2];F[k+3]=b[0];F[k+4]=b[1];F[k+5]=b[2];F[k+6]=c[0];F[k+7]=c[1];F[k+8]=c[2];
  U[k+9]=emissive?color:tint(color,lightFactor());
 }
 function putRaw(a,b,c,color){
  if(count>=309500)return;
  let k=count++*10;
  F[k]=a[0];F[k+1]=a[1];F[k+2]=a[2];F[k+3]=b[0];F[k+4]=b[1];F[k+5]=b[2];F[k+6]=c[0];F[k+7]=c[1];F[k+8]=c[2];U[k+9]=color;
 }
 function face(a,b,c,d,col,emissive=false){put(a,b,c,col,emissive);put(a,c,d,col,emissive)}
 let X,Y,Z,A,B;
 function local(x,y,z,a=0,b=-1){X=x;Y=y;Z=z;A=a;B=b}
 function P(x,y,z){return [X-x*B+z*A,Y+y,Z+x*A+z*B]}
 function box(x,y,z,w,h,l,c,emissive=false){
  let x0=x-w/2,x1=x+w/2,z0=z-l/2,z1=z+l/2,y0=y-h/2,y1=y+h/2;
  let a=P(x0,y0,z0),b=P(x1,y0,z0),d=P(x0,y0,z1),e=P(x1,y0,z1),u=P(x0,y1,z0),v=P(x1,y1,z0),s=P(x0,y1,z1),r=P(x1,y1,z1);
  face(u,v,r,s,tint(c,emissive?1:1.11),emissive);face(a,b,e,d,tint(c,emissive?.9:.55),emissive);
  let f=.2*A+.14*B,g=.14*A-.2*B;
  face(a,b,v,u,tint(c,emissive?1:.84+f),emissive);face(d,e,r,s,tint(c,emissive?1:.84-f),emissive);
  face(a,u,s,d,tint(c,emissive?1:.85+g),emissive);face(b,v,r,e,tint(c,emissive?1:.85-g),emissive);
 }
 function pyramid(x,y,z,w,h,l,c){
  let x0=x-w/2,x1=x+w/2,z0=z-l/2,z1=z+l/2;
  let a=P(x0,y,z0),b=P(x1,y,z0),d=P(x1,y,z1),e=P(x0,y,z1),top=P(x,y+h,z);
  put(a,b,top,tint(c,1.08));put(b,d,top,tint(c,.92));put(d,e,top,tint(c,.78));put(e,a,top,tint(c,.96));
 }
 function dome(x,y,z,r,h,c,n=8){
  let top=P(x,y+h,z),rings=[];
  for(let j=0;j<2;j++){
   let ang=j*.55,rr=r*cos(ang),yy=y+h*sin(ang),pts=[];
   for(let i=0;i<n;i++){let a=2*PI*i/n;pts.push(P(x+rr*cos(a),yy,z+rr*sin(a)))}
   rings.push(pts);
  }
  for(let i=0;i<n;i++){
   let k=(i+1)%n,f=.9+.2*sin(2*PI*i/n);
   face(rings[0][i],rings[0][k],rings[1][k],rings[1][i],tint(c,f));
   put(rings[1][i],rings[1][k],top,tint(c,f*1.08));
  }
 }
 function bar(a,b,w,col,emissive=false){
  let v=normalize(b.map((p,i)=>p-a[i])),r=normalize(cross(v,abs(v[1])>.92?[1,0,0]:[0,1,0])),u=cross(v,r);
  let shift=(p,q,f)=>p.map((x,i)=>x+q[i]*w*f);
  for(const q of [r,u])face(shift(a,q,1),shift(a,q,-1),shift(b,q,-1),shift(b,q,1),col,emissive)
 }
 function tube(a,b,w,c,emissive=false){bar(P(...a),P(...b),w,c,emissive)}
 const colorByClass={10:0x56813e,20:0x95ac58,30:0x95b95e,40:0xa4b84b,50:0xb4a38a,60:0xbca880,80:0x4694ab,90:0x76a87a,95:0x427b46,100:0xb2bd87};
 function tile(u,v){return store.get(floor(u/32)*256+floor(v/32))}
 function landClass(u,v){const t=tile(u,v);return t?t.c[(floor(v*16)&511)*512+(floor(u*16)&511)]||30:30}
 function hm(u,v){let t=tile(u,v);return t?t.h[(floor(v*4)&127)*128+(floor(u*4)&127)]:zAt(u,v)*58.5366}
 function alt(u,v){let x=u*4%1,y=v*4%1;return mix(mix(hm(u,v),hm(u+.25,v),x),mix(hm(u,v+.25),hm(u+.25,v+.25),x),y)}
 async function group(k){
  if(!index.includes(k))return;
  if(cache.has(k))return cache.get(k);
  let r=(async()=>{
   let [res,footprints]=await Promise.all([fetch('tiles/'+k+'.bin'),fetch('tiles/'+k+'.json').then(r=>r.ok?r.json():[]).catch(()=>[])]);buildings.set(k,footprints);if(!res.ok)throw Error('Terrain');
   let raw=new Uint8Array(await res.arrayBuffer());
   if(raw[0]===31&&raw[1]===139)raw=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
   const keys=[];
   for(let o=0;o<raw.length;o+=294914){
    let id=raw[o]*256+raw[o+1];keys.push(id);store.set(id,{h:new Uint16Array(raw.buffer,o+2,16384),c:raw.subarray(o+32770,o+294914)})
   }
   return keys
  })();cache.set(k,r);try{await r}catch(e){cache.delete(k);throw e}
 }
 async function load(){
  let [buf,idx]=await Promise.all([fetch('ride.wasm').then(r=>r.arrayBuffer()),fetch('tiles/index.json').then(r=>r.json())]);
  wasm=(await WebAssembly.instantiate(buf)).instance.exports;index=idx;
  const m=wasm.memory.buffer;F=new Float32Array(m,wasm.mesh(),3100000);U=new Uint32Array(m,wasm.mesh(),3100000);C=new Float32Array(m,wasm.lens(),24);
  getSky('day');
 }
 function resolveTOD(){
  if(skyMode!=='auto')return skyMode;
  let m=typeof minute==='number'?minute:600;
  let hr=(m/60)%24;
  if(hr<6.2||hr>=18.6)return 'night';
  if(hr<7.7||hr>=16.8)return 'sunset';
  return 'day';
 }
 function getSky(tod){
  if(skyCache[tod])return skyCache[tod];
  let sky=document.createElement('canvas');sky.width=1536;sky.height=432;
  let c=sky.getContext('2d'),im=c.createImageData(sky.width,sky.height);
  function noise(x,y,n){
   let a=floor(x),b=floor(y),p=x-a,q=y-b;p=p*p*(3-2*p);q=q*q*(3-2*q);
   return mix(mix(rng(a%n,b),rng((a+1)%n,b),p),mix(rng(a%n,b+1),rng((a+1)%n,b+1),p),q)
  }
  for(let y=0;y<432;y++)for(let x=0;x<1536;x++){
   let f=y/432,u=x/1536,v=.55/(1.2-f),val=0;
   for(let j=1;j<=32;j*=2)val+=noise(u*12*j,v*4*j,12*j)/j;
   let cloud=clamp((val-1.03)*4,0,1)*clamp(f*5,0,1),p=(y*1536+x)*4;
   let g=f**1.65;
   if(tod==='night'){
    let star=(rng(x,y,91)>.9978&&f<.68)?rng(x,y,17)*215:0;
    let cFade=cloud*.18;
    im.data[p]=min(255,mix(7+24*g,42,cFade)+star);
    im.data[p+1]=min(255,mix(14+38*g,56,cFade)+star);
    im.data[p+2]=min(255,mix(38+64*g,88,cFade)+star);
   }else if(tod==='sunset'){
    im.data[p]=mix(52+192*g,255,cloud*.72);
    im.data[p+1]=mix(64+96*g,204,cloud*.72);
    im.data[p+2]=mix(132-24*g,164,cloud*.72);
   }else{
    im.data[p]=mix(24+166*g,252,cloud);
    im.data[p+1]=mix(124+96*g,252,cloud);
    im.data[p+2]=mix(222+20*g,255,cloud);
   }
   im.data[p+3]=255;
  }
  c.putImageData(im,0,0);skyCache[tod]=sky;return sky;
 }
 function route(t,rad=15){
  let [x,z]=position(t/M),a=position((t-rad)/M),b=position((t+rad)/M);
  let vx=b[0]-a[0],vz=b[1]-a[1],l=hypot(vx,vz)||1;
  return [(x-ux)*M,0,(z-uz)*M,vx/l,vz/l]
 }
 function baseAt(t){let r=route(t);local(...r);return r}
 function tree(x,y,z,h,seed,far){
  let k=2+floor(seed*7),col=[0x386633,0x49782e,0x577f3b,0x387449,0x71913b,0x396c38,0x487442][k-2];
  if(!far){local(x,y,z);box(0,h*.27,0,h*.038,h*.64,h*.035,0x695237)}
  function crown(cx,cy,cz,w,l,n){
   let top=[cx+w*.08,cy+l,cz],bot=[cx,cy-l*.85,cz],ring=[],rim=[];
   for(let i=0;i<n;i++){let a=2*PI*i/n+seed,v=w*(.77+.41*rng(k,i));ring.push([cx+v*cos(a),cy+(.08-rng(i,k)*.55)*l,cz+v*sin(a)]);rim.push([cx+v*.76*cos(a+.19),cy+(.46+rng(i,k)*.33)*l,cz+v*.77*sin(a+.19)])}
   for(let i=0;i<n;i++){let j=(i+1)%n,f=.98+.27*sin(2*PI*i/n+seed+1)+rng(i,k)*.22;put(top,rim[i],rim[j],tint(col,f*1.15));put(ring[i],rim[i],rim[j],tint(col,f));put(ring[i],ring[j],rim[j],tint(col,f*.92));put(bot,ring[j],ring[i],tint(col,f*.66))}
  }
  crown(x,y+h*.68,z,h*.34,h*.34,far?5:7);
  if(!far)for(let i=0;i<5;i++){let a=i*1.41+seed*7;crown(x+h*.24*cos(a),y+h*(.58+.27*rng(k,i)),z+h*.24*sin(a),h*.225,h*.21,5)}
 }
 function palm(x,y,z,h,seed){
  local(x,y,z);
  let bend=(seed-.5)*1.4;
  for(let i=0;i<4;i++){
   let y0=i*h/4,y1=(i+1)*h/4,b0=bend*(i/4)**2,b1=bend*((i+1)/4)**2;
   tube([b0,y0,0],[b1,y1,0],.26-i*.03,0x7d6548);
  }
  let tx=x+bend,ty=y+h,col=seed>.5?0x3f843a:0x4b913f;
  for(let i=0;i<6;i++){
   let a=i*PI/3+seed*3,r=h*.38;
   let p1=[tx,ty,z],p2=[tx+r*.55*cos(a),ty+.9,z+r*.55*sin(a)],p3=[tx+r*cos(a),ty-1.2,z+r*sin(a)];
   let s=[-sin(a)*.55,0,cos(a)*.55];
   put(p1,[p2[0]+s[0],p2[1],p2[2]+s[2]],p3,tint(col,1.08));
   put(p1,p3,[p2[0]-s[0],p2[1],p2[2]-s[2]],tint(col,.88));
  }
 }
 function city(x,y,z,seed){
  local(x,y,z);let h=3.5+floor(seed*3)*2.7,w=7+seed*4,l=8+seed*6;
  box(0,h/2-1,0,w,h+2,l,[0xf6dfbb,0xe4ecd9,0xecc399,0xecd2ae,0xf6f6f2][floor(seed*5)]);
  box(0,h,0,w+.65,.42,l+.7,seed>.4?0xc46c45:0xb9b5af);
  if(h>6)box(1,h+1,1,1.6,1.7,1.6,0x44545e);
  for(let k=-1;k<=1;k++)for(let dir of [-1,1]){
   let win=isNight&&rng(round(x+k),round(z+dir))>.42?0xffdf8c:0x476078;
   let lit=isNight&&win===0xffdf8c;
   box(k*2.2,h-1.6,dir*l/2,1.16,1.32,.1,win,lit);box(dir*w/2,h-1.6,k*2.3,.1,1.32,1.2,win,lit);
  }
 }
 function nearCoastal(t){
  return train.stops.some(st=>{
   let meta=stationMeta[st.code];
   return meta?.style==='coastal'&&abs(st.pos[2]*M-t)<5500;
  });
 }
 function terrain(){
  let track=[];
  for(let t=anchor-2300;t<=anchor+2300;t+=45){let r=route(t);track.push([r[0],r[2]])}
  const dist=(x,z)=>{
   let d=1e9;
   for(let i=1;i<track.length;i++){
    let a=track[i-1],b=track[i],u=x-a[0],v=z-a[1],dx=b[0]-a[0],dz=b[1]-a[1],f=clamp((u*dx+v*dz)/(dx*dx+dz*dz||1),0,1);
    d=min(d,(u-f*dx)**2+(v-f*dz)**2)
   }
   return sqrt(d)
  };
  let xs=[0];for(let i=5;i<=2400;i+=(i<90?5:i<300?15:i<800?40:95))xs.push(i);
  xs=xs.slice(1).reverse().map(v=>-v).concat(xs);
  let grid=xs.map(z=>xs.map(x=>{
   let u=ux+x/M,v=uz+z/M,k=landClass(u,v),d=dist(x,z),y=alt(u,v)-zero;
   let f=clamp((d-14)/125,0,1);y=clamp(y,-.19*d,.37*d)*f;
   return [x,y-.51,z,k,d];
  }));
  let lf=lightFactor();
  for(let j=1;j<xs.length;j++)for(let i=1;i<xs.length;i++){
   let a=grid[j-1][i-1],b=grid[j-1][i],c=grid[j][i],d=grid[j][i-1],k=a[3];
   let col=colorByClass[k]||0x739d55;
   if(a[4]<8)col=0x9b9771;else if(a[4]<20&&k!==50)col=0x799440;
   let light=1+.25*(b[1]-a[1])/(b[0]-a[0])+.24*(d[1]-a[1])/(d[2]-a[2]);
   if(k===40)light*=.86+rng(floor((a[0]+ux*M)/45),floor((a[2]+uz*M)/57))*.26;
   let tc=tint(col,clamp(light,.55,1.2)*(.96+.09*rng(i,j))*lf)|0x1000000;
   putRaw(a,b,c,tc);putRaw(a,c,d,tc);
  }
  let coastal=nearCoastal(anchor);
  function scatter(step,near,far){
   let gx=round(ux*M/step),gz=round(uz*M/step),cells=Math.ceil(far/step);
   for(let i=-cells;i<=cells;i++)for(let j=-cells;j<=cells;j++){
    let a=gx+i,b=gz+j,n=rng(a,b),x=(a+rng(a,b,2))*step-ux*M,z=(b+rng(a,b,3))*step-uz*M,r=hypot(x,z);
    if(r<near||r>far)continue;
    let u=ux+x/M,v=uz+z/M,k=landClass(u,v),d=dist(x,z);
    if(d<44||k===80)continue;
    let h=clamp(alt(u,v)-zero,-.19*d,.37*d)*clamp((d-14)/125,0,1)-1;
    if(k===50&&step>=15&&n<.58&&d>45&&r<600&&(!mapped||r>320)){city(x,h,z,n);continue}
    if(n>(k===10?.95:k===20?.44:k===50?.15:.048))continue;
    if(coastal&&r<240&&rng(a,b,77)<.42)palm(x,h,z,8+rng(a,b,9)*5,rng(a,b,44));
    else tree(x,h,z,(r<180?7:10)+rng(a,b,9)*9,rng(a,b,44),r>140);
   }
  }
  C[16]=count;
  let mapped=0;
  for(const [key,rows] of buildings){
   let [i,j]=key.split('-').map(Number);
   for(const arr of rows){
    let u=i*96+arr[1]/1000,v=j*96+arr[2]/1000;
    let x=(u-ux)*M,z=(v-uz)*M;if(abs(x)>350||abs(z)>350||mapped>1350)continue;
    let d=dist(x,z);if(d<35)continue;
    let y=clamp(alt(u,v)-zero,-.19*d,.37*d)*clamp((d-14)/125,0,1)-.5;
    let nodes=[],h=y+min(arr[0],28),shade=rng(round(u*1000),round(v*1000)),wall=tint(0xefd9b8,.8+.25*shade),roof=shade<.5?0xb95736:0xb3b1a8;
    for(let k=1;k<arr.length-1;k+=2)nodes.push([(96*i+arr[k]/1000-ux)*M,h,(96*j+arr[k+1]/1000-uz)*M]);
    let mx=nodes.reduce((s,p)=>s+p[0],0)/nodes.length,mz=nodes.reduce((s,p)=>s+p[2],0)/nodes.length;
    for(let k=0;k<nodes.length;k++){
     let a=nodes[k],b=nodes[(k+1)%nodes.length];let off=(b[0]-a[0])/(hypot(b[0]-a[0],b[2]-a[2])||1);
     face(a,b,[b[0],y-5,b[2]],[a[0],y-5,a[2]],tint(wall,.84+.15*off));
     put(a,b,[mx,h+(shade<.5?1.2:0),mz],tint(roof,.95-.12*off))
    }mapped++
   }
  }
  scatter(8,0,145);scatter(17,145,470);scatter(34,470,980);
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
   let x=i*17,z=j*17;
   if(!mapped&&landClass(ux+x/M,uz+z/M)===50&&dist(x,z)>44&&rng(i,j)>.38)city(x,-1,z,rng(j,i))
  }
  C[17]=count;for(let i=0;i<3600;i++){
   let x=rng(i,4)*206-103,z=rng(i,3)*206-103,d=dist(x,z);if(d<4||d>32)continue;
   let a=rng(i,1),h=.17+a*.64;put([x-.14,-.54,z],[x+.14,-.54,z],[x+.2*a,h-.5,z+.1],a>.4?0x9db74a:0x5d782f)
  }
 }
 // Full 3x5 voxel font for crisp 3D station code signboards & locomotive numbers
 const FONT={
  A:'25755',B:'65656',C:'74447',D:'65556',E:'74647',F:'74644',G:'74557',H:'55755',I:'72227',
  J:'11152',K:'56465',L:'44447',M:'57555',N:'57775',O:'75557',P:'75744',Q:'75563',R:'65765',
  S:'74317',T:'72222',U:'55557',V:'55552',W:'55572',X:'55255',Y:'55222',Z:'71247',
  '0':'75557','1':'26227','2':'71747','3':'71717','4':'55711','5':'74717','6':'74757','7':'71111','8':'75757','9':'75717'
 };
 function boardText(text,cx,cy,cz,size,col,side=1){
  let total=text.length*4-1;
  for(let i=0;i<text.length;i++){
   let g=FONT[text[i]];if(!g)continue;
   for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(Number(g[j])&(4>>k)){
    let z=cz+(i*4+k-total/2)*size*side,y=cy+(2-j)*size;
    box(cx,y,z,.09,size*.95,size*.95,col,isNight);
   }
  }
 }
 function signTextFront(text,cx,cy,cz,size,col){
  let total=text.length*4-1;
  for(let i=0;i<text.length;i++){
   let g=FONT[text[i]];if(!g)continue;
   for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(Number(g[j])&(4>>k)){
    let x=cx+(i*4+k-total/2)*size,y=cy+(2-j)*size;
    box(x,y,cz,size*.95,size*.95,.12,col,isNight);
   }
  }
 }
 // Bespoke 3D station complex generator for all 52 Karnataka stops
 function station3D(st,t){
  let meta=stationMeta[st.code]||{tier:1,style:'town'};
  let tier=meta.tier||1,style=meta.style||'town';
  let span=tier===3?9:tier===2?7:5;
  // Color palette by regional architectural style
  const palettes={
   palace:{wall:0xf7e1a8,trim:0xc94f3a,roof:0xd99b26,canopy:0x9e322a,accent:0xf4d268},
   metro:{wall:0xeef3f7,trim:0x1b5ec7,roof:0x2b3e56,canopy:0x1e66bd,accent:0x62a8ff},
   junction:{wall:0xf3e7cf,trim:0x1f5699,roof:0x4b5c6e,canopy:0x2a76a8,accent:0xf2ba1c},
   ghat:{wall:0xf4ebd8,trim:0x7d3b27,roof:0xb84a2a,canopy:0xa84326,accent:0x3f7045},
   coastal:{wall:0xfaf0df,trim:0x0f7d78,roof:0xc15230,canopy:0xba4c2c,accent:0x20a49b},
   heritage:{wall:0xf4dfc0,trim:0x94482a,roof:0xc47d3b,canopy:0x8e5630,accent:0xe8be62},
   town:{wall:0xf0e8d8,trim:0x2e5f99,roof:0x8d4a34,canopy:0x3781ac,accent:0xf2ba1c}
  };
  let pal=palettes[style]||palettes.town;
  let winCol=(isNight||isSunset)?0xffd97d:0x35536d,winLit=isNight||isSunset;
  let lampCol=(isNight||isSunset)?0xfff2aa:0xf6f6ec,lampLit=isNight||isSunset;

  // Dual platforms (Main Platform 1 on +X side, Secondary Platform 2 on -X side for tier>=2)
  for(let i=-span;i<=span;i++){
   baseAt(t+i*17);
   // Main Platform 1
   box(12.6,.09,0,10.8,1.45,17.2,0xcabca4);
   box(7.4,.85,0,.32,.07,17.1,0xf4ca4d);
   // Platform 2 on major & town stations
   if(tier>=2){
    box(-7.5,.09,0,8.2,1.45,17.2,0xc7b9a1);
    box(-3.65,.85,0,.32,.07,17.1,0xf4ca4d);
   }
   // Canopies
   if(abs(i)<=(tier===3?6:tier===2?4:2)){
    box(13.2,5.8,0,11.6,.34,17.3,pal.canopy);
    box(13.2,6.02,0,4.5,.28,17.2,pal.accent);
    box(10.2,3.1,0,.3,5.6,.3,0x38577d);
    box(16.1,3.1,0,.3,5.6,.3,0x38577d);
    // Warm platform ceiling lamps
    if(i%2===0){
     box(12.2,5.55,0,.65,.18,1.4,lampCol,lampLit);
    }
    if(tier===3&&abs(i)<=4){
     box(-7.6,5.7,0,7.8,.32,17.3,pal.canopy);
     box(-7.6,3.0,0,.28,5.5,.28,0x38577d);
    }
   }
   // Benches
   if(i%2===1&&abs(i)<=span-1){
    box(14.5,1.2,0,1.1,.55,3.2,0x6e472b);
    box(15.0,1.7,0,.15,.7,3.2,0x583820);
   }
   // Iconic Indian Railways yellow concrete station nameboard at BOTH ends!
   if(abs(i)===span-1){
    let zSide=i>0?1:-1;
    box(10.8,3.2,0,5.8,1.85,.28,0xf6c324,isNight);
    box(10.8,4.2,0,6.0,.18,.34,0x222730);
    box(10.8,2.2,0,6.0,.18,.34,0x222730);
    signTextFront(st.code,10.8,3.2,.16*zSide,.26,0x14181f);
    for(let x of [8.5,13.1])box(x,1.9,0,.22,2.7,.22,0x28303b);
   }
   // Platform lamp posts beyond canopy
   if(abs(i)>=(tier===3?7:tier===2?5:3)&&abs(i)%2===0){
    box(15.8,3.2,0,.16,5.2,.16,0x3c4957);
    box(15.2,5.6,0,1.4,.22,.22,0x3c4957);
    box(14.6,5.48,0,.48,.24,.48,lampCol,lampLit);
   }
  }

  // Grand Station Terminal Building at center (t)
  baseAt(t);
  let bw=tier===3?13:tier===2?10:8,bh=tier===3?10.5:tier===2?7.5:5.6,bl=tier===3?56:tier===2?34:20;
  let bx=23.5;
  box(bx,bh/2+.5,0,bw,bh,bl,pal.wall);
  box(bx,bh+.7,0,bw+1.2,.65,bl+1.2,pal.trim);
  box(bx,bh+1.3,0,bw+.4,.6,bl+.4,pal.roof);
  // Entrance portico
  box(bx-bw/2-1.8,2.6,0,3.8,4.2,tier===3?14:9,pal.wall);
  box(bx-bw/2-1.8,4.9,0,4.2,.5,tier===3?15:10,pal.trim);
  // Glowing arched windows along platform facade
  let wCount=tier===3?6:tier===2?4:2;
  for(let w=-wCount;w<=wCount;w++){
   let wz=w*(bl/(wCount*2+1.4));
   box(bx-bw/2-.08,3.4,wz,.12,2.3,1.8,winCol,winLit);
   if(tier>=2)box(bx-bw/2-.08,7.1,wz,.12,1.9,1.5,winCol,winLit);
  }
  // Roof signboard facing the tracks with the station code
  box(bx-bw/2,bh+2.4,0,.45,2.3,max(10,st.code.length*2.6),0xf6c324,isNight);
  boardText(st.code,bx-bw/2-.28,bh+2.4,0,.35,0x14181f,1);

  // Special architectural landmark features
  if(style==='palace'){
   // Royal Mysuru / KSR Bengaluru Indo-Saracenic domes + central clock tower
   dome(bx,bh+1.6,0,4.8,6.5,pal.roof,10);
   box(bx,bh+8.5,0,.35,2.4,.35,0xf7e38c,isNight);
   for(let sz of [-bl*.34,bl*.34]){
    box(bx,bh+2.6,sz,4.6,3.2,4.6,pal.wall);
    dome(bx,bh+4.2,sz,2.7,3.8,pal.roof,8);
   }
  }else if(style==='metro'){
   // Modern glass atrium arch
   box(bx-1,bh+2.8,0,bw-2,3.4,bl*.6,0x275d9e);
   box(bx-bw/2+.5,bh+2.8,0,.4,2.8,bl*.54,0x89c4ff,isNight);
  }else if(style==='junction'){
   // Classic Indian Railways clock tower
   box(bx,bh+4.5,0,5.2,6.8,5.2,pal.wall);
   box(bx,bh+8.1,0,5.6,.5,5.6,pal.trim);
   pyramid(bx,bh+8.3,0,5.2,3.2,5.2,pal.roof);
   box(bx-2.65,bh+5.2,0,.12,2.2,2.2,0xfff6d2,true);
  }else if(style==='ghat'||style==='coastal'){
   // Iconic sloped Mangalore-tile heritage roof
   pyramid(bx,bh+1.5,0,bw+2.4,4.2,bl+2.4,pal.roof);
   // Coastal palms around station plaza!
   if(style==='coastal'){
    for(let pz of [-bl*.55,bl*.55,0]){
     let wp=P(bx+bw/2+8,-.5,pz);
     palm(wp[0],wp[1],wp[2],11+rng(round(wp[0]),round(wp[2]))*3,rng(round(pz),7));
    }
   }
  }else if(style==='heritage'){
   // Shravanabelagola hillside monolith silhouette in distance
   if(st.code==='SBGA'){
    let mh=26;
    box(76,mh/2-2,12,22,mh,26,0x998e7c);
    pyramid(76,mh-2,12,20,10,22,0x8c8170);
    // Tiny serene silhouette peak
    box(76,mh+10.5,12,3.2,8,2.2,0xe8dcc8);
   }
   dome(bx,bh+1.6,0,3.4,4.2,pal.roof,8);
  }

  // Foot Overbridge (FOB) spanning across both tracks on tier >= 2 stations
  if(tier>=2){
   baseAt(t+22);
   box(2.5,8.2,0,26,.45,3.2,0x455666);
   box(2.5,9.3,1.5,26,1.8,.16,0x5c7288);
   box(2.5,9.3,-1.5,26,1.8,.16,0x5c7288);
   box(2.5,10.5,0,26.6,.22,3.8,pal.canopy);
   for(let x of [-7.5,12.5]){
    box(x,4.4,0,.45,8.2,3.1,0x3a4958);
    // Stair ramp down to platform
    tube([x,8.0,0],[x,1.0,-10.5],.42,0x4a5968);
   }
  }

  // Classic Indian Railways Elevated Water Tower on tier >= 2 stations
  if(tier>=2){
   baseAt(t-span*17-10);
   for(let sx of [-2.2,2.2])for(let sz of [-2.2,2.2])box(16.5+sx,5.5,sz,.48,11,.48,0x7d848a);
   box(16.5,12.2,0,5.8,3.6,5.8,0xd2cfc7);
   box(16.5,14.2,0,6.2,.42,6.2,pal.trim);
   box(16.5,12.2,2.95,4.2,1.1,.1,pal.accent);
  }

  // Colour-light Signal Gantries at both ends of every station
  for(let end of [-1,1]){
   baseAt(t+end*(span*17+22));
   box(-3.2,3.6,0,.22,7.2,.22,0x4a545e);
   box(-3.2,6.6,0,.95,1.8,.65,0x1f252c);
   box(-3.2,7.0,.36,.34,.34,.1,end>0?0x22e56b:0xff4036,true);
   box(-3.2,6.2,.36,.34,.34,.1,0xffbb22,isNight);
  }
 }
 function railway(){
  let s0=anchor-860,s1=anchor+860;
  for(let ofs of [0,5.3]){
   let last;
   for(let t=s0;t<=s1;t+=4){
    baseAt(t,10);
    let pts=[[-2.25,-.59],[-1.68,-.21],[1.68,-.21],[2.25,-.59],[-.84,-.07],[.84,-.07]].map(([x,y])=>P(x+ofs,y,0));
    if(last){
     for(let k=0;k<3;k++)face(last[k],last[k+1],pts[k+1],pts[k],k===1?0x17f7971:0x15c5952);
     for(let k of [4,5])bar(last[k],pts[k],.081,0xaeb8b8)
    }
    last=pts
   }
   for(let i=round(anchor/.67)-490;i<=round(anchor/.67)+490;i++){
    baseAt(i*.67,10);box(ofs,-.195,0,2.77,.14,.235,0xc4beb2)
   }
  }
  for(let i=floor(anchor/54)-12;i<=floor(anchor/54)+12;i++){
   let t=54*i;baseAt(t);
   for(let sign of [-1,1]){
    let x=sign<0?-3.25:8.55,rail=sign<0?0:5.3;
    box(x,3.55,0,.14,8.2,.22,0x737f7f);box(x,0,0,.49,1,.49,0xbcb7a6);
    tube([x,6.85,0],[rail-.23*sign,5.91,0],.044,0x424e50);tube([x,4.87,0],[rail,6.05,0],.045,0x354b4b);
    tube([x-sign*1.25,5.35,0],[rail,5.54,0],.033,0x44484a);
    for(let j=0;j<4;j++)box(x-sign*(.4+.09*j),6.71-.025*j,0,.044,.19,.17,0x422e28)
   }
   for(let ofs of [0,5.3]){
    baseAt(t);let p=P(ofs,5.52,0),q=P(ofs,6.12,0);
    baseAt(t+54);let r=P(ofs,5.52,0),s=P(ofs,6.12,0);
    bar(p,r,.012,0x2d353a);bar(q,s,.014,0x343c46)
   }
  }
  // Yellow kilometre milestone posts along the line
  for(let i=floor(anchor/200)-3;i<=floor(anchor/200)+3;i++){
   baseAt(i*200);
   box(-4.2,.55,0,.55,1.2,.18,0xf4ca4d);
   box(-4.2,1.2,0,.55,.22,.18,0x1d232b);
  }
  // Build full 3D architectural station complexes for nearby stations
  for(const st of train.stops){
   let t=st.pos[2]*M;if(abs(t-anchor)>560)continue;
   station3D(st,t);
  }
 }
 function wheels(length){
  box(0,.93,0,2.94,.41,length,0x1c2530);
  for(let dir of [-1,1]){
   let center=dir*(length*.5-3.3);box(0,.64,center,2.59,.63,4.8,0x34404a);
   for(let j of [-1,0,1])for(let side of [-1,1]){
    let z=center+j*1.78;
    for(let i=0;i<10;i++){
     let t=PI*i/5,q=t+PI/5;
     put(P(side*1.34,.51,z),P(side*1.34,.51+.5*cos(t),z+.5*sin(t)),P(side*1.34,.51+.5*cos(q),z+.5*sin(q)),0x181e22)
    }
    box(side*1.37,.53,z,.14,.34,.38,0x677077)
   }
   for(let side of [-1,1])box(side*1.4,.76,center,.11,.11,4.27,0x7c8184)
  }
  box(0,.63,0,2.23,.7,length-13,0x3e474a)
 }
 function inscription(s,text,at,y,size){
  for(let i=0;i<text.length;i++){
   let glyph=FONT[text[i]];if(!glyph)continue;
   for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(Number(glyph[j])&(4>>k)){
    let x=s*1.622,z=at+s*(i*4+k-2*text.length)*size,h=y-j*size;
    face(P(x,h,z),P(x,h-size,z),P(x,h-size,z+size*.97*s),P(x,h,z+size*.97*s),0x182535)
   }
  }
 }
 function loco(vande){
  wheels(20);let white=vande?0xeff9ff:engine, stripe=vande?0x165eb4:0xe13b2b;
  box(0,2.53,0,3.16,2.94,19.94,white);box(0,2.11,0,3.2,.37,20,stripe);box(0,1.32,0,3.2,.17,20,stripe);
  box(0,4.04,0,3.03,.24,19.78,0x68737b);box(0,4.21,0,2.58,.18,12.2,0x586569);
  // Aerodynamic nose cap for Vande Bharat
  if(vande){
   box(0,2.2,10.55,2.92,2.15,1.2,0xeff9ff);
   box(0,1.25,11.25,2.7,.52,.8,0x165eb4);
   box(0,3.4,10.65,2.8,.85,1.1,0x122638);
  }
  for(let s of [-1,1]){
   inscription(s,'INDIAN RAILWAYS',0,2.874,.088);
   inscription(s,String(train.id),0,1.85,.068);
   for(let i=-2;i<=2;i++){
    box(s*1.602,3.37,i*2.17,.05,.8,1.7,0x273642);
    for(let j=0;j<5;j++)box(s*1.64,3.04+j*.148,i*2.17,.035,.032,1.66,0x79848a)
   }
   for(let dir of [-1,1]){
    box(s*1.6,3.24,dir*8.79,.06,.89,1.36,isNight?0xffde88:0x122939,isNight);
    box(s*1.59,2.62,dir*7.17,.045,2.43,1.04,0xb7c2c3);
    box(s*1.63,3.21,dir*7.17,.04,.72,.74,0x1a3447);
    box(s*1.66,2.05,dir*7.86,.05,1.94,.045,0xf7f7ec);
    for(let j=0;j<3;j++)box(s*1.55,.56+j*.225,dir*7.18,.32,.062,.9,0x707977)
   }
  }
  box(0,3.26,9.994,3.02,1.26,.078,0x1d2830);
  for(let s of [-1,1]){
   box(.734*s,3.29,10.05,1.32,1.01,.042,0x356078);
   box(.734*s,3.06,10.077,1.31,.31,.027,0x172e3e);
   for(let j=0;j<6;j++)box(.734*s,2.9+j*.153,10.09,1.35,.029,.023,0x141c22);
   tube([.15*s,2.79,10.111],[.98*s,3.52,10.111],.027,0x0f161c);
   box(s*1.2,1.75,10.04,.32,.28,.11,0x1d2731);
   box(s*1.2,1.75,10.108,.22,.18,.04,0xffedb5,true);
   box(s*.94,.99,10.1,.32,.32,.42,0x13181f);box(s*.94,.99,10.3,.5,.47,.105,0x404346);
   box(s*1.3,3.92,10.02,.38,.12,.16,0xf2f3d8,isNight);
   box(s*.71,4.27,8,.123,.115,.83,0x262e37)
  }
  box(0,3.99,10,.73,.34,.33,0x333338);
  for(let s of [-1,1])box(s*.154,4,10.18,.202,.196,.09,0xfff6b8,true);
  // Dramatic glowing headlight cone at night / sunset
  if(isNight||isSunset){
   let c=isNight?0xfff1a8:0xffdf8c;
   face(P(-.4,3.8,10.4),P(.4,3.8,10.4),P(4.2,.15,34),P(-4.2,.15,34),c,true);
  }
  for(let j=0;j<3;j++)box(0,2.55-.084*j,10.065,.505,.084,.02,[0xf68520,0xf6f8eb,0x198546][j]);
  box(0,.95,10.33,.53,.44,.77,0x141619);
  for(let j=-6;j<=6;j++)box(j*.195,.48,10.12,.071,.72,.081,0x343d42);
  box(0,.2,10.12,2.7,.111,.081,0x282f30);
  for(let z of [-6,5]){
   for(let s of [-1,1]){
    box(s*.77,4.34,z,.264,.42,.28,0x683e32);
    tube([s*.74,4.46,z],[s*.74,4.95,z+1.2],.055,0xac3628);
    tube([s*.74,4.95,z+1.2],[s*.74,5.47,z-.32],.045,0x932b1e)
   }
   box(0,5.47,z-.32,2.5,.086,.19,0x353d43)
  }
  for(let i=-4;i<=4;i++){box(.12,4.42,i*.76,.34,.3,.38,0x77473a)}
  box(.12,4.59,0,.06,.06,9,0x262c30)
 }
 function coach(n,vande){
  wheels(23.5);let c=vande?0xeff4f7:red;
  let winCol=isNight?0xffdf88:isSunset?0xffcf77:0x305471,winLit=isNight||isSunset;
  box(0,2.54,0,3.21,2.92,23.45,c);box(0,1.51,0,3.24,.86,23.5,vande?0x174dac:0xafb5b6);
  box(0,3.96,0,3.16,.27,23.38,0xdce0dd);box(0,4.16,0,2.73,.21,23.17,0xbac6ca);
  box(0,2.53,11.95,2.64,2.93,.68,0x1f262c);
  for(let s of [-1,1]){
   box(s*1.614,2.92,0,.06,1.28,19.34,vande?0x122f61:0x9c2823);
   for(let j=-6;j<=6;j++){
    box(s*1.657,2.93,j*1.436,.056,1,1.21,0x182531);
    box(s*1.69,3.07,j*1.436,.036,.58,1.09,winCol,winLit);
   }
   for(let d of [-1,1]){
    box(s*1.625,2.48,10.5*d,.09,2.56,1.1,vande?0x2977c3:0x942a26);
    box(s*1.683,3.02,10.5*d,.037,.72,.64,0x1d343f);
    box(s*1.69,2.37,d*11.14,.055,1.87,.05,0xefe4da)
   }
   box(s*1.645,3.68,-7,.05,.26,1.94,0xffcf54);box(0,4.31,s*7,2.18,.3,3.75,0x939fa5)
  }
 }
 function train3D(t){
  for(let j=0;j<10;j++){
   local(...route(t-(j?22.4+(j-1)*24.2:0)));
   j?coach(j,train.id===20661):loco(train.id===20661)
  }
 }
 function setMode(k,anim=true){
  mode=k;
  let poses={
   front:[-.61,.169,36,-5],
   side:[-1.46,.16,38,-14],
   cab:[PI,.045,26,37],
   station:[-.92,.29,62,14],
   air:[-.59,.64,140,-22],
   rear:[-2.58,.25,57,-201]
  };
  let ends=poses[k]||poses.front;
  if(anim){let diff=(ends[0]-angle)%(2*PI);if(diff>PI)diff-=2*PI;if(diff<-PI)diff+=2*PI;ends[0]=angle+diff;tween={from:[angle,pitch,radius,pan],to:ends,start:performance.now()}}
  else{[angle,pitch,radius,pan]=ends;tween=null}
  document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('selected',el.dataset.view===k));dirty=true
 }
 function setSky(k){
  skyMode=k;lastTOD='';oldKey='';dirty=true;
 }
 function render(t){
  if(!ready3)return;
  count=staticCount;train3D(t);
  if(tween){
   let p=clamp((performance.now()-tween.start)/850,0,1);[angle,pitch,radius,pan]=tween.to.map((v,i)=>mix(tween.from[i],v,p*p*(3-2*p)));
   if(p===1)tween=null
  }
  let rearBias=pan<-80?pan:0;let [x,y,z,dx,dz]=route(t+rearBias,28),a=dx*cos(angle)-dz*sin(angle),b=dz*cos(angle)+dx*sin(angle);
  let target=[x+dx*(pan-rearBias),2.42,z+dz*(pan-rearBias)],eye=[target[0]+radius*a*cos(pitch),target[1]+radius*sin(pitch),target[2]+radius*b*cos(pitch)];
  const f=normalize(target.map((v,i)=>v-eye[i])),r=normalize(cross(f,[0,1,0])),up=cross(r,f);
  let focal=min(ih*1.04,iw*.85);if(mobile())focal=min(ih*.91,iw*.88);C[18]=radius;
  C.set([...eye,...r,...up,...f,focal,0,x,z]);
  let horizon=ih/2-Math.tan(pitch)*focal;
  let sc=iw*2.6,off=((Math.atan2(f[0],f[2])/(2*PI))%1+1)%1;
  let tod=resolveTOD(),skyImg=getSky(tod);
  context.fillStyle=tod==='night'?'#0b152a':tod==='sunset'?'#e09a7a':'#bbd5e3';
  context.fillRect(0,0,iw,ih);
  let skyH=ih*.83;
  for(let j=0;j<=1;j++)context.drawImage(skyImg,-off*sc+j*sc,horizon-skyH+ih*.06,sc+1,skyH);
  U8.fill(0);
  wasm.render(iw,ih,count);
  if(!img)img=new ImageData(U8,iw,ih);
  bg.getContext('2d').putImageData(img,0,0);context.drawImage(bg,0,0);
  // Subtle night/sunset atmospheric vignette overlay for crisp contrast
  if(tod==='night'){
   context.fillStyle='rgba(6,14,34,0.18)';context.fillRect(0,0,iw,ih);
  }else if(tod==='sunset'){
   context.fillStyle='rgba(255,130,60,0.06)';context.fillRect(0,0,iw,ih);
  }
  if(tween)dirty=true;
 }
 let U8;
 function resize(){
  if(!wasm)return;
  let w=screen.clientWidth,h=screen.clientHeight;
  if(!w||!h)return;
  ratio=min(1.85,window.devicePixelRatio*1.45,sqrt(2150000/(w*h)),2050/w);
  iw=screen.width=round(w*ratio);ih=screen.height=round(h*ratio);
  bg=document.createElement('canvas');bg.width=iw;bg.height=ih;img=null;
  U8=new Uint8ClampedArray(wasm.memory.buffer,wasm.pixels(),4*iw*ih)
 }
 function rebuild(anchorId){
  let tod=resolveTOD();isNight=tod==='night';isSunset=tod==='sunset';lastTOD=tod;
  anchor=anchorId;[ux,uz]=position(anchor/M);zero=alt(ux,uz);
  count=0;terrain();railway();staticCount=count;if(count>305000)throw Error("Scene limit");ready3=true;
 }
 let busy='',oldKey='';
 function draw(){
  const t=distance()*M,tod=resolveTOD();
  let id=round(t/120)*120,key=train.id+'-'+id+'-'+tod;
  if(tod!==lastTOD&&ready3)oldKey='';
  if(key!==oldKey&&busy!==key){
   let ticket=++requestId;busy=key;
   if(!ready3||prev!==train||abs(t-anchor)>280){ready3=false;view.hidden=false;view.textContent=T('Building 3D view…','3D ದೃಶ್ಯ ಸಿದ್ಧವಾಗುತ್ತಿದೆ…')}
   (async()=>{
    if(!loader)loader=load();await loader;
    if(ticket!==requestId)return;
    let [x,y]=position(id/M);let sets=new Set();
    for(let u of [-8,0,8])for(let v of [-8,0,8])sets.add(floor((x+u)/96)+'-'+floor((y+v)/96));
    await Promise.all([...sets].map(group));if(ticket!==requestId)return;
    if(cache.size>12)for(let [k,p] of cache){if(!sets.has(k)&&cache.size>9){cache.delete(k);buildings.delete(k);p.then(keys=>keys.forEach(k=>store.delete(k))).catch(()=>{})}}
    if(!ready3)resize();rebuild(id);view.hidden=true;prev=train;oldKey=key;busy='';dirty=true;
   })().catch(e=>{console.error(e);busy=key;view.hidden=false;view.textContent=T('Scene unavailable. Tap to retry.','ದೃಶ್ಯ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.')})
  }else if(key===oldKey&&busy){++requestId;busy='';ready3=true;view.hidden=true}
  if(ready3)render(t)
 }
 view.onclick=()=>{busy='';if(!wasm)loader=null;dirty=true};
 const fingers=new Map();
 screen.onpointerdown=e=>{screen.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[e.clientX,e.clientY])};
 screen.onpointermove=e=>{
  let p=fingers.get(e.pointerId);if(!p)return;let [u,v]=p;tween=null;
  if(fingers.size===2){let [a,b]=[...fingers.values()].find(f=>f!==p);radius=clamp(radius*hypot(a-u,b-v)/max(1,hypot(a-e.clientX,b-e.clientY)),16,230)}
  else{angle-=(e.clientX-u)*.007;pitch=clamp(pitch+(e.clientY-v)*.004,.045,1.28)}
  fingers.set(e.pointerId,[e.clientX,e.clientY]);dirty=true
 };
 screen.onpointerup=screen.onpointercancel=e=>fingers.delete(e.pointerId);
 screen.onwheel=e=>{e.preventDefault();tween=null;radius=clamp(radius*Math.exp(e.deltaY*.001),16,230);dirty=true};
 for(let el of document.querySelectorAll('[data-view]'))el.onclick=()=>setMode(el.dataset.view);
 return {draw,resize,setMode,setSky,getSkyMode:()=>skyMode,getTOD:resolveTOD,canPlay:()=>ready3,elevationAt:(u,v)=>alt(u,v),zoom:r=>{tween=null;radius=clamp(radius*r,16,230);dirty=true}}
})();
