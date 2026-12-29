const icon=k=>icons[k]||'', mobile=()=>innerWidth<=740;
let ride=true,reportMode=false,reports={},reportsMeta={generated:null,live:false},reportDist=null,autoLiveApplied=false;
let kn=true,bookmarks=[],train,minute,nowIndex,playing=false,following=false,details=false,speed=1,tracks,ready=false,frame=0,last=0,dirty=true,hits=[],tween=null;
try{kn=localStorage.railLanguage!=='en';bookmarks=JSON.parse(localStorage.railSaves||'[]')}catch{}
const T=(en,ka)=>kn?ka:en, translate=s=>s.split('|')[+kn],nameOf=c=>stationNames[c][+kn],trainName=t=>t.name[+kn];
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0');
const dur=m=>Math.floor(m/60)+T('h ','ಗಂ ')+(m%60?m%60+T('m','ನಿ'):'');
const tip=(id,title)=>{let el=typeof id==='string'?$(id):id;el.title=title;el.setAttribute('aria-label',title)};
const first=t=>nameOf(t.stops[0].code), final=t=>nameOf(t.stops.at(-1).code);
const q=$('#query'),seek=$('#seek'),rows=$('#rows'),dlg=$('dialog'),result=$('#results'),aside=$('aside');
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
function translateUI(){
 document.documentElement.lang=kn?'kn':'en';
 document.querySelectorAll('[data-t]').forEach(el=>el.textContent=translate(el.dataset.t));
 document.querySelectorAll('[data-tip]').forEach(el=>tip(el,translate(el.dataset.tip)));
 $('#lang').innerHTML=icon('languages')+T('ಕನ್ನಡ','English');
 q.placeholder=mobile()?T('Train or station','ರೈಲು ಅಥವಾ ನಿಲ್ದಾಣ'):T('Search by train number, name or station','ರೈಲು ಸಂಖ್ಯೆ, ಹೆಸರು ಅಥವಾ ನಿಲ್ದಾಣ ಹುಡುಕಿ');
 tip(q,q.placeholder);tip('#seek',T('Journey time','ಪ್ರಯಾಣದ ಸಮಯ'));tip('#speed',T('Playback speed','ದೃಶ್ಯದ ವೇಗ'));tip('#follow',T('Follow train','ರೈಲು ಹಿಂಬಾಲಿಸಿ'));tip('#flat',T('Top view','ಮೇಲ್ನೋಟ'));tip('#relief',T('3D train camera','3D ರೈಲು ದೃಶ್ಯ'));
 if(train)renderInfo();renderFleetDock();dirty=true
}
function renderInfo(){
 $('#number').textContent=$('#mobileNo').textContent=train.id;
 $('#name').textContent=trainName(train);$('#ends').innerHTML=first(train)+'<i></i>'+final(train);
 $('#stats').innerHTML=[['route',train.km+T(' km',' ಕಿ.ಮೀ.')],['clock-3',dur(train.end-train.start)],['map-pin',train.stops.length+T(' stations',' ನಿಲ್ದಾಣಗಳು')]].map(([i,v])=>'<span>'+icon(i)+v+'</span>').join('');
 $('#save').classList.toggle('marked',bookmarks.includes(train.id));
 tip('#save',bookmarks.includes(train.id)?T('Remove from saved','ಪಟ್ಟಿಯಿಂದ ತೆಗೆದುಹಾಕಿ'):T('Save train','ರೈಲು ಉಳಿಸಿ'));
 $('#stopsTab').classList.toggle('active',!details);$('#detailsTab').classList.toggle('active',details);
 rows.innerHTML=details?detailHTML():train.stops.map((s,i)=>`<button class="stop" data-stop="${i}"><i class="dot"></i><span class="station">${nameOf(s.code)}<small>${s.code}</small></span><time>${clock(s.a)}</time></button>`).join('');
 nowIndex=-1;sync();if(details)rows.scrollTop=0
}
function detailHTML(){
 return `<section class="details"><strong>${T('Running days','ರೈಲು ಸಂಚರಿಸುವ ದಿನಗಳು')}</strong><div class="days">${T('Mon Tue Wed Thu Fri Sat Sun','ಸೋ ಮಂ ಬು ಗು ಶು ಶನಿ ಭಾ').split(' ').map((v,i)=>'<span class="'+(train.days.includes(i+1)?'runs':'')+'">'+v+'</span>').join('')}</div>
 <div class="board"><span>${T('Departure','ಹೊರಡುವ ಸಮಯ')}<b>${clock(train.start)}</b></span><span>${T('Arrival','ತಲುಪುವ ಸಮಯ')}<b>${clock(train.end)}</b></span></div>
 <p>${T('Times are in IST. Positions are simulated between scheduled stops. The train model and terrain heights are exaggerated for visibility.','ಎಲ್ಲ ಸಮಯಗಳು ಭಾರತೀಯ ಕಾಲಮಾನದಲ್ಲಿವೆ. ನಿಲ್ದಾಣಗಳ ನಡುವಿನ ಚಲನೆಯನ್ನು ವೇಳಾಪಟ್ಟಿ ಆಧರಿಸಿ ತೋರಿಸಲಾಗಿದೆ. ರೈಲು ಮತ್ತು ಬೆಟ್ಟಗಳ ಎತ್ತರವನ್ನು ದೊಡ್ಡದಾಗಿ ತೋರಿಸಲಾಗಿದೆ.')}</p>
 <a class="external" target="_blank" rel="noopener" href="https://enquiry.indianrail.gov.in/mntes/">${T('Check current status on NTES','NTES ನಲ್ಲಿ ರೈಲಿನ ಸ್ಥಿತಿ ನೋಡಿ')}</a>
 <a class="external" target="_blank" rel="noopener" href="https://www.confirmtkt.com/train-schedule/${train.id}">${T('Timetable source','ವೇಳಾಪಟ್ಟಿ ಮೂಲ')}</a></section>`
}
function sync(){
 updateTop();
 let i=train.stops.findIndex(s=>minute<=s.b);if(i<0)i=train.stops.length-1;
 let st=train.stops[i];
 if(nowIndex!==i){
  nowIndex=i;
  if(!details){
   [...rows.children].forEach((e,j)=>e.className='stop '+(j<i?'past':j===i?'now':''));
   let e=rows.children[i];if(e)rows.scrollTop=e.offsetTop-rows.offsetTop-(rows.clientHeight-e.clientHeight)/2;
  }
 }
 seek.value=minute;seek.style.setProperty('--pos',100*(minute-train.start)/(train.end-train.start)+'%');
 $('#time').textContent=clock(minute);$('#next').textContent=(minute<st.a?T('Next · ','ಮುಂದೆ · '):'')+nameOf(st.code);
 let key=playing?'pause':minute>=train.end?'rotate-ccw':'play';
 if($('#play').dataset.key!==key){$('#play').dataset.key=key;$('#play').innerHTML=icon(key)}
 tip('#play',playing?T('Pause','ನಿಲ್ಲಿಸಿ'):T('Play route','ಪ್ರಯಾಣ ನೋಡಿ'));
 $('#follow').classList.toggle('active',following);$('#follow').setAttribute('aria-pressed',following);
 dirty=true
}
function choose(t,initial=false){
 reportMode=false;reportDist=null;train=t;playing=following=details=false;
 minute=initial&&t.id===16575?646:t.start;
 seek.min=t.start;seek.max=t.end;
 setSheet(false);q.value='';q.blur();result.hidden=true;dlg.close();renderInfo();fitRoute(false);
 document.body.classList.remove('showRoute');if(!initial)history.replaceState(null,'','#'+t.id);
}
function setSheet(open){
 if(ride&&!open)document.body.classList.remove("showRoute");
 aside.classList.toggle('open',open);$('#sheet').setAttribute('aria-expanded',open);
 $('#chev').innerHTML=icon(open?'chevron-down':'chevron-up');
 if(open&&train){nowIndex=-1;sync()}
}
function list(items){
 return items.map(t=>`<button class="item" data-train="${t.id}"><i>${icon('train-front')}</i><span>${trainName(t)}<small>${first(t)} – ${final(t)}</small></span><b>${t.id}</b></button>`).join('')
}
function matching(t,term){
 const parts=term.split(/ +to +| +ಇಂದ +|,|→/).map(x=>x.trim());
 if(parts.length>1){
  const index=x=>t.stops.findIndex(s=>[s.code,...stationNames[s.code],s.code==='YPR'||s.code==='SBC'?'bangalore bengaluru ಬೆಂಗಳೂರು':''].join(' ').toLowerCase().includes(x));
  return index(parts[0])>=0&&index(parts[1])>index(parts[0])
 }
 return [t.id,...t.name,...t.stops.flatMap(s=>[s.code,...stationNames[s.code],s.code==='YPR'?'yeshwanthpur bangalore bengaluru ಬೆಂಗಳೂರು':s.code==='SBC'?'bangalore':s.code==='MAJN'?'mangalore':''])].join(' ').toLowerCase().includes(term)
}
function search(){
 let term=q.value.trim().toLowerCase(),matches=trains.filter(t=>matching(t,term));
 let stations=Object.keys(stationNames).filter(c=>term&&[c,...stationNames[c]].join(' ').toLowerCase().includes(term)).slice(0,5);
 result.innerHTML='<div class="label">'+(term?T('Matching trains','ಹೊಂದುವ ರೈಲುಗಳು'):T('6 journeys · Try “Bengaluru to Mysuru”','6 ಮಾರ್ಗಗಳು · ಉದಾ. ಬೆಂಗಳೂರು, ಮೈಸೂರು'))+'</div>'+list(matches)+(!matches.length?'<p>'+T('No match in these six routes.','ಈ ಆರು ಮಾರ್ಗಗಳಲ್ಲಿ ಹೊಂದಾಣಿಕೆ ಇಲ್ಲ.')+'</p>':'')+
 (stations.length?'<div class="label">'+T('Stations','ನಿಲ್ದಾಣಗಳು')+'</div>':'')+stations.map(c=>`<button class="item" data-station="${c}"><i>${icon('map-pin')}</i>${nameOf(c)}<b>${c}</b></button>`).join('');result.hidden=false
}
function modal(title,html){
 playing=false;sync();result.hidden=true;$('#dialogTitle').textContent=title;$('#content').innerHTML=html;dlg.showModal()
}
function board(c){
 const services=trains.filter(t=>t.stops.some(s=>s.code===c));
 let html='<div class="muted">'+T('Scheduled times · IST · Selected services only','ವೇಳಾಪಟ್ಟಿ · ಭಾರತೀಯ ಸಮಯ · ಆಯ್ದ ರೈಲುಗಳು ಮಾತ್ರ')+'</div>';
 for(const t of services.sort((a,b)=>a.stops.find(s=>s.code===c).a-b.stops.find(s=>s.code===c).a)){
  let s=t.stops.find(s=>s.code===c);html+=`<button class="item" data-train="${t.id}" data-at="${c}"><i>${icon('train-front')}</i><span>${t.id} · ${trainName(t)}<small>${s.a!==t.start?T('Arr ','ಆಗಮನ ')+clock(s.a):''} ${s.a!==t.end?T('Dep ','ನಿರ್ಗಮನ ')+clock(s.b):''}</small></span></button>`
 }
 html=`<button class="external" style="width:100%;padding:10px 14px;background:#145bf1;color:#fff;border-radius:10px;justify-content:center;margin:8px 0 12px" data-jump3d="${c}">${icon('map-pin')} ${T('View 3D Station Place','3D ನಿಲ್ದಾಣವನ್ನು ನೋಡಿ')}</button>`+html;
 modal(nameOf(c)+' · '+c,html)
}
function about(){
 modal(T('Karnata Rail Atlas','ಕರ್ನಾಟ ರೈಲು ನಕ್ಷೆ'),`<p>${T('Explore six Karnataka journeys. Press play or drag the timeline. Select a station to see scheduled services. Follow train zooms in on the moving model.','ಕರ್ನಾಟಕದ ಆರು ರೈಲು ಮಾರ್ಗಗಳನ್ನು ನೋಡಿ. ಪ್ಲೇ ಒತ್ತಿ ಅಥವಾ ಸಮಯದ ಸೂಚಕವನ್ನು ಸರಿಸಿ. ನಿಲ್ದಾಣವನ್ನು ಆಯ್ಕೆ ಮಾಡಿದರೆ ರೈಲುಗಳ ವೇಳಾಪಟ್ಟಿ ಕಾಣುತ್ತದೆ.')}</p>
 <p>${T('In 3D, drag to orbit and pinch or scroll to zoom. Tap the train name for stations. Use 2D for the full route. Open a station report to see its recorded location and time.','ನಕ್ಷೆಯನ್ನು ಎಳೆದು ಸರಿಸಿ. ಎರಡು ಬೆರಳುಗಳಿಂದ ಹಿಗ್ಗಿಸಿ ಅಥವಾ ತಿರುಗಿಸಿ. ಮೌಸ್‌ನ ಬಲ ಗುಂಡಿ ಒತ್ತಿ ಎಳೆದರೂ ನಕ್ಷೆ ತಿರುಗುತ್ತದೆ.')}</p>
 <p>${T('Playback is simulated. The camera follows the mapped route. Trackside detail, train models and building heights are illustrative. The status panel shows dated NTES reports, not GPS. Check NTES before travelling.','ರೈಲು ಚಲನೆ ಪ್ರಾತ್ಯಕ್ಷಿಕೆ ಮಾತ್ರ. ರೈಲು, ಮರಗಳು ಮತ್ತು ಕಟ್ಟಡಗಳ ಎತ್ತರ ಸಾಂದರ್ಭಿಕ. ನಿಲ್ದಾಣದ ವರದಿ NTES ಆಧಾರಿತ, ಲೈವ್ ಜಿಪಿಎಸ್ ಅಲ್ಲ. ಪ್ರಯಾಣಕ್ಕೂ ಮುನ್ನ NTES ಪರಿಶೀಲಿಸಿ.')}</p>
 <a class="external" target="_blank" rel="noopener" href="https://enquiry.indianrail.gov.in/mntes/">Indian Railways · NTES</a>
 <div class="muted">© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. <a href="https://esa-worldcover.org/en/data-access" target="_blank">CC BY 4.0</a>. Railway geometry, buildings &amp; map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL, Geofabrik). <a href="tracks.json" download>Route data</a> · <a href="tiles/index.json" target="_blank">Building tile index</a> (tiles/ID.json) · DataMeet (CC0). Terrain Tiles by Mapzen via AWS, 28 Dec 2026. SRTM &amp; GMTED2010 courtesy of USGS, ETOPO1 by NOAA. Station reports and distance · NTES via ntes-client. Timetables · ConfirmTkt &amp; eRail, Dec 2026. <a href="OFL.txt" target="_blank">Anek Kannada</a> · <a href="lucide-license.txt" target="_blank">Lucide</a></div>`)
}
document.addEventListener('click',e=>{
 let b=e.target.closest('button');if(!e.target.closest('.search'))result.hidden=true;
 if(!b||!ready)return;let {train:id,at,station,stop}=b.dataset;
 if(id){let t=trains.find(t=>t.id==id);choose(t);if(at){minute=t.stops.find(s=>s.code===at).a;sync();if(!ride)focusOn(position(),2.25)}}
 if(b.dataset.jump3d){jumpToStation3D(b.dataset.jump3d);return}
 if(b.dataset.sky){Ride.setSky(b.dataset.sky);document.querySelectorAll('[data-sky]').forEach(el=>el.classList.toggle('active',el===b));return}
 if(station)board(station);
 if(stop!=null){exitReport();document.body.classList.remove('showRoute');let s=train.stops[+stop];minute=s.a;playing=false;sync();setSheet(false);if(following)focusOn(position(),cam.zoom);board(s.code)}
});
q.onfocus=q.oninput=search;q.onkeydown=e=>{if(e.key==='Enter')result.querySelector('button')?.click();if(e.key==='Escape'){result.hidden=true;q.blur()}};
$('#saved').onclick=()=>modal(T('Saved trains','ಉಳಿಸಿದ ರೈಲುಗಳು'),list(trains.filter(t=>bookmarks.includes(t.id)))||'<p>'+T('Tap the bookmark on a train to save it on this device.','ರೈಲನ್ನು ಇಲ್ಲಿ ಉಳಿಸಲು ಅದರ ಮೇಲಿನ ಬುಕ್‌ಮಾರ್ಕ್ ಒತ್ತಿ.')+'</p>');
if($('#stationsBtn'))$('#stationsBtn').onclick=openStationsExplorer;
$('#save').onclick=()=>{bookmarks=bookmarks.includes(train.id)?bookmarks.filter(n=>n!==train.id):bookmarks.concat(train.id);try{localStorage.railSaves=JSON.stringify(bookmarks)}catch{}renderInfo()};
$('#sheet').onclick=()=>{if(ride){document.body.classList.remove('showRoute');setSheet(false);return}if(mobile())setSheet(!aside.classList.contains('open'))};
$('#lang').onclick=()=>{kn=!kn;try{localStorage.railLanguage=kn?'kn':'en'}catch{}translateUI()};
$('#about').onclick=$('#sources').onclick=about;$('#close').onclick=()=>dlg.close();dlg.onclick=e=>{if(e.target===dlg&&!e.target.closest('button')&&(e.clientX<dlg.offsetLeft||e.clientX>dlg.offsetLeft+dlg.offsetWidth||e.clientY<dlg.offsetTop||e.clientY>dlg.offsetTop+dlg.offsetHeight))dlg.close()};
$('#stopsTab').onclick=()=>{details=false;renderInfo()};$('#detailsTab').onclick=()=>{details=true;renderInfo()};
$('#play').onclick=()=>{exitReport();if(minute>=train.end)minute=train.start;playing=!playing;sync()};
$('#speed').onclick=()=>{speed=speed===4?.5:speed*2;$('#speed').textContent=speed+'×'};
seek.oninput=()=>{exitReport();minute=+seek.value;sync();if(following){tween=null;center()}};
function paths(){
 for(let t of trains){
  let path=[],dist=0;
  t.stops.slice(1).forEach((st,i)=>{
   let prev=t.stops[i],segment=tracks[prev.code+st.code];
   segment.forEach((p,k)=>{
    if(i&&k===0)return;
    if(path.length)dist+=Math.hypot(p[0]-path.at(-1)[0],p[1]-path.at(-1)[1]);
    path.push([...p,dist]);
   });
   st.pos=path.at(-1);prev.pos??=path[0];
  });
  t.path=path;t.length=dist
 }
}
function distance(){
 if(reportMode&&reportDist!=null)return reportDist;
 let st=train.stops.findIndex(s=>s.b>=minute);
 if(st<=0)return st===0?0:train.length;
 let a=train.stops[st-1],b=train.stops[st];
 return mix(a.pos[2],b.pos[2],clamp((minute-a.b)/(b.a-a.b),0,1))
}
function position(d=distance()){
 let p=train.path,n=p.length-1,i=0,j=n;
 while(j-i>1){let m=(i+j)>>1;if(p[m][2]>d)j=m;else i=m}
 let a=p[i],b=p[j],u=(d-a[2])/(b[2]-a[2]||1);
 return [mix(a[0],b[0],u),mix(a[1],b[1],u)]
}
function camera(to,anim=true){
 const target={...cam,...to};target.zoom=clamp(target.zoom,.29,6);
 if(!anim||matchMedia('(prefers-reduced-motion: reduce)').matches){Object.assign(cam,target);tween=null}else tween={start:performance.now(),from:{...cam},to:target};
 terrainDirty=dirty=true
}
function fitRoute(anim=true){
 following=false;sync();
 let angle=cam.tilt===0?0:({16575:-.62,16515:.09,20661:.24,12614:-.13,12079:.24,16206:.32})[train.id];
 if(mobile()&&train.id===16575&&cam.tilt)angle=-.92;
 let c=Math.cos(angle),s=Math.sin(angle),xs=[],ys=[];
 for(const [x,y] of train.path){xs.push(x*c-y*s);ys.push(y*c+x*s)}
 let left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys),cx=(left+right)/2,cy=(top+bottom)/2;
 let width=mobile()?W-116:2*(W-ox-132),height=mobile()?H-320:H-232;
 if(mobile()&&H<500)height=H-140;let zoom=Math.min(Math.max(158,width)/(right-left),Math.max(100,height)/((bottom-top)*Math.cos(cam.tilt)+17));
 camera({x:cx*c+cy*s,y:cy*c-cx*s-8,zoom,angle},anim)
}
function focusOn([x,y],zoom){camera({x,y,zoom:Math.max(zoom,cam.zoom)})}
function center(){[cam.x,cam.y]=position();dirty=terrainDirty=true}
function zoomBy(r,x=ox,y=oy){
 let z=clamp(cam.zoom*r,.29,6);let [dx,dy]=inverse(x-ox,y-oy);
 camera({zoom:z,x:cam.x+(following?0:dx*(1-cam.zoom/z)),y:cam.y+(following?0:dy*(1-cam.zoom/z))},false)
}
function mode(flat){
 ride=!flat;document.body.classList.toggle('riding',ride);document.body.classList.remove('showRoute');if(ride){Ride.resize();Ride.setMode('front',false)}else if(mobile())setSheet(false)
 let prior=cam.tilt;cam.tilt=flat?0:.74;let to=cam.tilt;
 if(!following){fitRoute();if(tween){tween.from.tilt=prior;cam.tilt=prior}}
 else{cam.tilt=prior;camera({tilt:to,angle:flat?0:-.55})}
 $('#flat').classList.toggle('active',flat);$('#relief').classList.toggle('active',!flat)
}
$('#fit').onclick=()=>ride?Ride.setMode('front'):fitRoute();$('#plus').onclick=()=>ride?Ride.zoom(.75):zoomBy(1.35);$('#minus').onclick=()=>ride?Ride.zoom(1.33):zoomBy(1/1.35);
$('#flat').onclick=()=>mode(true);$('#relief').onclick=()=>mode(false);$('#north').onclick=()=>camera({angle:0});
$('#follow').onclick=()=>{exitReport();if(following){fitRoute();return}following=true;if(minute===train.end)minute=train.start;playing=true;sync();focusOn(position(),3.3)};
$('#full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{document.body.classList.toggle('wide');resize()}};
document.onfullscreenchange=()=>{$('#full').innerHTML=icon(document.fullscreenElement?'minimize':'maximize')};
function resize(){
 if(ride)Ride.resize();
 let box=canvas.getBoundingClientRect();W=box.width;H=box.height;dpr=Math.min(2,window.devicePixelRatio||1);
 for(let el of [land,canvas]){el.width=W*dpr;el.height=H*dpr}
 ctx.setTransform(dpr,0,0,dpr,0,0);ox=mobile()?W/2-7:(W+aside.getBoundingClientRect().right-20)/2;oy=mobile()?(H-165)/2:(H-68)/2;if(mobile()&&H<500){oy=(H-35)/2;ox=W*.57}
 if(ready){following?center():fitRoute(false);translateUI()}
}
window.addEventListener('resize',resize);
const gestures=new Map();let moved=0,down;
function pair(){let [p,q]=[...gestures.values()];return [Math.hypot(p.x-q.x,p.y-q.y),Math.atan2(p.y-q.y,p.x-q.x)]}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{if(!ready)return;canvas.setPointerCapture(e.pointerId);gestures.set(e.pointerId,{x:e.clientX,y:e.clientY});down=e.button;moved=gestures.size>1?12:0;setSheet(false)};
canvas.onpointermove=e=>{
 let p=gestures.get(e.pointerId);
 if(!p){canvas.style.cursor=findHit(e)?'pointer':'grab';return}
 let dx=e.clientX-p.x,dy=e.clientY-p.y; moved+=Math.abs(dx)+Math.abs(dy);
 let prev=gestures.size===2?pair():null;p.x=e.clientX;p.y=e.clientY;
 if(moved<3)return;
 tween=null;if(prev){let [d,a]=pair();zoomBy(d/Math.max(prev[0],1));cam.angle+=a-prev[1]}
 else if(down===2||e.shiftKey){cam.angle+=dx*.007;cam.tilt=clamp(cam.tilt+dy*.005,0,1.03);$('#relief').classList.toggle('active',!!cam.tilt);$('#flat').classList.toggle('active',!cam.tilt)}
 else{following=false;let [x,y]=inverse(dx,dy);cam.x=clamp(cam.x-x,1100,2890);cam.y=clamp(cam.y-y,860,2990);sync()}
 terrainDirty=dirty=true
};
function findHit(e){let x=e.clientX,y=e.clientY-canvas.getBoundingClientRect().top;return hits.find(h=>Math.abs(h.x-x)<h.w&&Math.abs(h.y-y)<h.h)}
canvas.onpointerup=e=>{gestures.delete(e.pointerId);if(moved<6&&down===0){let h=findHit(e);if(h){if(h.code)board(h.code);else $('#follow').click()}}};
canvas.onpointercancel=e=>gestures.delete(e.pointerId);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0015),e.offsetX,e.offsetY)},{passive:false});
document.onkeydown=e=>{if(e.target.tagName==='INPUT'||dlg.open||!ready)return;
 if(e.key==='/'){e.preventDefault();q.focus()}
 if(e.key==='Escape'){result.hidden=true;setSheet(false)}
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('#play').click()}
 if(e.key==='+')zoomBy(1.25);if(e.key==='-')zoomBy(.8);
 if(e.key==='ArrowLeft'||e.key==='ArrowRight')camera({angle:cam.angle+(e.key==='ArrowLeft'?-.3:.3)});
};
const cityPoints=places.map(([x,y,en,ka])=>[world(x,y),en,ka]);
function circle(x,y,r,fill,stroke,w=1){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=w;ctx.stroke()}}
function paint(){
 if(terrainDirty){
  drawTerrain();terrainDirty=false;$('#north svg').style.transform='rotate('+cam.angle+'rad)';
  let km=[5,10,20,30,50,100].find(k=>k*cam.zoom*3.36>=53)||100;
  $('#scale').style.width=km*cam.zoom*3.36+'px';$('#scale').textContent=km+T(' km',' ಕಿ.ಮೀ.')
 }
 ctx.clearRect(0,0,W,H);ctx.lineCap=ctx.lineJoin='round';ctx.textAlign='center';ctx.textBaseline='middle';hits=[];
 const path=train.path.map(project),dist=distance(),point=project(position(dist)),[px,py]=point;
 function line(color,w,stop){
  ctx.beginPath();for(let i=0;i<path.length;i++){if(stop&&train.path[i][2]>dist){ctx.lineTo(px,py);break}ctx.lineTo(...path[i])}
  ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()
 }
 let lw=mobile()?4.3:5.6;
 ctx.shadowColor='#1129364d';ctx.shadowBlur=4;ctx.shadowOffsetY=1;line('#fff',lw+4);ctx.shadowBlur=ctx.shadowOffsetY=0;
 line('#1248c7',lw);line('#1975ff',lw,true);
 const occupied=[],add=(x,y,w,h)=>occupied.push({x,y,w,h});
 const free=(x,y,w,h)=>x-w>=2&&x+w<W-2&&y-h>3&&y+h<H-3&&!occupied.some(r=>Math.abs(r.x-x)<w+r.w&&Math.abs(r.y-y)<h+r.h);
 if(!mobile())add(aside.getBoundingClientRect().right/2,H/2,aside.getBoundingClientRect().right/2,H/2);
 add(W-37,150,39,145);add(ox,mobile()?H-90:H-50,mobile()?W:290,mobile()?96:55);
 let sc=mobile()?.75:Math.min(1.52,1.02+cam.zoom*.10);
 let badge=py-56*sc;add(px,badge,52*sc,22*sc);add(px,py,25*sc,18*sc);
 let cars=[];
 for(let j=0;j<(mobile()?3:4);j++){
  let u=dist-j*31*sc/cam.zoom;if(u<0&&j>0)break;
  let [x,y]=project(position(u)),a=position(u-13*sc/cam.zoom),b=position(u+13*sc/cam.zoom);
  let angle=Math.atan2(b[1]-a[1],b[0]-a[0])+cam.angle;
  cars.push({x,y,angle,j});add(x,y,18*sc,15*sc)
 }
 let labels=train.stops.map((s,i)=>({s,i,pt:project(s.pos),major:i===0||i===train.stops.length-1}));
 for(const {s,i,pt:[x,y],major} of labels){
  let r=major?7:4.6;circle(x,y,r+1,'white','#fff',2);circle(x,y,r,major?'#115bec':'#fff','#104ab9',2.8);
  if(major)circle(x,y,2.8,'white');add(x,y,r+3,r+3);hits.push({code:s.code,x,y,w:12,h:12})
 }
 function font(size,weight){ctx.font=weight+' '+size+'px Anek, sans-serif'}
 function label(text,x,y,ink,outline=4){
  ctx.lineWidth=outline;ctx.strokeStyle='#ffffffed';ctx.strokeText(text,x,y);ctx.fillStyle=ink;ctx.fillText(text,x,y);
 }
 labels.sort((a,b)=>b.major-a.major||Number(['HAS','SKLR','TK','UD','UBL','DVG'].includes(b.s.code))-Number(['HAS','SKLR','TK','UD','UBL','DVG'].includes(a.s.code)));
 for(let {s,i,pt:[x,y],major} of labels){
  let text=nameOf(s.code),size=(major?19:16)-(mobile()?2:0);font(size,major?760:700);
  let w=ctx.measureText(text).width/2+5;
  let offsets=major?[[0,-30],[0,31]]:i%2?[[0,23],[0,-21]]:[[0,-21],[0,23]];
  for(const [dx,dy] of [...offsets,[w+12,1],[-w-12,1],[-w/2,-32],[w/2,32],[-w,-38],[w,38],[-w,38],[w,-38],[-w-13,-34],[-w-13,34]]){
   let X=x+dx,Y=y+dy;if(!free(X,Y,w,12)||(!major&&path.some(([a,b])=>Math.abs(a-X)<w&&Math.abs(b-Y)<11)))continue;
   label(text,X,Y,major?'#093581':'#102c5e',4.5);add(X,Y,w,13);hits.push({code:s.code,x:X,y:Y,w,h:13});break
  }
 }
 for(let i=0;i<cityPoints.length;i++){
  let [pt,en,ka]=cityPoints[i],txt=T(en,ka),[x,y]=project(pt);
  if(train.stops.some(s=>stationNames[s.code][0].startsWith(en)))continue;
  if(i===0&&train.stops[0].code==='YPR')continue;
  let size=(i<12?16:14)-(mobile()?1:0);font(size,i<12?650:550);
  let w=ctx.measureText(txt).width/2+16;
  if(!free(x,y,w,17)||path.some(([a,b])=>Math.abs(a-x)<w&&Math.abs(b-y)<14))continue;
  label(txt,x,y,'#415348',3.5);circle(x,y-13,2.4,'#627065','#ffffff',1.5);add(x,y,w+12,28)
 }
 if(py>-30&&py<H+80&&px>-120&&px<W+120){
  ctx.save();ctx.shadowColor='#10243952';ctx.shadowOffsetY=2;ctx.shadowBlur=3;
  for(const {x,y,angle,j} of cars.sort((a,b)=>a.y-b.y))carriage(x,y,angle,sc,j===0,train.id===20661);
  ctx.restore();
  ctx.save();ctx.translate(px,badge);ctx.scale(Math.min(1,sc),Math.min(1,sc));ctx.shadowColor='#1029493d';ctx.shadowBlur=9;ctx.shadowOffsetY=2;
  ctx.fillStyle='#11294b';ctx.beginPath();ctx.roundRect(-44,-16,88,32,9);ctx.fill();ctx.shadowBlur=0;ctx.beginPath();ctx.moveTo(-7,15);ctx.lineTo(0,23);ctx.lineTo(7,15);ctx.fill();
  ctx.fillStyle='white';font(17,700);ctx.fillText(train.id,10,1);
  ctx.strokeStyle='white';ctx.lineWidth=1.7;ctx.beginPath();ctx.roundRect(-32,-8,13,13,3);ctx.moveTo(-32,-1);ctx.lineTo(-19,-1);ctx.moveTo(-29,5);ctx.lineTo(-32,9);ctx.moveTo(-22,5);ctx.lineTo(-19,9);ctx.stroke();circle(-29,2,1,'white');circle(-22,2,1,'white');ctx.restore();
  hits.unshift({x:px,y:badge,w:45,h:19},{x:px,y:py,w:15,h:12})
 }
}
function segmentSpeed(i){
 let a=train.stops[i-1],b=train.stops[i];
 if(!a||!b||minute>=b.a)return 0;
 return clamp(296*(b.pos[2]-a.pos[2])/((b.a-a.b)*60),6,36);
}
function loop(ts){
 let dt=Math.min(.35,(ts-last)/1000);last=ts;
 if(playing&&(!ride||Ride.canPlay())){
  if(ride){
   let idx=train.stops.findIndex(st=>st.b>minute),a=train.stops[idx-1],b=train.stops[idx];
   if(!a||!b||minute>=b.a)minute=Math.min(b?.b??train.end,minute+dt*speed*5);
   else minute=Math.min(b.a,minute+dt*speed*segmentSpeed(idx)*(b.a-a.b)/Math.max(1,(b.pos[2]-a.pos[2])*296));
  }else minute=Math.min(train.end,minute+dt*speed*(train.end-train.start)/90);
  if(minute===train.end){playing=false;if(following)fitRoute()}
  if(following&&!tween)center();sync()
 }
 if(tween){
  let f=clamp((ts-tween.start)/650,0,1),u=f*f*(3-2*f);
  if(following)[tween.to.x,tween.to.y]=position();
  for(let k in cam)cam[k]=mix(tween.from[k],tween.to[k],u);
  terrainDirty=dirty=true;if(f===1)tween=null
 }
 if(dirty){dirty=false;ride?Ride.draw():paint()}
 frame=requestAnimationFrame(loop)
}
async function start(){
 translateUI();
 try{
  let [tex,hm,geo]=await Promise.all([image('map.webp'),image('height.png'),fetch('tracks.json').then(r=>r.json()),document.fonts.ready]);
  tracks=geo;paths();resize();initTerrain(tex,hm);ready=true;
  choose(trains.find(t=>t.id==location.hash.slice(1))||trains[0],true);
  mode(false);refreshReports();$('#loading').hidden=true;requestAnimationFrame(loop);
 }catch(e){console.error(e);$('#loading').textContent=T('Map unavailable. Reload the page.','ನಕ್ಷೆ ಲಭ್ಯವಿಲ್ಲ. ಪುಟವನ್ನು ಮರುಲೋಡ್ ಮಾಡಿ.')}
}
start()

