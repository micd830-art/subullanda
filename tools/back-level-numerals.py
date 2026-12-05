"""Write the level of each card back as a brush-calligraphy numeral (一, 二, 三) at the bottom centre.

Replaces the old level dots (1, 2 and 3 small dots, white in v5 and black in v5.6) on the green, yellow and
blue backs: the dot area is inpainted, a soft wash of the back's own paper colour is laid down so the ink
reads even over dark brushwork, and the numeral is inked with the Ma Shan Zheng brush font
(SIL Open Font License, tools/fonts/OFL-MaShanZheng.txt; the font is only used to make these images).

Run from anywhere:  python tools/back-level-numerals.py [folder with the backs to start from]
Default source is assets/backs. Output always goes to assets/backs. A back that already carries the
numeral (EXIF marker) is left alone, so running it twice changes nothing.
Needs numpy, opencv-python, Pillow.
"""
from pathlib import Path
import sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / 'tools' / 'fonts' / 'MaShanZheng-Regular.ttf'
MARK = 'subullan:level-numeral'
NUMERAL = {1: '一', 2: '二', 3: '三'}
DOTS = {1: [(542, 1391)], 2: [(515, 1389), (569, 1389)], 3: [(485, 1390), (542, 1390), (600, 1390)]}
CENTRE = (543, 1360)      # centre of the numeral's ink box
SIZE = 150                # font size in px on the 1086x1448 back
INK = np.array([26, 22, 19], np.float32)


def has_mark(path: Path) -> bool:
    try:
        return Image.open(path).getexif().get(0x010E) == MARK
    except Exception:
        return False


def numeral_mask(level: int, shape: tuple[int, int]) -> np.ndarray:
    font = ImageFont.truetype(str(FONT), SIZE)
    canvas = Image.new('L', (shape[1], shape[0]), 0)
    draw = ImageDraw.Draw(canvas)
    l, t, r, b = draw.textbbox((0, 0), NUMERAL[level], font=font)
    # every level uses the same reference box height (三) so the strokes sit at a common baseline band
    _, rt, _, rb = draw.textbbox((0, 0), NUMERAL[3], font=font)
    x = CENTRE[0] - (l + r) / 2
    y = CENTRE[1] - (rt + rb) / 2
    draw.text((x, y), NUMERAL[level], font=font, fill=255)
    return np.asarray(canvas).astype(np.float32) / 255


def paper_colour(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    lum = rgb.mean(-1)
    sel = (alpha > 250) & (lum >= np.percentile(lum[alpha > 250], 85))
    return np.median(rgb[sel], axis=0).astype(np.float32)


def apply(level: int, src: Path, dst: Path) -> None:
    rgba = np.asarray(Image.open(src).convert('RGBA')).copy()
    rgb, alpha = rgba[..., :3].copy(), rgba[..., 3]
    hole = np.zeros(alpha.shape, np.uint8)
    for cx, cy in DOTS[level]:
        cv2.circle(hole, (cx, cy), 22, 255, -1)
    rgb = cv2.inpaint(np.ascontiguousarray(rgb), hole, 7, cv2.INPAINT_TELEA).astype(np.float32)
    glyph = numeral_mask(level, alpha.shape)
    # soft wash in the back's paper colour: the numeral's footprint, widened and feathered
    wash = cv2.dilate((glyph > 0.05).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))).astype(np.float32)
    wash = np.maximum(wash, cv2.dilate(hole, np.ones((9, 9), np.uint8)).astype(np.float32) / 255)
    wash = cv2.GaussianBlur(wash, (0, 0), 13) * 0.86
    paper = paper_colour(rgb, alpha)
    rgb = rgb * (1 - wash[..., None]) + paper * wash[..., None]
    rng = np.random.default_rng(level)
    grain = cv2.GaussianBlur(rng.normal(0, 1, glyph.shape).astype(np.float32), (0, 0), 1.2)
    ink = np.clip(glyph * (0.93 + 0.05 * grain), 0, 1)[..., None]   # a touch of dry-brush unevenness
    rgb = rgb * (1 - ink) + INK * ink
    out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha])
    exif = Image.Exif()
    exif[0x010E] = MARK
    Image.fromarray(out, 'RGBA').save(dst, 'WEBP', lossless=True, quality=100, method=6, exif=exif.tobytes())


def main() -> None:
    source = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'assets' / 'backs'
    for level in (1, 2, 3):
        src, dst = source / f'level{level}.webp', ROOT / 'assets' / 'backs' / f'level{level}.webp'
        if has_mark(src):
            print(f'level{level}: already has its numeral')
            if src != dst:
                dst.write_bytes(src.read_bytes())
            continue
        apply(level, src, dst)
        print(f'level{level}: wrote {NUMERAL[level]}')


if __name__ == '__main__':
    main()
