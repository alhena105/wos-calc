"use strict";
// 주유 타이밍 — 상대 집결이 도착한 바로 뒤에 내 보충 부대가 도착하려면 언제 출발하나. 화면도 저장소도 모르는 함수만 있다.
//   상대 도착 = 집결 시작 + 집결 300초(SVS_GATHER) + 상대 행군      내 출발 = 상대 도착 + 여유 − 내 행군
//   fu  {off, on, spot, pets, slack, lead, foes:[{id, name, march}], runs:[…], aim, seq}
//       off · on = 직접 적은 내 행군(초) 펫 없음 · 있음 · 안 적었으면 null / spot = 자리표에서 고른 칸 "줄-자리" — 적은 값이 없을 때만 쓴다
//       slack = 여유(초 — 한 부대일 때만 쓴다) / lead = 준비 알림(초 전) / foes = 여기서 적은 상대 / aim = 고른 집결(시간 맞추기 · 취소의 대상)
//   run {id, foe, name, march, mv, fix, at, land, src, srcLand, sent, gone}   시각은 전부 ms
//       mv = 「행군 중」으로 맞췄으면 그때 남은 초(적어 둔 행군 march 는 안 바꾼다 — 잘못 눌렀다가 「집결 중」으로 바로잡을 수 있게)
//       fix = 남은 시간으로 맞춘 집결인가 — 게임에서 본 값이라 카랠에서 나중에 눌러도 바꾸지 않는다
//       at = 누른 때 / land = 상대가 도착하는 때 — 남은 시간으로 맞추면 이것만 옮긴다
//       src = 카랠에서 온 집결이면 "번호@시작" · srcLand = 카랠이 아는 도착(카랠 쪽 집결이 시간이 지나 사라진 것과 취소된 것을 가른다)
//       sent = 내 부대가 도착하는 때(「보냈음」을 누른 때 + 내 행군) / gone = 여기서만 지운 것(카랠 쪽은 이미 끝나 있다)
//   몰아 보내기(n ≥ 2)의 셈은 volley.js — 여기서는 저장값만 맡는다
//       n = 내 부대 수(1 이면 상대마다 한 부대) / pre = 메인 전에 닿게 할 부대 수(null 이면 처음 값 — fuelPre) / step = 누르는 간격(초) / own = 부대마다 따로 적은 행군 [{off, on}] / main = 메인으로 고른 상대(fuelWho)
//       shift = 시작을 손으로 옮긴 초 / stop = 「시작 취소」를 누른 때(그보다 앞선 시작으로는 저절로 다시 서지 않는다)
//       vols = 시작한 것 [{ids, at, shift, u:[{no, leave, land}]}] — 시작하면 시각을 못 박아서 그 뒤에 무엇을 고쳐도 안 움직인다

const FUEL_SLACK = 1, FUEL_LEAD = 10, FUEL_SLACK_MAX = 60, FUEL_LEAD_MAX = 120, FUEL_FOES = 12, FUEL_UNITS = 5, FUEL_STEP = 1, FUEL_STEP_MIN = .3, FUEL_STEP_MAX = 10;
const FUEL_SAME = 10;                              // 주유에서 누르고 이만큼 안에 카랠에서도 누르면 같은 집결이다(초)
const FUEL_DUE = 3;                                // 출발 시각이 지나고 이만큼은 「지금!」이다(초)
const newFuel = () => ({ off: null, on: null, spot: null, pets: false, slack: FUEL_SLACK, lead: FUEL_LEAD, foes: [], runs: [], aim: null, seq: 0,
  n: 1, pre: null, step: FUEL_STEP, own: Array.from({ length: FUEL_UNITS }, () => ({ off: null, on: null })), main: null, shift: 0, stop: null, vols: [] });

