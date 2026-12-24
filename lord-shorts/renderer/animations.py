"""Multi-style 2D / 3D-parallax / kinetic animation engine for lord-shorts.

Each on-screen scene declares an ``anim_style`` (and a ``motion``). This module
turns that into a *distinct* looking background so consecutive scenes read as
varied and dynamic instead of one repeated template:

* ``2d_comic``            crisp 2D layers, halftone dots, ink frame borders,
                          pop-in accent blocks.
* ``3d_parallax``         multi-layer depth (distant backdrop, mid grid /
                          architectural layer, near shaded + tilted focal
                          element) with smooth parallax perspective motion.
* ``kinetic_type``        bold accent blocks + callout underlines with dynamic
                          scale / bounce emphasis.
* ``data_motion``         animated progress / comparison bars, timeline nodes
                          and stat callouts that fill in as the scene plays.
* ``cinematic_spotlight`` moody radial lighting, depth-of-field blur, drifting
                          light particles and a smooth Ken-Burns move.

Heavy layers (gradients, halftone, grids, bars, particles) are baked **once**
per scene and cached; only cheap per-frame transforms (crop / resize / layer
shifts / bar reveal) run in the hot loop, which matters on Termux/Android.
Devanagari Hindi captions are NOT drawn here — the renderer composites those
on top with a Hindi-capable font.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from typing import Optional

from PIL import Image, ImageDraw, ImageFilter


def ease_out_cubic(x: float) -> float:
    return 1.0 - (1.0 - x) ** 3


def ease_out_back(x: float, s: float = 1.7) -> float:
    """Overshoot ease for kinetic 'pop'. x in [0,1]."""
    c1, c2 = s, s + 1
    x = max(0.0, min(1.0, x))
    return 1 + c2 * (x - 1) ** 3 + c1 * (x - 1) ** 2


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _gradient(w: int, h: int, top: tuple, bottom: tuple) -> Image.Image:
    """Vertical RGB gradient, built via a 1px bar + resize (fast on Termux)."""
    bar = Image.new("RGB", (1, h))
    px = bar.load()
    tr, tg, tb = top
    br, bg, bb = bottom
    span = max(h - 1, 1)
    for y in range(h):
        f = y / span
        px[0, y] = (
            int(tr + (br - tr) * f),
            int(tg + (bg - tg) * f),
            int(tb + (bb - tb) * f),
        )
    return bar.resize((w, h), Image.BILINEAR)


def _vignette(w: int, h: int, strength: int = 90) -> Image.Image:
    """Darken the corners (moody framing). Returns an RGBA overlay."""
    ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    r = int(min(w, h) * 0.95)
    cx, cy = w // 2, int(h * 0.42)
    d.ellipse([cx - r, cy - r, cx + r, cy + r],
              fill=(0, 0, 0, strength), outline=None)
    ov = ov.filter(ImageFilter.GaussianBlur(int(w * 0.12)))
    return ov


def _halftone_tile(size: int, dot: int, color: tuple) -> Image.Image:
    """A repeating halftone / print-dot pattern tile."""
    tile = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    for yy in range(0, size, size // 2 + 1):
        for xx in range(0, size, size // 2 + 1):
            d.ellipse([xx - dot, yy - dot, xx + dot, yy + dot],
                      fill=(*color, 26))
    return tile


def _stars(w: int, h: int, n: int, rng: random.Random,
           accent: tuple) -> Image.Image:
    """Scattered light-particle field for the cinematic style."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for _ in range(n):
        x = rng.randrange(0, w)
        y = rng.randrange(0, h)
        r = rng.randint(1, 4)
        a = rng.randint(40, 150)
        col = accent if rng.random() < 0.4 else (255, 255, 255)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(*col, a))
    return layer


