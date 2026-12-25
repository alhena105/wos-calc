// 브라우저 확장(extension/)의 시각 계산 · 배치 가져오기 · 창 자리 검사.
// 기대값은 전부 손으로 셌다(집결 300초 + 행군). 엔진 함수로 기대값을 만들지 않는다.
//   node test/ext-unit.mjs
import {readFileSync, readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {stale} from "../tools/build-extension.mjs";
import {boot} from "./dom.mjs";
import {SHEET_RAW, SHEET_TOKENS} from "./fixtures-sheet.mjs";

const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
const read = f => readFileSync(join(X, f), "utf8");
let pass = 0; const fails = [];
const ok = (c, name, got) => { if (c) pass++; else { fails.push(name); console.log("❌ " + name + (got === undefined ? "" : " — " + JSON.stringify(got))); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);

const ctx = vm.createContext({console, URLSearchParams});
const FILES = ["shim.js", "calc/svs-data.js", "calc/svs-engine.js", "calc/svs-order.js", "calc/data.js", "calc/engine.js", "calc/share.js", "place.js", "plan.js", "rally.js", "joiner.js"];
vm.runInContext(FILES.map(read).join("\n") + "\nglobalThis.E={readPlan,makeState,liveOf,tapFoe,assign,lateOf,goLate,cancelFoe,markOpen,unOpen,queueOf,heroOf,orderOf,orderState,sweep,cuesOf,clockFrom,placeFor,onScreen,findGame,svsCallNudge,svsOrderLine,svsCallOf,readLink,addLineup,cleanLineups,solveLineup,ratioOf,luKey,luUrl,byId};", ctx);
const E = ctx.E;

// 지어낸 배치 — 상대 A 55초 → 1조(43 · 39 · 48) · 상대 B 52초 → 2조(41 · 36) · 상대 C 38초 → 없음 · 간격 2 · 연집 1
const city = (id, side, name, march, x, grp = null) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp});
const PLAN = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1,
  cities: [city("c1", "en", "적 A", 55, 0, "g1"), city("c2", "en", "적 B", 52, 1, "g2"), city("c3", "en", "적 C", 38, 2),
    city("c4", "us", "우리 1", 43, 4), city("c5", "us", "우리 2", 39, 5), city("c6", "us", "우리 3", 48, 6), city("c7", "us", "우리 4", 36, 7), city("c8", "us", "우리 5", 41, 8)],
  groups: [{id: "g1", name: "1조", ids: ["c4", "c5", "c6"]}, {id: "g2", name: "2조", ids: ["c8", "c7"]}]};
