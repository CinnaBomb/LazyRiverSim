import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {Sky} from 'three/addons/objects/Sky.js';
import {VRButton} from 'three/addons/webxr/VRButton.js';
import {createBallGame} from './hand-balls.js';
import {startWebcamHands,webcamHandSamples} from './webcam-hands.js';
import {createRiverCurve,resortZones,amenityZones,inResortZone,bridgeU,clearance,treeLayerRadii,canopyRingRadii} from './river-layout.js';
let qualityMode='balanced',contextLost=false;const scene=new T.Scene(); scene.background=new T.Color(0xa8dce3); scene.fog=new T.FogExp2(0xa8dce3,.013);
const renderer=new T.WebGLRenderer({antialias:true}); renderer.setPixelRatio(Math.min(devicePixelRatio,1.15)); renderer.setSize(innerWidth,innerHeight); renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.95;renderer.outputColorSpace=T.SRGBColorSpace;renderer.shadowMap.enabled=false;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.xr.enabled=true; renderer.xr.setReferenceSpaceType('local');renderer.xr.setFramebufferScaleFactor(.85);renderer.xr.setFoveation(1); document.body.appendChild(renderer.domElement); if(navigator.xr)navigator.xr.isSessionSupported('immersive-vr').then(ok=>{if(ok)document.body.appendChild(VRButton.createButton(renderer,{optionalFeatures:['hand-tracking']}));}).catch(()=>{});
const camera=new T.PerspectiveCamera(70,innerWidth/innerHeight,.05,400), rig=new T.Group(); scene.add(rig); rig.add(camera); camera.position.set(0,0,0);
const topMode=new URLSearchParams(location.search).has('top'),topCamera=new T.OrthographicCamera(-1,1,1,-1,1,1000),topView={cx:0,cz:0,scale:14,w:innerWidth,h:innerHeight};topCamera.quaternion.setFromEuler(new T.Euler(-Math.PI/2,0,0));
const sky=new Sky();sky.scale.setScalar(130);sky.visible=false;scene.add(sky);const sunDirection=new T.Vector3(-.48,.79,.38).normalize();scene.fog=new T.FogExp2(0xa4bdca,.003);scene.add(new T.HemisphereLight(0xc3ddf2,0x71654a,.55));const sun=new T.DirectionalLight(0xfff6e8,2.6);sun.position.copy(sunDirection).multiplyScalar(40);scene.add(sun);scene.add(sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-17,right:17,top:17,bottom:-17,near:1,far:80});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;sun.shadow.bias=-.0001;scene.background=new T.Color(0x4599d9);scene.environmentIntensity=.28;
let photoSky=false;if(!new URLSearchParams(location.search).has('safe'))new HDRLoader().load('./assets/sky.hdr',tex=>{tex.mapping=T.EquirectangularReflectionMapping;scene.background=tex;scene.environment=tex;scene.environmentIntensity=.18;photoSky=true;},undefined,()=>{});
const path=createRiverCurve(); const length=path.getLength();
const point=(u,offset=0)=>{u=(u%1+1)%1;const p=path.getPointAt(u),t=path.getTangentAt(u);return p.add(new T.Vector3(-t.z,0,t.x).multiplyScalar(offset));};
// Keep the full eight-meter channel clear of solid scenery, including wide scanned rocks.
const riverSamples=path.getSpacedPoints(1200);
function nearestRiver(p){let best=Infinity,center=riverSamples[0];for(const q of riverSamples){const d=(p.x-q.x)**2+(p.z-q.z)**2;if(d<best){best=d;center=q;}}return {center,distance:Math.sqrt(best)};}
function clearRockPosition(p,radius){const required=clearance+radius;for(let i=0;i<8;i++){const {center,distance}=nearestRiver(p);if(distance>=required)return true;if(distance<.001)return false;const step=required-distance+.12;p.x+=(p.x-center.x)/distance*step;p.z+=(p.z-center.z)/distance*step;}return nearestRiver(p).distance>=required;}
const inResort=(u,o)=>inResortZone(u,o,length);
const mat=(c)=>new T.MeshStandardMaterial({color:c,roughness:.88});
function mesh(g,m,x,y,z){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;scene.add(o);return o;}
function strip(a,b,y,m){let v=[],uv=[],idx=[];const n=480;for(let i=0;i<=n;i++){for(const o of [a,b]){const p=point(i/n,o);v.push(p.x,y,p.z);uv.push(o,i/n*length);}}for(let i=0;i<n;i++){let k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3);}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();m.side=T.DoubleSide;const o=mesh(g,m,0,0,0);o.castShadow=false;return o;}
let seed=72;function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
function texture(base,variation,scale){const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d'),im=ctx.createImageData(256,256);for(let y=0;y<256;y++)for(let x=0;x<256;x++){const n=(rand()-.5)*variation+Math.sin(x*.13)*Math.sin(y*.11)*variation*.25;const i=(y*256+x)*4;for(let k=0;k<3;k++)im.data[i+k]=base[k]+n;im.data[i+3]=255;}ctx.putImageData(im,0,0);const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.setScalar(scale);tex.anisotropy=4;return tex;}
const sandTex=texture([166,145,112],27,1),rockTex=texture([130,116,96],24,2);
// Ground: a 1 m grid shapes the banks; photographic concrete and sand textures are blended by zone and beach amount.
const sampleX=new Float32Array(riverSamples.length),sampleZ=new Float32Array(riverSamples.length),sampleNX=new Float32Array(riverSamples.length),sampleNZ=new Float32Array(riverSamples.length);
riverSamples.forEach((q,i)=>{const t=path.getTangentAt(i/(riverSamples.length-1));sampleX[i]=q.x;sampleZ[i]=q.z;sampleNX[i]=-t.z;sampleNZ[i]=t.x;});
function riverFrame(x,z){let best=Infinity,bi=0;for(let i=0;i<sampleX.length;i++){const d=(x-sampleX[i])**2+(z-sampleZ[i])**2;if(d<best){best=d;bi=i;}}return {u:bi/(sampleX.length-1),s:(x-sampleX[bi])*sampleNX[bi]+(z-sampleZ[bi])*sampleNZ[bi]};}
const smoothStep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const earthTint=new T.Color(0x7a6e58),white=new T.Color(1,1,1),tmpColor=new T.Color();
function surfaceAt(u,s){const a=Math.abs(s),n=Math.sin(u*length*.21+s*.13)*.5+Math.sin(u*length*.07-s*.19)*.5;const inZone=inResortZone(u,s,length);return {inZone,a,n,beach:inZone?0:1-smoothStep(5.8+.9*n,8.6+.9*n,a)};}
function groundHeight(s,x,z){const a=Math.abs(s);return -.42+.3*smoothStep(4,5,a)-.36*smoothStep(6.5,8.5,a)+.035*smoothStep(6,9,a)*Math.sin(x*.37+1.3)*Math.cos(z*.29);}
const groundGeo=new T.PlaneGeometry(260,260,260,260);groundGeo.rotateX(-Math.PI/2);
const groundLoader=new T.TextureLoader();
function groundMap(file,repeat,colorSpace){const t=groundLoader.load(file);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.setScalar(repeat);t.anisotropy=8;t.colorSpace=colorSpace;return t;}
const concreteMap=groundMap('./assets/ground_concrete/color.jpg',1,T.SRGBColorSpace),concreteNormal=groundMap('./assets/ground_concrete/normal.jpg',1,T.NoColorSpace),sandMap=groundMap('./assets/ground_sand/color.jpg',1,T.SRGBColorSpace),sandNormal=groundMap('./assets/ground_sand/normal.jpg',1,T.NoColorSpace);
{const gp=groundGeo.attributes.position,colors=new Float32Array(gp.count*3),beachMix=new Float32Array(gp.count),zoneMix=new Float32Array(gp.count);for(let i=0;i<gp.count;i++){const x=gp.getX(i),z=gp.getZ(i);const {u,s}=riverFrame(x,z);const surf=surfaceAt(u,s);gp.setY(i,groundHeight(s,x,z));const zone=surf.inZone?1:0;tmpColor.copy(earthTint).lerp(white,Math.min(1,surf.beach+zone));colors[i*3]=tmpColor.r;colors[i*3+1]=tmpColor.g;colors[i*3+2]=tmpColor.b;beachMix[i]=surf.beach;zoneMix[i]=zone;}groundGeo.setAttribute('color',new T.BufferAttribute(colors,3));groundGeo.setAttribute('beachMix',new T.BufferAttribute(beachMix,1));groundGeo.setAttribute('zoneMix',new T.BufferAttribute(zoneMix,1));groundGeo.computeVertexNormals();}
const groundMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95});
// Concrete (resort zones) and sand (beach band) are blended in world space over the flat earth colour; their normal maps are applied the same way.
groundMat.onBeforeCompile=shader=>{Object.assign(shader.uniforms,{sandMap:{value:sandMap},sandNormal:{value:sandNormal},concreteMap:{value:concreteMap},concreteNormal:{value:concreteNormal}});shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float beachMix;\nattribute float zoneMix;\nvarying float vBeach;\nvarying float vZone;\nvarying vec2 vWorldXZ;').replace('#include <begin_vertex>','#include <begin_vertex>\nvBeach=beachMix;vZone=zoneMix;vWorldXZ=(modelMatrix*vec4(position,1.)).xz;');shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D sandMap;\nuniform sampler2D sandNormal;\nuniform sampler2D concreteMap;\nuniform sampler2D concreteNormal;\nvarying float vBeach;\nvarying float vZone;\nvarying vec2 vWorldXZ;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,texture2D(concreteMap,vWorldXZ*.35).rgb,vZone);diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(sandMap,vWorldXZ*.24).rgb*1.25,vBeach);').replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nvec3 tn=mix(texture2D(concreteNormal,vWorldXZ*.35).xyz,texture2D(sandNormal,vWorldXZ*.24).xyz,vBeach)*2.-1.;vec3 wn=normalize(vec3(tn.x*.5,1.,tn.y*.5));normal=normalize(mix(normal,(viewMatrix*vec4(wn,0.)).xyz,max(vBeach,vZone)));');};
const ground=mesh(groundGeo,groundMat,0,0,0);ground.castShadow=false;
strip(-4,4,-.42,new T.MeshStandardMaterial({map:sandTex,roughness:.96,color:0x8caa91}));
const water=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{time:{value:0},sunDir:{value:sunDirection}},vertexShader:`varying vec2 vUv;varying vec3 wp;void main(){vUv=uv;wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,fragmentShader:`uniform float time;uniform vec3 sunDir;varying vec2 vUv;varying vec3 wp;
float wave(vec2 p){return sin(dot(p,vec2(2.3,4.1))+time*.6)*.34+sin(dot(p,vec2(-5.4,2.2))-time*.9)*.19+sin(dot(p,vec2(11.2,7.1))+time*1.2)*.07+sin(dot(p,vec2(-17.2,12.1))-time*1.7)*.035;}
void main(){vec2 p=vec2(wp.x,wp.z);float h=wave(p);float dx=(wave(p+vec2(.018,0.))-h)/.018;float dz=(wave(p+vec2(0.,.018))-h)/.018;vec3 N=normalize(vec3(-dx*.22,1.,-dz*.22));vec3 V=normalize(cameraPosition-wp);float f=.025+.975*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);vec3 sky=mix(vec3(.14,.26,.34),vec3(.035,.17,.34),pow(max(R.y,0.),.45));float edge=smoothstep(2.6,4.,abs(vUv.x));vec2 q=vec2(vUv.x,vUv.y-time*.65);float grit=fract(sin(dot(floor((p+vec2(dx,dz)*.12)*36.),vec2(127.1,311.7)))*43758.5453);float mottled=sin(q.x*2.9+sin(q.y*2.4))*sin(q.y*3.3+sin(q.x*2.1));vec3 bottom=mix(vec3(.006,.085,.13),vec3(.055,.22,.23),edge)+(grit-.5)*.009+mottled*.03;float glint=pow(max(dot(R,sunDir),0.),110.)*.9;vec3 color=mix(bottom,sky,f)+vec3(1.,.92,.72)*glint*.65;float foam=smoothstep(.95,1.,edge)*smoothstep(.75,.99,sin(q.y*8.+sin(q.y*2.)));color=mix(color,vec3(.69,.78,.68),foam*.15);gl_FragColor=vec4(color,mix(.89,.46,edge)+f*(1.-mix(.89,.46,edge)));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});const waterSurface=strip(-4,4,0,water);waterSurface.renderOrder=1;
const bark=new T.MeshStandardMaterial({map:texture([105,82,61],75,3),roughness:1}),leaf=mat(0x24451e),leaf2=mat(0x3e5926),rock=new T.MeshStandardMaterial({map:rockTex,roughness:.94});leaf.side=leaf2.side=T.DoubleSide;
const rockSites=[];
const rockGeo=new T.IcosahedronGeometry(1,2);const rp=rockGeo.attributes.position;for(let i=0;i<rp.count;i++){const x=rp.getX(i),y=rp.getY(i),z=rp.getZ(i),n=1+.12*Math.sin(x*9+y*5)*Math.cos(z*8)+.07*Math.sin(z*13+x*7);rp.setXYZ(i,x*n,y*n,z*n);}rockGeo.computeVertexNormals();
function frond(){const v=[],ind=[];function tri(a,b,c){let n=v.length/3;v.push(...a,...b,...c);ind.push(n,n+1,n+2);}for(let k=0;k<21;k++){let t=k/22,x=t*2.7,y=.65*Math.sin(t*Math.PI)-.95*t*t;for(const sign of [-1,1]){let w=.64*Math.sin(Math.PI*(t*.85+.08));const a=[x,y,0],b=[x+.13,y-.04,sign*w*.48],c=[x+.38,y-.21,sign*w],d=[x+.16,y-.08,0];tri(a,b,c);tri(a,c,d);}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ind);g.computeVertexNormals();return g;}
const palmSites=[];function palm(p,h){palmSites.push({p:p.clone(),h,angle:rand()*Math.PI*2});}
for(let i=0;i<100;i++){const u=(i+rand()*.8)/100;const offset=(i%2?1:-1)*(6.3+rand()*9);if(inResort(u,offset))continue;const p=point(u,offset);if((u>.08&&u<.20)||(u>.46&&u<.58)){if(i%3===0)palm(p,3.5+rand()*3);}else palm(p,4.5+rand()*5);}
for(let i=0;i<260;i++){const ru=rand(),ro=(rand()>.5?1:-1)*(4.1+rand()*2.1);if([.20,.60].some(e=>Math.abs(ru-e)*length<2.5&&ro*(e===.20?1:-1)>0))continue;const p=point(ru,ro);const sz=.28+Math.pow(rand(),2)*1.15;const o=mesh(rockGeo,rock,p.x,sz*.24-.16,p.z);o.scale.set(sz*(.8+rand()*.8),sz*.65,sz*(.7+rand()*.65));o.rotation.set(rand()*.4,rand()*6,rand()*.3);rockSites.push({o,h:sz*1.3});}
// Correct the original rock placements as well, so failed imports cannot obstruct the channel.
for(const site of rockSites){const o=site.o;o.updateMatrixWorld(true);const b=new T.Box3().setFromObject(o),sz=b.getSize(new T.Vector3());const radius=.5*Math.hypot(sz.x,sz.z);if(!clearRockPosition(o.position,radius))o.visible=false;}
const tube=new T.Mesh(new T.TorusGeometry(.83,.25,12,36),new T.MeshPhysicalMaterial({color:0xe2c38c,roughness:.36,clearcoat:.6,clearcoatRoughness:.24}));tube.rotation.x=-Math.PI/2;scene.add(tube);

