import * as THREE from 'three';
import {getTerrainHeight as ground,isOnRoad} from './terrain.js';

export function buildDistricts({addBox:box,addGeo:geo,addCollider:solid,addTerracottaRoof:hip,buildingMinimap,mats,addPalm}){
  let seed=291;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function block(mat,x,z,w,d,h){
    const y=ground(x,z);
    box(mat,x,y+h/2-.25,z,w,h+.5,d);
    solid(x,z,w,d,y+h);
    buildingMinimap.push({x,z,w,h:d,col:'#f1d2a0',tag:''});
    return y+h;
  }
  function gable(mat,x,y,z,w,d,rise){
    const shape=new THREE.Shape();
    shape.moveTo(-w/2,0);shape.lineTo(0,rise);shape.lineTo(w/2,0);shape.closePath();
    geo(mat,new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false}),x,y,z-d/2);
    const slope=Math.atan2(rise,w/2);
    for(const side of [-1,1])
      geo(mat==='dinerRed'?'roofGray':'terracotta',new THREE.BoxGeometry(Math.hypot(w/2,rise)+.9,.22,d+1),x+side*w/4,y+rise/2,z,0,0,-side*slope);
  }
  function villa(x,z,dir,street){
    const w=15+random()*6,d=12+random()*4,h=random()<.38?(x%3<1?10.5:7):4;
    const mat=['stuccoWarm','stuccoSand','stuccoMint','stuccoCoral'][Math.floor(random()*4)];
    const top=block(mat,x,z,w,d,h),base=top-h,face=z+dir*d/2;
    if(random()<.55) hip(x,top,z,w+1,d+1,2+random());
    else gable(mat,x,top,z,w,d,3);
    const side=random()<.5?1:-1,gx=x+side*(w/2-3.6);
    const depth=4+random()*3;
    const gy=block(mat,gx,face+dir*depth/2,7.2,depth,3.5);
    gable(mat,gx,gy,face+dir*depth/2,7.2,depth,1.5);
    box('limestoneTrim',gx,base+1.4,face+dir*depth,5.9,2.8,.19);
    for(let i=1;i<5;i++)box('roofGray',gx,base+i*.55,face+dir*(depth+.11),5.85,.04,.04);
    const curb=street-dir*5.5;
    for(const [px,pz,width] of [[gx,face+dir*depth,6.2],[x,face,1.6]]){
      box('sidewalk',px,base+.018,(pz+curb)/2,width,.036,Math.abs(pz-curb),.2);
    }
    for(const dx of [-4.7,.7])box('limestoneTrim',x+dx*side,base+1.48,face+dir*1.92,.24,3,.24);
    box('foliageBush',x-side*6,base+.43,face+dir*2.6,5,.86,1.3);
    box('wood',x,base+1.35,face,1.7,2.7,.2);
    box('terracotta',x-side*2,base+3,face+dir,6,.22,2.3);
    for(let level=0;level<h-1;level+=3.6){
      for(const s of [-1,1]){
        if(level||s!==side){
          const wx=x+s*w*.3,wy=base+level+1.9;
          box('limestoneTrim',wx,wy,face,3.8,2.1,.24);
          box('storeGlass',wx,wy,face+dir*.14,3.4,1.7,.1);
          box('white',wx,wy,face+dir*.21,.1,1.7,.09);
          box('white',wx,wy-.9,face+dir*.21,3.85,.16,.43);
        }
        box('storeGlass',x+s*w/2,base+level+1.9,z,.15,1.7,4);
        box('storeGlass',x+s*w*.28,base+level+1.9,z-dir*d/2,3.8,1.7,.19);
      }
    }
    if(random()<.6)addPalm(x-side*10,face+dir*6,.9+random()*.55,true);
  }
  for(const [xs,zs] of [[[-1450,-1310,-1150],[-700,-580]],[[1040,1192,1340],[600,740,880]]]){
    for(let i=1;i<xs.length;i++)for(const street of zs)for(const dir of [-1,1]){
      const cut=street===600&&dir===-1&&i===2;
      const count=cut?3:4;
      for(let j=0;j<count;j++){
        const x=xs[i-1]+24+j*(xs[i]-xs[i-1]-(cut?90:48))/(count-1);
        villa(x,street+dir*(29+random()*5),-dir,street);
      }
    }
  }
  // A small general aviation strip, apron, hangars and glazed control cab.
  const y=ground(1530,0);
  box('asphalt',1530,y+.025,0,44,.05,740);
  for(let z=-340;z<=340;z+=22)box('white',1530,y+.07,z,.5,.02,12);
  for(const z of [-350,350])for(let i=-6;i<=6;i++)box('white',1530+i*2,y+.07,z,1,.02,14);
  box('asphalt',1450,y+.02,0,116,.04,430);
  for(const z of [-160,-70,70,160]){
    const top=block('brushedSteel',1424,z,52,48,11);
    gable('brushedSteel',1424,top,z,52,48,5);
    box('roofGray',1450,y+5,z,.18,10,40);
    box('storeGlass',1450.1,y+7,z,.2,1.5,40);
  }
  const tower=block('white',1414,0,10,10,26);
  box('storeGlass',1414,tower+2,0,17,4,17);
  box('roofGray',1414,tower+4.25,0,18,.5,18);
  box('dinerRed',1414,tower+7,0,.4,6,.4);
  // Produce farms with alternating irrigated rows and packing barns.
  for(const [i,color] of [0x657531,0xa4a946,0x437440,0x947049].entries())
    mats['crop'+i]=new THREE.MeshStandardMaterial({color});
  for(const [i,x] of [770,1020].entries()){
    const top=block('dinerRed',x,-1055,30,39,7);
    gable('dinerRed',x,top,-1055,30,39,6);
    box('wood',x,top-4,-1074.6,10,6,.2);
    for(const sx of [x+27,x+39]){
      geo('brushedSteel',new THREE.CylinderGeometry(5,5,17,14),sx,top+1.5,-1055);
      geo('roofGray',new THREE.ConeGeometry(5.3,4,14),sx,top+12,-1055);
      solid(sx,-1055,10,10,top+10);
    }
    for(let j=0;j<4;j++)for(let k=0;k<13;k++){
      const xx=x-94+j*49+k*3.5;
      box('crop'+(j+i)%4,xx,ground(xx,-968)+.19,-968,2.55,.42,106);
    }
  }
}
