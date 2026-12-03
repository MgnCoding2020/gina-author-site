"""
Builds the Snow Playground's pieces and its item list.

Everything is positioned on the drawing template (art-template-snowman.png
at the repo root): the plain snowman body, Snowman-empty.png, with 400 px of
extra room above it for tall hats, 1086x1848 in all. A piece's position is
simply where it was drawn on that template, so new art lines up with no
measuring.

The board starts empty. The Snowman tab offers the ready-made snowman and
the three snowballs; each snowball's default spot stacks it exactly where
that part of the ready-made snowman is, so hats and scarves fit either way.

Sources:
  - Built-in pieces made from the snowman art already on hand
    (winter/decor/snowman-ref/), placed by the tables below.
  - New art dropped into winter/playground-ref/ (git-ignored), named
    <category>-<name>.png, e.g. hat-top-hat.png, arms-mittens-left.png +
    arms-mittens-right.png, sticker-bird.png. Snowman pieces drawn on the
    template (1086x1848) or straight on Snowman-empty.png (1086x1448) both
    work. A piece can have an extra <category>-<name>-back.png for the part
    that goes behind the snowman (the back of a scarf, behind the neck).
    Stickers can be any size.

Outputs (overwritten):
  winter/playground/pieces/*.webp   cropped pieces at half size
  winter/playground/items.js        window.SNOW_PLAYGROUND_ITEMS

Usage:
    python build-playground.py

Requires: Pillow.
"""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

WINTER = Path(__file__).resolve().parent.parent / "winter"
REF = WINTER / "decor" / "snowman-ref"
NEW_ART = WINTER / "playground-ref"
OUT = WINTER / "playground"
PIECES = OUT / "pieces"

BOARD_W, BOARD_H = 1086, 1848
BODY_TOP = 400  # the body sits this far down the template
SCALE = 0.5  # output pixels per board unit
ALPHA_FLOOR = 40

# Back to front (id, tab label, several-at-once). The "behind" parts of
# pieces (e.g. the back of a scarf) are drawn just before the snowman.
CATEGORIES = [
    ("arms", "Arms", False),
    ("snowman", "Snowman", True),
    ("buttons", "Buttons", False),
    ("outfit", "Outfits", False),
    ("face", "Faces", False),
    ("nose", "Noses", False),
    ("scarf", "Scarves", False),
    ("hair", "Hair", False),
    ("hat", "Hats", False),
    ("sticker", "Stickers", True),
]
CATEGORY_IDS = {c[0] for c in CATEGORIES}
# Order the tabs appear in (start with the snowman itself).
TAB_ORDER = ["snowman", "hat", "scarf", "face", "nose", "arms", "buttons", "hair", "outfit", "sticker"]

# Snowman tab: the ready-made body plus the three balls. Each ball's default
# spot matches that part of the ready-made body (outline measured: head ~453
# wide, middle ~538, base ~756, all centered at x 541, base resting on the
# template's bottom edge). Center x, center y, width in board units.
SNOWMAN_PARTS = [
    ("ready-made", "Ready-made snowman", "Snowman-empty.png", None),
    ("base", "Big snowball", "Snowball-big.png", (541, 1446, 756)),
    ("middle", "Middle snowball", "Snowball-middle.png", (541, 1175, 538)),
    ("head", "Head snowball", "Snowball-small.png", (541, 862, 453)),
]

# Built-in pieces from the existing snowman art, placed on the body.
# (category, key, label, [(file, center x, center y, width)]).
BUILT_IN = [
    ("hat", "red-beanie", "Red beanie", [("Snowman-hat.png", 541, 590, 430)]),
    ("face", "happy", "Happy smile", [("snowman-face.png", 545, 905, 312)]),
    ("nose", "carrot", "Carrot", [("snowman-nose.png", 622, 905, 140)]),
    ("arms", "sticks", "Stick arms", [("snowman-arm-left.png", 171, 1068, 340), ("snowman-arm-right.png", 911, 1068, 340)]),
    ("buttons", "coal", "Coal buttons", [("snowman-center-circle-buttons.png", 612, 1335, 66)]),
]

