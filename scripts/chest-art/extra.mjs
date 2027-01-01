import {writeFileSync,mkdirSync} from "node:fs"; import {O,R} from "./shapes.mjs"; import {STONES,WOODS,TOPIC_LOOK} from "./woods.mjs"; import {MEDALS} from "./looks.mjs";
mkdirSync("ex",{recursive:true}); const RING=O(12,12,11.2)+O(12,12,9.5);
const T=[]; T.push(...(await import("./objects.mjs")).TOPICS); const SIGN={home:"iron",path:"compass",strength:"kettlebell",writing:"nib"}; const pc=(t,p)=>T.find(x=>x.id===t).pieces.find(x=>x.id===p).path;
const heart="M12 21C5 15.6 2.2 12.2 2.2 8.2A5.2 5.2 0 0 1 12 5.7 5.2 5.2 0 0 1 21.8 8.2C21.8 12.2 19 15.6 12 21z";
const pin="M12 1.8a7.6 7.6 0 0 0-7.6 7.6C4.4 15 12 22.4 12 22.4S19.6 15 19.6 9.4A7.6 7.6 0 0 0 12 1.8z"+O(12,9.4,2.9);
const q1="M10.4 5.2C5.6 6.6 2.6 10 2.6 14.6a4 4 0 1 0 5-3.9c.2-1.700 1.400-3 3.600-4z", quote=q1+"M21.200 5.200C16.400 6.600 13.400 10 13.400 14.600a4 4 0 1 0 5-3.900c.2-1.700 1.400-3 3.600-4z";
const leaf="M20.6 3.4C10 3 3.600 8 3.600 14.600c0 1.700.4 3 1.100 4.100L2.600 20.800l1.500 1.500 2.300-2.200c1 .5 2.200.8 3.500.8C17 20.900 21.200 14 20.600 3.400zM16.400 7.800 8.200 16.200 7.100 15 15.200 6.800z";
const petal=(n,r,s)=>Array.from({length:n},(_,i)=>{const a=i*2*Math.PI/n-Math.PI/2;return [O(12,12,s),1,Math.cos(a)*r,Math.sin(a)*r]});
const poly=(pts)=>"M"+pts.map(p=>p.map(v=>v.toFixed(2)).join(" ")).join("L")+"z";
const bar=(x,y,a,l,w)=>{const c=Math.cos(a),s=Math.sin(a);return poly([[x-s*w,y+c*w],[x+c*l-s*w,y+s*l+c*w],[x+c*l+s*w,y+s*l-c*w],[x+s*w,y-c*w]])};
const rays=Array.from({length:8},(_,i)=>[bar(12+Math.cos(i*Math.PI/4)*7.200,12+Math.sin(i*Math.PI/4)*7.200,i*Math.PI/4,3.300,1.15)]);
const M={
 days:[[R(2.6,4.4,18.8,17,2.4)],[R(5.2,10.2,13.6,8.400,.8),1,0,0,1],[R(6.6,1.8,2.6,4.6,1.2)],[R(14.8,1.8,2.6,4.600,1.2)],[O(12,14.4,2.7)]],
 practice:[[ "M5 2h14v3.200h-1.500c0 3.600-2 5.400-3.700 6.800C15.500 13.400 17.500 15.200 17.500 18.800H19V22H5v-3.200h1.500c0-3.600 2-5.400 3.700-6.800C8.500 10.600 6.500 8.800 6.500 5.200H5zM9.300 5.600c.3 1.800 1.400 2.900 2.700 3.900 1.300-1 2.400-2.100 2.700-3.900z"]],
 steps:[["M1.800 21.600 9.200 9.200 12.600 14.400 14.800 11.200 22.200 21.600z"],["M8.300 1.800h1.900v6.400h-1.900z"],["M10.200 1.800 17.600 4.400 10.200 7z"]],
 moves:[[pc("running","shoe"),1]],
 cards:[[ "M8.600 1.900 20.800 4.600a1.500 1.500 0 0 1 1.100 1.800L19 19.300l-2.200-.5L19.300 7.400 8.400 5z"],[R(2.4,6.6,13.200,15.600,1.8)],[bar(5.200,11.6,0,7.600,.85),1,0,0,1],[bar(5.200,15.600,0,5.200,.85),1,0,0,1]],
 places:[[pin]], quotes:[[quote]], checks:[[heart]],
};
const S=.60; const inCoin=(a)=>[[RING],...a.map(([p,k=1,x=0,y=0,c])=>[p,k*S,x*S,y*S,c])];
const cam={cam:[0,.10,9.5],zoom:8.4,ex:1.05,vb:24};
const J=[]; const mt=Object.fromEntries(Object.entries(MEDALS).map(([k,v])=>[k,v.cMetal]));
for(const [k,p] of Object.entries(M)) for(const m of ["bronze","silver","gold"]) J.push({...cam,path:inCoin(p),cMetal:mt[m],pat:4,rMetal:.16,turn:.36,spp:700,size:[400,400],out:`mark-${k}-${m}.png`});
const G=[1.,.74,.34];
const MON=[["garnet",[[O(12,12,5.4)],...rays]],["amethyst",[[ "M4.200 9.600a7.800 7.800 0 0 1 15.600 0z"],["M5.200 10.900h13.600L12 22.600z"]]],["larimar",[["M1.600 15.500c3.400 0 3.600-9.700 11.200-9.700 4.800 0 8.200 2.900 9.600 6.200-2.700-1.500-5.600-1.300-6.700.5-.9 1.600 0 3 1.900 3h4.800v3.700H1.600z"],[R(1.6,20.4,20.8,1.9,.9)]]],["marble",[["M12 2.200C6 2.200 1.800 6.600 1.600 12.600c1.700-1.700 4.300-1.700 5.600.2 1.300-1.900 3.500-1.900 4.800 0 1.300-1.900 3.500-1.900 4.800 0 1.300-1.900 3.900-1.900 5.600-.2C22.200 6.600 18 2.200 12 2.200z"],["M11 13.600h2v5.200a3.200 3.200 0 0 1-6.300.7l1.900-.5c.3 1.200 2.400 1 2.400-.4z"]]],["jade",[[leaf]]],["rosequartz",[["M3 7.600h14.200V18a3.800 3.800 0 0 1-3.800 3.800H6.800A3.800 3.800 0 0 1 3 18z"],["M18.200 9.200h1.300a3.700 3.700 0 0 1 0 7.400h-1.300v-2.300h1.100a1.400 1.400 0 0 0 0-2.800h-1.100z"],[R(6,1.8,2,4.4,1)],[R(11.2,1.8,2,4.400,1)]]],["carnelian",[["M12.400 1.600c.8 3.600-1.200 5.600-3 7.700C7.500 11.500 5.300 13.400 5.300 16.200a6.700 6.700 0 0 0 13.400 0c0-2.600-1.200-4.500-2.400-6.100-.4 1.600-1.200 2.800-2.500 3.400.8-4.300.3-8.500-1.400-11.900z"]]],["malachite",[["M12 1.400 20 9.400 12 17.400 4 9.400z"],["M12 18.200 14.600 20.400 12 22.600 9.400 20.400z"],["M11.300 2.600h1.400v13.600h-1.400z",1,0,0,1],["M5.400 8.700h13.200v1.400H5.400z",1,0,0,1]]],["lapis",[...petal(6,6.3,3.5),[O(12,12,3.9),1,0,0,1],[O(12,12,2.7)]]],["azurite",[["M2 14.200c0-2 1.600-3.600 3.600-3.600.8 0 1.500.2 2 .6C8.600 6.600 12 4.600 15.200 4.600c2.200 0 3.800 1.200 4.400 2.800l3 1.200-2.900 1.700c-.2 5.400-3.900 9.100-9.700 9.100-4.800 0-8-2-8-5.200z"],[O(16.2,8.2,1.05),1,0,0,1],["M9 19.900h1.800v2.700H9z"],["M12.700 19.900h1.800v2.700h-1.800z"]]],["sunstone",[...petal(5,5.900,4.000),[O(12,12,3.3),1,0,0,1],[O(12,12,2.1)]]],["turquoise",[[R(2.4,10.8,19.2,11.2,1.4)],[R(1.6,6.6,20.8,3.6,1)],[bar(12,6.6,Math.PI/2,16,1.15),1,0,0,1],["M12 6C9 6 5.600 5 5.600 3.200 5.600 1 10.200 1 12 6z"],["M12 6c3 0 6.400-1 6.400-2.800C18.400 1 13.800 1 12 6z"]]]];
MON.forEach(([st,p],i)=>J.push({...cam,path:inCoin(p),...STONES[st],cMetal:G,pat:2,inlay:1,rim:.032,rMetal:.13,turn:.36,spp:700,size:[400,400],out:`month-${String(i+1).padStart(2,"0")}.png`}));
const look=(x,o)=>({...cam,...x,cMetal:G,pat:2,inlay:1,rim:.05,rMetal:.14,turn:.40,spp:700,size:[480,480],...o});
J.push(look(STONES.lapis,{path:[[quote]],out:"line.png"}));
J.push(look(STONES.sunstone,{path:[["M13.800 1.400 4.200 13.400h6L8.600 22.600 19.800 9.600h-6.600z"]],out:"boost.png"}));
J.push(look(WOODS.mysore,{path:[["M4 9.400h14V17a4.600 4.600 0 0 1-4.600 4.600H8.600A4.600 4.600 0 0 1 4 17z"],["M19 10.800h.6a3.400 3.400 0 0 1 0 6.800H19v-2h.5a1.400 1.400 0 0 0 0-2.800H19z"],["M7.300 7.800c-1.600-2 1.500-3 .2-5.400l1.700-.6c1.900 3-.8 4 .6 6z"],["M12.300 7.800c-1.600-2 1.500-3 .2-5.400l1.700-.6c1.900 3-.8 4 .6 6z"]],out:"treat.png"}));
J.push(look(WOODS.amb,{path:[[R(2,2,20,20,1.800)],[R(5,5,14,11.6,.6),1,0,0,1],["M5.800 15.800 10.400 9.600 13.400 13.200 15 11.400 18.200 15.800z"],[O(15.400,7.900,1.300)]],out:"back.png"}));
for(const t of T){const p=(SIGN[t.id]&&t.pieces.find(x=>x.id.includes(SIGN[t.id])))||t.pieces[t.pieces.length-1]; J.push(look(STONES[TOPIC_LOOK[t.id][1]],{path:[["M12 .6 21.900 6.300V17.700L12 23.400 2.100 17.700V6.300zM12 2.900 4.100 7.450v9.100L12 21.100l7.900-4.550v-9.100z"],[p.path,.60]],rim:.028,turn:.30,spp:500,size:[360,360],out:`crest-${t.id}.png`}))}
const only=process.argv[2]; const K=J.filter(j=>!only||new RegExp(only).test(j.out)); writeFileSync("ex.json",JSON.stringify(K)); writeFileSync("exn.json",JSON.stringify(J.map(j=>j.out))); console.log(K.length);
