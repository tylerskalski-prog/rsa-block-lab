#!/usr/bin/env python3
"""Independent numerical check of Kneser's tetration for base e.

Solves F(z+1) = exp(F(z)) with F(z) -> L (upper fixed point) as Im z -> +inf and
F(z) -> conj(L) as Im z -> -inf, by Kouznetsov's Cauchy-integral iteration on the strip
-1 <= Re z <= 1, |Im z| <= A. The unknown is f(y) = F(iy); the right edge is exp(f), the left
edge is log(f), and the top and bottom edges are the fixed points. Paulsen and Cowgill (2017)
proved these conditions single out Kneser's solution. F is then normalised so that F(x0) = 1,
and tet_e(t) = F(x0 + t).

Usage:  python kneser.py      prints tet_e(0.5), tet_e(2.5) and functional-equation residuals
"""
from __future__ import annotations

import numpy as np
from scipy.optimize import brentq
from scipy.special import lambertw

L = -complex(lambertw(-1, -1))          # 0.3181 + 1.3372i, the upper fixed point of exp


def solve(A: float = 30.0, N: int = 700, tol: float = 1e-13, max_iter: int = 5000):
    """Return a function F(z) for complex z with -1 < Re z < 1 (Kneser tetration, unnormalised)."""
    u, wu = np.polynomial.legendre.leggauss(N)
    s = 3.0                                      # cluster nodes near Im z = 0
    y = A * np.sinh(s * u) / np.sinh(s)
    wy = wu * A * s * np.cosh(s * u) / np.sinh(s)

    def edges(z):
        top = L / (2j * np.pi) * (np.log(-1 + 1j * A - z) - np.log(1 + 1j * A - z))
        bot = np.conj(L) / (2j * np.pi) * (np.log(1 - 1j * A - z) - np.log(-1 - 1j * A - z))
        return top + bot

    Z = 1j * y
    m_right = 1j * wy[None, :] / (1 + 1j * y[None, :] - Z[:, None])
    m_left = -1j * wy[None, :] / (-1 + 1j * y[None, :] - Z[:, None])
    fixed = edges(Z)
    f = np.where(y >= 0, L + (1 - L) * np.exp(-y), np.conj(L) + (1 - np.conj(L)) * np.exp(y))
    for _ in range(max_iter):
        new = (m_right @ np.exp(f) + m_left @ np.log(f)) / (2j * np.pi) + fixed
        new = 0.5 * (new + np.conj(new[::-1]))   # F(conj z) = conj F(z)
        change = np.max(np.abs(new - f))
        f = 0.5 * f + 0.5 * new
        if change < tol:
            break
    else:
        raise RuntimeError(f"no convergence, last change {change:.2e}")

    def F(z):
        z = complex(z)
        right = np.sum(np.exp(f) * 1j * wy / (1 + 1j * y - z))
        left = -np.sum(np.log(f) * 1j * wy / (-1 + 1j * y - z))
        return (right + left) / (2j * np.pi) + edges(z)

    return F


def tet_e_half(A: float = 30.0, N: int = 700):
    """Return (tet_e(0.5), max residual of F(z+1) = exp(F(z)) at test points)."""
    F = solve(A, N)
    x0 = brentq(lambda x: F(x).real - 1, -0.6, 0.6)
    half = F(x0 + 0.5).real
    tests = (-0.7 + 0.3j, -0.4 + 0j, -0.2 - 0.5j, -0.5 + 0.9j)
    resid = max(abs(F(z + 1) - np.exp(F(z))) for z in tests)
    return half, resid


if __name__ == "__main__":
    for A, N in ((24.0, 400), (30.0, 700)):
        h, r = tet_e_half(A, N)
        print(f"A={A:g} N={N}: tet_e(0.5) = {h:.13f}   tet_e(2.5) = {np.exp(np.exp(h)):.6f}   residual {r:.1e}")
