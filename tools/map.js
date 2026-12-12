import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createRiverCurve,resortZones,amenityZones,inResortZone,bridgeU,clearance,treeLayerRadii,canopyRingRadii} from '../river-layout.js';

const canvas=document.getElementById('c');
const labelsEl=document.getElementById('labels');
const readout=document.getElementById('readout');
const zonesEl=document.getElementById('zones');
const clearanceEl=document.getElementById('clearance');
const parallaxEl=document.getElementById('parallax');
const gridEl=document.getElementById('grid');
const viewpointEl=document.getElementById('u');
const sceneEl=document.getElementById('scene');
const sceneFrame=document.getElementById('scene3d');
const assetSel=document.getElementById('asset');
const heightEl=document.getElementById('height');
const rotEl=document.getElementById('rot');
const rotVal=document.getElementById('rotv');
const placeEl=document.getElementById('place');
const listEl=document.getElementById('list');
const saveBtn=document.getElementById('save');
const saveState=document.getElementById('saveState');
const footprintEl=document.getElementById('footprint');

const path=createRiverCurve();
const length=path.getLength();
const CHANNEL_HALF=4;
const WALK_OFFSET=-5.4;
const BRIDGE_HALF=6.4;
const TICK_PX=18;
const DOT_PX=5;
const VIEW_PX=6;

// Orthographic top-down camera. view.scale is screen pixels per metre.
const view={cx:0,cz:0,scale:14};
let hover=null;
let dragging=null;
let moving=null;
let placements=[];
let selected=-1;
// Model bounding-box sizes in native units, measured the same way the sim measures them.
const sizes=new Map();

const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
const camera=new T.OrthographicCamera(-1,1,1,-1,1,1000);
// Up = -z keeps +x to the right and +z down the screen, the same orientation as the sim's river.
camera.up.set(0,0,-1);
const scene=new T.Scene();
const zonesGroup=new T.Group();
const riverGroup=new T.Group();
const clearanceGroup=new T.Group();
const parallaxGroup=new T.Group();
const dynGroup=new T.Group();
scene.add(zonesGroup,riverGroup,clearanceGroup,parallaxGroup,dynGroup);
const zoneLabels=[];
const parallaxLabels=[];

function mat(color,opacity=1){
  return new T.MeshBasicMaterial({color,transparent:true,opacity,depthTest:false,depthWrite:false});
}

function lineMat(color,opacity=1,dashed=false){
  const o={color,transparent:true,opacity,depthTest:false,depthWrite:false};
  return dashed?new T.LineDashedMaterial({...o,dashSize:.5,gapSize:.35}):new T.LineBasicMaterial(o);
}

// Points are [x,z] pairs in world space. Lines sit on y=0 and use renderOrder to stack layers.
function addLine(group,pts,closed,color,opacity,order,dashed=false){
  const v=pts.map(([x,z])=>new T.Vector3(x,0,z));
  if(closed)v.push(v[0].clone());
  const line=new T.Line(new T.BufferGeometry().setFromPoints(v),lineMat(color,opacity,dashed));
  if(dashed)line.computeLineDistances();
  line.renderOrder=order;
  group.add(line);
}

function addSegments(group,pos,color,opacity,order){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const seg=new T.LineSegments(g,lineMat(color,opacity));
  seg.renderOrder=order;
  group.add(seg);
}

