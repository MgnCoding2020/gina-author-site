"""
Turns the raw winter reference art (seasonal/winter/decor/*-ref/, git-ignored)
into the small webp files the site actually loads.

Two kinds of output:

1. Maze icons (MAZE_POSES): the first batch of character poses. Each
   character's poses are cropped with ONE shared box (the union of every
   pose's visible area), so they keep the same scale and feet line.

2. Snowman-scene sprites (SCENE): everything the animated scene uses, all at
   ONE shared scale so the page can place them together without per-image
   fudging. Selena's lifting pose is the reference (480 px tall, about 2x
   her on-screen size). The other sources were drawn at different sizes, so
   each has a factor that brings it to that scale (measured below). Strips
   of animation frames are split into equal frames and cropped with one box
   per strip, so the frames stay registered and the cycle doesn't wobble.

Snowman parts and snow effects (PARTS) are cropped to their own content and
sized by the page.

Usage:
    python process-winter-decor.py

Requires: Pillow.
"""

from pathlib import Path

from PIL import Image, ImageFilter

DECOR = Path(__file__).resolve().parent.parent / "winter" / "decor"

# Pixels fainter than this are treated as empty when finding crop boxes
# (the source PNGs carry a faint alpha haze out to the canvas edge).
ALPHA_FLOOR = 40

# output name -> source file, per character group
MAZE_POSES = {
    "selena": {
        "selena-stand": "Selena-Standing.png",
        "selena-push-1": "Selena-Pushing-motion.png",
        "selena-push-2": "Selena-pushing-right.png",
        "selena-toss": "Selena-tossing-snow.png",
    },
    "buttons": {
        "buttons-walk": "Buttons-walking-with-Selena.png",
        "buttons-jump": "Buttons-jump.png",
    },
}
MAZE_POSE_HEIGHT = 480

# Output px per source px for the lifting/tossing/scooping set (same canvas,
# same drawing scale): makes the lifting pose 480 px tall.
SCENE_SCALE = 480 / 1234

# name -> (ref folder, source, scale factor, frames in strip, remove haze)
#   - Pushing strip: matched to the lifting pose by pom-pom size (about 108
#     vs 200 source px), not height, because she leans while pushing. Its
#     drawn snowball is erased afterwards (see erase_pushed_ball).
#   - Buttons: sized so his head matches between the trot strips and the
#     sitting pose, at about puppy-to-Selena proportions.
#   - Snowballs: the big one builds a base about half Selena's height, so
#     the finished snowman stands roughly as tall as she does.
SCENE = {
    "selena-pushing": ("selena-ref", "Selena-pushing-frames.png", SCENE_SCALE * 200 / 108, 4, True),
    "selena-lift": ("selena-ref", "Selena-lifting.png", SCENE_SCALE, 1, False),
    "selena-scoop": ("selena-ref", "Selena-scooping.png", SCENE_SCALE, 1, False),
    "selena-celebrate": ("selena-ref", "Selena-tossing.png", SCENE_SCALE, 1, False),
    "buttons-trot-right": ("buttons-ref", "Buttons-follow-right.png", 0.45, 4, False),
    "buttons-trot-left": ("buttons-ref", "Buttons-following-left.png", 0.45, 4, False),
    "buttons-sit": ("buttons-ref", "Buttons-watching-Selena-toss-snow.png", 0.22, 1, False),
    "snowball-big": ("snowman-ref", "Snowball-big.png", 0.205, 1, False),
    "snowball-middle": ("snowman-ref", "Snowball-middle.png", 0.205, 1, False),
    "snowball-small": ("snowman-ref", "Snowball-small.png", 0.205, 1, False),
}

# output name -> (source file, long side in px)
PARTS = {
    "snowman-body": ("Snowman-empty.png", 480),
    "snowman-finished": ("Finished-Snowman.png", 480),
    "snowman-hat": ("Snowman-hat.png", 240),
    "snowman-scarf": ("Snowman-scarf.png", 240),
    "snowman-arm-left": ("snowman-arm-left.png", 200),
    "snowman-arm-right": ("snowman-arm-right.png", 200),
    "snowman-buttons": ("snowman-center-circle-buttons.png", 160),
    "snowman-face": ("snowman-face.png", 200),
    "snowman-nose": ("snowman-nose.png", 120),
    "snow-pile": ("snow-pile.png", 360),
    "snow-toss": ("snow-toss.png", 240),
}


def content_box(img):
    alpha = img.getchannel("A").point(lambda v: 255 if v > ALPHA_FLOOR else 0)
    return alpha.getbbox()


