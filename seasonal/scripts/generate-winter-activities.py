"""
Generates the winter printables, which replace the Halloween/fall set on the
winter switch-over (see ROADMAP.md):

    ../winter/activities/maze.pdf               6 mazes, easy -> tricky
    ../winter/activities/connect-the-dots.pdf   6 puzzles, easy -> tricky
    ../winter/activities/matching.pdf           3 sheets, no icon repeated
    ../winter/activities/*-preview.webp         card previews
    ../winter/activities/activity-pack.pdf      coloring + all of the above

Mazes reuse the fall generator's perfect-maze algorithm (single solution by
construction) with the winter character art from ../winter/decor/ as the
start/finish icons, scaled to fit without stretching.

Connect-the-dots outlines are built from lines, arcs and curves. Every
corner is kept as a dot so the shape stays recognizable, and the remaining
dots are spread evenly along each edge. Labels sit outside the outline.

Matching uses 15 different silhouettes, 5 per sheet, each sheet themed and
no icon used on more than one sheet. Seeded, so re-running gives the same
pages.

Usage:
    python generate-winter-activities.py

Requires: Pillow, fpdf2, pypdf, pymupdf.
"""

import importlib.util
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter
from fpdf import FPDF
from pypdf import PdfWriter
import pymupdf

SCRIPTS = Path(__file__).resolve().parent
WINTER = SCRIPTS.parent / "winter"
OUT_DIR = WINTER / "activities"
DECOR = WINTER / "decor"
COLORING_PDF = OUT_DIR / "coloring" / "coloring-pages.pdf"

PAGE_W, PAGE_H = 612, 792
INK = (58, 46, 38)
SUB_INK = (90, 80, 72)
FOOT_INK = (130, 120, 110)
WINTER_BLUE = (52, 88, 138)  # wall/header accent, distinct from fall's rust/brown


def _load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), SCRIPTS / name)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fall_maze = _load("generate-fall-maze.py")


def new_pdf():
    pdf = FPDF(unit="pt", format=(PAGE_W, PAGE_H))
    pdf.set_auto_page_break(False)
    return pdf


def page_header(pdf, title, sub):
    pdf.add_page()
    pdf.set_font("Helvetica", "", 11)
    pdf.set_text_color(*WINTER_BLUE)
    pdf.set_xy(0, 40)
    pdf.cell(PAGE_W, 14, "From The Selena Stories", align="C")

    pdf.set_font("Helvetica", "B", 24)
    pdf.set_text_color(*INK)
    pdf.set_xy(40, 60)
    pdf.multi_cell(PAGE_W - 80, 28, title, align="C")

    pdf.set_font("Helvetica", "", 13)
    pdf.set_text_color(*SUB_INK)
    pdf.set_xy(0, 112)
    pdf.cell(PAGE_W, 18, sub, align="C")


def page_footer(pdf):
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(*FOOT_INK)
    pdf.set_xy(0, PAGE_H - 46)
    pdf.cell(PAGE_W, 14, "From The Selena Stories  ·  littlesaporitopress.com", align="C")


# ---------------------------------------------------------------- mazes

# Side margins hold the start/finish icons, beside openings in the left and
# right walls. Rows are derived from columns so cells stay roughly square.
MAZE_LEFT, MAZE_RIGHT = 100, 512
MAZE_TOP, MAZE_BOTTOM = 160, 700
MAZE_ICON_BOX = 84  # max icon width/height, points
ICON_OUTLINE = (178, 192, 210)  # soft halo so white snow art shows on white paper

