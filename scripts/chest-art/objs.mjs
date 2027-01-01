import {writeFileSync,mkdirSync} from "node:fs"; import {obj} from "./woods.mjs"; import {TOPICS} from "./objects.mjs"; mkdirSync("ob",{recursive:true}); const only=process.argv[2]; const J=[];
for(const t of TOPICS) for(const p of t.pieces) for(const [f,x] of [["wood",""],["stone","-s"],["gold","-g"]]) { const o=`${t.id}-${p.id}${x}.png`; if(!only||new RegExp(only).test(o)) J.push(obj(p.path,t.id,f,{size:[440,440],spp:420,out:o})); }
writeFileSync("ob.json",JSON.stringify(J)); console.log(J.length);
