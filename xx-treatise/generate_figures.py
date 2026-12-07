#!/usr/bin/env python3
"""Generate the three publication figures for "Making Sense of x^x".

Outputs (300 DPI PNG) into ./assets/ next to this script:
  figure_1_growth_and_speed.png          y(x) and dy/dx, two panels, shared x-axis
  figure_1_growth_and_speed_dual_axis.png  (only with --dual-axis) the one-panel twin-axis variant
  figure_2_complex_domain_coloring.png   domain colouring of principal z^z + roots z_k
  figure_3_abstraction_ladder.png        abstraction staircase + growth comparison

Every landmark value drawn on a figure is computed here (scipy.special.lambertw),
never typed in, and checked against the 40-digit mpmath oracle in check_numbers.py.

Usage:  python generate_figures.py [--dual-axis]
Needs:  numpy, scipy, matplotlib
"""
from __future__ import annotations

import argparse
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import hsv_to_rgb
from matplotlib.patches import FancyBboxPatch
from scipy.special import lambertw

HERE = Path(__file__).resolve().parent
ASSETS = HERE / "assets"
DPI = 300

BLUE = "#1a73e8"     # y(x) = x log10 x   (and x^x wherever it appears)
ORANGE = "#e37400"   # dy/dx = log10(e x)
INK = "#191919"
INK2 = "#666666"
GRID = "#e6e6e6"

LN10 = np.log(10.0)
LOG10E = 1.0 / LN10

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "mathtext.fontset": "dejavusans",
    "font.size": 10,
    "axes.edgecolor": INK2,
    "axes.labelcolor": INK,
    "axes.titlecolor": INK,
    "xtick.color": INK2,
    "ytick.color": INK2,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "savefig.facecolor": "white",
})


# --------------------------------------------------------------------------- maths
def y_of_x(x):
    """Zero-counter y(x) = x log10 x, so that x^x = 10^y."""
    return x * np.log10(x)


def dy_dx(x):
    """Digit speed dy/dx = log10(e x) = log10 x + 1/ln 10."""
    return np.log10(np.e * x)


def root_k(y: float, k: int) -> complex:
    """z_k = exp(W_k(y ln 10)); solves z^z = 10^y on sheet n = k of log z."""
    return complex(np.exp(lambertw(y * LN10, k=k)))


def x_root_real(y: float) -> float:
    return root_k(y, 0).real


# ----------------------------------------------------------------------- figure 1
LANDMARKS = [
    # (x, label, text offset in points)
    (10.0, lambda x, y: f"$10^{{10}}$: $x=10,\\ y={y:.2f}$", (-128, 18)),
    (x_root_real(18.0), lambda x, y: f"$x^x=10^{{18}}$: $x={x:.4f},\\ y={y:.2f}$", (-170, 12)),
    (16.0, lambda x, y: f"$16^{{16}}=2^{{64}}$ (64-bit ceiling):\n$x=16,\\ y={y:.4f}$", (-40, -58)),
]


def _annotate_landmarks(ax):
    for x, label, off in LANDMARKS:
        y = float(y_of_x(x))
        ax.plot([x], [y], "o", ms=8, mfc=BLUE, mec="white", mew=2, zorder=5)
        ax.annotate(label(x, y), (x, y), xytext=off, textcoords="offset points",
                    fontsize=8.5, color=INK, ha="left",
                    arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8, shrinkB=5))


def figure_1(out: Path):
    x = np.linspace(1, 18, 800)
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(7.5, 6.6), sharex=True,
                                   gridspec_kw=dict(height_ratios=[1.7, 1], hspace=0.12))
    ax1.plot(x, y_of_x(x), color=BLUE, lw=2)
    ax1.set_ylim(0, 23)
    ax1.set_ylabel("zero-counter  $y = x\\,\\log_{10} x$\n(digits, so $x^x = 10^y$)")
    ax1.axhline(18, color=INK2, lw=0.8, ls=":", zorder=0)
    _annotate_landmarks(ax1)
    ax1.set_title("How many digits $x^x$ has, and how fast it gains them",
                  loc="left", fontsize=12, fontweight="bold")

    ax2.plot(x, dy_dx(x), color=ORANGE, lw=2, ls="--")
    ax2.set_ylim(0, 2.2)
    ax2.set_ylabel("digit speed\n$dy/dx = \\log_{10}(e\\,x)$\n(digits per +1 step)")
    ax2.set_xlabel("$x$")
    ax2.set_xlim(1, 18)
    ax2.set_xticks([1, 2, 4, 6, 8, 10, 12, 14, 16, 18])
    for xv in (1.0, 10.0, 16.0):
        v = float(dy_dx(xv))
        ax2.plot([xv], [v], "o", ms=7, mfc=ORANGE, mec="white", mew=2, zorder=5)
        ax2.annotate(f"{v:.4f} at $x={xv:g}$", (xv, v), xytext=(6, -16),
                     textcoords="offset points", fontsize=8.5, color=INK)
    for ax in (ax1, ax2):
        ax.grid(True, color=GRID, lw=0.6)
        ax.set_axisbelow(True)
    fig.text(0.01, 0.005,
             "Top: $y(x)$ (blue, solid). Bottom: its slope (orange, dashed); the slope grows only like "
             "$\\log_{10} x$, so the top curve is nearly straight over short stretches.",
             fontsize=7.5, color=INK2)
    fig.savefig(out, dpi=DPI, bbox_inches="tight")
    plt.close(fig)