// Convex polygon fill, fan-triangulated.
function addFill(group,pts,color,opacity,order){
  const pos=[];
  for(let i=1;i<pts.length-1;i++)for(const k of [0,i,i+1])pos.push(pts[k][0],0,pts[k][1]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const m=new T.Mesh(g,mat(color,opacity));
  m.renderOrder=order;
  group.add(m);
}

// Triangle strip between two offsets from the centre line, over the u range uA..uB.
function addStrip(group,uA,uB,steps,offA,offB,color,opacity,order){
  const pos=[];
  const P=(u,o)=>{const p=pointAt(u,o);return [p.x,0,p.z];};
  for(let i=0;i<steps;i++){
    const u0=uA+(uB-uA)*i/steps,u1=uA+(uB-uA)*(i+1)/steps;
    pos.push(...P(u0,offA),...P(u0,offB),...P(u1,offA),...P(u0,offB),...P(u1,offB),...P(u1,offA));
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const m=new T.Mesh(g,mat(color,opacity));
  m.renderOrder=order;
  group.add(m);
}

// Matches the sim: offset along the perpendicular (-t.z, 0, t.x).
function pointAt(u,offset){
  const p=path.getPointAt(((u%1)+1)%1);
  const t=path.getTangentAt(((u%1)+1)%1);
  return new T.Vector3(p.x-t.z*offset,0,p.z+t.x*offset);
}

function samplePts(steps,offset){
  const pts=[];
  for(let i=0;i<steps;i++){
    const p=pointAt(i/steps,offset);
    pts.push([p.x,p.z]);
  }
  return pts;
}

function circlePts(x,z,px){
  const r=px/view.scale;
  const pts=[];
  for(let i=0;i<20;i++){
    const a=i/20*Math.PI*2;
    pts.push([x+Math.cos(a)*r,z+Math.sin(a)*r]);
  }
  return pts;
}

// World-space circle around the origin, for the parallax tree-line rings.
function worldRingPts(r,steps=160){
  const pts=[];
  for(let i=0;i<steps;i++){
    const a=i/steps*Math.PI*2;
    pts.push([Math.cos(a)*r,Math.sin(a)*r]);
  }
  return pts;
}

function buildStatic(){
  // Zones use the same bounds as inResortZone in river-layout.js.
  const zones=[
    ...resortZones.map(z=>({...z,color:'#e9a94b',label:'Resort'})),
    ...amenityZones.map(z=>({...z,depth:0,color:'#5ed8c4',label:'Amenity'}))
  ];
  for(const z of zones){
    const half=z.length/2+2;
    addStrip(zonesGroup,z.u-half/length,z.u+half/length,40,z.side*4.8,z.side*16,z.color,.33,1);
    const c=pointAt(z.u,z.side*10);
    zoneLabels.push({x:c.x,z:c.z,text:z.label});
  }

  // Water channel, then both banks at ±CHANNEL_HALF.
  addStrip(riverGroup,0,1,400,-CHANNEL_HALF,CHANNEL_HALF,'#2f8fb0',1,3);
  addLine(riverGroup,samplePts(400,CHANNEL_HALF),true,'#5fd0e8',1,4);
  addLine(riverGroup,samplePts(400,-CHANNEL_HALF),true,'#5fd0e8',1,4);
  addLine(riverGroup,samplePts(400,WALK_OFFSET),true,'#c9b48a',1,4,true);

  addLine(clearanceGroup,samplePts(400,clearance),true,'#ff6b6b',.6,5,true);
  addLine(clearanceGroup,samplePts(400,-clearance),true,'#ff6b6b',.6,5,true);

  // Parallax tree-line cylinders and the canopy ring (origin-centred, see river-layout.js).
  const rings=[
    {r:treeLayerRadii.tall,text:'Tall tree line '+treeLayerRadii.tall+' m'},
    {r:treeLayerRadii.medium,text:'Medium tree line '+treeLayerRadii.medium+' m'},
    {r:treeLayerRadii.small,text:'Small tree line '+treeLayerRadii.small+' m'},
    {r:canopyRingRadii.inner,text:'Canopy inner '+canopyRingRadii.inner+' m'},
    {r:canopyRingRadii.outer,text:'Canopy outer '+canopyRingRadii.outer+' m'}
  ];
  for(const ring of rings){
    addLine(parallaxGroup,worldRingPts(ring.r),true,'#9bd77a',.8,2,true);
    parallaxLabels.push({x:0,z:-ring.r,text:ring.text});
  }

  // Bridge: a 0.4 m wide deck across the channel.
  const bA=pointAt(bridgeU,-BRIDGE_HALF),bB=pointAt(bridgeU,BRIDGE_HALF);
  const dx=bB.x-bA.x,dz=bB.z-bA.z,L=Math.hypot(dx,dz),nx=-dz/L*.2,nz=dx/L*.2;
  addFill(riverGroup,[[bA.x+nx,bA.z+nz],[bB.x+nx,bB.z+nz],[bB.x-nx,bB.z-nz],[bA.x-nx,bA.z-nz]],'#8b5e3c',1,6);
}

function clearGroup(g){
  for(const c of g.children){
    c.geometry?.dispose();
    c.material?.dispose();
  }
  g.clear();
}

function drawGrid(){
  const hw=innerWidth/(2*view.scale)+5,hh=innerHeight/(2*view.scale)+5;
  const x0=Math.floor((view.cx-hw)/5)*5,x1=view.cx+hw,z0=Math.floor((view.cz-hh)/5)*5,z1=view.cz+hh;
  const pos=[];
  for(let x=x0;x<=x1;x+=5)pos.push(x,0,z0,x,0,z1);
  for(let z=z0;z<=z1;z+=5)pos.push(x0,0,z,x1,0,z);
  addSegments(dynGroup,pos,'#ffffff',.08,0);
  addSegments(dynGroup,[0,0,z0,0,0,z1,x0,0,0,x1,0,0],'#ffffff',.25,0.5);
}

function tick(x,z,a,col,order){
  const L=TICK_PX/view.scale;
  addLine(dynGroup,[[x,z],[x+Math.sin(a)*L,z+Math.cos(a)*L]],false,col,1,order);
}

// Footprint is centred on (x,z), with local +z along the tick direction a, matching the sim's rotation.y.
function footprint(x,z,a,asset,h,col,fillOpacity,order){
  const sz=sizes.get(asset);
  if(!sz)return;
  const k=h/sz.y,hx=sz.x*k/2,hz=sz.z*k/2,ca=Math.cos(a),sa=Math.sin(a);
  const pts=[[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]].map(([lx,lz])=>[x+lx*ca+lz*sa,z-lx*sa+lz*ca]);
  addFill(dynGroup,pts,col,fillOpacity,order);
  addLine(dynGroup,pts,true,col,.8,order+.5);
}

function label(x,z,text,dx,dy,cls){
  const el=document.createElement('span');
  el.textContent=text;
  if(cls)el.className=cls;
  const [sx,sy]=worldToScreen(x,z);
  el.style.left=(sx+dx)+'px';
  el.style.top=(sy+dy)+'px';
  labelsEl.appendChild(el);
}

function applyCamera(){
  const hw=innerWidth/(2*view.scale),hh=innerHeight/(2*view.scale);
  camera.left=-hw;
  camera.right=hw;
  camera.top=hh;
  camera.bottom=-hh;
  camera.position.set(view.cx,500,view.cz);
  camera.lookAt(view.cx,0,view.cz);
  camera.updateProjectionMatrix();
}

function worldToScreen(x,z){
  return [innerWidth/2+(x-view.cx)*view.scale,innerHeight/2+(z-view.cz)*view.scale];
}

function screenToWorld(sx,sy){
  return [view.cx+(sx-innerWidth/2)/view.scale,view.cz+(sy-innerHeight/2)/view.scale];
}

function currentHeight(){
  return Math.min(60,Math.max(.1,parseFloat(heightEl.value)||3));
}

function draw(){
  applyCamera();
  clearGroup(dynGroup);
  labelsEl.innerHTML='';
  const threeD=sceneEl.checked;
  sceneFrame.hidden=!threeD;
  renderer.setClearColor(0x101c1d,threeD?0:1);
  syncScene(threeD);
  zonesGroup.visible=zonesEl.checked;
  riverGroup.visible=!threeD;
  clearanceGroup.visible=clearanceEl.checked;
  parallaxGroup.visible=parallaxEl.checked;
  if(gridEl.checked)drawGrid();

  if(zonesEl.checked)for(const l of zoneLabels)label(l.x,l.z,l.text,-20,0,'zone');
  if(parallaxEl.checked)for(const l of parallaxLabels)label(l.x,l.z,l.text,0,0,'parallax');

  // Viewpoint marker and its facing tick.
  const vu=parseFloat(viewpointEl.value);
  const vp=pointAt(vu,0),vt=path.getTangentAt(vu);
  addFill(dynGroup,circlePts(vp.x,vp.z,VIEW_PX),'#ffd166',1,9);
  tick(vp.x,vp.z,Math.atan2(vt.x,vt.z),'#ffd166',9);

  placements.forEach((p,i)=>{
    const q=pointAt(p.u,p.offset);
    const t=path.getTangentAt(((p.u%1)+1)%1);
    const a=Math.atan2(t.x,t.z)+p.rotation;
    const col=i===selected?'#ffd166':'#7ad7ff';
    footprint(q.x,q.z,a,p.asset,p.height,col,.25,10);
    tick(q.x,q.z,a,col,11);
    addFill(dynGroup,circlePts(q.x,q.z,DOT_PX),col,1,12);
    label(q.x,q.z,shortName(p.asset),8,-8,'');
  });

  // Ghost footprint under the cursor while placing.
  if(placeEl.checked&&hover&&assetSel.value){
    const {u}=nearestU(hover.x,hover.z);
    const t=path.getTangentAt(u);
    footprint(hover.x,hover.z,Math.atan2(t.x,t.z)+rotEl.value*Math.PI/180,assetSel.value,currentHeight(),'#ffffff',.2,13);
  }

  if(hover)addLine(dynGroup,circlePts(hover.x,hover.z,4),true,'#ffffff',1,14);

  renderer.render(scene,camera);
}

// Sends the map's pan and zoom to the embedded sim so its orthographic camera matches the overlay.
let sentView='';
function syncScene(threeD){
  if(!threeD||!sceneFrame.contentWindow)return;
  const msg={type:'view',cx:view.cx,cz:view.cz,scale:view.scale,w:innerWidth,h:innerHeight};
  const key=JSON.stringify(msg);
  if(key===sentView)return;
  sentView=key;
  sceneFrame.contentWindow.postMessage(msg,location.origin);
}
sceneFrame.addEventListener('load',()=>{sentView='';draw();});
sceneEl.addEventListener('change',draw);

// Nearest-point search on the river centre line, for hover readouts.
function nearestU(x,z){
  let best=0,bestD=Infinity;
  const steps=800;
  for(let i=0;i<steps;i++){
    const p=path.getPointAt(i/steps);
    const d=(p.x-x)**2+(p.z-z)**2;
    if(d<bestD){bestD=d;best=i/steps;}
  }
  return {u:best,dist:Math.sqrt(bestD)};
}

function status(x,z){
  const {u,dist}=nearestU(x,z);
  const p=path.getPointAt(u);
  const t=path.getTangentAt(u);
  // Signed offset: positive is toward the sim's +perpendicular (-t.z, t.x).
  const offset=(x-p.x)*(-t.z)+(z-p.z)*t.x;
  const ao=Math.abs(offset);
  let s='open bank';
  if(ao<CHANNEL_HALF)s='water channel';
  else if(ao<clearance)s='rock clearance';
  if(inResortZone(u,offset,length))s='resort zone';
  return {u,offset,dist,s};
}

function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  renderer.setSize(innerWidth,innerHeight,false);
  draw();
}

canvas.addEventListener('pointerdown',e=>{
  const hit=placeEl.checked?-1:placementAt(e.clientX,e.clientY);
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('drag');
  if(hit>=0){
    selected=hit;
    moving={i:hit,x:e.clientX,y:e.clientY,moved:false};
    syncControls();
    renderList();
    draw();
    return;
  }
  dragging={x:e.clientX,y:e.clientY,cx:view.cx,cz:view.cz};
});
canvas.addEventListener('pointerup',e=>{
  const d=dragging,m=moving;
  dragging=null;
  moving=null;
  canvas.classList.remove('drag');
  if(m){
    if(m.moved){setDirty();renderList();draw();}
    return;
  }
  if(d&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)clickAt(e);
});
canvas.addEventListener('pointermove',e=>{
  if(moving){
    const p=placements[moving.i];
    if(!p)return;
    const [x,z]=screenToWorld(e.clientX,e.clientY);
    const r=status(x,z);
    p.u=r.u;
    p.offset=r.offset;
    if(Math.hypot(e.clientX-moving.x,e.clientY-moving.y)>=4)moving.moved=true;
    readout.textContent=`moving ${shortName(p.asset)}  u ${p.u.toFixed(3)}  ${p.offset.toFixed(1)} m  ${r.s}`;
    draw();
    return;
  }
  if(dragging){
    view.cx=dragging.cx-(e.clientX-dragging.x)/view.scale;
    view.cz=dragging.cz-(e.clientY-dragging.y)/view.scale;
    draw();
    return;
  }
  const [x,z]=screenToWorld(e.clientX,e.clientY);
  hover={x,z};
  const r=status(x,z);
  readout.textContent=`x ${x.toFixed(1)}  z ${z.toFixed(1)}  along ${(r.u*length).toFixed(1)} m  offset ${r.offset.toFixed(2)} m  ${r.s}`;
  draw();
});
canvas.addEventListener('pointerleave',()=>{hover=null;draw();});
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  view.scale=Math.min(80,Math.max(4,view.scale*(e.deltaY<0?1.1:1/1.1)));
  draw();
},{passive:false});