MAZES = [  # level, columns, title, start icon, finish icon
    ("Easy", 8, "Help Selena Find Buttons!", "selena-stand", "buttons-sit"),
    ("Easy", 9, "Help Buttons Reach the Snow Pile!", "buttons-walk", "snow-pile"),
    ("Medium", 11, "Roll the Snowball to the Snowman!", "selena-push-1", "snowman-body"),
    ("Medium", 12, "Help the Snowman Find His Hat!", "snowman-body", "snowman-hat"),
    ("Tricky", 14, "Help Buttons Bring Back the Scarf!", "buttons-jump", "snowman-scarf"),
    ("Tricky", 15, "Help Selena Finish Her Snowman!", "selena-toss", "snowman-finished"),
]


def outlined(name):
    img = Image.open(DECOR / (name + ".webp")).convert("RGBA")
    pad = 10
    canvas = Image.new("RGBA", (img.width + 2 * pad, img.height + 2 * pad), CLEAR)
    canvas.paste(img, (pad, pad), img)
    halo_mask = canvas.getchannel("A").point(lambda v: 255 if v > 40 else 0).filter(ImageFilter.MaxFilter(9))
    halo = Image.new("RGBA", canvas.size, ICON_OUTLINE + (255,))
    out = Image.new("RGBA", canvas.size, CLEAR)
    out.paste(halo, (0, 0), halo_mask)
    out.alpha_composite(canvas)
    return out


def place_icon(pdf, name, cx, cy, box):
    img = outlined(name)
    scale = box / max(img.width, img.height)
    w, h = img.width * scale, img.height * scale
    cy = min(max(cy, MAZE_TOP - 16 + h / 2), MAZE_BOTTOM + 16 - h / 2)
    pdf.image(img, x=cx - w / 2, y=cy - h / 2, w=w, h=h)


def draw_maze_page(pdf, level, cols, title, start_icon, end_icon, seed):
    rows = round(cols * (MAZE_BOTTOM - MAZE_TOP) / (MAZE_RIGHT - MAZE_LEFT))
    open_dirs = fall_maze.generate_maze(cols, rows, seed=seed)
    start, end = (0, 0), (rows - 1, cols - 1)
    assert fall_maze.verify_reachable(open_dirs, cols, rows, start, end)

    page_header(pdf, title, "Winter Maze - %s. Start on the left and find the way out on the right." % level)

    cell_w = (MAZE_RIGHT - MAZE_LEFT) / cols
    cell_h = (MAZE_BOTTOM - MAZE_TOP) / rows
    pdf.set_draw_color(*WINTER_BLUE)
    pdf.set_line_width(2.2)
    # Border, with an entrance in the left wall of the start cell and an
    # exit in the right wall of the finish cell.
    pdf.line(MAZE_LEFT, MAZE_TOP, MAZE_RIGHT, MAZE_TOP)
    pdf.line(MAZE_LEFT, MAZE_BOTTOM, MAZE_RIGHT, MAZE_BOTTOM)
    pdf.line(MAZE_LEFT, MAZE_TOP + cell_h, MAZE_LEFT, MAZE_BOTTOM)
    pdf.line(MAZE_RIGHT, MAZE_TOP, MAZE_RIGHT, MAZE_BOTTOM - cell_h)
    for (r, c), dirs in open_dirs.items():
        x0, y0 = MAZE_LEFT + c * cell_w, MAZE_TOP + r * cell_h
        if "S" not in dirs and r < rows - 1:
            pdf.line(x0, y0 + cell_h, x0 + cell_w, y0 + cell_h)
        if "E" not in dirs and c < cols - 1:
            pdf.line(x0 + cell_w, y0, x0 + cell_w, y0 + cell_h)

    place_icon(pdf, start_icon, MAZE_LEFT / 2, MAZE_TOP + cell_h / 2, MAZE_ICON_BOX)
    place_icon(pdf, end_icon, (PAGE_W + MAZE_RIGHT) / 2, MAZE_BOTTOM - cell_h / 2, MAZE_ICON_BOX)
    page_footer(pdf)


def build_mazes():
    pdf = new_pdf()
    for i, (level, size, title, a, b) in enumerate(MAZES):
        draw_maze_page(pdf, level, size, title, a, b, seed=2000 + i)
    out = OUT_DIR / "maze.pdf"
    pdf.output(str(out))
    return out


