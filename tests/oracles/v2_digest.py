"""Parity digest from the unchanged v2 Python simulator (oracle for test T4).

For every pair of primes p < q < 100, every e with 1 < e < phi and gcd(e, phi) = 1,
emit one line "p,q,e,d,c,m" with m = 2 mod N and c = m^e mod N, sorted by p, q, e.
d comes from v2's private_exponent(). Prints the line count and the SHA-256 of the
text (every line terminated by "\n").

Run:  python -I tests/oracles/v2_digest.py            (Windows: py -I ...)
      python -I tests/oracles/v2_digest.py --out lines.txt   also writes the lines
"""
import hashlib
import importlib.util
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
V2_PATH = ROOT / "python" / "rsa_block_simulator.py"


def load_v2():
    spec = importlib.util.spec_from_file_location("rsa_block_simulator_v2", V2_PATH)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod  # dataclasses needs the module registered
    spec.loader.exec_module(mod)
    return mod


def lines_from_v2(v2):
    primes = [n for n in range(2, 100) if v2.is_prime(n)]
    out = []
    for p in primes:
        for q in primes:
            if p >= q:
                continue
            n, phi = p * q, (p - 1) * (q - 1)
            if n <= 2:
                continue
            m = 2 % n
            for e in range(2, phi):
                if math.gcd(e, phi) != 1:
                    continue
                d, _ = v2.private_exponent(phi, e)
                out.append(f"{p},{q},{e},{d},{pow(m, e, n)},{m}")
    return out


def main(argv):
    lines = lines_from_v2(load_v2())
    text = "\n".join(lines) + "\n"
    print(f"lines {len(lines)}")
    print(f"sha256 {hashlib.sha256(text.encode('ascii')).hexdigest()}")
    if "--out" in argv:
        pathlib.Path(argv[argv.index("--out") + 1]).write_text(text, encoding="ascii", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
