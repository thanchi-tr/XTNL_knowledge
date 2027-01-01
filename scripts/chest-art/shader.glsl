#version 300 es
precision highp float; precision highp int;
uniform sampler2D prev; uniform sampler2D sdfT; uniform int frame; uniform vec2 res; uniform float ang; uniform int mode; uniform int inlay; uniform int face;  uniform float rim; // 0 box 1 relief
uniform vec3 wLight,wDark,wVein; uniform vec4 wA,wB; uniform vec3 cBase,cMetal,cLine,cGlow; uniform int pat; uniform float rBase,rMetal,glow; uniform vec3 cam; uniform float zoom; uniform vec2 shift; uniform float turn;
out vec4 o;
uint s; uint h(){ s=s*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return (w>>22u)^w; }
float rnd(){ return float(h())/4294967296.; }
const float PI=3.14159265;
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); 
 #define H(v) fract(sin(dot(v,vec3(12.9898,78.233,37.719)))*43758.5453)
 return mix(mix(mix(H(i),H(i+vec3(1,0,0)),f.x),mix(H(i+vec3(0,1,0)),H(i+vec3(1,1,0)),f.x),f.y),mix(mix(H(i+vec3(0,0,1)),H(i+vec3(1,0,1)),f.x),mix(H(i+vec3(0,1,1)),H(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){ float a=0.,w=.5; for(int i=0;i<5;i++){a+=w*n3(p);p=p*2.03+7.1;w*=.5;} return a; }
float rb(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float hex(vec2 p,float r){ p=abs(p.yx); const vec3 k=vec3(-.866025,.5,.57735); p-=2.*min(dot(k.xy,p),0.)*k.xy; p-=vec2(clamp(p.x,-k.z*r,k.z*r),r); return length(p)*sign(p.y); }
float rect2(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float star4(vec2 p,float r){ p=abs(p); if(p.y>p.x)p=p.yx; // concave 4-point
 float d=(p.x+3.2*p.y-r)/3.3526; return d; }
const float BX=.80,BZ=.50,SY=.56,LT=.86;
// material: 1 base 2 metal 3 lining 4 glow
vec2 mn(vec2 a,vec2 b){ return a.x<b.x?a:b; }
vec3 toLid(vec3 p){ vec3 c=vec3(0,SY+.006,-BZ-.004); p-=c; float a=ang; float cs=cos(a),sn=sin(a); p.yz=vec2(cs*p.y-sn*p.z,sn*p.y+cs*p.z); return p+c; }
vec2 box(vec3 p){
 vec2 r=vec2(1e5,0.);
 // body
 float out1=max(rb(p-vec3(0,.36,0),vec3(BX,.36,BZ),.045),p.y-SY);
 float cav=rb(p-vec3(0,.60,0),vec3(BX-.06,.46,BZ-.06),.03);
 float body=max(out1,-cav);
 r=mn(r,vec2(body,cav<.012?3.:1.));
 float b1=max(max(rb(p-vec3(0,.36,0),vec3(BX+.012,.372,BZ+.012),.05),abs(p.y-(SY-.035))-.035+.0),-cav); r=mn(r,vec2(b1-.003,2.));
 float b0=max(rb(p-vec3(0,.36,0),vec3(BX+.016,.376,BZ+.016),.05),p.y-.045); r=mn(r,vec2(b0-.003,2.));
 r=mn(r,vec2(max(rect2(p.xz,vec2(BX-.062,BZ-.062),.03),abs(p.y-.36)-.01),4.));
 // lid
 vec3 q=toLid(p);
 float out2=max(rb(q-vec3(0,LT-.36,0),vec3(BX,.36,BZ),.075),(SY+.012)-q.y);
 float cav2=rb(q-vec3(0,SY-.17,0),vec3(BX-.06,.40,BZ-.06),.05);
 float lid=max(out2,-cav2);
 r=mn(r,vec2(lid,cav2<.012?3.:1.));
 float b2=max(max(rb(q-vec3(0,LT-.36,0),vec3(BX+.012,.372,BZ+.012),.08),abs(q.y-(SY+.047))-.035),-cav2); r=mn(r,vec2(b2-.003,2.));
 // clasp
 vec3 c=q-vec3(0,SY+.012,BZ+.03);
 float hx=hex(c.xy,.135);
 float cl=max(hx,abs(c.z)-.022)-.008; cl=max(cl,-max(abs(hx+.030)-.007,-(c.z-.018)));
 r=mn(r,vec2(cl,2.));
 float st=star4(c.xy,.082); float so=max(st,abs(c.z)-(.030+clamp(-st*.8,0.,.03))); r=mn(r,vec2(so*.7,2.));
 // catch on the body
 vec3 c2=p-vec3(0,SY-.03,BZ+.016); r=mn(r,vec2(rb(c2,vec3(.045,.032,.010),.008),2.));
 return r;
}
float rcoin(vec3 p){ vec2 q=vec2(length(p.xy)-.74+.03,abs(p.z)-.035+.03); return length(max(q,0.))+min(max(q.x,q.y),0.)-.03; }
vec2 relief(vec3 p){
 p.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*p.xz;
 vec2 uv=p.xy*.5+.5; vec2 cl=clamp(uv,.002,.998); float t=texture(sdfT,vec2(cl.x,1.-cl.y)).r; float d2=(t-.5)*1.0+length(uv-cl)*2.;
 float bev=clamp(-d2,0.,.5); float hh=pat==1?min(bev*.95,.34):(pat==2?.16*sqrt(clamp(bev/.13,0.,1.))*1.3:min(bev*1.0,.15)); 
 if(pat==4) hh=min(bev*1.2,.07); float dz=abs(p.z)-hh-.035; float d=max(d2,dz); d=d2>0.?length(vec2(d2,max(dz,0.))):d; float dd=min(d*.55-.004,pat==4?rcoin(p):1e5); return vec2(dd,inlay==1&&bev>rim&&p.z>0.?1.:2.);
}
vec2 map(vec3 p){ return mode==0?box(p):relief(p); }
vec3 nrm(vec3 p){ vec2 e=vec2(.0006,-.0006); return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x); }
float soft(float x,float a,float b){ return smoothstep(a,b,x); }
float card(vec3 d,vec3 n,vec3 u,vec2 half_,float e){ float k=dot(d,n); if(k<=0.) return 0.; vec3 q=d/k; vec3 v=cross(n,u); vec2 a=abs(vec2(dot(q,u),dot(q,v)))-half_; return (1.-smoothstep(0.,e,a.x))*(1.-smoothstep(0.,e,a.y)); }
vec3 env(vec3 d){
 vec3 c=mix(vec3(.018,.020,.026),vec3(.060,.068,.085),soft(d.y,-.4,1.));
 c+=vec3(1.,.96,.90)*4.2*card(d,normalize(vec3(-.25,1.,.35)),normalize(vec3(1,0,0)),vec2(.70,.26),.30);
 c+=vec3(.86,.92,1.)*4.6*card(d,normalize(vec3(-1.,.28,.30)),vec3(0,1,0),vec2(.75,.13),.10);
 c+=vec3(1.,.93,.84)*3.6*card(d,normalize(vec3(1.,.22,.42)),vec3(0,1,0),vec2(.65,.09),.08);
 c+=vec3(.95,.97,1.)*.50*card(d,normalize(vec3(-.25,.75,1.)),vec3(0,1,0),vec2(.18,.4),.8);
 c+=vec3(.80,.88,1.)*1.7*card(d,normalize(vec3(-.95,.50,-.80)),normalize(vec3(.64,.0,-.76)),vec2(.20,.06),.60);
 c+=vec3(.75,.82,1.)*.38*card(d,normalize(vec3(.35,-.75,.8)),vec3(1,0,0),vec2(.6,.35),.9);
 return c;
}
vec3 cosd(vec3 n){ float a=2.*PI*rnd(),z=2.*rnd()-1.; vec3 v=vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z); return normalize(n+v*.9999); }
vec3 ggx(vec3 n,float r){ float a=r*r,u=rnd(),v=rnd(); float t=2.*PI*u,c=sqrt((1.-v)/(1.+(a*a-1.)*v)),si=sqrt(1.-c*c); vec3 x=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))),y=cross(n,x); return normalize(x*si*cos(t)+y*si*sin(t)+n*c); }
// Solid wood: a plank cut out of a trunk that lies along x, so the grain runs on over every edge.
// wA: rings per unit, how dark the late wood is, how much it wanders, pores. wB: veins (resin), burl, ripple, speckle.
vec3 wood(vec3 q){
 vec3 w=q; float slow=fbm(vec3(q.x*.9,q.y*1.7,q.z*1.7)+3.7),mid=fbm(vec3(q.x*2.4,q.y*6.,q.z*6.)+11.);
 float bz=wB.y; if(bz>0.){ vec3 k=q*4.2; vec3 v=vec3(fbm(k),fbm(k+19.3),fbm(k+41.7))-.5; w+=v*.62*bz; }
 float rr=length(vec2(w.y+.62+.13*w.x+(slow-.5)*wA.z,w.z*.8+.95-.09*w.x+(slow-.5)*wA.z*.7))+(mid-.5)*.05*wA.z;
 float a=rr*wA.x,k=fract(a),id=floor(a); float vary=.45+.55*H(vec3(id,3.1,7.9));
 float late=smoothstep(.12,.86,k)*(1.-smoothstep(.90,1.,k))*vary;
 float fine=fbm(vec3(q.x*3.5,q.y*70.,q.z*70.)),hair=n3(vec3(q.x*7.,q.y*230.,q.z*230.));
 vec3 c=mix(wLight,wDark,clamp(late*wA.y+(mid-.5)*.45*wA.y,0.,1.));
 c*=mix(.80,1.16,smoothstep(.25,.75,fine))*mix(.93,1.05,hair);
 c*=1.-wA.w*smoothstep(.70,.86,n3(vec3(q.x*13.,q.y*120.,q.z*120.)))*.65;
 if(wB.x>0.){ float v=fbm(vec3(w.x*.85,w.y*11.,w.z*11.)+fbm(vec3(q.x*1.6,q.y*3.,q.z*3.)+5.)*1.7); float v2=fbm(vec3(w.x*2.2,w.y*46.,w.z*46.)+23.);
  float e=smoothstep(.62-.22*wB.x,.74-.20*wB.x,v+.34*(v2-.5)); c=mix(c,wVein*mix(.7,1.6,fine),e*.95); }
 if(bz>0.){ vec3 g=q*15.+vec3(fbm(q*5.),fbm(q*5.+9.),fbm(q*5.+17.))*1.6; vec3 i=floor(g); float best=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 o2=vec3(x,y,z),u=i+o2; if(H(u+2.2)>.36){ vec3 pp=o2+vec3(H(u),H(u+5.1),H(u+8.3))-fract(g); best=min(best,length(pp)/(.35+.65*H(u+1.7))); } }
  float eye=1.-smoothstep(.10,.20,best),halo=(1.-smoothstep(.2,.8,best))*(.5+.5*sin(best*36.)); c=mix(c,wVein,clamp(eye*.9+halo*.5,0.,1.)*bz); }
 if(wB.w>0.){ float n=fbm(vec3(q.x*21.,q.y*17.,q.z*17.)+4.),m=fbm(vec3(q.x*2.,q.y*9.,q.z*9.)+2.); float sp=smoothstep(.49,.55,n); c=mix(c,wVein,sp*wB.w*smoothstep(.28,.5,m)); }
 if(wB.z>0.){ float u=q.x*15.+fbm(vec3(q.x*3.,q.y*5.,q.z*5.))*7.+q.y*3.; c*=1.+wB.z*.42*sin(u)*smoothstep(.3,.65,fbm(q*2.6+8.)); }
 return c; }