# ---------------------------------------------------------------- dots
# Outlines are lists of segments in a 0-100 local box (y down):
#   ("L", p0, p1)                 straight line
#   ("C", p0, p1, p2, p3)         cubic curve
#   ("A", center, r, p0, p1, via) circle arc from p0 to p1 passing through
#                                 the angle `via` (degrees, y down)
# Each segment's start point is always a dot (keeps corners crisp).


def circle_join(c1, r1, c2, r2):
    """The two intersection points of two circles, left one first."""
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]
    d = math.hypot(dx, dy)
    a = (r1 * r1 - r2 * r2 + d * d) / (2 * d)
    h = math.sqrt(r1 * r1 - a * a)
    mx, my = c1[0] + a * dx / d, c1[1] + a * dy / d
    p = (mx - h * dy / d, my + h * dx / d)
    q = (mx + h * dy / d, my - h * dx / d)
    return (p, q) if p[0] < q[0] else (q, p)


def sample_segment(seg, n):
    """n+1 points along the segment, start and end included."""
    kind = seg[0]
    ts = [i / n for i in range(n + 1)]
    if kind == "L":
        (x0, y0), (x1, y1) = seg[1], seg[2]
        return [(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) for t in ts]
    if kind == "C":
        p0, p1, p2, p3 = seg[1:]
        return [
            tuple((1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * p1[k] + 3 * (1 - t) * t * t * p2[k] + t**3 * p3[k] for k in (0, 1))
            for t in ts
        ]
    (cx, cy), r, p0, p1, via = seg[1:]
    a0 = math.degrees(math.atan2(p0[1] - cy, p0[0] - cx))
    a1 = math.degrees(math.atan2(p1[1] - cy, p1[0] - cx))
    for cand in (a1, a1 + 360, a1 - 360):
        if abs(cand - a0) > 360:
            continue
        lo, hi = sorted((a0, cand))
        if any(lo <= v <= hi for v in (via, via + 360, via - 360)):
            a1 = cand
            break
    return [
        (cx + r * math.cos(math.radians(a0 + (a1 - a0) * t)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * t)))
        for t in ts
    ]


def seg_length(seg):
    pts = sample_segment(seg, 40)
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def loop(points):
    """Closed straight-edged outline through the given corner points."""
    return [("L", p, points[(i + 1) % len(points)]) for i, p in enumerate(points)]


def mitten():
    return [
        ("L", (34, 94), (74, 94)),
        ("L", (74, 94), (74, 78)),
        ("L", (74, 78), (71, 74)),
        ("L", (71, 74), (71, 36)),
        ("A", (54, 36), 17, (71, 36), (37, 36), -90),
        ("L", (37, 36), (37, 48)),
        ("C", (37, 48), (30, 34), (14, 34), (16, 48)),
        ("C", (16, 48), (18, 60), (28, 68), (36, 74)),
        ("L", (36, 74), (34, 78)),
        ("L", (34, 78), (34, 94)),
    ]


def beanie():
    pom_c, pom_r = (50, 24), 11
    dome_c, dome_r = (50, 60), 30
    pl, pr = circle_join(pom_c, pom_r, dome_c, dome_r)
    return [
        ("L", (14, 78), (86, 78)),
        ("L", (86, 78), (86, 60)),
        ("L", (86, 60), (80, 60)),
        ("A", dome_c, dome_r, (80, 60), pr, -45),
        ("A", pom_c, pom_r, pr, pl, -90),
        ("A", dome_c, dome_r, pl, (20, 60), -135),
        ("L", (20, 60), (14, 60)),
        ("L", (14, 60), (14, 78)),
    ]


def pine_tree():
    return loop([
        (50, 4), (66, 30), (59, 30), (76, 56), (67, 56), (86, 82), (56, 82),
        (56, 96), (44, 96), (44, 82), (14, 82), (33, 56), (24, 56), (41, 30), (34, 30),
    ])


