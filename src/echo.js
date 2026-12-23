import * as T from 'three';
import {getTerrainHeight as h,isOnRoad} from './terrain.js';

// Batch repeating architectural components by neighbourhood to keep draw calls local.
export function echo(scene,solid,sign,ramps,footprints){
 const tiles=new Map(),cube=new T.BoxGeometry(),dummy=new T.Object3D(),color=new T.Color();
 const material=new T.MeshStandardMaterial({roughness:.84});
 const glass=0x344c58,cream=0xffe8c9,iron=0x41474b,stone=0xb9aa98,tile=0xb95533,teal=0x337878;
 function b(c,x,y,z,w,d,l,rx=0,rz=0){
   const key=Math.floor(x/190)+','+Math.floor(z/190);
   if(!tiles.has(key))tiles.set(key,[]);
   tiles.get(key).push([c,x,y,z,w,d,l,rx,rz]);
 }
 function body(c,x,z,w,d,height){
   const y=h(x,z);
   b(c,x,y+height/2-.3,z,w,height+.6,d);
   solid(x,z,w,d,y+height);
   footprints.push({x,z,w,h:d,col:'#e0c9ab',tag:''});
   return y+height;
 }
 function roof(x,y,z,w,d,c){
   const a=.32;
   for(const s of [-1,1]){
     b(c,x,y+d*.08,z+s*d*.25,w+1,.34,d*.53+.7,a*s);
     b(cream,x,y-.1,z+s*(d/2+.18),w+.8,.28,.16);
   }
   for(let i=0;i<5;i++)b(cream,x,y+.22+i*d*.03,z,w,d*.038,d*(.91-.19*i));
   b(c,x,y+d*.16,z,w+1,.42,.52);
 }
 function lamp(x,y,z){
   b(iron,x,y,z,.36,.7,.28);b(0xffce77,x,y,z+.14,.27,.47,.2);
 }
 function hvac(x,y,z){
   b(stone,x,y+.74,z,3.1,1.48,2.6);
   for(let i=0;i<6;i++)b(iron,x,y+.2+i*.2,z+1.32,2.7,.11,.09);
   b(iron,x+2,y+.18,z,1.1,.35,.4);
 }
 const palette=[0xe9ccab,0xefe0c7,0xb6c4ab,0xd5bfa3,0xe4af8e];
 let serial=0;
 function home(x,z,s){
   if(isOnRoad(x,z,15)||h(x,z)<2||Math.abs(h(x-9,z)-h(x+9,z))>.35||Math.abs(h(x,z-10)-h(x,z+10))>.35)return;
   const i=++serial,k=(i*7+Math.floor(x/20))&3,y=h(x,z),w=15+i%4;
   const wall=palette[i%5],top=body(wall,x,z,w,14,k===0||k===2?3.8:7.1),f=z+s*7;
   if(k!==3)roof(x,top,z,w,14,k===0?0x625b56:tile);
   else {b(iron,x,top,z,w+.8,.35,14.6);hvac(x-4,top,z);}
   if(k===1||k===2)b(wall,x+4,top+1.4,z,1.2,3.6,1.3);
   for(let n=0;n<(k%2?2:1);n++)for(const dx of [-4.8,4.8]){
     const yy=y+1.85+n*3.25;
     b(cream,x+dx,yy,f,3.94,2,.24);
     b(glass,x+dx,yy,f+s*.14,3.55,1.72,.12);
     b(cream,x+dx,yy,f+s*.24,.08,1.75,.06);
     for(const a of [-1,1])b(k===1?teal:iron,x+dx+a*2.1,yy,f+s*.17,.46,1.94,.14);
   }
   b(iron,x,y+1.38,f,1.8,2.74,.24);
   lamp(x+1.3,y+2.4,f+s*.28);
   if(k<2){
     const gx=x+4.9;
     const g=body(wall,gx,f+s*2.6,7,5.2,3.27);
     roof(gx,g,f+s*2.6,7,5.2,k?tile:iron);
     b(stone,gx,y+1.4,f+s*5.25,5.9,2.8,.12);
     for(let j=0;j<4;j++)b(glass,gx-2.1+j*1.4,y+2.42,f+s*5.34,1.18,.38,.09);
     for(let j=1;j<4;j++)b(cream,gx,y+.56*j,f+s*5.35,5.9,.065,.08);
     b(stone,gx,y+.025,f+s*8.5,6,.05,6.5);
   }else{
     const level=y+(k===3?3.4:.48);
     b(stone,x,level,f+s*1.3,w,.25,2.6);
     for(let j=-7;j<=7;j++)b(iron,x+j,level+.59,f+s*2.5,.075,1.18,.08);
     b(iron,x,level+1.16,f+s*2.5,14.3,.09,.1);
     for(let j=0;j<4;j++)b(cream,x-6+j*4,y+1.8,f+s*2.36,.19,3.6,.19);
     if(k===3){
       b(teal,x,y+4.75,f,1.8,2.7,.2);
       for(let j=0;j<15;j++)b(stone,x-6+j*.42,y+.22*(j+1),f+s*3.5,.46,.23,1.9);
       b(iron,x-3,y+2.8,f+s*4.4,7.2,.1,.1,0,.48);
     }
   }
 }
 for(const [a,end,streets] of [[-1398,-536,[-80,80,260,420,780]],[651,1149,[0,160,320,460]],[650,1010,[600,780,940]],[-519,52,[420,780,960]]]){
   for(const street of streets)for(const s of [-1,1])for(let x=a+25;x<end-12;x+=25){
     if(x<-1000&&street===780||x<-1000&&street===420&&x>-1240)continue;
     if(x>-520&&x<0&&street===420&&s===1)continue;
     home(x,street-24*s,s);
   }
 }
 // Retail strip, two-storey motor inns and covered service stations.
 for(const [i,x] of [714,833,957,1074,-1298,-1120].entries()){
   const z=i<4?-244:-287,y=h(x,z),f=z+12;
   const motel=i===1||i===4,gas=i===2||i===5;
   const top=body(i===3?0xa75742:cream,x,z,54,24,motel?7.6:5.8);
   if(motel)roof(x,top,z,54,24,iron);
   else {b(stone,x,top,z,55,.45,25);hvac(x+14,top,z);hvac(x-7,top,z);}
   for(let n=0;n<(motel?2:1);n++)for(let j=0;j<6;j++){
     const px=x-22.5+j*9,py=y+n*3.65;
     b(glass,px,py+1.67,f,7.9,3.1,.24);
     b(iron,px-2.5,py+1.55,f+.18,1.93,3.1,.18);
     for(const k of [-1,1,3])b(stone,px+k,py+1.7,f+.18,.1,3,.14);
     lamp(px+4.1,py+2.85,f+.24);
     if(!motel&&!gas)b([0x963e35,0x485d49,0xcfa875,0x395678][j%4],px,py+3.7,f+1,8.1,.22,2.5,.37);
   }
   if(motel){
     b(stone,x,y+3.6,f+1.42,55,.3,3);
     for(let k=-26;k<27;k++)b(iron,x+k,y+4.2,f+2.9,.07,1.14,.08);
     b(iron,x,y+4.77,f+2.9,54,.1,.12);
     for(let j=0;j<17;j++)b(stone,x-25+j*.44,y+.21*(j+1),f+4,.46,.22,2);
     b(iron,x-21.5,y+2.91,f+5,8,.13,.11,0,.45);
   }
   if(gas){
     b(0x345c86,x,y+5.8,f+15,38,1.1,14);
     b(cream,x,y+6.44,f+15,38.4,.23,14.4);
     for(const off of [-13,0,13]){
       body(stone,x+off,f+14,1,1,5.5);
       body(iron,x+off,f+16,2,1.4,2.6);
       b(cream,x+off,y+1.83,f+16.72,1.6,.96,.12);
       for(const a of [-1,1])b(0xf2b435,x+off+1.5*a,y+.67,f+16,.19,1.34,.19);
     }
   }
   const title=['CALIFORNIA SUN','EL CAMINO','PACIFIC AUTO','MISSION VALLEY','NORTH COVE','COAST SERVICE'][i];
   sign(title,motel?'MOTOR INN  •  VACANCY':gas?'FUEL  •  SERVICE':'MARKET  •  HARDWARE','#144656','#ffca76',x,y+(motel?8:5),f+.38,18,2.25);
 }
 // South harbor, slips and freight terminal.
 for(let i=0;i<6;i++){
   const x=-687+i*109;
   body(i%2?stone:cream,x,1022,74,45,11);
   if(i%2)roof(x,13.6,1022,74,45,iron);else hvac(x,13.6,1022);
   for(let k=-2;k<=2;k++){
     b(iron,x+k*13,6.5,1044.6,10,7.8,.4);
     for(let j=1;j<8;j++)b(stone,x+k*13,3+j*.9,1044.86,9,.75,.18);
   }
   sign(i%2?'PACIFIC COAST':'GOLDEN STATE','LOGISTICS  •  PIER 0'+(i+1),'#192f42','#ffda88',x,12,1045,19,2.6);
   b(stone,x,1.77,1185,12,1.6,148);
   ramps.push({x0:x-6,x1:x+6,z0:1111,z1:1259,y0:2.57,y1:2.57,dir:'flat'});
   for(let j=0;j<6;j++){
     const z=1140+j*20;
     b(iron,x,0,z,2,6,2);
     for(const a of [-1,1]){
       b(cream,x+a*16,.51,z,15,1.8,5);
       b(glass,x+a*16,2,z,6,1.6,4);
       b(cream,x+a*16,3,z,7,.27,4.5);
       b(iron,x+a*12,6,z,.12,12,.12);
       solid(x+a*16,z,15,5,3,-1);
     }
   }
 }
 for(let i=0;i<8;i++){
   const x=674+i%4*117,z=1190+Math.floor(i/4)*105;
   body(stone,x,z,78,58,14);
   for(let k=-2;k<=2;k++)b(iron,x+k*14,7,z-29,10,9,.4);
   hvac(x,16.6,z);
 }
 // Valley crop rows, west-coast pier, light station and ridge beacons.
 for(let x=675;x<1380;x+=120)for(const z of [-1200,-782,-515]){
   if(isOnRoad(x,z,49)||h(x,z)<4)continue;
   for(let k=-10;k<=10;k++)b([0x869341,0xb9934d,0x51763a][Math.abs(x+z)%3],x+k*4,h(x+k*4,z)+.25,z,3.4,.53,142);
 }
 b(0x936542,-1700,2.1,32,309,1,8);
 ramps.push({x0:-1854,x1:-1546,z0:28,z1:36,y0:2.6,y1:2.6,dir:'flat'});
 for(let x=-1850;x<-1550;x+=12)for(const s of [-3,3])b(iron,x,-2,32+s,.6,9,.6);
 for(const [x,z] of [[-280,-1510],[-954,-1440],[390,-1500],[-790,1770]]){
   const y=h(x,z);
   b(stone,x,y-4.5,z,8.2,10,8.2);
   for(let j=0;j<8;j++)b(j%2?cream:0xbd4532,x,y+3+j*6,z,7-j*.6,6,7-j*.6);
   b(iron,x,y+48,z,8,.7,8);b(0xffbf58,x,y+50,z,3,4,3);
 }
 for(const list of tiles.values()){
   const mesh=new T.InstancedMesh(cube,material,list.length);
   list.forEach(([c,x,y,z,w,d,l,rx,rz],i)=>{
     dummy.position.set(x,y,z);dummy.scale.set(w,d,l);dummy.rotation.set(rx,0,rz);dummy.updateMatrix();
     mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(c));
   });
   mesh.computeBoundingSphere();scene.add(mesh);
 }
}
