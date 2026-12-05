"""Generate the hanji (Korean mulberry paper) background and the brush-lettering logo.

  assets/ui/hanji-fiber.webp    768x768 seamless tile: ivory paper, mottling, mulberry fibres, bark flecks
  assets/ui/hanji-crumple.webp  1024x1024 grey relief map (128 = flat) blended over the tile for soft creases
  assets/ui/subullan-logo.webp  the "수불란다" brush lettering lifted from the level-2 card back, ink on transparent

Run from anywhere:  python tools/make-ui-assets.py   (needs numpy, opencv-python, Pillow)
The output is deterministic (fixed seeds).
"""
from pathlib import Path
import numpy as np
import cv2
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'ui'


def periodic_noise(n: int, beta: float, rng: np.random.Generator) -> np.ndarray:
    """1/f^beta noise that wraps at the edges (built in the frequency domain)."""
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fy, fx = np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None, :]
    r = np.sqrt(fx * fx + fy * fy)
    r[0, 0] = 1
    f /= r ** beta
    f[0, 0] = 0
    out = np.real(np.fft.ifft2(f))
    return (out - out.mean()) / out.std()


def fiber_tile(n: int = 768) -> Image.Image:
    rng = np.random.default_rng(20261205)
    base = np.array([241.0, 234.0, 219.0])
    mott = periodic_noise(n, 1.7, rng) * 3.4 + periodic_noise(n, 0.7, rng) * 1.1
    img = base[None, None, :] + mott[..., None] * np.array([1.0, 1.0, 1.2])
    s = 2  # draw fibres at 2x and downsample for soft anti-aliased strands
    layers = {k: np.zeros((n * s, n * s), np.uint8) for k in ('light', 'dark')}
    for _ in range(1150):
        x, y = rng.uniform(0, n, 2)
        ang = rng.uniform(0, np.pi)
        length = rng.uniform(18, 150)
        bend = rng.normal(0, 0.012)
        pts = []
        for _step in range(int(length / 3)):
            pts.append((x, y))
            ang += bend + rng.normal(0, 0.03)
            x += 3 * np.cos(ang)
            y += 3 * np.sin(ang)
        pts = np.array(pts) * s
        kind = 'light' if rng.random() < 0.58 else 'dark'
        value = int(rng.uniform(70, 255))
        thick = 1 if rng.random() < 0.8 else 2
        for ox in (-n * s, 0, n * s):
            for oy in (-n * s, 0, n * s):
                cv2.polylines(layers[kind], [np.round(pts + (ox, oy)).astype(np.int32)], False, value, thick, cv2.LINE_AA)
    light = cv2.resize(layers['light'], (n, n), interpolation=cv2.INTER_AREA) / 255.0
    dark = cv2.resize(layers['dark'], (n, n), interpolation=cv2.INTER_AREA) / 255.0
    img += light[..., None] * 9.0
    img -= dark[..., None] * np.array([11.0, 12.0, 14.0])
    for _ in range(55):  # bark flecks
        cx, cy = rng.uniform(0, n, 2)
        rx, ry = rng.uniform(0.6, 1.8), rng.uniform(0.5, 1.2)
        mask = np.zeros((n, n), np.float32)
        tilt = rng.uniform(0, 180)
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                cv2.ellipse(mask, (int(cx) + ox, int(cy) + oy), (max(1, int(rx)), max(1, int(ry))), tilt, 0, 360, 1.0, -1, cv2.LINE_AA)
        a = mask[..., None] * rng.uniform(0.18, 0.4)
        img = img * (1 - a) + np.array([128.0, 102.0, 76.0]) * a
    img += rng.normal(0, 1.2, img.shape)
    img = cv2.GaussianBlur(np.pad(img, ((8, 8), (8, 8), (0, 0)), mode='wrap'), (0, 0), 0.45)[8:-8, 8:-8]  # blur across the seam
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def crumple_map(n: int = 1024) -> Image.Image:
    """Lightly crumpled sheet: flat-shaded facets (Voronoi cells, each tilted a little) whose edges read as creases."""
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(1592)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    grid = np.column_stack([xx.ravel(), yy.ravel()])
    light = np.array([-0.45, -0.6, 0.66])
    light /= np.linalg.norm(light)
    shade = np.zeros((n, n), np.float32)
    creases = np.zeros((n, n), np.float32)
    for cells, tilt, weight in ((70, 0.34, 1.0), (300, 0.26, 0.6), (1300, 0.15, 0.3)):
        seeds = rng.uniform(-0.05 * n, 1.05 * n, (cells, 2))
        seeds[:, 0] *= 1.0
        _, idx = cKDTree(seeds).query(grid)
        normals = np.column_stack([rng.normal(0, tilt, cells), rng.normal(0, tilt, cells), np.ones(cells)])
        normals /= np.linalg.norm(normals, axis=1, keepdims=True)
        lit = normals @ light
        cell = idx.reshape(n, n)
        shade += weight * (lit[cell] - lit.mean())
        edge = np.zeros((n, n), np.float32)  # fold lines where two facets meet
        edge[:, 1:] += cell[:, 1:] != cell[:, :-1]
        edge[1:, :] += cell[1:, :] != cell[:-1, :]
        creases += weight * np.minimum(edge, 1)
    shade = cv2.GaussianBlur(shade, (0, 0), 0.8)
    shade /= np.percentile(np.abs(shade), 99.5) + 1e-6
    shade -= cv2.GaussianBlur(creases, (0, 0), 0.7) * 0.55
    grey = 128 + np.clip(shade, -1.2, 1) * 40
    r = np.sqrt((xx / n - 0.5) ** 2 + (yy / n - 0.5) ** 2)
    grey -= np.clip(r - 0.45, 0, None) * 50  # faint edge vignette
    return Image.fromarray(np.clip(grey, 0, 255).astype(np.uint8)).convert('RGB')


