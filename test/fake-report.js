// 지어낸 전투 리포트 그림(브라우저에서 그린다). 진짜 캡처를 저장소에 넣지 않으려고 쓴다.
//   drawReport(canvas, {stats:[24], troops:[6]}, {hide:[칸…], shift:줄, swapColor:[줄…], zoom:표만 키우기}) — 화면 크기는 canvas 크기 그대로
function drawReport(cv, d, o = {}) {
  const W = cv.width, H = cv.height, g = cv.getContext("2d"), P = Math.min(W / .5625, H) * .0458 * (o.zoom || 1), cx = W / 2, y0 = H * .283 - (o.shift || 0) * P;
  const text = (s, x, y, px, color, w = 700, line) => { g.font = `${w} ${px}px "Segoe UI","Malgun Gothic",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; if (line) { g.lineWidth = px * .16; g.strokeStyle = line; g.lineJoin = "round"; g.strokeText(s, x, y); } g.fillStyle = color; g.fillText(s, x, y); };
  g.fillStyle = "#1a2236"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { g.fillStyle = `hsl(${i * 47 % 360} 25% ${18 + i % 5 * 6}%)`; g.fillRect((i * 733) % W, (i * 389) % H, P * (1 + i % 4), P * (.6 + i % 3)); }
  for (const [s, x, y] of [["00:02:20", .2, .38], ["1d 21:02:17", .3, .46], ["2d 12:46:56", .74, .35], ["1d 16:09:42", .31, .79]]) if (W > H) text(s, W * x, H * y, P * .3, "#ddd", 600);
  g.fillStyle = "#eedccb"; g.fillRect(cx - P * 6.2, 0, P * 12.4, H); g.fillStyle = "#1c3d60"; g.fillRect(cx - P * 6.2, 0, P * 12.4, H * .067); text("우편", cx - P * 4, H * .031, P * .52, "#fff");
  if (o.none) return;
  g.save(); g.beginPath(); g.rect(cx - P * 6.2, H * .085, P * 12.4, H * .85); g.clip();
  d.troops.forEach((n, i) => { if (n == null) return; const x = cx + [-4.83, -3.15, -1.45, 1.48, 3.17, 4.86][i] * P; g.fillStyle = "#7a5a40"; g.fillRect(x - P * .75, y0 - P * 3.9, P * 1.5, P * 1.5); text("Lv.10." + i, x, y0 - P * 2.62, P * .25, "#fff"); text(n.toLocaleString("en-US"), x, y0 - P * 2.16, P * .27, "#8d705a"); });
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
  return { stats: Array.from({ length: 24 }, () => (1000 + rnd(29000)) / 10), troops: Array.from({ length: 6 }, () => 1000 + rnd(899000)) };
}
if (typeof module !== "undefined") module.exports = { drawReport, fakeReport };