def figure_1_dual_axis(out: Path):
    """The literal twin-axis layout from the brief, kept as an opt-in variant."""
    x = np.linspace(1, 18, 800)
    fig, ax1 = plt.subplots(figsize=(7.5, 4.6))
    ax1.plot(x, y_of_x(x), color=BLUE, lw=2, label="$y = x\\log_{10}x$ (left axis)")
    ax1.set_ylim(0, 23)
    ax1.set_xlim(1, 18)
    ax1.set_xlabel("$x$")
    ax1.set_ylabel("$y = x\\log_{10} x$", color=BLUE)
    ax1.tick_params(axis="y", colors=BLUE)
    _annotate_landmarks(ax1)
    ax2 = ax1.twinx()
    ax2.spines["right"].set_visible(True)
    ax2.plot(x, dy_dx(x), color=ORANGE, lw=2, ls="--", label="$dy/dx = \\log_{10}(ex)$ (right axis)")
    ax2.set_ylim(0, 2.2)
    ax2.set_ylabel("$dy/dx = \\log_{10}(e x)$", color=ORANGE)
    ax2.tick_params(axis="y", colors=ORANGE)
    h1, l1 = ax1.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax1.legend(h1 + h2, l1 + l2, loc="upper left", frameon=False, fontsize=8.5)
    ax1.grid(True, color=GRID, lw=0.6)
    fig.savefig(out, dpi=DPI, bbox_inches="tight")
    plt.close(fig)


# ----------------------------------------------------------------------- figure 2
def principal_zz(z):
    """Principal z^z = exp(z Ln z), Ln with Arg in (-pi, pi]; z^z -> 1 as z -> 0."""
    with np.errstate(divide="ignore", invalid="ignore"):
        w = z * np.log(z)
    w = np.where(z == 0, 0.0, w)
    return w  # return the exponent; colour is read off it without overflow


def domain_colour(w):
    """Colour for f = e^w: hue = arg f, value modulated by sin(2 pi log10|f|)."""
    arg = np.angle(np.exp(1j * w.imag))           # arg(f) folded into (-pi, pi]
    hue = np.mod(arg / (2 * np.pi), 1.0)          # arg 0 -> red, +2pi/3 -> green, -2pi/3 -> blue
    log10_mag = w.real / LN10                      # log10|f|, exact, no overflow
    val = 0.86 + 0.14 * np.sin(2 * np.pi * log10_mag)
    sat = np.full_like(hue, 0.62)
    return hsv_to_rgb(np.dstack([hue, sat, val]))


