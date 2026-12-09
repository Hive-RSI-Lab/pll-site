'use strict';
// FFT viewer: loads the raw ngspice points of a closed-loop run (the 30 us run by default; the page lists the
// others), resamples a chosen window onto a uniform grid, applies a window, FFTs it (Welch-averaged if asked)
// in a worker, and draws it on a canvas.
document.addEventListener('DOMContentLoaded', () => {
const $ = s => document.querySelector(s);
const RUNS = (() => { try { return JSON.parse($('#runs').textContent); } catch (e) { return [{ id: 'r30', dir: 'fft/', label: '30 µs run' }]; } })();
const SIGL = { vco_out: 'vco_out (VCO ring)', vco_div2: 'vco_div2 (VCO/2)', vctrl: 'vctrl (loop filter)', ref: 'ref (6.25 MHz in)', clk_fb: 'clk_fb (divider out)' };

// ---------- worker: data cache, resample, window, FFT. Returns the averaged one-sided |X|^2.
function worker() {
  let cache = {}, cdir = null;
  async function load(dir, name) { // one run's arrays are kept; switching runs drops the other's
    if (dir !== cdir) { cache = {}; cdir = dir; }
    if (cache[name]) return cache[name];
    const r = await fetch(dir + name + '.f64');
    if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
    const n = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = [];
    let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; postMessage({ progress: name, got, n }); }
    const b = new Uint8Array(got); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; }
    return cache[name] = new Float64Array(b.buffer);
  }
  function lower(t, x) { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }
  // the raw points spanning [t0,t1] plus a margin, with repeated time points (breakpoints) dropped
  function span(t, v, t0, t1) {
    const a = Math.max(lower(t, t0) - 3, 0), b = Math.min(lower(t, t1) + 3, t.length);
    const x = [], y = [];
    for (let i = a; i < b; i++) { if (x.length && t[i] <= x[x.length - 1]) { y[y.length - 1] = v[i]; continue; } x.push(t[i]); y.push(v[i]); }
    return [Float64Array.from(x), Float64Array.from(y)];
  }
  function resample(x, y, t0, dt, N, how) {
    const out = new Float64Array(N), n = x.length;
    let M = null;
    if (how === 'spline') { // natural cubic spline: second derivatives by the Thomas algorithm
      M = new Float64Array(n); const c = new Float64Array(n), d = new Float64Array(n);
      for (let i = 1; i < n - 1; i++) {
        const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i];
        const r = 6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0), bb = 2 * (h0 + h1) - h0 * c[i - 1];
        c[i] = h1 / bb; d[i] = (r - h0 * d[i - 1]) / bb;
      }
      for (let i = n - 2; i > 0; i--) M[i] = d[i] - c[i] * M[i + 1];
    }
    let pc = null;
    if (how === 'pchip') { // Fritsch-Carlson monotone slopes: no overshoot on the edges
      pc = new Float64Array(n); const h = new Float64Array(n - 1), s = new Float64Array(n - 1);
      for (let i = 0; i < n - 1; i++) { h[i] = x[i + 1] - x[i]; s[i] = (y[i + 1] - y[i]) / h[i]; }
      for (let i = 1; i < n - 1; i++) {
        if (s[i - 1] * s[i] <= 0) pc[i] = 0;
        else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; pc[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]); }
      }
      pc[0] = s[0]; pc[n - 1] = s[n - 2];
    }
    let j = 0;
    for (let k = 0; k < N; k++) {
      const tk = t0 + k * dt;
      while (j < n - 2 && x[j + 1] <= tk) j++;
      const h = x[j + 1] - x[j], b = (tk - x[j]) / h, a = 1 - b;
      if (how === 'spline') out[k] = a * y[j] + b * y[j + 1] + ((a * a * a - a) * M[j] + (b * b * b - b) * M[j + 1]) * h * h / 6;
      else if (how === 'pchip') { const b2 = b * b, b3 = b2 * b; out[k] = (2 * b3 - 3 * b2 + 1) * y[j] + (b3 - 2 * b2 + b) * h * pc[j] + (-2 * b3 + 3 * b2) * y[j + 1] + (b3 - b2) * h * pc[j + 1]; }
      else if (how === 'hold') out[k] = y[j];
      else out[k] = a * y[j] + b * y[j + 1];
    }
    return out;
  }
  const COS = { rect: [1], hann: [0.5, 0.5], hamming: [0.54, 0.46], blackman: [0.42, 0.5, 0.08],
    bh4: [0.35875, 0.48829, 0.14128, 0.01168], nuttall: [0.3635819, 0.4891775, 0.1365995, 0.0106411],
    flattop: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368],
    bh7: [0.27105140069342, 0.43329793923448, 0.21812299954311, 0.06592544638803, 0.01081174209837, 0.00077658482522, 0.00001388721735] };
  function i0(x) { let s = 1, t = 1; for (let k = 1; k < 60; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-17 * s) break; } return s; }
  function win(name, L, beta) { // periodic (DFT-even) forms
    const w = new Float64Array(L);
    if (name === 'kaiser') { const d = i0(beta); for (let n = 0; n < L; n++) { const r = 2 * n / L - 1; w[n] = i0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / d; } return w; }
    const a = COS[name];
    for (let n = 0; n < L; n++) { let s = 0; for (let m = 0; m < a.length; m++) s += (m & 1 ? -1 : 1) * a[m] * Math.cos(2 * Math.PI * m * n / L); w[n] = s; }
    return w;
  }
  const tw = {};
  function fft(re, im) { // in place, radix 2
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    let T = tw[n];
    if (!T) { T = tw[n] = [new Float64Array(n >> 1), new Float64Array(n >> 1)]; for (let k = 0; k < n >> 1; k++) { T[0][k] = Math.cos(2 * Math.PI * k / n); T[1][k] = -Math.sin(2 * Math.PI * k / n); } }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const wr = T[0][k * step], wi = T[1][k * step], p = i + k, q = p + half;
        const xr = re[q] * wr - im[q] * wi, xi = re[q] * wi + im[q] * wr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
      }
    }
  }
  function rpow(x, acc) { // |X[k]|^2 of a real sequence via one half-length complex FFT, added into acc
    const L = x.length, M = L >> 1, re = new Float64Array(M), im = new Float64Array(M);
    for (let m = 0; m < M; m++) { re[m] = x[2 * m]; im[m] = x[2 * m + 1]; }
    fft(re, im);
    for (let k = 0; k <= M; k++) {
      const ar = re[k % M], ai = im[k % M], br = re[(M - k) % M], bi = -im[(M - k) % M];
      const er = (ar + br) / 2, ei = (ai + bi) / 2, or_ = (ai - bi) / 2, oi = -(ar - br) / 2;
      const c = Math.cos(2 * Math.PI * k / L), s = Math.sin(2 * Math.PI * k / L);
      const xr = er + c * or_ + s * oi, xi = ei + c * oi - s * or_;
      acc[k] += xr * xr + xi * xi;
    }
  }
  onmessage = async ev => {
    const p = ev.data;
    try {
      const T0 = performance.now();
      let x, y;
      if (p.uni) { // evenly stepped run: no time file, the index gives the time
        const v = await load(p.dir, p.sig), q = p.uni;
        const a = Math.max(Math.floor((p.t0 - q.t0) / q.dt) - 3, 0), b = Math.min(Math.ceil((p.t1 - q.t0) / q.dt) + 4, v.length);
        x = new Float64Array(b - a); for (let i = 0; i < b - a; i++) x[i] = q.t0 + (a + i) * q.dt;
        y = v.subarray(a, b);
      } else { const t = await load(p.dir, 'time'), v = await load(p.dir, p.sig); [x, y] = span(t, v, p.t0, p.t1); }
      const N = p.N, dt = (p.t1 - p.t0) / N;
      const u = resample(x, y, p.t0, dt, N, p.interp);
      let mean = 0; for (let k = 0; k < N; k++) mean += u[k]; mean /= N;
      const L = N / p.seg, hop = Math.max(1, Math.round(L * (1 - p.ov))), w = win(p.win, L, p.beta);
      let sw = 0, sw2 = 0; for (let n = 0; n < L; n++) { sw += w[n]; sw2 += w[n] * w[n]; }
      const acc = new Float64Array(L / 2 + 1), seg = new Float64Array(L);
      let S = 0;
      for (let a = 0; a + L <= N; a += hop) {
        let m = 0; for (let n = 0; n < L; n++) m += u[a + n]; m /= L;
        for (let n = 0; n < L; n++) seg[n] = (u[a + n] - m) * w[n];
        rpow(seg, acc); S++;
      }
      for (let k = 0; k < acc.length; k++) acc[k] /= S;
      // time trace of the window for the strip (min/max per 1500 columns) and the raw step stats
      const C = 1500, lo = new Float32Array(C).fill(Infinity), hi = new Float32Array(C).fill(-Infinity);
      for (let k = 0; k < N; k++) { const c = Math.min(C - 1, (k * C / N) | 0); if (u[k] < lo[c]) lo[c] = u[k]; if (u[k] > hi[c]) hi[c] = u[k]; }
      let raw = 0; for (let i = 0; i < x.length; i++) if (x[i] >= p.t0 && x[i] <= p.t1) raw++;
      postMessage({ ok: 1, id: p.id, P: acc, L, S, sw, sw2, fs: 1 / dt, mean, lo, hi, raw, ms: performance.now() - T0 }, [acc.buffer]);
    } catch (e) { postMessage({ err: String(e && e.message || e), id: p.id }); }
  };
}
const W = new Worker(URL.createObjectURL(new Blob(['(' + worker.toString() + ')()'], { type: 'text/javascript' })));