def boot():
    return [
        ("L", (30, 6), (58, 6)),
        ("L", (58, 6), (58, 54)),
        ("C", (58, 54), (78, 56), (92, 64), (92, 80)),
        ("L", (92, 80), (92, 90)),
        ("L", (92, 90), (26, 90)),
        ("L", (26, 90), (26, 66)),
        ("L", (26, 66), (30, 6)),
    ]


def snowman():
    head, mid, base = ((50, 18), 12), ((50, 43), 16), ((50, 76), 22)
    hm_l, hm_r = circle_join(*head, *mid)
    mb_l, mb_r = circle_join(*mid, *base)
    return [
        ("A", *head, hm_l, hm_r, -90),
        ("A", *mid, hm_r, mb_r, 0),
        ("A", *base, mb_r, mb_l, 90),
        ("A", *mid, mb_l, hm_l, 180),
    ]


def snowflake():
    cx, cy = 50, 50
    pts = []
    for k in range(6):
        a = -90 + 60 * k
        for da, r in ((-30, 15), (-13, 32), (-6, 28), (0, 47), (6, 28), (13, 32)):
            t = math.radians(a + da)
            pts.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return loop(pts)


DOTS = [
    ("Mitten", mitten, 22),
    ("Winter Hat", beanie, 24),
    ("Pine Tree", pine_tree, 26),
    ("Snow Boot", boot, 26),
    ("Snowman", snowman, 32),
    ("Snowflake", snowflake, 36),
]

DOTS_BOX = (96, 170, 516, 690)  # left, top, right, bottom
MIN_DOT_GAP = 20  # points


def place_dots(segments, target):
    lengths = [seg_length(s) for s in segments]
    total = sum(lengths)
    spare = max(0, target - len(segments))
    extra = [round(spare * l / total) for l in lengths]
    pts = []
    for seg, k in zip(segments, extra):
        pts.extend(sample_segment(seg, k + 1)[:-1])

    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    l, t, r, b = DOTS_BOX
    scale = min((r - l) / (max(xs) - min(xs)), (b - t) / (max(ys) - min(ys)))
    ox = l + ((r - l) - (max(xs) - min(xs)) * scale) / 2
    oy = t + ((b - t) - (max(ys) - min(ys)) * scale) / 2
    placed = []
    for x, y in pts:
        p = (ox + (x - min(xs)) * scale, oy + (y - min(ys)) * scale)
        # Tiny corner details can land on top of each other once scaled;
        # merge those rather than print two dots in one spot.
        if not placed or math.dist(p, placed[-1]) >= MIN_DOT_GAP:
            placed.append(p)
    if math.dist(placed[0], placed[-1]) < MIN_DOT_GAP:
        placed.pop()

    for i, p in enumerate(placed):
        for q in placed[i + 1:]:
            assert math.dist(p, q) >= MIN_DOT_GAP, "dots too close"
    return placed


def label_offsets(dots):
    """Outward-facing offset for each dot's number, from the outline's
    local direction (so numbers sit outside the shape, not on the lines)."""
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(dots, dots[1:] + dots[:1]))
    sign = 1 if area > 0 else -1
    out = []
    n = len(dots)
    for i in range(n):
        (px, py), (nx_, ny_) = dots[i - 1], dots[(i + 1) % n]
        tx, ty = nx_ - px, ny_ - py
        length = math.hypot(tx, ty) or 1
        out.append((sign * ty / length, -sign * tx / length))
    return out


