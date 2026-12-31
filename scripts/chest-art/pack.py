"""The rendered PNGs in ./fin as the WebP files the app shows: a sheet of 16 and a small closed/open pair for each look, one picture for each prize and medal."""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT = os.path.join(HERE, "fin"), os.path.join(HERE, "..", "..", "public", "chest", "v1")
LOOKS = ["plain", "trim-oak", "trim-iron", "trim-jade", "trim-ivory", "trim-coral", "trim-star"]
FRAME, SMALL, PRIZE = 560, 200, 320
os.makedirs(OUT, exist_ok=True)

load = lambda name: Image.open(os.path.join(SRC, name + ".png")).convert("RGBA")
save = lambda im, name, q: im.save(os.path.join(OUT, name + ".webp"), quality=q, method=6, alpha_quality=90)

for look in LOOKS:
    frames = [load(f"{look}-{i:02d}").resize((FRAME, FRAME), Image.LANCZOS) for i in range(16)]
    sheet = Image.new("RGBA", (FRAME * 4, FRAME * 4))
    for i, f in enumerate(frames):
        sheet.paste(f, (i % 4 * FRAME, i // 4 * FRAME))
    save(sheet, look, 82)
    pair = Image.new("RGBA", (SMALL * 2, SMALL))
    for i, f in enumerate((frames[0], frames[-1])):
        pair.paste(f.resize((SMALL, SMALL), Image.LANCZOS), (i * SMALL, 0))
    save(pair, look + "-s", 84)

for name in sorted(f[:-4] for f in os.listdir(SRC) if f.startswith("p-")):
    im = load(name)
    x0, y0, x1, y1 = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    w = max(x1 - x0, y1 - y0) + 12
    left, top = (x0 + x1 - w) // 2, (y0 + y1 - w) // 2
    save(im.crop((left, top, left + w, top + w)).resize((PRIZE, PRIZE), Image.LANCZOS), name[2:], 88)
