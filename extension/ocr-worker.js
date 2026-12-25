"use strict";
// 글자 인식 — 도우미 창과 다른 스레드에서 돈다. 파일은 이 확장 폴더(ocr/)에서만 읽는다.
//   받기 {url} 또는 {blob} → 보내기 {step:"image", blob} · {step:"found"} … {done:{…}} 또는 {fail:이유}
let ready = null, det, rec, dict;
const file = async f => { const r = await fetch("ocr/" + f); if (!r.ok) throw new Error(f); return r.arrayBuffer(); };
async function load() {
  importScripts("report.js", "ocr/ort.wasm.min.js");
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL("ocr/", self.location.href).href;
  const [d, r] = await Promise.all([file("det.onnx"), file("rec.onnx")]), o = { executionProviders: ["wasm"] };
  det = await ort.InferenceSession.create(d, o); rec = await ort.InferenceSession.create(r, o);
  // 글자표는 인식 모델 끝의 metadata(character)에 들어 있다. 0번은 빈칸(CTC), 맨 뒤는 띄어쓰기
  const u = new Uint8Array(r), tail = u.subarray(u.length - 4096), key = [...'character'].map(c => c.charCodeAt(0));
  let at = -1; for (let i = 0; i < tail.length - 9; i++) if (key.every((c, j) => tail[i + j] === c)) at = i + 9;
  let p = at + 1, len = 0, sh = 0, c; do { c = tail[p++]; len |= (c & 127) << sh; sh += 7; } while (c & 128);
  dict = ["", ...new TextDecoder().decode(tail.subarray(p, p + len)).split("\n"), " "];
}
const canvas = (w, h) => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
// 모델 입력: 색 차례 BGR, 채널별로 (v/255 − 평균) ÷ 표준편차
function tensor(d, w, h, mean, std) {
  const n = w * h, o = new Float32Array(3 * n);
  for (let c = 0; c < 3; c++) { const m = mean[c] * 255, s = 1 / (std[c] * 255), k = 2 - c; for (let i = 0; i < n; i++) o[c * n + i] = (d[i * 4 + k] - m) * s; }
  return new ort.Tensor("float32", o, [1, 3, h, w]);
}
const run = async (s, x) => (await s.run({ [s.inputNames[0]]: x }))[s.outputNames[0]];
// 그림의 한 부분(sx, sw)에서 글자 상자를 찾는다. 표가 늘 비슷한 크기로 들어가게 줄여서 넣는다
async function boxesOf(bm, sx, sw) {
  const W = sw, H = bm.height, k = 640 / Math.min(bm.width, H * .5625), w = Math.max(32, Math.round(W * k / 32) * 32), h = Math.max(32, Math.round(H * k / 32) * 32);
  const g = canvas(w, h); g.imageSmoothingQuality = "high"; g.drawImage(bm, sx, 0, W, H, 0, 0, w, h);
  const P = (await run(det, tensor(g.getImageData(0, 0, w, h).data, w, h, [.485, .456, .406], [.229, .224, .225]))).data;
  const seen = new Uint8Array(w * h), st = new Int32Array(w * h), out = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || P[i] < .3) continue;
    let n = 0, x1 = w, x2 = 0, y1 = h, y2 = 0, sum = 0, a = 0; st[n++] = i; seen[i] = 1;
    while (n) {
      const q = st[--n], x = q % w, y = (q / w) | 0; a++; sum += P[q];
      if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      if (x && !seen[q - 1] && P[q - 1] >= .3) { seen[q - 1] = 1; st[n++] = q - 1; }
      if (x < w - 1 && !seen[q + 1] && P[q + 1] >= .3) { seen[q + 1] = 1; st[n++] = q + 1; }
      if (y && !seen[q - w] && P[q - w] >= .3) { seen[q - w] = 1; st[n++] = q - w; }
      if (y < h - 1 && !seen[q + w] && P[q + w] >= .3) { seen[q + w] = 1; st[n++] = q + w; }
    }
    if (a < 20 || sum / a < .5) continue;
    const bw = x2 - x1 + 1, bh = y2 - y1 + 1, d = bw * bh * 1.6 / (2 * (bw + bh));   // 모델은 글자보다 좁게 찾으므로 넓힌다
    out.push({ x1: sx + Math.max(0, x1 - d) * W / w, x2: sx + Math.min(w, x2 + d) * W / w, y1: Math.max(0, y1 - d) * H / h, y2: Math.min(h, y2 + d) * H / h });
  }
  return out;
}
// 상자 하나를 읽는다 → {t:글자, c:가장 자신 없는 글자의 확률}
async function read(bm, b) {
  const h = 48, w = Math.max(16, Math.round((b.x2 - b.x1) * h / (b.y2 - b.y1))), g = canvas(w, h);
  g.imageSmoothingQuality = "high"; g.drawImage(bm, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1, 0, 0, w, h);
  const o = await run(rec, tensor(g.getImageData(0, 0, w, h).data, w, h, [.5, .5, .5], [.5, .5, .5])), [, T, C] = o.dims;
  // 글자 하나는 여러 칸에 걸쳐 나온다. 첫 칸은 앞 글자에서 넘어오는 중이라 확률이 낮으므로 그 글자의 가장 높은 칸을 쓴다
  let t = "", c = 1, last = 0, top = 1;
  for (let i = 0; i <= T; i++) {
    let m = 0, v = -1;
    if (i < T) for (let j = 0; j < C; j++) if (o.data[i * C + j] > v) { v = o.data[i * C + j]; m = j; }
    if (m === last && i < T) { top = Math.max(top, v); continue; }
    if (last) c = Math.min(c, top);
    if (m) t += dict[m] ?? "";
    last = m; top = v;
  }
  return { t, c: t ? c : 0 };
}
function hue(bm, b) {
  const w = Math.round(b.x2 - b.x1), h = Math.round(b.y2 - b.y1), g = canvas(w, h); g.drawImage(bm, b.x1, b.y1, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let red = 0, green = 0;
  for (let i = 0; i < d.length; i += 4) { const [r, gr, bl] = [d[i], d[i + 1], d[i + 2]]; if (r > gr + 90 && r > bl + 90) red++; else if (gr > r + 50 && gr > bl + 50) green++; }
  const min = w * h * .01; return red > min && red > green * 5 ? "r" : green > min && green > red * 5 ? "g" : "";
}
// 그림의 한 부분을 가로로 세 번 이어 붙여 읽는다 — 숫자 하나만으로는 인식이 약하다
async function thrice(bm, b) {
  const g = canvas(144, 56); g.imageSmoothingQuality = "high";
  for (let i = 0; i < 3; i++) g.drawImage(bm, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1, i * 48, 0, 48, 56);
  return read(g.canvas, { x1: 0, y1: 0, x2: 144, y2: 56 });
}
// 밝고 색이 없는 글자만 검게 남겨 읽는다
async function white(bm, b) {
  const h = 48, w = Math.round((b.x2 - b.x1) * h / (b.y2 - b.y1)), g = canvas(w + 24, h + 16); g.fillStyle = "#fff"; g.fillRect(0, 0, w + 24, h + 16); g.imageSmoothingQuality = "high"; g.drawImage(bm, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1, 12, 8, w, h);
  const D = g.getImageData(12, 8, w, h), d = D.data; for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - Math.max(0, Math.min(1, (Math.min(d[i], d[i + 1], d[i + 2]) - 150) / 75)) * 255;
  g.putImageData(D, 12, 8); return read(g.canvas, { x1: 0, y1: 0, x2: w + 24, y2: h + 16 });
}
// 병력 줄 → 아이콘마다 {k:자리, cut, prints:지문 아홉, pic:오린 그림, lv, fc, n} · 줄이 안 보이면 null
async function troopsOf(bm, t) {
  const N = 64, H = 5 * N, top = 6.4, x0 = t.cx - 6 * t.p, y0 = t.y0 - top * t.p, g = canvas(12 * N, H); g.fillRect(0, 0, 12 * N, H); g.imageSmoothingQuality = "high"; g.drawImage(bm, x0, y0, 12 * t.p, 5 * t.p, 0, 0, 12 * N, H);
  const d = g.getImageData(0, 0, 12 * N, H).data, f = rpIcons(d, N, H, top), out = []; if (!f.seen) return null;
  for (const q of f.icons) {
    if (!q) continue;
    const s = q.w * t.p / N, X = x0 + q.x * t.p / N, Y = y0 + q.y * t.p / N, at = (a, b, c, e) => ({ x1: X + a * s, y1: Y + b * s, x2: X + c * s, y2: Y + e * s });
    const cut = n => { const c = canvas(n, n); c.imageSmoothingQuality = "high"; c.drawImage(bm, X, Y, s, s, 0, 0, n, n); return c.getImageData(0, 0, n, n); };
    // 둘이 같으면 끝, 다르면 한 번 더 읽어 믿을 만한 것이 모두 같은지 본다
    const two = async (num, ...how) => { const r = []; for (const h of how) { const o = await h(); r.push({ v: num(o.t), c: o.c }); if (r.length === 2 && !rpAgree(r).why) break; } return rpAgree(r); };
    const lv = await two(rpLevel, () => read(bm, at(.08, .73, .92, .97)), () => read(bm, at(.13, .755, .87, .945)), () => white(bm, at(.13, .755, .87, .945)));
    const n = await two(rpCount, () => read(bm, at(-.08, 1.04, 1.08, 1.31)), () => read(bm, at(-.02, 1.065, 1.02, 1.27)), () => read(bm, at(-.14, 1, 1.14, 1.33)));
    const badge = q.above <= RP_ABOVE && q.prot >= RP_BADGE;
    const fc = rpFc(q, badge && rpRing(d, N, H, q), badge && await two(rpThrice, () => thrice(bm, at(.8, -.02, .985, .195)), () => thrice(bm, at(.825, 0, .96, .18)), () => thrice(bm, at(.775, -.045, 1.01, .22))));
    out.push({ k: q.k, cut: q.above > RP_ABOVE, prints: rpPrints(cut(48).data), pic: cut(96), lv, fc, n: n.v === 0 ? { v: null, why: "unread" } : n });
  }
  return out;
}
async function report(m) {
  const t0 = performance.now(), blob = m.blob || new Blob([Uint8Array.from(atob(m.png.slice(m.png.indexOf(",") + 1)), c => c.charCodeAt(0))], { type: "image/png" });
  postMessage({ step: "image", blob });
  const bm = await createImageBitmap(blob), W = bm.width, H = bm.height, t1 = performance.now();
  // 리포트는 화면 가운데에 뜬다 — 가운데부터 보고, 없으면 전체를 본다
  const cw = Math.min(W, Math.round(H * .66));
  let t = rpFindTable(await boxesOf(bm, Math.round((W - cw) / 2), cw));
  if (t.why && cw < W * .9) { const all = rpFindTable(await boxesOf(bm, 0, W)); if (!all.why || t.why === "none") t = all; }
  const t2 = performance.now(), size = { w: W, h: H };
  if (t.why) return { fail: t.why, rows: t.rows, size };
  if (t.p < RP_MIN_PITCH) return { fail: "small", pitch: t.p, size };
  postMessage({ step: "found" });
  const names = []; for (const c of t.cells) names.push(c[1] ? (await read(bm, c[1])).t : "");
  if (!rpOrderOk(names)) return { fail: "order", names, size };
  const reads = [];
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
    const box = t.cells[i][s + 1], spot = rpSpot(t, i, s);
    reads.push({ a: box && await read(bm, box), b: await read(bm, spot), hue: hue(bm, spot) });
  }
  const t3 = performance.now(), troops = await troopsOf(bm, t), t4 = performance.now();
  const at = { x: t.cx - t.p * 6, y: t.y0 - t.p * 5.4, w: t.p * 12, h: t.p * 17.2 };
  return { done: { cells: rpJudge(reads), troops, reads, pitch: t.p, size, at, ms: { open: t1 - t0, find: t2 - t1, read: t3 - t2, troops: t4 - t3 } } };
}
onmessage = async e => {
  const m = e.data;
  try { ready = ready || load(); await ready; } catch (err) { ready = null; return postMessage({ fail: "missing", text: String(err) }); }
  try { postMessage(await report(m)); } catch (err) { postMessage({ fail: "error", text: String(err) }); }
};
