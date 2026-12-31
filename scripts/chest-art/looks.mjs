const BR=[.86,.56,.34],GO=[1.0,.74,.34],ST=[.62,.65,.70],RG=[.95,.64,.50];
export const LOOKS={
 "plain":{cBase:[.036,.012,.0065],pat:1,cMetal:BR,cGlow:[1.,.62,.26],rBase:.07,rMetal:.15},
 "trim-oak":{cBase:[.20,.088,.028],pat:1,cMetal:GO,cGlow:[1.,.70,.34],rBase:.12,rMetal:.15},
 "trim-iron":{cBase:[.014,.016,.020],pat:4,cMetal:ST,cGlow:[.62,.80,1.],rBase:.20,rMetal:.24},
 "trim-jade":{cBase:[.006,.062,.034],pat:2,cMetal:GO,cGlow:[.62,1.,.72],rBase:.05,rMetal:.13},
 "trim-ivory":{cBase:[.52,.44,.33],pat:0,cMetal:GO,cGlow:[1.,.82,.56],rBase:.10,rMetal:.13},
 "trim-coral":{cBase:[.36,.055,.034],pat:0,cMetal:RG,cGlow:[1.,.60,.44],rBase:.05,rMetal:.13},
 "trim-star":{cBase:[.0035,.0055,.030],pat:3,cMetal:GO,cGlow:[.66,.74,1.],rBase:.04,rMetal:.12},
};
export const box=(k,ang,o={})=>({...LOOKS[k],cLine:LOOKS[k].cMetal,ang,glow:ang>0?2.7:0,cam:[.36,.33,9.5],zoom:8.6,shift:[0,.215],ex:.95,spp:1600,size:[600,600],...o});

const STAR="M12 1.2C12.9 7.6 16.4 11.1 22.8 12 16.4 12.9 12.9 16.4 12 22.8 11.1 16.4 7.6 12.9 1.2 12 7.6 11.1 11.1 7.6 12 1.2z";
const HEX="M12 1.6 21 6.8V17.2L12 22.4 3 17.2V6.8zM12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2z";
const MOON="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z";
const FLAME="M12.2 2.5c.6 3-1 4.8-2.6 6.6C8 10.9 6.5 12.6 6.5 15.4a5.5 5.5 0 0 0 11 0c0-2.1-.9-3.7-1.9-5-.3 1.3-1 2.3-2 2.8.6-3.6-.2-7.9-1.4-10.7z";
const relief=(path,cMetal,pat,rMetal,turn,o={})=>({path,cMetal,pat,rMetal,turn,cam:[0,.10,9.5],zoom:8.4,ex:1.05,spp:1600,size:[480,480],...o});
export const PRIZES={
 xp:relief(STAR,[1.,.50,.07],1,.13,.42),
 mp:relief(HEX,[1.,.86,.52],3,.14,.46,{rule:"evenodd"}),
 rest:relief(MOON,[.80,.86,.97],2,.15,.38),
 "flame-ember":relief(FLAME,[.98,.30,.07],2,.15,.40,{vb:20}),
 "flame-cobalt":relief(FLAME,[.22,.38,1.],2,.15,.40,{vb:20}),
 "flame-verdant":relief(FLAME,[.16,.78,.36],2,.15,.40,{vb:20}),
 "flame-aurora":relief(FLAME,[.50,.34,1.],2,.15,.40,{vb:20}),
 "flame-obsidian":relief(FLAME,[.16,.17,.20],2,.10,.40,{vb:20}),
 "flame-gilt":relief(FLAME,[1.,.74,.34],2,.13,.40,{vb:20}),
};

const ring="M12 .9a11.1 11.1 0 1 0 0 22.2A11.1 11.1 0 0 0 12 .9zm0 1.7a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8z";
const st=(x,y,s)=>`M${x} ${y-s}L${x+s*.22} ${y-s*.22} ${x+s} ${y} ${x+s*.22} ${y+s*.22} ${x} ${y+s} ${x-s*.22} ${y+s*.22} ${x-s} ${y} ${x-s*.22} ${y-s*.22}z`;
export const MEDALS=Object.fromEntries([["bronze",[.80,.44,.24]],["silver",[.86,.88,.92]],["gold",[1.,.72,.28]]].map(([k,m])=>[k,relief(ring+st(12,12,7),m,4,.16,.38)]));
export const ANGLES=[0,.03,.08,.17,.30,.46,.64,.83,1.02,1.20,1.36,1.49,1.60,1.68,1.73,1.75];