const T = Date.UTC(2026, 0, 1, 12, 30, 0), at = s => T + s * 1000;
const fresh = (p = PLAN) => E.makeState(JSON.parse(JSON.stringify(p)), null, 0);
const q = (s, now) => E.queueOf(s.st, at(now)).map(x => [x.name, (x.start - T) / 1000]);
const reopen = s => E.makeState(PLAN, JSON.parse(JSON.stringify(E.liveOf(s.st, s.ui))), s.st.clock);
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ── 한 상대 ──
{ // A 도착 0+300+55=355 → 357 · 358 · 359 에 도착 → 여는 시각 357−343=14 · 358−339=19 · 359−348=11
  const s = fresh(), r = E.tapFoe(s.st, s.ui, "c1", at(0));
  ok(r.cl && r.cl.grp === "g1", "이어 둔 1조가 받는다");
  eq(q(s, 0), [["우리 3", 11], ["우리 1", 14], ["우리 2", 19]], "여는 시각 11 · 14 · 19초");
  eq(E.orderOf(s.st, "A", at(0)).text, "[1조 카렐 → 적 A] 우리 1 12:30:14 열기 · 우리 2 12:30:19 · 우리 3 12:30:11 · 도착 적 A+2초", "오더 글");
  ok(E.tapFoe(s.st, s.ui, "c1", at(3)) === null, "집결 중인 상대는 다시 눌러도 그대로");
  eq(E.heroOf(E.queueOf(s.st, at(10.5))).wait, 0.5, "10.5초 — 0.5초 남음");
  // 여는 시각이 된 사람이 크게 · 14초에 둘째도 되면 둘째로 넘어간다
  eq(["우리 3", "우리 1", "우리 2"].map((n, i) => E.heroOf(E.queueOf(s.st, at([11, 14, 19][i]))).name === n), [true, true, true], "0이 된 사람으로 넘어간다");
  eq(q(s, 18.9).map(x => x[0]), ["우리 3", "우리 1", "우리 2"], "안 누른 사람은 8초 동안 남는다");
  eq(q(s, 19.1).map(x => x[0]), ["우리 1", "우리 2"], "8초가 지나면 빠진다");
}
// ── 열었음 · 바뀜 ──
{
  const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); const put = () => { s.ui.ords.A = E.orderOf(s.st, "A", at(0)); };
  eq(E.orderState(s.st, s.ui, "A", at(0)), "none", "복사 전"); put();
  E.markOpen(s.st, "A", "c6", at(11));
  eq(E.orderState(s.st, s.ui, "A", at(11)), "ok", "제때 열면 오더는 그대로");
  ok(!!E.markOpen(s.st, "A", "c4", at(11.4)) && E.markOpen(s.st, "A", "c4", at(12)) === null, "같은 사람을 두 번 열 수 없다");
  ok(/우리 1 12:30:11 열었음 \(−2\.6초\)/.test(E.orderOf(s.st, "A", at(12)).text), "일찍 연 만큼 적는다", E.orderOf(s.st, "A", at(12)).text);
  ok(E.unOpen(s.st, "A", "c4", at(12)), "열었음 되돌리기"); eq(q(s, 12), [["우리 1", 14], ["우리 2", 19]], "되돌리면 다시 센다");
  E.svsCallNudge(s.st, 1, "A");
  eq(E.orderState(s.st, s.ui, "A", at(12)), "changed", "1초 밀면 바뀜"); eq(q(s, 12), [["우리 1", 15], ["우리 2", 20]], "안 연 사람만 1초 밀린다");
  E.svsCallNudge(s.st, -1, "A"); eq(E.orderState(s.st, s.ui, "A", at(12)), "ok", "되돌리면 복사한 그대로");
}
// ── 상대 둘이 이어서 ──
{ // B 를 9초에: 도착 9+352=361 → 2조 363 · 364 → 363−341=22 · 364−336=28. A(355)를 받는 1조(357)는 B 보다 먼저라 그대로
  const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); const r = E.tapFoe(s.st, s.ui, "c2", at(9));
  eq(r.moved, [], "1조는 안 움직인다"); eq(q(s, 9), [["우리 3", 11], ["우리 1", 14], ["우리 2", 19], ["우리 5", 22], ["우리 4", 28]], "두 조를 섞어 11 · 14 · 19 · 22 · 28");
}
{ // B 를 4초에: 도착 356 = A 뒤 · 1조 첫 도착(357) 앞 → 1조가 B 뒤 358 로 1초 밀린다. 2조도 358 · 359 → 17 · 23
  const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); s.ui.ords.A = E.orderOf(s.st, "A", at(0)); const r = E.tapFoe(s.st, s.ui, "c2", at(4));
  eq(r.moved, ["A"], "1조가 새 맨 뒤로 옮겨 간다"); eq(E.orderState(s.st, s.ui, "A", at(4)), "changed", "옮겨 간 1조 오더는 바뀜");
  eq(q(s, 4), [["우리 3", 12], ["우리 1", 15], ["우리 5", 17], ["우리 2", 20], ["우리 4", 23]], "12 · 15 · 17 · 20 · 23");
  E.cancelFoe(s.st, s.ui, r.rid);
  eq(q(s, 5), [["우리 3", 11], ["우리 1", 14], ["우리 2", 19]], "B 가 잘못 누른 것이면 1조는 11 · 14 · 19 로 돌아온다"); eq(E.orderState(s.st, s.ui, "A", at(5)), "ok", "복사한 오더도 다시 맞다");
  ok(/^\[1조 카렐 → 적 A\].*도착 적 A\+2초$/.test(E.orderOf(s.st, "A", at(5)).text), "취소 뒤 1조는 다시 적 A 를 받는다", E.orderOf(s.st, "A", at(5)).text);
}
{ // A 와 B 를 둘 다 1조에 이어 둔 배치: B 가 바로 뒤에 닿으면 새 콜 없이 1조 콜 하나가 둘 다 받는다
  const p = JSON.parse(JSON.stringify(PLAN)); p.cities[1].grp = "g1"; const s = fresh(p); E.tapFoe(s.st, s.ui, "c1", at(0)); const r = E.tapFoe(s.st, s.ui, "c2", at(4));
  ok(r.has && !r.cl && s.st.calls.length === 1 && !s.ui.asks.length, "같은 조에 이은 상대 둘 — 콜 하나로 받는다", [s.st.calls.length, s.ui.asks]);
  eq(q(s, 4), [["우리 3", 12], ["우리 1", 15], ["우리 2", 20]], "그 콜은 뒤에 닿는 B 뒤로");
}
{ // A 를 잘못 누르고 B 가 진짜: A 취소 → B(도착 354) 뒤 356 · 357 → 15 · 21
  const s = fresh(), a = E.tapFoe(s.st, s.ui, "c1", at(0)); E.tapFoe(s.st, s.ui, "c2", at(2));
  eq(q(s, 2).filter(x => /[45]/.test(x[0])), [["우리 5", 16], ["우리 4", 22]], "2조는 연집 맨 뒤인 A(355) 뒤를 겨눈다");
  E.cancelFoe(s.st, s.ui, a.rid); eq(q(s, 3), [["우리 5", 15], ["우리 4", 21]], "A 를 취소하면 B 기준으로 다시 맞춘다"); eq(s.st.calls.length, 1, "1조 콜은 사라진다");
}
// ── 취소하는 순서 ──
// 도착: A 0초 → 355 · B 4초 → 356 · C 6초 → 344(38초) / 행군을 바꾼 C(51초) 6초 → 357. 콜 자리 = 상대 도착 + 간격 2
{ // C 는 조가 없다. 0초에 C 를 누르고 5초에 B(→2조, 5+352=357 도착), 6초에 C 를 2조에 맡기면 2조 콜 하나가 둘 다 받는다
  const setup = () => { const s = fresh(), c = E.tapFoe(s.st, s.ui, "c3", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(5)), r = E.assign(s.st, s.ui, c.rid, "g2", at(6)); ok(!!r.has && !s.ui.asks.length, "2조 콜이 C 도 받는다"); return {s, c, b}; };
  for (const re of [false, true]) { let {s, c, b} = setup(); if (re) s = reopen(s);
    E.cancelFoe(s.st, s.ui, b.rid, at(7)); if (re) s = reopen(s);
    eq([s.ui.asks, s.st.calls.length], [[{rid: c.rid, gid: null, why: "none"}], 0], "B 를 취소하면 C 는 다시 조 없음" + (re ? " (닫았다 열어도)" : ""));
    // C 는 0초부터 센다: 338 도착 → 340 · 341, 1조(43 · 39 · 48)는 340−343=−3 → 7초엔 늦다. 못 맞춤의 늦춤 = 7+3−min(−3, 341−339=2, 342−348=−6) = 16
    eq(E.assign(s.st, s.ui, c.rid, "g1", at(7)).ask, "late", "C 의 시간은 처음 누른 0초부터"); eq(E.lateOf(s.st, s.ui.asks[0], at(7)).delay, 16, "늦춤 16초"); }
  { const {s, c, b} = setup(); // 2조 콜은 357+2=359 → 우리 5 가 359−341=18초. 18초에 열고 B 를 취소
    E.markOpen(s.st, s.st.calls[0].cid, "c8", at(18)); E.cancelFoe(s.st, s.ui, b.rid, at(19));
    eq([s.ui.asks.map(a => a.rid), s.st.rallies.filter(r => r.side === "us").map(r => [r.name, (r.t0 - T) / 1000])], [[c.rid], [["우리 5", 18]]], "이미 연 우리 5 는 남고 C 는 다시 조 없음"); }
  { const {s, c, b} = setup(); E.cancelFoe(s.st, s.ui, c.rid, at(7)); eq([s.st.calls.length, s.ui.asks.length, q(s, 7)], [1, 0, [["우리 5", 18], ["우리 4", 24]]], "같이 받던 C 를 취소하면 B 의 콜은 그대로");
    E.cancelFoe(s.st, s.ui, b.rid, at(8)); eq([s.st.calls.length, s.ui.asks.length], [0, 0], "그다음 B 도 취소하면 빈 상태"); }
  { const {s, b} = setup(); E.cancelFoe(s.st, s.ui, b.rid, at(340)); eq(s.ui.asks.length, 0, "이미 닿은 C 는 다시 묻지 않는다"); }
  { const s = fresh(), c = E.tapFoe(s.st, s.ui, "c3", at(0)); E.assign(s.st, s.ui, c.rid, "g9", at(0)); const b = E.tapFoe(s.st, s.ui, "c1", at(1)); E.cancelFoe(s.st, s.ui, b.rid, at(2)); eq(s.ui.asks.length, 1, "고르던 C 는 한 번만 묻는다"); }
}
{ // A → 1조 357. B 4초 → 356 → 1조 · 2조 모두 358(2조 우리 5 는 17초). B 를 취소하면 1조는 언제나 357 = 11 · 14 · 19 여야 한다
  const one = [["우리 3", 11], ["우리 1", 14], ["우리 2", 19]], only = (s, t) => E.queueOf(s.st, at(t)).filter(x => x.cid === "A").map(x => [x.name, (x.start - T) / 1000]);
  const setup = () => { const s = fresh(), a = E.tapFoe(s.st, s.ui, "c1", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(4)); return {s, a, b}; };
  for (const [name, open, re] of [["열기 전", 0, 0], ["2조가 연 뒤", 1, 0], ["2조 둘이 연 뒤", 2, 0], ["2조가 연 뒤 닫았다 열고", 1, 1]]) {
    let {s, b} = setup(); if (re) s = reopen(s);
    if (open) E.markOpen(s.st, "B", "c8", at(8)); if (open > 1) E.markOpen(s.st, "B", "c7", at(8)); if (re) s = reopen(s);
    E.cancelFoe(s.st, s.ui, b.rid, at(9)); eq(only(s, 9), one, "B 취소 — " + name + ": 1조는 11 · 14 · 19");
    eq(s.st.rallies.filter(r => r.side === "us").length, open, "이미 연 리더는 남는다 — " + name);
  }
  { const {s, b} = setup(); E.svsCallNudge(s.st, 1, "A"); E.markOpen(s.st, "B", "c8", at(8)); E.cancelFoe(s.st, s.ui, b.rid, at(9)); eq(only(s, 9), one.map(([n, t]) => [n, t + 1]), "밀린 뒤에 누른 +1초는 남는다: 12 · 15 · 20"); }
  { const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); E.svsCallNudge(s.st, 1, "A"); const b = E.tapFoe(s.st, s.ui, "c2", at(4)); E.cancelFoe(s.st, s.ui, b.rid, at(5)); eq(only(s, 5), one.map(([n, t]) => [n, t + 1]), "B 를 누르기 전에 누른 +1초도 남는다"); }
  { const {s, b} = setup(); E.markOpen(s.st, "A", "c6", at(8)); E.cancelFoe(s.st, s.ui, b.rid, at(9)); eq(only(s, 9), [["우리 1", 15], ["우리 2", 20]], "1조가 이미 열었으면 그 콜은 358 그대로"); }
  { const {s, a, b} = setup(); E.markOpen(s.st, "B", "c8", at(8)); E.cancelFoe(s.st, s.ui, a.rid, at(9)); eq(q(s, 9), [["우리 4", 23]], "A 취소 — B 의 콜은 그대로 358");
    E.cancelFoe(s.st, s.ui, b.rid, at(10)); eq([s.st.calls.length, s.ui.asks.length, s.st.rallies.map(r => r.name)], [0, 0, ["우리 5"]], "A 다음 B — 연 리더만 남는다"); }
  { const {s, a, b} = setup(); E.markOpen(s.st, "B", "c8", at(8)); E.cancelFoe(s.st, s.ui, b.rid, at(9)); E.cancelFoe(s.st, s.ui, a.rid, at(10)); eq([s.st.calls.length, s.ui.asks.length, s.st.rallies.map(r => r.name)], [0, 0, ["우리 5"]], "B 다음 A — 연 리더만 남는다"); }
}
{ // 상대 셋: A 355 → 1조 357 · B 356 → 1조 · 2조 358 · C 6초(51초 행군, 조 없음) 357 → 두 조 모두 359. 거꾸로 취소하면 358 → 357
  const p = JSON.parse(JSON.stringify(PLAN)); p.cities[2].march = 51; const land = s => s.st.calls.map(c => [c.cid, (c.land - T) / 1000]);
  const re = s => E.makeState(p, JSON.parse(JSON.stringify(E.liveOf(s.st, s.ui))), 0);
  for (const again of [0, 1]) { let s = fresh(p); const a = E.tapFoe(s.st, s.ui, "c1", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(4)), c = E.tapFoe(s.st, s.ui, "c3", at(6)), tag = again ? " (사이마다 닫았다 열기)" : "";
    if (again) s = re(s); eq(land(s), [["A", 359], ["B", 359]], "셋째 뒤로 359" + tag);
    E.cancelFoe(s.st, s.ui, c.rid, at(7)); if (again) s = re(s); eq(land(s), [["A", 358], ["B", 358]], "C 취소 → 358" + tag);
    E.markOpen(s.st, "B", "c8", at(8)); if (again) s = re(s); E.cancelFoe(s.st, s.ui, b.rid, at(9)); if (again) s = re(s); eq(land(s), [["A", 357]], "이어서 B 취소(2조가 연 뒤) → 357" + tag);
    E.cancelFoe(s.st, s.ui, a.rid, at(10)); eq(s.st.calls.length, 0, "A 까지 취소" + tag); }
  { const s = fresh(p); E.tapFoe(s.st, s.ui, "c1", at(0)); const b = E.tapFoe(s.st, s.ui, "c2", at(4)), c = E.tapFoe(s.st, s.ui, "c3", at(6));
    E.cancelFoe(s.st, s.ui, b.rid, at(7)); eq(land(s), [["A", 359]], "가운데 B 를 먼저 취소하면 C 뒤 359 그대로"); E.cancelFoe(s.st, s.ui, c.rid, at(8)); eq(land(s), [["A", 357]], "그다음 C → 357"); }
}
{ // 다른 조가 A 를 겨눠 이미 열었어도 1조는 제자리로. D 38초 행군 0초 → 338, A 1초 → 356 · 둘 다 연집 맨 뒤 A 뒤 358. B 6초 → 358 → 1조 360
  const p = JSON.parse(JSON.stringify(PLAN)); p.cities[2].grp = "g2"; p.cities[1].march = 52;
  const s = fresh(p); E.tapFoe(s.st, s.ui, "c1", at(1)); const d = E.tapFoe(s.st, s.ui, "c3", at(2)); ok(d.cl && s.st.calls.every(c => (c.land - T) / 1000 === 358), "두 조 모두 358", s.st.calls);
  E.markOpen(s.st, d.cl.cid, "c8", at(17)); s.st.cities.find(c => c.id === "c2").march = 41; const b = E.tapFoe(s.st, s.ui, "c2", at(17)); // 17+341=358
  eq((s.st.calls[0].land - T) / 1000, 360, "1조만 B 뒤 360"); E.cancelFoe(s.st, s.ui, b.rid, at(18)); eq((s.st.calls[0].land - T) / 1000, 358, "취소하면 원래 358");
}
// ── 이어 둔 조가 없음 · 이미 늦음 ──
{ // C 도착 338. 2조 340 · 341 → 340−341=−1 · 341−336=5. 3초 여유까지 4초 늦추면 3 · 9
  const s = fresh(), r = E.tapFoe(s.st, s.ui, "c3", at(0));
  eq([r.ask, s.ui.asks.length, s.st.calls.length], ["none", 1, 0], "조를 고르게 한다 · 시간은 이미 센다");
  eq(E.assign(s.st, s.ui, r.rid, "g2", at(0)).ask, "late", "2조는 이미 늦다");
  const x = E.lateOf(s.st, s.ui.asks[0], at(0));
  eq([x.worst, x.over, x.delay, x.keep], ["c8", 1, 4, ["c7"]], "우리 5 가 1초 늦음 · 4초 늦추기 · 우리 4 만 남기기");
  const s2 = reopen(s);
  E.goLate(s.st, s.ui, r.rid, "delay", at(0)); eq([q(s, 0), s.ui.asks.length], [[["우리 5", 3], ["우리 4", 9]], 0], "전원 4초 늦춰 3 · 9");
  ok(/도착 적 C\+6초/.test(E.orderOf(s.st, "A", at(0)).text), "오더에 +6초");
  E.goLate(s2.st, s2.ui, r.rid, "drop", at(0)); eq(q(s2, 0), [["우리 4", 4]], "우리 5 를 빼면 우리 4 가 첫 자리 340 → 4초");
  ok(/제외 우리 5$/.test(E.orderOf(s2.st, "A", at(0)).text), "뺀 사람을 오더에 적는다");
}
{ // 2초에 고르면 우리 4 는 둘째 자리(5초)로는 되지만 첫 자리(4초)로는 3초 여유가 없다 → 뺄 사람이 없다
  const s = fresh(), r = E.tapFoe(s.st, s.ui, "c3", at(0)); E.assign(s.st, s.ui, r.rid, "g2", at(2));
  const x = E.lateOf(s.st, s.ui.asks[0], at(2)); eq([x.delay, x.keep], [6, []], "빼고 걸기는 다시 재서 없앤다 · 6초 늦추기");
  E.goLate(s.st, s.ui, r.rid, "delay", at(2)); eq(q(s, 2), [["우리 5", 5], ["우리 4", 11]], "6초 늦춰 5 · 11");
}
{ // 조원이 다른 콜에 있으면 빼고 건다 / 전원이 묶였으면 다른 조를 고르게 한다
  const p = JSON.parse(JSON.stringify(PLAN)); p.groups[1].ids = ["c4", "c7"]; p.cities[2].grp = "g1";
  const s = fresh(p); E.tapFoe(s.st, s.ui, "c1", at(0)); const r = E.tapFoe(s.st, s.ui, "c2", at(9));
  eq([r.out.map(o => o.id), q(s, 9).slice(-1)], [["c4"], [["우리 4", 27]]], "우리 1 을 빼고 우리 4 가 첫 자리 363 → 27초");
  eq(E.tapFoe(s.st, s.ui, "c3", at(60)).ask, "free", "1조가 전부 콜에 있으면 다른 조를 고르게 한다");
}
// ── 닫았다 다시 열기 ──
{
  const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); s.ui.ords.A = E.orderOf(s.st, "A", at(0)); E.markOpen(s.st, "A", "c6", at(11)); E.tapFoe(s.st, s.ui, "c2", at(9)); E.tapFoe(s.st, s.ui, "c3", at(12));
  const b = reopen(s);
  eq(q(b, 13), [["우리 1", 14], ["우리 2", 19], ["우리 5", 22], ["우리 4", 28]], "다시 열어도 같은 여는 시각"); eq([b.ui.asks.length, E.orderState(b.st, b.ui, "A", at(13))], [1, "ok"], "고르던 것과 복사 상태도 남는다");
  ok(E.unOpen(b.st, "A", "c6", at(13)), "열었음도 남아 있다");
  const c = reopen(s); ok(E.sweep(c.st, c.ui, at(500)), "한참 뒤에 열면 끝난 것을 치운다"); eq([c.st.calls.length, c.st.rallies.length, c.ui.asks.length], [0, 0, 0], "남은 것이 없다");
  ok(c.st.groups.length === 2 && c.st.cities[0].grp === "g1", "끝난 뒤에도 조와 연결은 그대로"); ok(E.tapFoe(c.st, c.ui, "c1", at(500)).cl.grp === "g1", "같은 상대가 다시 걸면 같은 조");
  const d = E.makeState(PLAN, {rallies: "x", calls: [{cid: "A"}], asks: 3, ords: {A: 1}}, 0); eq([d.st.calls.length, d.ui.asks.length], [0, 0], "깨진 기록은 버린다");
}
// ── 소리 · 시계 ──
{
  const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); const got = [];
  for (let t = 0; t < 11.5; t += .1) got.push(...E.cuesOf(s.st, at(t), at(t + .1)));
  eq(got, [5, 4, 3, 5, 2, 4, 1, 3, 0], "11초 · 14초 두 사람의 신호"); eq(E.cuesOf(s.st, at(0), at(12)), [], "오래 멈췄다 돌아오면 몰아서 울리지 않는다");
  eq([E.clockFrom(at(58.8)), E.clockFrom(at(1.3)), E.clockFrom(at(0))], [1.2, -1.3, 0], "정각 맞추기");
  const c = E.makeState(PLAN, null, 1.2); E.tapFoe(c.st, c.ui, "c1", at(0)); ok(/우리 3 12:30:12 /.test(E.orderOf(c.st, "A", at(0)).text) && near(E.queueOf(c.st, at(0))[0].wait, 11), "보정은 적는 시각만 바꾸고 카운트다운은 그대로");
}
// ── 가져오기 ──
{
  const good = JSON.stringify(PLAN, null, 1), r = E.readPlan(good);
  ok(r.ok && r.sum === "상대 3 · 우리 5 · 조 2" && r.warn.length === 1 && /적 C/.test(r.warn[0]), "플래너 글", r); eq(E.readPlan(JSON.stringify(r.plan)).ok, true, "저장한 배치를 다시 읽는다");
  const mod = f => { const p = JSON.parse(good); f(p); return JSON.stringify(p); };
  for (const [name, text, re] of [["빈 글", "", /글이 없습니다/], ["빈칸만", " \n ", /글이 없습니다/], ["중간에 끊김", good.slice(0, 300), /중간에 끊겼/], ["앞이 빠짐", good.slice(40), /앞부분이 빠졌/], ["가운데가 깨짐", good.replace('"side"', "side"), /깨졌/],
    ["오더 글", "[1조 카렐 → 적 A] 우리 1 12:30:14 열기", /내보낸 글이 아닙/], ["주소", "https://example.com/?tab=svs", /내보낸 글이 아닙/], ["다른 JSON", '{"gear":[1]}', /내보낸 글이 아닙/], ["배열", "[]", /내보낸 글이 아닙/], ["null", "null", /내보낸 글이 아닙/],
    ["새 형식", mod(p => { p.v = 2; }), /새 형식/], ["예전 형식", mod(p => { delete p.groups; }), /예전 형식/], ["상대 없음", mod(p => { p.cities = p.cities.filter(c => c.side === "us"); }), /상대 랠리 리더가 없/],
    ["빈 배치", mod(p => { p.cities = []; }), /상대 랠리 리더가 없/], ["조가 빔", mod(p => { p.groups.forEach(g => { g.ids = []; }); }), /조가 없습니다/]]) {
    const x = E.readPlan(text); ok(!x.ok && re.test(x.err) && /그대로 있습니다/.test(x.hint), "못 읽는 글 — " + name, x); }
  ok(/1곳/.test(E.readPlan(mod(p => { p.cities.push({...p.cities[0], id: "c99"}); })).warn[0]), "겹친 도시는 빼고 알린다");
  ok(E.readPlan("\uFEFF" + good + "\n").ok, "앞뒤 빈칸은 괜찮다");
  const x = E.readPlan(mod(p => { p.rallies = [{id: "r1", side: "en", t0: 1, march: 5}]; p.hold = "c4"; })); ok(x.ok && !("rallies" in x.plan) && !("hold" in x.plan), "배치만 받는다");
  ok(E.readPlan(mod(p => { p.cities.forEach(c => { delete c.grp; }); })).ok, "연결이 없는 글은 받고 누를 때 고른다");
}
// ── 창 자리 (두 화면: 왼쪽 0~3840 · 오른쪽 3840~7680) ──
{
  const scr1 = {l: 0, t: 0, w: 3840, h: 2112}, scr2 = {l: 3840, t: 0, w: 3840, h: 2112}, G2 = {left: 3832, top: -8, width: 3856, height: 2128}, G1 = {left: -8, top: -8, width: 3856, height: 2128}, H = {width: 396, height: 679}, P = {width: 356, height: 262};
  eq(E.placeFor("helper", G2, null, H), {left: 7260, top: 56}, "처음 — 게임 화면 오른쪽 위"); eq(E.placeFor("pip", G2, null, P), {left: 7300, top: 1826}, "처음 — 게임 화면 오른쪽 아래");
  eq(E.placeFor("pip", G2, {left: 100, top: 100, ...P, scr: scr1}, P), {left: 7300, top: 1826}, "지난 자리가 다른 화면이면 게임 화면으로");
  eq(E.placeFor("pip", G2, {left: 4500, top: 500, ...P, scr: scr2}, P), {left: 4500, top: 500}, "같은 화면이면 끌어 둔 자리"); eq(E.placeFor("pip", G1, {left: 4500, top: 500, ...P, scr: scr2}, P), {left: 3460, top: 1826}, "게임이 왼쪽으로 옮겨 가면 따라간다");
  eq(E.placeFor("helper", null, {left: 4500, top: 500, ...H, scr: scr2}, H), {left: 4500, top: 500}, "게임을 못 찾으면 지난 자리"); eq(E.placeFor("helper", null, null, H), null, "지난 자리도 없으면 브라우저에 맡긴다");
  eq(E.placeFor("helper", null, {left: 7600, top: 2000, ...H, scr: scr2}, H), {left: 7284, top: 1433}, "화면 밖으로 나가지 않는다"); eq(E.placeFor("helper", {left: -32000, top: -32000, width: 160, height: 28}, {left: 50, top: 60, ...H, scr: scr1}, H), {left: 50, top: 60}, "최소화한 게임 창의 자리는 쓰지 않는다");
  ok(E.onScreen(G2, scr2) && !E.onScreen(G2, scr1), "최대화한 창의 화면");
  // 게임 창 찾기 — 종류와 위치만 쓴다
  const run = async (wins, last, pressed, saved) => { const mem = {gameWin: saved};
    ctx.chrome = {storage: {session: {get: async () => ({...mem}), set: async o => { Object.assign(mem, o); }}}, windows: {get: async id => { const w = wins.find(w => w.id === id); if (!w) throw 1; return w; }, getLastFocused: async f => { ok(JSON.stringify(f) === '{"windowTypes":["app"]}', "앱 창만 묻는다"); const w = wins.find(w => w.id === last); if (!w) throw 1; return w; }}};
    const g = await E.findGame(pressed); return [g && g.id, mem.gameWin]; };
  const app = id => ({id, type: "app", ...G2}), nor = id => ({id, type: "normal", ...G1});
  eq(await run([app(1), nor(2)], 1, null), [1, null].map((v, i) => i ? undefined : v), "단축키 — 앱 창을 찾는다"); eq(await run([app(1), app(3)], 3, 1), [1, 1], "버튼 — 누른 창"); eq(await run([app(1), app(3)], 3, null, 1), [1, 1], "앱 창이 둘이면 전에 버튼을 누른 창");
  eq(await run([app(1), nor(2)], 1, null, 2), [1, 2], "앱 창이 있으면 보통 창보다 먼저"); eq(await run([nor(2)], null, null, 2), [2, 2], "앱 창이 없으면 버튼을 누른 보통 창"); eq(await run([nor(2)], null, null), [null, undefined], "모르면 모른다고 한다");
}
// ── 조이너: 링크 읽기 ──
const S0 = "https://alhena105.github.io/wos-calc/", LINK = S0 + "?m=rally&l=jeronimo,mia,bradley&w=10,10,10&r=48,4,48&g=8";
{
  const r = E.readLink(LINK);
  eq([r.ok, r.lu.m, r.lu.l, r.lu.r, r.lu.g], [true, "rally", ["jeronimo", "mia", "bradley"], ["48", "4", "48"], "8"], "사이트 링크를 읽는다");
  for (const [name, text] of [["앞뒤 빈칸 · 줄바꿈", "\n " + LINK + " \n"], ["채팅용 글을 통째로", "⚔️ 공성 · 제로니모 / 미야 / 브레들리 · 병비 48/4/48 · Gen 8 이하\n📋 시트 조합(원문): …\n🔗 " + LINK], ["쉼표가 %2C", LINK.replace(/,/g, "%2C")], ["&amp;", LINK.replace(/&/g, "&amp;")], ["뒤에 #", LINK + "#out"], ["내 컴퓨터의 사본", LINK.replace(S0, "file:///C:/x/index.html")], ["영어 화면 주소", LINK.replace("?", "?lang=en&")]])
    eq((E.readLink(text).lu || {}).l, ["jeronimo", "mia", "bradley"], "읽는 글 — " + name);
  const d = E.readLink(S0 + "?m=defender&l=gatot,,bradley&w=10,5,10&r=60,40,&e=50,20,30&g=99&sk=1").lu;
  eq([d.m, d.l, d.r, d.e, d.g, d.sk], ["defender", ["gatot", "", "bradley"], ["60", "40", ""], ["50", "20", "30"], "99", 1], "수성 · 빈 리더 칸 · 빈 병비 칸 · 상대 병비");
  for (const [name, text, re] of [["빈 글", "", /글이 없습니다/], ["빈칸만", " \n ", /글이 없습니다/], ["아무 글", "48/4/48 조이너 뭐가 좋아요?", /편성 링크가 아닙니다/], ["다른 사이트", "https://example.com/?a=1", /편성 링크가 아닙니다/], ["계산기 주소만", S0, /편성이 들어 있지 않/], ["플래너 주소", S0 + "?tab=svs", /플래너 주소/], ["플래너 글", JSON.stringify(PLAN), /플래너 글/],
    ["영웅에서 끊김", LINK.slice(0, LINK.indexOf(",bradley")), /끊겼/], ["병비에서 끊김", LINK.slice(0, LINK.indexOf(",48&g")), /끊겼/], ["세대가 없음", LINK.replace("&g=8", ""), /끊겼/], ["병비 칸이 모자람", LINK.replace("48,4,48", "48,4"), /깨졌/], ["병비가 글자", LINK.replace("48,4,48", "a,4,48"), /병비를 읽을 수/], ["병비가 음수", LINK.replace("48,4,48", "-5,50,55"), /병비를 읽을 수/], ["병비가 전부 0", LINK.replace("48,4,48", "0,0,0"), /병비를 읽을 수/],
    ["모르는 영웅", LINK.replace("mia", "newhero"), /모르는 영웅.*newhero/], ["칸이 바뀐 영웅", LINK.replace("jeronimo,mia", "mia,jeronimo"), /미야 — 다른 병종/], ["리더 없음", LINK.replace("jeronimo,mia,bradley", ",,"), /리더가 없는/], ["모르는 세대", LINK.replace("g=8", "g=77"), /모르는 세대/], ["세대가 글자", LINK.replace("g=8", "g=x"), /모르는 세대/], ["모르는 모드", LINK.replace("rally", "arena"), /모르는 모드/], ["일반공격", LINK.replace("rally", "solo") + "&b=600&fc=0", /일반공격/], ["링크 둘", LINK + "\n" + LINK.replace("g=8", "g=7"), /링크가 2개/]]) {
    const x = E.readLink(text); ok(!x.ok && re.test(x.err) && /넣어 둔 편성은 그대로/.test(x.hint), "못 읽는 링크 — " + name, x); }
}
// ── 조이너: 목록 ──
{
  const at = q => E.readLink(LINK.replace("g=8", "g=" + q)).lu, a = E.addLineup([], at(8)), b = E.addLineup(a.list, at(7));
  eq([b.list.map(x => x.g), b.old, b.key === E.luKey(at(7))], [["8", "7"], false, true], "새 편성은 맨 뒤에");
  const c = E.addLineup(b.list, E.readLink(LINK.replace("w=10,10,10", "w=10,5,10")).lu); eq([c.list.map(x => x.g), c.old, c.list[0].w], [["8", "7"], true, ["10", "5", "10"]], "같은 편성은 늘지 않고 그 자리에서 바뀐다");
  eq(E.cleanLineups(JSON.parse(JSON.stringify(b.list))), b.list, "저장했다 읽어도 같다"); eq([E.cleanLineups(null), E.cleanLineups([1, null, {}, b.list[0], b.list[0]]).length], [[], 1], "깨진 기록 · 겹친 기록은 버린다");
}
// ── 조이너: 배율 손계산 ──
{ // 제로니모 A.15 B.25 E.25 · 미야 G · D 40%×50% = .20 · 브레들리 A.15 B.25, 병비 48/4/48 → A 1.30 · D 1.20 · F 1.00
  // 노라 = 보+궁 피해량 15% + 받는 피해 15%. 딜 지분 (48×.1+48)/(48×.1+4+48) = 52.8/56.8 · 병력 지분 .96
  const A = .15 * 52.8 / 56.8, D = .15 * .96, want = (1.3 + 3 * A) / 1.3 * (1.2 + 3 * D) / 1.2 * 1.25;   // 노라 셋 + 헨드릭(적 방어↓ 25% · 빈 버킷)
  const x = E.solveLineup(E.readLink(LINK).lu); eq([x.sheet.length, x.sheet[0].cells, x.sheet[0].mul.toFixed(3)], [1, [["norah"], ["norah"], ["norah"], ["hendrik"]], want.toFixed(3)], "G8 시트 조합 노라×3 · 헨드릭 = 손계산 " + want.toFixed(3));
  // 60/40/0 제로니모 · 미야 · 브레들리에 패트릭(체력) · 헨드릭(적 방어↓): 둘 다 빈 버킷 25% → 고른 넷은 1.25² 이상
  const y = E.solveLineup(E.readLink(LINK.replace("48,4,48", "60,40,0")).lu); ok(!y.sheet.length && /48\/4\/48/.test(y.near.join()) && y.mul >= 1.5625, "시트에 없는 병비는 없다고 하고 있는 병비를 알린다", [y.near, y.mul]);
  const z = E.solveLineup(E.readLink(LINK.replace("jeronimo,mia,bradley", "hank,fred,ligeia").replace("g=8", "g=99")).lu); eq([z.sheet, z.near, z.pick.length], [[], [], 4], "시트에 없는 리더 — 행을 지어내지 않는다"); ok(/시트: 이 편성의 행 없음\n/.test(z.chat), "채팅용 글도 행 없음", z.chat);
}
// ── 조이너: 시트 원문(data.xlsx 에서 뽑은 정답지) 60행 · 사이트와 같은 답 ──
{
  const site = boot("ko", {URL});
  const comps = site.js("JSON.stringify(SHEET_COMPS.map(c=>({g:c.g,lb:c.lb,l:c.l,rs:c.rs})))"); let n = 0, miss = [], diff = [];
  JSON.parse(comps).forEach((c, i) => {
    const src = SHEET_RAW[i], want = src.j.map(t => SHEET_TOKENS[t]), l = c.l.map(a => a[0] || "");
    for (const m of ["rally", "defender"]) {
      const lu = E.readLink(`${S0}?m=${m}&l=${l}&w=10,10,10&r=${c.rs[0]}&g=${c.g}`).lu, x = E.solveLineup(lu); n++;
      if (!x.sheet.some(s => JSON.stringify(s.cells) === JSON.stringify(want))) miss.push([src.lb, want, x.sheet.map(s => s.cells)]);
      const h = site.mode(m).leaders(...l).gcap(c.g).mine(c.rs[0]).render(); site.js("location.href=" + JSON.stringify(S0));
      const rec = h.slice(h.indexOf('id="rec"')), pic = [...rec.slice(0, rec.indexOf("</b></p>")).matchAll(/heroes\/(\w+)\.webp/g)].map(q => q[1]), mul = rec.match(/전투 배율 ×([\d.]+)/)[1];
      if (JSON.stringify([pic, mul, site.js("shareChat()")]) !== JSON.stringify([x.pick, x.mul.toFixed(3), x.chat])) diff.push([src.lb, m]);
    }
  });
  eq([n, miss.length, diff.length], [120, 0, 0], "시트 60행 × 공성 · 수성 — 시트 칸은 원본 시트와, 추천 · 배율 · 채팅용 글은 사이트와 같다"); if (miss.length || diff.length) console.log(JSON.stringify(miss.slice(0, 3)), diff.slice(0, 5));
  // 보유 조이너 — 링크에 없고, 사이트에서도 기본 계산 추천은 안 바꾼다. 채팅용 글에 🎒 줄만 더 붙는다
  site.mode("rally").leaders("jeronimo", "mia", "bradley").gcap(8).mine([48, 4, 48]).render(); const a = site.js("shareChat()"); site.js('OWN=["jessie","patrick"]'); site.render(); const b = site.js("shareChat()");
  eq([b.split("\n").filter(t => !a.includes(t)).length, /^🎒/.test(b.split("\n").find(t => !a.includes(t))), a === E.solveLineup(E.readLink(LINK).lu).chat], [1, true, true], "보유 조이너는 🎒 줄 하나만 더한다 — 도우미 글은 보유를 안 담은 사이트와 같다");
}
// ── 권한과 약속 ──
{
  const m = JSON.parse(read("manifest.json")); eq(m.permissions, ["storage"], "권한은 storage 하나"); ok(!["host_permissions", "optional_permissions", "optional_host_permissions", "content_scripts", "web_accessible_resources", "externally_connectable"].some(k => k in m), "사이트 권한 · 넣는 코드 없음"); ok(/connect-src 'none'/.test(m.content_security_policy.extension_pages), "통신 막음");
  const code = readdirSync(X).filter(f => /\.(js|html)$/.test(f)).map(read).join("\n");
  ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|chrome\.scripting|captureVisibleTab|executeScript|playwos|\.(url|title)\b(?!\s*=)/.test(code), "통신 · 화면 읽기 · 주소 읽기 코드가 없다", (code.match(/.{20}\.(url|title)\b(?!\s*=).{20}/) || [])[0]);
  eq(stale(), [], "extension/calc 가 src 와 같다"); ok(!/리포트/.test(read("helper.html") + read("helper.js")), "아직 안 만든 기능의 탭이 없다");
  ok(!/점검용/.test(read("README.md") + read("helper.html")), "설명서와 화면이 배포하지 않는 확장을 지우라고 하지 않는다");
}
console.log(`\n${"=".repeat(62)}\n통과 ${pass} · 실패 ${fails.length}`); if (fails.length) process.exit(1);
