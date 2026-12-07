"""
Builds the Snow Playground's pieces and its item list.

Positions are laid out on the drawing template (art-template-snowman.png at
the repo root): the plain snowman body, Snowman-empty.png, with 400 px of
extra room above it for tall hats, 1086x1848. The board itself is 2200 wide
so two snowmen fit; the template sits a little left of center (SHIFT_X).

Pieces are NOT trusted to be drawn in place (image tools resize and move
things), so every piece is cropped to its content and then fitted to the
snowman by a rule: hats sit on the head, faces center on it, scarves wrap
the neck, buttons run down the middle ball, arms attach at the shoulders.
FIT holds the rule for each piece; tune a number there and re-run to adjust
one.

The board starts empty. The Snowman tab offers the ready-made snowman and
the three snowballs; each snowball's default spot stacks it exactly where
that part of the ready-made snowman is, so every piece fits either way.

Sources:
  - Built-in pieces made from the snowman art already on hand
    (winter/decor/snowman-ref/).
  - New art in winter/playground-ref/ (git-ignored), named
    <category>-<name>.png: e.g. hat-top-hat.png, arms-twig-left.png +
    arms-twig-right.png, sticker-bird.png, background-night.png. A piece
    without a FIT rule gets its category's default. Scarves get a "behind"
    part cut from the back of their loop (or supply <name>-back.png).

Outputs (overwritten):
  winter/playground/pieces/*.webp   cropped pieces at half size
  winter/playground/items.js        window.SNOW_PLAYGROUND_ITEMS

Usage:
    python build-playground.py

Requires: Pillow.
"""

import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

WINTER = Path(__file__).resolve().parent.parent / "winter"
REF = WINTER / "decor" / "snowman-ref"
NEW_ART = WINTER / "playground-ref"
OUT = WINTER / "playground"
PIECES = OUT / "pieces"

BOARD_W, BOARD_H = 2200, 1848
# The snowman (and every FIT number below) is laid out on the 1086-wide
# drawing template, which is shifted right this much onto the wider board.
# A single snowman stands a little left of center (center x ~860), so a
# second one (placed 700 to its right by playground.js) fits fully, with
# room at both edges for standing stickers.
TEMPLATE_W = 1086
SHIFT_X = 317
BODY_TOP = 400  # the body sits this far down the template
SCALE = 0.5  # output pixels per board unit
ALPHA_FLOOR = 40

# Back to front (id, tab label, several-at-once). The "behind" parts of
# pieces (e.g. the back of a scarf) are drawn just before the snowman.
CATEGORIES = [
    ("arms", "Arms", False),
    ("snowman", "Snowman", True),
    ("outfit", "Outfits", False),
    ("buttons", "Buttons", False),  # above outfits, so a tutu never hides them
    ("face", "Faces", False),
    ("nose", "Noses", False),
    ("scarf", "Scarves", False),
    ("hair", "Hair", False),
    ("headwear", "Headwear", False),
    ("hat", "Hats", False),
    ("sticker", "Stickers", True),
]
CATEGORY_IDS = {c[0] for c in CATEGORIES}
# What each worn piece is fitted to. playground.js finds the snowman a piece
# goes on (ready-made or stacked snowballs, wherever they were dragged) and
# moves and scales the piece from this template ball onto that snowman's
# real one: "head" is its top ball, "body" the ball under that. So a
# two-ball snowman, or snowballs of a new size, still get dressed properly.
ANCHOR = {"hat": "head", "headwear": "head", "hair": "head", "face": "head", "nose": "head", "scarf": "head",
          "arms": "body", "buttons": "body", "outfit": "body"}

# Order the tabs appear in (start with the snowman itself).
TAB_ORDER = ["snowman", "hat", "headwear", "hair", "face", "nose", "scarf", "arms", "buttons", "outfit", "sticker"]

