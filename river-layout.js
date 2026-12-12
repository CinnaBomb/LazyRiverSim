import * as T from 'three';

// Shared by the sim (main.js) and the dev map viewer (tools/map.html).
export const riverPoints=[[0,0,32],[28,0,24],[40,0,0],[23,0,-28],[-5,0,-35],[-35,0,-22],[-40,0,8],[-22,0,30]];
export const resortZones=[{u:.13,side:1,length:22,depth:9},{u:.51,side:-1,length:22,depth:9},{u:.82,side:1,length:16,depth:9}];
export const amenityZones=[{u:.20,side:1,length:13},{u:.60,side:-1,length:15},{u:.90,side:1,length:11}];
export const bridgeU=.38;
// Minimum centre-to-edge distance for solid scenery, before adding an object's own radius.
export const clearance=4.35;
// Radii (m) of the parallax tree-line cylinders and the canopy ring, all centred on the origin.
export const treeLayerRadii={tall:190,medium:150,small:118};
export const canopyRingRadii={inner:96,outer:320};

export function createRiverCurve(){
 const path=new T.CatmullRomCurve3(riverPoints.map(p=>new T.Vector3(...p)),true,'centripetal');
 path.arcLengthDivisions=1600;
 return path;
}

export function inResortZone(u,o,length){
 return [...resortZones,...amenityZones].some(z=>Math.abs((((u-z.u)+1.5)%1)-.5)*length<z.length/2+2&&o*z.side>4.8&&o*z.side<16);
}
