#!/usr/bin/env python3
"""Build treatise_clean.html (print-ready, MathML, no external scripts) and
treatise_clean.docx (native Word equations; imports into Google Docs as equations)
from treatise_clean.md.

Usage:  python build_docs.py          (needs pandoc >= 2.11 on PATH)
"""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "treatise_clean.md"
TITLE = "Making Sense of x^x: A Complete, Super-Simple Guide With Every Math Step"

CSS = r"""
<meta name="claude:search" content="A plain-English math guide to the self-power function x^x and the equation x^x = 10^y, solved with the Lambert W function. Readers follow step-by-step derivations, reference tables and three figures covering digit growth, complex roots on a domain-coloured plane, tetration, Hardy fields and transseries. A printable math explainer or treatise.">
<style>
:root { --ink:#191919; --ink2:#5f6368; --rule:#dadce0; --head:#e8f0fe; --accent:#1a73e8; }
html { font-size: 16px; }
body { max-width: 46rem; margin: 2rem auto; padding: 0 1.2rem; color: var(--ink);
       font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; line-height: 1.55; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 1rem; }
h2 { font-size: 1.45rem; margin: 2.2rem 0 .6rem; border-bottom: 2px solid var(--rule); padding-bottom: .2rem; }
h3 { font-size: 1.12rem; margin: 1.6rem 0 .5rem; }
math { font-size: 1.06em; }
math[display="block"] { margin: .9rem 0; overflow-x: auto; overflow-y: hidden; padding: .1rem 0; }
p, li { hyphens: manual; }
sup { line-height: 0; }
figure { margin: 1.6rem 0; }
figure img { width: 100%; height: auto; display: block; border: 1px solid var(--rule); }
figcaption { font-size: .88rem; color: var(--ink2); margin-top: .45rem; }
/* tables: never clip; long integers stay on one line and get the room they need */
.tablewrap { overflow-x: auto; margin: .8rem 0 1.4rem; }
table { border-collapse: collapse; width: 100%; font-size: .9rem; }
th, td { border: 1px solid var(--rule); padding: .32rem .55rem; vertical-align: top; }
thead th { background: var(--head); text-align: left; font-weight: 600; }
td { font-variant-numeric: tabular-nums; }
.table-1 td:nth-child(2) { white-space: nowrap; font-family: Consolas, "DejaVu Sans Mono", monospace;
                            font-size: .86rem; }
.table-1 td:nth-child(3), .table-1 td:nth-child(4) { white-space: nowrap; }
code { font-size: .88em; background: #f1f3f4; padding: 0 .2em; border-radius: 3px; }
@page { size: letter; margin: 0.75in; }
@media print {
  html { font-size: 11pt; }
  body { max-width: none; margin: 0; padding: 0; }
  h2, h3 { break-after: avoid; }
  figure, table, math[display="block"] { break-inside: avoid; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  .tablewrap { overflow: visible; }
  figure img { border: none; }
}
</style>
"""


def run(args):
    print("+", " ".join(str(a) for a in args))
    subprocess.run(args, check=True, cwd=HERE)


def main():
    if not shutil.which("pandoc"):
        sys.exit("pandoc not found on PATH")
    head = HERE / "_head.html"
    head.write_text(CSS, encoding="utf-8")
    html = HERE / "treatise_clean.html"
    try:
        run(["pandoc", SRC.name, "-f", "markdown", "-t", "html5", "--standalone", "--mathml",
             "--metadata", f"pagetitle={TITLE}", "-H", head.name, "-o", html.name])
    finally:
        head.unlink(missing_ok=True)
    # wrap tables so wide ones scroll on a phone instead of clipping
    text = html.read_text(encoding="utf-8")
    text = re.sub(r"(<table[\s>].*?</table>)", r'<div class="tablewrap">\1</div>', text, flags=re.S)
    html.write_text(text, encoding="utf-8")

    # docx: pandoc drops raw HTML, so turn <sup>..</sup> into pandoc superscript first
    md = SRC.read_text(encoding="utf-8")
    md = re.sub(r"<sup>(.*?)</sup>", lambda m: "^" + m.group(1).replace(" ", "\\ ") + "^", md)
    tmp = HERE / "_docx_src.md"
    tmp.write_text(md, encoding="utf-8")
    try:
        run(["pandoc", tmp.name, "-f", "markdown", "-t", "docx", "--resource-path", ".",
             "--metadata", f"title={TITLE}", "-o", "treatise_clean.docx"])
    finally:
        tmp.unlink(missing_ok=True)
    for p in (html, HERE / "treatise_clean.docx"):
        print(f"wrote {p.name} ({p.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