// 「39」 · 「4:32」 → 초. 못 읽으면 null. 소수는 내 출발이 늦어지는 쪽으로 맞춘다(up = 큰 값이 늦는 쪽)
function fuelSec(v, max, up, min = 1) {
  const s = String(v == null ? "" : v).trim(), m = s.match(/^(\d{1,3})[:：](\d{2})$/);
  const n = m && +m[2] < 60 ? +m[1] * 60 + +m[2] : /^\d{1,4}(\.\d+)?$/.test(s) ? +s : NaN, r = up ? Math.ceil(n) : Math.floor(n);
  return r >= min && r <= max ? r : null;
}
// 누르는 간격 — 0.1초까지 적을 수 있다. 못 읽으면 null
function fuelStepSec(v) { const s = String(v == null ? "" : v).trim(), n = /^\d{1,2}(\.\d)?$/.test(s) ? +s : NaN; return n >= FUEL_STEP_MIN && n <= FUEL_STEP_MAX ? n : null; }
// 메인 전에 닿게 할 부대 수. 안 골랐으면 절반(홀수면 한 부대 더 앞에) — 처음 값은 여기뿐이다. 메인 앞뒤로 적어도 하나씩은 둔다
const fuelPre = fu => Math.max(1, Math.min(fu.n - 1, fu.pre ?? Math.ceil(fu.n / 2)));
const fuelSpots = () => SVS_TBL.off.flatMap((row, r) => row.map((off, k) => ({ id: `${r + 1}-${k}`, ring: r + 1, k, mid: k === row.length - 1, off, on: SVS_TBL.on[r][k] })));
const fuelKey = r => r.id + "@" + r.t0;
const fuelWho = r => r.foe || r.id;                // 메인 지정은 집결이 아니라 상대에 건다 — 취소하고 다시 걸어도 메인이다

function fuelClean(d) {
  const fu = newFuel(), t = v => typeof v === "number" && Number.isFinite(v);
  if (!d || typeof d !== "object") return fu;
  for (const k of ["off", "on"]) fu[k] = t(d[k]) ? fuelSec(d[k], SVS_MARCH_MAX, false) : null;
  fu.spot = fuelSpots().some(s => s.id === d.spot) ? d.spot : null;
  fu.pets = d.pets === true;
  fu.slack = (t(d.slack) ? fuelSec(d.slack, FUEL_SLACK_MAX, true, 0) : null) ?? FUEL_SLACK;
  fu.lead = (t(d.lead) ? fuelSec(d.lead, FUEL_LEAD_MAX, true) : null) ?? FUEL_LEAD;
  const seen = new Set(), list = a => Array.isArray(a) ? a.filter(x => x && typeof x === "object") : [], used = (id, p) => typeof id !== "string" || !new RegExp(`^${p}\\d{1,9}$`).test(id) || seen.has(id) || !seen.add(id);
  for (const f of list(d.foes)) { const march = fuelSec(f.march, SVS_MARCH_MAX, true), name = svsText(f.name, SVS_NAME_MAX); if (march && name && fu.foes.length < FUEL_FOES && !used(f.id, "m")) fu.foes.push({ id: f.id, name, march }); }
  for (const r of list(d.runs)) {
    const march = fuelSec(r.march, SVS_MARCH_MAX, true);
    if (!march || !t(r.at) || !t(r.land) || used(r.id, "f")) continue;
    const src = typeof r.src === "string" && t(r.srcLand) ? r.src : null;
    fu.runs.push({ id: r.id, foe: typeof r.foe === "string" ? r.foe : null, name: svsText(r.name, SVS_NAME_MAX), march, mv: fuelSec(r.mv, SVS_MARCH_MAX, true), fix: r.fix === true, at: r.at, land: r.land, src, srcLand: src ? r.srcLand : null, sent: t(r.sent) ? r.sent : null, gone: r.gone === true });
  }
  fu.aim = fu.runs.some(r => r.id === d.aim) ? d.aim : null;
  if (Number.isInteger(d.n) && d.n >= 1 && d.n <= FUEL_UNITS) fu.n = d.n;
  if (Number.isInteger(d.pre) && d.pre >= 1 && d.pre < FUEL_UNITS) fu.pre = fu.n > 1 ? Math.min(d.pre, fu.n - 1) : d.pre;
  fu.step = (t(d.step) ? fuelStepSec(d.step) : null) ?? FUEL_STEP;
  for (const [k, o] of list(d.own).slice(0, FUEL_UNITS).entries()) for (const p of ["off", "on"]) fu.own[k][p] = t(o[p]) ? fuelSec(o[p], SVS_MARCH_MAX, false) : null;
  fu.main = typeof d.main === "string" && /^[a-z]\w{0,15}$/.test(d.main) ? d.main : null;
  fu.shift = Number.isInteger(d.shift) && Math.abs(d.shift) <= SVS_MARCH_MAX ? d.shift : 0;
  fu.stop = t(d.stop) ? d.stop : null;
  for (const v of list(d.vols).slice(-8)) {
    const u = list(v.u).filter(u => Number.isInteger(u.no) && u.no >= 1 && u.no <= FUEL_UNITS && t(u.leave) && t(u.land)).map(u => ({ no: u.no, leave: u.leave, land: u.land })), ids = Array.isArray(v.ids) ? v.ids.filter(x => typeof x === "string") : [];
    if (t(v.at) && u.length && ids.length) fu.vols.push({ ids, at: v.at, shift: Number.isInteger(v.shift) && Math.abs(v.shift) <= SVS_MARCH_MAX ? v.shift : 0, u });
  }
  for (const id of seen) fu.seq = Math.max(fu.seq, +id.slice(1));
  return fu;
}

