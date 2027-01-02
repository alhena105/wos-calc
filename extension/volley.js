"use strict";
// 주유 — 몰아 보내기. 메인 집결이 도착하는 때를 가운데에 두고, 시작 하나에 맞춰 내 부대를 연달아 누른다. 화면도 저장소도 모르는 함수만 있다.
//   k번째 부대의 출발 = 시작 + (k−1) × 누르는 간격      도착 = 출발 + 그 부대의 행군
//   부대마다 시각을 재며 보내는 것은 손으로 못 하므로, 시작만 알려 주고 나머지는 박자로 이어 간다
//   메인보다 먼저 오는 집결은 시작을 바꾸지 않는다 — 메인 하나만 눌러도 된다
// 타격 {runs, start, land}   같은 초에 닿는 상대들은 한 번의 타격이다(start · land = 그 안의 첫 도착 · 마지막 도착)

const VOLLEY_SPLIT = 60;                           // 앞 타격과 이만큼 넘게 벌어지면 다른 연속 집결로 보고 시작을 따로 센다(초)
const VOLLEY_LOCK = 2;                             // 시작 시각을 이만큼 안에 지나면 제때 시작한 것으로 본다(초) — 더 지났으면 「지금 시작」을 기다린다
const VOLLEY_NEAR = 30;                            // 시작까지 이만큼 남으면 놓친 묶음보다 이것을 먼저 보인다 · 「지금 시작」도 이때부터(초)
const VOLLEY_TAIL = 1.5;                           // 마지막 부대를 누르는 데 주는 시간(초)

// 셀 집결. 이어지는 집결은 마지막 것이 지나갈 때까지 앞의 것도 둔다 — 앞 타격이 빠지면 이미 시작한 것과의 이음이 끊긴다
function volleyRuns(fu, now) {
  const all = fu.runs.filter(r => !r.gone).sort((a, b) => a.land - b.land || a.at - b.at);
  let till = Infinity;
  return all.reverse().filter(r => { const on = now < r.land + SVS_KEEP * SVS_MS || till - r.land <= VOLLEY_SPLIT * SVS_MS; if (on) till = r.land; return on; }).reverse();
}
function volleyHits(fu, now) {
  const out = [];
  for (const r of volleyRuns(fu, now)) {
    const h = out[out.length - 1];
    if (h && r.land - h.start < SVS_MS) { h.runs.push(r); h.land = r.land; } else out.push({ runs: [r], start: r.land, land: r.land });
  }
  return out;
}
// 이어지는 타격끼리 묶는다 → [{at:[타격 번호, …], vol 이미 시작한 것, rest}, …]
// 시작한 뒤에 그 뒤로 더 걸린 상대는 떼어 시작을 따로 센다(rest) — 한데 두면 이미 시작한 것으로 보고 지나친다
function volleyChains(fu, hits) {
  const out = [], near = [], volOf = i => fu.vols.find(v => hits[i].runs.some(r => v.ids.includes(r.id)) && hits[i].start - Math.max(...v.u.map(u => u.land)) <= VOLLEY_SPLIT * SVS_MS) || null;   // 시간을 고쳐 한참 뒤로 간 상대는 보낸 부대가 막은 것이 아니다
  hits.forEach((h, i) => { if (i && h.start - hits[i - 1].land <= VOLLEY_SPLIT * SVS_MS) near[near.length - 1].push(i); else near.push([i]); });
  for (const c of near) {
    let from = 0;
    for (let j = 0; j < c.length; j++) { const v = volOf(c[j]); if (v && !c.slice(j + 1).some(i => volOf(i) === v)) { out.push({ at: c.slice(from, j + 1), vol: v, rest: false }); from = j + 1; } }
    if (from < c.length) out.push({ at: c.slice(from), vol: null, rest: from > 0 });
  }
  return out;
}
// 그 묶음의 메인 — 고른 상대, 없으면 마지막에 오는 상대(추정). 시작하기 전에 이미 지나간 메인은 막을 수 없으니 남은 것 중에서 본다
function volleyMain(fu, hits, chain, vol, now) {
  const own = fu.main ? chain.filter(i => (vol || hits[i].land > now) && hits[i].runs.some(r => fuelWho(r) === fu.main)) : [];
  return own.length ? { m: own[own.length - 1], guess: false } : { m: chain[chain.length - 1], guess: true };
}

