"""python pack2.py <out>: the PNGs in ob, ex and fin as the WebP files of public/chest/v2."""
import sys, os, json, subprocess
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
OUT=sys.argv[1]; W="fin"
def sv(im,n,q): im.save(f"{OUT}/{n}.webp",quality=q,method=6,alpha_quality=88)
def sq(p,size,pad=10):
    im=Image.open(p).convert("RGBA"); x0,y0,x1,y1=im.getchannel("A").point(lambda a:255 if a>8 else 0).getbbox(); w=max(x1-x0,y1-y0)+pad; l,t=(x0+x1-w)//2,(y0+y1-w)//2
    return im.crop((l,t,l+w,t+w)).resize((size,size),Image.LANCZOS)
def topic(t):
    for x in ("","-s","-g"):
        s=Image.new("RGBA",(176*4,176*2))
        for i,p in enumerate(t["pieces"]):
            f=f"ob/{t['id']}-{p['id']}{x}.png"; sv(sq(f,400),f"{t['id']}-{p['id']}{x}",82); s.paste(sq(f,164),(i%4*176+6,i//4*176+6))
        sv(s,f"shelf-{t['id']}{x}",82)
def extra(n):
    n=n[:-4]; sv(sq(f"ex/{n}.png",176 if n.startswith("crest") else 320),n,86)
def wood(k):
    fr=[Image.open(f"{W}/wood-{k}-{i:02d}.png").convert("RGBA").resize((560,560),Image.LANCZOS) for i in range(16)]; s=Image.new("RGBA",(2240,2240))
    for i,f in enumerate(fr): s.paste(f,(i%4*560,i//4*560))
    sv(s,f"wood-{k}",80); p=Image.new("RGBA",(400,200)); p.paste(fr[0].resize((200,200),Image.LANCZOS),(0,0)); p.paste(fr[15].resize((200,200),Image.LANCZOS),(200,0)); sv(p,f"wood-{k}-s",84)
if __name__=="__main__":
    os.makedirs(OUT,exist_ok=True)
    T=json.loads(subprocess.check_output(["node","--input-type=module","-e","import {TOPICS} from './objects.mjs';process.stdout.write(JSON.stringify(TOPICS.map(t=>({id:t.id,pieces:t.pieces.map(p=>({id:p.id}))}))))"]))
    what=sys.argv[2] if len(sys.argv)>2 else "all"
    with ProcessPoolExecutor(6) as ex:
        r=[]
        if what in("all","topics"): r.append(ex.map(topic,T))
        if what in("all","extra"): r.append(ex.map(extra,json.load(open("exn.json"))))
        if what in("all","woods"): r.append(ex.map(wood,json.load(open("files.json")).values()))
        for x in r: list(x)
    fs=os.listdir(OUT); print(len(fs),round(sum(os.path.getsize(f"{OUT}/{f}") for f in fs)/1e6,1),"MB")