def figure_2(out: Path, y: float = 18.0, kmax: int = 12):
    re0, re1, im0, im1 = -5.0, 18.0, -10.0, 10.0
    nx = 2300
    ny = int(round(nx * (im1 - im0) / (re1 - re0)))
    xs = np.linspace(re0, re1, nx)
    ys = np.linspace(im1, im0, ny)              # top row = +Im
    Z = xs[None, :] + 1j * ys[:, None]
    rgb = domain_colour(principal_zz(Z))

    ks = np.arange(-kmax, kmax + 1)
    roots = np.array([root_k(y, int(k)) for k in ks])

    fig = plt.figure(figsize=(11.0, 8.0))
    gs = fig.add_gridspec(2, 2, width_ratios=[3.25, 1], height_ratios=[1, 0.03],
                          wspace=0.2, hspace=0.32)
    ax = fig.add_subplot(gs[0, 0])
    ax.imshow(rgb, extent=[re0, re1, im0, im1], origin="upper", interpolation="bilinear")
    ax.set_xlim(re0, re1)
    ax.set_ylim(im0, im1)
    ax.set_aspect("equal")
    ax.set_xlabel("Re($z$)  (east-west)")
    ax.set_ylabel("Im($z$)  (north-south)")
    ax.set_title(f"$f(z) = z^z = \\exp(z\\,\\mathrm{{Ln}}\\,z)$ on the principal sheet, "
                 f"with the roots of $z^z = 10^{{{y:g}}}$",
                 loc="left", fontsize=11.5, fontweight="bold")

    # principal branch cut: Re z <= 0, Im z = 0
    ax.plot([re0, 0], [0, 0], color="white", lw=4.2, solid_capstyle="butt", zorder=3)
    ax.plot([re0, 0], [0, 0], color=INK, lw=2.4, ls=(0, (4, 3)), zorder=4)
    ax.annotate("principal branch cut\nRe($z$) ≤ 0, Im($z$) = 0", (-3.2, 0), xytext=(-4.8, -2.2),
                fontsize=8.5, color=INK,
                bbox=dict(boxstyle="round,pad=0.3", fc="white", ec="none", alpha=0.9),
                arrowprops=dict(arrowstyle="-", color=INK, lw=0.9))

    # the two chains of roots: k = 0, -1, -2, ... (upper) and k = 0, 1, 2, ... (lower)
    upper = roots[ks <= 0][::-1]   # k = 0, -1, ..., -kmax
    lower = roots[ks >= 0]         # k = 0, 1, ..., kmax
    for chain in (upper, lower):
        ax.plot(chain.real, chain.imag, color="white", lw=2.4, zorder=5)
        ax.plot(chain.real, chain.imag, color=INK, lw=0.9, ls=(0, (3, 2)), zorder=6)
    ax.plot(roots.real, roots.imag, "o", ms=6.5, mfc="white", mec=INK, mew=1.4, zorder=7)

    def label(k, text, xy_text, ha="left"):
        z = roots[ks == k][0]
        ax.annotate(text, (z.real, z.imag), xytext=xy_text, textcoords="data",
                    fontsize=8.5, color=INK, ha=ha, zorder=8,
                    bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="none", alpha=0.92),
                    arrowprops=dict(arrowstyle="-", color=INK, lw=0.8, shrinkB=4))

    z0 = roots[ks == 0][0].real
    label(0, f"$z_0 \\approx {z0:.4f}$\n(the real answer)", (z0, 2.6), ha="center")
    for k, (xt, yt) in ((1, (4.0, 8.0)), (2, (2.6, 4.6)), (7, (1.6, 1.35))):
        zp = roots[ks == -k][0]          # upper twin z_{-k}
        sgn = "" if zp.real >= 0 else "-"
        txt = (f"$z_{{\\mp{k}}} \\approx {sgn}{abs(zp.real):.4f} \\pm {abs(zp.imag):.4f}i$")
        label(-k, txt, (xt, yt))
        label(k, f"$z_{{+{k}}}$ (mirror twin)", (xt, -yt - 0.4))

    # hue key
    kax = fig.add_subplot(gs[1, 0])
    hues = np.linspace(-np.pi, np.pi, 512)
    key = hsv_to_rgb(np.dstack([np.mod(hues / (2 * np.pi), 1)[None, :],
                                np.full((1, 512), 0.85), np.full((1, 512), 0.95)]))
    kax.imshow(key, aspect="auto", extent=[-np.pi, np.pi, 0, 1])
    kax.set_yticks([])
    kax.set_xticks([-np.pi, -np.pi / 2, 0, np.pi / 2, np.pi])
    kax.set_xticklabels(["$-\\pi$", "$-\\pi/2$", "0", "$\\pi/2$", "$\\pi$"], fontsize=8)
    kax.set_title("hue = arg($z^z$);  bright/dark bands repeat once per factor of 10 in $|z^z|$",
                  fontsize=8, color=INK2, loc="left")

    # zoom panel: horizontally stretched view of the lower chain near Re = 0
    zx = fig.add_subplot(gs[0, 1])
    sel = ks >= 4
    zr = roots[sel]
    zx.axvline(0, color=INK2, lw=1, ls=":")
    zx.plot(zr.real * 1000, zr.imag, color=INK, lw=1.4)
    neg = zr.real < 0
    zx.plot(zr.real[~neg] * 1000, zr.imag[~neg], "o", ms=6.5, mfc="white", mec=INK, mew=1.4)
    zx.plot(zr.real[neg] * 1000, zr.imag[neg], "o", ms=6.5, mfc=INK, mec=INK, mew=1.4)
    for k, z in zip(ks[sel], zr):
        if k in (4, 5, 6, 7, 8, 10, 12):
            zx.annotate(f"$k={k}$", (z.real * 1000, z.imag), xytext=(7, -3),
                        textcoords="offset points", fontsize=8, color=INK)
    zx.set_xlim(-8, 50)
    zx.set_ylim(-1.9, -0.45)
    zx.set_xlabel("Re($z_k$) × 1000")
    zx.set_ylabel("Im($z_k$)")
    zx.set_title("Zoom on the lower chain\n(x stretched ~1000×)", loc="left",
                 fontsize=10, fontweight="bold")
    zx.text(0.0, -0.13,
            "Filled dots: Re$(z_k)<0$. The chain first\ncrosses Re $=0$ at $k=\\pm7$, then runs\n"
            "into 0 just left of the imaginary axis,\n"
            "with arg $z_k \\to -90°$. It never circles 0.\n(Upper chain $k<0$ is the mirror image.)",
            transform=zx.transAxes, fontsize=8, color=INK, va="top")
    zx.grid(True, color=GRID, lw=0.6)

    fig.text(0.125, 0.0,
             "Dashed lines only join consecutive $k$; roots exist at the dots. Colours show the principal value of $z^z$. Each root $z_k = e^{W_k(y\\ln 10)}$ with $k \\neq 0$ "
             "solves $z^z = 10^{18}$ on sheet $n = k$ of the logarithm,\nso on this principal-sheet map only "
             "$z_0$ sits on a $10^{18}$ contour. Roots plotted: $k = -%d \\ldots +%d$." % (kmax, kmax),
             fontsize=8, color=INK2)
    fig.savefig(out, dpi=DPI, bbox_inches="tight")
    plt.close(fig)


