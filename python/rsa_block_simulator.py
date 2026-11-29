"""
RSA & Extended Euclidean Geometric Block Simulator (Python CLI)

Same machine as rsa_visual_block_simulator.html:
  1. Key generation: N = p*q, phi(N) = (p-1)(q-1), lambda(N) = lcm(p-1, q-1)
  2. Extended Euclid as rectangle slicing, 90-degree rotation and A/B counter stacking,
     with the signed recipe (leftover = s*phi + t*e) that proves the odd/even rule
  3. Encryption / decryption by modular exponentiation, plus CRT decryption

Usage (PowerShell or any shell):
  python rsa_block_simulator.py                         # default p=5 q=11 e=11 m=2
  python rsa_block_simulator.py --p 5 --q 11 --e 7 --m 2
  python rsa_block_simulator.py --selftest              # brute-force check vs pow(e, -1, phi)

Requires Python 3.8+ (pow with a negative exponent for the self-test). Output is plain ASCII.
"""
from __future__ import annotations

import argparse
import math
import sys
from dataclasses import dataclass

MAX_PRIME = 9973  # same cap as the HTML page


def is_prime(n: int) -> bool:
    if n < 2:
        return False
    if n % 2 == 0:
        return n == 2
    for i in range(3, math.isqrt(n) + 1, 2):
        if n % i == 0:
            return False
    return True


@dataclass
class Step:
    k: int
    W: int
    H: int
    q: int
    rem: int
    A: int
    B: int
    s: int  # signed coefficient of phi in the leftover
    t: int  # signed coefficient of e in the leftover


def block_machine(phi: int, e: int) -> tuple[list[Step], int]:
    """Slice/rotate/swap&stack until the leftover is 0. Returns (steps with rem > 0, gcd)."""
    W, H = phi, e
    A, B = 0, 1
    s0, s1, t0, t1 = 1, 0, 0, 1
    steps: list[Step] = []
    while H > 0:
        q, rem = divmod(W, H)
        if rem == 0:
            break  # H is the gcd
        A, B = B, A + q * B          # swap & stack (unsigned counters)
        s0, s1 = s1, s0 - q * s1     # signed recipe: rem = s1*phi + t1*e
        t0, t1 = t1, t0 - q * t1
        steps.append(Step(len(steps) + 1, W, H, q, rem, A, B, s1, t1))
        W, H = H, rem
    return steps, H


def private_exponent(phi: int, e: int) -> tuple[int, list[Step]]:
    """d with e*d == 1 (mod phi), using the even/odd swap rule. Raises ValueError if none exists."""
    if not 1 < e < phi:
        raise ValueError(f"e must satisfy 1 < e < phi(N) = {phi} (got {e}).")
    steps, g = block_machine(phi, e)
    if g != 1:
        raise ValueError(f"gcd(e, phi(N)) = gcd({e}, {phi}) = {g}, not 1, so e has no inverse.")
    B = steps[-1].B
    d = B if len(steps) % 2 == 0 else phi - B
    return d, steps


def crt_decrypt(c: int, p: int, q: int, d: int) -> dict[str, int]:
    dp = d % (p - 1) or (p - 1)  # only p = 2 gives 0; c^1 is then correct
    dq = d % (q - 1) or (q - 1)
    q_inv = pow(q, -1, p)
    m1, m2 = pow(c, dp, p), pow(c, dq, q)
    h = (q_inv * (m1 - m2)) % p
    return {"dP": dp, "dQ": dq, "qInv": q_inv, "m1": m1, "m2": m2, "h": h, "m": m2 + h * q}