let u=.025,paused=false,yaw=0,pitch=-.08,drag=false,prev=0,lastX=0,lastY=0;const speed=document.querySelector('#speed'),pause=document.querySelector('#pause');function toggle(){paused=!paused;pause.textContent=paused?'Resume drift':'Pause drift';}pause.onclick=toggle;for(let i=0;i<2;i++){const c=renderer.xr.getController(i);c.addEventListener('select',toggle);rig.add(c);}
// Hold-to-paddle controls. Current is always downstream; paddle force is relative to water.
const paddleKeys=new Set(),paddlePointers=new Map();let riverVelocity=Number(speed.value);
const keyDirections={KeyW:1,ArrowUp:1,KeyS:-1,ArrowDown:-1};
addEventListener('keydown',e=>{if(!(e.code in keyDirections)||/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target?.tagName||''))return;e.preventDefault();paddleKeys.add(e.code);});
addEventListener('keyup',e=>{paddleKeys.delete(e.code);});
addEventListener('blur',()=>{paddleKeys.clear();paddlePointers.clear();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){paddleKeys.clear();paddlePointers.clear();}});
const paddleHud=document.querySelector('#paddleHud'),motionLabel=document.querySelector('#motionLabel');
for(const button of document.querySelectorAll('[data-paddle]')){
 const release=e=>{paddlePointers.delete(e.pointerId);if(![...paddlePointers.values()].includes(Number(button.dataset.paddle)))button.classList.remove('held');};
 button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);paddlePointers.set(e.pointerId,Number(button.dataset.paddle));button.classList.add('held');});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,release);
 button.addEventListener('contextmenu',e=>e.preventDefault());
}
function paddleInput(){let value=0;for(const key of paddleKeys)value+=keyDirections[key];for(const direction of paddlePointers.values())value+=direction;
 if(renderer.xr.isPresenting){let strongest=0;for(const source of renderer.xr.getSession()?.inputSources||[]){const axes=source.gamepad?.axes;if(!axes||axes.length<2)continue;const y=-(axes.length>=4?axes[3]:axes[1]);if(Math.abs(y)>.18&&Math.abs(y)>Math.abs(strongest))strongest=y;}value+=strongest;}
 return T.MathUtils.clamp(value,-1,1);
}
renderer.xr.addEventListener('sessionstart',()=>{if(paddleHud)paddleHud.hidden=true;paddleKeys.clear();paddlePointers.clear();});
renderer.xr.addEventListener('sessionend',()=>{if(paddleHud)paddleHud.hidden=false;});
renderer.domElement.addEventListener('pointerdown',e=>{drag=true;lastX=e.clientX;lastY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId)});renderer.domElement.addEventListener('pointerup',()=>drag=false);renderer.domElement.addEventListener('pointermove',e=>{if(drag&&!renderer.xr.isPresenting){yaw-=(e.clientX-lastX)*.004;pitch=T.MathUtils.clamp(pitch-(e.clientY-lastY)*.004,-1.2,1.2);lastX=e.clientX;lastY=e.clientY;}});
renderer.xr.addEventListener('sessionstart',()=>{document.querySelector('#panel').open=false;camera.position.set(0,0,0);camera.quaternion.identity();});
if(topMode){scene.fog=null;document.body.classList.add('top');addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='view')Object.assign(topView,e.data);});}
const xrHands=[0,1].map(i=>{const h=renderer.xr.getHand(i);rig.add(h);return h;});
const xrPinch=[false,false];
function xrHandSamples(){
  return xrHands.map((h,i)=>{
    const a=h.joints?.['index-finger-tip'],b=h.joints?.['thumb-tip'];
    if(!a||!b||!a.visible||!b.visible){xrPinch[i]=false;return null;}
    const pa=a.getWorldPosition(new T.Vector3()),d=pa.distanceTo(b.getWorldPosition(new T.Vector3()));
    xrPinch[i]=xrPinch[i]?d<.04:d<.022;
    return {pos:pa,pinch:xrPinch[i]};
  });
}
const balls=createBallGame({scene,path,length,getFlow:()=>riverVelocity,getCamera:()=>topMode?topCamera:camera,groundY:(x,z)=>groundHeight(riverFrame(x,z).s,x,z)});
const handCursor=document.querySelector('#handCursor'),handDebug=document.querySelector('#handDebug');
function showCursor(hands){const h=hands[0];if(!h?.ndc){handCursor.hidden=true;return;}handCursor.hidden=false;handCursor.style.left=((h.ndc.x+1)/2*innerWidth)+'px';handCursor.style.top=((1-h.ndc.y)/2*innerHeight)+'px';handCursor.classList.toggle('pinch',h.pinch);}
let webcam=null;
const handcam=document.querySelector('#handcam'),handPreview=document.querySelector('#handcam-preview');
handcam.onclick=async()=>{
  if(webcam){webcam.stop();webcam=null;handPreview.style.display='none';handcam.textContent='Enable webcam hands';return;}
  handcam.disabled=true;handcam.textContent='Starting webcam…';
  try{webcam=await startWebcamHands(handPreview);handPreview.style.display='block';handcam.textContent='Disable webcam hands';}
  catch(e){console.error(e);handcam.textContent='Webcam unavailable';}
  handcam.disabled=false;
};
let lastHud=0;renderer.setAnimationLoop(ms=>{if(contextLost)return;const dt=prev?Math.min(.05,(ms-prev)/1000):0;prev=ms;const current=Number(speed.value),paddle=paddleInput(),target=paused?0:current+2.5*paddle;riverVelocity=paused?0:T.MathUtils.lerp(riverVelocity,target,1-Math.exp(-dt*4));if(!paused)u=((u+riverVelocity*dt/length)%1+1)%1;if(motionLabel&&ms-lastHud>250){lastHud=ms;const mode=paused?'Paused':paddle>.05?'Downstream':paddle<-.05?'Against current':'Drifting';motionLabel.textContent=mode+' · '+Math.abs(riverVelocity).toFixed(1)+' m/s';}water.uniforms.time.value=ms/1000;const p=point(u);rig.position.set(p.x,1.12,p.z);sun.target.position.copy(p);sun.position.copy(p).addScaledVector(sunDirection,40);sky.position.copy(rig.position);tube.position.set(p.x,.14,p.z);if(!renderer.xr.isPresenting){const t=path.getTangentAt(u);camera.rotation.set(pitch,Math.atan2(-t.x,-t.z)+yaw,0,'YXZ');}updateAssetVisibility(p,ms);const hands=renderer.xr.isPresenting?xrHandSamples():webcam?webcamHandSamples(webcam,topMode?topCamera:camera,0,ms):[];balls.update(dt,ms/1000,hands);showCursor(renderer.xr.isPresenting?[]:hands);if(handDebug&&!renderer.xr.isPresenting&&webcam){handDebug.hidden=false;handDebug.textContent=balls.debug();}if(topMode){const{cx,cz,scale,w,h}=topView;topCamera.left=-w/(2*scale);topCamera.right=w/(2*scale);topCamera.top=h/(2*scale);topCamera.bottom=-h/(2*scale);topCamera.position.set(cx,500,cz);topCamera.updateProjectionMatrix();}renderer.render(scene,topMode?topCamera:camera);});
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
let audio;document.querySelector('#sound').onclick=async(e)=>{if(!audio){audio=new AudioContext();const b=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate),d=b.getChannelData(0);let last=0;for(let i=0;i<d.length;i++){last=(last+.035*(Math.random()*2-1))/1.035;d[i]=last*3;}const s=audio.createBufferSource();s.buffer=b;s.loop=true;const f=audio.createBiquadFilter();f.type='lowpass';f.frequency.value=850;const gain=audio.createGain();gain.gain.value=.2;s.connect(f).connect(gain).connect(audio.destination);s.start();}else if(audio.state==='running'){await audio.suspend();e.target.textContent='Enable water sounds';return;}await audio.resume();e.target.textContent='Mute water sounds';};
// Load photographic surfaces when present; keep procedural fallbacks if unavailable.
const texLoader=new T.TextureLoader();function photoMaterial(mat,id,repeat){for(const [name,key] of [['color','map'],['normal','normalMap'],['roughness','roughnessMap']]){const apply=t=>{t.colorSpace=key==='map'?T.SRGBColorSpace:T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.setScalar(repeat);mat[key]=t;mat.needsUpdate=true;};texLoader.load('./assets/'+id+'/'+name+'.jpg',apply,undefined,()=>texLoader.load('./assets/'+id+'/'+name+'.png',apply,undefined,()=>{}));}}
photoMaterial(rock,'rock_boulder_dry',1);
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const modelQueue=[];let loadingModels=false;const maxTexture=()=>qualityMode==='high'?2048:qualityMode==='safe'?512:1024;
function limitTextures(root){const seen=new Set();root.traverse(o=>{if(!o.isMesh)return;for(const m of [].concat(o.material||[])){for(const tex of Object.values(m)){if(!tex?.isTexture||seen.has(tex))continue;seen.add(tex);const im=tex.image,w=im?.width,h=im?.height,limit=maxTexture();if(!w||!h||Math.max(w,h)<=limit||tex.isCompressedTexture)continue;try{const c=document.createElement('canvas'),ratio=limit/Math.max(w,h);c.width=Math.max(1,Math.round(w*ratio));c.height=Math.max(1,Math.round(h*ratio));c.getContext('2d').drawImage(im,0,0,c.width,c.height);tex.image=c;tex.needsUpdate=true;}catch{}}}});}
function enqueueModel(url,ok,progress,fail){modelQueue.push({url,ok,progress,fail});}
async function loadModels(){if(loadingModels)return;loadingModels=true;while(modelQueue.length){if(contextLost){loadingModels=false;return;}const job=modelQueue.shift();try{const asset=await loader.loadAsync(job.url,job.progress);limitTextures(asset.scene);job.ok(asset);}catch(e){job.fail?.(e);}await new Promise(resolve=>setTimeout(resolve,180));}loadingModels=false;}
const status=document.querySelector('#status');let loaded=0;
for(const [id,count,height] of [['coast_rocks_01',32,1.1],['calathea_orbifolia_01',36,1.2]]){enqueueModel('./assets/'+id+'/model.gltf',g=>{const model=g.scene;const bounds=new T.Box3().setFromObject(model),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());if(size.y<=0)return;model.position.sub(new T.Vector3(center.x,bounds.min.y,center.z));const group=new T.Group();group.add(model);for(let i=0;i<count;i++){const pu=rand(),po=(rand()>.5?1:-1)*(4.8+rand()*4);if(inResort(pu,po))continue;const o=group.clone(true),p=point(pu,po);o.position.set(p.x,-.1,p.z);o.rotation.y=rand()*Math.PI*2;o.scale.setScalar(height/size.y*(.7+rand()*.6));if(id==='coast_rocks_01'){const k=Math.min(o.scale.x,3/Math.max(size.x,size.z));o.scale.setScalar(k);if(!clearRockPosition(o.position,.5*Math.hypot(size.x,size.z)*k))continue;}o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});scene.add(o);}loaded++;status.textContent=loaded+' of 2 natural asset sets loaded';},undefined,()=>{status.textContent=loaded+' of 2 natural asset sets loaded; fallback scenery enabled';});}
function applyQuality(mode){qualityMode=mode;renderer.setPixelRatio(Math.min(devicePixelRatio,mode==='high'?1.75:mode==='safe'?.8:1.15));renderer.shadowMap.enabled=mode==='high'&&!renderer.xr.isPresenting;renderer.setSize(innerWidth,innerHeight);scene.environmentIntensity=mode==='safe'?.12:.18;}
document.querySelector('#quality').onchange=e=>applyQuality(e.target.value);
renderer.xr.addEventListener('sessionstart',()=>{renderer.shadowMap.enabled=false;renderer.xr.setFoveation(1);});renderer.xr.addEventListener('sessionend',()=>applyQuality(qualityMode));
 // Resort decks follow the actual river spline rather than a fixed map.