def _grid(w: int, h: int, accent: tuple, spacing: int = 90,
          alpha: int = 22) -> Image.Image:
    """Faint perspective grid, used as the mid-depth parallax layer."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for y in range(0, h, spacing):
        d.line([(0, y), (w, y)], fill=(*accent, alpha), width=1)
    for x in range(0, w, spacing):
        d.line([(x, 0), (x, h)], fill=(*accent, alpha // 2), width=1)
    return layer


def _orb(w: int, h: int, accent: tuple, cx: float, cy: float,
         radius: float) -> Image.Image:
    """A shaded, softly-lit sphere (the 3D 'focal element')."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    x0, y0 = int(cx - radius), int(cy - radius)
    x1, y1 = int(cx + radius), int(cy + radius)
    d = ImageDraw.Draw(layer)
    # base
    d.ellipse([x0, y0, x1, y1], fill=(*accent, 200))
    # bottom shadow (darker)
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([x0, y0, x1, y1], fill=(0, 0, 0, 120))
    sh = sh.filter(ImageFilter.GaussianBlur(int(radius * 0.4)))
    # light source: top-left highlight
    hl = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hr = int(radius * 0.5)
    ImageDraw.Draw(hl).ellipse([x0 + int(radius * 0.25),
                                 y0 + int(radius * 0.25),
                                 x0 + int(radius * 0.25) + hr,
                                 y0 + int(radius * 0.25) + hr],
                                fill=(255, 255, 255, 150))
    hl = hl.filter(ImageFilter.GaussianBlur(int(radius * 0.35)))
    layer = Image.alpha_composite(layer, sh)
    layer = Image.alpha_composite(layer, hl)
    return layer