def run_demo(p: int, q: int, e: int, message: int, out=print) -> int:
    for name, v in (("p", p), ("q", q)):
        if not (2 <= v <= MAX_PRIME and is_prime(v)):
            raise ValueError(f"{name} must be a prime from 2 to {MAX_PRIME} (got {v}).")
    if p == q:
        raise ValueError("p and q must be two different primes.")
    N, phi = p * q, (p - 1) * (q - 1)
    lam = phi // math.gcd(p - 1, q - 1)
    if not 0 <= message < N:
        raise ValueError(f"message must satisfy 0 <= m < N = {N} (got {message}).")

    d, steps = private_exponent(phi, e)
    out(f"\nN = {p} x {q} = {N}   phi(N) = {p-1} x {q-1} = {phi}   lambda(N) = lcm({p-1}, {q-1}) = {lam}")
    out(f"\n--- Block slicing & stacking for phi(N)={phi}, e={e} ---")
    out(f"Start: board {phi}x{e}, A=0, B=1")
    for st in steps:
        sign = "-" if st.t < 0 else "+"
        out(f"Step {st.k}: slice {st.W}x{st.H} -> {st.q} square(s) of {st.H}x{st.H}, leftover {st.rem}x{st.H}"
            f" | A={st.A}, B={st.B} | {st.rem} = {st.s}*{phi} {sign} {abs(st.t)}*{e}")
        assert st.s * phi + st.t * e == st.rem and abs(st.t) == st.B and (st.t < 0) == (st.k % 2 == 1)
    last = steps[-1]
    parity = "even -> d = B" if len(steps) % 2 == 0 else f"odd -> d = phi - B = {phi} - {last.B}"
    out(f"Total swaps: {len(steps)} ({parity})  =>  d = {d}   [signed t = {last.t}, and t mod {phi} = {last.t % phi}]")
    if (e * d) % phi != 1:
        raise RuntimeError("modular inverse verification failed")  # never expected
    out(f"Check: {e} x {d} mod {phi} = {(e * d) % phi}   Smallest working d (mod lambda, PKCS #1 form) = {d % lam}")
    if (e * e) % lam == 1:
        out(f"Heads-up: {e}^2 = 1 (mod lambda) -> e is its own inverse; encrypting twice returns the plaintext.")

    c = pow(message, e, N)
    m_back = pow(c, d, N)
    crt = crt_decrypt(c, p, q, d)
    out(f"\nPublic key : (N={N}, e={e})")
    out(f"Private key: (N={N}, d={d})")
    out(f"Encryption : c = {message}^{e} mod {N} = {c}")
    out(f"Decryption : m = {c}^{d} mod {N} = {m_back}")
    out(f"CRT        : dP={crt['dP']} dQ={crt['dQ']} qInv={crt['qInv']} m1={crt['m1']} m2={crt['m2']}"
        f" h={crt['h']} -> m = {crt['m2']} + {crt['h']}*{q} = {crt['m']}")
    if m_back != message or crt["m"] != message:
        raise RuntimeError("decryption mismatch")  # never expected
    out("Round trip OK.")
    return d


def self_test() -> int:
    """Every key with p, q < 100: compare d with pow(e, -1, phi) and round-trip sample messages."""
    primes = [n for n in range(2, 100) if is_prime(n)]
    ok = bad = rejected = 0
    for p in primes:
        for q in primes:
            if p >= q:
                continue
            phi, N = (p - 1) * (q - 1), p * q
            for e in range(2, phi):
                if math.gcd(e, phi) != 1:
                    try:
                        private_exponent(phi, e)
                        bad += 1
                    except ValueError:
                        rejected += 1
                    continue
                d, _ = private_exponent(phi, e)
                stride = 1 if N <= 300 else N // 60
                rt = all(pow(pow(m, e, N), d, N) == m == crt_decrypt(pow(m, e, N), p, q, d)["m"]
                         for m in range(0, N, stride))
                if d == pow(e, -1, phi) and rt:
                    ok += 1
                else:
                    bad += 1
    print(f"self-test: {ok} keys correct, {bad} wrong, {rejected} non-coprime e correctly rejected")
    return 0 if bad == 0 else 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="RSA block-machine simulator")
    ap.add_argument("--p", type=int, default=5)
    ap.add_argument("--q", type=int, default=11)
    ap.add_argument("--e", type=int, default=11)
    ap.add_argument("--m", type=int, default=2, help="message, 0 <= m < N")
    ap.add_argument("--selftest", action="store_true", help="brute-force check every key with p, q < 100")
    args = ap.parse_args(argv)
    if args.selftest:
        return self_test()
    try:
        run_demo(args.p, args.q, args.e, args.m)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