// ── 시작 시각 ── 정하는 규칙은 여기뿐이다
//   도착이 빠른 순서로 pre 번째 부대와 그다음 부대의 한가운데에 메인이 오게 한다 — 그래서 어느 부대도 메인과 같은 순간을 겨누지 않는다
//     예) 5부대 · 1초 간격 · 메인 전 3 → 메인에서 −2.5 · −1.5 · −0.5 · +0.5 · +1.5초
//   그 두 부대의 사이가 메인보다 좁으면(행군이 달라 같이 닿는다 · 같은 초의 메인이 더 넓다) 메인이 들어갈 가장 가까운 사이로 옮긴다. 둘이 똑같이 가까우면 메인 전이 많은 쪽
//   들어갈 사이가 하나도 없으면 pre 번째 부대가 메인보다 간격의 절반만큼 먼저 닿게 한다
//   hit = 메인 타격 · my = 부대마다 행군(초)
function volleyAuto(hit, my, step, pre) {
  const off = my.map((s, k) => Math.round((s + k * step) * SVS_MS)).sort((a, b) => a - b), wide = hit.land - hit.start;
  const cuts = off.slice(1).map((o, i) => i + 1).filter(k => off[k] - off[k - 1] > wide + 1).sort((a, b) => Math.abs(a - pre) - Math.abs(b - pre) || b - a);
  if (!cuts.length) return Math.round(hit.start - step * SVS_MS / 2 - off[pre - 1]);
  return Math.round((hit.start + hit.land - off[cuts[0] - 1] - off[cuts[0]]) / 2);
}
// 한 부대로 쓸 때는 메인 바로 앞 상대가 지나간 뒤다 — 시작하는 데는 안 쓰고, 어느 연속 집결을 안내할지만 정한다
const volleyOne = (hit, was, my, slack) => (was ? was.land + Math.min(slack * SVS_MS, (hit.start - was.land) / 2) : hit.land + slack * SVS_MS) - my * SVS_MS;

const volleyMy = (fu, k) => { const own = fu.pets ? fu.own[k].on : fu.own[k].off; return own != null ? own : fuelMarch(fu); };
const volleyMys = fu => Array.from({ length: fu.n }, (_, k) => volleyMy(fu, k));
const volleyKnown = fu => (fu.n > 1 ? volleyMys(fu) : [fuelMarch(fu)]).every(s => s != null);   // 셀 수 있나 — 쓸 부대의 행군을 모두 안다
const volleyUnits = (fu, start) => volleyMys(fu).map((my, k) => { const leave = start + Math.round(k * fu.step * SVS_MS); return { no: k + 1, leave, land: leave + my * SVS_MS }; });
const volleyEnd = v => Math.max(...v.u.map(u => u.leave)) + VOLLEY_TAIL * SVS_MS;

// 지금 보여 줄 것. 상대가 없으면 null
//   state: none 내 행군을 모름 · wait · soon 곧 · press 누르는 중 · late 시작이 지남 · done 모두 누름
//   units = 지금 셈하는 부대들(late 면 지금 시작할 때) · flow = 화면에 놓을 부대 전부(앞서 보낸 것도)
//   before · after = 메인 전 · 뒤에 닿는 부대 수. 둘을 더해 모자란 만큼은 메인과 같은 순간이다
function volleyPlan(fu, now) {
  const hits = volleyHits(fu, now), last = a => a[a.length - 1], my = volleyMys(fu), known = my.every(s => s != null);
  if (!hits.length) return null;
  const all = volleyChains(fu, hits).map(c => { const main = volleyMain(fu, hits, c.at, c.vol, now), auto = !known ? null : fu.n > 1 ? volleyAuto(hits[main.m], my, fu.step, fuelPre(fu)) : volleyOne(hits[main.m], main.m > c.at[0] ? hits[main.m - 1] : null, my[0], fu.slack);
    return { ...c, ...main, auto, wait: known ? (auto + fu.shift * SVS_MS - now) / SVS_MS : 0 }; });
  // 어느 묶음을 크게 보일까 — 누르는 중인 것 · 곧 시작할 것 · 놓쳤지만 아직 쓸 수 있는 것 · 메인이 아직 안 온 보낸 것 · 그다음 시작
  const open = all.filter(c => hits[last(c.at)].land > now), todo = open.filter(c => !c.vol && (c.wait > 0 || !c.rest || !known || c.wait > -VOLLEY_LOCK));
  const pick = open.find(c => c.vol && now < volleyEnd(c.vol)) || todo.find(c => c.wait > -VOLLEY_LOCK && c.wait <= VOLLEY_NEAR) || todo.find(c => c.wait <= 0) || open.find(c => c.vol && hits[c.m].land > now) || todo[0] || last(open.filter(c => c.vol)) || last(open) || last(all);
  const chain = pick.at, { vol, m, guess, auto } = pick;
  const start = vol ? vol.at : known ? auto + fu.shift * SVS_MS : null, wait = start == null ? null : (start - now) / SVS_MS;
  const state = vol ? (now < volleyEnd(vol) ? "press" : "done") : !known ? "none" : wait > fu.lead ? "wait" : wait > 0 ? "soon" : "late";
  const units = vol ? vol.u : !known ? [] : volleyUnits(fu, state === "late" ? now : start);
  const flow = fu.vols.filter(v => v !== vol).flatMap(v => v.u).concat(units).filter(u => now < u.land + SVS_KEEP * SVS_MS);
  return { hits, chain, m, guess, vol, start, wait, state, units, flow,
    cur: vol ? Math.max(1, vol.u.filter(u => u.leave <= now).length) : 0,
    before: units.filter(u => u.land < hits[m].start).length, after: units.filter(u => u.land > hits[m].land).length };
}