def build_dots():
    pdf = new_pdf()
    for name, outline, target in DOTS:
        dots = place_dots(outline(), target)
        page_header(pdf, "Winter Connect the Dots", "%s - connect the dots from 1 to %d." % (name, len(dots)))
        pdf.set_fill_color(*INK)
        pdf.set_text_color(*INK)
        pdf.set_font("Helvetica", "", 10)
        for i, ((x, y), (ux, uy)) in enumerate(zip(dots, label_offsets(dots)), start=1):
            pdf.ellipse(x - 2, y - 2, 4, 4, style="F")
            lx, ly = x + ux * 12, y + uy * 12
            pdf.set_xy(lx - 10, ly - 5)
            pdf.cell(20, 10, str(i), align="C")
        page_footer(pdf)
    out = OUT_DIR / "connect-the-dots.pdf"
    pdf.output(str(out))
    return out


# ---------------------------------------------------------------- matching

SS = 4
ICON_PX = 240 * SS
CLEAR = (0, 0, 0, 0)
FILL = INK + (255,)


def icon(draw_fn):
    img = Image.new("RGBA", (ICON_PX, ICON_PX), CLEAR)
    d = ImageDraw.Draw(img)
    s = ICON_PX / 240
    c = ICON_PX / 2

    def P(x, y):
        return (c + x * s, c + y * s)

    def B(x0, y0, x1, y1):
        return [c + x0 * s, c + y0 * s, c + x1 * s, c + y1 * s]

    def W(w):
        return max(1, int(w * s))

    draw_fn(d, P, B, W)
    return img.resize((240, 240), Image.LANCZOS)


def i_mitten(d, P, B, W):
    d.rounded_rectangle(B(-42, -80, 42, 50), radius=W(40), fill=FILL)
    d.ellipse(B(-82, -30, -34, 18), fill=FILL)
    d.polygon([P(-70, 0), P(-38, -20), P(-30, 30), P(-52, 30)], fill=FILL)
    d.rounded_rectangle(B(-48, 44, 48, 88), radius=W(8), fill=FILL)
    d.line([P(-48, 44), P(48, 44)], fill=CLEAR, width=W(6))


def i_beanie(d, P, B, W):
    d.pieslice(B(-66, -54, 66, 78), 180, 360, fill=FILL)
    d.rounded_rectangle(B(-76, 12, 76, 52), radius=W(10), fill=FILL)
    d.ellipse(B(-24, -96, 24, -48), fill=FILL)
    d.line([P(-76, 12), P(76, 12)], fill=CLEAR, width=W(6))
    for x in (-50, -25, 0, 25, 50):
        d.line([P(x, 20), P(x, 44)], fill=CLEAR, width=W(5))


def i_boot(d, P, B, W):
    d.rounded_rectangle(B(-50, -88, 10, 50), radius=W(8), fill=FILL)
    d.rounded_rectangle(B(-50, 10, 78, 70), radius=W(28), fill=FILL)
    d.rectangle(B(-50, 40, 0, 70), fill=FILL)
    d.line([P(-50, 56), P(78, 56)], fill=CLEAR, width=W(6))
    d.rectangle(B(-58, -92, 18, -70), fill=FILL)
    for y in (-50, -26, -2):
        d.line([P(-30, y), P(-6, y + 8)], fill=CLEAR, width=W(5))


def i_scarf(d, P, B, W):
    d.ellipse(B(-70, -86, 70, -14), fill=FILL)
    d.ellipse(B(-46, -70, 46, -34), fill=CLEAR)
    d.polygon([P(-10, -30), P(26, -36), P(34, 64), P(2, 66)], fill=FILL)
    d.polygon([P(-40, -30), P(-8, -30), P(-12, 46), P(-42, 42)], fill=FILL)
    for x0, y0, x1 in ((-42, 42, -12), (2, 66, 34)):
        for k in range(5):
            x = x0 + (x1 - x0) * (k + 0.5) / 5
            d.line([P(x, y0 - 2), P(x, y0 + 18)], fill=FILL, width=W(5))
    d.line([P(-40, 10), P(-10, 12)], fill=CLEAR, width=W(5))
    d.line([P(-6, 20), P(30, 18)], fill=CLEAR, width=W(5))