def logo() -> Image.Image:
    src = np.asarray(Image.open(ROOT / 'assets' / 'backs' / 'level2.webp').convert('RGB')).astype(np.float32)
    crop = src[500:930, 80:1000]  # lettering band between the chrysanthemums
    lum = 0.299 * crop[..., 0] + 0.587 * crop[..., 1] + 0.114 * crop[..., 2]
    paper = lum.copy()
    paper[lum < 150] = np.median(lum[lum > 150])
    paper = cv2.GaussianBlur(paper, (0, 0), 25)
    alpha = np.clip((paper - lum) / (paper - 24.0), 0, 1)
    alpha = np.clip((alpha - 0.12) / 0.78, 0, 1) ** 0.9
    core = (lum < 95).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(core, 8)
    keep = np.zeros_like(core)
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        enters_from_edge = x <= 1 or y <= 1 or x + w >= core.shape[1] - 1 or y + h >= core.shape[0] - 1
        if area >= 60 and not enters_from_edge:  # petals and leaves reach in from the crop edges
            keep[labels == i] = 1
    alpha *= cv2.dilate(keep, np.ones((9, 9), np.uint8))
    ys, xs = np.where(alpha > 0.05)
    pad = 12
    alpha = alpha[max(ys.min() - pad, 0):ys.max() + pad, max(xs.min() - pad, 0):xs.max() + pad]
    rgba = np.zeros(alpha.shape + (4,), np.uint8)
    rgba[..., :3] = (31, 26, 22)
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(rgba)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    fiber_tile().save(OUT / 'hanji-fiber.webp', 'WEBP', quality=82, method=6)
    crumple_map().save(OUT / 'hanji-crumple.webp', 'WEBP', quality=70, method=6)
    logo().save(OUT / 'subullan-logo.webp', 'WEBP', quality=90, alpha_quality=100, method=6)
    for f in sorted(OUT.glob('*.webp')):
        print(f.name, Image.open(f).size, f'{f.stat().st_size / 1e3:.0f} KB')


if __name__ == '__main__':
    main()