// ---------- settings (kept in the URL hash so a view can be shared)
// opens on the 5 ps transistor-cell run ("long") in dBc/Hz when it is there; the 50 ps r30 run's floor is a step-size artefact
const DEF = { run: (RUNS.find(r => r.id === 'long') || RUNS[0]).id, sig: 'vco_out', t0: 10, t1: 30, n: 21, interp: 'linear', win: 'bh4', beta: 20, seg: 1, ov: 0.5, unit: 'dbchz', xs: 'lin', f0: 0, f1: 400, top: -20, bot: -230, det: 'peak', fref: 6.25, j0: 0.1, j1: 10, snap: 1, mk: 1 };
const st = { ...DEF };
for (const [k, v] of new URLSearchParams(location.hash.slice(1))) if (k in DEF) st[k] = typeof DEF[k] === 'number' ? +v : v;
if (!RUNS.some(r => r.id === st.run)) st.run = DEF.run;
const run = () => RUNS.find(r => r.id === st.run);
const WINS = [['rect', 'Rectangular'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['bh4', 'Blackman-Harris 4-term'], ['nuttall', 'Blackman-Nuttall'], ['flattop', 'Flat top'], ['bh7', 'Blackman-Harris 7-term'], ['kaiser', 'Kaiser']];
const LOBE = { rect: 1, hann: 2, hamming: 2, blackman: 3, bh4: 4, nuttall: 4, flattop: 5, bh7: 7 }; // main-lobe half-width, bins
const lobe = () => st.win === 'kaiser' ? Math.ceil(Math.sqrt(1 + (st.beta / Math.PI) ** 2)) + 1 : LOBE[st.win];
const opt = (id, list, v) => `<select id="${id}">${list.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
const num = (id, v, step, w) => `<input type="number" id="${id}" value="${v}" step="${step}" style="width:${w || 80}px">`;
const row = (label, html) => `<div class="fr"><span>${label}</span><span>${html}</span></div>`;
$('#ctl').innerHTML =
  '<h3>Data</h3>' +
  (RUNS.length > 1 ? row('Run', opt('run', RUNS.map(r => [r.id, r.label]), st.run)) : '') +
  row('Signal', '<select id="sig"></select>') +
  row('Window from, µs', num('t0', st.t0, 0.16)) + row('to, µs', num('t1', st.t1, 0.16)) +
  row('', `<label class="small"><input type="checkbox" id="snap"${st.snap ? ' checked' : ''}> whole ref periods (coherent)</label>`) +
  row('Points', opt('n', [14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].map(k => [k, '2^' + k + ' = ' + (2 ** k).toLocaleString()]), st.n)) +
  row('Resample', opt('interp', [['linear', 'linear'], ['pchip', 'cubic, monotone (PCHIP)'], ['spline', 'cubic spline'], ['hold', 'sample and hold']], st.interp)) +
  '<h3>FFT</h3>' +
  row('Window', opt('win', WINS, st.win)) + row('Kaiser β', num('beta', st.beta, 1, 60)) +
  row('Averages', opt('seg', [1, 2, 4, 8, 16, 32, 64].map(k => [k, k === 1 ? 'none (one FFT)' : 'Welch, segment N/' + k]), st.seg)) +
  row('Overlap', opt('ov', [[0, '0 %'], [0.5, '50 %'], [0.75, '75 %']], st.ov)) +
  '<h3>Display</h3>' +
  row('Units', opt('unit', [['dbc', 'dBc (carrier = 0)'], ['dbchz', 'dBc/Hz'], ['dbv', 'dBV (sine peak)']], st.unit)) +
  row('X axis', opt('xs', [['lin', 'frequency, linear'], ['log', 'offset from carrier, log']], st.xs)) +
  row('From, MHz', num('f0', st.f0, 'any', 100)) + row('to, MHz', num('f1', st.f1, 'any', 100)) +
  `<div class="btns">${[['Full', 'full'], ['0–400', '0,400'], ['Carrier ±50', 'c50'], ['±10', 'c10'], ['±1', 'c1'], ['Zoom in', 'in'], ['Out', 'out']].map(([t, k]) => `<button data-x="${k}">${t}</button>`).join('')}</div>` +
  row('Top, dB', num('top', st.top, 10)) + row('Bottom, dB', num('bot', st.bot, 10)) +
  `<div class="btns"><button data-y="auto">Auto Y</button><button data-y="160">to −160</button><button data-y="200">to −200</button></div>` +
  row('Detector', opt('det', [['peak', 'peak per pixel'], ['avg', 'average per pixel'], ['sample', 'sample']], st.det)) +
  row('', `<label class="small"><input type="checkbox" id="mk"${st.mk ? ' checked' : ''}> mark carrier ± k·f<sub>ref</sub></label>`) +
  row('f ref, MHz', num('fref', st.fref, 0.01)) +
  '<h3>Integrated jitter</h3>' + row('Offset from, MHz', num('j0', st.j0, 'any')) + row('to, MHz', num('j1', st.j1, 'any')) +
  `<div class="btns" style="margin-top:10px"><button id="hold">Hold this trace</button><button id="clr">Clear held</button><button id="csv">CSV of view</button><button id="png">PNG</button><button id="rst">Reset all</button></div>`;

const cv = $('#cv'), ctx = cv.getContext('2d'), tip = $('#tip'), strip = $('#strip'), sctx = strip.getContext('2d');
let R = null, held = null, busy = 0, want = 0, reqId = 0, META = null;
const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
const fmtF = (f, span) => { const d = span < 0.05 ? 4 : span < 1 ? 3 : span < 20 ? 2 : span < 200 ? 1 : 0; return f.toFixed(d); };
function save() { const q = new URLSearchParams(); for (const k in DEF) if (st[k] !== DEF[k]) q.set(k, st[k]); history.replaceState(null, '', '#' + q); }

// ---------- compute
// the run's time span, s: the overview's start (0 if not given) to t_end
const trange = () => [META.overview && META.overview.t_start || (META.uniform ? META.uniform.t0 : 0), META.t_end];
function compute() {
  if (!META) return;
  if (busy) { want = 1; return; }
  let t0 = st.t0 * 1e-6, t1 = st.t1 * 1e-6;
  const P = 1e-6 / st.fref;
  if (st.snap) { t1 = t0 + Math.max(1, Math.round((t1 - t0) / P)) * P; }
  const [tbeg, tend] = trange();
  if (t1 > tend) { t1 = tend; if (st.snap) t0 = t1 - Math.max(1, Math.floor((t1 - t0) / P)) * P; }
  if (t0 < tbeg - 1e-12 || t1 <= t0) { $('#msg').textContent = 'The window must lie inside ' + +(tbeg * 1e6).toFixed(3) + ' to ' + +(tend * 1e6).toFixed(3) + ' µs.'; return; }
  busy = 1; want = 0;
  $('#msg').textContent = 'Computing…';
  W.postMessage({ id: ++reqId, dir: new URL(run().dir, location.href).href, uni: META.uniform || null, sig: st.sig, t0, t1, N: 2 ** st.n, interp: st.interp, win: st.win, beta: st.beta, seg: st.seg, ov: st.ov });
  R = R && { ...R, pending: { t0, t1, run: run() } } || { pending: { t0, t1, run: run() } };
}
W.onmessage = ev => {
  const m = ev.data;
  if (m.progress) { $('#msg').textContent = `Loading ${m.progress}: ${(m.got / 1e6).toFixed(1)}${m.n ? ' of ' + (m.n / 1e6).toFixed(1) : ''} MB`; return; }
  busy = 0;
  if (m.err) { $('#msg').textContent = 'Error: ' + m.err; return; }
  const { t0, t1, run: rr } = R.pending;
  R = { ...m, t0, t1, df: m.fs / m.L, sig: st.sig, win: st.win, interp: st.interp, run: rr };
  R.enbw = m.L * m.sw2 / (m.sw * m.sw);
  analyse();
  if (want) compute(); else $('#msg').textContent = '';
};

// carrier, spurs, floor and integrated jitter from the averaged |X|^2
function analyse() {
  const P = R.P, n = P.length, h = lobe();
  R.bb = R.sig === 'vctrl'; // a DC node: no carrier, levels read as dBV (dBc against a 1 V sine peak)
  if (R.bb) { R.kc = 0; R.fc = 0; R.fcr = 0; R.pc = (R.sw / 2) ** 2; R.ampV = 1; R.lvl = new Float32Array(n); conv(); table(); draw(); drawStrip(); return; }
  let kc = 3; for (let k = 3; k < n; k++) if (P[k] > P[kc]) kc = k;
  let pc = 0; for (let k = Math.max(1, kc - h); k <= Math.min(n - 1, kc + h); k++) pc += P[k];
  R.kc = kc; R.fc = kc * R.df; R.pc = pc / R.enbw; // power-sum carrier, divided by ENBW: equals the coherent peak
  // refine the carrier frequency by the power-weighted centroid of the main lobe
  let s = 0, sf = 0; for (let k = Math.max(1, kc - h); k <= Math.min(n - 1, kc + h); k++) { s += P[k]; sf += P[k] * k; }
  R.fcr = sf / s * R.df;
  R.ampV = Math.sqrt(R.pc) * 2 / R.sw; // sine peak amplitude, V
  R.lvl = new Float32Array(n);
  conv();
  table();
  draw(); drawStrip();
}
function conv() {
  const P = R.P, n = P.length, off = st.unit === 'dbv' ? 20 * Math.log10(2 / R.sw) : st.unit === 'dbchz' ? -10 * Math.log10(R.pc) - 10 * Math.log10(R.enbw * R.df) : -10 * Math.log10(R.pc);
  for (let k = 0; k < n; k++) R.lvl[k] = 10 * Math.log10(P[k] + 1e-300) + off;
  R.unit = st.unit;
}
const U = { dbc: 'dBc', dbchz: 'dBc/Hz', dbv: 'dBV' };
const ul = () => R && R.bb ? (st.unit === 'dbchz' ? 'dBV/Hz' : 'dBV') : U[st.unit];
function median(a) { if (!a.length) return NaN; const b = Float64Array.from(a).sort(); return b[b.length >> 1]; }
function table() {
  const P = R.P, df = R.df, h = lobe(), dBc = k => 10 * Math.log10(P[k] / R.pc), fr = st.fref * 1e6;
  const pk = f => { const j = Math.round(f / df); let b = -1; for (let k = Math.max(1, j - h); k <= Math.min(P.length - 1, j + h); k++) if (b < 0 || P[k] > P[b]) b = k; return b; };
  const floorAt = f => { const j = Math.round(f / df), w = Math.max(4 * h, Math.round(0.3 * fr / df)), a = []; for (let k = j - w; k <= j + w; k++) if (k > 0 && k < P.length && Math.abs(k - j) > 3 * h) a.push(dBc(k)); return median(a); };
  const rows = [];
  const segs = R.S > 1 ? `${R.S} segments of ${R.L.toLocaleString()} points` : `one FFT of ${R.L.toLocaleString()} points`;
  if (R.bb) return tableBB(pk, floorAt, dBc, segs);
  for (const m of [1, 2, 3, 4]) for (const sg of [-1, 1]) {
    const f = R.fc + sg * m * fr; if (f <= 0 || f / df >= P.length) continue;
    const k = pk(f), l = dBc(k), fl = floorAt(f);
    rows.push(`<tr><td>${sg < 0 ? '−' : '+'}${(m * st.fref).toFixed(2)} MHz</td><td class="n">${(k * df / 1e6).toFixed(3)}</td><td class="n">${l.toFixed(1)}</td><td class="n">${fl.toFixed(1)}</td><td class="n">${(l - fl).toFixed(1)}</td></tr>`);
  }
  for (const [name, f] of [['carrier / 2', R.fc / 2], ['3 × carrier / 2', 1.5 * R.fc], ['2 × carrier', 2 * R.fc], ['3 × carrier', 3 * R.fc]]) {
    if (f / df >= P.length - h) continue;
    const k = pk(f), l = dBc(k), fl = floorAt(f);
    rows.push(`<tr><td>${name}</td><td class="n">${(k * df / 1e6).toFixed(3)}</td><td class="n">${l.toFixed(1)}</td><td class="n">${fl.toFixed(1)}</td><td class="n">${(l - fl).toFixed(1)}</td></tr>`);
  }
  // integrated phase jitter over both sidebands, j0..j1 offset, carrier lobe excluded; assumes the sidebands are all PM
  let q = 0; const a = Math.max(Math.round(st.j0 * 1e6 / df), h + 1), b = Math.round(st.j1 * 1e6 / df);
  for (let k = a; k <= b; k++) { if (R.kc + k < P.length) q += P[R.kc + k]; if (R.kc - k > 0) q += P[R.kc - k]; }
  const ph = Math.sqrt(q / R.pc / R.enbw), jit = ph / (2 * Math.PI * R.fcr);
  // broadband floor: median dBc/Hz from 20 to 45 % of the carrier offset band
  const fb = []; for (let k = Math.round(R.kc * 0.2); k < Math.round(R.kc * 0.45); k++) fb.push(dBc(R.kc + k));
  $('#tiles').innerHTML = [
    [`${(R.fcr / 1e6).toFixed(4)} MHz`, 'carrier'], [`${(20 * Math.log10(R.ampV)).toFixed(2)} dBV`, `carrier, ${(R.ampV).toFixed(3)} V peak`],
    [`${(df / 1e3).toPrecision(4)} kHz`, `bin; RBW ${(R.enbw * df / 1e3).toPrecision(4)} kHz (ENBW ${R.enbw.toFixed(2)} bins)`],
    [`${(jit * 1e12).toFixed(2)} ps`, `rms jitter, ${st.j0}–${st.j1} MHz both sides (${(10 * Math.log10(q / R.pc / R.enbw)).toFixed(1)} dBc)`],
    [`${median(fb).toFixed(1)} dBc`, `median bin, offsets ${(0.2 * R.fc / 1e6).toFixed(0)}–${(0.45 * R.fc / 1e6).toFixed(0)} MHz; ${(median(fb) - 10 * Math.log10(R.enbw * df)).toFixed(1)} dBc/Hz`]
  ].map(([b, s]) => `<div class="tile"><b>${b}</b><span>${s}</span></div>`).join('');
  $('#spurs').innerHTML = `<table><tr><th>Line</th><th class="n">at, MHz</th><th class="n">level, dBc</th><th class="n">local floor, dBc</th><th class="n">above floor, dB</th></tr>${rows.join('')}</table>`;
  about(segs);
}
function about(segs) {
  $('#about').textContent = `${R.run.label}: ${R.sig}, ${(R.t0 * 1e6).toFixed(3)}–${(R.t1 * 1e6).toFixed(3)} µs (${((R.t1 - R.t0) * st.fref * 1e6).toFixed(1)} ref periods), ${R.raw.toLocaleString()} ${META.uniform ? `samples at ${+(META.uniform.dt * 1e12).toPrecision(3)} ps` : 'simulator points'} resampled ${R.interp} onto 2^${st.n} = ${(2 ** st.n).toLocaleString()} (fs ${(R.fs / 1e9).toFixed(2)} GS/s); ${WINS.find(w => w[0] === R.win)[1]}${R.win === 'kaiser' ? ' β ' + st.beta : ''}; ${segs}; ${R.ms.toFixed(0)} ms.`;
}
// vctrl: DC level, the ripple lines at k * fref, the largest line, the floor; all in dBV
function tableBB(pk, floorAt, dBc, segs) {
  const P = R.P, df = R.df, h = lobe(), fr = st.fref * 1e6, rows = [];
  for (let m = 1; m <= 8; m++) {
    const f = m * fr; if (f / df >= P.length - h) break;
    const k = pk(f), l = dBc(k), fl = floorAt(f);
    rows.push(`<tr><td>${m} × f ref, ${(m * st.fref).toFixed(2)} MHz</td><td class="n">${(k * df / 1e6).toFixed(3)}</td><td class="n">${l.toFixed(1)}</td><td class="n">${fl.toFixed(1)}</td><td class="n">${(l - fl).toFixed(1)}</td></tr>`);
  }
  let kb = 3 * h; for (let k = 3 * h; k < P.length; k++) if (P[k] > P[kb]) kb = k;
  const r1 = pk(fr), uv = l => (10 ** (l / 20) * 1e6).toPrecision(3);
  const fb = []; for (let k = Math.round(10e6 / df); k < Math.min(P.length, Math.round(45e6 / df)); k++) fb.push(dBc(k));
  $('#tiles').innerHTML = [
    [`${R.mean.toFixed(4)} V`, 'DC level over the window'],
    [`${dBc(r1).toFixed(1)} dBV`, `ripple at f ref, ${uv(dBc(r1))} µV peak`],
    [`${(df / 1e3).toPrecision(4)} kHz`, `bin; RBW ${(R.enbw * df / 1e3).toPrecision(4)} kHz (ENBW ${R.enbw.toFixed(2)} bins)`],
    [`${dBc(kb).toFixed(1)} dBV`, `largest line, at ${(kb * df / 1e6).toFixed(3)} MHz (${uv(dBc(kb))} µV peak)`],
    [`${median(fb).toFixed(1)} dBV`, `median bin, 10–45 MHz; ${(median(fb) - 10 * Math.log10(R.enbw * df)).toFixed(1)} dBV/Hz`]
  ].map(([b, s]) => `<div class="tile"><b>${b}</b><span>${s}</span></div>`).join('');
  $('#spurs').innerHTML = `<table><tr><th>Line</th><th class="n">at, MHz</th><th class="n">level, dBV</th><th class="n">local floor, dBV</th><th class="n">above floor, dB</th></tr>${rows.join('')}</table>`;
  about(segs);
}

// ---------- draw
const PAD = { l: 58, r: 14, t: 12, b: 34 };
let X = null; // current x mapping
function size(c, h) { const r = c.getBoundingClientRect(), d = devicePixelRatio || 1; c.width = Math.round(r.width * d); c.height = Math.round(h * d); c.style.height = h + 'px'; return [r.width, h, d]; }
function xmap(w) {
  const pw = w - PAD.l - PAD.r;
  if (st.xs === 'log') {
    const lo = Math.log10(Math.max(R.df, 1)), hi = Math.log10(Math.max(R.df * 2, R.bb ? (R.P.length - 1) * R.df : Math.min(R.fc, (R.P.length - 1 - R.kc) * R.df)));
    const a = Math.log10(Math.max(st.f0 * 1e6, 10 ** lo)), b = Math.log10(Math.max(st.f1 * 1e6, 10 ** a * 1.01));
    return { log: 1, a, b, pw, px: f => PAD.l + (Math.log10(Math.max(f, 1e-9)) - a) / (b - a) * pw, f: x => 10 ** (a + (x - PAD.l) / pw * (b - a)) };
  }
  const a = st.f0 * 1e6, b = st.f1 * 1e6;
  return { log: 0, a, b, pw, px: f => PAD.l + (f - a) / (b - a) * pw, f: x => a + (x - PAD.l) / pw * (b - a) };
}
function trace(lvl, kc, df, color, lw, alpha) {
  const ph = cv.height / (devicePixelRatio || 1) - PAD.t - PAD.b, ymap = v => PAD.t + (st.top - v) / (st.top - st.bot) * ph;
  const cols = Math.ceil(X.pw), best = new Float64Array(cols + 1).fill(NaN), sum = new Float64Array(cols + 1), cnt = new Float64Array(cols + 1);
  let k0, k1, kf;
  if (X.log) { k0 = 1; k1 = lvl.length - 1 - kc; kf = k => k * df; } else { k0 = Math.max(0, Math.floor(X.a / df) - 1); k1 = Math.min(lvl.length - 1, Math.ceil(X.b / df) + 1); kf = k => k * df; }
  const at = k => X.log ? lvl[kc + k] : lvl[k];
  if (X.log) { k0 = Math.max(1, Math.floor(10 ** X.a / df)); k1 = Math.min(lvl.length - 1 - kc, Math.ceil(10 ** X.b / df)); }
  for (let k = k0; k <= k1; k++) {
    const c = Math.round(X.px(kf(k)) - PAD.l); if (c < 0 || c > cols) continue;
    const v = at(k);
    if (isNaN(best[c]) || (st.det === 'peak' ? v > best[c] : st.det === 'sample' ? false : true)) best[c] = st.det === 'avg' ? 0 : v;
    if (st.det === 'avg') { sum[c] += 10 ** (v / 10); cnt[c]++; }
  }
  ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, X.pw, ph); ctx.clip();
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.globalAlpha = alpha; ctx.lineJoin = 'round'; ctx.beginPath();
  let pen = 0;
  for (let c = 0; c <= cols; c++) {
    let v = st.det === 'avg' ? (cnt[c] ? 10 * Math.log10(sum[c] / cnt[c]) : NaN) : best[c];
    if (isNaN(v)) continue;
    const y = ymap(Math.max(v, st.bot - 50));
    if (!pen) { ctx.moveTo(PAD.l + c, y); pen = 1; } else ctx.lineTo(PAD.l + c, y);
  }
  ctx.stroke(); ctx.restore();
}
function ticks(a, b, n) { const span = b - a, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p, s = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = []; for (let v = Math.ceil(a / s) * s; v <= b + 1e-9 * span; v += s) out.push(+v.toPrecision(12)); return out; }
function fmtHz(f) { return f >= 1e9 ? +(f / 1e9).toPrecision(4) + ' GHz' : f >= 1e6 ? +(f / 1e6).toPrecision(4) + ' MHz' : f >= 1e3 ? +(f / 1e3).toPrecision(4) + ' kHz' : +f.toPrecision(4) + ' Hz'; }
function draw() {
  if (!R || !R.P) return;
  if (R.unit !== st.unit) conv();
  const [w, h] = size(cv, Math.max(320, Math.min(560, innerHeight - 260))), d = devicePixelRatio || 1;
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
  X = xmap(w);
  const ph = h - PAD.t - PAD.b, ymap = v => PAD.t + (st.top - v) / (st.top - st.bot) * ph, ink2 = css('--ink2'), line = css('--line');
  ctx.font = '12px system-ui,sans-serif'; ctx.fillStyle = ink2; ctx.strokeStyle = line; ctx.lineWidth = 1;
  // y grid
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of ticks(st.bot, st.top, Math.max(4, Math.round(ph / 40)))) { const y = Math.round(ymap(v)) + 0.5; ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); ctx.stroke(); ctx.fillText(v, PAD.l - 6, y); }
  ctx.save(); ctx.translate(14, PAD.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(ul(), 0, 0); ctx.restore();
  // x grid
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  if (X.log) {
    for (let e = Math.floor(X.a); e <= Math.ceil(X.b); e++) for (const m of [1, 2, 5]) { const f = m * 10 ** e, x = X.px(f); if (x < PAD.l - 1 || x > w - PAD.r + 1) continue; ctx.globalAlpha = m === 1 ? 1 : 0.5; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, PAD.t); ctx.lineTo(Math.round(x) + 0.5, PAD.t + ph); ctx.stroke(); ctx.globalAlpha = 1; if (m === 1 || X.b - X.a < 2.5) ctx.fillText(fmtHz(f), x, PAD.t + ph + 5); }
    ctx.fillText(R.bb ? 'frequency' : 'offset from the carrier (upper sideband)', PAD.l + X.pw / 2, PAD.t + ph + 19);
  } else {
    for (const v of ticks(X.a / 1e6, X.b / 1e6, Math.max(4, Math.round(X.pw / 90)))) { const x = Math.round(X.px(v * 1e6)) + 0.5; ctx.beginPath(); ctx.moveTo(x, PAD.t); ctx.lineTo(x, PAD.t + ph); ctx.stroke(); ctx.fillText(v, x, PAD.t + ph + 5); }
    ctx.fillText('MHz', PAD.l + X.pw / 2, PAD.t + ph + 19);
  }
  // ref-spur markers
  if (st.mk && !X.log) {
    ctx.strokeStyle = css('--c2'); ctx.globalAlpha = 0.55; ctx.setLineDash([3, 4]);
    const fr = st.fref * 1e6;
    for (let m = -64; m <= 64; m++) { if (!m) continue; const f = R.fcr + m * fr, x = X.px(f); if (x < PAD.l || x > w - PAD.r) continue; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, PAD.t); ctx.lineTo(Math.round(x) + 0.5, PAD.t + ph); ctx.stroke(); }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  if (st.mk && X.log) {
    ctx.strokeStyle = css('--c2'); ctx.globalAlpha = 0.55; ctx.setLineDash([3, 4]);
    for (let m = 1; m <= 64; m++) { const x = X.px(m * st.fref * 1e6); if (x < PAD.l || x > w - PAD.r) continue; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, PAD.t); ctx.lineTo(Math.round(x) + 0.5, PAD.t + ph); ctx.stroke(); }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  if (held) { if (held.unit !== st.unit) heldConv(); trace(held.lvl, held.kc, held.df, ink2, 1.5, 0.6); }
  trace(R.lvl, R.kc, R.df, css('--c1'), 1.5, 1);
  ctx.strokeStyle = line; ctx.strokeRect(PAD.l + 0.5, PAD.t + 0.5, X.pw, ph);
  $('#legend').innerHTML = held ? `<span><i style="background:var(--c1)"></i>now: ${legendOf(R)}</span><span><i style="background:var(--ink2);opacity:.6"></i>held: ${held.label}</span>` : '';
}
function legendOf(r) { return `${RUNS.length > 1 ? r.run.label + ', ' : ''}${r.sig}, ${WINS.find(w => w[0] === r.win)[1]}, ${r.interp}, 2^${Math.log2(r.L * (r.S > 1 ? 1 : 1)) | 0}${r.S > 1 ? ' ×' + r.S + ' avg' : ''}`; }
function heldConv() { const off = st.unit === 'dbv' ? 20 * Math.log10(2 / held.sw) : st.unit === 'dbchz' ? -10 * Math.log10(held.pc) - 10 * Math.log10(held.enbw * held.df) : -10 * Math.log10(held.pc); for (let k = 0; k < held.P.length; k++) held.lvl[k] = 10 * Math.log10(held.P[k] + 1e-300) + off; held.unit = st.unit; }
function drawStrip() {
  if (!META) return;
  const [w, h] = size(strip, 70), d = devicePixelRatio || 1; sctx.setTransform(d, 0, 0, d, 0, 0); sctx.clearRect(0, 0, w, h);
  const o = META.overview, key = o.minmax.vctrl ? 'vctrl' : Object.keys(o.minmax)[0], mm = o.minmax[key], B = mm[0].length, [T0, T] = trange(), pw = w - PAD.l - PAD.r;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < B; i++) { lo = Math.min(lo, mm[0][i]); hi = Math.max(hi, mm[1][i]); }
  const y = v => 6 + (hi - v) / (hi - lo) * (h - 22), x = t => PAD.l + (t - T0) / (T - T0) * pw;
  if (R && R.t0 != null) { sctx.fillStyle = css('--c1'); sctx.globalAlpha = 0.14; sctx.fillRect(x(R.t0), 2, x(R.t1) - x(R.t0), h - 16); sctx.globalAlpha = 1; }
  sctx.strokeStyle = css('--ink2'); sctx.lineWidth = 1.2; sctx.beginPath();
  for (let i = 0; i < B; i++) { const xx = PAD.l + (i + 0.5) / B * pw; sctx.moveTo(xx, y(mm[1][i])); sctx.lineTo(xx, y(mm[0][i]) + 0.5); }
  sctx.stroke();
  sctx.fillStyle = css('--ink2'); sctx.font = '11px system-ui,sans-serif'; sctx.textBaseline = 'top'; sctx.textAlign = 'center';
  for (const t of ticks(T0 * 1e6, T * 1e6, Math.max(3, Math.round(pw / 90)))) sctx.fillText(t + ' µs', x(t * 1e-6), h - 13);
  sctx.textAlign = 'right'; sctx.textBaseline = 'middle'; sctx.fillText(key, PAD.l - 6, h / 2 - 6);
  $('#striplbl').textContent = `${key} over the whole run. The shaded part is the FFT window; drag across the strip to pick another.`;
}

// ---------- interaction
function setX(a, b) { st.f0 = +a.toPrecision(10); st.f1 = +b.toPrecision(10); $('#f0').value = st.f0; $('#f1').value = st.f1; save(); draw(); }
function autoY() { if (!R) return; let mx = -Infinity; for (let k = 1; k < R.lvl.length; k++) if (R.lvl[k] > mx) mx = R.lvl[k]; st.top = Math.ceil(mx / 10) * 10 + 10; const a = Array.from(R.lvl.subarray(1)).sort((p, q) => p - q); st.bot = Math.floor(a[Math.floor(a.length * 0.02)] / 10) * 10 - 10; $('#top').value = st.top; $('#bot').value = st.bot; save(); draw(); }
const RECOMPUTE = new Set(['sig', 't0', 't1', 'n', 'interp', 'win', 'beta', 'seg', 'ov', 'snap']);
for (const k of Object.keys(DEF)) {
  const el = document.getElementById(k); if (!el || k === 'sig' || k === 'run') continue;
  el.addEventListener('change', () => {
    st[k] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : typeof DEF[k] === 'number' ? +el.value : el.value;
    if (k === 'xs') { if (st.xs === 'log') { st.f0 = R ? +(R.df / 1e6).toPrecision(3) : 0.05; st.f1 = R ? (R.bb ? 50 : +(R.fc * 0.9 / 1e6).toFixed(0)) : 90; } else { st.f0 = 0; st.f1 = 400; } $('#f0').value = st.f0; $('#f1').value = st.f1; if (st.unit === 'dbc') { st.unit = 'dbchz'; $('#unit').value = 'dbchz'; } }
    if (k === 'sig' && (st.sig === 'vctrl') && st.unit !== 'dbv') { st.unit = 'dbv'; $('#unit').value = 'dbv'; }
    if (k === 'unit' && R) { conv(); }
    save();
    if (RECOMPUTE.has(k)) compute(); else { if (R && R.P) { if (k === 'unit') autoY(); table(); draw(); } }
  });
}
document.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
  if (!R || !R.P) return; const c = R.fcr, k = b.dataset.x, a = st.f0 * 1e6, z = st.f1 * 1e6, mid = (a + z) / 2, half = (z - a) / 2;
  if (st.xs === 'log' && k !== 'in' && k !== 'out') { st.xs = 'lin'; $('#xs').value = 'lin'; }
  if (k === 'full') setX(0, R.fs / 2 / 1e6); else if (k === '0,400') setX(0, 400);
  else if (k[0] === 'c') { const s = +k.slice(1); setX((c / 1e6 - s), (c / 1e6 + s)); }
  else if (st.xs === 'log') { const la = Math.log10(a), lz = Math.log10(z), m = (la + lz) / 2, hh = (lz - la) / 2 * (k === 'in' ? 0.5 : 2); setX(10 ** (m - hh) / 1e6, 10 ** (m + hh) / 1e6); }
  else { const hh = half * (k === 'in' ? 0.5 : 2); setX(Math.max(0, mid - hh) / 1e6, (mid + hh) / 1e6); }
});
document.querySelectorAll('[data-y]').forEach(b => b.onclick = () => { const k = b.dataset.y; if (k === 'auto') return autoY(); st.bot = -k; $('#bot').value = st.bot; save(); draw(); });
cv.addEventListener('wheel', ev => {
  if (!X) return; ev.preventDefault();
  const r = cv.getBoundingClientRect(), fx = X.f(ev.clientX - r.left), s = ev.deltaY > 0 ? 1.25 : 0.8;
  if (X.log) { const l = Math.log10(fx), a = Math.log10(X.f(PAD.l)), b = Math.log10(X.f(PAD.l + X.pw)); setX(10 ** (l - (l - a) * s) / 1e6, 10 ** (l + (b - l) * s) / 1e6); }
  else setX(Math.max(0, fx - (fx - X.a) * s) / 1e6, (fx + (X.b - fx) * s) / 1e6);
}, { passive: false });
let drag = null;
cv.addEventListener('pointerdown', ev => { if (!X) return; drag = { x: ev.clientX, a: st.f0, b: st.f1, sel: ev.shiftKey }; cv.setPointerCapture(ev.pointerId); });
cv.addEventListener('pointerup', ev => {
  if (drag && drag.sel && X) { const r = cv.getBoundingClientRect(), f1 = X.f(drag.x - r.left), f2 = X.f(ev.clientX - r.left); if (Math.abs(ev.clientX - drag.x) > 4) setX(Math.min(f1, f2) / 1e6, Math.max(f1, f2) / 1e6); }
  drag = null; $('#sel').style.display = 'none';
});
cv.addEventListener('pointermove', ev => {
  if (!X || !R || !R.P) return;
  const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
  if (drag) {
    if (drag.sel) { const s = $('#sel'); s.style.display = 'block'; s.style.left = Math.min(drag.x, ev.clientX) - r.left + 'px'; s.style.width = Math.abs(ev.clientX - drag.x) + 'px'; s.style.top = PAD.t + 'px'; s.style.height = (r.height - PAD.t - PAD.b) + 'px'; return; }
    const dx = ev.clientX - drag.x;
    if (X.log) { const s = (Math.log10(drag.b) - Math.log10(drag.a)) * dx / X.pw; setX(drag.a / 10 ** s, drag.b / 10 ** s); }
    else { const s = (drag.b - drag.a) * dx / X.pw; let a = drag.a - s, b = drag.b - s; if (a < 0) { b -= a; a = 0; } setX(a, b); }
    return;
  }
  if (x < PAD.l || x > PAD.l + X.pw) { tip.style.display = 'none'; return; }
  // the strongest bin within this pixel column, so the readout matches the peak detector
  const fa = X.f(x - 0.5), fb = X.f(x + 0.5), df = R.df;
  let best = -1;
  if (X.log) { for (let k = Math.max(1, Math.floor(fa / df)); k <= Math.ceil(fb / df) && R.kc + k < R.lvl.length; k++) if (best < 0 || R.lvl[R.kc + k] > R.lvl[R.kc + best]) best = k; }
  else { for (let k = Math.max(0, Math.floor(fa / df)); k <= Math.ceil(fb / df) && k < R.lvl.length; k++) if (best < 0 || R.lvl[k] > R.lvl[best]) best = k; }
  if (best < 0) { tip.style.display = 'none'; return; }
  const f = X.log ? R.fc + best * df : best * df, v = X.log ? R.lvl[R.kc + best] : R.lvl[best], off = f - R.fcr;
  tip.innerHTML = `<b>${v.toFixed(1)} ${ul()}</b><br>${(f / 1e6).toFixed(4)} MHz${R.bb ? '' : `<br>${off >= 0 ? '+' : '−'}${fmtHz(Math.abs(off))} from carrier`}${st.unit === 'dbc' ? `<br>${(v - 10 * Math.log10(R.enbw * df)).toFixed(1)} ${R.bb ? 'dBV' : 'dBc'}/Hz` : ''}`;
  tip.style.display = 'block';
  const tw = tip.offsetWidth; tip.style.left = (x + 14 + tw > r.width ? x - tw - 14 : x + 14) + 'px'; tip.style.top = Math.max(0, y - 30) + 'px';
  const ch = $('#ch'); ch.style.display = 'block'; ch.style.left = x + 'px'; ch.style.top = PAD.t + 'px'; ch.style.height = (r.height - PAD.t - PAD.b) + 'px';
});
cv.addEventListener('pointerleave', () => { tip.style.display = 'none'; $('#ch').style.display = 'none'; });
cv.addEventListener('dblclick', () => { if (!R) return; if (st.xs === 'log') { st.f0 = +(R.df / 1e6).toPrecision(3); st.f1 = R.bb ? 50 : +(R.fc * 0.9 / 1e6).toFixed(0); setX(st.f0, st.f1); } else setX(0, 400); });
// time strip: drag to pick the window
let sdrag = null;
strip.addEventListener('pointerdown', ev => { sdrag = ev.clientX; strip.setPointerCapture(ev.pointerId); });
strip.addEventListener('pointerup', ev => {
  if (sdrag == null || !META) return; const r = strip.getBoundingClientRect(), pw = r.width - PAD.l - PAD.r, [T0, T] = trange().map(v => v * 1e6);
  const t = c => Math.min(T, Math.max(T0, T0 + (c - r.left - PAD.l) / pw * (T - T0)));
  let a = t(sdrag), b = t(ev.clientX); sdrag = null; if (Math.abs(b - a) < 0.2) return; if (a > b) [a, b] = [b, a];
  st.t0 = +a.toFixed(3); st.t1 = +b.toFixed(3); $('#t0').value = st.t0; $('#t1').value = st.t1; save(); compute();
});
$('#hold').onclick = () => { if (!R || !R.P) return; held = { P: R.P, lvl: new Float32Array(R.P.length), kc: R.kc, df: R.df, pc: R.pc, sw: R.sw, enbw: R.enbw, unit: null, label: legendOf(R) }; heldConv(); draw(); };
$('#clr').onclick = () => { held = null; draw(); };
$('#rst').onclick = () => { location.hash = ''; location.reload(); };
$('#png').onclick = () => { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `pll_fft_${R ? R.sig : ''}.png`; a.click(); };
$('#csv').onclick = () => {
  if (!R || !R.P) return; const df = R.df, out = ['freq_Hz,' + ul()];
  if (X.log) { for (let k = Math.max(1, Math.floor(10 ** X.a / df)); k <= Math.ceil(10 ** X.b / df) && R.kc + k < R.lvl.length; k++) out.push(`${(R.fc + k * df).toPrecision(12)},${R.lvl[R.kc + k].toFixed(3)}`); }
  else for (let k = Math.max(0, Math.floor(X.a / df)); k <= Math.min(R.lvl.length - 1, Math.ceil(X.b / df)); k++) out.push(`${(k * df).toPrecision(12)},${R.lvl[k].toFixed(3)}`);
  if (out.length > 2e6) { alert('Too many bins in view; zoom in first.'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })); a.download = `pll_fft_${R.sig}.csv`; a.click();
};
new ResizeObserver(() => { draw(); drawStrip(); }).observe($('#plot'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { draw(); drawStrip(); });
const metas = {};
async function useRun(fresh) {
  const r = run();
  $('#msg').textContent = 'Loading ' + r.label + '…';
  try { META = metas[r.id] || (metas[r.id] = await fetch(new URL(r.dir + 'meta.json', location.href)).then(x => { if (!x.ok) throw new Error('meta.json: HTTP ' + x.status); return x.json(); })); }
  catch (e) { META = null; $('#msg').textContent = 'Error: ' + e.message; return; }
  const sigs = META.signals;
  if (!sigs.includes(st.sig)) st.sig = sigs.includes('vco_out') ? 'vco_out' : sigs[0];
  $('#sig').innerHTML = sigs.map(s => `<option value="${s}"${s === st.sig ? ' selected' : ''}>${SIGL[s] || s}</option>`).join('');
  const [a, b] = trange().map(v => v * 1e6);
  if (fresh || st.t0 < a - 1e-6 || st.t1 > b + 1e-6) { // the run's own default window, else its last two thirds
    const wnd = META.window || [a + (b - a) / 3, b];
    st.t0 = +(+wnd[0]).toFixed(3); st.t1 = +(+wnd[1]).toFixed(3); $('#t0').value = st.t0; $('#t1').value = st.t1;
    if (META.source && META.source.ref_MHz) { st.fref = META.source.ref_MHz; $('#fref').value = st.fref; }
  }
  const src = META.source || {};
  $('#runnote').textContent = [src.bench, src.tran && 'tran ' + src.tran, `${META.points.toLocaleString()} points`, META.dt_ps && `step ${+META.dt_ps.median.toPrecision(3)} ps median`].filter(Boolean).join('; ') + '.';
  save(); drawStrip(); compute();
}
$('#sig').addEventListener('change', ev => { st.sig = ev.target.value; if (st.sig === 'vctrl' && st.unit !== 'dbv') { st.unit = 'dbv'; $('#unit').value = 'dbv'; } save(); compute(); });
if ($('#run')) $('#run').addEventListener('change', ev => { st.run = ev.target.value; useRun(true); });
useRun(false);
});
