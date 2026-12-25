"use strict";
// 전투 리포트 「속성 버프」 표 — 상자 고르기 · 값 읽기 · 확인할 칸 고르기. 순수 함수만(그림 · 창을 모른다).
const RP_ROWS = ["방패병", "창병", "궁병"].flatMap(t => ["공격력", "방어력", "파괴력", "HP"].map(s => ({ t, s })));
// 표의 생김새. 단위 = 줄 간격(P). 값은 줄 가운데에서 좌우로 P 의 3.18배 떨어져 있고, 병력 수는 첫 줄보다 2.16P 위에 있다
const RP_COL = 3.18, RP_TROOP_Y = -2.16, RP_TROOP_X = [-4.83, -3.15, -1.45, 1.48, 3.17, 4.86];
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
  const line = i => [at(cx - half, y0 + i * p, p, p * .3), at(cx, y0 + i * p, p, p * .3), at(cx + half, y0 + i * p, p, p * .3)];
  // 세 칸 가운데 둘 이상 보이는 줄이 이어지는 범위
  const seen = i => line(i).filter(Boolean).length > 1;
  let lo = Math.min(...k), hi = Math.max(...k);
  while (seen(lo - 1)) lo--;
  while (seen(hi + 1)) hi++;
  if (hi - lo !== 11) return { why: hi - lo < 11 ? "part" : "none", rows: hi - lo + 1 };
  const cells = []; for (let i = lo; i <= hi; i++) cells.push(line(i));
  const t = { cx, half, p, y0: y0 + lo * p, cells };
  t.troops = RP_TROOP_X.map(x => at(cx + x * p, t.y0 + RP_TROOP_Y * p, p * .5, p * .35));
  return t;
}
// 값이 있어야 할 자리를 표의 간격으로만 잡은 상자(글자 상자가 빠졌을 때와 두 번째 읽기에 쓴다)
function rpSpot(t, row, side) {
  const x = t.cx + side * t.half, y = t.y0 + row * t.p;
  return { x1: x - t.p * 1.15, x2: x + t.p * 1.15, y1: y - t.p * .3, y2: y + t.p * .3 };
}
// 병력 수가 있어야 할 자리
function rpTroopSpot(t, i) { const x = t.cx + RP_TROOP_X[i] * t.p, y = t.y0 + RP_TROOP_Y * t.p; return { x1: x - t.p * .8, x2: x + t.p * .8, y1: y - t.p * .22, y2: y + t.p * .28 }; }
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
