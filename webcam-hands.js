import * as T from 'three';

const SEND_INTERVAL=200;
const HAND_HEIGHT=.3;
// Balls float with their centres just above the water, so rays are intersected at that height to land on the ball's footprint.
const BALL_CENTRE=.04;
const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0),ndc=new T.Vector2(),hit=new T.Vector3();

// Detection runs in hand-worker.js so the render loop never waits on it. Frames are sent when the worker is free, and results are read from the latest reply.
export async function startWebcamHands(video){
  const worker=new Worker(new URL('./hand-worker.js',import.meta.url));
  const session={video,worker,stream:null,hands:[],busy:false,lastSend:-Infinity};
  const ready=new Promise((resolve,reject)=>{
    worker.onmessage=({data})=>{
      if(data.type==='ready')resolve();
      else if(data.type==='error')reject(new Error(data.message));
      else if(data.type==='hands'){session.hands=data.hands;session.busy=false;}
    };
    worker.onerror=e=>reject(e);
  });
  worker.postMessage({type:'init'});
  try{
    session.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:640,height:480},audio:false});
    video.srcObject=session.stream;
    await video.play();
    await ready;
  }catch(e){
    worker.terminate();
    session.stream?.getTracks().forEach(t=>t.stop());
    throw e;
  }
  session.stop=()=>{
    worker.terminate();
    session.stream.getTracks().forEach(t=>t.stop());
    video.srcObject=null;
  };
  return session;
}

function pump(session,now){
  if(session.busy||session.video.readyState<2||now-session.lastSend<SEND_INTERVAL)return;
  session.busy=true;
  session.lastSend=now;
  createImageBitmap(session.video,{resizeWidth:320,resizeHeight:240})
    .then(bitmap=>session.worker.postMessage({type:'frame',bitmap,now},[bitmap]))
    .catch(()=>{session.busy=false;});
}

// Each detected hand is projected through the camera onto the water, so a hand over a ball on screen is over that ball in the scene. The preview is mirrored, so screen x is 1 - image x.
export function webcamHandSamples(session,camera,waterY,now){
  pump(session,now);
  camera.updateMatrixWorld();
  plane.constant=-(waterY+BALL_CENTRE);
  const height=waterY+HAND_HEIGHT;
  return session.hands.map(h=>{
    const n={x:1-2*h.x,y:1-2*h.y};
    ndc.set(n.x,n.y);
    ray.setFromCamera(ndc,camera);
    const pos=ray.ray.intersectPlane(plane,hit)?hit.clone():ray.ray.at(3,new T.Vector3());
    pos.y=height;
    return {pos,pinch:h.pinch,ndc:n,ray:ray.ray.clone()};
  });
}

