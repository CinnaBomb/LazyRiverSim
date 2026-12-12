import * as T from 'three';

const FLOAT=0,HELD=1,FLYING=2,LAND=3;
const BALL_R=.11,PICK_PX=90,GRAB_RADIUS=.45,GRAB_HEIGHT=.6,GRAVITY=9.8,MAX_OFFSET=3.2,SPREAD=2.6,MAX_THROW=12,HOLD_MAX_HEIGHT=2.2,CHANNEL_HALF=4.5;
// A flick adds upward speed so a ball released near the water still arcs, and a thrown ball can't touch down for AIR_TIME seconds.
const LOB=1,FLICK_MIN=.5,AIR_TIME=.3,RELEASE_DELAY=.3;
const COLORS=['#ff6b5b','#ffd23f','#4cc9f0','#ffffff','#7bd389','#ff9ff3'];
const SAMPLE_COUNT=2000;

// Floating balls drift with the current. A pinch picks up the ball under the hand and carries it until the pinch opens, which throws it. Hands are {pos, pinch, ndc?, ray?} per slot, or null. Webcam hands carry ndc and ray; XR hands carry pos.
export function createBallGame({scene,path,length,getFlow,getCamera,groundY=()=>-.4,waterY=0,count=100,seed=7}){
  let rs=seed;
  const rand=()=>(rs=(rs*16807)%2147483647)/2147483647;
  const wrap=u=>(u%1+1)%1;

  // River centreline and its side normal, sampled once so per-frame updates do no curve work.
  const sx=new Float64Array(SAMPLE_COUNT),sz=new Float64Array(SAMPLE_COUNT),nx=new Float64Array(SAMPLE_COUNT),nz=new Float64Array(SAMPLE_COUNT);
  for(let i=0;i<SAMPLE_COUNT;i++){
    const u=i/SAMPLE_COUNT,p=path.getPointAt(u),t=path.getTangentAt(u);
    sx[i]=p.x;sz[i]=p.z;nx[i]=-t.z;nz[i]=t.x;
  }
  // Writes the point at river position u (linear between samples) plus offset off along the side normal into out.
  function surfaceInto(u,off,out){
    const f=wrap(u)*SAMPLE_COUNT,i=Math.floor(f),a=f-i,j=(i+1)%SAMPLE_COUNT;
    const x=sx[i]+(sx[j]-sx[i])*a,z=sz[i]+(sz[j]-sz[i])*a;
    const nxi=nx[i]+(nx[j]-nx[i])*a,nzi=nz[i]+(nz[j]-nz[i])*a;
    out.x=x+nxi*off;out.z=z+nzi*off;
    return out;
  }
  // Converts a world position back to river coordinates for landing.
  function riverCoords(pos){
    let best=0,bd=Infinity;
    for(let i=0;i<SAMPLE_COUNT;i++){const d=(sx[i]-pos.x)**2+(sz[i]-pos.z)**2;if(d<bd){bd=d;best=i;}}
    const off=(pos.x-sx[best])*nx[best]+(pos.z-sz[best])*nz[best];
    return {u:best/SAMPLE_COUNT,off};
  }

  const balls=Array.from({length:count},(_,i)=>({state:FLOAT,u:rand(),off:(rand()*2-1)*SPREAD,phase:rand()*Math.PI*2,pos:new T.Vector3(),vel:new T.Vector3(),air:0,color:COLORS[i%COLORS.length]}));
  const mesh=new T.InstancedMesh(new T.SphereGeometry(BALL_R,18,12),new T.MeshStandardMaterial({roughness:.4}),count);
  mesh.frustumCulled=false;
  const color=new T.Color();
  balls.forEach((b,i)=>mesh.setColorAt(i,color.set(b.color)));
  scene.add(mesh);

  const markers=[0,1].map(()=>{const m=new T.Mesh(new T.SphereGeometry(.04,12,8),new T.MeshBasicMaterial({transparent:true,opacity:.6,depthTest:false}));m.visible=false;m.renderOrder=5;scene.add(m);return m;});
  const holds=[0,1].map(()=>({ball:null,armed:true,openSince:-1,t:0,offset:new T.Vector3(),track:[]}));
  const m=new T.Matrix4();
  const v=new T.Vector3();
  const dbg={time:0,hands:[null,null],ball:null,speed:0};

  // Nearest floating ball under the hand. Webcam hands match on screen, so the ball the cursor is over is the one picked. XR hands match by distance in the scene.
  function nearest(hand){
    const cam=getCamera();
    let best=null,bd=Infinity;
    for(const b of balls){
      if(b.state!==FLOAT&&b.state!==LAND)continue;
      if(hand.ndc){
        v.copy(b.pos).project(cam);
        if(v.z<-1||v.z>1)continue;
        const d=((v.x-hand.ndc.x)*innerWidth/2)**2+((v.y-hand.ndc.y)*innerHeight/2)**2;
        if(d<PICK_PX*PICK_PX&&d<bd){bd=d;best=b;}
      }else{
        if(Math.abs(b.pos.y-hand.pos.y)>GRAB_HEIGHT)continue;
        const d=(b.pos.x-hand.pos.x)**2+(b.pos.z-hand.pos.z)**2;
        if(d<GRAB_RADIUS*GRAB_RADIUS&&d<bd){bd=d;best=b;}
      }
    }
    return best;
  }

  // Webcam hands keep the ball at its grab distance along the hand's ray, so it stays under the cursor. XR hands keep their offset from the ball.
  function attach(hold,hand,b){
    hold.ball=b;b.state=HELD;hold.track.length=0;
    if(hand.ray){hold.t=b.pos.clone().sub(hand.ray.origin).dot(hand.ray.direction);}
    else hold.offset.copy(b.pos).sub(hand.pos);
  }
  // Held balls stay below HOLD_MAX_HEIGHT above the water, so a far ball can't be lifted far into the air.
  function handPoint(hold,hand,out){
    if(hand.ray)hand.ray.at(hold.t,out);else out.copy(hand.pos).add(hold.offset);
    out.y=Math.min(out.y,waterY+HOLD_MAX_HEIGHT);
    return out;
  }
  // Throws with the speed of the hand's most recent movement, so a quick flick launches the ball and the gravity arc follows from its upward component.
  function throwBall(hold){
    const b=hold.ball,tr=hold.track;
    b.vel.set(0,0,0);
    if(tr.length>=2){
      const a=tr[tr.length-2],z=tr[tr.length-1],span=z.t-a.t;
      if(span>0)b.vel.copy(z.p).sub(a.p).divideScalar(span);
      const horizontal=Math.hypot(b.vel.x,b.vel.z);
      if(horizontal>FLICK_MIN)b.vel.y=Math.max(b.vel.y,LOB*horizontal);
      if(b.vel.length()>MAX_THROW)b.vel.setLength(MAX_THROW);
    }
    b.air=AIR_TIME;
    b.state=FLYING;hold.ball=null;hold.track.length=0;
    dbg.ball=b;dbg.speed=+b.vel.length().toFixed(2);
  }

  function update(dt,time,hands){
    const flow=getFlow();
    dbg.time=time;dbg.hands=[hands[0]||null,hands[1]||null];
    const restY=waterY+BALL_R*.4;
    for(const b of balls){
      if(b.state===FLOAT){
        b.u=wrap(b.u+flow*dt/length);
        surfaceInto(b.u,b.off,b.pos);
        b.pos.y=restY+Math.sin(time*1.3+b.phase)*.03;
      }else if(b.state===FLYING){
        b.vel.y-=GRAVITY*dt;
        b.vel.multiplyScalar(Math.exp(-.2*dt));
        b.pos.addScaledVector(b.vel,dt);
        // Only a falling ball can land, and only after its air time. Inside the channel it floats on the water; outside it lands on the bank and stays there until picked up.
        b.air=Math.max(0,b.air-dt);
        if(b.air<=0&&b.vel.y<=0){
          const c=riverCoords(b.pos);
          if(Math.abs(c.off)<=CHANNEL_HALF){
            if(b.pos.y<=restY){b.u=c.u;b.off=T.MathUtils.clamp(c.off,-MAX_OFFSET,MAX_OFFSET);b.state=FLOAT;b.vel.set(0,0,0);b.pos.y=restY;}
          }else{
            const floor=Math.max(groundY(b.pos.x,b.pos.z),waterY)+BALL_R;
            if(b.pos.y<=floor){b.state=LAND;b.vel.set(0,0,0);b.pos.y=floor;}
          }
        }
      }
    }

    holds.forEach((hold,h)=>{
      const hand=hands[h]||null,pinch=!!(hand?.pinch&&(hand.pos||hand.ray));
      markers[h].visible=!!hand?.pos&&!hand.ndc;
      if(hand?.pos)markers[h].position.copy(hand.pos);
      markers[h].material.color.set(pinch?0x7bd389:0xffffff);
      if(pinch){
        hold.openSince=-1;
        if(hold.ball){
          const b=hold.ball;
          handPoint(hold,hand,b.pos);
          // Only records new hand positions, since the hand updates on each detection rather than each frame.
          const tr=hold.track,last=tr[tr.length-1];
          if(!last||last.p.distanceToSquared(b.pos)>1e-10){
            tr.push({t:time,p:b.pos.clone()});
            while(tr.length>3)tr.shift();
          }
        }else if(hold.armed){
          // Keeps trying each frame while pinched, so moving the cursor onto a ball while pinched picks it up.
          const b=nearest(hand);
          if(b){attach(hold,hand,b);handPoint(hold,hand,b.pos);hold.armed=false;}
        }
      }else if(hold.ball){
        // A single open or missing detection (jitter, or a missed frame mid-flick) isn't a release. The ball stays at its last point until the hand has been open or missing for RELEASE_DELAY, then it is thrown.
        if(hold.openSince<0)hold.openSince=time;
        if(time-hold.openSince>=RELEASE_DELAY){throwBall(hold);hold.openSince=-1;}
      }else{
        hold.armed=true;
        hold.openSince=-1;
      }
    });

    balls.forEach((b,i)=>{m.makeTranslation(b.pos.x,b.pos.y,b.pos.z);mesh.setMatrixAt(i,m);});
    mesh.instanceMatrix.needsUpdate=true;
  }

  // Plain-text snapshot for the on-screen readout.
  function debug(){
    const counts=[0,0,0,0];
    for(const b of balls)counts[b.state]++;
    const lines=[`float ${counts[FLOAT]}  held ${counts[HELD]}  flying ${counts[FLYING]}  landed ${counts[LAND]}`];
    holds.forEach((hold,h)=>{
      const hand=dbg.hands[h];
      const kind=!hand?'none':hand.ndc?'webcam':'xr';
      const pinch=!hand?'-':hand.pinch?'pinch':'open';
      const open=hold.openSince<0?0:(dbg.time-hold.openSince).toFixed(2);
      lines.push(`hand${h}: ${kind} ${pinch} | held ${hold.ball?'y='+hold.ball.pos.y.toFixed(2):'no'} | open ${open}s | track ${hold.track.length}`);
    });
    const b=dbg.ball;
    lines.push(b?`last throw ${dbg.speed} m/s | ball ${['float','held','flying','land'][b.state]} y=${b.pos.y.toFixed(2)} vy=${b.vel.y.toFixed(2)} air=${b.air.toFixed(2)}`:'no throw yet');
    return lines.join('\n');
  }

  return {update,count,debug};
}
