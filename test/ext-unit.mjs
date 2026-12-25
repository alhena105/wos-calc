// 브라우저 확장(extension/)의 시각 계산 · 배치 가져오기 · 창 자리 검사.
// 기대값은 전부 손으로 셌다(집결 300초 + 행군). 엔진 함수로 기대값을 만들지 않는다.
//   node test/ext-unit.mjs
import {readFileSync, readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {stale} from "../tools/build-extension.mjs";

const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
const read = f => readFileSync(join(X, f), "utf8");
let pass = 0; const fails = [];
const ok = (c, name, got) => { if (c) pass++; else { fails.push(name); console.log("❌ " + name + (got === undefined ? "" : " — " + JSON.stringify(got))); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);

const ctx = vm.createContext({console});
const FILES = ["shim.js", "calc/svs-data.js", "calc/svs-engine.js", "calc/svs-order.js", "place.js", "plan.js", "rally.js"];
vm.runInContext(FILES.map(read).join("\n") + "\nglobalThis.E={readPlan,makeState,liveOf,tapFoe,assign,lateOf,goLate,cancelFoe,markOpen,unOpen,queueOf,heroOf,orderOf,orderState,sweep,cuesOf,clockFrom,placeFor,onScreen,findGame,svsCallNudge,svsOrderLine,svsCallOf};", ctx);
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
// ── 권한과 약속 ──
{
  const m = JSON.parse(read("manifest.json")); eq(m.permissions, ["storage"], "권한은 storage 하나"); ok(!["host_permissions", "optional_permissions", "optional_host_permissions", "content_scripts", "web_accessible_resources", "externally_connectable"].some(k => k in m), "사이트 권한 · 넣는 코드 없음"); ok(/connect-src 'none'/.test(m.content_security_policy.extension_pages), "통신 막음");
  const code = readdirSync(X).filter(f => /\.(js|html)$/.test(f)).map(read).join("\n");
  ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|chrome\.scripting|captureVisibleTab|executeScript|playwos|\.(url|title)\b(?!\s*=)/.test(code), "통신 · 화면 읽기 · 주소 읽기 코드가 없다", (code.match(/.{20}\.(url|title)\b(?!\s*=).{20}/) || [])[0]);
  eq(stale(), [], "extension/calc 가 src 와 같다"); ok(!/조이너|리포트/.test(read("helper.html") + read("helper.js")), "아직 안 만든 기능의 탭이 없다");
}
console.log(`\n${"=".repeat(62)}\n통과 ${pass} · 실패 ${fails.length}`); if (fails.length) process.exit(1);