function updateTop(){
 let i=train.stops.findIndex(st=>st.b>=minute);if(i<0)i=train.stops.length-1;
 let s=train.stops[i],last=train.stops[Math.max(0,i-1)];
 $('#rName').textContent=trainName(train)+' · '+train.id;
 $('#rSection').textContent=minute<s.a?nameOf(last.code)+' – '+nameOf(s.code):nameOf(s.code)+' · '+s.code;
 document.body.classList.toggle('tracking',reportMode);
 $('#replay').hidden=!reportMode;
 let r=reports[train.id],fresh=isFresh(r);
 if(reportMode&&r)$('#rSection').textContent=r.name+' · '+r.code;
 let recent=Object.values(reports).filter(isFresh);
 let geo=position();
 const lat=Math.atan(Math.sinh(Math.PI*(1-(geo[1]+58368)/65536)))*180/Math.PI,lon=(geo[0]+91136)*360/131072-180;
 $('#place').href='https://www.openstreetmap.org/?mlat='+lat.toFixed(5)+'&mlon='+lon.toFixed(5)+'#map=16/'+lat.toFixed(5)+'/'+lon.toFixed(5);
 $('#placeText').textContent=lat.toFixed(3)+'° N  '+lon.toFixed(3)+'° E';
 $('#simSpeed').textContent=reportMode?'':T('Sim. ','ಅಂದಾಜು ')+Math.round(segmentSpeed(i)*3.6)+' km/h';
 $('#jump').disabled=minute>=train.end;tip('#jump',T('Jump to next station','ಮುಂದಿನ ನಿಲ್ದಾಣ'));
 $('#liveCount').textContent=recent.length?String(recent.length):'';$('#liveCount').hidden=recent.length===0;
 $('#statusBtn').classList.toggle('fresh',reportMode&&fresh);
 $('#sourceLabel').textContent=reportMode&&r?(fresh?T('Live','ಲೈವ್'):T('Past report','ಹಳೆಯ ವರದಿ'))+' · '+r.code+' · '+r.at.slice(11,16):T('Live Status · Reports','ಲೈವ್ ಸ್ಥಿತಿ · ವರದಿ');
 updateLiveTelemetry(lat,lon,s);
}
let lastWeatherKey='',weatherData=null,weatherBusy=false;
async function fetchWeather(lat,lon){
 let key=lat.toFixed(1)+','+lon.toFixed(1);
 if(key===lastWeatherKey||weatherBusy)return;
 weatherBusy=true;
 try{
  let r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,wind_speed_10m&timezone=Asia%2FKolkata`,{signal:AbortSignal.timeout(5000)});
  if(!r.ok)return;
  let d=await r.json();
  if(d.current){weatherData=d.current;lastWeatherKey=key;updateTop();}
 }catch{}finally{weatherBusy=false;}
}
function weatherIcon(code){
 if(code>=95)return '⛈';if(code>=71)return '❄';if(code>=51)return '🌧';
 if(code>=45)return '🌫';if(code>=2)return '⛅';return '☀';
}
function updateLiveTelemetry(lat,lon,nearStop){
 let wEl=$('#liveWeather'),eEl=$('#liveElev'),tEl=$('#stationStyleTag');
 if(!wEl||!eEl||!tEl)return;
 if(typeof Ride!=='undefined'&&Ride.elevationAt){
  let geo=position(),elev=Math.round(Ride.elevationAt(geo[0],geo[1]));
  eEl.textContent='⛰ '+Math.max(0,elev)+' m';
 }
 fetchWeather(lat,lon);
 if(weatherData){
  wEl.textContent=weatherIcon(weatherData.weather_code)+' '+Math.round(weatherData.temperature_2m)+'°C · '+Math.round(weatherData.wind_speed_10m)+' km/h';
  wEl.hidden=false;
 }else{wEl.hidden=true;}
 let distToStop=nearStop&&nearStop.pos?Math.abs(distance()-nearStop.pos[2])*296:9999;
 if(distToStop<450&&stationMeta[nearStop.code]){
  tEl.textContent='📍 '+nameOf(nearStop.code)+' · '+stationMeta[nearStop.code].tag[+kn];
  tEl.hidden=false;
 }else{tEl.hidden=true;}
}
function jumpToStation3D(code){
 let targetTrain=train.stops.some(s=>s.code===code)?train:trains.find(t=>t.stops.some(s=>s.code===code));
 if(!targetTrain)return;
 if(targetTrain!==train)choose(targetTrain);
 exitReport();
 let st=targetTrain.stops.find(s=>s.code===code);
 if(!st)return;
 minute=st.a;playing=false;
 if(!ride)mode(false);
 setTimeout(()=>{Ride.setMode('station',true);},60);
 sync();dlg.close();setSheet(false);document.body.classList.remove('showRoute');
}
function openStationsExplorer(){
 let html='<div class="muted">'+T('Tap any station to teleport directly to its custom 3D station complex & orbit around it.','ಯಾವುದೇ ನಿಲ್ದಾಣದ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ ನೇರವಾಗಿ ಅದರ 3D ನಿಲ್ದಾಣವನ್ನು ನೋಡಿ.')+'</div><div class="stationGrid">';
 for(const code of Object.keys(stationNames)){
  let meta=stationMeta[code]||{tier:1,style:'town',tag:['Station','ನಿಲ್ದಾಣ']};
  html+=`<button class="stCard" data-jump3d="${code}"><strong><span>${nameOf(code)}</span><b>${code}</b></strong><small>${meta.tag[+kn]}</small><span class="stBadge ${meta.style}">${meta.style}</span></button>`;
 }
 html+='</div>';
 modal(T('52 Karnataka 3D Stations','52 ಕರ್ನಾಟಕ 3D ನಿಲ್ದಾಣಗಳು'),html);
}
function isFresh(r){return r&&!r.ended&&Date.now()-Date.parse(r.at)>=-120000&&Date.now()-Date.parse(r.at)<15*60000}
function exitReport(){reportMode=false;reportDist=null;sync()}
$('#jump').onclick=()=>{let s=train.stops.find(s=>s.a>minute);if(s){minute=s.a;sync()}};

$('#replay').onclick=exitReport;
$('#itinerary').onclick=()=>{let open=document.body.classList.toggle('showRoute');setSheet(open);if(open)renderInfo()};
$('#scene').addEventListener('pointerdown',()=>document.body.classList.remove('showRoute'));
function applyReport(r){
 let pos=train.stops.find(s=>s.code===r.code);
 let i=train.stops.findIndex(s=>r.stops[s.code]>=r.km);
 if(!pos&&(r.km==null||i<1)){exitReport();modal(T('Position unavailable','ಸ್ಥಳ ಲಭ್ಯವಿಲ್ಲ'),T('This report has no matching route point.','ಈ ವರದಿಗೆ ನಕ್ಷೆಯ ಸ್ಥಳ ಹೊಂದಿಕೆಯಾಗಿಲ್ಲ.'));return}
 let a=train.stops[i-1],b=train.stops[i];
 let f=pos?0:clamp((r.km-r.stops[a.code])/(r.stops[b.code]-r.stops[a.code]),0,1);
 if(!pos&&!Number.isFinite(f))return;
 minute=pos?pos.a:mix(a.b,b.a,f);
 reportDist=pos?pos.pos[2]:mix(a.pos[2],b.pos[2],f);
 reportMode=true;playing=false;following=false;sync();
 if(!ride)focusOn(position(),1.9);
}
async function refreshReports(){
 for(const path of ['status','reports.json']){
  try{
   let r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(6000)});if(!r.ok||!r.headers.get('content-type')?.includes('json'))continue;
   let payload=await r.json();if(!payload.reports||!Object.keys(payload.reports).length)continue;
   if(path==='reports.json'&&Object.keys(reports).length)return;
   reports=payload.reports;
   reportsMeta={generated:payload.generated||null,live:Boolean(payload.live||path==='status')};
   renderFleetDock();
   if(!autoLiveApplied){
    autoLiveApplied=true;
    let liveTrain=trains.find(t=>isFresh(reports[t.id]));
    if(liveTrain){
     choose(liveTrain);
     applyReport(reports[liveTrain.id]);
     if(ride)Ride.setMode('front',false);
    }else if(reports[train.id]){
     applyReport(reports[train.id]);
     if(ride)Ride.setMode('station',false);
    }
   }else if(reportMode&&reports[train.id])applyReport(reports[train.id]);else if(reportMode)exitReport();
   updateTop();return
  }catch{}
 }
 if(reportMode)updateTop();
}
$('#statusBtn').onclick=async()=>{
 let id=train.id;playing=false;sync();
 await refreshReports();if(id!==train.id)return;
 let r=reports[id],fresh=isFresh(r);
 modal(T('Running status','ರೈಲಿನ ಸ್ಥಿತಿ')+' · '+id,'<div id="report"></div><a class="external" target="_blank" rel="noopener" href="https://enquiry.indianrail.gov.in/mntes/">Indian Railways · NTES</a>');
 const div=$('#report');
 function line(p,tag,text){let n=document.createElement(tag);n.textContent=text;p.append(n);return n}
 if(!r){line(div,'p',T('No verified report available.','ಪರಿಶೀಲಿಸಿದ ವರದಿ ಲಭ್ಯವಿಲ್ಲ.'));return}
 line(div,'p',trainName(train)+' · '+r.date);
 const card=line(div,'div','');card.className='reportPanel';
 line(card,'strong',r.ended?T('Reached destination','ಗಮ್ಯಸ್ಥಾನ ತಲುಪಿದೆ'):fresh?T('Recent station report','ಇತ್ತೀಚಿನ ನಿಲ್ದಾಣ ವರದಿ'):T('Archived report · Not live','ಹಳೆಯ ವರದಿ · ಲೈವ್ ಅಲ್ಲ'));
 line(card,'p',r.summary||r.name);
 if(r.delay!=null)line(card,'p',r.delay===0?T('On time','ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ'):absDelay(r.delay));
 if(r.alert)line(card,'p',r.alert);
 line(card,'small',T('Reported ','ವರದಿ ')+r.at.slice(0,10)+' · '+r.at.slice(11,16)+' IST');
 line(card,'button',T('View reported location','ವರದಿಯಾದ ಸ್ಥಳ ನೋಡಿ')).onclick=()=>{dlg.close();applyReport(r)};
 line(div,'p',T('NTES station report via the unofficial client. A mapped station or estimated route point is shown, not GPS. Playback is separate.','NTES ನಿಲ್ದಾಣ ವರದಿ. ನಕ್ಷೆಯಲ್ಲಿ ನಿಲ್ದಾಣ ಅಥವಾ ಮಾರ್ಗದ ಅಂದಾಜು ಸ್ಥಳ ಕಾಣುತ್ತದೆ. ಇದು ಜಿಪಿಎಸ್ ಅಲ್ಲ.'));
 line(div,'strong',T('Other train reports','ಇತರ ರೈಲುಗಳ ವರದಿ'));
 for(let t of trains.filter(x=>x.id!==id&&reports[x.id]).sort((a,b)=>reports[b.id].at.localeCompare(reports[a.id].at))){
  let rt=reports[t.id],b=line(div,'button','');b.className='item';
   let lbl=line(b,'span',t.id+' · '+trainName(t));
   line(lbl,'small',rt.code+' · '+rt.at.slice(0,10)+' · '+rt.at.slice(11,16)+' IST');
   if(isFresh(rt))line(b,'b',T('Recent','ಇತ್ತೀಚಿನ'));
   b.onclick=()=>{choose(t);applyReport(rt)}
 }
};
function absDelay(m){return Math.abs(m)+(m>0?T(' min late',' ನಿಮಿಷ ವಿಳಂಬ'):T(' min early',' ನಿಮಿಷ ಮುಂಚಿತ'))}
setInterval(()=>{if(!document.hidden&&ready)refreshReports()},90000);setInterval(()=>{if(!document.hidden&&ready)updateTop()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ready)refreshReports()});
function renderFleetDock(){
 const dock=$('#fleetDock');if(!dock)return;
 dock.innerHTML=trains.map(t=>{
  let r=reports[t.id],fresh=isFresh(r),ended=r&&r.ended;
  let bClass=fresh?'run':ended?'arr':'old';
  let bText=fresh?T('LIVE','ಲೈವ್'):ended?T('ARRIVED','ತಲುಪಿದೆ'):r?T('PAST','ವರದಿ'):T('WAIT','ಕಾಯಿರಿ');
  let shortName=trainName(t).replace(' Express','').replace(' ಎಕ್ಸ್‌ಪ್ರೆಸ್','');
  let meta=r?r.code+' · '+r.at.slice(11,16)+(r.delay>0?' +'+r.delay+'m':''):T('Checking…','ಪರಿಶೀಲನೆ…');
  return `<button class="fc${train&&train.id===t.id?' active':''}" data-livejump="${t.id}"><div class="fcTop"><span>${t.id}</span><span class="fcBadge ${bClass}">${bText}</span></div><span class="fcName">${shortName}</span><span class="fcMeta">${meta}</span></button>`;
 }).join('');
 dock.querySelectorAll('[data-livejump]').forEach(btn=>{
  btn.onclick=()=>{
   let id=+btn.dataset.livejump,t=trains.find(x=>x.id===id);if(!t)return;
   choose(t);
   if(reports[id]){applyReport(reports[id]);if(!ride)mode(false);setTimeout(()=>Ride.setMode(isFresh(reports[id])?'front':'station',true),60);}
   renderFleetDock();
  };
 });
}
if($('#fleetToggle'))$('#fleetToggle').onclick=()=>{$('#fleetDock')?.classList.toggle('collapsed');renderFleetDock()};