# ----------------------------------------------------------------------- figure 3
LADDER = [
    ("Level 1 · Elementary powers", "$b^x \\;\\leftrightarrow\\; \\log_b x$",
     "real line and complex plane ($\\mathbb{R}$, $\\mathbb{C}$)"),
    ("Level 2 · Self-exponentials", "$x^x \\;\\leftrightarrow\\; W_k(z)$",
     "multi-sheeted Riemann surface"),
    ("Level 3 · Smooth tetration", "${}^{t}b \\;\\leftrightarrow\\; \\mathrm{slog}_b\\, x$",
     "Kneser's complex gluing via fixed points $L_k$"),
    ("Level 4 · Asymptotic algebra", "$[f]_\\infty$",
     "Hardy fields and transseries $\\mathbb{T}$"),
]
LADDER_FILL = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced"]   # sequential blue: higher = darker
LADDER_TEXT = [INK, INK, INK, "white"]

GROWTH = [  # (label, log10 f(x), colour, dash) ; x^x is slot 1 to match Figure 1
    ("$x^x$", lambda x: x * np.log10(x), BLUE, "-"),
    ("$\\ln\\ln x$", lambda x: np.log10(np.log(np.log(x))), "#f47230", (0, (1, 1.5))),
    ("$\\ln x$", lambda x: np.log10(np.log(x)), "#00b894", (0, (4, 2))),
    ("$x^2$", lambda x: 2 * np.log10(x), "#f2a600", (0, (6, 2, 1, 2))),
    ("$e^x$", lambda x: x * LOG10E, "#ee7fac", (0, (2, 2))),
    ("$e^{e^x}$", lambda x: np.exp(x) * LOG10E, "#008a17", (0, (8, 3))),
]