function loadSize(asset){
  if(!asset||sizes.has(asset))return;
  sizes.set(asset,null);
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('../assets/'+asset).then(g=>{
    const s=new T.Box3().setFromObject(g.scene).getSize(new T.Vector3());
    if(s.y>0)sizes.set(asset,s);
    draw();
    refreshFootprint();
  }).catch(e=>console.warn('Could not measure',asset,e));
}

function refreshFootprint(){
  const h=currentHeight();
  const sz=sizes.get(assetSel.value);
  footprintEl.textContent=sz?`Footprint ${(sz.x*h/sz.y).toFixed(1)} × ${(sz.z*h/sz.y).toFixed(1)} m at ${h.toFixed(1)} m tall`:(assetSel.value?'Measuring model…':'');
}

function shortName(a){return a.replace(/^resort\//,'').replace(/\.glb$/,'');}

function setDirty(){
  saveState.textContent='Unsaved changes';
}

async function loadAssets(){
  try{
    const r=await fetch('/api/assets');
    if(!r.ok)throw new Error();
    const {assets}=await r.json();
    assetSel.innerHTML='';
    for(const a of assets){
      const o=document.createElement('option');
      o.value=`resort/${a.name}.glb`;
      o.textContent=a.name;
      assetSel.appendChild(o);
    }
    if(!assets.length)assetSel.innerHTML='<option value="">No assets in assets/resort</option>';
  }catch{
    assetSel.innerHTML='<option value="">Run npm run dev to list assets</option>';
  }
}

async function loadLayout(){
  try{
    const r=await fetch('/api/layout');
    if(!r.ok)throw new Error();
    placements=(await r.json()).placements||[];
    saveBtn.disabled=false;
    renderList();
    draw();
  }catch{
    saveState.textContent='Saving needs npm run dev';
  }
}

function renderList(){
  listEl.innerHTML='';
  placements.forEach(p=>loadSize(p.asset));
  placements.forEach((p,i)=>{
    const row=document.createElement('div');
    row.className='row'+(i===selected?' sel':'');
    const text=document.createElement('span');
    text.textContent=`${shortName(p.asset)}  u ${p.u.toFixed(3)}  ${p.offset.toFixed(1)} m  h ${p.height.toFixed(1)} m`;
    text.onclick=()=>{selected=i;syncControls();renderList();draw();};
    const del=document.createElement('button');
    del.textContent='✕';
    del.title='Remove';
    del.onclick=()=>removeAt(i);
    row.append(text,del);
    listEl.appendChild(row);
  });
}

function syncControls(){
  if(selected<0)return;
  const p=placements[selected];
  heightEl.value=p.height;
  rotEl.value=Math.round(p.rotation*180/Math.PI);
  rotVal.textContent=rotEl.value+'°';
}

function removeAt(i){
  placements.splice(i,1);
  if(selected===i)selected=-1;
  else if(selected>i)selected--;
  setDirty();
  renderList();
  draw();
}

// Index of the placement under the pointer, or -1.
function placementAt(clientX,clientY){
  let best=-1,bestD=12;
  placements.forEach((p,i)=>{
    const q=pointAt(p.u,p.offset);
    const [px,py]=worldToScreen(q.x,q.z);
    const dd=Math.hypot(px-clientX,py-clientY);
    if(dd<bestD){bestD=dd;best=i;}
  });
  return best;
}

// Moves, turns or resizes the selected placement. Arrow keys nudge along and across the river.
function nudge(du,doff,drot){
  const p=placements[selected];
  if(!p)return;
  p.u=((p.u+du)%1+1)%1;
  p.offset+=doff;
  p.rotation=Math.atan2(Math.sin(p.rotation+drot),Math.cos(p.rotation+drot));
  setDirty();
  syncControls();
  renderList();
  draw();
}

function clickAt(e){
  const [x,z]=screenToWorld(e.clientX,e.clientY);
  if(placeEl.checked){
    if(!assetSel.value){saveState.textContent='Pick an asset first';return;}
    const r=status(x,z);
    placements.push({asset:assetSel.value,u:r.u,offset:r.offset,rotation:rotEl.value*Math.PI/180,height:currentHeight()});
    selected=placements.length-1;
    setDirty();
    renderList();
    draw();
    return;
  }
  selected=placementAt(e.clientX,e.clientY);
  syncControls();
  renderList();
  draw();
}

rotEl.addEventListener('input',()=>{
  rotVal.textContent=rotEl.value+'°';
  if(selected>=0){placements[selected].rotation=rotEl.value*Math.PI/180;setDirty();draw();}
});
heightEl.addEventListener('input',()=>{
  refreshFootprint();
  const h=parseFloat(heightEl.value);
  if(selected>=0&&h>0&&h<=60){placements[selected].height=h;setDirty();renderList();}
  draw();
});

saveBtn.addEventListener('click',async()=>{
  saveBtn.disabled=true;
  saveState.textContent='Saving…';
  try{
    const r=await fetch('/api/layout',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({placements})});
    const body=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(body.error||r.status);
    saveState.textContent=`Saved ${body.count} placements`;
    if(sceneEl.checked)sceneFrame.contentWindow.location.reload();
  }catch(err){
    saveState.textContent='Save failed: '+err.message;
  }finally{
    saveBtn.disabled=false;
  }
});

addEventListener('keydown',e=>{
  if(selected<0||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  const step=e.shiftKey?2:.5,turn=15*Math.PI/180;
  if(e.key==='Delete'||e.key==='Backspace'){removeAt(selected);return;}
  const keys={ArrowUp:[-step/length,0,0],ArrowDown:[step/length,0,0],ArrowLeft:[0,-step,0],ArrowRight:[0,step,0],q:[0,0,-turn],e:[0,0,turn]};
  const k=keys[e.key]||keys[e.key.toLowerCase()];
  if(!k)return;
  e.preventDefault();
  nudge(...k);
});

for(const el of [zonesEl,clearanceEl,parallaxEl,gridEl,viewpointEl])el.addEventListener('input',draw);
addEventListener('resize',resize);
buildStatic();
loadAssets().then(()=>{assetSel.addEventListener('change',()=>{loadSize(assetSel.value);refreshFootprint();draw();});loadSize(assetSel.value);refreshFootprint();});
loadLayout();
resize();