def i_earmuffs(d, P, B, W):
    d.arc(B(-70, -90, 70, 50), 190, 350, fill=FILL, width=W(16))
    d.ellipse(B(-98, -24, -36, 50), fill=FILL)
    d.ellipse(B(36, -24, 98, 50), fill=FILL)
    d.ellipse(B(-84, -8, -50, 34), fill=CLEAR)
    d.ellipse(B(50, -8, 84, 34), fill=CLEAR)
    d.ellipse(B(-78, -2, -56, 28), fill=FILL)
    d.ellipse(B(56, -2, 78, 28), fill=FILL)


def i_snowman(d, P, B, W):
    d.ellipse(B(-50, 4, 50, 96), fill=FILL)
    d.ellipse(B(-36, -48, 36, 16), fill=FILL)
    d.ellipse(B(-26, -92, 26, -40), fill=FILL)
    for x in (-10, 10):
        d.ellipse(B(x - 5, -74, x + 5, -64), fill=CLEAR)
    for y in (-28, -10, 30):
        d.ellipse(B(-5, y - 5, 5, y + 5), fill=CLEAR)
    d.line([P(-34, -18), P(-86, -50)], fill=FILL, width=W(7))
    d.line([P(34, -18), P(86, -50)], fill=FILL, width=W(7))
    d.line([P(-70, -40), P(-78, -62)], fill=FILL, width=W(6))
    d.line([P(70, -40), P(78, -62)], fill=FILL, width=W(6))


def i_snowflake(d, P, B, W):
    for k in range(6):
        a = math.radians(-90 + 60 * k)
        ca, sa = math.cos(a), math.sin(a)
        d.line([P(0, 0), P(92 * ca, 92 * sa)], fill=FILL, width=W(12))
        for r, br in ((50, 26), (74, 16)):
            bx, by = r * ca, r * sa
            for side in (-1, 1):
                b = a + side * math.radians(50)
                d.line([P(bx, by), P(bx + br * math.cos(b), by + br * math.sin(b))], fill=FILL, width=W(9))
    d.ellipse(B(-20, -20, 20, 20), fill=FILL)


def i_sled(d, P, B, W):
    d.rounded_rectangle(B(-86, -26, 70, -2), radius=W(6), fill=FILL)
    d.line([P(-82, 44), P(64, 44)], fill=FILL, width=W(10))
    d.arc(B(44, -4, 100, 48), 270, 90, fill=FILL, width=W(10))
    for x in (-60, -10, 40):
        d.line([P(x, -2), P(x, 44)], fill=FILL, width=W(9))
    d.line([P(-86, -14), P(-108, -56)], fill=FILL, width=W(5))


def i_shovel(d, P, B, W):
    d.line([P(0, -70), P(0, 20)], fill=FILL, width=W(14))
    d.rounded_rectangle(B(-30, -100, 30, -66), radius=W(10), fill=FILL)
    d.rounded_rectangle(B(-16, -92, 16, -76), radius=W(6), fill=CLEAR)
    d.polygon([P(-44, 18), P(44, 18), P(40, 92), P(-40, 92)], fill=FILL)
    d.line([P(-20, 30), P(-18, 80)], fill=CLEAR, width=W(5))
    d.line([P(20, 30), P(18, 80)], fill=CLEAR, width=W(5))


def i_skate(d, P, B, W):
    d.polygon([P(-60, -84), P(-6, -84), P(0, -8), P(60, 6), P(70, 34), P(-60, 34)], fill=FILL)
    d.line([P(-72, 66), P(80, 66)], fill=FILL, width=W(9))
    d.arc(B(66, 38, 98, 70), 270, 90, fill=FILL, width=W(9))
    d.line([P(-44, 34), P(-44, 66)], fill=FILL, width=W(10))
    d.line([P(46, 34), P(46, 66)], fill=FILL, width=W(10))
    for y in (-62, -40, -18):
        d.line([P(-36, y), P(-10, y + 6)], fill=CLEAR, width=W(5))