const deckMat=new T.MeshStandardMaterial({color:0xc3b397,roughness:.91});
const groutMat=new T.MeshStandardMaterial({color:0xa29278,roughness:1});
const timber=new T.MeshStandardMaterial({color:0x795335,roughness:.75});
const cream=new T.MeshStandardMaterial({color:0xe6dfcf,roughness:.9});
const navy=new T.MeshStandardMaterial({color:0x28475a,roughness:.85});
const metal=new T.MeshStandardMaterial({color:0xabb4b5,metalness:.65,roughness:.35});
function box(parent,w,h,d,x,y,z,m){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function place(u,offset,y=0){const p=point(u,offset),g=new T.Group();g.position.set(p.x,y,p.z);const t=path.getTangentAt(u);g.rotation.y=Math.atan2(t.x,t.z);scene.add(g);return g;}
const placements={lounger:[],umbrella:[],cabana:[],picnic:[]};
function prop(id,u,offset,rotation=0){const g=place(u,offset,.015);g.rotation.y+=rotation;const placeholder=new T.Group();g.add(placeholder);placements[id].push({g,placeholder});}
for(const [zi,z] of resortZones.entries()){
 const n=Math.ceil(z.length/1.2);for(let i=0;i<n;i++){const pu=z.u+(i-(n-1)/2)*1.2/length;const g=place(pu,z.side*9.4,-.095);box(g,z.depth,.18,1.23,0,0,0,deckMat);box(g,z.depth,.008,.018,0,.095,.60,groutMat);}
 const chairs=zi===2?6:9;for(let i=0;i<chairs;i++){const pu=z.u+(i-(chairs-1)/2)*1.75/length;prop('lounger',pu,z.side*7.1,z.side*Math.PI/2);if(i%2===0&&i<chairs-(zi===0?1:0))prop('umbrella',pu+.8/length,z.side*8.9);}
 prop('cabana',z.u,z.side*12.2,z.side*Math.PI/2);if(zi!==0)prop('picnic',z.u+5.5/length,z.side*12.2);
}
// Boardwalk on one bank, deliberately clear of the channel.
for(let i=0;i<Math.ceil(length/1.1);i++){const u=i/Math.ceil(length/1.1);const g=place(u,-5.4,-.12);box(g,1.45,.14,1.14,0,0,0,deckMat);}
// Raised timber pedestrian bridge with 2.4m minimum clearance over the water.
const bridge=place(bridgeU,0,0);
for(let i=0;i<33;i++){const x=-6.4+i*.4,y=2.55-.027*x*x;box(bridge,.39,.15,2.1,x,y,0,timber);if(i%4===0){for(const z of [-1.03,1.03])box(bridge,.10,.92,.10,x,y+.48,z,timber);}if(i<32){const nx=x+.4,ny=2.55-.027*nx*nx;for(const z of [-1.03,1.03]){const rail=box(bridge,Math.hypot(.4,ny-y)+.025,.105,.105,x+.2,(y+ny)/2+.91,z,timber);rail.rotation.z=Math.atan2(ny-y,.4);}}}
for(const x of [-5.6,5.6])for(const z of [-.8,.8])box(bridge,.26,1.8,.26,x,.75,z,timber);
// Imported full-detail models replace the visible handcrafted furniture if downloads succeed.
for(const id of Object.keys(placements)){enqueueModel('./assets/resort/'+id+'.glb',asset=>{const model=asset.scene;const bounds=new T.Box3().setFromObject(model),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());if(!Number.isFinite(size.y)||size.y<=0)return;model.position.set(-center.x,-bounds.min.y,-center.z);const root=new T.Group();root.add(model);const heights={lounger:.84,umbrella:2.43,cabana:2.9,picnic:.8};root.scale.setScalar(heights[id]/size.y);root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});for(const {g,placeholder} of placements[id]){g.remove(placeholder);g.add(root.clone(true));}},undefined,()=>console.warn('Resort asset unavailable: '+id));}

