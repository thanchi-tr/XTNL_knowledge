import {spawn} from "node:child_process"; import {readFileSync,writeFileSync,mkdtempSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
/**
 * Renders the chest's pictures (public/chest/v1) by following light through the scene in shader.glsl, on this computer's
 * graphics card, in a headless Chrome. looks.mjs has the seven first looks, the prizes and the medals (v1);
 * woods.mjs the 18 woods and 24 stones, objects.mjs the 192 objects of the topics, extra.mjs the coins and crests (v2).
 *
 *   cd scripts/chest-art && node fin.mjs && node render.mjs fin.json && python pack.py
 *
 * About twelve minutes for the 124 pictures. The PNGs land in ./fin (not kept in git); pack.py makes the WebP files.
 * The collection: node objs.mjs && node render.mjs ob.json ob; the same with extra.mjs (ex.json ex) and chests.mjs
 * (chests.json fin); then python pack2.py ../../public/chest/v2. About twenty minutes. Give objs.mjs a pattern to make a few.
 * A picture that changes needs a new folder or name: v1 and v2 are cached by browsers for good.
 */
const S=import.meta.dirname;
const jobs=JSON.parse(readFileSync(process.argv[2],"utf8")); const port=9800+(process.pid%150);
const chrome="C:/Program Files/Google/Chrome/Application/chrome.exe";
const c=spawn(chrome,["--headless=new","--remote-debugging-port="+port,"--user-data-dir="+mkdtempSync(join(tmpdir(),"bx-")),"--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist","--force_high_performance_gpu","--no-first-run","about:blank"],{stdio:"ignore"});
const sl=ms=>new Promise(r=>setTimeout(r,ms)); let v; for(let i=0;i<60&&!v;i++){try{v=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==="page")}catch{} if(!v)await sl(300)}
const ws=new WebSocket(v.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const p=new Map(); ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id){p.get(d.id)?.(d.result??d);p.delete(d.id)}};
const s=(method,params={})=>new Promise(r=>{p.set(++id,r);ws.send(JSON.stringify({id,method,params}))});
const ev=async e=>{const r=await s("Runtime.evaluate",{expression:e,awaitPromise:true,returnByValue:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception?.description??r.exceptionDetails)); return r.result.value};
const FS=readFileSync(S+"/shader.glsl","utf8").replace(/SPP/g,"4");
const page=`
window.setup=()=>{const cv=document.createElement('canvas');const gl=cv.getContext('webgl2',{alpha:true,premultipliedAlpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});gl.getExtension('EXT_color_buffer_float');
const dbg=gl.getExtension('WEBGL_debug_renderer_info');
const sh=(t,x)=>{const a=gl.createShader(t);gl.shaderSource(a,x);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(a));return a};
const pr=f=>{const g=gl.createProgram();gl.attachShader(g,sh(gl.VERTEX_SHADER,'#version 300 es\\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'));gl.attachShader(g,sh(gl.FRAGMENT_SHADER,f));gl.bindAttribLocation(g,0,'a');gl.linkProgram(g);if(!gl.getProgramParameter(g,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(g));return g};
const A=pr(${JSON.stringify(FS)});
const B=pr('#version 300 es\\nprecision highp float;uniform sampler2D t;uniform float n,ex;out vec4 o;vec3 f(vec3 x){x*=ex;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}void main(){vec4 a=texelFetch(t,ivec2(gl_FragCoord.xy),0);float al=a.a/n;vec3 c=f(a.rgb/max(a.a,1e-4));c=mix(12.92*c,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));o=vec4(c,al);}');
const q=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,q);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
window.G={cv,gl,A,B};return dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'?'};
window.sdf=(path,vb,rule)=>{const N=512,c=document.createElement('canvas');c.width=c.height=N;const x=c.getContext('2d');const k=N*.80/vb;x.translate(N/2,N/2);x.scale(k,k);x.translate(-12,-12);if(typeof path==='string')x.fill(new Path2D(path),rule||'nonzero');else for(const [q,k2,dx,dy,cut] of path){x.save();x.globalCompositeOperation=cut?'destination-out':'source-over';x.translate(12+(dx||0),12+(dy||0));x.scale(k2||1,k2||1);x.translate(-12,-12);x.fill(new Path2D(q),'evenodd');x.restore()};const d=x.getImageData(0,0,N,N).data;
const ed=(inside)=>{const INF=1e20,f=new Float64Array(N*N);for(let i=0;i<N*N;i++){const on=d[i*4+3]>127;f[i]=(on===inside)?INF:0}
const one=(g,n)=>{const v=new Int32Array(n),z=new Float64Array(n+1),r=new Float64Array(n);let k=0;v[0]=0;z[0]=-INF;z[1]=INF;for(let q=1;q<n;q++){let s;do{const p=v[k];s=((g[q]+q*q)-(g[p]+p*p))/(2*q-2*p)}while(s<=z[k]&&--k>-1);k++;v[k]=q;z[k]=s;z[k+1]=INF}k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;r[q]=(q-v[k])**2+g[v[k]]}return r};
for(let y=0;y<N;y++){const g=f.slice(y*N,y*N+N);f.set(one(g,N),y*N)}for(let X=0;X<N;X++){const g=new Float64Array(N);for(let y=0;y<N;y++)g[y]=f[y*N+X];const r=one(g,N);for(let y=0;y<N;y++)f[y*N+X]=r[y]}return f};
const a=ed(true),b=ed(false),o=new Float32Array(N*N);for(let i=0;i<N*N;i++)o[i]=.5+(Math.sqrt(b[i])-Math.sqrt(a[i]))/N*2;
let u=o;for(let it=0;it<2;it++){const w=new Float32Array(N*N);for(let y=1;y<N-1;y++)for(let X=1;X<N-1;X++){let t=0;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++)t+=u[(y+j)*N+X+i];w[y*N+X]=t/9}for(let y=0;y<N;y++)for(let X=0;X<N;X++)if(!y||!X||y==N-1||X==N-1)w[y*N+X]=u[y*N+X];u=w}return {N,o:u}};
window.go=async(j)=>{const {gl,cv,A,B}=G;const [w,h]=j.size;cv.width=w;cv.height=h;
const tx=()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f}};
let a=tx(),b=tx();const st=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,st);gl.getExtension('OES_texture_float_linear');if(j.path){const m=sdf(j.path,j.vb||24,j.rule);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,m.N,m.N,0,gl.RED,gl.FLOAT,m.o)}else gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,1,1,0,gl.RED,gl.FLOAT,new Float32Array([1]));
for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
gl.useProgram(A);const U=n=>gl.getUniformLocation(A,n);gl.uniform1i(U('prev'),0);gl.uniform1i(U('sdfT'),1);gl.uniform2f(U('res'),w,h);gl.uniform1f(U('ang'),j.ang||0);gl.uniform1i(U('mode'),j.path?1:0);gl.uniform1i(U('pat'),j.pat||0);gl.uniform1f(U('turn'),j.turn||0);gl.uniform1i(U('inlay'),j.inlay||0);gl.uniform1i(U('face'),j.face||0);gl.uniform1f(U('rim'),j.rim??.06);
for(const k of ['wLight','wDark','wVein'])gl.uniform3fv(U(k),j[k]||[0,0,0]);for(const k of ['wA','wB'])gl.uniform4fv(U(k),j[k]||[0,0,0,0]);for(const k of ['cBase','cMetal','cLine','cGlow','cam'])gl.uniform3fv(U(k),j[k]||[0,0,0]);for(const k of ['rBase','rMetal','glow','zoom'])gl.uniform1f(U(k),j[k]??0);gl.uniform2fv(U('shift'),j.shift||[0,0]);gl.viewport(0,0,w,h);
const N=Math.ceil(j.spp/4);for(let i=0;i<N;i++){gl.useProgram(A);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,a.t);gl.bindFramebuffer(gl.FRAMEBUFFER,b.f);gl.uniform1i(U('frame'),i);gl.drawArrays(gl.TRIANGLES,0,3);[a,b]=[b,a];if(i%4==3){gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,new Float32Array(4));await new Promise(r=>setTimeout(r,0))}}
gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.useProgram(B);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,a.t);gl.uniform1i(gl.getUniformLocation(B,'t'),0);gl.uniform1f(gl.getUniformLocation(B,'n'),N*4);gl.uniform1f(gl.getUniformLocation(B,'ex'),j.ex||1);gl.drawArrays(gl.TRIANGLES,0,3);
const url=cv.toDataURL('image/png');for(const x of [a,b]){gl.deleteTexture(x.t);gl.deleteFramebuffer(x.f)}gl.deleteTexture(st);const e=gl.getError();return e?'ERR'+e:url};1`;
await ev(page); console.log(await ev("setup()"));
for(const j of jobs){const t=Date.now(); const u=await ev("go("+JSON.stringify(j)+")"); if(u.startsWith("ERR")||u.length<200){console.log(j.out,u);continue} writeFileSync((process.argv[3]??S+"/fin")+"/"+j.out,Buffer.from(u.split(",")[1],"base64")); console.log(j.out,Date.now()-t+"ms")}
await s("Browser.close"); setTimeout(()=>{c.kill();process.exit(0)},300);