def _bars(w: int, h: int, rng: random.Random, accent: tuple,
          n: int = 4) -> Image.Image:
    """Comparison / progress bars that fill left->right (revealed by motion).

    The full bars are baked here; the scene reveal clips this layer each
    frame so the bars appear to grow with the narration.
    """
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    left = int(w * 0.12)
    right = int(w * 0.86)
    bw = right - left
    top = int(h * 0.40)
    gap = int(h * 0.075)
    bar_h = int(h * 0.045)
    for i in range(n):
        y = top + i * gap
        frac = rng.uniform(0.35, 1.0)
        # track
        d.rounded_rectangle([left, y, right, y + bar_h],
                            radius=bar_h // 2,
                            fill=(255, 255, 255, 40))
        # fill (accent) - will be revealed
        fill_w = int(bw * frac)
        d.rounded_rectangle([left, y, left + fill_w, y + bar_h],
                            radius=bar_h // 2,
                            fill=(*accent, 235))
        # a stat tick label placeholder (small square), drawn on the left
        d.rectangle([left - 44, y + bar_h // 2 - 14,
                      left - 10, y + bar_h // 2 + 14],
                    fill=(255, 255, 255, 90))
    return layer


def _accent_block(w: int, h: int, accent: tuple, rng: random.Random) -> Image.Image:
    """Kinetic-type signature: a bold accent callout bar + a soft accent block.

    Kept as thin bars / outlines (not a large filled rectangle) so it frames
    the caption rather than colliding with it.
    """
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # a short bold "callout" tick in the upper-left
    d.rectangle([int(w * 0.10), int(h * 0.30), int(w * 0.34),
                 int(h * 0.335)], fill=(*accent, 235))
    # a subtle full-width accent rule near the bottom third
    d.rectangle([int(w * 0.10), int(h * 0.66), int(w * 0.90),
                 int(h * 0.6625)], fill=(*accent, 110))
    return layer


# ---------------------------------------------------------------------------
# Motion transforms (applied to a baked composite each frame)
# ---------------------------------------------------------------------------

def _motion_offset(motion: str, progress: float, w: int, h: int) -> tuple[int, int, float, float]:
    """Return (ox, oy, zoom, rot_deg) for a given motion at `progress` (0..1)."""
    p = progress
    if motion == "zoom_in":
        return 0, 0, 0.09 * p, 0.0
    if motion == "pan_left_right":
        # drift right over time with a small amount of zoom
        return int((p - 0.5) * w * 0.06), 0, 0.04, 0.0
    if motion == "tilt_3d":
        return 0, int(-12 * p), 0.05 * p, -5.0 * p
    if motion == "punch_pop":
        # quick punch in then settle: use back-ease on the first 30%, rest idle
        e = ease_out_back(min(1.0, p / 0.30))
        return 0, 0, 0.14 * e, 0.0
    if motion == "orbit_drift":
        a = math.sin(p * math.pi * 2 * 0.5)  # slow half-orbit
        return int(a * w * 0.03), int(math.cos(p * math.pi * 2 * 0.5) * h * 0.02), \
            0.05, -3.0 * math.sin(p * math.pi)
    return 0, 0, 0.05 * p, 0.0  # default gentle zoom


def _apply_motion(img: Image.Image, w: int, h: int,
                  ox: int, oy: int, zoom: float, rot: float,
                  overscan: int = 4) -> Image.Image:
    """Crop-zoom-pan a baked layer into the 1080x1920 frame.

    The layer is baked slightly larger than the frame so panning never
    exposes empty edges.
    """
    if rot:
        img = img.rotate(rot, resample=Image.BICUBIC, expand=False)
    scale = 1.0 + max(zoom, 0.0) + overscan * 0.001
    cw, ch = int(w / scale), int(h / scale)
    cx = (img.width - cw) // 2 + ox
    cy = (img.height - ch) // 2 + oy
    cx = max(0, min(cx, img.width - cw))
    cy = max(0, min(cy, img.height - ch))
    crop = img.crop((cx, cy, cx + cw, cy + ch))
    if crop.size != (w, h):
        crop = crop.resize((w, h), Image.BILINEAR)
    return crop


# ---------------------------------------------------------------------------
# Scene
# ---------------------------------------------------------------------------

@dataclass
class Scene:
    """A single on-screen scene with a baked-in, style-specific look.

    ``frame(progress)`` returns the fully-composited (but caption-free) RGB
    background for that fraction of the scene's duration.
    """
    style: str
    motion: str
    w: int
    h: int
    accent: tuple
    base: Image.Image
    # optional extra layers (parallax far->near) and dynamic layers
    layers: list = field(default_factory=list)
    bars: Optional[Image.Image] = None
    depth: list = field(default_factory=list)   # parallax shift multipliers

    def frame(self, progress: float) -> Image.Image:
        w, h = self.w, self.h
        p = max(0.0, min(1.0, progress))
        comp = self.base.copy()

        if self.style == "3d_parallax":
            # Composite depth layers, each drifting by its own factor.
            ox, oy, zoom, _ = _motion_offset(self.motion, p, w, h)
            for layer, depth in zip(self.layers, self.depth):
                shift_x = int(depth * ox * 3 + depth * w * 0.02 * p)
                shift_y = int(depth * oy * 2)
                shifted = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                shifted.paste(layer, (-shift_x, -shift_y))
                comp = Image.alpha_composite(comp, shifted)
        else:
            # A single Ken-Burns drift over the base.
            ox, oy, zoom, rot = _motion_offset(self.motion, p, w, h)
            if self.style == "kinetic_type":
                # bounce the accent emphasis in the first third
                e = ease_out_back(min(1.0, p / 0.30))
                zoom += 0.06 * e
            comp = _apply_motion(comp, w, h, ox, oy, zoom, rot)

        # Cinematic: gently pulse the spotlight via a radial glow.
        if self.style == "cinematic_spotlight":
            glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            d = ImageDraw.Draw(glow)
            cx = int(w * (0.34 + 0.32 * p))
            cy = int(h * 0.30)
            r = int(w * 0.62)
            d.ellipse([cx - r, cy - r, cx + r, cy + r],
                      fill=(*self.accent, int(20 + 12 * math.sin(p * math.pi))))
            glow = glow.filter(ImageFilter.GaussianBlur(int(w * 0.18)))
            comp = Image.alpha_composite(comp.convert("RGBA"), glow)

        # Data motion: reveal the bars as the scene plays.
        if self.bars is not None:
            reveal = int(self.bars.width * ease_out_cubic(p))
            shown = self.bars.crop((0, 0, reveal, self.bars.height))
            pad = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            pad.paste(shown, (0, 0))
            comp = Image.alpha_composite(comp.convert("RGBA"), pad)

        # Comic: a subtle punch scale on the very first 15% for emphasis.
        if self.style == "2d_comic" and p < 0.15:
            s = 1.0 + 0.04 * (1 - p / 0.15)
            comp = comp.resize((int(w * s), int(h * s)), Image.BILINEAR)
            cx = (comp.width - w) // 2
            cy = (comp.height - h) // 2
            comp = comp.crop((cx, cy, cx + w, cy + h))

        return comp.convert("RGB")


# ---------------------------------------------------------------------------
# Builders (one per anim_style) — bake the heavy layers, return a Scene
# ---------------------------------------------------------------------------

def _common_base(style: str, top: tuple, bottom: tuple, accent: tuple,
                 w: int, h: int, rng: random.Random) -> Image.Image:
    base = _gradient(w, h, top, bottom).convert("RGBA")
    if style in ("3d_parallax", "cinematic_spotlight"):
        base = Image.alpha_composite(base, _vignette(w, h,
                                                      120 if style == "cinematic_spotlight" else 70))
    return base


def build_scene(style: str, motion: str, palette: tuple,
                seed: int, w: int, h: int) -> Scene:
    """Bake the layers for one scene and return its ``Scene`` object."""
    top, bottom, accent = palette
    rng = random.Random(seed)

    valid_style = style if style in (
        "2d_comic", "3d_parallax", "kinetic_type", "data_motion",
        "cinematic_spotlight") else "kinetic_type"
    motion = motion if motion in (
        "zoom_in", "pan_left_right", "tilt_3d", "punch_pop", "orbit_drift") \
        else "zoom_in"

    base = _common_base(valid_style, top, bottom, accent, w, h, rng)

    layers: list[Image.Image] = []
    depth: list[float] = []
    bars: Optional[Image.Image] = None

    if valid_style == "2d_comic":
        # halftone print dots baked across the frame
        tile = _halftone_tile(96, 5, accent)
        ht = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ty, tx = 0, 0
        while ty < h:
            tx = 0
            while tx < w:
                ht.paste(tile, (tx, ty), tile)
                tx += tile.width
            ty += tile.height
        base = Image.alpha_composite(base, ht)
        # ink frame border + pop accent block
        d = ImageDraw.Draw(base)
        m = 46
        d.rounded_rectangle([m, m, w - m, h - m], radius=40,
                            outline=(255, 255, 255, 235), width=10)
        d.rounded_rectangle([m + 20, m + 20, w - m - 20, h - m - 20],
                            radius=30, outline=(*accent, 120), width=4)
        base = Image.alpha_composite(base, _accent_block(w, h, accent, rng))

    elif valid_style == "3d_parallax":
        # far backdrop is the base gradient; mid grid + near orb as layers
        grid = _grid(w, h, accent, spacing=96, alpha=34)
        orb = _orb(w, h, accent, cx=w * 0.5, cy=h * 0.36,
                   radius=w * 0.30)
        layers = [grid, orb]
        depth = [0.35, 0.9]

    elif valid_style == "kinetic_type":
        base = Image.alpha_composite(base, _accent_block(w, h, accent, rng))

    elif valid_style == "data_motion":
        bars = _bars(w, h, rng, accent, n=4)

    elif valid_style == "cinematic_spotlight":
        base = Image.alpha_composite(base, _stars(w, h, 90, rng, accent))
        orb = _orb(w, h, accent, cx=w * 0.5, cy=h * 0.34,
                   radius=w * 0.26)
        base = Image.alpha_composite(base, orb)

    return Scene(
        style=valid_style,
        motion=motion,
        w=w,
        h=h,
        accent=accent,
        base=base,  # keep RGBA so parallax/cinematic alpha composites work
        layers=layers,
        bars=bars,
        depth=depth,
    )


def frame_for_scene(scene: Scene, progress: float,
                    fallback_bg: Optional[Image.Image] = None) -> Image.Image:
    """Return the caption-free RGB frame for `progress`.

    If a style build failed and `fallback_bg` is provided, use it instead.
    """
    try:
        return scene.frame(progress)
    except Exception:  # noqa: BLE001 - never let a style break the render
        return (fallback_bg.copy() if fallback_bg is not None
                else scene.base.copy()).convert("RGB")
