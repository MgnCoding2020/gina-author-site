"""
Builds a season's coloring-pages PDF + card preview from its source PNGs.

Same format as the original Halloween/fall set
(seasonal/activities/coloring/): one full-bleed US Letter page per PNG,
and a 420x543 webp preview of one chosen page for the activity card.

Usage:
    python generate-coloring-pages.py winter

Requires: fpdf2, Pillow, pymupdf (for the blank-page check).
"""

import sys
from pathlib import Path

from fpdf import FPDF
from PIL import Image
import pymupdf

ROOT = Path(__file__).resolve().parent.parent

# season -> (folder holding source/, source filename prefix, preview page number)
SEASONS = {
    "winter": (ROOT / "winter" / "activities" / "coloring", "winter-page-", 2),
}

PREVIEW_SIZE = (420, 543)


def build(season):
    folder, prefix, preview_page = SEASONS[season]
    sources = sorted(
        (folder / "source").glob(prefix + "*.png"),
        key=lambda p: int(p.stem[len(prefix):]),
    )
    if not sources:
        sys.exit("no source pages found in " + str(folder / "source"))

    pdf = FPDF(unit="pt", format="letter")
    pdf.set_auto_page_break(False)
    for src in sources:
        pdf.add_page()
        pdf.image(str(src), x=0, y=0, w=pdf.w, h=pdf.h)
    out_pdf = folder / "coloring-pages.pdf"
    pdf.output(str(out_pdf))

    preview = Image.open(sources[preview_page - 1]).convert("RGB")
    preview = preview.resize(PREVIEW_SIZE, Image.LANCZOS)
    preview.save(folder / "coloring-pages-preview.webp", quality=85)

    # Sanity check: right page count, no blank pages.
    doc = pymupdf.open(out_pdf)
    assert len(doc) == len(sources), (len(doc), len(sources))
    for i, page in enumerate(doc):
        samples = page.get_pixmap(dpi=20).samples
        assert len(set(samples)) > 8, "page %d looks blank" % (i + 1)
    print("%s: %d pages -> %s" % (season, len(doc), out_pdf.relative_to(ROOT.parent)))


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "winter")