// Resort amenities: architectural details grouped around the established decks.
const plaster=new T.MeshStandardMaterial({color:0xe2d3b8,roughness:.92});
const darkWood=new T.MeshStandardMaterial({color:0x493927,roughness:.83});
const tile=new T.MeshStandardMaterial({color:0x648e8b,roughness:.72});
const glass=new T.MeshStandardMaterial({color:0x42656b,metalness:.18,roughness:.22});
function cylinder(parent,rt,rb,h,x,y,z,m){const obj=new T.Mesh(new T.CylinderGeometry(rt,rb,h,16),m);obj.position.set(x,y,z);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;}
function patio(u,offset,w,d){const g=place(u,offset,0);box(g,w,.23,d,0,-.115,0,deckMat);return g;}
const importSites={towel:[],shower:[],palm:[]};const fernSites=[];
function towelStation(u,offset){const g=patio(u,offset,3.5,3.2);g.rotation.y+=Math.PI/2;importSites.towel.push({g,h:2.0});return g;}
towelStation(.60,-9.0);towelStation(.90,8.5);
function entry(u,side){const g=place(u,side*4.45,0);g.rotation.y+=side===1?Math.PI/2:-Math.PI/2;for(let i=0;i<4;i++)box(g,2.3,.15,.38,0,-.05-i*.095,-.2+i*.38,tile);for(const x of [-.95,.95]){const curve=new T.CatmullRomCurve3([new T.Vector3(x,.05,-.65),new T.Vector3(x,.87,-.65),new T.Vector3(x,.87,-.22),new T.Vector3(x,.36,.85),new T.Vector3(x,-.3,.95)]);const rail=new T.Mesh(new T.TubeGeometry(curve,24,.035,8,false),metal);rail.castShadow=true;g.add(rail);}}
entry(.20,1);entry(.60,-1);
function shower(u,offset){const g=patio(u,offset,1.7,1.7);importSites.shower.push({g,h:2.3});}
shower(.60,-12.5);
// Low garden planters with distinct blossoms, not spherical canopy placeholders.
for(const [pu,side] of [[.09,1],[.17,1],[.47,-1],[.55,-1],[.79,1],[.86,1],[.92,1]]){const g=place(pu,side*5.8,.02);box(g,1.2,.25,3.1,0,.1,0,plaster);box(g,1.04,.06,2.95,0,.24,0,darkWood);for(let j=0;j<3;j++){const root=new T.Group();root.position.set(0,.27,-.95+j*.95);root.rotation.y=rand()*6;g.add(root);fernSites.push({g:root,h:.55+rand()*.25,maxWidth:.95});}}