# The built-in scarf is split so it wraps the neck: the back of its loop
# (an ellipse across the top, in the cropped scarf's own pixels) goes behind
# the snowman, where the head hides it, and the rest stays in front. Placed
# so the loop's front band (scarf y ~270, x center ~630) sits on the neck.
SCARF = {"file": "Snowman-scarf.png", "width": 450, "neck": (541, 1092), "anchor": (630, 270), "back": (690, 40, 300, 75), "back_min_x": 420}

# Stickers made from art already on the site (src relative to the
# playground folder) with a default width in board units.
BUILT_IN_STICKERS = [
    ("buttons", "Buttons", "../decor/buttons-sit.webp", 420),
    ("selena", "Selena", "../decor/selena-celebrate.webp", 560),
    ("snowball", "Snowball", "../decor/snowball-small.webp", 200),
    ("snowflake", "Snowflake", "../decor/snowflake-a.svg", 160),
    ("star-flake", "Star snowflake", "../decor/snowflake-b.svg", 160),
    ("snow-pile", "Snow pile", "../decor/snow-pile.webp", 460),
]

BACKGROUNDS = [
    {"id": "snowy-day", "label": "Snowy day", "sky": ["#cfe3f5", "#f4f8fc"], "ground": "#ffffff", "stars": False},
    {"id": "sunset", "label": "Winter sunset", "sky": ["#f6c9a8", "#fbe8d6"], "ground": "#fdf8f3", "stars": False},
    {"id": "starry-night", "label": "Starry night", "sky": ["#1d2b4f", "#3c5a8a"], "ground": "#e6eef8", "stars": True},
]


def content_box(img):
    return img.getchannel("A").point(lambda v: 255 if v > ALPHA_FLOOR else 0).getbbox()


def cropped(path):
    img = Image.open(path).convert("RGBA")
    return img.crop(content_box(img))


def label_from(name):
    return name.replace("-", " ").strip().capitalize()


def save_piece(img, name):
    out = img.resize((max(1, round(img.width * SCALE)), max(1, round(img.height * SCALE))), Image.LANCZOS)
    out.save(PIECES / (name + ".webp"), quality=88, method=6)
    return "pieces/" + name + ".webp"


def placed(img, name, cx, cy, width):
    """Scale a cropped image to `width` board units, centered at (cx, cy)."""
    h = width * img.height / img.width
    src = save_piece(img.resize((round(width), round(h)), Image.LANCZOS), name)
    return {"src": src, "x": round(cx - width / 2), "y": round(cy - h / 2), "w": round(width), "h": round(h)}


def template_part(img, name):
    """A piece drawn on the template (or on the plain body's own canvas):
    keep the spot it was drawn at."""
    offset = 0
    if img.size == (BOARD_W, BOARD_H - BODY_TOP):
        offset = BODY_TOP
    elif img.size != (BOARD_W, BOARD_H):
        raise SystemExit(name + ": snowman pieces must be drawn on the template (1086x1848) or Snowman-empty.png (1086x1448)")
    box = content_box(img)
    src = save_piece(img.crop(box), name)
    return {"src": src, "x": box[0], "y": box[1] + offset, "w": box[2] - box[0], "h": box[3] - box[1]}


def snowman_items():
    items = []
    for key, label, f, spot in SNOWMAN_PARTS:
        img = Image.open(REF / f).convert("RGBA")
        if spot is None:  # the ready-made body keeps its place on the template
            part = template_part(img, "snowman-" + key)
        else:
            part = placed(img.crop(content_box(img)), "snowman-" + key, *spot)
        items.append({"id": "snowman-" + key, "cat": "snowman", "label": label, "src": part["src"], "x": part["x"], "y": part["y"], "w": part["w"]})
    return items


