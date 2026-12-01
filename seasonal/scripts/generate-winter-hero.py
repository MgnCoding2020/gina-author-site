"""
Builds the snowy winter version of the homepage hero art (images/logo.webp):
snow resting on top of the leaves and branches, and a soft drift around the
base of the tree. seasonal.js swaps it in during winter (and back when
decorations are turned off), so it lines up exactly with the original and
floats with it.

How the snow is placed: leaf and branch pixels are found by color, and
anywhere one of them has open space directly above it counts as a top
surface. Snow is built up on those surfaces, rounded off, and given a faint
blue underside so it reads as snow on the cream page.

Usage:
    python generate-winter-hero.py

Requires: Pillow.
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent.parent
SRC = ROOT / "images" / "logo.webp"
OUT = ROOT / "seasonal" / "winter" / "decor" / "hero-snow.webp"

SNOW = (252, 253, 255)
SNOW_SHADE = (205, 222, 240)


def surface_mask(img):
    """Leaves (green) and branches/trunk (brown), fully painted pixels only,
    so the pale watercolor wash behind the canopy doesn't count."""
    px = img.load()
    mask = Image.new("L", img.size, 0)
    mp = mask.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a < 235:
                continue
            leaf = g > r + 6 and g > b + 18 and g < 205
            bark = r > g + 12 and g > b + 8 and r < 215
            if leaf or bark:
                mp[x, y] = 255
    return mask


# Only the canopy and branches get snow on top; the puppy and leash below
# stay clear (his brown outline would otherwise read as "branch").
CANOPY_BOTTOM = 420
PUPPY_BOX = (470, 380, 716, 585)

# Horizontal smoothing kernel: favors long, flat-ish top edges (where snow
# would actually settle) over steep edges and specks.
FLAT = ImageFilter.Kernel((5, 5), [0] * 10 + [1] * 5 + [0] * 10, scale=5)


def snow_caps(mask):
    d = ImageDraw.Draw(mask)
    d.rectangle([0, CANOPY_BOTTOM, mask.width, mask.height], fill=0)
    d.rectangle(PUPPY_BOX, fill=0)
    # Top surfaces: painted pixels with nothing painted a few pixels above.
    tops = ImageChops.subtract(mask, ImageChops.offset(mask, 0, 4))
    for _ in range(3):
        tops = tops.filter(FLAT)
    tops = tops.point(lambda v: 255 if v > 150 else 0)
    # Build each kept edge up into a soft, rounded cap sitting on top.
    cap = ImageChops.offset(tops.filter(ImageFilter.MaxFilter(5)), 0, -2)
    cap = cap.filter(ImageFilter.GaussianBlur(2)).point(lambda v: 255 if v > 100 else 0)
    return cap.filter(ImageFilter.GaussianBlur(0.8))


def drift(size):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    # A low, lumpy drift heaped around the trunk and tapering out to both
    # sides; it stops short of the puppy, whose paws stay visible.
    for box in (
        (205, 548, 470, 640),
        (150, 562, 300, 640),
        (380, 560, 520, 640),
        (80, 572, 220, 640),
        (500, 576, 560, 640),
    ):
        d.ellipse(box, fill=255)
    return m.filter(ImageFilter.GaussianBlur(3)).point(lambda v: 255 if v > 120 else 0).filter(ImageFilter.GaussianBlur(1.2))


def paint(base, mask, shade_px=3):
    """White snow with a slightly blue lower edge."""
    shade = ImageChops.subtract(mask, ImageChops.offset(mask, 0, -shade_px))
    layer = Image.new("RGBA", base.size, SNOW + (0,))
    layer.putalpha(mask)
    shade_layer = Image.new("RGBA", base.size, SNOW_SHADE + (0,))
    shade_layer.putalpha(shade.filter(ImageFilter.GaussianBlur(shade_px / 2)).point(lambda v: v * 6 // 10))
    base.alpha_composite(layer)
    base.alpha_composite(shade_layer)


def main():
    img = Image.open(SRC).convert("RGBA")
    out = img.copy()
    paint(out, snow_caps(surface_mask(img)))
    paint(out, drift(img.size), shade_px=14)
    out.save(OUT, quality=90, method=6)
    print("wrote", OUT.relative_to(ROOT), out.size)


if __name__ == "__main__":
    main()