// ── 하는 일 ──
// 시작을 못 박는다. 이미 시작한 것이면 그때부터 다시 센다 → 시작한 것 · 못 하면 null
function volleyGo(fu, at, now) {
  const p = volleyPlan(fu, now);
  if (!p || p.state === "none") return null;
  const v = { ids: p.chain.flatMap(i => p.hits[i].runs.map(r => r.id)), at, shift: p.vol ? p.vol.shift : fu.shift, u: volleyUnits(fu, at) };
  fu.vols = fu.vols.filter(x => x !== p.vol).concat(v);
  fu.shift = 0;
  return v;
}
// 시작하지 않은 것으로 한다. 옮겨 둔 초도 되돌린다. 이미 지난 시작으로 저절로 다시 서지 않게 취소한 때를 적어 둔다
function volleyUndo(fu, at, now) {
  const v = fu.vols.find(v => String(v.at) === at);
  if (!v) return;
  fu.vols = fu.vols.filter(x => x !== v); fu.shift = v.shift; fu.stop = now;
}
// 시작 시각이 되면 저절로 시작한다 → 시작한 것 · 아니면 null
function volleyTick(fu, now) {
  const p = fu.n > 1 ? volleyPlan(fu, now) : null;
  return p && p.state === "late" && p.wait > -VOLLEY_LOCK && !(p.start <= fu.stop) ? volleyGo(fu, p.start, now) : null;
}
// 끝난 것을 치운다. 상대가 다 지나가면 손으로 옮긴 초도 처음으로
function volleySweep(fu, now) {
  const shown = new Set(volleyRuns(fu, now).map(r => r.id)), n = fu.vols.length, s = fu.shift;
  fu.vols = fu.vols.filter(v => v.ids.some(id => shown.has(id)) || v.u.some(u => now < u.land));
  if (!shown.size) fu.shift = 0;
  return fu.vols.length < n || fu.shift !== s;
}
// 준비 알림은 메인마다 한 번. 차례가 다시 멀어지면 처음부터 — 출발과 박자는 시작할 때(volleyTick) 함께 낸다
function volleyReady(fu, rang, now) {
  const p = volleyPlan(fu, now), key = p && "v" + p.hits[p.m].runs[0].id;
  for (const k of Object.keys(rang)) if (k !== key || p.state === "wait" || p.state === "none") delete rang[k];
  if (!p || p.state !== "soon" || rang[key]) return false;
  return rang[key] = true;
}

// ── 글 ── 화면이 글자로만 넣는다(HTML 이 아니다)
const volleyShort = (s, n = 6) => s.length > n ? s.slice(0, n - 1) + "…" : s;
const volleyName = h => h.runs.map(r => r.name || "상대").join(" · ");
const volleyGuess = p => p.guess && p.chain.length > 1;   // 하나뿐이면 추정이랄 것이 없다
// 한 줄 요약 → {text, bad}. bad = 메인 전에 닿는 부대가 없다
function volleySay(p) {
  const same = p.units.length - p.before - p.after;
  if (!p.before && !same) return { text: "모두 메인보다 뒤", bad: true };
  return { text: `메인 전 ${p.before} · 뒤 ${p.after}` + (same ? ` · 같은 순간 ${same}` : ""), bad: !p.before };
}
// 메인에서 몇 초 앞뒤인가 — 같은 초의 메인이 여럿이면 첫 도착 앞 · 마지막 도착 뒤로 잰다
function volleyOff(p, t) {
  const h = p.hits[p.m], d = t < h.start ? t - h.start : t > h.land ? t - h.land : 0, s = Math.abs(Math.round(d / 100) / 10);
  return d ? `메인 ${s < 60 ? s + "초" : svsMs(s)} ${d < 0 ? "앞" : "뒤"}` : "메인과 같은 순간";
}
