"use strict";
// 전투 리포트 「속성 버프」 표와 병력 줄 — 상자 고르기 · 값 읽기 · 확인할 칸 고르기 · 병종 지문 · 시뮬레이터로 넘길 값. 순수 함수만(창을 모른다).
const RP_ROWS = ["방패병", "창병", "궁병"].flatMap(t => ["공격력", "방어력", "파괴력", "HP"].map(s => ({ t, s })));
// 표의 생김새. 단위 = 줄 간격(P). 값은 줄 가운데에서 좌우로 P 의 3.18배 떨어져 있다
const RP_COL = 3.18;
const RP_MIN_PITCH = 35;         // 줄 간격(px)이 이보다 작으면 읽지 않는다 — 그림을 줄여 재면 28 부터 확인할 칸이, 20 부터 잘못 읽는 칸이 나온다
const RP_MIN_CONF = .8;          // 한 글자라도 이보다 자신이 없으면 확인할 칸

const mid = b => ({ ...b, cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2 });
// 글자 상자들에서 열두 줄짜리 표를 찾는다 → {cx, y0, p, cells:[[왼쪽, 이름, 오른쪽]…]} · 없으면 {why}
function rpFindTable(boxes) {
  const B = boxes.map(mid), rows = [];
  for (const m of B) {
    const line = B.filter(b => b !== m && Math.abs(b.cy - m.cy) < (m.y2 - m.y1) * .35);
    for (const l of line) for (const r of line) {
      const w = r.cx - l.cx;
      if (l.cx < m.cx && r.cx > m.cx && l.x2 < m.x1 && r.x1 > m.x2 && Math.abs((l.cx + r.cx) / 2 - m.cx) < w * .04) rows.push({ w, cx: m.cx, y: (l.cy + r.cy) / 2 });
    }
  }
  let best = null;
  for (const a of rows) {
    const p = a.w / (2 * RP_COL), near = rows.filter(b => Math.abs(b.cx - a.cx) < p * .3 && Math.abs(b.w - a.w) < p * .5);
    const on = near.filter(b => { const k = (b.y - a.y) / p; return Math.abs(k) < 11.6 && Math.abs(k - Math.round(k)) < .25; });
    if (!best || on.length > best.on.length) best = { a, p, on };
  }
  if (!best || best.on.length < 6) return { why: "none" };
  // 줄 간격과 첫 줄을 다시 맞춘다(최소제곱)
  const k = best.on.map(b => Math.round((b.y - best.a.y) / best.p)), y = best.on.map(b => b.y), n = k.length, mk = k.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  const sk = k.reduce((s, v) => s + (v - mk) ** 2, 0);
  if (!sk) return { why: "none" };
  const p = k.reduce((s, v, i) => s + (v - mk) * (y[i] - my), 0) / sk, cx = best.on.reduce((s, b) => s + b.cx, 0) / n, half = best.on.reduce((s, b) => s + b.w, 0) / n / 2, y0 = my - mk * p;
  const at = (x, yy, dx, dy) => B.filter(b => Math.abs(b.cx - x) < dx && Math.abs(b.cy - yy) < dy).sort((a, b) => Math.abs(a.cx - x) - Math.abs(b.cx - x))[0] || null;
  const line = i => [at(cx - half, y0 + i * p, p * .4, p * .3), at(cx, y0 + i * p, p, p * .3), at(cx + half, y0 + i * p, p * .4, p * .3)];   // 표 바로 아래에 겹쳐 뜬 버튼(±2.7P)은 값이 아니다
  // 세 칸 가운데 둘 이상 보이는 줄이 이어지는 범위
  const seen = i => line(i).filter(Boolean).length > 1;
  let lo = Math.min(...k), hi = Math.max(...k);
  while (seen(lo - 1)) lo--;
  while (seen(hi + 1)) hi++;
  if (hi - lo !== 11) return { why: hi - lo < 11 ? "part" : "none", rows: hi - lo + 1 };
  const cells = []; for (let i = lo; i <= hi; i++) cells.push(line(i));
  return { cx, half, p, y0: y0 + lo * p, cells };
}
// 값이 있어야 할 자리를 표의 간격으로만 잡은 상자(글자 상자가 빠졌을 때와 두 번째 읽기에 쓴다)
function rpSpot(t, row, side) {
  const x = t.cx + side * t.half, y = t.y0 + row * t.p;
  return { x1: x - t.p * 1.15, x2: x + t.p * 1.15, y1: y - t.p * .3, y2: y + t.p * .3 };
}
const RP_NUM = /^\+(\d{1,4}\.\d)%$/;
const rpNum = s => { const m = RP_NUM.exec(String(s).replace(/\s/g, "")); return m ? +m[1] : null; };
const rpCount = s => { const v = String(s).replace(/\s/g, ""); return /^\d{1,3}([,.]\d{3})*$/.test(v) ? +v.replace(/[,.]/g, "") : null; };
// reads = [{a:{t,c}, b:{t,c}, hue:"g"|"r"|""} × 24] (왼쪽 · 오른쪽 차례) → 칸 24개 {v, why}
//   why 가 있으면 확인할 칸이다. 두 번 읽은 값이 같고 글자마다 자신이 있어야 통과한다
function rpJudge(reads) {
  const out = reads.map(({ a, b }) => {
    const va = a ? rpNum(a.t) : null, vb = rpNum(b.t), v = va ?? vb;
    const why = v == null ? "unread" : va !== vb ? "differ" : Math.min(a.c, b.c) < RP_MIN_CONF ? "faint" : "";
    return { v, why };
  });
  // 초록 = 그 줄에서 높은 쪽, 빨강 = 낮은 쪽. 읽은 값과 색이 어긋나면 둘 다 확인할 칸
  for (let i = 0; i < 24; i += 2) {
    const [l, r] = [out[i], out[i + 1]], hl = reads[i].hue, hr = reads[i + 1].hue;
    if (l.v == null || r.v == null) continue;
    const ok = l.v === r.v ? hl === hr : hl === (l.v > r.v ? "g" : "r") && hr === (l.v > r.v ? "r" : "g");
    if (!ok) for (const c of [l, r]) c.why = c.why || "color";
  }
  return out;
}
// 이름 칸에서 HP 가 4 · 8 · 12번째 줄에만 있는가 — 줄이 밀렸거나 다른 표면 여기서 걸린다
const rpHp = s => /(HP|Health)$/i.test(String(s).replace(/\s/g, ""));
const rpOrderOk = names => names.length === 12 && names.every((s, i) => rpHp(s) === (i % 4 === 3));