// ── 내 행군 ──
// 직접 적은 값이 먼저, 없으면 고른 자리의 표
function fuelMarch(fu, pets = fu.pets) {
  const own = pets ? fu.on : fu.off, s = own == null && fuelSpots().find(s => s.id === fu.spot);
  return own != null ? own : s ? (pets ? s.on : s.off) : null;
}

// ── 상대 ──
const fuelFoes = (st, fu) => foesOf(st).map(c => ({ id: c.id, name: svsNm(c), march: svsMarch(st, c) })).concat(fu.foes);
// 상대를 적는다. 같은 이름이면 행군을 고치고 세고 있는 집결도 같이 고친다 → 적힌 상대 · 못 적으면 {err}
function fuelAdd(fu, name, march) {
  const nm = svsText(name, SVS_NAME_MAX), m = fuelSec(march, SVS_MARCH_MAX, true), old = fu.foes.find(f => f.name === nm);
  if (!nm) return { err: "상대 이름을 적으세요" };
  if (!m) return { err: "행군 시간을 초로 적으세요 (1~900)" };
  if (old) { old.march = m; for (const r of fu.runs) if (r.foe === old.id) { if (r.mv == null) r.land += (m - r.march) * SVS_MS; r.march = m; } return { foe: old, old: true }; }
  if (fu.foes.length >= FUEL_FOES) return { err: `상대는 ${FUEL_FOES}명까지 적습니다 — 안 쓰는 상대를 지우세요` };
  const foe = { id: "m" + ++fu.seq, name: nm, march: m };
  fu.foes.push(foe);
  return { foe };
}
// 세고 있는 상대는 안 지운다 — 버튼이 없어지면 고르거나 취소할 길이 없다
const fuelDel = (fu, id, now) => { if (fuelOn(fu, id, now)) return false; fu.foes = fu.foes.filter(f => f.id !== id); if (fu.main === id) fu.main = null; return true; };