for(const site of palmSites){const g=new T.Group();g.position.copy(site.p);g.position.y=-.3;g.rotation.y=site.angle;scene.add(g);importSites.palm.push({g,h:site.h});}
const assetChunks=[];let lastCull=-Infinity;function updateAssetVisibility(p,ms){if(ms-lastCull<250)return;lastCull=ms;const distance=topMode?1e4:qualityMode==='high'&&!renderer.xr.isPresenting?110:qualityMode==='safe'?28:45;for(const c of assetChunks)c.group.visible=c.center.distanceToSquared(p)<distance*distance;}
const importedStatus=document.querySelector('#importStatus');const results={};function showImports(){if(importedStatus)importedStatus.textContent=Object.entries(results).map(([k,v])=>k+': '+v).join(' · ');}
function importModel(url,sites,id,fallbackUrl){results[id]='loading';showImports();enqueueModel(url,asset=>{const model=asset.scene;if(id.startsWith('palm-')||id==='fern_02')model.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material||[])){if(m.transparent||m.alphaTest>0||m.alphaMap){m.alphaTest=Math.max(m.alphaTest||0,.35);m.transparent=false;m.side=T.DoubleSide;m.depthWrite=true;m.needsUpdate=true;}}});const b=new T.Box3().setFromObject(model),size=b.getSize(new T.Vector3()),c=b.getCenter(new T.Vector3());if(!Number.isFinite(size.y)||size.y<=0){results[id]='invalid';showImports();return;}model.position.sub(new T.Vector3(c.x,b.min.y,c.z));const root=new T.Group();root.add(model);root.updateMatrixWorld(true);const buckets=new Map();for(const site of sites){if(site.maxWidth)site.h=Math.min(site.h,site.maxWidth*size.y/Math.max(size.x,size.z));if(site.old){const k=Math.min(site.h/size.y,Math.max(1.2,site.h*1.25)/Math.max(size.x,size.z));site.h=k*size.y;if(!clearRockPosition(site.g.position,.5*Math.hypot(size.x,size.z)*k)){site.old.visible=false;continue;}}site.g.updateWorldMatrix(true,false);const p=new T.Vector3();site.g.getWorldPosition(p);const key=Math.floor(p.x/16)+','+Math.floor(p.z/16);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(site);}for(const batch of buckets.values()){const group=new T.Group();scene.add(group);const center=new T.Vector3();for(const site of batch)center.add(site.g.getWorldPosition(new T.Vector3()));center.multiplyScalar(1/batch.length);group.position.copy(center);group.updateMatrixWorld(true);const inverse=group.matrixWorld.clone().invert();root.traverse(o=>{if(!o.isMesh)return;const inst=new T.InstancedMesh(o.geometry,o.material,batch.length);inst.castShadow=false;inst.receiveShadow=true;const m=new T.Matrix4(),scale=new T.Matrix4();batch.forEach((site,i)=>{scale.makeScale(site.h/size.y,site.h/size.y,site.h/size.y);m.copy(inverse).multiply(site.g.matrixWorld).multiply(scale).multiply(o.matrixWorld);inst.setMatrixAt(i,m);});inst.instanceMatrix.needsUpdate=true;inst.computeBoundingSphere();group.add(inst);});assetChunks.push({group,center});for(const site of batch)if(site.old)site.old.visible=false;}results[id]=sites.length+' placed';showImports();},undefined,()=>{if(fallbackUrl){results[id]='using previous palm';showImports();importModel(fallbackUrl,sites,id+' fallback');}else{results[id]='unavailable';showImports();}});}
for(let i=0;i<85;i++){const pu=(i+.35)/85,po=(i%2?1:-1)*(5.8+rand()*4.5);if(inResort(pu,po))continue;const g=place(pu,po,-.24);g.rotation.y=rand()*6.28;fernSites.push({g,h:.5+rand()*.5,maxWidth:1.8});}
importModel('./assets/fern_02/model.gltf',fernSites,'fern_02');
for(const [id,sites] of Object.entries(importSites))if(id!=='palm')importModel('./assets/resort/'+id+'.glb',sites,id);
// Tree-line cutout PNGs (assets/foliage) wrapped around a cylinder. tileWidth is the metres covered by one copy of the image; aspect is its height/width. Different radii and sizes give parallax.
function treeLayer(file,radius,tileWidth,aspect){const h=tileWidth*aspect,geo=new T.CylinderGeometry(radius,radius,h,256,1,true);const map=new T.TextureLoader().load('./assets/foliage/'+file+'.png');map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.repeat.x=Math.round(2*Math.PI*radius/tileWidth);const mat=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:'#ffffff',emissiveIntensity:.25,alphaTest:.4,side:T.DoubleSide,roughness:1});const m=new T.Mesh(geo,mat);m.position.y=-.48+h/2;scene.add(m);return m;}
const fadeCanvas=document.createElement('canvas');fadeCanvas.width=fadeCanvas.height=256;const fadeCtx=fadeCanvas.getContext('2d');const fadeGrad=fadeCtx.createRadialGradient(128,128,0,128,128,128);fadeGrad.addColorStop(0,'#000');fadeGrad.addColorStop(.26,'#000');fadeGrad.addColorStop(.4,'#fff');fadeGrad.addColorStop(.84,'#fff');fadeGrad.addColorStop(1,'#000');fadeCtx.fillStyle=fadeGrad;fadeCtx.fillRect(0,0,256,256);
const canopyRing=new T.Mesh(new T.RingGeometry(canopyRingRadii.inner,canopyRingRadii.outer,160,1),new T.MeshStandardMaterial({alphaMap:new T.CanvasTexture(fadeCanvas),transparent:true,depthWrite:false,roughness:.95}));canopyRing.material.color.set('#8c9c7a');photoMaterial(canopyRing.material,'forest_leaves_03',36);
canopyRing.rotation.x=-Math.PI/2;canopyRing.position.y=-.47;scene.add(canopyRing);
treeLayer('tall',treeLayerRadii.tall,30,683/1024);treeLayer('medium',treeLayerRadii.medium,56,332/1536);treeLayer('small',treeLayerRadii.small,12,350/1024);
const mixedPalms={'palm-mature':[],'palm-young':[],'palm-bart':[]};
importSites.palm.forEach((site,i)=>{const n=i%20;const id=n<12?'palm-mature':n<17?'palm-young':'palm-bart';mixedPalms[id].push({...site,h:id==='palm-young'?2.6+site.h*.12:id==='palm-mature'?site.h*1.15:site.h});});
for(const [id,sites] of Object.entries(mixedPalms))importModel('./assets/resort/'+id+'.glb',sites,id,'./assets/resort/palm.glb');
for(const [id,count,minH,maxH] of [['island_tree_01',22,4,8],['anthurium_botany_01',45,.55,1.1]]){const sites=[];for(let i=0;i<count;i++){const pu=(i+rand())/count,po=(i%2?1:-1)*(id==='island_tree_01'?12+rand()*7:5.1+rand()*4);if(inResort(pu,po))continue;const g=place(pu,po,-.28);g.rotation.y=rand()*6;sites.push({g,h:minH+rand()*(maxH-minH)});}importModel('./assets/'+id+'/model.gltf',sites,id);}

 // Swap rock meshes only after a real scanned model loads successfully.