def figure_3(out: Path):
    fig = plt.figure(figsize=(12.5, 5.6))
    gs = fig.add_gridspec(1, 2, width_ratios=[1.12, 1], wspace=0.16)

    # left: staircase
    ax = fig.add_subplot(gs[0])
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    ax.axis("off")
    w, h, dx, dy = 5.6, 1.8, 1.3, 2.3
    for i, (title, pair, home) in enumerate(LADDER):
        x0, y0 = 0.2 + i * dx, 0.25 + i * dy
        ax.add_patch(FancyBboxPatch((x0, y0), w, h, boxstyle="round,pad=0.02,rounding_size=0.12",
                                    fc=LADDER_FILL[i], ec="white", lw=2))
        tc = LADDER_TEXT[i]
        ax.text(x0 + 0.2, y0 + h - 0.35, title, fontsize=10, fontweight="bold", color=tc, va="top")
        ax.text(x0 + 0.2, y0 + h / 2 - 0.12, pair, fontsize=13, color=tc, va="center")
        ax.text(x0 + 0.2, y0 + 0.25, home, fontsize=8.3, color=tc, va="bottom")
        if i < 3:
            xa = x0 + w - 0.5
            ax.annotate("", xy=(xa, y0 + dy - 0.02), xytext=(xa, y0 + h + 0.02),
                        arrowprops=dict(arrowstyle="-|>", color=INK2, lw=1.4))
    ax.text(0.2, 9.95, "The abstraction ladder", fontsize=12, fontweight="bold", color=INK, va="top")
    ax.text(0.2, 9.45, "each level: the operation  ↔  its reverse button, and where it lives",
            fontsize=8.5, color=INK2, va="top")

    # right: growth comparison on a log10 scale
    bx = fig.add_subplot(gs[1])
    x = np.linspace(1.5, 6, 900)
    top = 10.0
    for name, f, col, ls in GROWTH:
        with np.errstate(invalid="ignore", divide="ignore"):
            v = f(x)
        v = np.where(np.isfinite(v), v, np.nan)
        lw = 2.4 if name == "$x^x$" else 1.8
        bx.plot(x, v, color=col, lw=lw, ls=ls, label=name)
        # direct label at the right end, or where the curve leaves the top
        ok = np.isfinite(v) & (v <= top)
        xi = x[ok][-1]
        vi = v[ok][-1]
        if name == "$e^{e^x}$":
            bx.annotate(f"$e^{{e^x}}$ leaves the chart at $x \\approx {xi:.2f}$;\n"
                        f"at $x = 6$ it is about $10^{{{float(f(6.0)):.1f}}}$",
                        (xi, vi), xytext=(3.35, 8.6), textcoords="data",
                        fontsize=8.5, color=INK, va="center",
                        arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
        else:
            bx.annotate(name, (xi, vi), xytext=(5, 0), textcoords="offset points",
                        fontsize=10, color=INK, va="center")
    # crossings that show the ordering is a long-run statement
    for xc, txt, off in ((2.0, "$x^x$ passes $x^2$ at $x=2$", (1.55, 1.55)),
                         (np.e, "$x^x$ passes $e^x$ at $x=e$", (3.25, 0.55))):
        vc = xc * np.log10(xc)
        bx.plot([xc], [vc], "o", ms=7, mfc=BLUE, mec="white", mew=1.8, zorder=5)
        bx.annotate(txt, (xc, vc), xytext=off, textcoords="data", fontsize=8.5,
                    color=INK, arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
    bx.set_xlim(1.5, 6)
    bx.set_ylim(-1.5, top)
    bx.axhline(0, color=INK2, lw=0.8)
    bx.set_xlabel("$x$")
    bx.set_ylabel("$\\log_{10} f(x)$   (number of digits)")
    bx.set_title("Six growth classes, $1.5 \\leq x \\leq 6$", loc="left",
                 fontsize=12, fontweight="bold")
    bx.text(0.0, -0.13, "$\\ln\\ln x$ is drawn only for $x > e$, where it is positive.  Long-run (Hardy) order:\n"
            "$\\ln\\ln x \\ll \\ln x \\ll x^2 \\ll e^x \\ll x^x \\ll e^{e^x}$; on this short stretch "
            "$x^x$ is still below $x^2$ for $x<2$ and below $e^x$ for $x<e$.",
            transform=bx.transAxes, fontsize=8.3, color=INK2, va="top")
    bx.grid(True, color=GRID, lw=0.6)
    fig.savefig(out, dpi=DPI, bbox_inches="tight")
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dual-axis", action="store_true",
                    help="also write the one-panel twin-axis variant of Figure 1")
    args = ap.parse_args()
    ASSETS.mkdir(exist_ok=True)
    outs = [ASSETS / "figure_1_growth_and_speed.png",
            ASSETS / "figure_2_complex_domain_coloring.png",
            ASSETS / "figure_3_abstraction_ladder.png"]
    figure_1(outs[0])
    figure_2(outs[1])
    figure_3(outs[2])
    if args.dual_axis:
        outs.append(ASSETS / "figure_1_growth_and_speed_dual_axis.png")
        figure_1_dual_axis(outs[-1])
    for p in outs:
        print(f"wrote {p.relative_to(HERE)}  ({p.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