def i_tree(d, P, B, W):
    d.polygon([P(0, -100), P(46, -36), P(-46, -36)], fill=FILL)
    d.polygon([P(0, -64), P(64, 18), P(-64, 18)], fill=FILL)
    d.polygon([P(0, -20), P(84, 72), P(-84, 72)], fill=FILL)
    d.rectangle(B(-14, 70, 14, 100), fill=FILL)


def i_mug(d, P, B, W):
    d.rounded_rectangle(B(-62, -26, 40, 88), radius=W(14), fill=FILL)
    d.arc(B(14, -6, 86, 64), 270, 90, fill=FILL, width=W(16))
    for x in (-38, -12, 14):
        d.arc(B(x - 10, -96, x + 10, -66), 90, 270, fill=FILL, width=W(7))
        d.arc(B(x - 10, -68, x + 10, -40), 270, 90, fill=FILL, width=W(7))
    d.rounded_rectangle(B(-44, 6, 22, 56), radius=W(8), fill=CLEAR)
    d.ellipse(B(-30, 14, 8, 48), fill=FILL)


def i_penguin(d, P, B, W):
    d.ellipse(B(-52, -46, 52, 90), fill=FILL)
    d.ellipse(B(-36, -98, 36, -30), fill=FILL)
    d.ellipse(B(-32, -20, 32, 82), fill=CLEAR)
    d.ellipse(B(-22, -78, -8, -64), fill=CLEAR)
    d.ellipse(B(8, -78, 22, -64), fill=CLEAR)
    d.polygon([P(-10, -60), P(10, -60), P(0, -44)], fill=FILL)
    d.polygon([P(-52, -10), P(-76, 40), P(-48, 30)], fill=FILL)
    d.polygon([P(52, -10), P(76, 40), P(48, 30)], fill=FILL)
    d.ellipse(B(-40, 82, -6, 100), fill=FILL)
    d.ellipse(B(6, 82, 40, 100), fill=FILL)


def i_pinecone(d, P, B, W):
    d.ellipse(B(-50, -76, 50, 96), fill=FILL)
    d.rectangle(B(-6, -100, 6, -74), fill=FILL)
    for row, y in enumerate(range(-50, 90, 24)):
        off = 12 if row % 2 else 0
        for x in range(-44 + off, 50, 24):
            d.arc(B(x - 12, y - 10, x + 12, y + 10), 20, 160, fill=CLEAR, width=W(5))


def i_igloo(d, P, B, W):
    d.pieslice(B(-96, -70, 96, 110), 180, 360, fill=FILL)
    d.rectangle(B(-96, 18, 96, 22), fill=FILL)
    for y, r in ((-30, 0), (-2, 0)):
        d.arc(B(-96 + (20 if y == -30 else 4), y - 30, 96 - (20 if y == -30 else 4), y + 120), 200, 340, fill=CLEAR, width=W(5))
    for x, y0, y1 in ((-40, -58, -34), (20, -58, -34), (-66, -26, -2), (-10, -26, -2), (44, -26, -2)):
        d.line([P(x, y0), P(x, y1)], fill=CLEAR, width=W(5))
    d.pieslice(B(-30, -10, 30, 50), 180, 360, fill=CLEAR)
    d.rectangle(B(-30, 20, 30, 22), fill=CLEAR)
    d.pieslice(B(-18, 2, 18, 38), 180, 360, fill=FILL)