for(const [i,id] of ['coast_rocks_05','boulder_01'].entries()){const sites=rockSites.filter((_,j)=>j%2===i).map(({o,h})=>{const g=new T.Group();g.position.copy(o.position);g.position.y-=o.scale.y*.65;g.rotation.y=o.rotation.y;scene.add(g);return {g,h,old:o};});importModel('./assets/'+id+'/model.gltf',sites,id);}
for(const [id,count,lo,hi] of [['banana',22,2.1,3.8],['treefern',18,1.8,3.4]]){const sites=[];for(let i=0;i<count;i++){const pu=(i+.4)/count,po=(i%2?1:-1)*(8.5+rand()*4);if(inResort(pu,po))continue;const g=place(pu,po,-.35);g.rotation.y=rand()*6;sites.push({g,h:lo+rand()*(hi-lo)});}importModel('./assets/resort/'+id+'.glb',sites,id);}

renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;status.textContent='Graphics memory limit reached. Reload in Safe mode.';document.querySelector('#panel').open=true;});renderer.domElement.addEventListener('webglcontextrestored',()=>{contextLost=false;applyQuality('safe');document.querySelector('#quality').value='safe';loadModels();});
if(new URLSearchParams(location.search).has('safe')){document.querySelector('#quality').value='safe';applyQuality('safe');}else applyQuality('balanced');
// Scene layout saved by the map viewer (scene-layout.json), placed along the river.
const layout=await fetch('./scene-layout.json').then(r=>r.ok?r.json():{placements:[]}).catch(()=>({placements:[]}));
const layoutSites=new Map();
for(const p of layout.placements||[]){
 if(!layoutSites.has(p.asset))layoutSites.set(p.asset,[]);
 const g=place(p.u,p.offset,0);
 g.rotation.y+=p.rotation;
 layoutSites.get(p.asset).push({g,h:p.height});
}
for(const [asset,sites] of layoutSites)importModel('./assets/'+asset,sites,'layout:'+asset);

// Sort critical scenery first and keep a single model decode in flight.
modelQueue.sort((a,b)=>Number(!/palm|fern_02|tiki_bar|lounger|umbrella|cabana/.test(a.url))-Number(!/palm|fern_02|tiki_bar|lounger|umbrella|cabana/.test(b.url)));loadModels();
