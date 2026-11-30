/* RSA Block Lab - js/ui/presets.js
 * Preset keys (plan F06): the four v2 keys, plus a fixed 512-bit and a fixed 2048-bit key with e = 65537.
 * The two large keys were generated once with RBL.primes.generateKeySync (FIPS 186-5 A.1.3 rules: top two bits set,
 * gcd(e, p - 1) = gcd(e, q - 1) = 1) and checked with RBL.rsa.deriveKey in both modes. They are constants so that
 * tests and lessons are repeatable. Labels are never typed: they are computed from deriveKey at run time. */
(function (root) {
  'use strict';

  const P512 = '105891209781986729000747865804289453467999417687810708082719665760271735959491';
  const Q512 = '111223629631686028878790408551462749031596072424513557425438758894105759936917';
  const P2048 = '156296630861048185190439844487078102844538806060463198491469715955784392717086567456512900767110165169258827233873310720448975446839677527279481061257896122560794305233262329083057186323401477219323107411252376772980832234293829537752182696616400155864521828158536355003003002809505758022639328197160481870073';
  const Q2048 = '148532197272174044748768064052916544980336556118052656537091025973737942798763070147153907178172940102614527624662113141269180439425305538631757691322009137935466049931433839638733997178825473360446487921513889027430849841314975683324336515313045703849911965539962135797241578408120434768586430291308064005773';

  const LIST = [
    { id: 'v2-5-11-11', p: '5', q: '11', e: '11', small: true },
    { id: 'v2-3-11-3', p: '3', q: '11', e: '3', small: true },
    { id: 'v2-5-11-7', p: '5', q: '11', e: '7', small: true },
    { id: 'v2-97-89-5', p: '97', q: '89', e: '5', small: true },
    { id: 'fixed-512', p: P512, q: Q512, e: '65537', small: false },
    { id: 'fixed-2048', p: P2048, q: Q2048, e: '65537', small: false },
  ];

  const cache = {};
  /** describe(preset, mode) -> { ok, label, key } from RBL.rsa.deriveKey; cached per preset and mode. */
  function describe(pr, mode) {
    const m = mode === 'lambda' ? 'lambda' : 'phi';
    const ck = pr.id + '|' + m;
    if (cache[ck]) return cache[ck];
    const r = root.RBL.rsa.deriveKey(pr.p, pr.q, pr.e, m);
    let out;
    if (!r.ok) {
      out = { ok: false, label: `p=${pr.p}, q=${pr.q}, e=${pr.e} · not valid in ${m === 'phi' ? 'φ' : 'λ'} mode`, errors: r.errors };
    } else {
      const k = r.key, K = k.machine.K;
      const head = pr.small ? `p=${k.p}, q=${k.q}, e=${k.e}` : `${k.bitsN}-bit N, e=${k.e}`;
      out = { ok: true, label: `${head} · ${K} swap${K === 1 ? '' : 's'}, ${K % 2 ? 'odd' : 'even'}`, key: k };
    }
    cache[ck] = out;
    return out;
  }
  function find(id) { return LIST.find((x) => x.id === id) || null; }

  const presets = LIST.slice();
  presets.forEach((pr) => {
    Object.defineProperty(pr, 'label', { enumerable: false, get() { return describe(pr, 'phi').label; } });
    Object.defineProperty(pr, 'labelFor', { enumerable: false, value: (mode) => describe(pr, mode).label });
  });
  Object.defineProperty(presets, 'describe', { enumerable: false, value: describe });
  Object.defineProperty(presets, 'find', { enumerable: false, value: find });

  root.RBL = Object.assign(root.RBL || {}, { presets });
  if (typeof module === 'object' && module.exports) module.exports = presets;
})(typeof globalThis !== 'undefined' ? globalThis : this);