// ── 집결 ──
const fuelShown = (fu, now) => fu.runs.filter(r => !r.gone && now < r.land + SVS_KEEP * SVS_MS);
const fuelOn = (fu, foe, now) => fuelShown(fu, now).find(r => r.foe === foe && now < r.land) || null;
const fuelRun = (foe, t0, more) => ({ foe: foe.id, name: foe.name, march: foe.march, mv: null, fix: false, at: t0, land: t0 + (SVS_GATHER + foe.march) * SVS_MS, src: null, srcLand: null, sent: null, gone: false, ...more });
const fuelPut = (fu, r) => { fu.runs.push({ id: "f" + ++fu.seq, ...r }); return fu.runs[fu.runs.length - 1]; };
function fuelTap(st, fu, id, now) {
  const foe = fuelFoes(st, fu).find(f => f.id === id);
  return foe && !fuelOn(fu, id, now) ? fuelPut(fu, fuelRun(foe, now)) : null;
}
// 게임에 보이는 남은 시간으로 맞춘다. how: g 집결이 끝날 때까지 · m 캐슬에 도착할 때까지
function fuelSync(fu, id, how, left, now) {
  const r = fu.runs.find(r => r.id === id), sec = fuelSec(left, how === "g" ? SVS_GATHER : SVS_MARCH_MAX, true, 0);
  if (!r) return { err: "맞출 집결이 없습니다" };
  if (sec == null) return { err: how === "g" && fuelSec(left, SVS_MARCH_MAX, true) ? "집결 시간은 5:00 까지입니다 — 행군 중이면 「행군 중」을 누르세요" : "4:32 나 272 처럼 적으세요" };
  r.mv = how === "m" ? sec || null : null;
  r.fix = true;
  r.land = now + (sec + (how === "g" ? r.march : 0)) * SVS_MS;
  return { run: r, sec };
}
const fuelPhase = (r, now) => now < r.land - Math.max(r.march, r.mv || 0) * SVS_MS ? "gather" : now < r.land ? "march" : "landed";

// 카랠에서 누른 상대를 가져오고, 카랠에서 취소한 상대를 지운다. 바뀌었으면 true.
// tell = 눌러 둔 것과 카랠이 어긋났을 때 어느 쪽을 쓰는지 알리는 함수
// 카랠 쪽 집결은 도착하고 30초 뒤 저절로 사라지므로(sweep), 그 전에 없어진 것만 취소다
function fuelMirror(st, fu, now, tell = () => {}) {
  const live = new Map(st.rallies.filter(r => r.side === "en").map(r => [fuelKey(r), r])), n = fu.runs.length;
  fu.runs = fu.runs.filter(r => !r.src || live.has(r.src) || now >= r.srcLand + SVS_KEEP * SVS_MS);
  let ch = fu.runs.length < n;
  for (const [key, r] of live) {
    if (fu.runs.some(x => x.src === key)) continue;
    const mine = r.city && fuelOn(fu, r.city, now), link = { src: key, srcLand: svsLand(r) };
    if (mine && !mine.src) {
      const same = r.t0 - mine.at <= FUEL_SAME * SVS_MS;
      if (same || mine.fix) {                      // 방금 누른 상대 · 맞춰 둔 상대 — 있던 시각을 그대로 쓴다
        Object.assign(mine, link); ch = true;
        if (!same) tell(`${mine.name || "상대"} — 주유는 맞춘 시간 그대로. 새 집결이면 취소 후 다시`);
        continue;
      }
      fu.runs = fu.runs.filter(x => x !== mine);   // 한참 전에 누르고 안 맞춘 것이면 상대가 새로 건 것이다
      tell(`${mine.name || "상대"} — 주유도 지금 건 집결로 다시 셉니다`);
    }
    fuelPut(fu, fuelRun({ id: r.city, name: svsRallyNm(r), march: r.march }, r.t0, link));
    ch = true;
  }
  return ch;
}
// 취소. 카랠에서 온 집결이면 카랠에서도 지운다(콜도 카랠의 ↶ 와 똑같이 정리된다) → {run, both}
function fuelCancel(st, ui, fu, id, now) {
  const run = fu.runs.find(r => r.id === id);
  if (!run) return null;
  const r = run.src && st.rallies.find(r => r.side === "en" && fuelKey(r) === run.src), both = !!r && svsPhase(r, now) !== "landed" && cancelFoe(st, ui, r.id, now);
  if (r && !both) run.gone = true; else fu.runs = fu.runs.filter(x => x !== run);
  return { run, both };
}
// 새 배치를 넣으면 옛 도시 번호가 다른 상대를 가리킨다 — 배치의 상대로 세던 것은 지운다(직접 적은 상대는 계속 센다)
const fuelOfPlan = fu => fu.runs.filter(r => r.src || (r.foe && r.foe[0] === "c"));
const fuelUnplan = fu => { const out = fuelOfPlan(fu); fu.runs = fu.runs.filter(r => !out.includes(r)); if (fu.main && fu.main[0] === "c") fu.main = null; };
function fuelSweep(fu, now) {
  const n = fu.runs.length, on = fu.n > 1 || fu.vols.length ? new Set(volleyRuns(fu, now)) : null;   // 몰아 보내기는 이어지는 집결이 다 지나갈 때까지 둔다
  fu.runs = fu.runs.filter(r => (on && on.has(r)) || now < Math.max(r.land, r.srcLand || 0) + SVS_KEEP * SVS_MS);
  return fu.runs.length < n;
}

