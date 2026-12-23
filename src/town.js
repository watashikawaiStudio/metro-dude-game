import * as T from 'three';
import {getTerrainHeight as ground} from './terrain.js';

export function finishTown(box,geo,solid,sign,ramps,palm){
  function deck(mat,x,z,w,d,y){
    box(mat,x,y-.12,z,w,.24,d,.24);
    ramps.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,y0:y,y1:y,dir:'flat'});
  }
  function mass(mat,x,z,w,d,h,y){
    box(mat,x,y+h/2,z,w,h,d,.085);
    solid(x,z,w,d,y+h,y);
    return y+h;
  }
  // Blocks have service access behind each shop and a pedestrian frontage.
  const names=['PACIFIC','LARK','MESA','COAST','CEDAR','ORBIT','BAY','SUN'];
  for(const [i,x] of [-896,-835,-745,-684].entries()){
    for(const [j,z] of [-305,-255].entries()){
      const y=ground(x,z),id=i+4*j,dir=j?1:-1;
      const w=36+i*2,d=24;
      const roof=mass(['redBrick','stuccoWarm','limestoneTrim','stuccoCoral'][i],x,z,w,d,5,y);
      const face=z+dir*12;
      for(let k=-3;k<=3;k++){
        box('storeGlass',x+k*4.7,y+2,face,4.36,3.75,.14);
        box('white',x+k*4.7,y+2,face+dir*.09,.08,3.75,.08);
      }
      box(['dinerRed','roofGray','stuccoMint','terracotta'][i],x,y+3.9,face+dir*1.1,w+1,.28,2.4);
      sign(names[id],j?'CAFE  /  MARKET':'PACIFIC EXCHANGE','#163746','#ffffff',x,y+4.68,face+dir*.2,10,1.4,j?0:Math.PI);
      box('white',x,roof,z,w+1,.34,d+1);
      if(j){
        box('roofGray',x+6,roof+.84,z,5,1.6,4);
        for(let k=0;k<3;k++)box('darkMetal',x+4+k*2,roof+1.68,z,1.5,.12,2);
      }else{
        let top=roof;
        for(let k=0;k<2+i%3;k++){
          const tw=w-4-k*5,tx=x+(i%2?1:-1)*k*2;
          top=mass(['glassTower','coastalCondo','coralDeco','glassTower'][i],tx,z,tw,21-k*2,8+i*2,top);
          box('white',tx,top,z,tw+1,.44,22-k*2);
        }
        mass('roofGray',x,z,9,9,3,top);
      }
      const edge=face+dir*4;
      palm(x-17,edge,.88);
      box('wood',x+9,y+.61,edge,3,.18,.72);
      for(const k of [-1,1])box('darkMetal',x+9+k,y+.32,edge,.16,.64,.62);
      box('wood',x+9,y+1.02,edge-dir*.32,3,.74,.12);
      mass('darkMetal',x+14,edge,1,1,1.18,y);
      box('brushedSteel',x+14,y+1.17,edge,1.08,.12,1.08);
    }
  }
  // Home kitchen, desk, reading lamps and shaded entry.
  mass('wood',-94,38,5.6,1.5,1.15,2.8);
  box('marble',-94,4,38,5.8,.15,1.7);
  for(let k=0;k<4;k++){
    box('stuccoSand',-96+k*1.35,5.47,37.5,1.28,1.4,.72);
    box('darkMetal',-96+k*1.35,5.06,37.9,.44,.06,.1);
  }
  mass('brushedSteel',-98,38,1.6,1.6,2.56,2.8);
  mass('wood',-111,49,3.6,1.3,.92,2.8);
  box('darkMetal',-111,4.36,49,1.95,1.3,.18);
  box('storeGlass',-111,4.4,49.1,1.84,1.1,.08);
  box('roofGray',-110.9,3.76,49.44,1.22,.08,.38);
  for(const x of [-112,-92]){
    mass('limestoneTrim',x,58,.42,.42,3.6,2.7);
    geo('lampGlow',new T.SphereGeometry(.26,8,6),x,5.6,58.26);
  }
  for(let i=0;i<16;i++)box('wood',-112.5+i*1.4,6.38,57,.22,.26,3.6);
  box('wood',-102,6.21,58,21,.22,.3);
  // Harbor freight yard and waterfront promenade
  deck('asphalt',383,90,132,42,2.69);
  for(let i=0;i<3;i++){
    const x=338+45*i;
    mass('brushedSteel',x,83,36,24,9,2.69);
    box('roofGray',x,11.8,83,37,.42,25);
    for(let k=-1;k<=1;k++){
      box('darkMetal',x+k*11,5.6,95,8,5.8,.3);
      box('storeGlass',x+k*11,9.8,95,9,1.7,.3);
      box('bunGold',x+k*11,2.71,102,.16,.05,12);
    }
  }
  deck('sidewalk',390,133,178,7,2.75);
  for(let i=0;i<8;i++){
    const x=319+i*21;
    for(let j=0;j<=i%3;j++){
      mass(['dinerRed','stuccoMint','roofGray','bunGold'][(i+j)%4],x,146,13,4,3,2.6+3*j);
      for(let k=-5;k<=5;k++)box('brushedSteel',x+k,4.1+3*j,144,.09,2.8,.1);
    }
  }
  for(const x of [327,445]){
    for(const dx of [-7,7])for(const z of [139,153])mass('bunGold',x+dx,z,1.1,1.1,20,2.6);
    box('bunGold',x,22.6,146,16,1.6,16);
    box('bunGold',x,24,157,2.6,2,48);
    box('storeGlass',x+3,24.8,153,3.5,3.2,4);
    box('darkMetal',x,18,176,.12,10,.12);
    box('hazard',x,13,176,4,.65,1);
  }
  deck('sidewalk',388,155,168,5,2.78);
  box('limestoneTrim',388,-.64,157,168,6.4,1.6);
  solid(388,157,168,1.6,2.56,-6);
  for(let x=312;x<469;x+=10){
    box('darkMetal',x,3.04,156,.6,.58,.6);
    box('bunGold',x,3.39,156,1.1,.16,.78);
    box('darkMetal',x,.64,158,.95,3.4,.58);
  }
  // Moored coastal freighter, with separate hull, wheelhouse and cargo.
  box('darkMetal',387,.6,173,74,4.4,15);
  box('dinerRed',387,.12,173.1,74.25,.68,15.2);
  solid(387,173,74,15,2.8,-3);
  mass('white',363,173,12,11,6,2.8);
  mass('storeGlass',363,173,14,12,2.5,8.8);
  box('white',363,11.5,173,15,.44,13);
  box('brushedSteel',363,15,173,.29,7,.29);
  box('white',363,18.54,173,4,.18,.4);
  for(let k=0;k<4;k++)for(let j=0;j<3;j++){
    mass(['stuccoMint','roofGray','dinerRed'][(j+k)%3],377+12*k,169+j*4,11.7,3.8,3,2.8);
  }
  // Walkable finger piers leave the central boat delivery lane clear.
  for(const x of [215,249]){
    deck('wood',x,185,3.4,28,1.45);
    for(const z of [175,185,197]){
      geo('trunk',new T.CylinderGeometry(.26,.33,9,8),x-1.4,-2.6,z);
      box('white',x-1.4,1.97,z,.55,.14,.55);
      geo('dinerRed',new T.TorusGeometry(.5,.13,6,14),x-1.4,1.34,z+.35);
    }
  }
}