def union(boxes):
    return (
        min(b[0] for b in boxes),
        min(b[1] for b in boxes),
        max(b[2] for b in boxes),
        max(b[3] for b in boxes),
    )


def remove_haze(img):
    """The pushing strip has a soft, semi-transparent snowy haze behind the
    figures that would show as a pale cloud on the page. The figures
    themselves are almost fully opaque, so keep only that, with a short
    ramp to keep edges smooth."""
    alpha = img.getchannel("A").point(lambda v: 0 if v <= 230 else (255 if v >= 250 else (v - 230) * 255 // 20))
    img = img.copy()
    img.putalpha(alpha)
    return img


# Where the drawn snowball sits in the scaled pushing frames (center, radius).
# The page rolls its own snowballs (any size, actually turning), so the
# drawn one is erased, leaving Selena pushing with empty mittens.
PUSH_BALL = (300, 311, 95)


def erase_pushed_ball(img):
    px = img.load()
    w, h = img.size
    red = Image.new("L", img.size, 0)
    rp = red.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 150 and r > 140 and r - g > 50 and r - b > 50:
                rp[x, y] = 255
    # Never touch the mittens (or their white snowflake pattern).
    guard = red.filter(ImageFilter.MaxFilter(7)).load()
    cx, cy, radius = PUSH_BALL
    for y in range(h):
        for x in range(150, w):
            r, g, b, a = px[x, y]
            if a == 0 or guard[x, y]:
                continue
            d2 = (x - cx) ** 2 + (y - cy) ** 2
            hi, lo = max(r, g, b), min(r, g, b)
            snowy = hi > 120 and (hi - lo < 60 or b > r + 10)
            outline = hi > 160 and b > r + 8  # the ball's pale blue outline
            ground = y > radius + cy - 14 and x > 185
            if (d2 <= radius**2 and snowy) or (d2 <= (radius + 20) ** 2 and outline) or (ground and snowy):
                px[x, y] = (r, g, b, 0)
    # Clear leftover specks of outline in front of her and along the ground
    # (sparse pixels only; her boots and coat are solid and stay).
    solid = img.getchannel("A").point(lambda v: 255 if v else 0)
    density = solid.filter(ImageFilter.BoxBlur(2)).load()
    for y in range(h):
        for x in range(185, w):
            if px[x, y][3] and density[x, y] < 110:
                px[x, y] = px[x, y][:3] + (0,)
    # The neighbouring frame's snowball pokes a sliver over each cell's left
    # edge in the source strip.
    for y in range(h):
        for x in range(6):
            px[x, y] = px[x, y][:3] + (0,)
    return img


def save_webp(img, name):
    out = DECOR / (name + ".webp")
    img.save(out, quality=88, method=6)
    print("%-24s %4dx%-4d %6.1f KB" % (name, img.width, img.height, out.stat().st_size / 1024))


def process_maze_poses():
    for group, poses in MAZE_POSES.items():
        ref = DECOR / (group + "-ref")
        imgs = {name: Image.open(ref / src).convert("RGBA") for name, src in poses.items()}
        sizes = {img.size for img in imgs.values()}
        assert len(sizes) == 1, "%s poses must share one canvas size: %s" % (group, sizes)
        box = union([content_box(img) for img in imgs.values()])
        scale = MAZE_POSE_HEIGHT / (box[3] - box[1])
        for name, img in imgs.items():
            crop = img.crop(box)
            save_webp(crop.resize((round(crop.width * scale), MAZE_POSE_HEIGHT), Image.LANCZOS), name)


def process_scene():
    for name, (folder, src, scale, frames, dehaze) in SCENE.items():
        img = Image.open(DECOR / folder / src).convert("RGBA")
        if dehaze:
            img = remove_haze(img)
        fw = img.width // frames
        cells = [img.crop((i * fw, 0, (i + 1) * fw, img.height)) for i in range(frames)]
        box = union([content_box(c) for c in cells])
        for i, cell in enumerate(cells, start=1):
            crop = cell.crop(box)
            out = crop.resize((round(crop.width * scale), round(crop.height * scale)), Image.LANCZOS)
            if name == "selena-pushing":
                out = erase_pushed_ball(out)
            save_webp(out, name if frames == 1 else "%s-%d" % (name, i))


def process_parts():
    ref = DECOR / "snowman-ref"
    for name, (src, long_side) in PARTS.items():
        img = Image.open(ref / src).convert("RGBA")
        img = img.crop(content_box(img))
        img.thumbnail((long_side, long_side), Image.LANCZOS)
        save_webp(img, name)


if __name__ == "__main__":
    process_maze_poses()
    process_scene()
    process_parts()
