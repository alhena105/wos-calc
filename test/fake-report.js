// 지어낸 전투 리포트 그림(브라우저에서 그린다). 진짜 캡처를 저장소에 넣지 않으려고 쓴다.
//   drawReport(canvas, {stats:[24], troops:[6]}, {hide:[칸…], shift:줄, swapColor:[줄…], zoom:표만 키우기, up:병력 줄 올리기(줄 간격), veil:아이콘 위쪽 가리기(비율), ring:배지 색 바꾸기}) — 화면 크기는 canvas 크기 그대로
//   troops[자리] = {u:"shield"|"lancer"|"marksman", art:0|1, lv, fc, n} | null — 그림은 여기서 지어낸 도형이고 게임 그림이 아니다
function drawReport(cv, d, o = {}) {
  const W = cv.width, H = cv.height, g = cv.getContext("2d"), P = Math.min(W / .5625, H) * .0458 * (o.zoom || 1), cx = W / 2, y0 = H * .283 - (o.shift || 0) * P;
  const text = (s, x, y, px, color, w = 700, line) => { g.font = `${w} ${px}px "Segoe UI","Malgun Gothic",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; if (line) { g.lineWidth = px * .16; g.strokeStyle = line; g.lineJoin = "round"; g.strokeText(s, x, y); } g.fillStyle = color; g.fillText(s, x, y); };
  g.fillStyle = "#1a2236"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { g.fillStyle = `hsl(${i * 47 % 360} 25% ${18 + i % 5 * 6}%)`; g.fillRect((i * 733) % W, (i * 389) % H, P * (1 + i % 4), P * (.6 + i % 3)); }
  for (const [s, x, y] of [["00:02:20", .2, .38], ["1d 21:02:17", .3, .46], ["2d 12:46:56", .74, .35], ["1d 16:09:42", .31, .79]]) if (W > H) text(s, W * x, H * y, P * .3, "#ddd", 600);
  g.fillStyle = "#eedccb"; g.fillRect(cx - P * 6.2, 0, P * 12.4, H); g.fillStyle = "#1c3d60"; g.fillRect(cx - P * 6.2, 0, P * 12.4, H * .067); text("우편", cx - P * 4, H * .031, P * .52, "#fff");
  if (o.none) return;
  g.save(); g.beginPath(); g.rect(cx - P * 6.2, H * .085, P * 12.4, H * .85); g.clip();
  g.fillStyle = "#f8eae0"; g.fillRect(cx - P * 5.7, y0 - P * 6, P * 11.4, P * 4.4);
  d.troops.forEach((t, i) => {
    if (!t) return;
    const S = P * 1.52, x = cx + [-4.815, -3.12, -1.432, 1.463, 3.155, 4.85][i] * P - S / 2, y = y0 - (2.4 + (o.up || 0)) * P - S, box = (r, m) => { g.beginPath(); g.roundRect(x + m, y + m, S - 2 * m, S - 2 * m, r); };
    const [bg, a, b] = t.art ? ["#3f78b8", "#e8e3d0", "#2b3a55"] : { shield: ["#b06a30", "#3c4048", "#d8c9a0"], lancer: ["#d8a060", "#204a90", "#101820"], marksman: ["#8a4a20", "#e0c040", "#403020"] }[t.u];
    g.fillStyle = "#f0a060"; box(S * .14, 0); g.fill(); g.save(); box(S * .1, S * .05); g.clip(); g.fillStyle = bg; g.fillRect(x, y, S, S); g.fillStyle = a; g.strokeStyle = b; g.lineWidth = S * .08; g.beginPath();
    if (t.u === "shield") g.rect(x + S * .28, y + S * .2, S * .4, S * .7); else if (t.u === "lancer") { g.moveTo(x + S * .1, y + S * .8); g.lineTo(x + S * .5, y + S * .12); g.lineTo(x + S * .62, y + S * .8); g.closePath(); } else g.arc(x + S * .45, y + S * .5, S * .3, 0, 7);
    g.fill(); g.stroke(); g.fillStyle = "rgba(10,12,18,.55)"; g.fillRect(x, y + S * .76, S, S * .2); g.restore();
    text("Lv." + t.lv.toFixed(1), x + S / 2, y + S * .85, P * .27, "#fff", 700, "#222"); text(t.n.toLocaleString("en-US"), x + S / 2, y + S + P * .24, P * .3, "#8d705a");
    if (t.fc) { const c = o.ring || (t.fc < 4 ? "#80655c" : t.fc < 6 ? "#4fa8ee" : t.fc < 9 ? "#c050e0" : "#e8a840"), hex = (r, f) => { g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(x + S * .9 + r * Math.sin(k * Math.PI / 3), y + S * .09 - r * Math.cos(k * Math.PI / 3)); g.closePath(); g.fillStyle = f; g.fill(); }; hex(S * .19, c); hex(S * .135, "#d02818"); text(String(t.fc), x + S * .9, y + S * .1, S * .16, "#fff", 700, "#5a1010"); }
  });
  if (o.veil) { const y = y0 - (2.4 + (o.up || 0)) * P - P * 1.52; g.fillStyle = "#c9ae9b"; g.fillRect(cx - P * 5.7, y0 - P * 6.5, P * 11.4, y + P * 1.52 * o.veil - y0 + P * 6.5); }
  g.fillStyle = "#c9ae9b"; g.fillRect(cx - P * 5.7, y0 - P * 1.45, P * 11.4, P * .92); text("속성 버프", cx, y0 - P, P * .46, "#fff", 700, "#6b5545");
  for (let r = 0; r < 12; r++) {
    const y = y0 + r * P, [a, b] = [d.stats[r * 2], d.stats[r * 2 + 1]], up = (o.swapColor || []).includes(r) ? a < b : a > b;
    g.fillStyle = r % 2 ? "#f7e9df" : "#fff4ea"; g.fillRect(cx - P * 5.7, y - P / 2, P * 11.4, P);
    text(["방패병", "창병", "궁병"][r >> 2] + " " + ["공격력", "방어력", "파괴력", "HP"][r % 4], cx, y, P * .4, "#7f7268", 400);
    [a, b].forEach((v, s) => { if (!(o.hide || []).includes(r * 2 + s)) text(`+${v.toFixed(1)}%`, cx + (s ? 1 : -1) * 3.18 * P, y, P * .4, a === b || (s ? !up : up) ? "#3daa1e" : "#fa1010"); });
  }
  g.restore();
  if (!o.zoom) for (const [s, x] of [["전투 정보", -2.7], ["전투력 향상", 2.7]]) { g.fillStyle = "#4b9ff5"; g.fillRect(cx + (x - 2.2) * P, H * .84, P * 4.4, P * 1.2); text(s, cx + x * P, H * .84 + P * .6, P * .45, "#fff", 700, "#234"); }
}
// 씨앗에서 만든 숫자 — 어떤 실제 리포트와도 관계없다
function fakeReport(seed) {
  let s = seed * 7919 + 13; const rnd = n => (s = (s * 48271) % 2147483647) % n;
  return { stats: Array.from({ length: 24 }, () => (1000 + rnd(29000)) / 10), troops: Array.from({ length: 6 }, (_, i) => ({ u: ["shield", "lancer", "marksman"][i % 3], art: 0, lv: 10 + rnd(10) / 10, fc: rnd(9), n: 1000 + rnd(899000) })) };
}
if (typeof module !== "undefined") module.exports = { drawReport, fakeReport };