// Polished stone. wLight, wDark: the body. wVein: veins. wA: scale, how far it swirls, bands per unit, how strong the bands are. wB: veins, gold flecks, clouds, silk (a moving band of light).
vec3 stone(vec3 q){
 vec3 k=q*wA.x; vec3 v=vec3(fbm(k),fbm(k+17.3),fbm(k+39.1))-.5; vec3 w=q+v*wA.y;
 float cl=fbm(w*2.6*wA.x+3.); vec3 c=mix(wDark,wLight,smoothstep(.5-.32*wB.z-.02,.5+.32*wB.z+.02,cl));
 if(wA.w>0.){ float d=length(w-vec3(.5,.2,-.3))+.35*fbm(k*.7+8.); float a=d*wA.z; float b1=.5+.5*sin(a*6.283); float b2=H(vec3(floor(a),2.,5.)); float fine=.5+.5*sin(a*31.4+4.*cl); c=mix(c,mix(wDark,wLight,b1*.72+b2*.28),wA.w); c*=1.+(fine-.5)*.28*wA.w; }
 if(wB.x>0.){ float g=abs(fbm(w*3.1*wA.x+21.)-.5),g2=abs(fbm(w*7.3*wA.x+41.)-.5); float e=(1.-smoothstep(.004,.030*wB.x+.006,g))+.55*(1.-smoothstep(.002,.018*wB.x+.004,g2)); c=mix(c,wVein,clamp(e,0.,1.)*min(1.,wB.x)); }
 if(wB.y>0.){ vec3 g=q*34.,i=floor(g); float h1=H(i); vec3 off=vec3(H(i+3.1),H(i+7.7),H(i+1.3))*.6+.2; float d=length(fract(g)-off); if(h1>1.-.34*wB.y) c=mix(c,wVein*1.0+vec3(.55,.34,.08)*step(wB.y,1.),smoothstep(.36,.14,d)); }
 if(wB.w>0.){ float fib=fbm(vec3(q.x*3.+4.*v.x,q.y*60.,q.z*60.)); float band=exp(-pow((q.x*.8+q.y*.55+v.y*1.2-.62)*3.4,2.)); c*=mix(1.,.72+.55*fib,wB.w); c+=wLight*band*wB.w*1.15; }
 return c; }
