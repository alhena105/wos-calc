// 확장의 주유 — 연속 집결을 몰아 보내기로 막기. 시작 시각 · 메인 앞 틈 · 누르는 간격 · 지금 시작 · 저절로 넘어가기 · 소리 · 저장.
// 기대값은 전부 손으로 셌다(첫 타격이 352초에 닿고 내 행군은 40초 · 여유 1초). 이름과 숫자는 지어낸 것이다.
//   node test/ext-volley.mjs
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {openHelper} from "./ext-dom.mjs";
const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension"), read = f => readFileSync(join(X, f), "utf8");
let pass = 0; const fails = [];
const ok = (c, name, got) => { if (c) pass++; else { fails.push(name); console.log("❌ " + name + (got === undefined ? "" : " — " + JSON.stringify(got))); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);
const ctx = vm.createContext({console});
vm.runInContext(["shim.js", "calc/svs-data.js", "calc/svs-engine.js", "calc/svs-order.js", "plan.js", "rally.js", "fuel.js", "volley.js"].map(read).join("\n") + "\nglobalThis.E={newFuel,fuelClean,fuelRows,fuelTap,fuelSync,fuelCancel,fuelStepSec,fuelUnplan,fuelDel,volleyPlan,volleyGo,volleyUndo,volleyTick,fuelSweep,volleySweep,volleyReady,volleySay,volleyPos,makeState,tapFoe};", ctx);
const E = ctx.E, T = Date.UTC(2026, 0, 1, 12, 0, 0), at = s => T + s * 1000, J = o => JSON.parse(JSON.stringify(o)), sec = t => Math.round((t - T) / 100) / 10;
const NAME = ["가", "나", "다", "라", "마", "바"];
const run = (i, land) => ({id: "f" + (i + 1), foe: "m" + (i + 1), name: NAME[i], march: 52, mv: null, fix: false, at: at(0), land: at(land), src: null, srcLand: null, sent: null, gone: false});
// lands = 상대마다 첫 타격(352초)에서 몇 초 뒤에 닿나
const fuel = (lands, n, more = {}) => Object.assign(E.newFuel(), {off: 40, on: 32, n, foes: NAME.map((name, i) => ({id: "m" + (i + 1), name, march: 52})), runs: lands.map((d, i) => run(i, 352 + d)), seq: 6}, more);
const plan = (fu, s = 0) => E.volleyPlan(fu, at(s)), lands = p => p.units.map(u => Math.round((sec(u.land) - 352) * 10) / 10);   // 내 부대가 첫 타격에서 몇 초 뒤에 닿나

// ── 시작 시각 ──
// 상대 셋~다섯이 1 · 2 · 3 · 10초 간격으로 오고 마지막이 메인. 표 = 부대 1~5개일 때 1번 부대의 도착(첫 타격 기준) — 2번부터는 1초씩 뒤다
//   1초 간격: 앞 틈이 1초라 여유 1초를 지킬 수 없다 → 한가운데(0.5초 뒤)를 겨누고 「좁음」
//   예) 상대 3 · 10초 간격: 타격 0 · 10 · 20, 앞 틈 10~20. 5부대는 그냥 가면 1~5초라 하나도 안 든다 → 마지막이 11초가 되게 7초부터
const TABLE = {"3/1": [1.5, 1.5, 1.5, 1.5, 1.5], "4/1": [2.5, 1.5, 1.5, 1.5, 1.5], "5/1": [3.5, 2.5, 1.5, 1.5, 1.5], "3/2": [3, 2, 1, 1, 1], "4/2": [5, 4, 3, 2, 1], "5/2": [7, 6, 5, 4, 3],
  "3/3": [4, 3, 2, 1, 1], "4/3": [7, 6, 5, 4, 3], "5/3": [10, 9, 8, 7, 6], "3/10": [11, 10, 9, 8, 7], "4/10": [21, 20, 19, 18, 17], "5/10": [31, 30, 29, 28, 27]};
// 메인 전에 닿는 부대 수 · 그중 메인 바로 앞 틈에 드는 수
const BEFORE = {"3/1": [1, 1, 1, 1, 1], "4/1": [1, 2, 2, 2, 2], "5/1": [1, 2, 3, 3, 3], "3/2": [1, 2, 3, 3, 3]}, GAP = {"3/3": [1, 1, 1, 1, 2]};
for (const k in TABLE) { const [c, g] = k.split("/").map(Number), ps = [1, 2, 3, 4, 5].map(n => plan(fuel(Array.from({length: c}, (_, i) => i * g), n)));
  eq(ps.map(p => lands(p)[0]), TABLE[k], `상대 ${c} · ${g}초 간격 — 부대 1~5의 시작`); eq(ps.map(p => p.before), BEFORE[k] || [1, 2, 3, 4, 5], `상대 ${c} · ${g}초 간격 — 메인 전에 닿는 부대`); eq(ps.map(p => p.gap), GAP[k] || [1, 1, 1, 1, 1], `상대 ${c} · ${g}초 간격 — 메인 바로 앞 틈에 드는 부대`);
  eq(ps.map(p => [p.tight, p.early, p.m, p.guess]), Array(5).fill([g === 1, 0, c - 1, true]), `상대 ${c} · ${g}초 간격 — 좁음 표시 · 첫 타격보다 먼저 닿지 않는다 · 마지막이 추정 메인`);
  ok(ps.every((p, n) => lands(p).every((t, i, a) => i === 0 || Math.round((t - a[i - 1]) * 10) === 10) && p.units.length === n + 1 && p.units.every(u => u.land - u.leave === 40000)), `상대 ${c} · ${g}초 간격 — 1초마다 하나씩 · 도착 = 출발 + 행군`); }
// 상대 하나 — 0.5.0 과 같은 시각
{ for (const n of [1, 2, 5]) { const fu = fuel([0], n), p = plan(fu); eq([sec(p.start), sec(E.fuelRows(fu, at(0))[0].leave), lands(p)], [313, 313, [1, 2, 3, 4, 5].slice(0, n)], `상대 하나 · ${n}부대 — 첫 출발은 0.5.0 과 같은 313초, 나머지는 이어서`); }
  const fu = fuel([0], 3, {pets: true, slack: 3}); eq([sec(plan(fu).start), sec(E.fuelRows(fu, at(0))[0].leave)], [323, 323], "펫 있음 32초 · 여유 3초 — 355−32"); }
// 누르는 간격
{ const s = (step, n, gaps) => { const p = plan(fuel(gaps, n, {step})); return [lands(p), p.before, p.gap, p.tight]; };
  eq(s(2, 3, [0, 10, 20]), [[7, 9, 11], 3, 1, false], "간격 2초 — 마지막이 11초에"); eq(s(1.5, 3, [0, 3, 6]), [[1, 2.5, 4], 3, 1, false], "간격 1.5초 — 1 · 2.5 · 4 라 안 늦춘다"); eq(s(3, 5, [0, 10, 12]), [[2, 5, 8, 11, 14], 4, 1, true], "간격 3초 · 앞 틈 2초(10~12) — 1초만 늦춰 4번이 든다. 간격보다 좁아 「좁음」"); eq(s(3, 2, [0, 4]), [[1, 4], 1, 1, false], "간격 3초 · 상대 둘");
  eq(["1", "1.5", "0.3", "0.2", "11", "", "x", "1.25"].map(E.fuelStepSec), [1, 1.5, .3, null, null, null, null, null], "간격 읽기 — 0.3~10초 · 소수 한 자리"); }
// 메인 지정
{ const fu = fuel([0, 10, 20, 30], 3); fu.main = "m2"; let p = plan(fu); eq([p.m, p.guess, lands(p), p.before, p.gap], [1, false, [1, 2, 3], 3, 3], "둘째를 메인으로 — 첫 타격 직후부터 셋 다 메인 전"); fu.main = "m1"; p = plan(fu); eq([p.m, lands(p), p.before, E.volleySay(p)], [0, [1, 2, 3], 0, {text: "메인 1초 뒤부터 3부대", warn: false}], "맨 앞이 메인이면 그 뒤로"); fu.main = "m6"; p = plan(fu); eq([p.m, p.guess], [3, true], "고른 상대가 아직 안 걸었으면 마지막을 추정");
  eq(E.volleySay(plan(fu)).text, "메인(추정) 전 3부대", "추정이라고 적는다"); fu.main = "m3"; eq(E.volleySay(plan(fu)).text, "메인 전 3부대", "고르면 추정이 아니다"); E.fuelDel(fu, "m3", at(1)); eq(fu.main, "m3", "세고 있는 상대는 못 지우니 지정도 그대로"); fu.main = "m6"; E.fuelDel(fu, "m6", at(1)); eq(fu.main, null, "지운 상대의 지정은 푼다"); }
// 같은 초 · 좁은 틈
{ let p = plan(fuel([0, .4, 10, 10.9], 2)); eq([p.hits.length, p.hits.map(h => h.runs.length), p.m, lands(p)], [2, [2, 2], 1, [1.4, 2.4]], "같은 초에 닿는 상대는 한 번의 타격 — 늦은 쪽(0.4)을 지나서"); p = plan(fuel([0, 0, 0], 3)); eq([p.hits.length, p.tight, lands(p)], [1, false, [1, 2, 3]], "셋이 같은 순간이면 상대 하나와 같다"); p = plan(fuel([0, 5, 6], 3)); eq([p.tight, lands(p), E.volleySay(p)], [true, [3.5, 4.5, 5.5], {text: "메인(추정) 전 3부대 · 메인 앞 틈 좁음(1초)", warn: true}], "앞 틈이 1초 — 가장 가까운 안을 보이고 좁다고 적는다"); eq(plan(fuel([0, 5, 7], 3)).tight, false, "2초면 앞뒤 1초씩 남는다"); }
// 부대마다 다른 행군
{ const fu = fuel([0, 10], 3); fu.own[1].off = 30; fu.own[2].off = 60; let p = plan(fu); eq([p.units.map(u => sec(u.leave)), lands(p), p.early, p.before], [[313, 314, 315], [1, -8, 23], 1, 2], "2번 30초 · 3번 60초 — 누르는 순서는 그대로, 도착은 2 · 1 · 3번"); ok(/첫 타격보다 먼저 1부대/.test(E.volleySay(p).text), "첫 타격보다 먼저 닿는 부대를 알린다", E.volleySay(p)); fu.pets = true; eq(lands(plan(fu)), [1, 2, 3], "펫을 바꾸면 그 상태로 적은 값만 — 안 적었으니 32초"); fu.off = null; fu.pets = false; eq(plan(fu).state, "none", "하나라도 행군을 모르면 지어내지 않는다"); eq([E.volleyGo(fu, at(1), at(1)), E.volleyTick(fu, at(1))], [null, null], "모르면 시작도 없다"); }
// 멀리 떨어진 집결은 따로
{ const fu = fuel([0, 5, 10, 200], 3); let p = plan(fu); eq([p.chain, p.m, lands(p)], [[0, 1, 2], 2, [4, 5, 6]], "190초 뒤의 상대는 다음 연속 집결 — 지금 것의 메인은 셋째"); E.volleyTick(fu, at(312 + 4)); p = plan(fu, 318); eq(p.state, "press", "누르는 중"); eq([plan(fu, 330).state, plan(fu, 330).chain], ["done", [0, 1, 2]], "메인이 올 때까지는 보낸 것을 — 늦게 시작했으면 지금 시작, 잘못이면 취소할 수 있게"); p = plan(fu, 363); eq([p.chain, p.state, sec(p.start)], [[3], "wait", 513], "메인이 지나면 다음 상대의 시작을 센다 — 352+200+1−40"); eq(p.flow.length, 6, "앞서 보낸 셋도 흐름에 남는다"); eq(plan(fuel([0, 60, 120], 2)).chain.length, 3, "60초까지는 이어진 것"); eq(plan(fuel([0, 61], 2)).chain.length, 1, "61초면 따로"); }

// ── 진행 ──
{ const fu = fuel([0, 10, 20], 3), st = s => plan(fu, s).state; // 마지막이 11초 → 1번 9초 → 출발 321
  eq([300, 310.9, 311, 320.9].map(st), ["wait", "wait", "soon", "soon"], "10초 전부터 곧"); eq(E.volleyTick(fu, at(320.9)), null, "때가 안 됐으면 시작하지 않는다"); const v = E.volleyTick(fu, at(321.1)); eq([sec(v.at), v.u.map(u => [u.no, sec(u.leave), sec(u.land)]), v.ids], [321, [[1, 321, 361], [2, 322, 362], [3, 323, 363]], ["f1", "f2", "f3"]], "시작 시각이 되면 저절로 못 박는다");
  eq([321.1, 321.9, 322, 323, 324.4, 324.5].map(s => [plan(fu, s).state, plan(fu, s).cur]), [["press", 1], ["press", 1], ["press", 2], ["press", 3], ["press", 3], ["done", 3]], "1 → 2 → 3 저절로 넘어간다"); eq(E.volleyTick(fu, at(321.2)), null, "두 번 시작하지 않는다");
  // 출발한 뒤에 바뀌는 것들
  fu.pets = true; fu.n = 5; fu.step = 3; eq(lands(plan(fu, 330)), [9, 10, 11], "출발한 부대는 펫 · 부대 수 · 간격을 고쳐도 그대로"); fu.runs[1].land = at(364); let p = plan(fu, 330); eq([lands(p), p.before, p.gap, E.volleySay(p).text], [[9, 10, 11], 3, 0, "메인(추정) 전 3부대 · 메인 바로 앞은 빔"], "시간을 고쳐 틈을 벗어나면 그대로 알린다"); fu.runs.push({...run(3, 355), at: at(330)}); eq([plan(fu, 331).state, plan(fu, 331).hits.length], ["done", 4], "새 상대가 끼어들어도 출발한 것은 그대로"); fu.runs = fu.runs.filter(r => r.id !== "f3"); eq(plan(fu, 331).state, "done", "하나가 취소돼도 그대로"); }
// 시작 전에 바뀌면 다시 센다
{ const fu = fuel([0, 10], 2); eq(sec(plan(fu).start), 313, "둘이면 첫 타격 직후부터"); fu.runs.push(run(2, 372)); eq(lands(plan(fu)), [10, 11], "셋째가 걸리면 늦춘다"); fu.runs[2].land = at(382); eq(lands(plan(fu)), [10, 11], "메인이 늦어져도 앞 틈은 그대로"); fu.runs[1].land = at(365); eq(lands(plan(fu)), [13, 14], "앞 타격이 밀리면 따라간다"); fu.runs.splice(1, 1); eq(lands(plan(fu)), [1, 2], "앞 타격이 취소되면 다시 첫 타격 직후");
  const fu2 = fuel([0], 2); E.fuelSync(fu2, "f1", "g", "3:20", at(110)); eq(sec(plan(fu2, 110).start), 323, "남은 시간으로 맞추면 — 110+200+52+1−40"); }
// 손으로 옮기기 · 지금 시작 · 시작 취소
{ const fu = fuel([0, 10, 20], 3); fu.shift = -2; eq([sec(plan(fu).start), lands(plan(fu)), plan(fu).gap], [319, [7, 8, 9], 0], "2초 앞당기면 앞 틈이 빈다"); fu.shift = 3; eq(lands(plan(fu)), [12, 13, 14], "3초 늦추면"); const v = E.volleyTick(fu, at(324)); eq([sec(v.at), fu.shift], [324, 0], "옮긴 시각에 시작하고 옮긴 초는 지운다"); }
{ const fu = fuel([0, 10, 20], 3); eq(E.volleyTick(fu, at(323.5)), null, "2초 넘게 지났으면 저절로 시작하지 않는다"); let p = plan(fu, 325); eq([p.state, p.wait, lands(p), p.before, p.gap], ["late", -4, [13, 14, 15], 3, 3], "늦었으면 지금 시작할 때의 도착 — 325+40−352"); p = plan(fu, 331); eq([lands(p), p.before, E.volleySay(p).text], [[19, 20, 21], 1, "메인(추정) 전 1부대"], "더 늦으면 하나만"); eq(E.volleySay(plan(fu, 340)), {text: "모두 메인(추정)보다 늦음", warn: true}, "모두 늦으면 분명히");
  E.volleyGo(fu, at(326), at(326)); eq([plan(fu, 326.5).state, lands(plan(fu, 340))], ["press", [14, 15, 16]], "지금 시작 — 거기서 못 박는다"); E.volleyGo(fu, at(327), at(327)); eq([fu.vols.length, lands(plan(fu, 340))], [1, [15, 16, 17]], "누르는 중에 다시 누르면 그때부터 다시"); E.volleyUndo(fu, String(at(327)), at(328)); eq([fu.vols.length, plan(fu, 328).state], [0, "late"], "시작 취소"); }
{ const fu = fuel([0, 10, 20], 3); E.volleyTick(fu, at(321)); E.volleyUndo(fu, String(at(321)), at(321.4)); eq(E.volleyTick(fu, at(321.5)), null, "취소한 시작은 저절로 다시 서지 않는다"); fu.runs[1].land = at(363); ok(E.volleyTick(fu, at(322)), "상대 시간이 바뀌면 새 시작으로 다시 센다"); }
{ const fu = fuel([0, 10, 20], 3); E.volleyTick(fu, at(321)); eq([E.volleySweep(fu, at(380)), fu.vols.length], [false, 1], "상대가 남아 있으면 안 치운다"); fu.runs = []; fu.shift = 4; eq([E.volleySweep(fu, at(403)), fu.vols.length, fu.shift], [true, 0, 0], "다 지나가면 처음으로"); eq(E.volleyPlan(fu, at(403)), null, "상대가 없으면 없다"); }
// 옮겨 시작한 것을 취소 — 옮긴 초까지 되돌리고, 지난 시작으로 다시 서지 않는다
for (const [d, go, un] of [[1, 322, 322.5], [-2, 319, 319.5]]) { const fu = fuel([0, 10, 20], 3, {shift: d}); E.volleyTick(fu, at(go)); E.volleyUndo(fu, String(at(go)), at(un)); const again = []; for (let i = un * 10; i < 3400; i++) if (E.volleyTick(fu, at(i / 10))) again.push(i); eq([fu.shift, again], [d, []], `${d}초 옮겨 시작하고 취소`); }
{ const fu = fuel([0, 10, 20], 3); E.volleyTick(fu, at(321)); E.volleyGo(fu, at(321.8), at(321.8)); E.volleyUndo(fu, String(at(321.8)), at(322.2)); eq(E.volleyTick(fu, at(322.3)), null, "지금 시작을 취소해도 지난 시작으로 다시 서지 않는다"); }
{ const fu = fuel([0, 10, 20], 3); E.volleyGo(fu, at(295), at(295)); E.volleyUndo(fu, String(at(295)), at(296)); ok(E.volleyTick(fu, at(321)), "한참 먼저 잘못 누른 것을 취소하면 제때 저절로 시작한다"); }
// 시작한 뒤에 걸린 상대 — 따로 센다
{ const fu = fuel([0, 100], 2); eq(sec(E.volleyTick(fu, at(313)).at), 313, "첫 묶음 시작"); fu.runs.push({...run(2, 402), at: at(321)}); const p = plan(fu, 340); eq([p.chain, p.state, sec(p.start)], [[1, 2], "wait", 363], "352 를 보낸 뒤 402 가 끼어 452 까지 이어져도 남은 둘의 시작을 센다 — 402+1−40"); eq(p.flow.length, 4, "앞서 보낸 둘도 흐름에"); }
{ const fu = fuel([0], 2, {off: 20}); E.volleyTick(fu, at(333)); fu.runs.push({...run(1, 407), at: at(340)}); eq([353, 383].map(s => [plan(fu, s).state, sec(plan(fu, s).start)]), [["wait", 388], ["soon", 388]], "55초 뒤의 상대도 앞 상대가 지나면 바로 센다 — 407+1−20"); }
{ const fu = fuel([0, 10], 3); E.volleyTick(fu, at(313)); fu.runs.push({...run(2, 365), at: at(330)}); eq([plan(fu, 331).state, plan(fu, 331).m], ["done", 1], "이미 늦은 상대가 뒤늦게 걸려도 보낸 것의 결과를 가리지 않는다"); }
{ const fu = fuel([0, 10, 20], 2); E.volleyTick(fu, at(322)); fu.runs[2].land = at(452); const p = plan(fu, 375), q = plan(fu, 400); eq([p.hits.length, p.chain, sec(p.start), q.hits.length, q.chain, q.state, sec(q.start), !!E.volleyTick(fu, at(413))], [3, [2], 413, 1, [0], "wait", 413, true], "보낸 뒤 메인이 100초 밀리면 그 상대의 시작을 새로 센다 — 452+1−40. 앞의 두 타격은 30초 뒤 사라져 번호만 당겨진다"); }
{ const fu = fuel([0, 50, 100, 150], 3); fu.main = "m1"; const p = plan(fu, 385); eq([p.m, p.guess, p.state, sec(p.start), lands(p)], [3, true, "wait", 411, [99, 100, 101]], "★ 메인이 시작 전에 지나갔으면 남은 것으로 — 마지막이 453에 닿게"); }
{ const fu = fuel([0, 50], 3); E.volleyTick(fu, at(313)); fu.n = 1; E.fuelSweep(fu, at(384)); fu.n = 3; eq([fu.runs.length, plan(fu, 385).early], [2, 0], "한 부대로 바꿨다 돌아와도 앞 타격을 잃지 않는다"); }
// 앞 타격이 지나가고 30초 뒤에도 — 이어지는 집결이 남아 있으면 셈이 그대로다
{ const fu = fuel([0, 50], 2); E.volleyTick(fu, at(313)); const say = s => { E.fuelSweep(fu, at(s)); E.volleySweep(fu, at(s)); return [fu.runs.length, E.volleySay(plan(fu, s)).text]; }; eq([380, 383, 401].map(say), Array(3).fill([2, "메인(추정) 전 2부대"]), "첫 타격이 사라진 뒤에도 「메인 전 2부대」"); E.fuelSweep(fu, at(432)); eq(fu.runs.length, 0, "다 지나가면 치운다"); }
// 놓친 묶음이 다음 묶음의 시작을 가리지 않는다
{ const fu = fuel([0, 70], 2, {off: 80}); eq([275, 314, 343].map(s => [plan(fu, s).state, plan(fu, s).chain[0], sec(plan(fu, s).start)]), [["late", 0, 273], ["wait", 1, 343], ["late", 1, 343]], "행군 80초 — 첫 시작 273을 놓쳐도 343이 30초 안으로 오면 그것을"); ok(E.volleyTick(fu, at(343)), "제때 시작한다"); }
{ const p = plan(fuel([0, 10, 20], 3, {slack: 0})); eq([lands(p), p.gap, E.volleySay(p).text], [[8, 9, 10], 1, "메인(추정) 전 3부대"], "여유 0초 — 앞 타격과 같은 순간도 사용자가 고른 것"); }
// 준비 알림은 한 번 — 부대마다 내지 않는다
{ const fu = fuel([0, 10, 20], 5), rang = {}, log = []; for (let i = 3000; i < 3400; i++) { if (E.volleyReady(fu, rang, at(i / 10))) log.push(["ready", i / 10]); if (E.volleyTick(fu, at(i / 10))) log.push(["start", i / 10]); } eq(log, [["ready", 309], ["start", 319]], "준비 한 번 · 시작 한 번 — 1번 7초 뒤 도착이라 359−40"); }

// ── 저장값 ──
{ const fu = fuel([0, 10, 20], 3, {step: 1.5, main: "m2", shift: -2, stop: at(5)}); fu.own[2].on = 44; E.volleyGo(fu, at(300), at(300)); eq([fu.shift, fu.vols[0].shift], [0, -2], "옮긴 초는 시작한 것에 남는다"); fu.shift = -2; eq(J(E.fuelClean(J(fu))), J(fu), "저장한 그대로 돌아온다");
  const bad = E.fuelClean({n: 9, step: "1", own: [{off: 5000}, 3, {on: 41.7}], main: "<b>", shift: 1.5, stop: "x", vols: [{at: 1}, {ids: ["f1"], at: at(1), u: [{no: 9, leave: 1, land: 2}]}, null]}); eq([bad.n, bad.step, bad.own.map(o => [o.off, o.on]), bad.main, bad.shift, bad.stop, bad.vols], [1, 1, [[null, null], [null, 41], [null, null], [null, null], [null, null]], null, 0, null, []], "깨진 저장값은 버린다"); }
// 0.5.0 이 저장한 것 — 그대로 이어지고 한 부대로 연다
const OLD = {off: 41, on: 33, spot: "2-1", pets: true, slack: 2, lead: 15, foes: [{id: "m1", name: "가", march: 52}], runs: [{...run(0, 352), sent: at(353)}], aim: "f1", seq: 1};
{ const fu = E.fuelClean(J(OLD)); for (const k in OLD) eq(J(fu[k]), OLD[k], "0.5.0 저장값 — " + k); eq([fu.n, fu.step, fu.main, fu.vols], [1, 1, null, []], "새 값은 처음 상태"); }

// ── 화면 (진짜 helper.js) ──
{
  const PLAN = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1, cities: [["c1", "en", "적 A", 55, 0, "g1"], ["c2", "en", "적 B", 52, 1, null], ["c4", "us", "우리 1", 43, 4, null]].map(([id, side, name, march, x, grp]) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp})), groups: [{id: "g1", name: "1조", ids: ["c4"]}]};
  const open = async (fu, s, more = {}) => { const w = await openHelper({fuel: J(fu), set: {sound: true, clock: 0, mode: "f"}, ...more}, at(s)); w.go(at(s)); return w; }, tap = (w, s, r, a, v) => { w.go(at(s)); const did = w.tap(r, a, v); w.go(at(s)); return did; };
  const num = (w, r, k) => { w.js(`paint(${r === "pip" ? "pip.document.body,fuelPip" : '$("fuelOut"),fuelHtml'},clockNow())`); return w.js(`NUM[${JSON.stringify(k)}]`); }, text = h => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const strip = w => text((w.html("pip").match(/<div class="strip">(.*?)<\/div>/) || [])[1] || "");
  { const w = await open(fuel([0, 10, 20], 1, {foes: fuel([], 1).foes.slice(0, 3)}), 0); ok(!/strip/.test(w.html("pip")) && w.btns("fuel", "fsent").length === 1 && num(w, "fuel", "fh") === "5:13", "한 부대면 0.5.0 화면 그대로"); ok(/한 부대면 나 뒤\(메인 앞\)/.test(text(w.html("fuel"))), "상대가 여럿이면 어느 상대 뒤가 메인 앞인지 한마디", text(w.html("fuel")));
    w.js("FUEL_DO.vn('3');saveFuel();draw()"); eq([w.saved.fuel.n, num(w, "fuel", "vh"), num(w, "pip", "vh"), num(w, "pip", "vs")], [3, "5:21", "5:21", "메인(추정) 전 3부대"], "부대 수를 고르면 저장되고 첫 출발 하나만 크게"); eq([strip(w), /<u[^>]*>2<\/u> 3/.test(w.html("pip"))], ["가 ▸ 1 ▸ 나 ▸ 2 3 ▸ 메인?", true], "작은 창의 한 줄 흐름 — 9 · 10 · 11초. 2번은 나 타격과 같은 순간이라 색이 다르다"); ok(!w.btns("pip", "fsent").length && !w.btns("pip", "vgo").length, "부대마다 누를 버튼은 없다"); }
  { const w = await open(fuel([0, 10, 20], 3), 0); eq(w.btns("fuel", "vmain").map(b => [b.text, b.pressed]), [["메인으로", "false"], ["메인으로", "false"], ["메인(추정)", "false"]], "목록에서 메인 지정"); tap(w, 1, "fuel", "vmain", "m2"); eq([w.saved.fuel.main, w.btns("fuel", "vmain").map(b => b.text), strip(w), num(w, "fuel", "vh")], ["m2", ["메인으로", "★ 메인", "메인으로"], "가 ▸ 1 2 3 ▸ 메인 ▸ 다", "5:12"], "한 번 눌러 지정 → 바로 다시 센다"); tap(w, 2, "fuel", "vmain", "m2"); eq(w.saved.fuel.main, null, "다시 누르면 푼다"); w.js("FUEL_DO.vmain('m2');saveFuel()"); const w2 = await open(w.saved.fuel, 3); eq([w2.js("fuel.main"), w2.js("fuel.n")], ["m2", 3], "다시 열어도 그대로"); }
  // 처음부터 끝까지 — 손대지 않아도 넘어간다
  { const w = await open(fuel([0, 10, 20], 3), 300); w.js("cueLog.length=0"); const big = []; for (let i = 3000; i < 3400; i++) { w.go(at(i / 10)); const h = num(w, "pip", "vh"); if (big[big.length - 1] !== h) big.push(h); }
    eq(big.slice(0, 21), [...Array.from({length: 21}, (_, i) => String(21 - i))], "첫 출발까지 세고"); eq(big.slice(21, 25), ["1번!", "2번!", "3번!", "0:48"], "1 → 2 → 3 → 메인 도착까지 — 372−324.5"); eq(w.js("cueLog"), ["ready", "start", "beat 1.0", "beat 2.0"], "준비 한 번 · 시작 · 그 뒤로 1초 박자"); eq([w.saved.fuel.vols.length, w.main.getElementById("tabF").textContent], [1, "주유"], "시작한 것이 저장된다");
    const w2 = await open(w.saved.fuel, 341); eq([w2.js("volleyPlan(fuel,clockNow()).state"), strip(w2), w2.js("cueLog")], ["done", "가 ▸ 1 ▸ 나 ▸ 2 3 ▸ 메인?", []], "닫았다 열어도 보낸 부대가 그대로 · 소리를 다시 내지 않는다"); ok(/3부대 모두 출발/.test(text(w2.html("fuel"))), "모두 출발"); }
  { const w = await open(fuel([0, 10, 20], 3), 315); w.js("tab('j')"); w.go(at(316)); eq(w.main.getElementById("tabF").textContent, "주유 · 5", "다른 탭에서도 첫 출발까지"); w.go(at(321)); eq(w.main.getElementById("tabF").textContent, "주유 · 지금!", "누르는 동안"); }
  // 늦게 시작 · 되돌리기 · 1초씩
  { const w = await open(fuel([0, 10, 20], 3), 326); eq([num(w, "pip", "vh"), num(w, "pip", "vs"), w.btns("pip", "vpush").length], ["+5초", "지금이면 메인(추정) 전 3부대", 0], "늦었으면 지난 만큼과 지금 시작할 때"); w.js("cueLog.length=0"); tap(w, 327, "pip", "vgo"); eq([num(w, "pip", "vh"), w.js("cueLog"), w.saved.fuel.vols[0].at], ["1번!", ["start", "beat 1.0", "beat 2.0"], at(327)], "지금 시작 한 번"); tap(w, 327.5, "pip", "vundo"); eq([w.saved.fuel.vols, num(w, "pip", "vh")], [[], "+6초"], "시작 취소"); w.go(at(328)); eq(w.js("fuel.vols.length"), 0, "저절로 다시 시작하지 않는다"); }
  { const w = await open(fuel([0, 10, 20], 3), 300); tap(w, 300, "pip", "vpush", "-1"); tap(w, 300, "pip", "vpush", "-1"); tap(w, 300, "fuel", "vpush", "1"); eq([w.saved.fuel.shift, num(w, "pip", "vh"), num(w, "pip", "vs")], [-1, "20", "메인(추정) 전 3부대 · 메인 바로 앞은 빔"], "1초 앞당기면 앞 틈이 비는 것을 바로 알린다"); ok(/시작 −1초/.test(text(w.html("pip"))), "옮긴 초를 적는다"); }
  { const w = await open(fuel([0, 10, 20], 3), 300); w.go(at(300)); const b = a => w.btns("fuel", a).length; for (let i = 3200; i <= 3260; i++) w.go(at(i / 10)); eq([w.js("volleyPlan(fuel,clockNow()).state"), b("vgo"), w.btns("pip", "vgo").length], ["done", 1, 1], "저절로 끝까지 넘어간 뒤에도 「지금 시작」이 있다"); w.js("cueLog.length=0"); tap(w, 326, "pip", "vgo"); eq([w.js("cueLog[0]"), num(w, "pip", "vh")], ["start", "1번!"], "늦게 시작한 사람이 한 번에"); }
  { const w = await open(fuel([0, 10, 20], 3), 320.5); w.go(at(320.9)); w.go(at(321)); eq([w.btns("pip", "vundo").map(x => x.held), w.tap("pip", "vundo"), w.js("fuel.vols.length")], [[true], true, 1], "−1초를 누르려던 손가락이 「시작 취소」를 누르지 않게 잠깐 쉰다"); }
  { const w = await open(fuel([0, 70], 2, {off: 80}), 312.5); const a = w.btns("pip", "vgo")[0]; w.go(at(312.9)); w.go(at(313)); const b = w.btns("pip", "vgo")[0]; eq([a.v, b.v, b.held, w.tap("pip", "vgo"), w.js("fuel.vols.length")], ["f1", "f2", true, true, 0], "「지금 시작」이 다음 묶음의 것으로 바뀌면 잠깐 쉰다"); }
  { const w = await open(fuel([0, 10, 20], 3), 300); const b = {dataset: {a: "vpush", v: "1"}, disabled: false}; b.closest = () => b; for (const d of [1, 2, 3]) for (const f of w.main.on.click) f({target: b, detail: d}); eq(w.js("fuel.shift"), 3, "빠르게 이어 눌러도 1초씩 다 옮겨진다"); }
  { const w = await open(fuel([0, 10, 20], 3), 330); const log = w.js("globalThis.L=[];sound=()=>L.push('sound');const was=cue;cue=(c,t)=>{L.push(c);was(c,t)};L"); w.tap("pip", "vgo"); eq([...log].slice(0, 2), ["sound", "start"], "늦었을 때는 쉬던 소리 장치를 먼저 깨우고 울린다"); }
  // 상대를 하나씩 누르며 — 추가 · 취소
  { const w = await open(fuel([], 2), 0); tap(w, 0, "pip", "ffoe", "m1"); eq(num(w, "pip", "vh"), "5:13", "하나 — 0.5.0 과 같은 313초"); tap(w, 4, "pip", "ffoe", "m2"); tap(w, 14, "pip", "ffoe", "m3"); eq([w.js("volleyPlan(fuel,clockNow()).start"), strip(w)], [at(316), "가 ▸ 나 ▸ 1 2 ▸ 메인?"], "352 · 356 · 366 — 마지막이 357이 되게 316"); w.js(`fuel.aim=fuel.runs[2].id`); tap(w, 20, "pip", "fundo"); eq([w.js("volleyPlan(fuel,clockNow()).start"), strip(w)], [at(313), "가 ▸ 1 2 ▸ 메인?"], "메인이 취소되면 다시 센다"); }
  // 적는 칸
  { const w = await open(fuel([0, 10, 20], 3), 0), e = id => w.main.getElementById(id), fire = (id, t, v) => { e(id).value = v; for (const f of e(id).on[t] || []) f({target: e(id)}); return e(id).value; };
    eq([fire("fStep", "change", "2"), w.saved.fuel.step, fire("fStep", "change", "99"), w.saved.fuel.step, String(fire("fStep", "change", "")), w.saved.fuel.step], ["2", 2, 2, 2, "1", 1], "누르는 간격 — 저장 · 못 읽으면 되돌림 · 비우면 1초"); fire("fOwn2", "input", "55"); eq([w.saved.fuel.own[1], e("fOwnOn").textContent], [{off: 55, on: null}, "부대별 행군 1 ▾"], "부대별 행군은 접어 두고, 적었으면 몇 개인지 보인다"); w.js("FUEL_DO.fpet('on')"); eq([String(e("fOwn2").value), e("fOwn2").placeholder, e("fOwnOn").textContent], ["", "32", "부대별 행군 ▾"], "펫을 바꾸면 그 상태의 칸");
    eq([e("fMe2").hidden, e("fTroop").hidden], [true, true], "세는 동안에는 설정이 접혀 있다"); tap(w, 1, "fuel", "vmore"); eq([e("fMe2").hidden, e("fTroop").hidden, w.btns("fuel", "vmain").length], [false, false, 0], "⚙ 로 편다"); }
  // 카랠에서 누른 상대
  { const w = await openHelper({plan: PLAN, fuel: J(fuel([], 2)), set: {sound: true, clock: 0}}, at(0)); w.go(at(0)); tap(w, 0, "rally", "foe", "c1"); tap(w, 10, "rally", "foe", "c2"); eq([w.js("volleyPlan(fuel,clockNow()).hits.length"), w.js("volleyPlan(fuel,clockNow()).start")], [2, at(316)], "카랠에서 누른 상대로도 센다 — 355+1−40"); w.js('tab("f")'); tap(w, 11, "fuel", "vmain", "c1"); eq(w.saved.fuel.main, "c1", "그 상대를 메인으로"); w.js("fuelUnplan(fuel)"); eq(w.js("fuel.main"), null, "새 배치를 넣으면 옛 도시의 지정은 푼다"); }
  { const w = await open(fuel([0, 10, 20], 3, {off: null}), 0); ok(/「내 행군」을 적으면/.test(w.html("fuel")) && !w.btns("fuel", "vgo").length, "내 행군을 모르면 적으라고 한다"); w.go(at(330)); eq(w.js("cueLog"), [], "그때는 소리도 없다"); }
  { const w = await open(fuel([0], 3, {foes: [], runs: [{...run(0, 352), name: "<i>가"}, {...run(1, 362), name: "<i>나"}]}), 0); ok(!/<i>[가나]/.test(w.html("fuel") + w.html("pip")), "이름은 글자 그대로"); }
  { const w = await open(OLD, 320); eq([w.js("fuel.n"), w.js("fuelMarch(fuel)"), /보냄/.test(w.html("fuel"))], [1, 33, true], "0.5.0 에서 세던 것이 그대로 열린다"); }
}
console.log(`\n${"=".repeat(62)}\n통과 ${pass} · 실패 ${fails.length}`); if (fails.length) process.exit(1);