# Snowman tab: the ready-made body plus the three balls. Each ball's default
# spot matches that part of the ready-made body (outline measured: head ~453
# wide spanning y 669-1037, middle ~538 wide, base ~756, all centered at
# x 541, base resting on the template's bottom edge). Center x, center y,
# width in board units.
SNOWMAN_PARTS = [
    ("ready-made", "Ready-made snowman", "Snowman-empty.png", None),
    ("base", "Big snowball", "Snowball-big.png", (541, 1446, 756)),
    ("middle", "Middle snowball", "Snowball-middle.png", (541, 1175, 538)),
    ("head", "Head snowball", "Snowball-small.png", (541, 862, 453)),
]

# How each piece is fitted, in board units: its width, and where its
# center ("x") and its top, middle or bottom edge ("y" with "at") go.
# Category defaults first; per-piece entries override them.
FIT = {
    "hat": {"w": 440, "x": 541, "y": 805, "at": "bottom"},
    "headwear": {"w": 460, "x": 541, "y": 740, "at": "middle"},
    "hair": {"w": 600, "x": 541, "y": 590, "at": "top"},
    "face": {"w": 300, "x": 541, "y": 905, "at": "middle"},
    "nose": {"w": 64, "x": 545, "y": 918, "at": "middle"},
    # Scarves are sized to the neck, knotted a little to the side: their
    # tails hang beside the buttons and end partway down the body.
    "scarf": {"w": 370, "x": 590, "y": 985, "at": "top"},
    "buttons": {"w": 88, "x": 528, "y": 1255, "at": "middle"},
    "outfit": {"w": 240, "x": 541, "y": 1080, "at": "middle"},
    # Arms: the left arm's shoulder end is its bottom-right corner, the
    # right arm's is its bottom-left; "x" is that corner's x.
    "arms-left": {"w": 360, "x": 345, "y": 1160, "at": "bottom"},
    "arms-right": {"w": 360, "x": 741, "y": 1160, "at": "bottom"},
    # Built-in pieces from the original snowman art.
    "hat-red-beanie": {"w": 430, "y": 825},
    "face-happy": {"w": 312, "x": 545},
    "nose-carrot": {"w": 140, "x": 622, "y": 905},
    "buttons-coal": {"w": 66, "x": 535, "y": 1300},
    "scarf-red-scarf": {"x": 575},
    # New art, tuned by eye on both the ready-made snowman and the snowballs.
    "hat-blue-beanie": {"w": 455, "y": 830},
    "hat-pink-beanie": {"w": 430, "y": 830},
    "hat-top-hat": {"w": 470, "y": 790},
    "headwear-earmuffs": {"w": 610, "y": 800},
    "headwear-flower-headband": {"w": 480, "y": 735},
    "headwear-pink-bow": {"w": 300, "x": 610, "y": 690},
    "headwear-snowflake-tiara": {"w": 400, "y": 770, "at": "bottom"},
    "hair-braids": {"w": 620},
    "face-lashes": {"w": 470, "x": 541, "y": 853},
    "face-big-grin": {"w": 330},
    "face-sleepy": {"w": 300},
    "nose-berry": {"w": 70},
    "nose-little-carrot": {"w": 105, "x": 585},
    "outfit-flower-pin": {"w": 250, "x": 430, "y": 1185},
    "buttons-colorful": {"w": 100},
    "buttons-flowers": {"w": 104},
    "buttons-hearts": {"w": 104},
    "outfit-tutu": {"w": 700, "y": 1385, "at": "top"},  # at the waist
    "arms-mitten-left": {"w": 430, "x": 350, "y": 1150},
    "arms-mitten-right": {"w": 430, "x": 736, "y": 1150},
}

# Scarf "behind" cut: an ellipse across the back of the loop, as fractions
# of the cropped scarf (center x, center y, radius x, radius y), plus the x
# left of which nothing goes behind (the tails cross in front there).
SCARF_BACK = {
    "default": (0.6, 0.045, 0.29, 0.075, 0.36),
    "red-scarf": (0.65, 0.039, 0.283, 0.073, 0.40),
}

# Pieces drawn flat that should curve around the snowball: shaded darker
# toward their sides (how dark at the very edge), and see-through pieces
# (tulle) keep only this much of their opacity.
ROUNDED = {"outfit-tutu": 0.2}
SEE_THROUGH = {"outfit-tutu": 0.88}