vec3 base(vec3 p,bool lid){ vec3 q=lid?toLid(p):p; vec3 c=cBase; if(inlay==1){ q=p; q.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*q.xz; vec3 z=vec3(q.x*.62+.1,q.y*.62+.35,q.z*.62+.42); return face==1?stone(z):wood(z); } if(pat==9) return wood(q);
 if(pat==1){ float g=fbm(vec3(q.x*1.6,q.y*13.,q.z*13.)+fbm(q*3.)*1.6); float f=fbm(vec3(q.x*6.,q.y*90.,q.z*90.)); c*=mix(.42,1.45,smoothstep(.3,.72,g))*mix(.8,1.12,f);}
 if(pat==2){ float g=fbm(q*3.2+fbm(q*2.1)*2.6); c=mix(c*.38,c*1.7+vec3(.02,.05,.03),smoothstep(.36,.68,g)); c+=vec3(.25,.34,.27)*smoothstep(.02,.0,abs(g-.52))*.35; }
 if(pat==3){ vec3 g=q*26.; vec3 i=floor(g); float k=H(i); vec3 off=vec3(H(i+3.1),H(i+7.7),H(i+1.3))*.6+.2; float d=length(fract(g)-off); if(k>.80) c+=vec3(1.,.82,.5)*smoothstep(.16*(k-.72)*4.,0.,d)*2.2*k; c+=vec3(.05,.07,.20)*smoothstep(.42,.75,fbm(q*2.6)); }
 if(pat==4){ c*=mix(.86,1.12,fbm(vec3(q.x*5.,q.y*160.,q.z*5.))); }
 return c; }
