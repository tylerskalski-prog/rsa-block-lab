/* RSA Block Lab - js/ui/lessons.js
 * The eight lessons (plan, Lessons and quiz: L1-L8) as data: RBL.lessons = [ { id, title, goal, body, example, checkpoint } ].
 * body: array of paragraphs; an entry { f: '...' } is a formula line shown in monospace.
 * example: { inputs: { p, q, e }, mode, message?, text?, pad?, route, step? }  (step: 0-based index or 'last').
 * checkpoint: { question, answer, explain, accepts? }. Every answer is COMPUTED at first use from the lesson's example
 * through the core (rsa, machine, text, bigmath); nothing here is a stored result. Getters are memoised.
 * Outside facts cite their source: Sorenson-Webster (arXiv:1509.00864), RFC 8017, FIPS 180-4, FIPS 186-5. No estimates. */
(function (root) {
  'use strict';
  const R = () => root.RBL;

  /** Memoised getter: obj[name] is computed by fn() on first read. */
  function lazy(obj, name, fn) {
    let done = false, val;
    Object.defineProperty(obj, name, { enumerable: true, configurable: true,
      get() { if (!done) { val = fn(); done = true; } return val; } });
    return obj;
  }
  function key(p, q, e, mode) {
    const r = R().rsa.deriveKey(p, q, e, mode || 'phi');
    if (!r.ok) throw new Error('lessons: example key is invalid: ' + r.errors[0].message);
    return r.key;
  }
  function preset2048() {
    const ps = R().presets;
    if (!Array.isArray(ps)) return null;
    const pr = ps.find((x) => x && Number(x.bits) === 2048);
    if (!pr) return null;
    const src = pr.inputs || pr;
    if (src.p === undefined || src.q === undefined) return null;
    return { name: pr.name || pr.label || '2048-bit / 65537', p: String(src.p), q: String(src.q), e: String(src.e === undefined ? '65537' : src.e) };
  }

  const lessons = [];
  function lesson(def, example, checkpoint) {
    const L = Object.assign({}, def);
    if (typeof example === 'function') lazy(L, 'example', example); else L.example = example;
    lazy(L, 'checkpoint', checkpoint);
    lessons.push(L);
    return L;
  }

  /* ---------------- L1 ---------------- */
  lesson({
    id: 'L1', title: 'Remainders and the clock',
    goal: 'Compute a modular power by hand and see that RSA encryption is arithmetic on a clock with N marks.',
    body: [
      'Dividing a whole number a by a positive number n gives a quotient q and a remainder r. The remainder is the part that does not fit, and it is always smaller than n. We write r = a mod n.',
      { f: 'a = q·n + r,   0 ≤ r < n,   r = a mod n' },
      'Arithmetic modulo n keeps only remainders. The values 0, 1, …, n − 1 behave like the marks on a clock face with n positions: counting n steps forward brings you back to where you started. Two numbers that leave the same remainder are called congruent, written a ≡ b (mod n).',
      'Remainders respect addition and multiplication. If a ≡ a′ and b ≡ b′ (mod n), then a + b ≡ a′ + b′ and a·b ≡ a′·b′ (mod n). This is what makes enormous powers manageable: to compute m^e mod n you may reduce after every multiplication, so no intermediate value ever exceeds n².',
      { f: '(a·b) mod n = ((a mod n)·(b mod n)) mod n' },
      'For example, 3^4 = 81 = 11·7 + 4, so 3^4 mod 7 = 4. Reducing as you go gives the same answer with small numbers only: 3·3 = 9 ≡ 2, then 2·3 = 6, then 6·3 = 18 ≡ 4.',
      'RSA works on such a clock. Choose two different primes p and q and set N = p·q. The public key is the pair (N, e). A message is a number m with 0 ≤ m < N, and its ciphertext is a single remainder:',
      { f: 'c = m^e mod N' },
      'Decryption uses a private exponent d that undoes e. It must satisfy e·d ≡ 1 (mod M), where M is either φ(N) = (p − 1)(q − 1) or λ(N) = lcm(p − 1, q − 1). Then c^d mod N returns m. Such a d exists exactly when gcd(e, M) = 1, and Lessons 2 to 4 show how the block machine finds it.',
      { f: 'm = c^d mod N,   e·d ≡ 1 (mod M)' },
      'The example loads the smallest key in the app: p = 5, q = 11, so N = 55 and φ(N) = 40, with e = 11, which shares no factor with 40. The message is m = 2. Before you look at the Crypto view, work out the ciphertext yourself: multiply by 2 eleven times, reducing modulo 55 whenever the running value reaches 55 or more.',
    ],
  }, { inputs: { p: '5', q: '11', e: '11' }, mode: 'phi', message: '2', route: 'crypto' }, () => {
    const k = key(5n, 11n, 11n), m = 2n;
    const c = R().rsa.encrypt(m, k);
    const chain = []; let acc = 1n;
    for (let i = 1n; i <= k.e; i++) { acc = acc * m % k.N; chain.push(acc.toString()); }
    return {
      question: `What is ${m}^${k.e} mod ${k.N}?`,
      answer: c,
      explain: `Multiply by ${m} and reduce mod ${k.N} each time: ${chain.join(', ')}. After ${k.e} multiplications the remainder is ${c}, so c = ${c}. Decrypting with d = ${k.d} gives ${c}^${k.d} mod ${k.N} = ${R().rsa.decrypt(c, k)}, the message again.`,
    };
  });

  /* ---------------- L2 ---------------- */
  lesson({
    id: 'L2', title: "Slicing squares is Euclid's algorithm",
    goal: 'Recognise each machine step as one division of the Euclidean algorithm and read the greatest common divisor off the last square.',
    body: [
      'The Euclidean algorithm computes the greatest common divisor of two numbers by repeated division with remainder. It rests on one identity: any number that divides both W and H also divides W − q·H, and the converse holds as well. So replacing the pair (W, H) by (H, W mod H) never changes the common divisors.',
      { f: 'gcd(W, H) = gcd(H, W mod H)' },
      'The block machine draws this as a board. It starts with a rectangle of width W = M and height H = e. One step cuts as many H × H squares as fit across the width, then keeps the leftover strip:',
      { f: 'q = ⌊W / H⌋,   r = W − q·H,   next board = H × r' },
      'The strip is H tall and r wide, so turning it a quarter turn gives the next board, H wide and r tall. Because r < H, every board is strictly smaller than the one before, and the process must stop. It stops at the first cut that leaves no strip, r = 0. At that moment the squares just cut have side H, and H is the greatest common divisor of M and e: it divides every board that came before.',
      'For RSA the machine must end on squares of side 1, which is the condition gcd(e, M) = 1. If the last square is larger, say side 5, then e and M share the factor 5 and no private exponent exists; the Keys view then offers the nearest usable e.',
      'The app counts a step for every cut that leaves a strip. That count is K, the number of steps shown in the key bar; the final cut that clears the board is not counted, because it changes nothing in the towers of Lesson 3.',
      'The example loads φ(N) = 40 and e = 11. The first step is 40 = 3·11 + 7: three squares of side 11 come off, and a strip 11 × 7 remains. Turn it, and the second board is 11 wide and 7 tall. Open the Machine view at step 1, look at the board that follows, and count the squares of side 7 that the next cut removes.',
    ],
  }, { inputs: { p: '5', q: '11', e: '11' }, mode: 'phi', route: 'machine', step: 0 }, () => {
    const run = key(5n, 11n, 11n).machine;
    const s1 = run.steps[0], s2 = run.steps[1];
    return {
      question: `After step 1 the board is ${s2.W} × ${s2.H}. How many squares of side ${s2.H} does the next cut remove?`,
      answer: s2.q,
      explain: `Step 1: ${s1.W} = ${s1.q}·${s1.H} + ${s1.r}, leaving the ${s2.W} × ${s2.H} board. Step 2: q = ⌊${s2.W} / ${s2.H}⌋ = ${s2.q}, because ${s2.q}·${s2.H} = ${s2.q * s2.H} ≤ ${s2.W} < ${(s2.q + 1n) * s2.H}. The strip left over is ${s2.r} wide.`,
    };
  });

  /* ---------------- L3 ---------------- */
  lesson({
    id: 'L3', title: 'Swap and stack builds the inverse',
    goal: 'Run the two counter towers by hand and connect their heights to the coefficients of the extended Euclidean algorithm.',
    body: [
      'Cutting squares finds gcd(M, e). To find the private exponent the machine also keeps two counter towers, Slot A and Slot B. They start at A = 0 and B = 1. At every step, after the cut has fixed the quotient q, the towers change by one rule, called swap and stack:',
      { f: 'A′ = B,   B′ = A + q·B' },
      'Read it as a physical move. The old B tower slides into Slot A (the swap). Then q copies of that same old B are stacked on top of the old A, and the result becomes the new B (the stack). Nothing else happens, and only additions and one multiplication by the small number q are needed.',
      'The towers record the extended Euclidean algorithm. At every step k there are integers s_k and t_k with',
      { f: 's_k·M + t_k·e = r_k,   |t_k| = B_k' },
      'where r_k is the remainder cut at step k. The machine never stores the signs; the heights are the absolute values, and Lesson 4 shows that the sign of t_k simply alternates.',
      'In matrix form, one step multiplies the column (B, A) by a matrix that depends only on q:',
      { f: '(B_k, A_k) = [[q_k, 1], [1, 0]] · (B_{k−1}, A_{k−1})' },
      'Each such matrix has determinant −1. The product of the first k of them, P_k, therefore has determinant (−1)^k, and its first column is exactly (B_k, A_k). The Machine view shows this product under the ledger; the app checks these identities at every step of every run.',
      'The towers grow quickly but are bounded: when the machine ends with gcd 1, the final height satisfies B_K ≤ (M − 1)/2. So the result is always a number smaller than M, ready to become d.',
      'The example is the same key as before, M = 40 and e = 11. The first quotient is q = 3, so after step 1 the towers are A = 1 and B = 0 + 3·1 = 3. Step through the Machine view yourself and keep your own ledger of A and B. The checkpoint asks for the height of Slot B after the third step.',
    ],
  }, { inputs: { p: '5', q: '11', e: '11' }, mode: 'phi', route: 'machine', step: 0 }, () => {
    const run = key(5n, 11n, 11n).machine;
    const rows = run.steps.slice(0, 3).map((s) => `step ${s.k}: q = ${s.q}, A = ${s.Bold}, B = ${s.Aold} + ${s.q}·${s.Bold} = ${s.B}`);
    return {
      question: 'For M = 40 and e = 11, what is the height of Slot B after step 3?',
      answer: run.steps[2].B,
      explain: `Start with A = 0, B = 1. ${rows.join('; ')}. So B = ${run.steps[2].B} after step 3.`,
    };
  });

  /* ---------------- L4 ---------------- */
  lesson({
    id: 'L4', title: 'Why the odd/even rule works',
    goal: 'Prove that d = B_K when K is even and d = M − B_K when K is odd, using the signs of the Bezout coefficients.',
    body: [
      'When the machine stops, the last strip it cut had width 1, so the last counted step has remainder r_K = gcd(M, e) = 1. The identity from Lesson 3 at that step reads',
      { f: 's_K·M + t_K·e = 1' },
      'Reduce both sides modulo M. The term s_K·M vanishes, leaving t_K·e ≡ 1 (mod M). So t_K is an inverse of e modulo M, and the private exponent d is t_K reduced into the range 0 to M − 1. What remains is the sign of t_K, because the tower only stores its size B_K.',
      'The coefficients obey the recurrence t_k = t_{k−2} − q_k·t_{k−1}, starting from t_{−1} = 0 and t_0 = 1. Suppose t_{k−2} is zero or has the sign opposite to t_{k−1}, as at the start. Then −q_k·t_{k−1} has the sign opposite to t_{k−1}, and t_{k−2} is zero or shares that sign, so t_k is a sum of terms of one sign, and its size is |t_{k−2}| + q_k·|t_{k−1}|. That is exactly the stack rule B′ = A + q·B, and t_k has the sign opposite to t_{k−1}, which keeps the assumption true for the next step. By induction:',
      { f: 't_k = (−1)^k · B_k' },
      'The matrices give the same fact from another angle: det P_k = (−1)^k, and det R_k = s_{k−1}·t_k − t_{k−1}·s_k = (−1)^k, so the signs must alternate step by step.',
      'Now the rule follows at once. If K is even, t_K = B_K is already a positive inverse below M, so d = B_K. If K is odd, t_K = −B_K, and adding M gives the representative in range:',
      { f: 'K even: d = B_K      K odd: d = M − B_K' },
      'A check always closes the loop: e·d mod M must equal 1. The app runs that check, and the invariants I1 to I6, on every key it derives.',
      'The example loads p = 5, q = 11 and e = 7, so M = φ(N) = 40. The board runs 40 × 7, then 7 × 5, then 5 × 2, and the next cut clears the board, so K = 3, an odd number of steps. Look at the ledger and the matrices at the last step, read off B_K, and apply the rule.',
    ],
  }, { inputs: { p: '5', q: '11', e: '7' }, mode: 'phi', route: 'machine', step: 'last' }, () => {
    const k = key(5n, 11n, 7n), run = k.machine, BK = run.steps[run.K - 1].B;
    const even = run.K % 2 === 0;
    return {
      question: `The machine for e = ${k.e}, φ = ${k.M} runs K = ${run.K} steps and ends with B = ${BK}. What is d?`,
      answer: run.d,
      explain: `K = ${run.K} is ${even ? 'even' : 'odd'}, so ${even ? `d = B = ${BK}` : `d = M − B = ${k.M} − ${BK} = ${run.d}`}. Check: ${k.e}·${run.d} = ${k.e * run.d} = ${k.e * run.d / k.M}·${k.M} + ${k.e * run.d % k.M}, so e·d ≡ 1 (mod ${k.M}).`,
    };
  });

  /* ---------------- L5 ---------------- */
  lesson({
    id: 'L5', title: 'Encrypting with square-and-multiply',
    goal: 'Compute m^e mod N with one squaring per bit of e and one multiplication per further 1 bit, and count the work for e = 65537.',
    body: [
      'Multiplying m by itself e − 1 times is hopeless when e has hundreds of digits. Square-and-multiply needs only about two operations per bit of the exponent. Write e in binary and read the bits from the left. Start with r = m, which accounts for the leading 1. For each following bit, square r; if that bit is 1, also multiply by m. Reduce modulo N after every operation.',
      { f: 'for each bit after the first:  r ← r² mod N;  if bit = 1: r ← r·m mod N' },
      'Each squaring doubles the exponent that r represents, and each multiplication adds one to it, so after the last bit r = m^e mod N. The work is fixed by the shape of e alone:',
      { f: 'squarings = bitLength(e) − 1,   multiplications = popcount(e) − 1' },
      'Here bitLength(e) is the number of binary digits of e and popcount(e) is the number of 1 bits. The same routine decrypts, with d in place of e; since d is about as long as N, decryption does far more work than encryption with a small e.',
      'The example key is p = 97, q = 89, so N = 8633, with e = 5 and message m = 1234. In binary 5 is 101: after the leading 1 comes a 0 (square only) and a 1 (square, then multiply), so encryption costs two squarings and one multiplication. The Crypto view shows every row of this trace, with the value of r after each operation.',
      'Real keys use a public exponent of a special shape. FIPS 186-5 requires e to be an odd integer with 2^16 < e < 2^256, and the smallest odd number above 2^16 is 65537 = 2^16 + 1, which is also prime. Its binary form is a 1, then fifteen 0 bits, then a final 1. Use the two formulas above to count the modular multiplications, squarings included, that one encryption with e = 65537 performs, for any modulus and any message.',
      'One caution about the comparison with decryption: these counts say how many operations happen, not how long each one takes. The Live lab measures time on this device instead of quoting a figure.',
    ],
  }, { inputs: { p: '97', q: '89', e: '5' }, mode: 'phi', message: '1234', route: 'crypto' }, () => {
    const k = key(97n, 89n, 5n), E = 65537n;
    const t = R().rsa.powSteps(1234n, E, k.N);
    return {
      question: 'How many modular multiplications, squarings included, does one encryption with e = 65537 take?',
      answer: BigInt(t.squarings + t.multiplies),
      explain: `65537 in binary is ${E.toString(2)} (${t.bits} bits, two of them 1). Squarings = ${t.bits} − 1 = ${t.squarings}; multiplications = 2 − 1 = ${t.multiplies}; total ${t.squarings + t.multiplies}. Running the trace on the example, 1234^65537 mod ${k.N} = ${t.result}.`,
    };
  });

  /* ---------------- L6 ---------------- */
  lesson({
    id: 'L6', title: 'Faster decryption with the CRT',
    goal: 'Decrypt with two half-size exponentiations and recombine the results with Garner\'s formula.',
    body: [
      'Whoever holds the private key knows p and q, not only N. The Chinese Remainder Theorem says that a number below N = p·q is fixed by its remainders modulo p and modulo q, because p and q are coprime. So decryption can work in the two small worlds separately and combine the answers at the end.',
      'First shrink the exponent. By Fermat\'s little theorem c^(p−1) ≡ 1 (mod p) when p does not divide c, so the exponent only matters modulo p − 1, and likewise for q. RFC 8017 stores these reduced exponents and one inverse in the private key:',
      { f: 'dP = d mod (p − 1),   dQ = d mod (q − 1),   qInv = q^(−1) mod p' },
      'Then decrypt twice, each time with a modulus half as long and an exponent half as long:',
      { f: 'm₁ = c^dP mod p,   m₂ = c^dQ mod q' },
      'Finally recombine. Garner\'s form, which RFC 8017 uses in its decryption primitive RSADP, finds the one number below N with those two remainders:',
      { f: 'h = qInv·(m₁ − m₂) mod p,   m = m₂ + q·h' },
      'Why it works: m₂ + q·h is congruent to m₂ modulo q whatever h is. Modulo p, the term q·h equals q·qInv·(m₁ − m₂) ≡ m₁ − m₂, so the total is m₁. And because 0 ≤ h < p, the result lies between 0 and N − 1. The reduction "mod p" must return a value in 0 … p − 1 even when m₁ < m₂; the app\'s mod function always does, so h is never negative.',
      'Each half-size exponentiation handles numbers half as long, which is where the saving comes from. How large the saving is depends on the arithmetic and the machine, so this lesson quotes no figure: the Live lab times both methods on this device and reports the ratio with its n.',
      'The example keeps the key p = 97, q = 89, e = 5 and the message 1234, and opens the CRT card in the Crypto view. Encrypt, then follow the card: it shows dP, dQ, qInv, m₁, m₂ and h. The checkpoint gives you the three remainders and asks you to recombine them by hand.',
    ],
  }, { inputs: { p: '97', q: '89', e: '5' }, mode: 'phi', message: '1234', route: 'crypto' }, () => {
    const k = key(97n, 89n, 5n), c = R().rsa.encrypt(1234n, k), r = R().rsa.crt(c, k);
    return {
      question: `Recombine m from m₁ = ${r.m1}, m₂ = ${r.m2}, qInv = ${r.qInv}, p = ${k.p}, q = ${k.q}.`,
      answer: r.m,
      explain: `h = ${r.qInv}·(${r.m1} − ${r.m2}) mod ${k.p} = ${r.qInv * (r.m1 - r.m2)} mod ${k.p} = ${r.h}. m = ${r.m2} + ${k.q}·${r.h} = ${r.m}. This is the original message, recovered from c = ${c}; plain decryption c^d mod N with d = ${k.d} gives ${R().rsa.decrypt(c, k)} too.`,
    };
  });

  /* ---------------- L7 ---------------- */
  lesson({
    id: 'L7', title: 'Why textbook RSA leaks, and how padding fixes it',
    goal: 'See that textbook RSA is deterministic, what that reveals, and how random padding and OAEP remove the leak.',
    body: [
      'Textbook RSA is the bare map m ↦ m^e mod N. It has no secret randomness: the same message under the same key always gives the same ciphertext. That one fact causes several leaks.',
      'Equal messages are visible. Encrypt a text one character at a time and every repeated letter gives a repeated ciphertext, so the letter frequencies of the language show through, exactly as in a substitution cipher. Anyone can also test a guess: encrypt a candidate message with the public key and compare it with the intercepted ciphertext.',
      'Small messages can fall through entirely. If m^e < N, no wrap-around ever happens and c is the ordinary integer power, so m is the ordinary e-th root of c. Some messages are fixed points that encrypt to themselves. Their number depends only on the key:',
      { f: 'fixed points = (1 + gcd(e − 1, p − 1)) · (1 + gcd(e − 1, q − 1))' },
      'Padding repairs this by mixing randomness into every encryption. The app\'s toy padding picks a random r and encrypts x = m + K·r, where K is the alphabet size and r < ⌊N/K⌋; the receiver decrypts x and keeps x mod K. Two encryptions of the same letter now differ, yet both decrypt correctly.',
      { f: 'toy: x = m + K·r,   m = x mod K' },
      'Real systems use OAEP, specified in RFC 8017. With SHA-256 from FIPS 180-4 as the hash (hLen = 32 bytes), the message is placed in a data block after the hash of an empty label, zero padding and a 0x01 byte. A fresh random 32-byte seed masks the data block through MGF1, the masked block masks the seed, and the encoded message is 0x00 ‖ maskedSeed ‖ maskedDB. For a modulus of k bytes the message may be at most k − 2·hLen − 2 = k − 66 bytes long.',
      { f: 'EM = 0x00 ‖ maskedSeed ‖ maskedDB,   mLen ≤ k − 66' },
      'Decoding reverses the masks and checks the leading zero byte, the label hash and the separator; any failure is reported as one generic "decryption error", so the error itself reveals nothing about which check failed.',
      'The example encrypts "HELLO RSA" with the key 97 × 89 in the Text view, starting in Textbook mode. Compare the two Ls, then switch to Toy and to OAEP and encrypt again.',
    ],
  }, { inputs: { p: '97', q: '89', e: '5' }, mode: 'phi', text: 'HELLO RSA', pad: 'none', route: 'text' }, () => {
    const k = key(97n, 89n, 5n);
    const pc = R().text.perChar('HELLO RSA', k);
    const ls = pc.rows.filter((r) => r.ch === 'L');
    const same = ls.length >= 2 && ls.every((r) => r.c === ls[0].c);
    if (!same) throw new Error('lessons: L7 example no longer shows two equal L ciphertexts');
    return {
      question: `In Textbook mode both Ls of "HELLO" encrypt to ${ls[0].c}. In one word, what property of textbook RSA causes this?`,
      answer: 'deterministic',
      accepts: [/determin/i, /no\s+random/i, /not\s+random/i, /same\s+(input|message|plaintext|letter)/i],
      explain: `Textbook RSA is deterministic: the letter L is the number ${ls[0].m} in the ${pc.alphabet.name} alphabet, and ${ls[0].m}^${k.e} mod ${k.N} = ${ls[0].c} every time. Padding adds a random part, so the two encryptions differ while both still decrypt to L.`,
    };
  });

  /* ---------------- L8 ---------------- */
  lesson({
    id: 'L8', title: 'Real sizes: λ, 65537 and 2048-bit keys',
    goal: 'Connect the toy machine to a real 2048-bit key in λ mode and count its steps for e = 65537.',
    body: [
      'Everything in the earlier lessons scales unchanged to real keys; only the sizes grow. A 2048-bit modulus is the product of two primes of 1024 bits each, a number of 617 decimal digits.',
      'Real keys usually reduce the private exponent modulo λ(N) rather than φ(N). Carmichael\'s function λ(N) = lcm(p − 1, q − 1) is the smallest exponent that works for every message coprime to N, and it divides φ(N):',
      { f: 'λ(N) = lcm(p − 1, q − 1) = φ(N) / gcd(p − 1, q − 1)' },
      'RFC 8017 defines RSA with λ(N), and FIPS 186-5 computes d modulo lcm(p − 1, q − 1). The two choices of d decrypt identically; the λ one is never larger.',
      'FIPS 186-5 also fixes how the primes are chosen: each has nlen/2 bits and is at least √2·2^(nlen/2 − 1), so the product has the full nlen bits, gcd(e, p − 1) = 1, and |p − q| > 2^(nlen/2 − 100), so that the primes are not close together. The app\'s generator follows these rules and reports how many candidates and Miller–Rabin rounds each key took.',
      'Primality is decided by the Miller–Rabin strong test. Sorenson and Webster (arXiv:1509.00864) proved that the first 13 prime bases 2, 3, …, 41 decide primality exactly for every number below ψ₁₃ = 3,317,044,064,679,887,385,961,981; the app uses them and reports such answers as proven. Primes of 1024 bits lie far above that bound, so for them the app runs 40 rounds with random bases and reports the result as a probable prime.',
      { f: 'n < ψ₁₃: bases 2 … 41 decide primality exactly' },
      'With e = 65537 the machine has a striking shape. The first board is λ × 65537, a strip hundreds of digits wide and only 65537 tall. The first cut removes ⌊λ / 65537⌋ squares at once, and from then on every board fits inside 65537 × 65537. So however large the key, the steps after the first are a Euclidean algorithm on numbers below 2^17. The towers are another matter: B₁ = ⌊λ / 65537⌋ is already enormous, each later step stacks small multiples of it, and d appears at the end as B_K or λ − B_K.',
      'The example loads the 2048-bit / 65537 preset in λ mode and opens the Machine view. Count the steps the machine takes. The Live lab repeats this count over fresh keys generated on this device, so you can see how typical this key is.',
    ],
  }, () => {
    const pr = preset2048();
    if (!pr) return null;
    return { inputs: { p: pr.p, q: pr.q, e: pr.e }, mode: 'lambda', route: 'machine', step: 0, presetName: pr.name };
  }, () => {
    const pr = preset2048();
    if (!pr) {
      return { question: 'How many steps (swaps) does e = 65537 take for the loaded 2048-bit key?', answer: null, skipped: true,
        explain: 'The 2048-bit preset is not available in this build, so this checkpoint cannot be computed and is skipped.' };
    }
    const bm = R().bigmath, p = BigInt(pr.p), q = BigInt(pr.q), e = BigInt(pr.e);
    const lam = bm.lcm(p - 1n, q - 1n);
    const K = R().machine.stepCount(lam, e);
    const q1 = lam / e;
    return {
      question: `How many steps (swaps) does e = ${e} take for the loaded 2048-bit key in λ mode?`,
      answer: BigInt(K),
      explain: `λ(N) = lcm(p − 1, q − 1) has ${bm.digits(lam)} digits. The first cut removes ⌊λ / ${e}⌋ = ${bm.shorten(q1)} squares and leaves a ${e} × ${lam - q1 * e} board; the machine then needs ${K - 1} more counted step${K - 1 === 1 ? '' : 's'}, so K = ${K}. The Live lab's swap experiment measures the same count over fresh keys on this device.`,
    };
  });

  /** Word count of a lesson body (paragraphs and formula lines). */
  function wordCount(L) {
    return L.body.map((b) => (typeof b === 'string' ? b : b.f)).join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  }
  /** Check an answer against a checkpoint: { correct, empty }. */
  function checkAnswer(cp, input) {
    const s = String(input || '').trim();
    if (!s) return { correct: false, empty: true };
    if (cp.answer === null || cp.answer === undefined) return { correct: false };
    if (typeof cp.answer === 'bigint') {
      const v = R().bigmath.parseUInt(s.replace(/[\s,_]/g, ''));
      return { correct: v !== null && v === cp.answer };
    }
    const pats = cp.accepts || [new RegExp(String(cp.answer).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')];
    return { correct: pats.some((re) => re.test(s)) };
  }

  lessons.wordCount = wordCount;
  lessons.checkAnswer = checkAnswer;
  root.RBL = Object.assign(root.RBL || {}, { lessons });
})(typeof globalThis !== 'undefined' ? globalThis : this);
