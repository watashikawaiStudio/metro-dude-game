import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createUrban} from '../src/urban.js';
const bytes=fs.readFileSync(new URL('../urbanai/urban.wasm',import.meta.url));
const city=JSON.parse(fs.readFileSync(new URL('../urbanai/configs/city_california.json',import.meta.url)));
function simulate(){
  const people=Array.from({length:50},(_,i)=>({resident:true,role:'civilian',x:i-25,z:73,yaw:i}));
  const police={resident:true,role:'cop',x:0,z:73};
  people.push(police);
  const reports=[];
  const core=createUrban(bytes,city,people,(n,h)=>reports.push([n.urban.name,h.playerCaused]));
  const p={x:0,z:73},goals=new Set();
  for(let k=0;k<80;k++){
    if(k===20)core.incident(0,73,35,true);
    core.update(.25,p);
    for(const n of people)if(n.urban)goals.add(n.urban.goal);
  }
  assert.equal(core.stats.count,50);
  assert.equal(police.urban,undefined);
  assert.ok(core.stats.decisions>0);
  assert.ok(goals.size>3&&goals.has('escape')&&goals.has('report'));
  assert.equal(reports.length,1);
  assert.ok(reports[0][0]&&reports[0][1]);
  return {goals:[...goals],reports,stats:core.stats};
}
test('UrbanAI WASM reacts deterministically and finishes one report per incident',()=>assert.deepEqual(simulate(),simulate()));
test('Agent slots follow resident replacements and ignore dead witnesses',()=>{
  const old={resident:true,role:'civilian',x:4,z:9};
  const people=[old],p={x:4,z:9};
  const core=createUrban(bytes,city,people);
  core.update(.25,p);
  assert.ok(old.urban);
  core.incident(4,9,30,true);
  old.dead=true;
  const replacement={resident:true,role:'civilian',x:480,z:-210};
  people.push(replacement);
  for(let i=0;i<45;i++)core.update(.25,p);
  assert.equal(old.urban,null);
  assert.ok(replacement.urban);
  assert.equal(core.stats.reportCount,0);
});