# House style for every worn piece (faces get white_to_alpha instead):
# saturation multiplier, RGB tint multipliers, edge softening in px.
HOUSE = {"saturation": 0.9, "tint": (1.0, 0.985, 0.96), "edge": 1.5}

# Faces drawn with a carrot nose: the carrot is removed so the Noses tab
# decides the nose.
FACES_WITH_CARROT = {"face-lashes", "face-big-grin", "face-sleepy"}

# Friendlier labels than the file names give.
LABELS = {
    "face-happy": "Happy smile",
    "buttons-coal": "Coal buttons",
    "arms-twig": "Twig arms",
    "arms-mitten": "Mitten arms",
    "buttons-colorful": "Colorful buttons",
    "buttons-flowers": "Flower buttons",
    "buttons-hearts": "Heart buttons",
    "face-lashes": "Eyelashes",
    "face-big-grin": "Big grin",
    "face-sleepy": "Sleepy",
    "face-surprised": "Surprised",
    "face-wink": "Wink",
    "hair-curly": "Curly hair",
    "hair-braids": "Two braids",
    "headwear-earmuffs": "Fluffy earmuffs",
    "headwear-flower-headband": "Flower headband",
    "headwear-pink-bow": "Pink bow",
    "headwear-snowflake-tiara": "Snowflake tiara",
    "nose-berry": "Berry nose",
    "nose-coal": "Coal nose",
    "nose-little-carrot": "Little carrot",
    "outfit-flower-pin": "Flower pin",
    "outfit-bow-tie": "Bow tie",
    "outfit-tutu": "Snow tutu",
    "scarf-blue-stripes": "Blue striped scarf",
    "scarf-pink": "Pink scarf",
    "scarf-purple": "Purple scarf",
    "sticker-buttons-scarf": "Buttons in a scarf",
    "sticker-selena-waving": "Selena waving",
    "sticker-snowflake-2": "Sparkly snowflake",
    "sticker-cocoa": "Hot cocoa",
    "sticker-bird": "Red bird",
    "background-fence": "Snowy yard",
    "background-night": "Moonlit night",
    "background-snowy-path": "Snowy path",
}

# Stickers made from art already on the site (src relative to the
# playground folder) with a default width in board units.
BUILT_IN_STICKERS = [
    ("buttons", "Buttons sitting", "../decor/buttons-sit.webp", 420),
    ("selena", "Selena cheering", "../decor/selena-celebrate.webp", 560),
    ("snowball", "Snowball", "../decor/snowball-small.webp", 200),
    ("snow-pile", "Snow pile", "../decor/snow-pile.webp", 460),
]
# New stickers: characters are big and stand on the ground; the rest smaller.
STICKER_WIDTHS = {"sticker-buttons-scarf": 430, "sticker-selena-waving": 420, "sticker-sunny": 400}
STICKER_DEFAULT_W = 260

# Backgrounds are wide; the board is tall, so only a strip shows. "focus" is
# which part of the width to keep in view (0 left .. 1 right).
BACKGROUND_FOCUS = {"night": 0.72, "fence": 0.5, "snowy-path": 0.45}
BACKGROUNDS = [
    {"id": "snowy-day", "label": "Snowy day", "sky": ["#cfe3f5", "#f4f8fc"], "ground": "#ffffff", "stars": False},
    {"id": "sunset", "label": "Winter sunset", "sky": ["#f6c9a8", "#fbe8d6"], "ground": "#fdf8f3", "stars": False},
    {"id": "starry-night", "label": "Starry night", "sky": ["#1d2b4f", "#3c5a8a"], "ground": "#e6eef8", "stars": True},
]


def content_box(img):
    return img.getchannel("A").point(lambda v: 255 if v > ALPHA_FLOOR else 0).getbbox()


def cropped(img):
    return img.crop(content_box(img))


def label_for(item_id):
    if item_id in LABELS:
        return LABELS[item_id]
    return item_id.split("-", 1)[1].replace("-", " ").capitalize()


def save_piece(img, name):
    out = img.resize((max(1, round(img.width * SCALE)), max(1, round(img.height * SCALE))), Image.LANCZOS)
    out.save(PIECES / (name + ".webp"), quality=88, method=6)
    return "pieces/" + name + ".webp"