// ── 병력 줄 ─────────────────────────────────────────────────
// 아이콘은 여섯 자리(왼쪽 셋 · 오른쪽 셋) 가운데 하나에 선다. 빠진 병종이 있으면 당겨지므로 자리는 병종을 뜻하지 않는다
const RP_SLOT = [-4.815, -3.12, -1.432, 1.463, 3.155, 4.85], RP_ICON = 1.52;      // 자리의 가운데 · 아이콘 한 변(P 의 배수)
const RP_ON = .5, RP_BADGE = .25, RP_ABOVE = .1, RP_SAME = .05;                 // 아이콘 있음 · 배지 있음 · 위가 가려짐 · 같은 그림으로 보는 거리
const RP_UNITS = ["shield", "lancer", "marksman"], RP_UNIT = { shield: "방패병", lancer: "창병", marksman: "궁병" };
// d = 줄 간격을 N 픽셀로 맞춘 그림(RGBA · 너비 12N · 표 가운데가 6N). 첫 줄은 top 줄 간격만큼 아래에 있다
//   → {seen, icons:[{k, x, y, w, above, prot}|null × 6]} · 줄이 안 보이면 {seen:0}
function rpIcons(d, N, H, top) {
  const W = 12 * N, bg = [0, 1, 2].map(c => { const v = []; for (let y = Math.round((top - 3.2) * N); y < (top - 2) * N; y += 3) for (let x = Math.round(5.6 * N); x < 6.4 * N; x += 3) v.push(d[(y * W + x) * 4 + c]); return v.sort((a, b) => a - b)[v.length >> 1]; });
  const on = (x, y) => { if (y < 0 || y >= H) return 1; const i = (y * W + x) * 4; return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 42 ? 1 : 0; };
  const part = (x1, y1, x2, y2) => { let n = 0, all = 0; for (let y = Math.floor(y1); y < y2; y++) for (let x = Math.floor(x1); x < x2 && x < W; x++) { all++; n += on(x, y); } return all ? n / all : 0; };
  // 줄의 높이: 아이콘 폭만큼 이어진 구간이 세로로 쌓인 곳의 아래끝. 패널 테두리(±5.62P 밖)는 보지 않는다
  const bands = [], x0 = Math.ceil(.38 * N), x1 = Math.floor(11.62 * N);
  for (let y = 0; y < H; y++) for (let x = x0, a = -1, gap = 0; x <= x1; x++) {
    if (x < x1 && on(x, y)) { if (a < 0) a = x; gap = 0; continue; }
    if (a < 0 || (++gap <= 4 && x < x1)) continue;
    const e = x - gap, w = (e - a + 1) / N, c = (a + e) / 2 / N - 6; a = -1; gap = 0;
    if (w < 1.35 || w > 1.78 || !RP_SLOT.some(s => Math.abs(s - c) < .15)) continue;
    const q = bands.find(q => Math.abs(q.c - c) < .2 && y - q.y2 < 6); if (q) { q.y2 = y; q.n++; } else bands.push({ c, y2: y, n: 1 });
  }
  const ys = bands.filter(q => q.n > .55 * N).map(q => q.y2 + 1); if (!ys.length) return { seen: 0, icons: [] };
  const low = ys.map(y => [ys.filter(z => Math.abs(z - y) < 3).length, y]).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0][1], w = RP_ICON * N, y = low - w;
  return { seen: ys.length, icons: RP_SLOT.map((s, k) => {
    const x = (s + 6) * N - w / 2; if (part(x + .06 * w, y + .2 * w, x + .94 * w, y + .92 * w) <= RP_ON) return null;
    return { k, x, y, w, above: part(x + .12 * w, y - .09 * w, x + .6 * w, y - .03 * w), prot: part(x + .82 * w, y - .08 * w, x + .97 * w, y - .02 * w) };
  }) };
}
// 배지 둘레 색 → 있을 수 있는 숫자. 읽은 숫자와 어긋나면 확인할 칸
const RP_RING = { brown: [1, 2, 3], blue: [4, 5], purple: [6, 7, 8], gold: [9, 10] };
function rpRing(d, N, H, q) {
  const W = 12 * N, x1 = q.x + .715 * q.w, x2 = q.x + 1.07 * q.w, y1 = q.y - .1 * q.w, y2 = q.y + .28 * q.w, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, c = { brown: 0, blue: 0, purple: 0, gold: 0 }; let all = 0;
  for (let y = Math.max(0, y1 | 0); y < y2 && y < H; y++) for (let x = x1 | 0; x < x2 && x < W; x++) {
    const r = Math.hypot((x - cx) / (x2 - x1) * 2, (y - cy) / (y2 - y1) * 2); if (r > 1) continue;
    all++; const i = (y * W + x) * 4, [p, g, b] = [d[i], d[i + 1], d[i + 2]];
    if (b > p + 50 && g > p + 15) c.blue++; else if (p > g + 50 && b > g + 50) c.purple++; else if (p > 150 && g > p * .55 && b < p * .62 && r > .6) c.gold++;
    else if (!(p > g + 70 && p > b + 70) && r > .62 && p < 200 && p > 70 && p - b > 12 && p - b < 70 && Math.abs(g - b) < 25) c.brown++;
  }
  const [k, v] = Object.entries({ brown: c.brown / .18, blue: c.blue / .13, purple: c.purple / .2, gold: c.gold / .17 }).sort((a, b) => b[1] - a[1])[0];
  return v >= all ? k : "";
}
const rpLevel = s => { const m = /^Lv\.?(\d{1,2}\.\d)$/i.exec(String(s).replace(/\s/g, "")); return m && +m[1] >= 1 && +m[1] < 12 ? +m[1] : null; };
const rpThrice = s => { const m = /^(10|[1-9])\1\1$/.exec(String(s).replace(/\s/g, "")); return m ? +m[1] : null; };   // 배지 숫자는 세 번 이어 붙여 읽는다
// 읽은 것들 [{v, c}] → {v, why}. 믿을 만한 것이 둘 이상이고 모두 같아야 통과한다
function rpAgree(rs) {
  const ok = rs.filter(r => r.v != null && r.c >= RP_MIN_CONF), any = rs.find(r => r.v != null);
  return ok.length > 1 && ok.every(r => r.v === ok[0].v) ? { v: ok[0].v, why: "" } : { v: any ? any.v : null, why: any ? "differ" : "unread" };
}
function rpFc(q, ring, got) {                      // got = 배지를 읽은 결과(배지가 있을 때만)
  if (q.above > RP_ABOVE) return { v: null, why: "cut" };
  if (q.prot < RP_BADGE) return { v: 0, why: "" };
  return got.why || (RP_RING[ring] || []).includes(got.v) ? got : { v: got.v, why: "color" };
}
// 병종 지문: 48×48 아이콘을 12×12 칸으로 줄이고 레벨 글자(아래) · 배지(오른쪽 위) · 테두리를 뺀 71칸의 색 = 213바이트
const RP_CELLS = []; for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) { const x = (c + .5) / 12, y = (r + .5) / 12; if (x > .06 && x < .94 && y > .06 && y < .72 && !(x > .68 && y < .31)) RP_CELLS.push([c, r]); }
function rpPrint(d, dx = 0, dy = 0) {
  const o = new Uint8Array(RP_CELLS.length * 3);
  RP_CELLS.forEach(([c, r], i) => { for (let k = 0; k < 3; k++) { let s = 0, n = 0; for (let y = Math.max(0, r * 4 + dy); y < Math.min(48, r * 4 + 4 + dy); y++) for (let x = Math.max(0, c * 4 + dx); x < Math.min(48, c * 4 + 4 + dx); x++) { s += d[(y * 48 + x) * 4 + k]; n++; } o[i * 3 + k] = Math.round(s / n); } });
  return o;
}
// 한 칸씩 밀어 본 아홉 장. 가운데(4번)가 저장하는 지문이다
const rpPrints = d => [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => rpPrint(d, dx, dy)));
function rpFar(a, b) {                             // 1 − 상관 (0 = 같은 그림)
  const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let s = 0, p = 0, q = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; p += x * x; q += y * y; }
  return p && q ? 1 - s / Math.sqrt(p * q) : 1;
}
// 배운 그림 [{t, f}] 가운데 가장 가까운 것의 차례. 문턱보다 멀면 −1 — 병종을 묻는다
function rpKnown(prints, icons) {
  let at = -1, far = RP_SAME;
  icons.forEach((m, i) => { for (const p of prints) { const d = rpFar(m.f, p); if (d <= far) { far = d; at = i; } } });
  return at;
}
// 저장 모양: [{t:"shield", f:base64}]
const rpPack = icons => icons.map(m => ({ t: m.t, f: btoa(String.fromCharCode(...m.f)) }));
function rpUnpack(a) {
  const o = []; for (const m of Array.isArray(a) ? a : []) try { const f = Uint8Array.from(atob(m.f), c => c.charCodeAt(0)); if (RP_UNITS.includes(m.t) && f.length === RP_CELLS.length * 3) o.push({ t: m.t, f }); } catch (e) { /* 깨진 것은 버린다 */ }
  return o;
}
// 한 편의 병종 차례 → "" 괜찮음 · "twice" 같은 병종이 둘 · "order" 방패 < 창 < 궁 이 아님. 모르는 것(null)은 건너뛴다
function rpSideWhy(types) {
  const k = types.filter(Boolean).map(t => RP_UNITS.indexOf(t));
  return new Set(k).size < k.length ? "twice" : k.some((v, i) => i && v < k[i - 1]) ? "order" : "";
}
// 시뮬레이터로 넘기는 값(약속 v1): 주소#wosr1=<base64url JSON>. side = {stats:[12], troops:[{u, lv, fc, n}]}
function rpHandoff(addr, ours, foe) {
  const b = new TextEncoder().encode(JSON.stringify({ v: 1, ours, foe }));
  return addr.split("#")[0] + "#wosr1=" + btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