// ── 내 출발 ──
// 출발이 빠른 순서. wait = 출발까지 남은 초 · diff = 상대 도착 뒤 몇 초에 내가 닿나(보냈으면 보낸 그 부대, 아니면 지금 출발할 때)
// state: none 내 행군을 모름 · wait · soon 곧 · now 지금 · late 지남 · sent 보냄
function fuelRows(fu, now) {
  const my = fuelMarch(fu);
  return fuelShown(fu, now).map(r => {
    const leave = my == null ? null : r.land + (fu.slack - my) * SVS_MS, wait = my == null ? null : (leave - now) / SVS_MS;
    const diff = r.sent != null ? (r.sent - r.land) / SVS_MS : my == null ? null : (now + my * SVS_MS - r.land) / SVS_MS;
    const state = r.sent != null ? "sent" : my == null ? "none" : wait <= -FUEL_DUE ? "late" : wait <= 0 ? "now" : wait <= fu.lead ? "soon" : "wait";
    return { id: r.id, run: r, left: (r.land - now) / SVS_MS, leave, wait, diff, state };
  }).sort((a, b) => (a.state === "sent") - (b.state === "sent") || a.run.land - b.run.land || a.run.at - b.run.at);
}
// 크게 보일 하나 — 지금 나갈 것 · 곧 나갈 것 · 이미 늦은 것(가장 최근) · 그다음 차례
function fuelHero(rows) {
  const of = s => rows.filter(x => x.state === s);
  return of("now").pop() || of("soon")[0] || of("late").pop() || of("wait")[0] || of("none")[0] || null;
}
// 시간 맞추기 · 취소의 대상 — 고른 것 · 안 골랐으면 마지막에 누른 것
function fuelTarget(fu, now) {
  const all = fuelShown(fu, now);
  return all.find(r => r.id === fu.aim) || all.filter(r => now < r.land).reduce((a, b) => a && a.at > b.at ? a : b, null);
}
const fuelKeepAim = (fu, now) => { if (fu.aim && !fuelShown(fu, now).some(r => r.id === fu.aim)) fu.aim = null; };

// 차이를 글로. 먼저 닿으면 목적이 깨지므로 0.1초라도 「먼저」라고 적는다
function fuelDiff(d) { const n = Math.round(d); return d < 0 ? `상대보다 ${Math.ceil(-d)}초 먼저 도착` : n ? `상대 도착 ${n}초 뒤 도착` : "상대와 같은 순간 도착"; }

// 알림 — ready 준비(lead 초 전) · go 출발. 시각이 아니라 남은 초로 정한다: 펫을 바꾸거나 시간을 맞춰 차례가 확 당겨져도 빠뜨리지 않는다.
// rang = {집결: 이미 울린 것}. 차례가 다시 멀어지면 처음부터 다시 울린다
function fuelCue(fu, rang, now) {
  const rows = fuelRows(fu, now), out = [];
  for (const k of Object.keys(rang)) if (!rows.some(x => x.id === k)) delete rang[k];
  for (const x of rows) {
    if (x.state === "soon" && !rang[x.id]) { rang[x.id] = "ready"; out.push("ready"); }
    else if (x.state === "now" && rang[x.id] !== "go") { rang[x.id] = "go"; out.push("go"); }
    else if (x.state === "soon" && rang[x.id] === "go") rang[x.id] = "ready";
    else if (x.state === "wait" || x.state === "none") delete rang[x.id];
  }
  return out.includes("go") ? "go" : out[0] || null;
}
