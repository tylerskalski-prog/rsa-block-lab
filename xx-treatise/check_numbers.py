#!/usr/bin/env python3
"""Re-derive every number quoted in the treatise and assert it.

Oracle: mpmath at 40 significant digits. scipy.special.lambertw (what the figure
script uses) is checked against it too. Run:  python check_numbers.py
Exit code 0 = all checks passed. Also writes oracle.json, which the explorer test reads.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import mpmath as mp
import numpy as np
from scipy.special import lambertw

mp.mp.dps = 40
HERE = Path(__file__).resolve().parent
fails = 0
count = 0


def check(name, got, want, tol):
    global fails, count
    count += 1
    ok = abs(complex(got) - complex(want)) <= tol
    if not ok:
        fails += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}: got {got}  want {want}  (tol {tol})")


def r4(v):
    return float(mp.nstr(v, 30))


# ---- Section I: real inversion -------------------------------------------
c = 18 * mp.log(10)
W0 = mp.lambertw(c)
z0 = mp.e ** W0
check("c = 18 ln 10", c, mp.mpf("41.44653167389282"), 1e-13)
check("W0(c)", W0, mp.mpf("2.722758633354056"), 1e-14)
check("z0 = e^W0 = c/W0", z0, c / W0, mp.mpf(10) ** -35)
check("z0", z0, mp.mpf("15.22225700294136"), 1e-13)
check("z0^z0 / 10^18", z0 ** z0 / mp.mpf(10) ** 18, 1, 1e-30)
check("scipy W0 vs mpmath", lambertw(float(c)).real, float(W0), 1e-14)

# ---- Table 1 --------------------------------------------------------------
T1 = {1: 1, 2: 4, 3: 27, 4: 256, 5: 3125, 6: 46656, 7: 823543, 8: 16777216, 9: 387420489,
      10: 10000000000, 11: 285311670611, 12: 8916100448256, 13: 302875106592253,
      14: 11112006825558016, 15: 437893890380859375, 16: 18446744073709551616,
      17: 827240261886336764177}
for x, v in T1.items():
    check(f"{x}^{x} exact", x ** x, v, 0)
check("16^16 == 2^64", 16 ** 16, 2 ** 64, 0)
check("17^17 has 21 digits", len(str(17 ** 17)), 21, 0)

# ---- Section II: derivatives, midpoint, asymptotic W ----------------------
y = lambda x: x * mp.log10(x)
yp = lambda x: mp.log10(mp.e * x)
est = y(15) + 2 * yp(16)
exact = y(17)
check("y(15)", y(15), mp.mpf("17.641369"), 5e-7)
check("y'(16)", yp(16), mp.mpf("1.638414"), 5e-7)
check("midpoint estimate y(17)", est, mp.mpf("20.918198"), 5e-7)
check("exact y(17)", exact, mp.mpf("20.917632"), 5e-7)
err_pct = (mp.mpf(10) ** (est - exact) - 1) * 100
check("midpoint error on 17^17, % (quoted 0.13%)", round(float(err_pct), 2), 0.13, 0)
third = -mp.mpf(1) / 3 / (16 ** 2 * mp.log(10))  # (h^3/3) y'''(16), h = 1
check("error predicted by (h^3/3) y'''(16)", exact - est, third, 2e-6)
for x, sp, nudge in ((1, "0.4343", "2.3026"), (10, "1.4343", "0.6972"), (15, "1.6104", "0.6210"),
                     (16, "1.6384", "0.6103"), (100, "2.4343", "0.4108"), (1000, "3.4343", "0.2912")):
    check(f"Table 2 speed x={x}", round(r4(yp(x)), 4), float(sp), 0)
    check(f"Table 2 nudge x={x}", round(r4(1 / yp(x)), 4), float(nudge), 0)

zg = 100 * mp.log(10)
L1, L2 = mp.log(zg), mp.log(mp.log(zg))
Wg = L1 - L2 + L2 / L1
xg_est, xg_true = zg / Wg, zg / mp.lambertw(zg)
check("googol 3-term W", round(r4(Wg), 4), 4.0569, 0)
check("googol x estimate", round(r4(xg_est), 2), 56.76, 0)
check("googol x true", round(r4(xg_true), 4), 56.9612, 0)
check("googol error % (quoted 0.36%)", round(r4((xg_true - xg_est) / xg_true * 100), 2), 0.36, 0)

# ---- Section III ----------------------------------------------------------
check("15^15 < 2^64 <= 16^16", int(15 ** 15 < 2 ** 64 <= 16 ** 16), 1, 0)
age_s = mp.mpf("13.787e9") * mp.mpf("365.25") * 86400   # Planck 2018 age
check("age of universe, s (~4.35e17)", round(r4(age_s / 1e17), 2), 4.35, 0)
check("2^64 ops at 1e9/s, years", round(r4(mp.mpf(2) ** 64 / 1e9 / (mp.mpf("365.25") * 86400))), 585, 0)
for R0, want in ((2, "0.7968"),):
    Rinf = 1 + mp.lambertw(-R0 * mp.e ** (-R0)) / R0
    check(f"SIR final size R0={R0}", round(r4(Rinf), 4), float(want), 0)
    check("SIR equation residual", (1 - Rinf) * mp.e ** (R0 * Rinf), 1, 1e-30)

# ---- Section IV: complex roots --------------------------------------------
oracle = {"y": 18, "c": str(c), "roots": {}}
table3 = {0: (15.2223, 0.0, 15.2223), 1: (2.7947, -7.0306, 7.5657), 2: (0.4334, -3.6785, 3.7040),
          3: (0.1199, -2.3857, 2.3887), 4: (0.0420, -1.7563, 1.7568), 5: (0.0152, -1.3880, 1.3881),
          6: (0.0044, -1.1471, 1.1471), 7: (-0.0005, -0.9773, 0.9773)}
first_neg = None
for k in range(-15, 16):
    Wk = mp.lambertw(c, k)
    zk = mp.exp(Wk)
    oracle["roots"][k] = [float(zk.real), float(zk.imag)]
    sheet = (Wk.imag - mp.arg(zk)) / (2 * mp.pi)
    check(f"z_{k} lives on sheet n={k}", round(float(sheet), 12), k, 0)
    check(f"z_{k} satisfies z ln z = c on its sheet", zk * Wk, c, mp.mpf(10) ** -30)
    sz = complex(np.exp(lambertw(float(c), k)))
    check(f"scipy z_{k}", sz, complex(zk), 1e-12)
    if k > 0 and first_neg is None and zk.real < 0:
        first_neg = k
    if abs(k) in table3:
        re, im, mod = table3[abs(k)]
        check(f"Table 3 Re z_{k}", round(r4(zk.real), 4), re, 0)
        check(f"Table 3 Im z_{k}", round(r4(zk.imag), 4), im if k >= 0 else -im, 0)
        check(f"Table 3 |z_{k}|", round(r4(abs(zk)), 4), mod, 0)
check("first k>0 with Re z_k < 0", first_neg, 7, 0)
check("conjugate pairs z_{-k} = conj z_k", mp.exp(mp.lambertw(c, -3)), mp.conj(mp.exp(mp.lambertw(c, 3))),
      mp.mpf(10) ** -30)
args = [float(mp.degrees(mp.arg(mp.exp(mp.lambertw(c, k))))) for k in range(1, 2001)]
check("arg z_k (k=1..2000) stays in (-91 deg, 0): no winding", int(min(args) > -91 and max(args) < 0), 1, 0)

# ---- Section V ------------------------------------------------------------
L0 = -mp.lambertw(-1)
check("L0 for b=e (lower half-plane)", L0, mp.mpc("0.3181315052047641", "-1.337235701430689"), 1e-15)
check("e^L0 = L0 (fixed point)", mp.e ** L0, L0, mp.mpf(10) ** -30)
check("L_{-1} = conj(L0)", -mp.lambertw(-1, -1), mp.conj(L0), mp.mpf(10) ** -30)
check("e^(1/e)", round(r4(mp.e ** (1 / mp.e)), 4), 1.4447, 0)
check("2e = e^e", round(r4(mp.e ** mp.e), 2), 15.15, 0)
check("3e = e^e^e (x1e6)", round(r4(mp.e ** mp.e ** mp.e / 1e6), 2), 3.81, 0)
check("2.5e, linear-interpolation sexp", round(r4(mp.e ** mp.e ** mp.e ** mp.mpf("0.5")), 1), 181.3, 0)
check("2.5e from sexp(0.5)=1.6463542 (literature value)",
      round(r4(mp.e ** mp.e ** mp.mpf("1.6463542"))), 179, 0)

# roots for the explorer test: several targets y across its slider range [1, 100]
oracle["multi"] = {}
for yy in ("1", "1.5", "2", "3.7", "10", "18", "42.5", "77", "100"):
    cc = mp.mpf(yy) * mp.log(10)
    oracle["multi"][yy] = {str(k): [float(mp.exp(mp.lambertw(cc, k)).real),
                                    float(mp.exp(mp.lambertw(cc, k)).imag)] for k in range(-15, 16)}
(HERE / "oracle.json").write_text(json.dumps(oracle, indent=1))
print(f"\n{count - fails}/{count} checks passed")
sys.exit(1 if fails else 0)
