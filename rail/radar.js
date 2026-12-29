// Karnata Rail 3D — Full-India WebGL Edition (MapLibre GL JS + OpenFreeMap 3D Vector Tiles)
// Renders ALL 8,697 stations (EN/ಕನ್ನಡ), ALL 5,207 train routes, and ALL live running trains on GPU with zero caps!
(()=>{
 const $=s=>document.querySelector(s);
 let kn=false;
 try{kn=localStorage.railLanguage==='kn'}catch{}
 const T=(en,ka)=>kn?ka:en;

 let stations=[],stMap=new Map(),trains=[],trainMap=new Map(),routes=null,routesPromise=null,liveReports={};
 let activeTab='trains',activeFilter='all',selectedTrain=null,selectedStation=null;
 let map,styleMode='liberty',tilt3D=true,orbiting=false,orbitRAF=null,flyRAF=null;
 let activeStPopup=null,liveTimer=null,hoverPopup=null;

 const FEATURED_3D=new Set(['16575','16515','20661','12079','12614','16206']);
 const MAJOR_HUBS=new Set(['SBC','YPR','SMVB','MYS','MAJN','MAQ','UBL','DWR','BGM','KLBG','BAY','HPT','BJP','GDG','TK','DVG','HAS','UD','KAWR','SMET','NDLS','NZM','CSMT','MMCT','LTT','PUNE','MAS','MS','SC','HYB','BZA','VSKP','HWH','ADI','BRC','ST','JP','LKO','CNB','PRYJ','BSB','PNBE','GHY','BBS','BPL','NGP','CBE','MDU','ERS','TVC','CLT','MAO','JAT','ASR','CDG']);

 const SAT_STYLE={
  version:8,
  glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources:{
   sat:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,attribution:'© Esri'}
  },
  layers:[{id:'sat',type:'raster',source:'sat'}]
 };
 const STYLES={
  liberty:'https://tiles.openfreemap.org/styles/liberty',
  positron:'https://tiles.openfreemap.org/styles/positron',
  sat:SAT_STYLE
 };
 const apiUrl=()=>(localStorage.getItem('railApiUrl')||'').trim().replace(/\/$/,'');
 let liveSearchItems=[];

 function parseMins(hhmm){
  if(!hhmm||hhmm.length<4)return null;
  const [h,m]=hhmm.split(':').map(Number);
  return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:null;
 }
 function istMinutes(){
  const now=new Date(),utc=now.getTime()+now.getTimezoneOffset()*60000,ist=new Date(utc+330*60000);
  return {mins:ist.getHours()*60+ist.getMinutes()+ist.getSeconds()/60,str:String(ist.getHours()).padStart(2,'0')+':'+String(ist.getMinutes()).padStart(2,'0')};
 }
 function progressOf(t){
  const dep=parseMins(t[4]),dur=(t[7]||0)*60+(t[8]||0);
  if(dep==null||dur<=0)return null;
  const {mins}=istMinutes(),elapsed=(mins-dep+1440)%1440;
  return elapsed<=dur?{running:true,frac:Math.min(1,elapsed/dur),elapsed:Math.floor(elapsed),dur}:{running:false,frac:0,elapsed:0,dur};
 }
 function stDisplay(code){
  const s=stMap.get(code);if(!s)return code;
  if(kn&&s[2])return s[2]+' ('+s[1]+')';
  return s[2]?s[1]+' · '+s[2]:s[1];
 }
 function stShort(code){
  const s=stMap.get(code);if(!s)return code;
  return kn&&s[2]?s[2]:s[1];
 }
 function isKarnatakaStation(s){
  return (s[5]||'').toLowerCase().includes('karnataka')||s[6]==='SWR';
 }
 function isKarnatakaTrain(t){
  const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
  return t[10]==='SWR'||FEATURED_3D.has(t[0])||(fs&&isKarnatakaStation(fs))||(ts&&isKarnatakaStation(ts));
 }
 function passesFilter(t){
  if(activeFilter==='ka')return isKarnatakaTrain(t);
  if(activeFilter==='vb')return t[9]==='VB'||/vande bharat/i.test(t[1]);
  if(activeFilter==='prem')return ['Raj','Shtb','Dur','VB'].includes(t[9])||/rajdhani|shatabdi|vande/i.test(t[1]);
  return true;
 }
 function interpolateRoute(pts,frac){
  if(!pts||!pts.length)return null;
  if(pts.length===1)return pts[0];
  const idx=frac*(pts.length-1),i=Math.min(pts.length-2,Math.floor(idx)),u=idx-i;
  return [pts[i][0]+(pts[i+1][0]-pts[i][0])*u,pts[i][1]+(pts[i+1][1]-pts[i][1])*u];
 }

 function initMap(){
  map=new maplibregl.Map({
   container:'map',
   style:STYLES[styleMode],
   center:[76.6,14.2],
   zoom:6.1,
   pitch:tilt3D?48:0,
   bearing:-10,
   maxPitch:72,
   antialias:true
  });
  hoverPopup=new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:10});
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'bottom-right');
  map.on('style.load',()=>{
   ensure3DBuildings();
   ensureWebGLLayers();
   pushAllDataToGPU();
   if(selectedTrain)drawTrainRoute(selectedTrain,false);
  });
  map.on('mousedown touchstart wheel',stopAnimations);
 }

 function ensure3DBuildings(){
  // Real 3D Satellite/Vector Terrain Elevation (AWS Terrarium DEM — FREE, zero API key!)
  if(!map.getSource('terrain-dem')){
   try{
    map.addSource('terrain-dem',{
     type:'raster-dem',
     tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
     encoding:'terrarium',
     tileSize:256,
     maxzoom:14
    });
    map.setTerrain({source:'terrain-dem',exaggeration:1.45});
   }catch{}
  }
  if(styleMode==='sat')return;
  const style=map.getStyle();
  const vecSource=Object.keys(style?.sources||{}).find(k=>style.sources[k].type==='vector');
  if(!vecSource||map.getLayer('karnata-3d-buildings'))return;
  const firstSymbol=(style.layers||[]).find(l=>l.type==='symbol')?.id;
  try{
   map.addLayer({
    id:'karnata-3d-buildings',
    source:vecSource,
    'source-layer':'building',
    filter:['!=',['get','hide_3d'],true],
    type:'fill-extrusion',
    minzoom:12,
    paint:{
     'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],10],0,'#dbe4f0',25,'#bfd1ea',60,'#8fb0df'],
     'fill-extrusion-height':['coalesce',['get','render_height'],12],
     'fill-extrusion-base':['coalesce',['get','render_min_height'],0],
     'fill-extrusion-opacity':0.9
    }
   },firstSymbol);
  }catch{}
 }

 function ensureWebGLLayers(){
  // 1. ALL 5,207 Train Routes Network
  if(!map.getSource('all-routes-src')){
   map.addSource('all-routes-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   map.addLayer({
    id:'all-routes-layer',type:'line',source:'all-routes-src',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{
     'line-color':styleMode==='sat'?'#38bdf8':'#2563eb',
     'line-width':['interpolate',['linear'],['zoom'],4,0.65,7,1.2,11,2.2],
     'line-opacity':styleMode==='sat'?0.28:0.18
    }
   });
   map.on('click','all-routes-layer',e=>{
    const num=e.features?.[0]?.properties?.num;
    if(num&&trainMap.has(num))selectTrain(trainMap.get(num));
   });
   map.on('mouseenter','all-routes-layer',()=>map.getCanvas().style.cursor='pointer');
   map.on('mouseleave','all-routes-layer',()=>map.getCanvas().style.cursor='');
  }

  // 2. Selected Train Glowing 3D Route Highlight
  if(!map.getSource('route-src')){
   map.addSource('route-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   map.addLayer({
    id:'route-glow',type:'line',source:'route-src',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{'line-color':'#38bdf8','line-width':12,'line-opacity':0.35,'line-blur':4}
   });
   map.addLayer({
    id:'route-line',type:'line',source:'route-src',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{'line-color':'#0f49db','line-width':4.5,'line-opacity':1}
   });
  }

  // 3. ALL 8,697 Indian Railways Stations (dots + crisp labels with NO cap!)
  if(!map.getSource('stations-src')){
   map.addSource('stations-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   map.addLayer({
    id:'stations-dots',type:'circle',source:'stations-src',
    paint:{
     'circle-radius':['case',['==',['get','major'],1],5.5,['==',['get','ka'],1],4.2,['interpolate',['linear'],['zoom'],5,1.8,9,3.5,13,5.5]],
     'circle-color':['case',['==',['get','major'],1],'#145bf1',['==',['get','ka'],1],'#d97706','#3b82f6'],
     'circle-stroke-color':'#ffffff',
     'circle-stroke-width':['case',['==',['get','major'],1],1.8,1]
    }
   });
   map.addLayer({
    id:'stations-labels',type:'symbol',source:'stations-src',
    filter:['any',['>=',['zoom'],8.5],['==',['get','major'],1],['all',['==',['get','ka'],1],['>=',['zoom'],6.8]]],
    layout:{
     'text-field':['get','label'],
     'text-size':['case',['==',['get','major'],1],12,['==',['get','ka'],1],11,10.5],
     'text-offset':[0,1.1],
     'text-anchor':'top',
     'text-font':['Noto Sans Regular'],
     'text-allow-overlap':false,
     'text-optional':true
    },
    paint:{
     'text-color':styleMode==='sat'?'#ffffff':'#0f1d33',
     'text-halo-color':styleMode==='sat'?'rgba(0,0,0,0.85)':'rgba(255,255,255,0.94)',
     'text-halo-width':1.6
    }
   });
   map.on('click','stations-dots',e=>{
    const code=e.features?.[0]?.properties?.code;
    if(code&&stMap.has(code))selectStation(stMap.get(code));
   });
   map.on('click','stations-labels',e=>{
    const code=e.features?.[0]?.properties?.code;
    if(code&&stMap.has(code))selectStation(stMap.get(code));
   });
   map.on('mouseenter','stations-dots',e=>{
    map.getCanvas().style.cursor='pointer';
    const p=e.features[0].properties,c=e.features[0].geometry.coordinates;
    hoverPopup.setLngLat(c).setHTML(`<b>${p.label}</b> (${p.code})<br><small>${p.state||''}</small>`).addTo(map);
   });
   map.on('mouseleave','stations-dots',()=>{map.getCanvas().style.cursor='';hoverPopup.remove();});
  }

  // 4. ALL Live Running Trains (GPU rendered — shows every single live train across India!)
  if(!map.getSource('live-trains-src')){
   map.addSource('live-trains-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   map.addLayer({
    id:'live-trains-halo',type:'circle',source:'live-trains-src',
    paint:{
     'circle-radius':['case',['==',['get','feat'],1],14,9],
     'circle-color':['case',['==',['get','feat'],1],'rgba(217,119,6,0.32)','rgba(16,185,129,0.28)']
    }
   });
   map.addLayer({
    id:'live-trains-dots',type:'circle',source:'live-trains-src',
    paint:{
     'circle-radius':['case',['==',['get','feat'],1],7,4.8],
     'circle-color':['case',['==',['get','feat'],1],'#d97706','#059669'],
     'circle-stroke-color':'#ffffff',
     'circle-stroke-width':1.6
    }
   });
   map.on('click','live-trains-dots',e=>{
    const num=e.features?.[0]?.properties?.num;
    if(num&&trainMap.has(num))selectTrain(trainMap.get(num));
   });
   map.on('mouseenter','live-trains-dots',e=>{
    map.getCanvas().style.cursor='pointer';
    const p=e.features[0].properties,c=e.features[0].geometry.coordinates;
    hoverPopup.setLngLat(c).setHTML(`<b>${p.num} · ${p.name}</b><br>${p.sub}<br><small style="color:#059669;font-weight:700">${p.status}</small>`).addTo(map);
   });
   map.on('mouseleave','live-trains-dots',()=>{map.getCanvas().style.cursor='';hoverPopup.remove();});
  }
 }

 function pushStationsToGPU(){
  const src=map.getSource('stations-src');
  if(!src||!stations.length)return;
  const feats=stations.map(s=>({
   type:'Feature',
   geometry:{type:'Point',coordinates:[s[4],s[3]]},
   properties:{
    code:s[0],
    label:stShort(s[0]),
    state:s[5]||'',
    major:MAJOR_HUBS.has(s[0])?1:0,
    ka:isKarnatakaStation(s)?1:0
   }
  }));
  src.setData({type:'FeatureCollection',features:feats});
 }

 function pushRoutesToGPU(){
  const src=map.getSource('all-routes-src');
  if(!src||!routes)return;
  const feats=[];
  const q=($('#searchInput').value||'').trim().toLowerCase();
  for(const t of trains){
   if(!passesFilter(t))continue;
   if(q){
    const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
    const hay=(t[0]+' '+t[1]+' '+t[2]+' '+t[3]+' '+(fs?.[1]||'')+' '+(fs?.[2]||'')+' '+(ts?.[1]||'')+' '+(ts?.[2]||'')).toLowerCase();
    if(!hay.includes(q))continue;
   }
   const pts=routes[t[0]];
   if(pts&&pts.length>1){
    feats.push({
     type:'Feature',
     geometry:{type:'LineString',coordinates:pts.map(p=>[p[1],p[0]])},
     properties:{num:t[0]}
    });
   }
  }
  src.setData({type:'FeatureCollection',features:feats});
 }

 function pushLiveTrainsToGPU(){
  const src=map.getSource('live-trains-src');
  if(!src||!trains.length)return;
  const feats=[];
  let liveCount=0;
  for(const t of trains){
   if(!passesFilter(t))continue;
   const ntes=liveReports[t[0]],prog=progressOf(t);
   const isFeat=FEATURED_3D.has(t[0]);
   if(!isFeat&&(!prog||!prog.running))continue;
   if(prog?.running)liveCount++;
   let pos=null;
   if(routes?.[t[0]]?.length){
    let f=prog?.running?prog.frac:0.5;
    if(ntes?.ended)f=1;
    else if(ntes?.km&&t[6]>0)f=Math.min(1,ntes.km/t[6]);
    pos=interpolateRoute(routes[t[0]],f);
   }else{
    const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
    if(fs&&ts){
     const f=prog?.running?prog.frac:0.5;
     pos=[fs[3]+(ts[3]-fs[3])*f,fs[4]+(ts[4]-fs[4])*f];
    }
   }
   if(!pos)continue;
   const status=ntes?(ntes.ended?`NTES Arrived ${ntes.code} @ ${ntes.at.slice(11,16)}`:`NTES Live ${ntes.code} @ ${ntes.at.slice(11,16)}`):prog?`LIVE · ${Math.round(prog.frac*100)}% complete`:`2026 NTES Service`;
   feats.push({
    type:'Feature',
    geometry:{type:'Point',coordinates:[pos[1],pos[0]]},
    properties:{num:t[0],name:t[1],sub:`${stShort(t[2])} → ${stShort(t[3])}`,status,feat:isFeat?1:0}
   });
  }
  const rc=$('#runningCount');
  if(rc)rc.textContent=liveCount.toLocaleString('en-IN');
  src.setData({type:'FeatureCollection',features:feats});
 }

 function pushAllDataToGPU(){
  pushStationsToGPU();
  pushRoutesToGPU();
  pushLiveTrainsToGPU();
 }

 async function loadRoutes(){
  if(routes)return routes;
  if(!routesPromise){
   routesPromise=fetch('india_routes.json').then(r=>r.json()).then(d=>{
    routes=d;pushRoutesToGPU();pushLiveTrainsToGPU();return d;
   }).catch(()=>({}));
  }
  return routesPromise;
 }

 async function loadLiveReports(){
  for(const path of ['/rail/status','reports.json']){
   try{
    const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!r.ok)continue;
    const d=await r.json();
    if(d.reports&&Object.keys(d.reports).length){
     liveReports=d.reports;
     pushLiveTrainsToGPU();
     if(activeTab==='trains')renderList();
     return;
    }
   }catch{}
  }
 }

 function stopAnimations(){
  if(orbitRAF){cancelAnimationFrame(orbitRAF);orbitRAF=null;orbiting=false;$('#orbitBtn')?.classList.remove('active');}
  if(flyRAF){cancelAnimationFrame(flyRAF);flyRAF=null;}
 }

 function toggleOrbit(){
  if(orbiting){stopAnimations();return;}
  stopAnimations();orbiting=true;$('#orbitBtn').classList.add('active');
  if(map.getPitch()<35)map.easeTo({pitch:62,duration:600});
  const step=()=>{
   if(!orbiting)return;
   map.setBearing((map.getBearing()+0.18)%360);
   orbitRAF=requestAnimationFrame(step);
  };
  orbitRAF=requestAnimationFrame(step);
 }

 async function drawTrainRoute(t,fit=true){
  const rData=await loadRoutes();
  let pts=rData[t[0]];
  if(!pts||pts.length<2){
   const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
   if(fs&&ts)pts=[[fs[3],fs[4]],[ts[3],ts[4]]];else return;
  }
  const coords=pts.map(p=>[p[1],p[0]]);
  if(map.getSource('route-src')){
   map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:coords}});
  }
  if(fit){
   const bounds=new maplibregl.LngLatBounds(coords[0],coords[0]);
   coords.forEach(c=>bounds.extend(c));
   map.fitBounds(bounds,{padding:{top:80,bottom:170,left:innerWidth>860?420:40,right:60},pitch:tilt3D?50:0,duration:1000});
  }
 }

 async function flyRoute3D(t){
  stopAnimations();
  const rData=await loadRoutes();
  const pts=rData[t[0]];
  if(!pts||pts.length<2)return;
  const total=pts.length-1;
  let prog=0;
  const step=()=>{
   prog+=0.0014;
   if(prog>=1){flyRAF=null;return;}
   const idx=prog*total,i=Math.min(total-1,Math.floor(idx)),u=idx-i;
   const lat=pts[i][0]+(pts[i+1][0]-pts[i][0])*u,lon=pts[i][1]+(pts[i+1][1]-pts[i][1])*u;
   const n=Math.min(total,i+1);
   const bearing=Math.atan2(pts[n][1]-pts[i][1],pts[n][0]-pts[i][0])*180/Math.PI;
   map.jumpTo({center:[lon,lat],zoom:13.8,pitch:68,bearing});
   flyRAF=requestAnimationFrame(step);
  };
  flyRAF=requestAnimationFrame(step);
 }

 async function selectTrain(t){
  stopAnimations();selectedTrain=t;selectedStation=null;
  if(activeStPopup){activeStPopup.remove();activeStPopup=null;}
  const prog=progressOf(t);
  await drawTrainRoute(t,true);
  const ntes=liveReports[t[0]],ins=$('#inspector');
  ins.hidden=false;
  // Query live NTES FastAPI backend if connected!
  const api=apiUrl();
  let liveApiData=null;
  if(api){
   try{
    const rr=await fetch(`${api}/api/live?train=${encodeURIComponent(t[0])}`,{signal:AbortSignal.timeout(8000)});
    if(rr.ok){
     liveApiData=await rr.json();
     if(liveApiData?.stops?.length){
      liveReports[t[0]]={...liveApiData,at:liveApiData.at||''};
      // Build REAL route geometry & fill REAL departure/arrival/distance from live NTES stops!
      const stopCoords=[];
      for(const st of liveApiData.stops){
       const s=stMap.get(st.code);
       if(s)stopCoords.push([s[3],s[4]]);
      }
      if(stopCoords.length>=2){
       routes=routes||{};
       routes[t[0]]=stopCoords;
       const geoCoords=stopCoords.map(p=>[p[1],p[0]]);
       if(map.getSource('route-src')){
        map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:geoCoords}});
       }
       const bounds=new maplibregl.LngLatBounds(geoCoords[0],geoCoords[0]);
       geoCoords.forEach(c=>bounds.extend(c));
       map.fitBounds(bounds,{padding:{top:80,bottom:170,left:innerWidth>860?420:40,right:60},pitch:tilt3D?52:0,duration:950});
      }
      const firstSt=liveApiData.stops[0],lastSt=liveApiData.stops[liveApiData.stops.length-1];
      if(firstSt?.dep)t[4]=firstSt.dep;
      if(lastSt?.arr)t[5]=lastSt.arr;
      if(lastSt?.dist)t[6]=lastSt.dist;
      // If train is live at a real station right now, AUTO-FLY 3D camera straight there!
      if(liveApiData.code&&stMap.has(liveApiData.code)){
       const ls=stMap.get(liveApiData.code);
       if(activeStPopup){activeStPopup.remove();activeStPopup=null;}
       activeStPopup=new maplibregl.Popup({closeButton:false,offset:14})
        .setLngLat([ls[4],ls[3]])
        .setHTML(`<div style="font:800 12px Anek,sans-serif;color:#065f46">🚆 ${t[0]} LIVE HERE NOW<br>${stDisplay(ls[0])}<br><small style="color:#475569">${liveApiData.at||''} · ${liveApiData.delay===0?'On Time':liveApiData.delay>0?'+'+liveApiData.delay+' min late':''}</small></div>`)
        .addTo(map);
       if(!liveApiData.ended){
        map.flyTo({center:[ls[4],ls[3]],zoom:13.8,pitch:64,bearing:-18,duration:1200});
       }
      }
      pushLiveTrainsToGPU();
     }
    }
   }catch{}
  }
  const activeNtes=liveApiData?.summary?liveApiData:ntes;
  const durStr=(t[7]||0)+'h '+(t[8]||0)+'m';
  let liveHtml='';
  if(activeNtes){
   liveHtml=`<div class="liveBox"><strong>${activeNtes.ended?'✓ NTES Verified · Arrived':'● NTES LIVE NOW'}</strong>${activeNtes.summary||activeNtes.name||''}<br><small>${activeNtes.at||''} · ${activeNtes.delay===0?'On Time':activeNtes.delay>0?'+'+activeNtes.delay+' min late':activeNtes.delay!=null?activeNtes.delay+' min early':''}</small></div>`;
  }else if(prog?.running){
   const kmDone=t[6]?Math.round(t[6]*prog.frac):0;
   liveHtml=`<div class="liveBox"><strong>● Going Live Now (Schedule Radar)</strong>~${Math.round(prog.frac*100)}% complete (${kmDone} / ${t[6]||'-'} km) · ${Math.floor(prog.elapsed/60)}h ${prog.elapsed%60}m elapsed<div class="prog"><i style="width:${Math.round(prog.frac*100)}%"></i></div></div>`;
  }
  const stopsHtml=liveApiData?.stops?.length?`
   <div style="margin-top:10px;border-top:1px solid #e2e8f0;padding-top:8px">
    <div style="font-size:12px;font-weight:800;margin-bottom:6px">📍 Live Stops (${liveApiData.stops.length})</div>
    <div style="max-height:175px;overflow-y:auto;display:flex;flex-direction:column;gap:4px">
     ${liveApiData.stops.map(st=>{
      const isCur=liveApiData.code===st.code;
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:8px;font-size:12px;background:${isCur?'#dcfce7':'#f8fafc'};border:1px solid ${isCur?'#86efac':'#e2e8f0'}">
       <span style="font-weight:${isCur?800:600};color:${isCur?'#065f46':'#0f1d33'}">${isCur?'● ':''}${stShort(st.code)} <small style="color:#64748b">(${st.code})${st.platform?' · PF '+st.platform:''}</small></span>
       <span style="font-variant-numeric:tabular-nums;color:#334155;font-weight:700">${st.arr||st.dep||'--:--'}${st.arr_delay>0?' <small style="color:#dc2626">+'+st.arr_delay+'m</small>':''}</span>
      </div>`;
     }).join('')}
    </div>
   </div>`:'';
  const btn3d=`<a class="act3d" href="/rail/live3d?train=${t[0]}">🚆 ${T('Track-Level 3D','ಟ್ರ್ಯಾಕ್ 3D ನೋಟ')}</a>`;
 const btnKa3d=FEATURED_3D.has(t[0])?`<a href="/rail/3d#${t[0]}">🏔 ${T('WASM 3D','WASM 3D')}</a>`:'';
  ins.innerHTML=`
   <div class="insHead">
    <div><span class="badge ${ntes||prog?.running?'b-live':'b-type'}">${t[0]} · ${t[9]||'EXP'} · ${t[10]||'IR'}</span><h2>${t[1]}</h2><small style="color:var(--muted)">${stDisplay(t[2])} → ${stDisplay(t[3])}</small></div>
    <button class="insClose" id="insClose">✕</button>
   </div>
   <div class="insGrid">
    <div class="insStat"><small>${T('Departure','ನಿರ್ಗಮನ')}</small><b>${t[4]||'--:--'}</b></div>
    <div class="insStat"><small>${T('Arrival','ಆಗಮನ')}</small><b>${t[5]||'--:--'}</b></div>
    <div class="insStat"><small>${T('Distance','ದೂರ')}</small><b>${t[6]||'-'} km</b></div>
   </div>
   <div style="font-size:12px;color:var(--muted)">${T('Duration','ಅವಧಿ')}: <b style="color:var(--text)">${durStr}</b>${t[11]?' · Return: <b style="color:var(--text)">'+t[11]+'</b>':''}</div>
   ${liveHtml}
   ${stopsHtml}
   <div id="insWeather" style="font-size:12px;color:var(--muted);margin-top:6px"></div>
   <div class="insActions">
    ${activeNtes?.code&&stMap.has(activeNtes.code)?`<button class="actFly" id="zoomLiveBtn">📍 ${T('Zoom to Live Spot','ಲೈವ್ ಸ್ಥಳಕ್ಕೆ')}</button>`:''}
    <button class="actFly" id="flyRouteBtn">▶ ${T('3D Fly Route','3D ಮಾರ್ಗ ಹಾರಾಟ')}</button>
    ${btn3d}
    ${btnKa3d}
    <a target="_blank" rel="noopener" href="https://enquiry.indianrail.gov.in/mntes/?trainNo=${t[0]}">NTES ${T('Live','ಲೈವ್')} ↗</a>
   </div>`;
  $('#insClose').onclick=()=>{stopAnimations();ins.hidden=true;if(map.getSource('route-src'))map.getSource('route-src').setData({type:'FeatureCollection',features:[]});};
  if($('#zoomLiveBtn'))$('#zoomLiveBtn').onclick=()=>{const ls=stMap.get(activeNtes.code);if(ls)map.flyTo({center:[ls[4],ls[3]],zoom:14.6,pitch:66,bearing:-20,duration:1000});};
  $('#flyRouteBtn').onclick=()=>flyRoute3D(t);
  const pts=routes?.[t[0]];
  const wPt=pts?.length?pts[Math.floor(pts.length*(prog?.running?prog.frac:0.5))]:stMap.get(t[2])?[stMap.get(t[2])[3],stMap.get(t[2])[4]]:null;
  if(wPt)fetchWeatherInto(wPt[0],wPt[1],$('#insWeather'));
  renderList();
 }

 function selectStation(s){
  stopAnimations();selectedStation=s;selectedTrain=null;
  if(activeStPopup){activeStPopup.remove();activeStPopup=null;}
  map.flyTo({center:[s[4],s[3]],zoom:15.8,pitch:64,bearing:-24,duration:1300});
  activeStPopup=new maplibregl.Popup({closeButton:false,offset:14})
   .setLngLat([s[4],s[3]])
   .setHTML(`<div style="font:800 13px Anek,sans-serif;color:#0b2347">🚉 ${stDisplay(s[0])}<br><small style="color:#64748b">${s[0]} · ${s[5]||'India'}</small></div>`)
   .addTo(map);
  const serving=trains.filter(t=>t[2]===s[0]||t[3]===s[0]).slice(0,20);
  const ins=$('#inspector');ins.hidden=false;
  ins.innerHTML=`
   <div class="insHead">
    <div><span class="badge b-ka">${s[0]} · ${s[6]||'IR'} · 3D STATION</span><h2>${stDisplay(s[0])}</h2><small style="color:var(--muted)">${s[5]||'India'} · ${s[3].toFixed(3)}°N, ${s[4].toFixed(3)}°E</small></div>
    <button class="insClose" id="insClose">✕</button>
   </div>
   <div id="insWeather" style="font-size:12px;color:var(--muted);margin:8px 0"></div>
   <div style="font-size:12px;font-weight:750;margin:8px 0 5px">${T('Origin / Terminus Trains','ಈ ನಿಲ್ದಾಣದ ರೈಲುಗಳು')} (${serving.length})</div>
   <div style="max-height:150px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
    ${serving.map(t=>`<button class="card" style="margin:0;padding:7px 10px" data-picktrain="${t[0]}"><div class="cTop"><span class="tNum">${t[0]}</span><span class="badge b-type">${t[4]}–${t[5]}</span></div><div class="cTitle" style="font-size:13px">${t[1]}</div></button>`).join('')||`<div style="font-size:12px;color:var(--muted)">${T('Use Between Search or NTES link for passing trains.','ಹಾದುಹೋಗುವ ರೈಲುಗಳಿಗೆ NTES ಲಿಂಕ್ ಬಳಸಿ.')}</div>`}
   </div>
   <div class="insActions">
    <a class="act3d" href="/rail/live3d?station=${s[0]}">🚉 ${T('3D Station','3D ನಿಲ್ದಾಣ')}</a>
    <button class="actFly" id="orbitStBtn">↻ ${T('3D Orbit','3D ಸುತ್ತು')}</button>
    <a target="_blank" rel="noopener" href="https://enquiry.indianrail.gov.in/mntes/">NTES ${T('Board','ಬೋರ್ಡ್')} ↗</a>
   </div>`;
  $('#insClose').onclick=()=>{stopAnimations();ins.hidden=true;if(activeStPopup){activeStPopup.remove();activeStPopup=null;}};
  $('#orbitStBtn').onclick=toggleOrbit;
  ins.querySelectorAll('[data-picktrain]').forEach(b=>b.onclick=()=>{const t=trainMap.get(b.dataset.picktrain);if(t)selectTrain(t);});
  fetchWeatherInto(s[3],s[4],$('#insWeather'));
 }

 async function fetchWeatherInto(lat,lon,el){
  try{
   const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,wind_speed_10m,weather_code&timezone=Asia%2FKolkata`,{signal:AbortSignal.timeout(4500)});
   if(!r.ok)return;const d=await r.json();if(!d.current||!el)return;
   const c=d.current,ic=c.weather_code>=95?'⛈':c.weather_code>=51?'🌧':c.weather_code>=45?'🌫':c.weather_code>=2?'⛅':'☀';
   el.textContent=`${ic} Live Weather: ${Math.round(c.temperature_2m)}°C · Wind ${Math.round(c.wind_speed_10m)} km/h`;
  }catch{}
 }

 function renderList(){
  const box=$('#listBox'),q=($('#searchInput').value||'').trim().toLowerCase();
  if(activeTab==='stations'){
   const matched=stations.filter(s=>{
    if(activeFilter==='ka'&&!isKarnatakaStation(s))return false;
    if(!q)return activeFilter==='ka'?true:MAJOR_HUBS.has(s[0])||Boolean(s[2]);
    return (s[0]+' '+s[1]+' '+s[2]+' '+s[5]).toLowerCase().includes(q);
   }).slice(0,150);
   $('#resultCount').textContent=matched.length+' / '+stations.length.toLocaleString('en-IN');
   box.innerHTML=matched.map(s=>`
    <button class="card" data-st="${s[0]}">
     <div class="cTop"><span class="tNum">${s[0]} · 3D</span><span class="badge ${isKarnatakaStation(s)?'b-ka':'b-type'}">${s[6]||'IR'} · ${s[5]||'India'}</span></div>
     <div class="cTitle">${stDisplay(s[0])}</div>
    </button>`).join('')||`<p style="color:var(--muted);padding:16px">${T('No stations matched.','ನಿಲ್ದಾಣ ಸಿಗಲಿಲ್ಲ.')}</p>`;
   box.querySelectorAll('[data-st]').forEach(b=>b.onclick=()=>{const s=stMap.get(b.dataset.st);if(s){selectStation(s);$('#sidebar').classList.remove('open');}});
   return;
  }

  let matched=trains.filter(t=>{
   if(!passesFilter(t))return false;
   if(activeTab==='between'){
    const f=($('#fromInput')?.value||'').trim().toLowerCase(),to=($('#toInput')?.value||'').trim().toLowerCase();
    if(f||to){
     const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
     const fStr=(t[2]+' '+(fs?.[1]||'')+' '+(fs?.[2]||'')).toLowerCase();
     const tStr=(t[3]+' '+(ts?.[1]||'')+' '+(ts?.[2]||'')).toLowerCase();
     if(f&&!fStr.includes(f))return false;
     if(to&&!tStr.includes(to))return false;
    }
   }
   if(!q)return true;
   const fs=stMap.get(t[2]),ts=stMap.get(t[3]);
   return (t[0]+' '+t[1]+' '+t[2]+' '+t[3]+' '+(fs?.[1]||'')+' '+(fs?.[2]||'')+' '+(ts?.[1]||'')+' '+(ts?.[2]||'')).toLowerCase().includes(q);
  });
  matched.sort((a,b)=>{
   const fa=FEATURED_3D.has(a[0])?0:progressOf(a)?.running?1:2;
   const fb=FEATURED_3D.has(b[0])?0:progressOf(b)?.running?1:2;
   return fa-fb||a[0].localeCompare(b[0]);
  });
  const shown=matched.slice(0,150);
  $('#resultCount').textContent=matched.length.toLocaleString('en-IN')+' / '+trains.length.toLocaleString('en-IN');
  box.innerHTML=shown.map(t=>{
   const prog=progressOf(t),ntes=liveReports[t[0]],is3d=FEATURED_3D.has(t[0]);
   const b=ntes?`<span class="badge ${ntes.ended?'b-arr':'b-live'}">${ntes.ended?'NTES ✓':'NTES ●'}</span>`:prog?.running?`<span class="badge b-live">LIVE ${Math.round(prog.frac*100)}%</span>`:`<span class="badge b-type">${t[9]||'EXP'}</span>`;
   return `<button class="card${selectedTrain===t?' selected':''}" data-tr="${t[0]}">
    <div class="cTop"><span class="tNum">${t[0]}${is3d?' · 3D':''}</span>${b}</div>
    <div class="cTitle">${t[1]}</div>
    <div class="cSub"><span>${stShort(t[2])} → ${stShort(t[3])}</span><span>${t[4]}–${t[5]} · ${t[6]||'-'} km</span></div>
    ${prog?.running?`<div class="prog"><i style="width:${Math.round(prog.frac*100)}%"></i></div>`:''}
   </button>`;
  }).join('')||`<p style="color:var(--muted);padding:16px">${T('No matching trains found.','ಹೊಂದುವ ರೈಲು ಸಿಗಲಿಲ್ಲ.')}</p>`;
  box.querySelectorAll('[data-tr]').forEach(b=>b.onclick=()=>{const t=trainMap.get(b.dataset.tr);if(t){selectTrain(t);$('#sidebar').classList.remove('open');}});
 }

 function updateClock(){
  const {str}=istMinutes();
  const el=$('#istClock');if(el)el.textContent='IST '+str;
 }

 function bindUI(){
  let searchTimer=null;
  $('#searchInput').oninput=()=>{
   renderList();
   clearTimeout(searchTimer);
   searchTimer=setTimeout(async()=>{
    pushRoutesToGPU();
    const q=($('#searchInput').value||'').trim(),api=apiUrl();
    if(api&&q.length>=2&&activeTab!=='stations'){
     try{
      const r=await fetch(`${api}/api/search?q=${encodeURIComponent(q)}`,{signal:AbortSignal.timeout(7000)});
      if(r.ok){
       const d=await r.json();
       let added=0;
       for(const it of (d.trains||[])){
        if(!it.number||trainMap.has(it.number))continue;
        const rec=[it.number,it.name,it.from,it.to,'--:--','--:--',0,6,0,it.type||'EXP','IR',''];
        trainMap.set(it.number,rec);trains.push(rec);added++;
       }
       if(added){$('#totalCounts').textContent=`${trains.length.toLocaleString('en-IN')} trains (LIVE NTES) · ${stations.length.toLocaleString('en-IN')} stations`;renderList();pushRoutesToGPU();}
      }
     }catch{}
    }
   },260);
  };
  $('#searchInput').onkeydown=e=>{
   if(e.key==='Enter'){
    e.preventDefault();
    const first=$('#listBox .card');
    if(first)first.click();
   }
  };
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
   activeFilter=b.dataset.filter;
   document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));
   if(activeFilter==='ka')map.flyTo({center:[75.9,14.2],zoom:7,pitch:tilt3D?45:0});
   else if(activeFilter==='all')map.flyTo({center:[78.9,20.5],zoom:4.8,pitch:tilt3D?38:0});
   renderList();pushRoutesToGPU();pushLiveTrainsToGPU();
  });
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
   activeTab=b.dataset.tab;
   document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));
   $('#betweenForm').hidden=activeTab!=='between';
   renderList();
  });
  document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{
   styleMode=b.dataset.style;
   document.querySelectorAll('[data-style]').forEach(x=>x.classList.toggle('active',x===b));
   map.setStyle(STYLES[styleMode]);
  });
  $('#toggle3D').onclick=()=>{
   tilt3D=!tilt3D;$('#toggle3D').classList.toggle('active',tilt3D);
   map.easeTo({pitch:tilt3D?56:0,duration:600});
  };
  $('#orbitBtn').onclick=toggleOrbit;
  $('#indiaBtn').onclick=()=>{stopAnimations();map.flyTo({center:[78.5,20.5],zoom:4.8,pitch:tilt3D?35:0,bearing:0});};
  $('#fromInput').oninput=renderList;$('#toInput').oninput=renderList;
  $('#betweenSearch').onclick=renderList;
  $('#langBtn').onclick=()=>{
   kn=!kn;try{localStorage.railLanguage=kn?'kn':'en'}catch{}
   $('#langBtn').textContent=kn?'English':'ಕನ್ನಡ';
   pushStationsToGPU();
   renderList();
   if(selectedTrain)selectTrain(selectedTrain);
   if(selectedStation)selectStation(selectedStation);
  };
  $('#langBtn').textContent=kn?'English':'ಕನ್ನಡ';
  $('#mobileSheetBtn').onclick=()=>$('#sidebar').classList.toggle('open');
  if($('#apiBtn'))$('#apiBtn').onclick=()=>{
   const cur=localStorage.getItem('railApiUrl')||'';
   const url=prompt('Paste your Live NTES FastAPI Backend URL (e.g. http://localhost:8000 or https://your-api.onrender.com). Leave blank to use built-in data:',cur);
   if(url===null)return;
   if(url.trim()){localStorage.setItem('railApiUrl',url.trim().replace(/\/$/,''));alert('Live NTES API connected! Search & live status will now query all 13,000+ Indian Railways trains.');}
   else{localStorage.removeItem('railApiUrl');alert('Live API cleared. Using built-in 5,521 trains dataset.');}
  };
 }

 async function init(){
  initMap();bindUI();updateClock();
  setInterval(updateClock,30000);
  const [st,tr]=await Promise.all([
   fetch('india_stations.json').then(r=>r.json()),
   fetch('india_trains.json').then(r=>r.json())
  ]);
  stations=st;trains=tr;
  for(const s of stations)stMap.set(s[0],s);
  for(const t of trains)trainMap.set(t[0],t);
  $('#totalCounts').textContent=`${trains.length.toLocaleString('en-IN')} trains · ${stations.length.toLocaleString('en-IN')} stations`;
  pushStationsToGPU();
  renderList();
  await loadRoutes();
  await loadLiveReports();
  pushLiveTrainsToGPU();
  if(liveTimer)clearInterval(liveTimer);
  liveTimer=setInterval(()=>{if(!document.hidden){pushLiveTrainsToGPU();}},15000);
  setInterval(()=>{if(!document.hidden)loadLiveReports();},90000);
 }
 init();
})();
