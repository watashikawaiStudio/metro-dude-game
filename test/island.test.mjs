import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getTerrainHeight as h,WORLD_HALF,GRID_STEP,LANDMARKS,ROAD_SEGMENTS} from '../src/terrain.js';
test('4 km footprint has continuous ocean margins and connected drivable destinations',()=>{
  assert.equal(WORLD_HALF*2,4000);
  for(let i=-WORLD_HALF;i<=WORLD_HALF;i+=GRID_STEP)
    for(const edge of [-WORLD_HALF,WORLD_HALF])assert.ok(h(edge,i)<0&&h(i,edge)<0);
  const reached=new Set(['34,18']);
  for(let n=0;n<ROAD_SEGMENTS.length;n++){
    const before=reached.size;
    for(const {ax,az,bx,bz} of ROAD_SEGMENTS){
      const a=[ax,az].join(),b=[bx,bz].join();
      if(reached.has(a)||reached.has(b))reached.add(a).add(b);
    }
    if(before===reached.size)break;
  }
  for(const key of ['cape','airfield','farms','laguna','point']){
    const {x,z}=LANDMARKS[key];
    assert.ok(h(x,z)>1&&[...reached].some(pair=>{
      const [a,b]=pair.split(',');return Math.hypot(x-a,z-b)<12;
    }),key);
  }
});
test('Marina channel leads to the open Pacific',()=>{
  for(let z=182;z<=1180;z+=2)assert.ok(h(235+45*Math.sin(Math.max(0,z-350)/139),z)<-.3,String(z));
  for(let z=1160;z<=2000;z+=2)assert.ok(h(-520,z)<-.3,String(z));
  for(let x=235;x<=450;x+=2)assert.ok(h(x,334)<-.3,String(x));
});

test('Warehouse promenade and cargo berth meet the channel',()=>{
  for(let x=315;x<465;x+=5){
    assert.ok(h(x,152)>2);
    for(let z=165;z<=330;z+=5)assert.ok(h(x,z)<0);
  }
  for(const k of ['plaza','wharf'])assert.ok(h(LANDMARKS[k].x,LANDMARKS[k].z)>2);
});

test('Big Echo mountain, lake and harbor follow the district layout',()=>{
  assert.ok(Math.abs(h(-280,-1510)-612)<1);
  assert.ok(h(-1134,538)<0);
  for(let x=-520;x<=285;x+=3)assert.ok(h(x,1160)<-.3);
  for(const k of ['east','port','crest','works','beachWest','lake'])assert.ok(h(LANDMARKS[k].x,LANDMARKS[k].z)>1);
});
