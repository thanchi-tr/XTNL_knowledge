import {mkdirSync} from "node:fs"; mkdirSync("fin",{recursive:true});
import {writeFileSync} from "node:fs"; import {LOOKS,PRIZES,MEDALS,ANGLES,box} from "./looks.mjs";
const ks=Object.keys(LOOKS); const J=[];
for(const k of ks) ANGLES.forEach((a,i)=>J.push(box(k,a,{size:[640,640],spp:1000,out:`${k}-${String(i).padStart(2,"0")}.png`})));
for(const [k,p] of Object.entries({...PRIZES,...Object.fromEntries(Object.entries(MEDALS).map(([k,v])=>["medal-"+k,v]))})) J.push({...p,spp:2400,out:`p-${k}.png`});
writeFileSync("fin.json",JSON.stringify(J)); console.log(J.length);