MATCH_SETS = [
    ("A", "Bundle Up!", ["mitten", "beanie", "boot", "scarf", "earmuffs"]),
    ("B", "Snow Day!", ["snowman", "snowflake", "sled", "shovel", "skate"]),
    ("C", "Cozy Winter!", ["tree", "mug", "penguin", "pinecone", "igloo"]),
]
ICONS = {
    "mitten": i_mitten, "beanie": i_beanie, "boot": i_boot, "scarf": i_scarf,
    "earmuffs": i_earmuffs, "snowman": i_snowman, "snowflake": i_snowflake,
    "sled": i_sled, "shovel": i_shovel, "skate": i_skate, "tree": i_tree,
    "mug": i_mug, "penguin": i_penguin, "pinecone": i_pinecone, "igloo": i_igloo,
}

ROW_TOP, ROW_BOTTOM, ROWS = 170, 700, 5
LEFT_X, RIGHT_X = 150, 462
ICON_PT = 70


def derangement(items, rng):
    order = items[:]
    while any(a == b for a, b in zip(items, order)):
        rng.shuffle(order)
    return order


def build_matching():
    all_names = [n for _, _, names in MATCH_SETS for n in names]
    assert len(all_names) == len(set(all_names)), "an icon is repeated across sheets"
    images = {name: icon(fn) for name, fn in ICONS.items()}

    rng = random.Random(2026)
    pdf = new_pdf()
    for letter, title, names in MATCH_SETS:
        left = names[:]
        rng.shuffle(left)
        right = derangement(left, rng)
        page_header(pdf, "Match the Winter Pairs!", "Set %s: %s Draw a line to the matching picture." % (letter, title))
        spacing = (ROW_BOTTOM - ROW_TOP) / ROWS
        pdf.set_font("Helvetica", "B", 16)
        pdf.set_text_color(*INK)
        for i in range(ROWS):
            cy = ROW_TOP + spacing * (i + 0.5)
            pdf.set_xy(LEFT_X - ICON_PT / 2 - 40, cy - 9)
            pdf.cell(24, 18, str(i + 1), align="C")
            pdf.image(images[left[i]], x=LEFT_X - ICON_PT / 2, y=cy - ICON_PT / 2, w=ICON_PT, h=ICON_PT)
            pdf.image(images[right[i]], x=RIGHT_X - ICON_PT / 2, y=cy - ICON_PT / 2, w=ICON_PT, h=ICON_PT)
            pdf.set_xy(RIGHT_X + ICON_PT / 2 + 16, cy - 9)
            pdf.cell(24, 18, "ABCDE"[i], align="C")
        page_footer(pdf)
    out = OUT_DIR / "matching.pdf"
    pdf.output(str(out))
    return out


# ---------------------------------------------------------------- previews + pack


def preview(pdf_path, name, width=840):
    """Card preview: all of page 1, so the card's portrait image slot
    doesn't crop off the maze icons. 840 px = 2x the 420 px card slot."""
    page = pymupdf.open(pdf_path)[0]
    pix = page.get_pixmap(matrix=pymupdf.Matrix(width / PAGE_W, width / PAGE_W))
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    img.save(OUT_DIR / (name + "-preview.webp"), quality=85)


def check(pdf_path, pages):
    doc = pymupdf.open(pdf_path)
    assert len(doc) == pages, (pdf_path.name, len(doc), pages)
    for i, page in enumerate(doc):
        assert len(set(page.get_pixmap(dpi=20).samples)) > 8, "%s page %d blank" % (pdf_path.name, i + 1)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    maze, dots, matching = build_mazes(), build_dots(), build_matching()
    for path, name, pages in ((maze, "maze", 6), (dots, "connect-the-dots", 6), (matching, "matching", 3)):
        check(path, pages)
        preview(path, name)

    pack = PdfWriter()
    for path in (COLORING_PDF, maze, dots, matching):
        pack.append(str(path))
    pack_path = OUT_DIR / "activity-pack.pdf"
    pack.write(str(pack_path))
    check(pack_path, 8 + 6 + 6 + 3)
    for p in sorted(OUT_DIR.glob("*.*")):
        print("%-30s %7.1f KB" % (p.name, p.stat().st_size / 1024))


if __name__ == "__main__":
    main()