def fit_for(cat, item_id, side=None):
    rule = dict(FIT[cat + "-" + side] if side else FIT[cat])
    rule.update(FIT.get(item_id + ("-" + side if side else ""), {}))
    rule.setdefault("at", "middle")
    return rule


def fitted(img, name, rule, side=None):
    """Scale a cropped image to the rule's width and place it."""
    w = rule["w"]
    h = w * img.height / img.width
    if side == "left":
        left = rule["x"] - w
    elif side == "right":
        left = rule["x"]
    else:
        left = rule["x"] - w / 2
    left += SHIFT_X
    top = {"top": rule["y"], "middle": rule["y"] - h / 2, "bottom": rule["y"] - h}[rule["at"]]
    src = save_piece(img.resize((round(w), round(h)), Image.LANCZOS), name)
    return {"src": src, "x": round(left), "y": round(top), "w": round(w), "h": round(h)}


def remove_carrot(img):
    """Clear the orange carrot drawn into some faces: the biggest orange
    patch only, so an orange-ish tongue or blush keeps its color."""
    px = img.load()
    w, h = img.size
    orange = set()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a and r > 190 and 70 < g < 175 and b < 110 and r - b > 120:
                orange.add((x, y))
    biggest = set()
    while orange:
        seed = orange.pop()
        blob, todo = {seed}, [seed]
        while todo:
            x, y = todo.pop()
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n in orange:
                    orange.remove(n)
                    blob.add(n)
                    todo.append(n)
        if len(blob) > len(biggest):
            biggest = blob
    # Grow it a little so the carrot's dark outline goes too, then fill the
    # spot with the face's own color just around it (a hole would show as a
    # bright spot where the face is lightly shaded).
    mask = Image.new("L", img.size, 0)
    mpx = mask.load()
    for x, y in biggest:
        mpx[x, y] = 255
    mask = mask.filter(ImageFilter.MaxFilter(9))
    ring = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(7)), mask).load()
    mpx = mask.load()
    around = [px[x, y] for y in range(h) for x in range(w) if ring[x, y] and px[x, y][3] > 200]
    around.sort(key=sum)
    fill = around[len(around) // 2] if around else (255, 255, 255, 0)  # median brightness
    for y in range(h):
        for x in range(w):
            if mpx[x, y]:
                px[x, y] = fill
    # Soften the cut edge so no orange fringe is left behind.
    alpha = img.getchannel("A").filter(ImageFilter.MinFilter(3))
    img.putalpha(alpha)
    return img


def white_to_alpha(img):
    """Turn a face's white "snow" into transparency, keeping how it looks
    over white (like GIMP's color to alpha). Faces were drawn on their own
    patch of snow that never quite matches the snowman; this way the eyes,
    blush and smile print straight onto his own snow."""
    img = img.copy()
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            # Light grey is the face's own snow shading (the Eyelashes face is
            # a whole shaded head): count it as white. Colors (blush) and
            # dark lines (eyes, smile) are kept.
            lo, hi = min(r, g, b), max(r, g, b)
            if lo > 115 and hi - lo < 45:
                lift = min(1.0, (lo - 115) / 60)
                r, g, b = (round(c + (255 - c) * lift) for c in (r, g, b))
            k = max(255 - r, 255 - g, 255 - b) / 255
            if k <= 0:
                px[x, y] = (255, 255, 255, 0)
                continue
            px[x, y] = tuple(round(255 - (255 - c) / k) for c in (r, g, b)) + (round(a * k),)
    return img


def house_style(img):
    """Nudge a piece toward the snowman art: a little less saturated, a
    touch warmer (his snow is creamy, not blue-white), and a softer cut
    edge, so pieces from different sources look like one picture."""
    r, g, b, a = img.split()
    rgb = ImageEnhance.Color(Image.merge("RGB", (r, g, b))).enhance(HOUSE["saturation"])
    tr, tg, tb = HOUSE["tint"]
    r, g, b = rgb.split()
    r, g, b = (ch.point(lambda v, t=t: min(255, round(v * t))) for ch, t in ((r, tr), (g, tg), (b, tb)))
    # Only ever soften the edge inward, so a piece doesn't grow a halo.
    soft = ImageChops.darker(a, a.filter(ImageFilter.GaussianBlur(HOUSE["edge"])))
    return Image.merge("RGBA", (r, g, b, soft))


def rounded(img, edge, opacity=1.0):
    """Shade a piece as if wrapped around a ball: darker (and a little
    bluer, like snow in shadow) toward its left and right sides."""
    img = img.copy()
    px = img.load()
    w, h = img.size
    for x in range(w):
        t = ((2 * x + 1) / w - 1) ** 2  # 0 at the middle, 1 at the sides
        f = 1 - edge * t
        fb = 1 - edge * 0.5 * t
        for y in range(h):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (round(r * f), round(g * f), round(b * fb), round(a * opacity))
    return img


def split_scarf(img, key):
    """Front and back of a scarf: the back of the loop goes behind the
    snowman, so his head hides it and the scarf wraps the neck."""
    fx, fy, frx, fry, fmin = SCARF_BACK.get(key, SCARF_BACK["default"])
    w, h = img.size
    mask = Image.new("L", img.size, 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([fx * w - frx * w, fy * h - fry * h, fx * w + frx * w, fy * h + fry * h], fill=255)
    d.rectangle([0, 0, fmin * w, h], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(3))
    alpha = img.getchannel("A")
    empty = Image.new("L", img.size, 0)
    back = img.copy()
    back.putalpha(Image.composite(alpha, empty, mask))
    front = img.copy()
    front.putalpha(Image.composite(empty, alpha, mask))
    return front, back


def piece_item(cat, key, img, back=None):
    """One single-choice piece, fitted to the snowman."""
    item_id = cat + "-" + key
    rule = fit_for(cat, item_id)
    if cat == "face":
        if item_id in FACES_WITH_CARROT:
            img = remove_carrot(img)
        img = white_to_alpha(img)
    else:
        img = house_style(img)
        if back is not None:
            back = house_style(back)
    if cat == "scarf" and back is None:
        img, back = split_scarf(img, key)
    if item_id in ROUNDED:
        img = rounded(img, ROUNDED[item_id], SEE_THROUGH.get(item_id, 1.0))
    parts = []
    if back is not None:
        # The back is cut from (or drawn on) the same canvas as the front,
        # so it gets the front's exact placement.
        part = fitted(img, item_id, rule)
        bpart = fitted(back.resize(img.size, Image.LANCZOS), item_id + "-back", rule)
        bpart["behind"] = True
        parts = [bpart, part]
    else:
        parts = [fitted(img, item_id, rule)]
    return {"id": item_id, "cat": cat, "label": label_for(item_id), "parts": parts}


def template_ball(key):
    cx, cy, w = next(spot for k, _, _, spot in SNOWMAN_PARTS if k == key)
    return [cx + SHIFT_X, cy, w]


def snowman_items():
    """Each snowman piece lists its balls (center x, center y, width) relative
    to its top-left corner, so playground.js can find the head and body of
    whatever snowman is on the board."""
    items = []
    for key, label, f, spot in SNOWMAN_PARTS:
        img = Image.open(REF / f).convert("RGBA")
        box = content_box(img)
        if spot is None:  # the ready-made body keeps its place on the template
            src = save_piece(img.crop(box), "snowman-" + key)
            x, y, w = box[0] + SHIFT_X, box[1] + BODY_TOP, box[2] - box[0]
        else:
            cx, cy, w = spot
            part = fitted(img.crop(box), "snowman-" + key, {"w": w, "x": cx, "y": cy, "at": "middle"})
            src, x, y = part["src"], part["x"], part["y"]
        keys = ["base", "middle", "head"] if spot is None else [key]
        balls = [[bx - x, by - y, bw] for bx, by, bw in map(template_ball, keys)]
        items.append({"id": "snowman-" + key, "cat": "snowman", "label": label, "src": src, "x": x, "y": y, "w": w,
                      "balls": balls})
    return items


def built_in_items():
    open_ref = lambda f: cropped(Image.open(REF / f).convert("RGBA"))
    items = [
        piece_item("hat", "red-beanie", open_ref("Snowman-hat.png")),
        piece_item("face", "happy", open_ref("snowman-face.png")),
        piece_item("nose", "carrot", open_ref("snowman-nose.png")),
        piece_item("buttons", "coal", open_ref("snowman-center-circle-buttons.png")),
        piece_item("scarf", "red-scarf", open_ref("Snowman-scarf.png")),
    ]
    arms = [fitted(house_style(open_ref(f)), "arms-sticks-" + side, fit_for("arms", "arms-sticks", side), side)
            for f, side in (("snowman-arm-left.png", "left"), ("snowman-arm-right.png", "right"))]
    items.append({"id": "arms-sticks", "cat": "arms", "label": "Stick arms", "parts": arms})
    for key, label, src, width in BUILT_IN_STICKERS:
        items.append({"id": "sticker-" + key, "cat": "sticker", "label": label, "src": src, "w": width})
    return items


def new_art_items():
    items, backgrounds = [], []
    files = sorted(NEW_ART.glob("*.png")) if NEW_ART.exists() else []
    by_stem = {f.stem: f for f in files}
    arm_pairs = {}
    for f in files:
        cat, _, key = f.stem.partition("-")
        if key.endswith("-back"):
            continue  # picked up with its front piece
        if cat == "background":
            img = Image.open(f).convert("RGB")
            backgrounds.append({"id": key, "label": label_for(f.stem), "image": save_piece(img, f.stem),
                                "focus": BACKGROUND_FOCUS.get(key, 0.5)})
            continue
        if cat not in CATEGORY_IDS:
            raise SystemExit(f.name + ": unknown category (use one of %s or background)" % ", ".join(sorted(CATEGORY_IDS)))
        img = cropped(Image.open(f).convert("RGBA"))
        if cat == "sticker":
            w = STICKER_WIDTHS.get(f.stem, STICKER_DEFAULT_W)
            src = save_piece(img.resize((w, round(w * img.height / img.width)), Image.LANCZOS), f.stem)
            items.append({"id": f.stem, "cat": cat, "label": label_for(f.stem), "src": src, "w": w})
            continue
        if cat == "arms":
            base, side = key.rsplit("-", 1)
            if side not in ("left", "right"):
                raise SystemExit(f.name + ": arms come in pairs named arms-<name>-left / arms-<name>-right")
            rule = fit_for("arms", "arms-" + base, side)
            arm_pairs.setdefault(base, []).append(fitted(house_style(img), f.stem, rule, side))
            continue
        back = by_stem.get(f.stem + "-back")
        back_img = Image.open(back).convert("RGBA").crop(content_box(Image.open(f).convert("RGBA"))) if back else None
        items.append(piece_item(cat, key, img, back_img))
    for base, parts in arm_pairs.items():
        items.append({"id": "arms-" + base, "cat": "arms", "label": label_for("arms-" + base), "parts": parts})
    return items, backgrounds


def main():
    PIECES.mkdir(parents=True, exist_ok=True)
    for old in PIECES.glob("*.webp"):
        old.unlink()

    new_items, new_backgrounds = new_art_items()
    items = snowman_items() + built_in_items() + new_items
    data = {
        "board": {"w": BOARD_W, "h": BOARD_H},
        "categories": [dict({"id": c, "label": l, "multi": m}, **({"anchor": ANCHOR[c]} if c in ANCHOR else {}))
                       for c, l, m in CATEGORIES],
        # The template's head and body balls, that worn pieces are fitted to.
        "anchors": {"head": template_ball("head"), "body": template_ball("middle")},
        "tabs": TAB_ORDER,
        "items": items,
        "backgrounds": BACKGROUNDS + new_backgrounds,
    }
    (OUT / "items.js").write_text(
        "/* Generated by seasonal/scripts/build-playground.py -- do not edit by hand. */\n"
        "window.SNOW_PLAYGROUND_ITEMS = " + json.dumps(data, indent=1) + ";\n",
        encoding="utf8",
    )
    print("%d items, %d backgrounds -> %s" % (len(items), len(data["backgrounds"]), (OUT / "items.js").relative_to(WINTER.parent.parent)))


if __name__ == "__main__":
    main()
