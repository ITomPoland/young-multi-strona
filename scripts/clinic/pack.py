# Packs the clinic bake for the web (after build-clinic.py): PNG -> WebP in public/studio/clinic,
# the Draco-compressed GLB copied next to them.
import os, shutil
from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SRC = os.path.join(ROOT, "art", "clinic", "out")
DST = os.path.join(ROOT, "public", "studio", "clinic")
os.makedirs(DST, exist_ok=True)
jobs = [
    ("clinic-room.png", "room.webp", None, 82),
    ("clinic-capsule.png", "capsule.webp", None, 85),
    ("clinic-floor.png", "floor-light.webp", 512, 88),  # smooth light: 512 is plenty
    (os.path.join(ROOT, "art/polyhaven/concrete_floor_worn_001/textures/concrete_floor_worn_001_diff_1k.jpg"), "concrete.webp", 512, 80),
]
for src, dst, size, q in jobs:
    im = Image.open(src if os.path.isabs(src) else os.path.join(SRC, src)).convert("RGB")
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    p = os.path.join(DST, dst)
    im.save(p, "WEBP", quality=q, method=6)
    print(dst, im.size, round(os.path.getsize(p) / 1024), "kB")
shutil.copyfile(os.path.join(SRC, "clinic.glb"), os.path.join(DST, "clinic.glb"))
print("clinic.glb", round(os.path.getsize(os.path.join(DST, "clinic.glb")) / 1024), "kB")
