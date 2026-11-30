/* RSA Block Lab - js/ui/worker.js
 * Background work for key generation and exhaustive step-count runs (plan: Architecture, State and data flow).
 *
 * RBL.work.run(kind, args, { onProgress, signal }) -> Promise<result & { path }>
 *   kind 'keygen'       args { nlen: Number, e: BigInt, mode: 'phi'|'lambda' } -> primes.generateKeySteps result
 *   kind 'distribution' args { M: BigInt|Number }                             -> machine.distributionSteps result
 *   onProgress(value, path) receives the generator's yielded progress objects (throttled to about one per 50 ms).
 *   signal (AbortSignal) cancels. A cancelled keygen resolves with the core's 'keygen-cancelled' error; a cancelled
 *   distribution resolves with { ok: false, code: 'aborted' }.
 *   result.path is 'worker' (blob: Worker) or 'chunks' (50 ms slices on the main thread via RBL.dom.runChunked).
 *
 * Worker path: a Worker from a sibling file is refused on file:///, so the build defines RBL.workerSource, a string
 * holding the source of js/core/bigmath.js, primes.js and machine.js. This file appends its own message handler
 * (workerMain, below) and starts new Worker(URL.createObjectURL(new Blob([...]))) inside try/catch. Without
 * RBL.workerSource, or on any Worker error, the same generator runs in chunks. */
(function (root) {
  'use strict';

  /* Runs inside the Worker. Serialised with Function.prototype.toString (no eval); it may use only worker globals. */
  function workerMain(scope) {
    scope.onmessage = function (ev) {
      const msg = ev.data || {};
      const R = scope.RBL;
      try {
        let gen;
        if (msg.kind === 'keygen') gen = R.primes.generateKeySteps(msg.args.nlen, msg.args.e, msg.args.mode);
        else if (msg.kind === 'distribution') gen = R.machine.distributionSteps(msg.args.M);
        else throw new Error('Unknown work kind: ' + msg.kind);
        let last = -Infinity, r;
        for (;;) {
          r = gen.next();
          if (r.done) break;
          const t = scope.performance.now();
          if (t - last >= 50) { last = t; scope.postMessage({ type: 'progress', value: r.value }); }
        }
        scope.postMessage({ type: 'done', value: r.value });
      } catch (e) {
        scope.postMessage({ type: 'error', message: String((e && e.message) || e) });
      }
    };
    scope.postMessage({ type: 'ready' });
  }

  let workerUrl = null;
  function workerURL() {
    if (workerUrl) return workerUrl;
    const src = String(root.RBL.workerSource) + '\n;(' + workerMain.toString() + ')(self);\n';
    workerUrl = root.URL.createObjectURL(new root.Blob([src], { type: 'text/javascript' }));
    return workerUrl;
  }

  function makeGen(kind, args, signal) {
    const R = root.RBL;
    if (kind === 'keygen') return R.primes.generateKeySteps(args.nlen, args.e, args.mode, { signal });
    if (kind === 'distribution') return R.machine.distributionSteps(args.M);
    throw new Error('Unknown work kind: ' + kind);
  }

  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  /** The plan's Appendix C cancel message, built from the last progress seen. */
  function cancelled(kind, lastProgress) {
    if (kind !== 'keygen') return { ok: false, code: 'aborted' };
    const p = lastProgress || { candidates: 0, trialRejects: 0, mrRounds: 0, ms: 0 };
    return {
      ok: false,
      errors: [{ field: 'keygen', code: 'keygen-cancelled', message: `Key generation cancelled after ${fmt(p.candidates)} candidates.`, fix: null }],
      stats: { candidates: p.candidates, trialRejects: p.trialRejects, mrRounds: p.mrRounds, ms: p.ms },
    };
  }

  function runChunks(kind, args, o) {
    let lastProgress = null;
    const gen = makeGen(kind, args, o.signal);
    return root.RBL.dom.runChunked(gen, {
      sliceMs: 50,
      signal: o.signal,
      onProgress: (v) => { lastProgress = v; if (o.onProgress) o.onProgress(v); },
    }).then((res) => {
      if (res && res.code === 'aborted') return cancelled(kind, lastProgress);
      return res;
    });
  }

  // runChunked calls onProgress on every yield; forward at most one per 50 ms so the DOM is not rewritten thousands of times.
  function throttled(fn, path) {
    let last = -Infinity, pending = null, timer = 0;
    const flush = () => { timer = 0; if (pending) { const v = pending; pending = null; last = performance.now(); fn(v, path); } };
    return {
      push(v) {
        if (!fn) return;
        const t = performance.now();
        if (t - last >= 50) { last = t; pending = null; fn(v, path); }
        else { pending = v; if (!timer) timer = setTimeout(flush, 50); }
      },
      done() { clearTimeout(timer); timer = 0; pending = null; },
    };
  }

  function runInWorker(kind, args, o) {
    return new Promise((resolve, reject) => {
      let w;
      try { w = new root.Worker(workerURL()); }
      catch (e) { reject(e); return; }
      let lastProgress = null, settled = false;
      const prog = throttled(o.onProgress, 'worker');
      const finish = (fn, v) => {
        if (settled) return; settled = true; prog.done();
        try { w.terminate(); } catch (_) {}
        if (o.signal) o.signal.removeEventListener('abort', onAbort);
        fn(v);
      };
      const onAbort = () => finish(resolve, cancelled(kind, lastProgress));
      if (o.signal) {
        if (o.signal.aborted) { onAbort(); return; }
        o.signal.addEventListener('abort', onAbort);
      }
      w.onmessage = (ev) => {
        const m = ev.data || {};
        if (m.type === 'progress') { lastProgress = m.value; prog.push(m.value); }
        else if (m.type === 'done') finish(resolve, m.value);
        else if (m.type === 'error') finish(reject, Object.assign(new Error(m.message), { fromWorkCode: true }));
      };
      w.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); finish(reject, new Error((ev && ev.message) || 'Worker failed')); };
      w.onmessageerror = () => finish(reject, new Error('Worker message could not be read'));
      w.postMessage({ kind, args });
    });
  }

  const work = {
    lastPath: null,
    /** True when a blob: Worker can be attempted (the build has embedded the core sources). */
    workerAvailable() { return typeof root.RBL.workerSource === 'string' && typeof root.Worker === 'function' && !work.workerBroken; },
    workerBroken: false,
    run(kind, args, opts) {
      const o = opts || {};
      const tag = (path) => (res) => { work.lastPath = path; return Object.assign({}, res, { path }); };
      const viaChunks = () => {
        const prog = throttled(o.onProgress, 'chunks');
        return runChunks(kind, args, { signal: o.signal, onProgress: (v) => prog.push(v) })
          .then((r) => { prog.done(); return r; }, (e) => { prog.done(); throw e; })
          .then(tag('chunks'));
      };
      if (!work.workerAvailable()) return viaChunks();
      return runInWorker(kind, args, o).then(tag('worker'), (e) => {
        // The work itself threw (bad arguments): the fallback would throw the same, so report it.
        if (e && e.fromWorkCode) throw e;
        // Worker refused or crashed: remember it and use the main-thread fallback for this and later runs.
        work.workerBroken = true;
        if (root.console) root.console.warn('Worker unavailable, using 50 ms chunks:', e && e.message);
        if (o.signal && o.signal.aborted) return tag('worker')(cancelled(kind, null));
        return viaChunks();
      });
    },
  };

  root.RBL = Object.assign(root.RBL || {}, { work });
})(typeof globalThis !== 'undefined' ? globalThis : this);
