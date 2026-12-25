// 브라우저 확장(extension/)의 시각 계산 · 배치 가져오기 · 창 자리 검사.
// 기대값은 전부 손으로 셌다(집결 300초 + 행군). 엔진 함수로 기대값을 만들지 않는다.
//   node test/ext-unit.mjs
import {FILES as OCR} from "../tools/fetch-ocr.mjs";
import {readFileSync, readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {stale} from "../tools/build-extension.mjs";
import {boot} from "./dom.mjs";
import {openHelper} from "./ext-dom.mjs";
import {SHEET_RAW, SHEET_TOKENS} from "./fixtures-sheet.mjs";

const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
const read = f => readFileSync(join(X, f), "utf8");
let pass = 0; const fails = [];
const ok = (c, name, got) => { if (c) pass++; else { fails.push(name); console.log("❌ " + name + (got === undefined ? "" : " — " + JSON.stringify(got))); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);

const ctx = vm.createContext({console, URL, URLSearchParams});
const FILES = ["shim.js", "calc/svs-data.js", "calc/svs-engine.js", "calc/svs-order.js", "calc/data.js", "calc/engine.js", "calc/share.js", "place.js", "plan.js", "rally.js", "addr.js", "joiner.js", "report.js"];
vm.runInContext(FILES.map(read).join("\n") + "\nglobalThis.E={readPlan,makeState,liveOf,tapFoe,assign,lateOf,goLate,cancelFoe,questionOf,answerOwn,freeOwn,busyOf,leftOut,markOpen,unOpen,queueOf,heroOf,orderOf,orderState,sweep,cuesOf,clockFrom,placeFor,onScreen,findGame,svsCallNudge,svsOrderLine,svsCallOf,readLink,addLineup,cleanLineups,solveLineup,ratioOf,luKey,luUrl,byId,rpFindTable,rpSpot,rpNum,rpCount,rpJudge,rpOrderOk,RP_ROWS,RP_MIN_PITCH,addrAt,siteBase};", ctx);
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
// ── 취소한 상대 때 이미 연 우리 집결 ──
// 우리 1 43초 · 우리 2 39초 · 우리 3 48초 행군. t초에 열면 t + 300 + 행군에 도착하고 그때 풀린다
{
  const us = s => s.st.rallies.filter(r => r.side === "us").map(r => r.name), who = x => x && x.rows.map(r => r.name);
  const ask = (s, t) => who(E.questionOf(s.st, s.ui, at(t)));
  const run = (open, t) => { const s = fresh(), a = E.tapFoe(s.st, s.ui, "c1", at(0)); for (const [id, sec] of open) E.markOpen(s.st, "A", id, at(sec)); E.cancelFoe(s.st, s.ui, a.rid, at(t)); return s; };
  const ALL = [["c6", 11], ["c4", 14], ["c5", 19]];
  { const s = run([], 5); eq([ask(s, 5), us(s), E.tapFoe(s.st, s.ui, "c1", at(6)).cl.items.length], [null, [], 3], "아무도 안 열었으면 묻지 않고 다음 콜에 셋 다 든다"); }
  for (const re of [false, true]) { const tag = re ? " (닫았다 열어도)" : "", R = s => re ? reopen(s) : s;
    { // 우리 3 만 11초에 열었다 → 359초에 풀린다. 30초에 취소하고 40초에 A 를 다시: 도착 395 → 397 · 398 → 397−343=54 · 398−339=59
      let s = R(run([["c6", 11]], 30)); const x = E.questionOf(s.st, s.ui, at(30)); eq([who(x), x.nm, x.foes, x.rows[0].wait], [["우리 3"], "적 A", [], 329], "연 우리 3 만 묻는다 · 329초 뒤 풀림" + tag);
      E.tapFoe(s.st, s.ui, "c1", at(40)); s = R(s); eq([q(s, 40), E.leftOut(s.st, s.st.calls[0]).map(c => c.name), ask(s, 40), us(s)], [[["우리 1", 54], ["우리 2", 59]], ["우리 3"], ["우리 3"], ["우리 3"]], "답을 안 하고 다시 누르면 진행 중과 같다 — 우리 3 이 빠졌다고 알리고 질문은 남는다" + tag);
      E.answerOwn(s.st, s.ui, E.questionOf(s.st, s.ui, at(41)).by, true, at(41)); eq([q(s, 41), us(s), ask(s, 41)], [[["우리 1", 54], ["우리 2", 59]], [], null], "늦게 답해도 풀리고, 이미 선 콜의 시각은 그대로" + tag); }
    { // 셋 다 397 · 398 · 399 → 우리 3 은 399−348=51
      let s = R(run([["c6", 11]], 30)); E.answerOwn(s.st, s.ui, E.questionOf(s.st, s.ui, at(31)).by, true, at(31)); s = R(s); eq([us(s), ask(s, 31)], [[], null], "우리 집결도 취소 — 바로 풀린다" + tag);
      const r = E.tapFoe(s.st, s.ui, "c1", at(40)); eq([q(s, 40), r.out, E.leftOut(s.st, r.cl)], [[["우리 3", 51], ["우리 1", 54], ["우리 2", 59]], [], []], "다시 누르면 셋 다 51 · 54 · 59" + tag); }
    { let s = R(run([["c6", 11]], 30)); E.answerOwn(s.st, s.ui, E.questionOf(s.st, s.ui, at(31)).by, false, at(31)); s = R(s); eq([us(s), ask(s, 31)], [["우리 3"], null], "우리 집결은 진행 중 — 그대로 남고 더 묻지 않는다" + tag);
      eq(E.tapFoe(s.st, s.ui, "c1", at(40)).out.map(o => o.id), ["c6"], "진행 중이면 다음 콜에서 빠진다" + tag); }
    { // 신고된 경우: 셋 다 열고(359 · 357 · 358초에 풀림) 30초에 취소, 40초에 다시
      let s = R(run(ALL, 30)); eq(ask(s, 30), ["우리 3", "우리 1", "우리 2"], "연 셋을 묻는다" + tag); const r = E.tapFoe(s.st, s.ui, "c1", at(40)); s = R(s);
      const b = () => E.busyOf(s.st, s.ui, s.ui.asks[0], at(45)); eq([r.ask, b().map(x => [x.name, x.wait])], ["free", [["우리 1", 312], ["우리 2", 313], ["우리 3", 314]]], "쓸 리더 없음 — 누가 몇 초 뒤 풀리는지" + tag);
      const one = b()[0]; E.freeOwn(s.st, s.ui, [one.rid], at(45)); eq([us(s), b().map(x => x.name), ask(s, 45)], [["우리 3", "우리 2"], ["우리 2", "우리 3"], ["우리 3", "우리 2"]], "그 자리에서 우리 1 만 푼다" + tag);
      E.freeOwn(s.st, s.ui, b().map(x => x.rid), at(45)); s = R(s); const g = E.assign(s.st, s.ui, r.rid, "g1", at(45)); eq([!!g.cl, q(s, 45), us(s)], [true, [["우리 3", 51], ["우리 1", 54], ["우리 2", 59]], []], "나머지도 풀고 1조에 — 시간은 처음 누른 40초부터 51 · 54 · 59" + tag); }
    { // 질문이 떠 있는데 B 를 60초에: 도착 412 → 2조 414 · 415 → 414−341=73 · 415−336=79. 2조는 온전하고 질문도 그대로
      let s = R(run([["c6", 11]], 30)); const r = E.tapFoe(s.st, s.ui, "c2", at(60)); s = R(s); eq([q(s, 60), r.out, ask(s, 60), us(s)], [[["우리 5", 73], ["우리 4", 79]], [], ["우리 3"], ["우리 3"]], "다른 상대를 눌러도 그 콜은 온전하고 아무도 저절로 풀리지 않는다" + tag); }
  }
  { const s = run([["c6", 11]], 30); eq([ask(s, 358), ask(s, 359), E.sweep(s.st, s.ui, at(400)), Object.keys(s.ui.left)], [["우리 3"], null, true, []], "359초에 도착하면 질문도 사라진다"); }
  { const s = run(ALL, 30), l = JSON.parse(JSON.stringify(E.liveOf(s.st, s.ui))); delete l.left; const o = E.makeState(PLAN, l, 0); E.tapFoe(o.st, o.ui, "c1", at(40)); const b = E.busyOf(o.st, o.ui, o.ui.asks[0], at(40)); eq([ask(o, 40), b.length], [null, 3], "0.2.1 기록 — 묻지는 않지만 쓸 리더 없음에서 풀 수 있다"); E.freeOwn(o.st, o.ui, b.map(x => x.rid), at(40)); eq(us(o), [], "0.2.1 기록에서도 풀린다");
    const d = l => E.makeState(PLAN, {...JSON.parse(JSON.stringify(E.liveOf(s.st, s.ui))), left: l}, 0); eq([3, {r2: 1, zz: {foes: []}}, {r2: {nm: 5, by: 1, foes: "x"}}].map(l => Object.keys(d(l).ui.left)), [[], [], []], "깨진 기록은 버린다"); }
  // ── 같이 받던 콜: 조가 없던 C(0초 → 338)를 2조가 B(5초 → 357)와 함께 받는다. 우리 5 18초 → 359, 우리 4 24초 → 360
  for (const re of [false, true]) { const tag = re ? " (닫았다 열어도)" : "", R = s => re ? reopen(s) : s; let s = fresh(); const c = E.tapFoe(s.st, s.ui, "c3", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(5)); E.assign(s.st, s.ui, c.rid, "g2", at(6)); E.markOpen(s.st, s.st.calls[0].cid, "c8", at(18)); s = R(s);
    E.cancelFoe(s.st, s.ui, b.rid, at(19)); s = R(s); const x = E.questionOf(s.st, s.ui, at(19)); eq([who(x), x.foes, us(s), s.ui.asks.length], [["우리 5"], [c.rid], ["우리 5"], 1], "B 취소 — 우리 5 는 아직 오는 C 도 받는 집결이라고 알린다" + tag);
    eq(E.busyOf(s.st, s.ui, s.ui.asks[0], at(19)).map(y => [y.name, y.wait, y.foes]), [["우리 5", 340, [c.rid]]], "조를 고르는 화면에서도 같은 표시" + tag);
    const k = reopen(s); E.answerOwn(k.st, k.ui, x.by, false, at(20)); eq(E.questionOf(k.st, k.ui, at(20)), null, "진행 중"); E.cancelFoe(k.st, k.ui, c.rid, at(21)); const y = E.questionOf(k.st, k.ui, at(21)); eq([who(y), y.nm, y.foes], [["우리 5"], "적 C", []], "C 까지 취소하면 받을 상대가 없으니 다시 묻는다" + tag);
    E.answerOwn(s.st, s.ui, x.by, true, at(20)); eq([us(s), E.assign(s.st, s.ui, c.rid, "g2", at(20)).ask], [[], "late"], "취소하면 풀리고 C 는 0초부터 센다(340−341 → 이미 늦음)" + tag); }
  // ── 밀린 콜: A 0초 → 355 · B 4초 → 356 → 1조 · 2조 모두 358
  for (const re of [false, true]) { const tag = re ? " (닫았다 열어도)" : "", R = s => re ? reopen(s) : s, setup = () => { const s = fresh(), a = E.tapFoe(s.st, s.ui, "c1", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(4)); return [s, a, b]; };
    { let [s, a, b] = setup(); E.markOpen(s.st, "A", "c6", at(12)); E.markOpen(s.st, "B", "c8", at(17)); s = R(s); E.cancelFoe(s.st, s.ui, b.rid, at(18)); eq(ask(s, 18), ["우리 5"], "B 취소 — 2조의 우리 5 만 묻고, A 를 받는 1조의 우리 3 은 묻지 않는다" + tag);
      E.answerOwn(s.st, s.ui, E.questionOf(s.st, s.ui, at(18)).by, true, at(18)); eq([us(s), s.st.calls.length, q(s, 18)], [["우리 3"], 1, [["우리 1", 15], ["우리 2", 20]]], "우리 5 만 풀리고 1조 콜은 그대로" + tag); }
    { let [s, a, b] = setup(); E.markOpen(s.st, "A", "c6", at(12)); s = R(s); E.cancelFoe(s.st, s.ui, a.rid, at(13)); s = R(s); const x = E.questionOf(s.st, s.ui, at(13)); eq([who(x), x.foes, q(s, 13)], [["우리 3"], [b.rid], [["우리 5", 17], ["우리 4", 23]]], "A 취소 — B 뒤로 밀렸던 우리 3 은 B 도 받는 집결 · 2조 카운트다운은 그대로" + tag);
      E.answerOwn(s.st, s.ui, x.by, true, at(14)); eq([us(s), q(s, 14)], [[], [["우리 5", 17], ["우리 4", 23]]], "취소해도 2조는 그대로" + tag); }
  }
  { // 나중에 건 B 가 먼저 닿는 경우: A 0초 → 355, B 2초 → 354. 2조도 맨 뒤 A 를 받아 357 → 우리 5 는 16초. B 만 취소하면 우리 5 는 A 도 받는 집결
    const s = fresh(), a = E.tapFoe(s.st, s.ui, "c1", at(0)), b = E.tapFoe(s.st, s.ui, "c2", at(2)); E.markOpen(s.st, b.cl.cid, "c8", at(16)); E.cancelFoe(s.st, s.ui, b.rid, at(17)); const x = E.questionOf(s.st, s.ui, at(17)); eq([who(x), x.nm, x.foes], [["우리 5"], "적 B", [a.rid]], "B 취소 — 우리 5 는 A 도 받는 집결"); }
  { // 진행 중인 콜의 리더는 어떤 값이 와도 풀리지 않는다 · 콜에 묶인 리더는 풀리는 시각만
    const s = fresh(); E.tapFoe(s.st, s.ui, "c1", at(0)); const r = E.markOpen(s.st, "A", "c6", at(11)); E.freeOwn(s.st, s.ui, [r.id], at(12)); eq(us(s), ["우리 3"], "진행 중인 콜의 집결은 풀지 않는다");
    s.st.cities.find(c => c.id === "c3").grp = "g1"; E.tapFoe(s.st, s.ui, "c3", at(60)); eq(E.busyOf(s.st, s.ui, s.ui.asks[0], at(60)).map(x => [x.name, x.rid, x.cid, x.wait]), [["우리 1", null, "A", 297], ["우리 2", null, "A", 298], ["우리 3", null, "A", 299]], "다른 콜에 든 리더 — 풀리는 시각 357 · 358 · 359"); }
  { // 다시 열면 집결 번호가 앞 번호부터 다시 쓰인다. 그래도 앞에 취소한 콜의 리더와 섞이지 않는다
    // C 도 1조. A(r1) 0초 → 355, 우리 3(r2) 11초, C(r3) 12초 → 350 은 A 를 받는 1조 콜이 같이 받는다. A · C 를 취소하고 다시 열면 B 가 또 r3 이다
    const p = JSON.parse(JSON.stringify(PLAN)); p.cities[2].grp = "g1"; let s = fresh(p); const a = E.tapFoe(s.st, s.ui, "c1", at(0)); E.markOpen(s.st, "A", "c6", at(11)); const c = E.tapFoe(s.st, s.ui, "c3", at(12));
    E.cancelFoe(s.st, s.ui, a.rid, at(28)); E.cancelFoe(s.st, s.ui, c.rid, at(29)); s = E.makeState(p, JSON.parse(JSON.stringify(E.liveOf(s.st, s.ui))), 0);
    const n = E.tapFoe(s.st, s.ui, "c2", at(60)); eq(n.rid, c.rid, "번호가 다시 쓰였다"); E.markOpen(s.st, n.cl.cid, "c8", at(73)); E.cancelFoe(s.st, s.ui, n.rid, at(74)); const x = E.questionOf(s.st, s.ui, at(74)); eq([who(x), x.nm], [["우리 5"], "적 B"], "방금 취소한 콜의 리더만 묻는다"); E.answerOwn(s.st, s.ui, x.by, true, at(75)); eq([us(s), ask(s, 75)], [["우리 3"], ["우리 3"]], "그 리더만 풀리고 앞의 질문은 남는다"); }
  { // 연속 취소: 가장 최근 것부터 묻고, 답한 것만 풀린다. B 60초 → 2조 우리 5 73초
    const s = run([["c6", 11]], 30), b = E.tapFoe(s.st, s.ui, "c2", at(60)); E.markOpen(s.st, b.cl.cid, "c8", at(73)); E.cancelFoe(s.st, s.ui, b.rid, at(80)); eq(ask(s, 80), ["우리 5"], "나중 질문이 먼저"); E.answerOwn(s.st, s.ui, E.questionOf(s.st, s.ui, at(81)).by, true, at(81)); eq([us(s), ask(s, 81)], [["우리 3"], ["우리 3"]], "앞의 질문은 남아 있다"); }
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
// ── 리포트: 표 찾기 (지어낸 상자) ──
{
  // 실제 그림의 비율: 줄 간격 P, 값은 가운데에서 ±3.18P, 병력 수는 첫 줄의 2.16P 위
  const boxes = (o = {}) => { const P = o.P || 90, cx = o.cx || 1900, y0 = o.y0 || 600, out = [], add = (x, y, w, h, n) => out.push({x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2, n});
    for (let r = o.from || 0; r < (o.to || 12); r++) for (const c of [0, 1, 2]) if (!(o.hide || []).includes(r + ":" + c)) add(cx + (c - 1) * 3.18 * P + (o.jit || 0) * ((r * 7 + c * 3) % 5 - 2), y0 + r * P + (o.jit || 0) * ((r * 5 + c) % 5 - 2), c === 1 ? 1.9 * P : 1.75 * P, .42 * P, r + ":" + c);
    if (!o.noTroop) [-4.83, -3.15, -1.45, 1.48, 3.17, 4.86].forEach((x, i) => { if (i !== o.gap) add(cx + x * P, y0 - 2.16 * P, P, .3 * P, "t" + i); });
    for (let i = 0; i < (o.noise || 0); i++) add((i * 733) % 3800, (i * 389) % 2000, 60 + i * 13 % 200, 20 + i * 7 % 60, "x" + i);
    return out; };
  const names = t => t.cells && t.cells.map(l => l.map(b => b ? b.n : "-").join(" "));
  const full = Array.from({length: 12}, (_, r) => [0, 1, 2].map(c => r + ":" + c).join(" "));
  for (const [n, o] of [["보통", {}], ["작은 그림", {P: 37, cx: 700, y0: 250}], ["흔들린 상자", {jit: 5}], ["둘레에 다른 글자", {noise: 60}], ["병력 없음", {noTroop: 1}]]) { const t = E.rpFindTable(boxes(o)); eq(names(t), full, "표 찾기 — " + n); ok(Math.abs(t.p - (o.P || 90)) < 1 && Math.abs(t.half - 3.18 * (o.P || 90)) < 4, "줄 간격 — " + n, [t.p, t.half]); }
  eq(names(E.rpFindTable([...boxes(), ...[-1, 1].map(k => ({x1: 1900 + k * 243 - 90, x2: 1900 + k * 243 + 90, y1: 600 + 1080 - 20, y2: 600 + 1080 + 20, n: "b" + k}))])), full, "표 바로 아래에 겹친 버튼(±2.7P)을 열셋째 줄로 세지 않는다");
  const hid = E.rpFindTable(boxes({hide: ["3:0", "7:2", "9:1"]})); eq([names(hid)[3], names(hid)[7], names(hid)[9]], ["- 3:1 3:2", "7:0 7:1 -", "9:0 - 9:2"], "가려진 칸은 비워 둔다");
  const edge = E.rpFindTable(boxes({hide: ["0:0", "11:2"]})); eq(edge.why ? edge : [names(edge)[0], names(edge)[11]], ["- 0:1 0:2", "11:0 11:1 -"], "첫 줄 · 끝 줄의 값이 가려져도 열두 줄을 센다");
  const sp = E.rpSpot(hid, 3, -1); ok(sp.x1 < 1900 - 3.18 * 90 && sp.x2 > 1900 - 3.18 * 90 && sp.y1 < 870 && sp.y2 > 870, "빠진 칸의 자리", sp);
  eq([E.rpFindTable(boxes({to: 8})), E.rpFindTable(boxes({from: 4}))].map(t => [t.why, t.rows]), [["part", 8], ["part", 8]], "줄이 모자라면 몇 줄인지 말한다"); eq(E.rpFindTable(boxes({to: 14})).why, "none", "열두 줄보다 길면 다른 표다");
  eq([[], boxes({to: 4}), boxes({noise: 80}).filter(b => b.n[0] === "x")].map(b => E.rpFindTable(b).why), ["none", "none", "none"], "표가 없는 화면");
}
// ── 리포트: 값 · 확인할 칸 ──
{
  eq(["+1234.5%", "+ 98.7 %", "1234.5%", "+1234.5", "+12345.6%", "+1,234.5%", "+1234.56%", "+1234%", "-12.3%", "+12O.4%", ""].map(E.rpNum), [1234.5, 98.7, null, null, null, null, null, null, null, null, null], "값의 꼴이 다르면 못 읽은 것이다");
  eq(["123,456", "1.234.567", "999", "0", "12,34", "1234", "12a"].map(E.rpCount), [123456, 1234567, 999, 0, null, null, null], "병력 수의 꼴");
  const mk = f => { const R = []; for (let i = 0; i < 24; i++) { const v = i % 2 ? 100.5 : 200.5; R.push({a: {t: `+${v}%`, c: .99}, b: {t: `+${v}%`, c: .99}, hue: i % 2 ? "r" : "g"}); } f && f(R); return E.rpJudge(R); }, why = r => r.map((c, i) => c.why && i + c.why).filter(Boolean);
  eq(why(mk()), [], "두 번 같게 읽고 색도 맞으면 통과"); eq(why(mk(R => { R[3].b.t = "+108.5%"; })), ["3differ"], "두 번 읽은 값이 다르다"); eq(why(mk(R => { R[3].a.t = "+1OO.5%"; })), ["3differ"], "한 번만 읽혔다");
  const un = mk(R => { R[5].a = null; R[5].b.t = "+%"; }); eq([why(un), un[5].v], [["5unread"], null], "못 읽은 칸은 값이 없다"); eq(why(mk(R => { R[8].a.c = .79; })), ["8faint"], "흐린 글자"); eq(why(mk(R => { R[8].a.c = R[8].b.c = .8; })), [], "문턱은 0.8");
  eq(why(mk(R => { R[2].hue = "r"; R[3].hue = "g"; })), ["2color", "3color"], "색이 뒤집힌 줄은 둘 다"); eq(why(mk(R => { R[2].hue = ""; })), ["2color", "3color"], "색을 모르면 확인");
  eq(why(mk(R => { R[2].a.t = R[2].b.t = "+20.5%"; })), ["2color", "3color"], "두 번 똑같이 잘못 읽어도 높고 낮음이 뒤집히면 색에서 걸린다"); eq(why(mk(R => { R[2].a.t = R[2].b.t = "+100.5%"; R[2].hue = "r"; })), [], "같은 값 · 같은 색");
  const nm = i => "x" + (i % 4 === 3 ? " HP" : " ATK"); ok(E.rpOrderOk(Array.from({length: 12}, (_, i) => nm(i))) && !E.rpOrderOk(Array.from({length: 12}, (_, i) => nm(i + 1))) && !E.rpOrderOk(Array.from({length: 11}, (_, i) => nm(i))), "HP 가 4 · 8 · 12번째 줄이 아니면 순서를 믿지 않는다");
  eq([E.RP_ROWS.length, E.RP_ROWS[0], E.RP_ROWS[11]], [12, {t: "방패병", s: "공격력"}, {t: "궁병", s: "HP"}], "줄 이름");
  // 두 주소 칸(시뮬레이터 · 계산기)의 규칙: http 는 이 컴퓨터만 · https 는 적은 대로
  const at = s => { const r = E.addrAt(s); return r && [r.host, r.far]; };
  for (const [s, want] of [["http://localhost:3000/ko", ["localhost:3000", false]], ["http://127.0.0.1:81/ko#a", ["127.0.0.1:81", false]], ["https://localhost:3001/ko", ["localhost:3001", false]], ["https://example.com", ["example.com", true]], ["https://sim.example.com:8443/ko?a=1#b", ["sim.example.com:8443", true]], ["https://example.com/@me", ["example.com", true]], ["https://localhost.example.com/", ["localhost.example.com", true]]]) eq(at(s), want, "받는 주소 — " + s);
  for (const s of ["http://example.com/ko", "http://localhost.example.com/ko", "http://localhost:3000@example.com/", "http://192.168.0.2:3001/ko", "https://me:pw@example.com/", "https://me@example.com/", "https://@example.com/", "https://localhost\\@example.com/", "https://", "https:example.com", "https://exa mple.com", "https://example.com:99999/", "example.com", "javascript:alert(1)", "file:///c:/a.html", "", undefined, null, 3]) eq(at(s), null, "안 받는 주소 — " + s);
  const all = ["addr.js", "reader.js", "report.js", "ocr-worker.js", "background.js", "helper.js", "helper.html"].map(read).join("\n"); ok(!/능력치 보너스/.test(all) && /속성 버프/.test(all), "표 이름은 속성 버프"); ok(!/executeScript|XMLHttpRequest|WebSocket|sendBeacon|clipboard\.read/.test(all), "넣는 코드 · 통신 · 클립보드 읽기 없음");
  ok([...all.matchAll(/https?:\/\/[^"'`\s)<]+/g)].every(x => /^http:\/\/localhost:3001\/ko|^https:\/\/alhena105\.github\.io\/wos-calc\//.test(x[0]) || x[0] === 'http://localhost…'), "적힌 주소는 내 컴퓨터와 우리 사이트뿐");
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
  const x = E.solveLineup(E.readLink(LINK).lu, S0); eq([x.sheet.length, x.sheet[0].cells, x.sheet[0].mul.toFixed(3)], [1, [["norah"], ["norah"], ["norah"], ["hendrik"]], want.toFixed(3)], "G8 시트 조합 노라×3 · 헨드릭 = 손계산 " + want.toFixed(3));
  // 60/40/0 제로니모 · 미야 · 브레들리에 패트릭(체력) · 헨드릭(적 방어↓): 둘 다 빈 버킷 25% → 고른 넷은 1.25² 이상
  const y = E.solveLineup(E.readLink(LINK.replace("48,4,48", "60,40,0")).lu, S0); ok(!y.sheet.length && /48\/4\/48/.test(y.near.join()) && y.mul >= 1.5625, "시트에 없는 병비는 없다고 하고 있는 병비를 알린다", [y.near, y.mul]);
  const z = E.solveLineup(E.readLink(LINK.replace("jeronimo,mia,bradley", "hank,fred,ligeia").replace("g=8", "g=99")).lu, S0); eq([z.sheet, z.near, z.pick.length], [[], [], 4], "시트에 없는 리더 — 행을 지어내지 않는다"); ok(/시트: 이 편성의 행 없음\n/.test(z.chat), "채팅용 글도 행 없음", z.chat);
}
// ── 조이너: 시트 원문(data.xlsx 에서 뽑은 정답지) 60행 · 사이트와 같은 답 ──
{
  const site = boot("ko", {URL});
  const comps = site.js("JSON.stringify(SHEET_COMPS.map(c=>({g:c.g,lb:c.lb,l:c.l,rs:c.rs})))"); let n = 0, miss = [], diff = [];
  JSON.parse(comps).forEach((c, i) => {
    const src = SHEET_RAW[i], want = src.j.map(t => SHEET_TOKENS[t]), l = c.l.map(a => a[0] || "");
    for (const m of ["rally", "defender"]) {
      const lu = E.readLink(`${S0}?m=${m}&l=${l}&w=10,10,10&r=${c.rs[0]}&g=${c.g}`).lu, x = E.solveLineup(lu, S0); n++;
      if (!x.sheet.some(s => JSON.stringify(s.cells) === JSON.stringify(want))) miss.push([src.lb, want, x.sheet.map(s => s.cells)]);
      const h = site.mode(m).leaders(...l).gcap(c.g).mine(c.rs[0]).render(); site.js("location.href=" + JSON.stringify(S0));
      const rec = h.slice(h.indexOf('id="rec"')), pic = [...rec.slice(0, rec.indexOf("</b></p>")).matchAll(/heroes\/(\w+)\.webp/g)].map(q => q[1]), mul = rec.match(/전투 배율 ×([\d.]+)/)[1];
      if (JSON.stringify([pic, mul, site.js("shareChat()")]) !== JSON.stringify([x.pick, x.mul.toFixed(3), x.chat])) diff.push([src.lb, m]);
    }
  });
  eq([n, miss.length, diff.length], [120, 0, 0], "시트 60행 × 공성 · 수성 — 시트 칸은 원본 시트와, 추천 · 배율 · 채팅용 글은 사이트와 같다"); if (miss.length || diff.length) console.log(JSON.stringify(miss.slice(0, 3)), diff.slice(0, 5));
  // 보유 조이너 — 링크에 없고, 사이트에서도 기본 계산 추천은 안 바꾼다. 채팅용 글에 🎒 줄만 더 붙는다
  site.mode("rally").leaders("jeronimo", "mia", "bradley").gcap(8).mine([48, 4, 48]).render(); const a = site.js("shareChat()"); site.js('OWN=["jessie","patrick"]'); site.render(); const b = site.js("shareChat()");
  eq([b.split("\n").filter(t => !a.includes(t)).length, /^🎒/.test(b.split("\n").find(t => !a.includes(t))), a === E.solveLineup(E.readLink(LINK).lu, S0).chat], [1, true, true], "보유 조이너는 🎒 줄 하나만 더한다 — 도우미 글은 보유를 안 담은 사이트와 같다");
}
// ── 화면의 버튼이 누구를 가리키나 (진짜 helper.js) ──
{
  const open = async (acts = [], store = {}) => { const w = await openHelper({plan: PLAN, ...store}, at(0)); for (const [s, r, a, v] of acts) { w.go(at(s)); if (!w.tap(r, a, v)) throw new Error("버튼 없음 " + a + " " + v); w.go(at(s)); } return w; };
  const step = (w, s, r, a, v) => { w.go(at(s)); const did = w.tap(r, a, v); w.go(at(s)); return did; };
  const rid = (w, n) => w.js(`(st.rallies.find(r=>r.side==="en"&&r.name===${JSON.stringify(n)})||{}).id`), foes = w => w.js('st.rallies.filter(r=>r.side==="en").map(r=>r.name).join()'), calls = w => w.js('st.calls.map(c=>svsGrpNm(svsGroup(st,c.grp))).join()');
  // 취소 버튼마다 [적힌 이름, 진짜 지울 상대] — 둘이 다르면 거짓말이다
  const undo = (w, r) => w.btns(r, "undo").map(b => { const real = w.js(`(svsRally(st,${JSON.stringify(b.v)})||{}).name`); return b.text.includes(real) ? real : `${b.text} ≠ ${real}`; });
  const both = w => [undo(w, "pip"), undo(w, "rally")], A = "적 A", B = "적 B", C = "적 C";
  // 적 A 0초(355 도착) → 적 B 1초(353 도착): B 가 먼저 닿아 두 콜이 따로 선다
  const two = [[0, "pip", "foe", "c1"], [1, "pip", "foe", "c2"]];
  { const w = await open([two[0]]); eq(both(w), [[A], [A]], "상대 하나 — 고르지 않아도 이름이 적힌 취소 하나"); step(w, 1, "pip", "undo"); eq([foes(w), calls(w)], ["", ""], "한 번에 취소"); }
  { const w = await open(two); eq(both(w), [[B], [B]], "안 골랐으면 마지막에 누른 상대"); eq(w.btns("rally", "sel").map(b => b.pressed), ["false", "false"], "안 고른 조는 고른 것처럼 보이지 않는다");
    step(w, 2, "rally", "sel", "A"); eq(both(w), [[A], [A]], "1조를 고르면 두 창 모두 적 A 취소"); eq(w.btns("rally", "sel").map(b => b.pressed), ["true", "false"], "고른 조");
    step(w, 3, "rally", "undo"); eq([foes(w), calls(w)], [B, "2조"], "고른 1조의 적 A 만 지운다"); eq(both(w), [[B], [B]], "남은 상대로 — 이름이 바뀐다"); }
  { const w = await open(two); step(w, 2, "pip", "aim", rid(w, A)); eq([both(w), w.btns("pip", "aim").map(b => [b.text, b.pressed])], [[[A], [A]], [["적 A 고름", "true"], ["적 B 진행 중", "false"]]], "작은 창 — 진행 중인 상대를 누르면 그 상대 취소"); eq(w.btns("rally", "push").map(b => b.v), ["A|-1", "A|1"], "도우미도 그 조를 보여 준다"); step(w, 3, "pip", "undo"); eq(foes(w), B, "작은 창에서 먼저 누른 상대 취소"); }
  // 셋 — 처음 · 가운데 · 마지막
  for (const [n, name] of [[0, A], [1, B], [2, C]]) for (const r of ["pip", "rally"]) {
    const w = await open(two); step(w, 2, "pip", "foe", "c3");
    eq(undo(w, "pip"), [C], "조 없음 — 묻는 상대의 취소"); if (n < 2) { step(w, 3, r, "aim", rid(w, name)); ok(undo(w, r).includes(name) && undo(w, "pip").includes(C), `묻는 동안에도 ${name} 취소가 나온다`, both(w)); const b = w.btns(r, "undo").find(b => b.v === rid(w, name)); step(w, 4, r, "undo", b.v); } else step(w, 4, r, "undo", rid(w, C));
    eq(foes(w), [A, B, C].filter(x => x !== name).join(), `셋 중 ${name} 만 취소 (${r})`);
  }
  // 밀린 콜 — A 0초(355) · B 5초(357): 1조는 적 B 뒤로 밀린다. 1조를 고르면 1조를 세운 적 A 를 지운다
  const late = [[0, "pip", "foe", "c1"], [5, "pip", "foe", "c2"]];
  { const w = await open(late); ok(w.btns("rally", "sel")[0].text.includes("적 A · 적 B"), "밀린 콜은 두 상대를 다 적는다", w.btns("rally", "sel").map(b => b.text));
    step(w, 6, "rally", "sel", "A"); eq(both(w), [[A], [A]], "밀린 1조 → 적 A"); ok(/1조 콜도 지움/.test(w.html("rally")) && /적 B 뒤에 도착하던 콜/.test(w.html("rally")), "무엇이 지워지는지 적는다"); step(w, 7, "rally", "undo"); eq([foes(w), calls(w)], [B, "2조"], "밀린 1조와 적 A 가 지워진다"); }
  { const w = await open(late); step(w, 6, "rally", "sel", "B"); eq(both(w), [[B], [B]], "2조 → 적 B"); ok(/2조 콜도 지움/.test(w.html("rally")) && /1조 콜은 앞당겨짐/.test(w.html("rally")), "1조는 돌아온다고 적는다"); step(w, 7, "pip", "undo"); eq([foes(w), calls(w), w.js("st.calls[0].vs===st.rallies[0].id")], [A, "1조", true], "2조만 지워지고 1조는 적 A 로"); }
  // 한 콜이 둘을 받는다 — 둘 다 1조. B 0초(352) · A 1초(356)면 둘째는 콜이 새로 안 서거나 앞의 콜이 옮겨 간다
  { const P = JSON.parse(JSON.stringify(PLAN)); P.cities[1].grp = "g1"; const w = await open([[0, "pip", "foe", "c1"], [1, "pip", "foe", "c2"]], {plan: P});
    eq([calls(w), both(w)], ["1조", [[B], [B]]], "콜 하나가 둘을 받는다"); ok(/1조 콜은 남음/.test(w.html("rally")), "같이 받는 상대만 지우면 콜은 남는다고 적는다"); step(w, 2, "pip", "aim", rid(w, A)); eq(both(w), [[A], [A]], "콜을 세운 적 A 를 고른다"); step(w, 3, "pip", "aim", rid(w, B)); step(w, 4, "pip", "undo"); eq([foes(w), calls(w)], [A, "1조"], "적 B 만 지워지고 1조는 남는다"); }
  // 고른 것은 저절로 안 바뀐다
  { const w = await open(two); step(w, 2, "rally", "sel", "A"); step(w, 3, "pip", "foe", "c3"); ok(undo(w, "rally").at(-1) === A && undo(w, "pip").join() === [C, A].join(), "고른 뒤 새 상대를 눌러도 고른 적 A 그대로 — 묻는 상대는 따로 적힌다", both(w));
    step(w, 4, "pip", "pick", w.btns("pip", "pick").find(b => !b.disabled)?.v || ""); eq(undo(w, "rally").at(-1), A, "조를 골라도 그대로"); for (let s = 5; s < 40; s += .5) w.go(at(s)); eq(undo(w, "rally").at(-1), A, "시간이 지나 다음 차례가 바뀌어도 그대로"); }
  { const w = await open([two[0], [1, "pip", "aim", ""]]); w.go(at(2)); w.tap("pip", "foe", "c2"); eq([undo(w, "pip"), w.btns("pip", "undo")[0].held], [[A], true], "고른 채 새 상대를 누른 직후 — 취소는 잠깐 쉰다"); w.tap("pip", "undo"); eq(foes(w), "적 A,적 B", "쉬는 동안의 누르기는 버린다"); w.go(at(3)); eq(w.btns("pip", "undo")[0].held, false, "곧 풀린다"); }
  // 고른 상대가 도착해 없어지면 이름이 바뀌고, 바뀐 직후의 누르기는 버린다
  { const w = await open([...two, [2, "rally", "sel", "B"]]); w.go(at(352.9)); eq(both(w), [[B], [B]], "도착 직전까지 그대로"); w.go(at(353.05)); eq([undo(w, "pip"), w.btns("pip", "undo")[0].held], [[A], true], "도착하면 남은 상대로 · 잠깐 쉰다"); w.tap("pip", "undo"); ok(foes(w).includes(A), "보던 버튼이 바뀐 순간의 누르기로는 안 지운다"); w.go(at(354)); w.tap("pip", "undo"); ok(!foes(w).includes(A), "그 뒤에는 한 번에"); }
  { const w = await open(two); step(w, 2, "pip", "undo"); eq(w.btns("pip", "undo")[0].held, true, "취소 뒤 같은 자리에 온 다른 상대의 취소도 잠깐 쉰다"); w.go(at(2.2)); w.tap("pip", "undo"); eq(foes(w), A, "이어 누른 손가락이 적 A 까지 지우지 않는다"); }
  { const w = await open(two); w.go(at(352.5)); const v = rid(w, B); ok(w.btns("pip", "aim").some(b => b.v === v), "도착 전에는 고를 수 있다"); w.go(at(353.1)); w.tap("pip", "foe", "c2"); eq(w.js('st.rallies.filter(r=>r.name==="적 B").length'), 1, "고르려던 순간 도착한 상대를 눌러도 새 집결로 세지 않는다"); }
  { const w = await open([...two, [20, "pip", "foe", "c3"]]); w.go(at(352.9)); w.go(at(353.1)); w.tap("pip", "foe", "c2"); eq(w.js('st.rallies.filter(r=>r.name==="적 B").length'), 1, "모두 진행 중이다가 하나만 도착해도 같다"); w.go(at(354)); w.tap("pip", "foe", "c2"); eq(w.js('st.rallies.filter(r=>r.name==="적 B").length'), 2, "그 뒤에는 새 집결로 센다"); }
  { const w = await open([...two, [2, "rally", "sel", "A"]]); for (let s = 300; s < 420; s += 5) w.go(at(s)); eq([w.js("st.calls.length"), w.js("ui.aim")], [0, null], "콜이 시간이 지나 끝나면 고른 것도 풀린다"); }
  { const w = await open([two[0], [1, "pip", "undo"]]); ok(w.tap("pip", "foe", "c1") && foes(w) === A, "취소하자마자 그 상대가 진짜로 걸어도 바로 센다"); }
  { const w = await open([two[0]]); w.js("for(const it of st.calls[0].items.slice())markOpen(st,'A',it.id,clockNow());draw()"); step(w, 1, "pip", "undo"); step(w, 2, "pip", "foe", "c1"); const n0 = w.btns("pip", "free").length; w.tap("pip", "free"); w.tap("pip", "free"); eq([n0, w.js('st.rallies.filter(r=>r.side==="us").length')], [4, 1], "묶인 리더는 연달아 바로 풀 수 있다"); }
  // 닫았다 다시
  { const w = await open([...two, [2, "rally", "sel", "A"]]), w2 = await openHelper(w.saved, at(5)); w2.go(at(5)); eq([both(w2), w2.btns("rally", "sel").map(b => b.pressed)], [[[A], [A]], ["true", "false"]], "다시 열어도 고른 것 그대로"); step(w2, 6, "pip", "undo"); eq(foes(w2), B, "다시 열고 취소");
    delete w.saved.live.aim; const w3 = await openHelper(w.saved, at(5)); w3.go(at(5)); eq(both(w3), [[B], [B]], "0.3.0 이 저장한 진행(고른 것 없음)도 그대로 열린다"); const w4 = await openHelper({...w.saved, live: {...w.saved.live, aim: {rid: "r99", cid: 7}}}, at(5)); w4.go(at(5)); eq(both(w4), [[B], [B]], "없는 상대를 가리키는 값은 버린다"); }
  { const w = await open([...two, [2, "rally", "sel", "A"], [3, "rally", "undo"], [5, "pip", "foe", "c1"]]); eq([w.js("st.calls.map(c=>c.cid).join()").split(",").sort().join(), undo(w, "pip"), w.btns("rally", "sel").map(b => b.pressed).includes("true")], ["A,B", [A], false], "콜 이름 A 가 다시 쓰여도 예전에 고른 것으로 보지 않는다"); }
  // 다른 버튼 — 복사 · −1/+1 · 열었음 · 되돌리기
  { const w = await open([...two, [2, "rally", "sel", "B"]]); eq([w.btns("rally", "copy").map(b => b.v), w.btns("rally", "push").map(b => b.v), w.btns("pip", "copy").map(b => [b.v, /2조/.test(b.text)])], [["B"], ["B|-1", "B|1"], [["B", true]]], "고른 2조의 복사 · −1/+1");
    step(w, 3, "pip", "copy"); step(w, 3, "pip", "copy", "B"); await null; const small = w.js("pip.document.clip"); ok(/^\[2조/.test(small), "작은 창 복사도 2조 오더", small);
    const L = w.js("st.calls.map(c=>c.land).join()").split(",").map(Number); step(w, 4, "rally", "push", "B|1"); eq(w.js("st.calls.map(c=>c.land).join()").split(",").map((x, i) => x - L[i]), [0, 1000], "+1초는 2조만"); }
  { const w = await open(two); ok(/1조|2조/.test(w.btns("pip", "copy")[0].text), "콜이 둘이면 작은 창 복사에 조 이름", w.btns("pip", "copy")); const u = w.js("queueOf(st,clockNow()).map(x=>x.cid+'|'+x.id+'|'+(x.start-st.rallies[0].t0)/1000).join()").split(",").map(x => x.split("|")), i = u.findIndex((x, i) => i && x[0] !== u[i - 1][0]);
    const t0 = +u[i][2]; w.go(at(t0 - .02)); const v0 = w.btns("rally", "push")[0].v; w.go(at(t0 + .02)); const p = w.btns("rally", "push")[0]; ok(p.v !== v0 && p.held && w.btns("pip", "open")[0].held, "안 골랐을 때 다음 차례로 넘어가며 조가 바뀐 버튼은 잠깐 쉰다", [v0, p]); w.tap("pip", "open"); eq(w.js('st.rallies.filter(r=>r.side==="us").length'), 0, "바뀐 순간의 「열었음」은 버린다"); w.go(at(t0 + .8)); w.tap("pip", "open"); eq(w.js('st.rallies.filter(r=>r.side==="us").map(r=>r.city).join()'), u[i][1], "그 뒤에는 보이는 사람을 연다"); }
  // 상대가 많아도 작은 창에서 전부 고를 수 있다
  { const P = {...PLAN, cities: PLAN.cities.concat([...Array(7)].map((_, i) => ({...city("c" + (11 + i), "en", "더 " + i, 50, 9 + i), y: 1})))}, w = await openHelper({plan: P}, at(0)); w.go(at(0)); for (const c of ["c1", "c2", "c3", "c11", "c12", "c13", "c14", "c15", "c16", "c17"]) w.js(`tapFoe(st,ui,"${c}",clockNow())`); w.js("draw()"); const seen = new Set(); for (let i = 0; i < 6; i++) { w.btns("pip", "aim").forEach(b => seen.add(b.v)); w.go(at(1 + i)); w.tap("pip", "page"); } eq(seen.size, 10, "열 명이 동시에 걸어도 작은 창에서 전부 고를 수 있다"); }
  { const w = await open([[0, "pip", "foe", "c3"], [1, "pip", "foe", "c2"]]); eq(undo(w, "pip"), [C, B], "묻는 중에 마지막에 누른 적 B 도 고르지 않고 바로 취소"); step(w, 2, "pip", "undo", rid(w, B)); eq([foes(w), undo(w, "pip")], [C, [C]], "적 B 만 취소"); }
  // 시뮬레이터 주소
  { const w = await open(); w.js('tab("s")'); await w.js("rep.s='none',Promise.resolve()"); eq([w.js("SIM"), w.main.getElementById("sim").value], ["http://localhost:3001/ko", "http://localhost:3001/ko"], "안 바꾼 사람은 새 기본 주소"); const w2 = await open([], {set: {sound: true, clock: 0, sim: "http://localhost:3000/ko"}}); w2.js('tab("s")'); eq(w2.main.getElementById("sim").value, "http://localhost:3000/ko", "직접 넣은 주소는 그대로"); 
    // 주소를 고쳐 적기 — 어디로 가는지 한 줄. 멈춤(1초)은 여기서 손으로 흘린다
    const field = (w, k = "sim") => { const e = w.main.getElementById(k), F = w.main.getElementById(k + "Far"), T = []; w.ctx.setTimeout = f => T.push(f); w.ctx.clearTimeout = n => { if (n) T[n - 1] = null; }; const fire = (el, t) => { for (const f of el.on[t] || []) f({target: e}); };
      return {see: () => [e.value, w.saved.set && w.saved.set[k], F.textContent], note: () => w.js("note?note.text:''"), put: v => { e.value = v; w.js("note=null"); fire(e, "input"); }, rest: () => { T.splice(0).forEach(f => f && f()); return new Promise(setImmediate); }, leave: () => { fire(e, "change"); return new Promise(setImmediate); }, shut: () => { fire(w.main, "visibilitychange"); return new Promise(setImmediate); }}; };
    const LOCAL = "저장됨 · 이 컴퓨터(localhost:3001)로 보냅니다", GO = "저장됨 · 값이 example.com 로 갑니다", f = field(w), type = async v => { f.put(v); await f.leave(); return [...f.see(), f.note()]; };
    eq(f.see()[2], LOCAL, "처음 주소도 어디인지 적는다"); eq(await type(" https://example.com/ko#x "), [" https://example.com/ko#x ", "https://example.com/ko#x", GO, ""], "https 주소를 저장하고 알린다");
    let r = await type("http://example.com/ko"); eq(r.slice(0, 3), ["https://example.com/ko#x", "https://example.com/ko#x", GO], "http 는 되돌린다"); ok(/이 컴퓨터 주소만/.test(r[3]), "까닭", r[3]); r = await type("https://me:pw@example.com/"); ok(r[1] === "https://example.com/ko#x" && /비밀번호/.test(r[3]) && !/pw/.test(r[3]), "비밀번호가 든 주소", r);
    eq((await type("http://localhost:3005/ko")).slice(1), ["http://localhost:3005/ko", "저장됨 · 이 컴퓨터(localhost:3005)로 보냅니다", ""], "이 컴퓨터로 돌아온다"); await type("https://example.com/"); eq((await type("")).slice(1), ["", LOCAL, ""], "비우면 처음 주소");
    // 칸을 안 떠나도 저장한다
    { const w = await open(); w.js('tab("s")'); const f = field(w); f.put("https://example.co"); eq(f.see().slice(1), [undefined, "저장 전…"], "적는 중에는 저장하지 않고 그렇게 적는다"); f.put("https://example.com/ko"); eq(f.see()[1], undefined, "이어 적으면 앞의 멈춤은 무효"); await f.rest(); eq([f.see(), f.note()], [["https://example.com/ko", "https://example.com/ko", GO], ""], "멈추면 저장한다");
      for (const v of ["https://", "http://example.com/ko", "https://me:pw@example.com/", ""]) { f.put(v); await f.rest(); await f.shut(); eq([f.see().slice(0, 2), f.note()], [[v, "https://example.com/ko"], ""], "못 쓰는 글은 저장도 되돌리기도 안 한다 — " + v); } f.put("https://"); ok(/^저장 안 됨/.test(f.see()[2]), "저장 안 됐다고 적는다", f.see()[2]);
      f.put("https://sim.example.com/ko"); await f.shut(); eq(f.see()[1], "https://sim.example.com/ko", "멈추기 전에 창을 닫아도 저장한다"); f.put("https://sim.example.co"); w.js('tab("p")'); eq(f.see()[1], "https://sim.example.co", "탭을 떠나면 칸의 글 그대로 — 보내기 옆의 주소와 칸이 어긋나지 않는다");
      w.js('tab("s")'); const was = w.ctx.chrome.storage.local.set; w.ctx.chrome.storage.local.set = async () => { throw new Error("full"); }; f.put("https://example.com/b"); await f.rest(); await f.rest(); ok(/^저장하지 못했습니다/.test(f.see()[2]), "저장이 막히면 저장됨이라고 하지 않는다", f.see()[2]); w.ctx.chrome.storage.local.set = was; f.put("https://example.com/c"); await f.rest(); await f.rest(); eq(f.see().slice(1), ["https://example.com/c", GO], "다시 되면 저장됨"); }
    const w3 = await open([], {set: {sound: true, clock: 0, sim: "https://example.com/ko"}}); w3.js('tab("s")'); eq(w3.main.getElementById("simFar").textContent, GO, "다시 열어도 안내가 있다"); const w4 = await open([], {set: {sound: true, clock: 0, sim: "http://example.com/ko"}}); w4.js('tab("s")'); ok(/^쓸 수 없는 주소/.test(w4.main.getElementById("simFar").textContent), "저장된 주소를 쓸 수 없으면 설정에서도 말한다"); w4.js('tab("p")'); eq([w4.saved.set.sim, w4.js("note?note.text:''")], ["http://example.com/ko", ""], "안 고쳤으면 그대로 둔다");
    eq(w3.main.getElementById("ver").textContent, JSON.parse(read("manifest.json")).version, "설정에 버전 — manifest 와 같다");
    eq(["example.com", "a.example.com:8443", "a-very-long-simulator-name.tools.example.com:8443"].map(h => w.js(`shortHost("${h}")`)), ["example.com", "a.example.com:8443", "a-very-lo…ols.example.com:8443"], "긴 이름은 가운데를 줄인다 — 끝이 남는다");
    ok(read("README.md").includes("localhost:3001/ko") && !read("README.md").includes("localhost:3000"), "설명서 주소");
  // 계산기 주소 → 링크의 앞부분. 끝의 / · 딸려 온 ?tab=svs · # 과 상관없이 같은 곳
  for (const [s, want] of [[S0, S0], ["https://example.com", "https://example.com/"], ["https://example.com/", "https://example.com/"], ["https://example.com?tab=svs", "https://example.com/"], ["https://example.com/calc", "https://example.com/calc/"], ["https://example.com/calc/", "https://example.com/calc/"], ["https://example.com/calc?tab=svs", "https://example.com/calc/"], ["https://example.com/calc/?tab=svs#x", "https://example.com/calc/"], ["https://example.com/calc#a?b/", "https://example.com/calc/"], ["https://example.com/calc/index.html?tab=svs", "https://example.com/calc/index.html"], ["https://calc.example.com:8443/v1.2", "https://calc.example.com:8443/v1.2/"], ["http://localhost:8080/x", "http://localhost:8080/x/"], ["http://example.com/calc/", null], ["https://me:pw@example.com/", null], ["example.com/calc", null], ["", null]]) eq(E.siteBase(s), want, "계산기 주소 — " + s);
  // 탭마다 아래 링크 — 처음 주소 · 바꾼 주소(/ 있음 · 없음 · ?tab=svs) · 못 쓰는 주소
  { const Q = LINK.slice(S0.length), LU = [E.readLink(LINK).lu], foot = w => { const f = w.main.getElementById("foot"), b = w.main.getElementById("footBad"); return f.hidden ? [b.hidden ? "숨김" : b.textContent, f.href || null] : [f.textContent, f.href, ...(b.hidden ? [] : ["버튼도 보인다"])]; };
    const tabs = async (more, lineups = LU) => { const w = await open([], {lineups, set: {sound: true, clock: 0, ...more}}), o = {}; for (const v of "rjps") { w.js(`tab("${v}")`); o[v] = foot(w); } return o; };
    const want = (base, sim = "http://localhost:3001/ko", q = Q) => ({r: ["플래너 열기 ↗", base + "?tab=svs"], j: ["편성 계산기 열기 ↗", base + q], p: ["시뮬레이터 열기 ↗", sim], s: ["플래너 열기 ↗", base + "?tab=svs"]});
    eq(await tabs({}), want(S0), "탭마다 링크 — 처음 주소"); eq(await tabs({site: ""}, []), want(S0, undefined, ""), "편성이 없으면 계산기 첫 화면");
    for (const site of ["https://example.com/calc/", "https://example.com/calc", "https://example.com/calc?tab=svs", "https://example.com/calc/?tab=svs#x"]) eq(await tabs({site, sim: "https://sim.example.com/ko?a=1#wosr1=AAAA"}), want("https://example.com/calc/", "https://sim.example.com/ko?a=1"), "탭마다 링크 — " + site);
    eq(await tabs({site: "https://example.com/calc"}, []), want("https://example.com/calc/", undefined, ""), "바꾼 주소 · 편성 없음");
    const NO = ["계산기 주소를 쓸 수 없음 — 고치기", null], NOS = ["시뮬레이터 주소를 쓸 수 없음 — 고치기", null], SIM0 = ["시뮬레이터 열기 ↗", "http://localhost:3001/ko"];
    for (const site of ["http://example.com/calc/", "https://me:pw@example.com/", "example.com", 5]) eq(await tabs({site}), {r: NO, j: NO, p: SIM0, s: NO}, "못 쓰는 계산기 주소 — 처음 사이트를 몰래 열지 않는다 " + site);
    eq(await tabs({sim: "http://example.com/ko"}), {...want(S0), p: NOS}, "못 쓰는 시뮬레이터 주소");
    // 버튼은 설정의 그 칸으로
    for (const [v, k, more] of [["r", "site", {site: "http://example.com/"}], ["j", "site", {site: "http://example.com/"}], ["p", "sim", {sim: "http://example.com/"}]]) { const w = await open([], {lineups: LU, set: {sound: true, clock: 0, ...more}}); let at = ""; w.main.getElementById(k).focus = () => { at = k; }; w.js(`tab("${v}")`); w.js("DO.fixaddr()"); eq([w.js("view"), at, w.main.getElementById(k).value, /^쓸 수 없는 주소/.test(w.main.getElementById(k + "Far").textContent), /주소를 쓸 수 없습니다/.test(w.js("note.text")), w.saved.set[k]], ["s", k, "http://example.com/", true, true, "http://example.com/"], "버튼 → 설정의 그 칸 — " + v); }
    // 채팅용 글의 링크는 설정과 상관없이 공개 주소 — 설정에 적은 주소는 글 어디에도 없다. 아래 링크는 설정의 주소
    for (const [site, base] of [[undefined, S0], ["https://calc.example.com/x/", "https://calc.example.com/x/"], ["http://calc.example.com/x/", null], ["https://me:pw@calc.example.com/", null], ["calc.example.com", null]]) { const w = await open([], {lineups: LU, set: {sound: true, clock: 0, site}}); w.js('tab("j")'); w.js("DO.chat('',0,document.defaultView)"); await new Promise(setImmediate); const t = w.main.clip;
      eq([t.split("\n").at(-1), t.match(/https?:/g).length, /example|me:pw/.test(t), w.js("note.text"), foot(w)[1]], ["🔗 " + S0 + Q, 1, false, "채팅용 글을 복사했습니다", base && base + Q], "채팅용 글은 공개 주소 · 아래 링크는 설정의 주소 — " + site); }
    // 붙여넣기는 어느 주소의 링크든
    for (const b of [S0, "https://example.com/calc/"]) for (const site of [undefined, "https://example.com/calc"]) { const w = await open([], {set: {sound: true, clock: 0, site}}); w.js('tab("j")'); w.main.getElementById("linkText").value = b + Q; w.js("linkAdd()"); eq([w.saved.lineups.length, w.main.getElementById("foot").href], [1, (site ? "https://example.com/calc/" : S0) + Q], `${b} 의 링크를 넣고 ${site || "처음 주소"} 로 연다`); }
    eq([E.readLink("https://example.com/calc?tab=svs", "https://example.com/calc/").err, E.readLink("https://example.com/calc", "https://example.com/calc/").err, E.readLink("https://example.com/other", "https://example.com/calc/").err], ["플래너 주소입니다", "주소에 편성이 들어 있지 않습니다", "편성 링크가 아닙니다"], "편성 없는 주소의 까닭 — 바꾼 주소도 알아본다");
    // 저장하는 길은 시뮬레이터 칸과 같다 · 서로 건드리지 않는다
    { const w = await open(); w.js('tab("s")'); const f = field(w, "site"), GO = "저장됨 · example.com 로 열립니다"; eq(f.see(), [S0, undefined, "저장됨 · alhena105.github.io 로 열립니다"], "처음 값은 공개 주소"); f.put("https://example.co"); eq(f.see().slice(1), [undefined, "저장 전…"], "적는 중"); f.put("https://example.com/calc?tab=svs"); await f.rest(); eq([f.see(), foot(w)[1]], [["https://example.com/calc?tab=svs", "https://example.com/calc?tab=svs", GO], "https://example.com/calc/?tab=svs"], "멈추면 저장하고 아래 링크도 바뀐다");
      f.put("http://example.com/"); await f.rest(); eq([f.see()[1], /^저장 안 됨/.test(f.see()[2]), foot(w)[1]], ["https://example.com/calc?tab=svs", true, "https://example.com/calc/?tab=svs"], "못 쓰는 글은 저장하지 않는다"); await f.leave(); eq([f.see()[0], /이 컴퓨터 주소만/.test(f.note())], ["https://example.com/calc?tab=svs", true], "떠나면 까닭을 말하고 되돌린다");
      f.put("https://b.example.com/"); await f.shut(); eq(f.see()[1], "https://b.example.com/", "창을 닫아도 저장"); f.put("https://c.example.com/"); w.js('tab("r")'); eq([f.see()[1], foot(w)[1], w.saved.set.sim], ["https://c.example.com/", "https://c.example.com/?tab=svs", undefined], "탭을 떠나도 저장 · 시뮬레이터 주소는 그대로"); w.js('tab("s")'); f.put(""); await f.leave(); eq(foot(w)[1], S0 + "?tab=svs", "비우면 처음 주소");
      const was = w.ctx.chrome.storage.local.set; w.ctx.chrome.storage.local.set = async () => { throw new Error("full"); }; f.put("https://example.com/b"); await f.rest(); await f.rest(); eq([/^저장하지 못했습니다/.test(f.see()[2]), /^저장됨/.test(w.main.getElementById("simFar").textContent)], [true, true], "저장이 막히면 그 칸만 그렇게 적는다"); w.ctx.chrome.storage.local.set = was; }
    ok(!/href="http/.test(read("helper.html")) && ["helper.js", "reader.js", "joiner.js", "plan.js", "background.js", "report.js", "helper.html"].every(f => !/github\.io/.test(read(f))), "공개 주소는 addr.js 의 처음 값 하나뿐"); } }
}
// ── 권한과 약속 ──
{
  const m = JSON.parse(read("manifest.json")); eq(m.permissions, ["storage", "activeTab"], "권한은 storage · activeTab 둘"); ok(!["host_permissions", "optional_permissions", "optional_host_permissions", "content_scripts", "web_accessible_resources", "externally_connectable"].some(k => k in m), "사이트 권한 · 넣는 코드 없음"); eq(m.content_security_policy, {extension_pages: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'"}, "통신은 확장 자신의 파일만 · 늘어난 것은 WASM 하나");
  eq([m.commands.report.suggested_key.default, !!m.commands.report.global], ["Ctrl+Shift+2", false], "리포트 단축키는 브라우저 안에서만");
  const code = readdirSync(X).filter(f => /\.(js|html)$/.test(f)).map(read).join("\n");
  ok(!/XMLHttpRequest|WebSocket|sendBeacon|EventSource|chrome\.scripting|executeScript|playwos|\.(url|title)\b(?!\s*=)/.test(code), "통신 · 주소 읽기 코드가 없다", (code.match(/.{20}\.(url|title)\b(?!\s*=).{20}/) || [])[0]);
  eq(code.match(/\bfetch\([^)]*/g), ['fetch("ocr/" + f'], "가져오기는 폴더 안의 인식 파일뿐"); eq([(code.match(/captureVisibleTab/g) || []).length, /captureVisibleTab/.test(read("background.js"))], [1, true], "화면을 찍는 곳은 한 곳");
  eq((read("background.js").match(/\bshoot\(tab, (true|false)\)/g) || []).length, 2, "찍는 때는 버튼과 단축키 둘뿐");
  eq(stale(), [], "extension/calc 가 src 와 같다");
  ok(/^extension\/ocr\/$/m.test(readFileSync(join(X, "..", ".gitignore"), "utf8")) && Object.values(OCR).every(f => /^[0-9a-f]{64}$/.test(f.sha) && (f.npm || /\/v\d+\.\d+\.\d+\//.test(f.url))), "인식 파일은 저장소에 안 올리고 버전 · 해시를 고정한다"); ok(Object.keys(OCR).filter(f => /^LICENSE|^NOTICE/.test(f)).every(f => read("THIRD-PARTY.txt").includes(f)), "라이선스 안내");
  ok(!/점검용/.test(read("README.md") + read("helper.html")), "설명서와 화면이 배포하지 않는 확장을 지우라고 하지 않는다");
}
console.log(`\n${"=".repeat(62)}\n통과 ${pass} · 실패 ${fails.length}`); if (fails.length) process.exit(1);