void main(){
 ivec2 px=ivec2(gl_FragCoord.xy); vec4 acc=texelFetch(prev,px,0); if(frame==0) acc=vec4(0);
 s=uint(px.x)*1973u+uint(px.y)*9277u+uint(frame)*26699u+1u; h();
 for(int k=0;k<SPP;k++){
  vec2 j=vec2(rnd()+rnd(),rnd()+rnd())*.75-.75; vec2 uv=(vec2(px)+.5+j-res*.5)/res.y*2.; uv+=shift;
  float cy=cos(cam.x),sy=sin(cam.x),cp=cos(cam.y),sp=sin(cam.y); vec3 fw=-vec3(sy*cp,sp,cy*cp); vec3 rt=normalize(cross(fw,vec3(0,1,0))),up=cross(rt,fw);
  vec3 tgt=mode==0?vec3(0,.60,0):vec3(0); vec3 ro=tgt-fw*cam.z; vec3 rd=normalize(fw*zoom+rt*uv.x+up*uv.y);
  vec3 thr=vec3(1),L=vec3(0); float al=0.;
  for(int b=0;b<7;b++){
   float t=b==0?cam.z-2.6:0.004; if(t<0.)t=0.; vec2 m; bool hit=false; float far=b==0?cam.z+3.:4.;
   for(int i=0;i<150;i++){ m=map(ro+rd*t); if(m.x<.0005){hit=true;break;} t+=m.x*.92; if(t>far)break; }
   if(!hit){ if(b>0){ vec3 e=env(rd); L+=thr*min(e,vec3(8)); } break; }
   if(b==0) al=1.;
   vec3 p=ro+rd*t,n=nrm(p); if(dot(n,rd)>0.)n=-n; int id=int(m.y+.5);
   if(id==4){  { vec2 g=p.xz/vec2(BX,BZ); L+=thr*mix(cGlow,vec3(1.),.35*exp(-dot(g,g)*4.))*glow*(.10+1.25*exp(-dot(g,g)*1.9)); } break; }
   ro=p+n*.0022;
   if(id==2){ vec3 col=cMetal; float r=rMetal;
     vec3 hh=ggx(n,r); vec3 d=reflect(rd,hh); if(dot(d,n)<=0.){ d=reflect(rd,n);} float c=pow(1.-max(dot(d,hh),0.),5.); thr*=col+(1.-col)*c; rd=d; 
   } else if(id==1&&face==2){ // the gold finish: a satin face inside the polished edge
     vec3 q=p; q.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*q.xz; float br=fbm(vec3(q.x*4.+q.y*4.,(q.x-q.y)*90.,1.)); vec3 col=cBase*mix(.80,1.08,br);
     vec3 hh=ggx(n,rBase+.10*br); vec3 d=reflect(rd,hh); if(dot(d,n)<=0.) d=reflect(rd,n); float c=pow(1.-max(dot(d,hh),0.),5.); thr*=col+(1.-col)*c; rd=d;
   } else if(id==1){
     vec3 q=toLid(p); vec3 bq=p; bool lid=q.y>SY+.012&&abs(box(p).x)<.01&&(q.y<LT+.02); lid=lid&&!(p.y<=SY&&abs(p.x)<=BX+.02&&abs(p.z)<=BZ+.02);
     bool line=false; if(mode==1) lid=false;
     if(mode==0&&lid&&q.y>LT-.02){ float f=abs(rect2(q.xz,vec2(BX-.12,BZ-.12),.05)); float hx=hex(q.xz,.20); line=f<.0065||abs(hx)<.0075||star4(q.xz,.125)<0.; }
     if(mode==0&&!lid&&p.z>BZ-.02){ float f=abs(rect2(p.xy-vec2(0,.275),vec2(BX-.10,.155),.04)); line=line||f<.0055; }
     if(mode==0&&!lid&&abs(p.x)>BX-.02){ float f=abs(rect2(p.zy-vec2(0,.275),vec2(BZ-.10,.155),.04)); line=line||f<.0055; }
     float F=.045+.955*pow(1.-max(dot(-rd,n),0.),5.);
     if(line){ vec3 hh=ggx(n,.22); vec3 d=reflect(rd,hh); if(dot(d,n)<=0.)d=reflect(rd,n); thr*=cLine; rd=d; }
     else if(rnd()<F){ vec3 hh=ggx(n,rBase); vec3 d=reflect(rd,hh); if(dot(d,n)<=0.)d=reflect(rd,n); rd=d; }
     else { thr*=base(p,lid); rd=cosd(n); }
   } else { float F=pow(1.-max(dot(-rd,n),0.),3.); thr*=mix(cBase*.8+.014,cBase+.07,F*.6); rd=cosd(n); }
   if(b>2){ float q=clamp(max(thr.x,max(thr.y,thr.z)),.05,1.); if(rnd()>q)break; thr/=q; }
  }
  acc+=vec4(min(L,vec3(12)),al);
 }
 o=acc;
}
