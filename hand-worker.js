const TASKS='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let landmarker;
const pinch=[];

self.onmessage=async({data})=>{
  if(data.type==='init'){
    try{
      const {FilesetResolver,HandLandmarker}=await import(TASKS+'/+esm');
      const fileset=await FilesetResolver.forVisionTasks(TASKS+'/wasm');
      landmarker=await HandLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numHands:1});
      self.postMessage({type:'ready'});
    }catch(e){self.postMessage({type:'error',message:String(e)});}
    return;
  }
  if(data.type==='frame'){
    const hands=[];
    try{
      const results=landmarker.detectForVideo(data.bitmap,data.now);
      (results.landmarks||[]).slice(0,1).forEach((lm,i)=>{
        const tip=lm[8],thumb=lm[4];
        const scale=Math.hypot(lm[0].x-lm[9].x,lm[0].y-lm[9].y)||1;
        const ratio=Math.hypot(tip.x-thumb.x,tip.y-thumb.y)/scale;
        const on=pinch[i]?ratio<.5:ratio<.35;
        pinch[i]=on;
        hands.push({x:tip.x,y:tip.y,pinch:on});
      });
      pinch.length=hands.length;
    }finally{
      data.bitmap.close();
    }
    self.postMessage({type:'hands',hands});
  }
};
