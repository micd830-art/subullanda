"""Generate the lightweight images the game actually loads.

The masters in assets/cards, assets/nobles, assets/backs, assets/tokens and
assets/icons stay untouched (print / review quality). This script writes

  assets/sm/...  board, reserve slots, opponent details, home screen
  assets/md/...  enlarged card / noble dialogs

Run from anywhere after changing any master image:

  python tools/make-web-assets.py

Requires Pillow (pip install pillow).
"""
from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'

# (folder, ids, {size_name: (width, height, quality)})
CARD_SIZES = {'sm': (360, 480, 80), 'md': (768, 1024, 82)}
NOBLE_SIZES = {'sm': (300, 300, 80), 'md': (768, 768, 82)}
BACK_SIZES = {'sm': (360, 480, 80)}
RESOURCE_SIZES = {'sm': (160, 160, 85)}


def resize(src: Path, dst: Path, w: int, h: int, quality: int) -> None:
    im = Image.open(src)
    has_alpha = im.mode in ('RGBA', 'LA') or 'transparency' in im.info
    if has_alpha:
        # Premultiply so transparent corners do not bleed dark fringes into the edge.
        im = im.convert('RGBA').convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA')
    else:
        im = im.convert('RGB').resize((w, h), Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=quality, method=4, alpha_quality=100)


def main() -> None:
    manifest = json.loads((ASSETS / 'manifest.json').read_text(encoding='utf-8'))
    jobs = []
    for c in manifest['cards']:
        jobs.append((ASSETS / c['image'], 'cards', c['id'], CARD_SIZES))
    for n in manifest['nobles']:
        jobs.append((ASSETS / n['image'], 'nobles', n['id'], NOBLE_SIZES))
    for level in (1, 2, 3):
        jobs.append((ASSETS / 'backs' / f'level{level}.webp', 'backs', f'level{level}', BACK_SIZES))
    for color in ('white', 'blue', 'green', 'red', 'black', 'gold'):
        jobs.append((ASSETS / 'tokens' / f'{color}.webp', 'tokens', color, RESOURCE_SIZES))
        jobs.append((ASSETS / 'icons' / f'{color}.png', 'icons', color, RESOURCE_SIZES))
    count = 0
    total = 0
    for src, folder, ident, sizes in jobs:
        for size, (w, h, q) in sizes.items():
            dst = ASSETS / size / folder / f'{ident}.webp'
            resize(src, dst, w, h, q)
            count += 1
            total += dst.stat().st_size
    print(f'Wrote {count} web images, {total / 1e6:.1f} MB total.')


if __name__ == '__main__':
    main()
