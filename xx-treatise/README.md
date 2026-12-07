# Making Sense of x^x: clean edition, figures and root explorer

Side project kept on its own branch. It has nothing to do with RSA Block Lab.

| File | What |
|---|---|
| `treatise_clean.md` | Master text. Math in `$…$` / `$$…$$`; tetration left-superscripts as `<sup>n</sup>x` in prose and `{}^{x}e` inside formulas. Ends with "Notes on this edition", an errata table against the earlier PDF. |
| `treatise_clean.html` | Print-ready HTML built from the master. Math is native MathML: no scripts, no CDN, works offline. Table 1 never clips. |
| `treatise_clean.docx` | Same text with native Word equations. Upload it to Google Drive and open with Google Docs to get real equations, not raw LaTeX. |
| `assets/figure_1…3*.png` | The three figures, 300 DPI. `figure_1_growth_and_speed_dual_axis.png` is the opt-in twin-axis variant. |
| `explorer.html` | Standalone interactive root explorer (Canvas + JS, zero dependencies). |
| `generate_figures.py` | Makes the figures (numpy, scipy, matplotlib). |
| `check_numbers.py` | Re-derives every number in the text against 40-digit mpmath and writes `oracle.json`. |
| `build_docs.py` | Builds the HTML and DOCX from the Markdown (needs pandoc). |
| `test_explorer.js` | Checks the explorer's Halley-method roots against `oracle.json` and screenshots it (needs Playwright). |

## Rebuild (PowerShell)

```powershell
cd <repo>\xx-treatise
py -m pip install -r requirements.txt
py check_numbers.py
py generate_figures.py --dual-axis
py build_docs.py
node test_explorer.js
```

`check_numbers.py` printed `201/201 checks passed` on 2026-12-07, and `test_explorer.js` printed `279/279 within 1e-12`.