def scarf_item():
    img = cropped(REF / SCARF["file"])
    cx, cy, rx, ry = SCARF["back"]
    mask = Image.new("L", img.size, 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
    d.rectangle([0, 0, SCARF["back_min_x"], img.height], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(3))
    alpha = img.getchannel("A")
    empty = Image.new("L", img.size, 0)
    back = img.copy()
    back.putalpha(Image.composite(alpha, empty, mask))
    front = img.copy()
    front.putalpha(Image.composite(empty, alpha, mask))

    s = SCARF["width"] / img.width
    left = SCARF["neck"][0] - SCARF["anchor"][0] * s
    top = SCARF["neck"][1] - SCARF["anchor"][1] * s
    w, h = SCARF["width"], img.height * s
    parts = []
    for part_img, name, behind in ((back, "scarf-red-scarf-back", True), (front, "scarf-red-scarf", False)):
        src = save_piece(part_img.resize((round(w), round(h)), Image.LANCZOS), name)
        part = {"src": src, "x": round(left), "y": round(top), "w": round(w), "h": round(h)}
        if behind:
            part["behind"] = True
        parts.append(part)
    return {"id": "scarf-red-scarf", "cat": "scarf", "label": "Red scarf", "parts": parts}


def main():
    PIECES.mkdir(parents=True, exist_ok=True)
    for old in PIECES.glob("*.webp"):
        old.unlink()

    items = snowman_items()
    for cat, key, label, specs in BUILT_IN:
        parts = []
        for i, (f, cx, cy, w) in enumerate(specs):
            name = "%s-%s%s" % (cat, key, "" if len(specs) == 1 else "-%d" % i)
            parts.append(placed(cropped(REF / f), name, cx, cy, w))
        items.append({"id": cat + "-" + key, "cat": cat, "label": label, "parts": parts})
    items.append(scarf_item())
    for key, label, src, width in BUILT_IN_STICKERS:
        items.append({"id": "sticker-" + key, "cat": "sticker", "label": label, "src": src, "w": width})

    # New art from the playground-ref drop folder.
    backgrounds = list(BACKGROUNDS)
    grouped = {}
    files = sorted(NEW_ART.glob("*.png")) if NEW_ART.exists() else []
    for f in files:
        cat, _, name = f.stem.partition("-")
        if cat == "background":
            backgrounds.append({"id": name, "label": label_from(name), "image": save_piece(Image.open(f).convert("RGBA"), f.stem)})
            continue
        if cat not in CATEGORY_IDS:
            raise SystemExit(f.name + ": unknown category (use one of %s or background)" % ", ".join(sorted(CATEGORY_IDS)))
        img = Image.open(f).convert("RGBA")
        if cat in ("sticker", "snowman"):
            img = img.crop(content_box(img))
            width = 300 if cat == "sticker" else 760
            src = save_piece(img.resize((width, round(width * img.height / img.width)), Image.LANCZOS), f.stem)
            items.append({"id": f.stem, "cat": cat, "label": label_from(name), "src": src, "w": width})
            continue
        # Arms come as -left/-right pairs and any piece may have a -back part;
        # group those under one item.
        key, behind = name, False
        for suffix in ("-left", "-right"):
            if cat == "arms" and key.endswith(suffix):
                key = key[: -len(suffix)]
        if key.endswith("-back"):
            key, behind = key[: -len("-back")], True
        part = template_part(img, f.stem)
        if behind:
            part["behind"] = True
        grouped.setdefault((cat, key), []).append(part)
    for (cat, key), parts in grouped.items():
        items.append({"id": cat + "-" + key, "cat": cat, "label": label_from(key), "parts": parts})

    data = {
        "board": {"w": BOARD_W, "h": BOARD_H},
        "categories": [{"id": c, "label": l, "multi": m} for c, l, m in CATEGORIES],
        "tabs": TAB_ORDER,
        "items": items,
        "backgrounds": backgrounds,
    }
    (OUT / "items.js").write_text(
        "/* Generated by seasonal/scripts/build-playground.py -- do not edit by hand. */\n"
        "window.SNOW_PLAYGROUND_ITEMS = " + json.dumps(data, indent=1) + ";\n",
        encoding="utf8",
    )
    print("%d items, %d backgrounds -> %s" % (len(items), len(backgrounds), (OUT / "items.js").relative_to(WINTER.parent.parent)))


if __name__ == "__main__":
    main()
