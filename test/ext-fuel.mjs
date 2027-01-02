// 확장의 주유 타이밍 — 계산 · 카랠과 같이 쓰기 · 화면의 버튼 · 알림 · 닫았다 열기.
// 기대값은 전부 손으로 셌다(상대 도착 = 누른 때 + 집결 300초 + 상대 행군 · 내 출발 = 상대 도착 + 여유 − 내 행군). 이름과 숫자는 지어낸 것이다.
//   node test/ext-fuel.mjs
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
vm.runInContext(["shim.js", "calc/svs-data.js", "calc/svs-engine.js", "calc/svs-order.js", "plan.js", "rally.js", "fuel.js"].map(read).join("\n") + "\nglobalThis.E={newFuel,fuelSec,fuelClean,fuelMarch,fuelShow,fuelFoes,fuelAdd,fuelDel,fuelTap,fuelSync,fuelMirror,fuelCancel,fuelSweep,fuelRows,fuelHero,fuelTarget,fuelDiff,fuelCue,fuelPhase,fuelUnplan,makeState,liveOf,tapFoe,cancelFoe,sweep};", ctx);
const E = ctx.E, T = Date.UTC(2026, 0, 1, 12, 0, 0), at = s => T + s * 1000, J = o => JSON.parse(JSON.stringify(o));
const city = (id, side, name, march, x, grp = null) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp});
const PLAN = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1, cities: [city("c1", "en", "적 A", 55, 0, "g1"), city("c2", "en", "적 B", 52, 1), city("c4", "us", "우리 1", 43, 4)], groups: [{id: "g1", name: "1조", ids: ["c4"]}]};
const none = () => E.makeState(null, null, 0), fuel = (more = {}) => Object.assign(E.newFuel(), {off: 40, on: 32, foes: [{id: "m1", name: "가", march: 52}, {id: "m2", name: "나", march: 38}], seq: 2}, more);
// 행마다 [이름, 상태, 출발 시각(초), 지금 출발하면(보냈으면 보낸 부대가) 상대 도착 몇 초 뒤인가]
const rows = (fu, s) => E.fuelRows(fu, at(s)).map(x => [x.run.name, x.state, x.leave == null ? null : (x.leave - T) / 1000, x.diff == null ? null : Math.round(x.diff * 10) / 10]);

// ── 계산 ──
{ const {st} = none(), fu = fuel(); eq([fu.slack, fu.lead], [1, 10], "여유 1초 · 준비 알림 10초가 기본");
  E.fuelTap(st, fu, "m1", at(0)); // 도착 0+300+52=352 → 353−40=313
  eq(rows(fu, 0), [["가", "wait", 313, -312]], "보통 — 상대 52초 · 나 40초"); eq(rows(fu, 313), [["가", "now", 313, 1]], "제때 나가면 1초 뒤 도착");
  eq(rows(fu, 302.9)[0][1], "wait", "10.1초 전"); eq(rows(fu, 303)[0][1], "soon", "10초 전부터 곧"); eq(rows(fu, 315.9)[0][1], "now", "3초까지 지금");
  fu.pets = true; eq(rows(fu, 0), [["가", "wait", 321, -320]], "펫 있음 32초 → 353−32=321"); fu.pets = false; eq(rows(fu, 0)[0][2], 313, "다시 펫 없음");
  fu.slack = 3; eq(rows(fu, 0)[0][2], 315, "여유 3초"); }
{ const {st} = none(), fu = fuel({off: 90}); E.fuelTap(st, fu, "m2", at(0)); // 도착 338 → 339−90=249: 상대가 아직 집결 중일 때 나간다
  eq([rows(fu, 0), E.fuelPhase(fu.runs[0], at(249))], [[["나", "wait", 249, -248]], "gather"], "내 행군이 상대보다 길다 — 상대가 집결 중일 때 출발"); }
{ const {st} = none(), fu = fuel({off: 400}); E.fuelTap(st, fu, "m2", at(0)); // 339−400=−61: 누른 순간 이미 61초 늦었다 → 400−338=62초 뒤
  eq(rows(fu, 0), [["나", "late", -61, 62]], "누른 순간 이미 지남 — 숨기지 않는다"); eq(E.fuelHero(E.fuelRows(fu, at(0))).diff, 62, "크게 보이는 것도 그 차이"); }
{ const {st} = none(), fu = fuel(); E.fuelTap(st, fu, "m1", at(0)); eq(rows(fu, 320), [["가", "late", 313, 8]], "7초 지남 — 지금 출발하면 320+40−352=8초 뒤"); eq(rows(fu, 381.9).length, 1, "상대가 도착하고도 30초는 남는다"); eq(rows(fu, 382).length, 0, "그 뒤 사라진다"); }
eq([8, 1.1, 0, -.1, -3].map(E.fuelDiff), ["상대 도착 8초 뒤 도착", "상대 도착 1초 뒤 도착", "상대와 같은 순간 도착", "상대보다 1초 먼저 도착", "상대보다 3초 먼저 도착"], "차이 글 — 0.1초라도 먼저면 먼저라고 적는다");
// 남은 시간으로 맞추기
{ const {st} = none(), fu = fuel(), r = E.fuelTap(st, fu, "m1", at(100)); E.fuelSync(fu, r.id, "g", "3:20", at(110)); // 110+200=310 집결 끝 → 362 도착 → 363−40=323
  eq(rows(fu, 110), [["가", "wait", 323, -212]], "집결 남은 3:20"); E.fuelSync(fu, r.id, "m", "45", at(330)); // 375 도착 → 376−40=336
  eq([rows(fu, 330), E.fuelPhase(fu.runs[0], at(330))], [[["가", "soon", 336, -5]], "march"], "행군 중 남은 45초"); E.fuelSync(fu, r.id, "m", "1:10", at(330)); eq([rows(fu, 330)[0][2], E.fuelPhase(fu.runs[0], at(330))], [361, "march"], "적어 둔 행군(52초)보다 많이 남았어도 그 시간이 맞다");
  for (const [how, v, why] of [["g", "5:30", "5:00 까지"], ["g", "", "처럼"], ["m", "4:75", "처럼"], ["m", "abc", "처럼"], ["m", "-3", "처럼"]]) ok((E.fuelSync(fu, r.id, how, v, at(330)).err || "").includes(why) && rows(fu, 330)[0][2] === 361, `못 읽는 시간은 까닭만 말하고 그대로 — ${how} ${v}`); }
eq([E.fuelSec("4:32", 900, true), E.fuelSec("272", 900, true), E.fuelSec("39.4", 900, false), E.fuelSec("39.4", 900, true), E.fuelSec("0", 900, true), E.fuelSec("901", 900, true), E.fuelSec("1e2", 900, true)], [272, 272, 39, 40, null, null, null], "시간 읽기 — 내 행군은 내림 · 상대는 올림(둘 다 내 출발이 늦어지는 쪽)");
eq(["45", "1:05", "0:45", "00:45", "00:01:05", "1：05", " 1:05 ", "15:00", "", "1:5", "1:60", "1:", "0:00", "15:01", "1:00:00", "45초", "-5"].map(v => E.fuelSec(v, 900, false)), [45, 65, 45, 45, 65, 65, 65, 900, null, null, null, null, null, null, null, null, null], "내 행군 시간 — 초 · 분:초 · 앞에 00: 이 붙은 시:분:초. 나머지는 지어내지 않는다");
eq([null, 9, 59, 60, 65, 900].map(E.fuelShow), ["", "9", "59", "1:00", "1:05", "15:00"], "칸에 다시 넣는 글 — 1분부터 분:초");
{ const {st} = none(), fu = fuel(), r = E.fuelTap(st, fu, "m1", at(0)); E.fuelSync(fu, r.id, "m", "4:32", at(28)); E.fuelSync(fu, r.id, "g", "4:30", at(30)); eq([rows(fu, 30)[0][2], E.fuelPhase(fu.runs[0], at(290)), E.fuelPhase(fu.runs[0], at(310))], [313, "gather", "march"], "「행군 중」을 잘못 눌렀다가 「집결 중」으로 바로잡으면 제자리 — 30+270+52=352"); }
{ const {st} = none(), fu = fuel(); E.fuelAdd(fu, "다", "25"); const id = fu.foes[2].id, r = E.fuelTap(st, fu, id, at(0)); E.fuelAdd(fu, "다", "52"); eq(rows(fu, 1)[0][2], 313, "행군을 고쳐 적으면 세고 있는 집결도 고친다 — 352+1−40"); E.fuelSync(fu, r.id, "m", "30", at(310)); E.fuelAdd(fu, "다", "60"); eq(rows(fu, 311)[0][2], 301, "도착까지 남은 시간으로 맞춘 뒤에는 그 시간이 먼저 — 340+1−40"); }
{ const {st} = none(), fu = fuel(); E.fuelTap(st, fu, "m1", at(0)); eq([E.fuelDel(fu, "m1", at(1)), fu.foes.length, E.fuelDel(fu, "m2", at(1)), fu.foes.length], [false, 2, true, 1], "세고 있는 상대는 목록에서 못 지운다 — 고르거나 취소할 길이 없어진다"); }
// 상대 둘
{ const {st} = none(), fu = fuel(); E.fuelTap(st, fu, "m1", at(0)); E.fuelTap(st, fu, "m2", at(4)); // 가 352 → 313 · 나 4+338=342 → 303
  eq(rows(fu, 4), [["나", "wait", 303, -298], ["가", "wait", 313, -308]], "나중에 건 상대가 먼저 도착하면 그쪽이 먼저"); const hero = s => (E.fuelHero(E.fuelRows(fu, at(s))) || {run: {}}).run.name;
  eq([4, 295, 304, 305.9, 306.5, 313, 317].map(hero), ["나", "나", "나", "나", "가", "가", "가"], "큰 숫자 — 가장 급한 것 → 지나면 다음 것");
  fu.runs[1].sent = at(303 + 40); eq([hero(304), rows(fu, 304)], ["가", [["가", "soon", 313, -8], ["나", "sent", 303, 1]]], "보낸 것은 아래로 · 보낸 부대의 차이가 남는다");
  eq(E.fuelTap(st, fu, "m1", at(10)), null, "진행 중인 상대는 다시 세지 않는다"); E.fuelCancel(st, null, fu, fu.runs[1].id, at(10)); eq(rows(fu, 10).map(r => r[0]), ["가"], "취소하면 그것만 사라진다"); ok(E.fuelTap(st, fu, "m2", at(11)), "취소한 상대를 바로 다시 셀 수 있다"); }
{ const {st} = none(), fu = fuel(); E.fuelTap(st, fu, "m1", at(0)); E.fuelTap(st, fu, "m2", at(0)); // 나 299 · 가 313
  eq([302.5, 303].map(s => E.fuelHero(E.fuelRows(fu, at(s))).run.name), ["나", "가"], "방금 지난 것은 다음 것이 10초 앞으로 오면 자리를 내준다"); }
// 내 행군
{ const fu = fuel({off: null, on: null}); eq([{}, {off: 41}, {off: 41, pets: true}, {off: 41, on: 33, pets: true}, {off: 41, bad: {off: true, on: false}}, {off: 41, bad: {off: false, on: true}}].map(x => E.fuelMarch({...fu, ...x})), [null, 41, null, 33, null, 41], "직접 적은 시간만 쓴다 — 지금 펫 쪽이 비었거나 못 읽는 글이면 모르는 것");
  const {st} = none(); E.fuelTap(st, fu, "m1", at(0)); eq(rows(fu, 0), [["가", "none", null, null]], "내 행군을 모르면 출발 시각을 지어내지 않는다"); }
// 상대 적기
{ const fu = E.newFuel(); eq([E.fuelAdd(fu, " ", "50").err, E.fuelAdd(fu, "가", "").err, E.fuelAdd(fu, "가", "50.2").foe.march, E.fuelAdd(fu, "가", "55").old, fu.foes.length, fu.foes[0].march], ["상대 이름을 적으세요", "행군 시간을 초로 적으세요 (1~900)", 51, true, 1, 55], "적기 · 같은 이름이면 고친다"); for (let i = 0; i < 20; i++) E.fuelAdd(fu, "x" + i, "50"); eq(fu.foes.length, 12, "열두 명까지"); }

// ── 카랠과 같이 쓰기 ──
const both = () => ({...E.makeState(J(PLAN), null, 0), fu: fuel({foes: []})});
const ticker = ({st, ui, fu}) => s => { E.sweep(st, ui, at(s)); E.fuelSweep(fu, at(s)); E.fuelMirror(st, fu, at(s)); };
{ const {st, ui, fu} = both(); E.tapFoe(st, ui, "c1", at(0)); eq([E.fuelMirror(st, fu, at(0)), E.fuelMirror(st, fu, at(1)), rows(fu, 1)], [true, false, [["적 A", "wait", 316, -314]]], "카랠에서 누르면 저절로 — 355 도착 → 356−40=316 · 한 번만 가져온다");
  eq(E.fuelTap(st, fu, "c1", at(2)), null, "주유에서 또 누르지 않아도 된다"); E.cancelFoe(st, ui, st.rallies[0].id, at(5)); E.fuelMirror(st, fu, at(5)); eq(rows(fu, 5), [], "카랠에서 취소하면 여기서도 사라진다"); }
{ const {st, ui, fu} = both(); E.tapFoe(st, ui, "c1", at(0)); E.fuelMirror(st, fu, at(0)); const r = E.fuelCancel(st, ui, fu, fu.runs[0].id, at(5)); eq([r.both, st.rallies.length, st.calls.length, fu.runs.length, E.fuelMirror(st, fu, at(5))], [true, 0, 0, 0, false], "여기서 취소하면 카랠의 콜까지 지운다"); }
{ const {st, ui, fu} = both(); E.fuelTap(st, fu, "c1", at(0)); eq([st.rallies.length, st.calls.length], [0, 0], "주유에서 누른 것은 카랠 콜을 세우지 않는다"); E.tapFoe(st, ui, "c1", at(3)); E.fuelMirror(st, fu, at(3)); eq([fu.runs.length, rows(fu, 3)[0][2]], [1, 316], "먼저 누른 시각으로 하나만 센다"); E.cancelFoe(st, ui, st.rallies[0].id, at(5)); E.fuelMirror(st, fu, at(5)); eq(fu.runs.length, 0, "카랠에서 취소하면 그것도 사라진다"); }
{ const w = both(), {st, ui, fu} = w, tick = ticker(w); E.tapFoe(st, ui, "c1", at(0)); E.fuelMirror(st, fu, at(0)); E.fuelSync(fu, fu.runs[0].id, "g", "5:00", at(60)); // 카랠은 355, 진짜는 60+300+55=415
  tick(61); eq([(st.rallies.find(r => r.side === "en").t0 - T) / 1000, rows(fu, 61)[0][2]], [0, 376], "맞춘 시각은 주유에만 — 카랠은 그대로");
  for (let s = 62; s <= 390; s++) tick(s); eq([st.rallies.length, rows(fu, 390)[0][3]], [0, 15], "카랠 쪽이 먼저 끝나도 취소로 보지 않는다 — 390+40−415"); for (let s = 391; s < 445; s++) tick(s); eq(fu.runs.length, 1, "제 도착 30초 뒤까지"); tick(445); eq(fu.runs.length, 0, "그때 끝난다"); }
{ const w = both(), {st, ui, fu} = w, tick = ticker(w); E.tapFoe(st, ui, "c1", at(0)); E.fuelMirror(st, fu, at(0)); E.fuelSync(fu, fu.runs[0].id, "m", "10", at(20)); // 앞당겨 맞춤: 30 도착. 카랠은 355
  for (let s = 21; s < 390; s++) { tick(s); if (s === 100) eq(rows(fu, 100).length, 0, "앞당겨 맞춘 것이 끝났다"); } eq(E.fuelRows(fu, at(354)).length, 0, "그 뒤 카랠의 같은 집결을 새로 세지 않는다"); }
{ const {st, ui, fu} = both(); fu.foes = fuel().foes; E.fuelTap(st, fu, "c2", at(0)); E.fuelTap(st, fu, "m1", at(0)); E.tapFoe(st, ui, "c1", at(0)); E.fuelMirror(st, fu, at(0)); E.fuelUnplan(fu); eq(rows(fu, 1).map(r => r[0]), ["가"], "새 배치 — 옛 배치의 상대는 지우고 직접 적은 상대는 계속 센다"); }
{ const {st, ui, fu} = both(); E.fuelTap(st, fu, "c1", at(0)); E.tapFoe(st, ui, "c1", at(100)); E.fuelMirror(st, fu, at(100)); eq([fu.runs.length, rows(fu, 100)[0][2]], [1, 416], "한참 뒤 카랠에서 다시 눌렀으면 새로 건 집결이다 — 100+355+1−40"); }
{ const {st, ui, fu} = both(), said = []; E.fuelTap(st, fu, "c1", at(100)); E.fuelSync(fu, fu.runs[0].id, "g", "3:20", at(110)); // 110+200+55=365 도착
  E.tapFoe(st, ui, "c1", at(115)); E.fuelMirror(st, fu, at(115), t => said.push(t)); eq([fu.runs.length, rows(fu, 115)[0][2], said.length, E.fuelClean(J(fu)).runs[0].fix], [1, 326, 1, true], "맞춰 둔 시간은 카랠에서 나중에 눌러도 그대로 — 365+1−40 · 알린다");
  E.cancelFoe(st, ui, st.rallies[0].id, at(120)); E.fuelMirror(st, fu, at(120)); eq(rows(fu, 120), [], "그 뒤 카랠에서 취소하면 같이 사라진다"); }

// ── 알림 ──
{ const {st} = none(), fu = fuel(), rang = {}, log = []; E.fuelTap(st, fu, "m1", at(0)); for (let i = 0; i < 3300; i++) { const c = E.fuelCue(fu, rang, at(i / 10)); if (c) log.push([c, i / 10]); } eq(log, [["ready", 303], ["go", 313]], "10초 전 한 번 · 출발 순간 한 번"); }
{ const {st} = none(), fu = fuel(), rang = {}, log = []; E.fuelTap(st, fu, "m1", at(0)); const c = s => { const x = E.fuelCue(fu, rang, at(s)); if (x) log.push([x, s]); }; fu.pets = true; c(312); fu.pets = false; c(312.1); c(313); fu.pets = true; c(313.1); c(321); eq(log, [["ready", 312], ["go", 313], ["go", 321]], "펫을 바꿔 차례가 옮겨 가도 출발 알림을 빠뜨리지 않는다"); }
{ const {st} = none(), fu = fuel(), rang = {}; E.fuelTap(st, fu, "m1", at(0)); fu.runs[0].sent = at(300); eq([303, 313].map(s => E.fuelCue(fu, rang, at(s))), [null, null], "보낸 것은 울리지 않는다"); fu.runs[0].sent = null; eq(E.fuelCue(fu, rang, at(330)), null, "한참 지난 것을 뒤늦게 울리지 않는다"); }

// ── 저장값 ──
{ const bad = E.fuelClean({off: "x", on: 5000, slack: -1, lead: 1e9, pets: 1, foes: [{id: "m1", name: "가", march: 50}, {id: "m1", name: "나", march: 50}, {id: "z", name: "다", march: 50}, null], runs: [{id: "f7", foe: "m1", name: "가", march: 52, at: at(0), land: at(352)}, {id: "f8", march: 52, at: at(0)}, 3], aim: "f9"});
  eq([bad.off, bad.on, bad.slack, bad.lead, bad.pets, bad.foes.length, bad.runs.length, bad.aim, bad.seq], [null, null, 1, 10, false, 1, 1, null, 7], "깨진 저장값은 버린다"); eq([null, 5, "x", []].map(v => J(E.fuelClean(v))), Array(4).fill(J(E.newFuel())), "못 읽으면 처음 상태"); const f = fuel({slack: 0, pets: true}); eq(J(E.fuelClean(J(f))), J(f), "저장한 그대로 돌아온다");
  // 0.6.1 까지의 저장값 — 적어 둔 시간은 이어 쓰고, 자리로만 고른 사람은 적게 한다(표의 값을 적은 값인 척하지 않는다)
  const old = {...J(fuel({off: 41, on: 33, slack: 2, lead: 15})), spot: "2-1", bad: undefined}, now = E.fuelClean(old), only = E.fuelClean({...old, off: null, on: null}); eq([now.off, now.on, now.slack, now.lead, now.foes.length, "spot" in now], [41, 33, 2, 15, 2, false], "전 버전의 행군 시간 · 설정 · 상대"); eq([E.fuelMarch(only), only.slack, only.foes.length], [null, 2, 2], "자리로만 골랐던 저장값"); }

// ── 화면 (진짜 helper.js) ──
{
  const F = J(fuel()), open = async (store = {}) => { const w = await openHelper({fuel: F, set: {sound: true, clock: 0, mode: "f"}, ...store}, at(0)); w.go(at(0)); return w; }, step = (w, s, r, a, v) => { w.go(at(s)); const did = w.tap(r, a, v); w.go(at(s)); return did; };
  const undo = (w, r) => w.btns(r, "fundo").map(b => b.text), text = h => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "), hero = w => w.js("fuelHero(fuelRows(fuel,clockNow())).run.name");
  const num = (w, r, k) => { w.js(`paint(${r === "pip" ? "pip.document.body,fuelPip" : '$("fuelOut"),fuelHtml'},clockNow())`); return w.js(`NUM[${JSON.stringify(k)}]`); };
  { const w = await open(); eq([w.js("view"), w.js("plan")], ["f", null], "배치가 없어도 쓴다 · 마지막에 본 주유 탭으로 연다"); eq(w.btns("fuel", "ffoe").map(b => b.text), ["가 행군 52초", "나 행군 38초"], "상대 버튼");
    step(w, 0, "fuel", "ffoe", "m1"); step(w, 4, "pip", "ffoe", "m2"); eq([num(w, "fuel", "fh"), num(w, "pip", "fh")], ["4:59", "4:59"], "두 창의 큰 숫자 — 나 303−4=299초"); eq([undo(w, "fuelEnd"), undo(w, "pip")], [["↶ 나 취소"], ["↶ 나 취소"]], "안 골랐으면 마지막에 누른 상대의 취소");
    step(w, 5, "pip", "faim"); eq([undo(w, "fuelEnd"), undo(w, "pip"), w.main.getElementById("fixName").textContent], [["↶ 가 취소"], ["↶ 가 취소"], "가"], "누르면 그 상대로 바뀐다 — 맞추기 칸도");
    eq([w.saved.fuel.runs.length, w.saved.fuel.aim], [2, w.js("fuel.aim")], "누를 때마다 저장"); const w2 = await openHelper(w.saved, at(60)); w2.go(at(60)); eq([w2.js("fuelRows(fuel,clockNow()).map(x=>Math.round(x.wait))"), undo(w2, "pip"), w2.js("[fuel.off,fuel.on]")], [[243, 253], ["↶ 가 취소"], [40, 32]], "닫았다 열어도 이어서 센다 · 행군 시간도 그대로");
    step(w, 302, "pip", "fpet"); eq([w.saved.fuel.pets, num(w, "pip", "fh")], [true, "9"], "작은 창에서 한 번에 펫 전환 — 나 343−32=311"); step(w, 302, "pip", "fpet"); step(w, 303, "pip", "fsent"); eq([hero(w), /나 보냄 · 상대 도착 1초 뒤 도착/.test(text(w.html("fuel")))], ["가", true], "보냈음 → 다음 상대가 크게");
    step(w, 304, "fuel", "fback"); eq(hero(w), "나", "잘못 눌렀으면 되돌린다"); w.go(at(320)); eq([/지금 출발하면/.test(text(w.html("pip"))), num(w, "pip", "fd"), num(w, "pip", "fh")], [true, "상대 도착 8초 뒤 도착", "+7초"], "지나면 지금 출발할 때의 차이"); }
  { const w = await open(); step(w, 0, "fuel", "ffoe", "m1"); step(w, 1, "fuel", "faim"); w.go(at(2)); w.tap("fuel", "ffoe", "m2"); eq([undo(w, "fuelEnd"), undo(w, "pip"), w.btns("pip", "fundo")[0].held], [["↶ 가 취소"], ["↶ 가 취소"], true], "고른 채 새 상대를 누르면 취소는 잠깐 쉰다"); w.tap("pip", "fundo"); eq(w.js("fuel.runs.length"), 2, "쉬는 동안의 누르기는 버린다"); step(w, 3, "pip", "fundo"); eq(w.js("fuel.runs.map(r=>r.name).join()"), "나", "그 뒤 고른 것만 취소"); }
  { const w = await open(), e = w.main.getElementById("fixLeft"); step(w, 0, "fuel", "ffoe", "m1"); e.on.focus.forEach(f => f()); e.value = "3:"; step(w, 100, "fuel", "ffoe", "m2"); e.value = "3:20"; w.go(at(110)); w.js("FUEL_DO.fsync('g',clockNow());draw()"); eq([w.js("fuel.runs.map(r=>(r.land-fuel.runs[0].at)/1000)"), e.value, w.js("note.text")], [[362, 438], "", "가 — 집결 3:20 남은 것으로 맞췄습니다"], "적는 사이 다른 상대가 걸어도 적기 시작한 상대를 맞춘다 — 110+200+52"); }
  { const w = await open(), e = w.main.getElementById("fixLeft"), type = v => { e.value = v; e.on.input.forEach(f => f()); }; step(w, 0, "fuel", "ffoe", "m1"); e.on.focus.forEach(f => f()); type("3:"); step(w, 100, "fuel", "ffoe", "m2"); type(""); type("4:50"); w.go(at(110)); eq(w.main.getElementById("fixName").textContent.includes("나"), true, "적던 것을 지우고 새로 적으면 마지막에 누른 상대"); }
  { const w = await openHelper({plan: PLAN, fuel: F}, at(0)), e = w.main.getElementById("fixLeft"), land = () => w.js("fuel.runs.map(r=>r.land)").map(x => (x - T) / 1000); w.js('tab("f")'); step(w, 100, "fuel", "ffoe", "c1"); e.value = "3:20"; w.go(at(110)); w.js("FUEL_DO.fsync('g',clockNow());saveFuel();draw()"); w.js('tab("r")'); step(w, 115, "rally", "foe", "c1"); w.go(at(116));
    eq([land(), /맞춘 시간 그대로/.test(w.js("note.text"))], [[365], true], "화면 — 맞춰 둔 시간은 카랠에서 눌러도 그대로이고 알린다"); }
  { const w = await openHelper({plan: PLAN, fuel: F}, at(0)); w.js('tab("f")'); step(w, 0, "fuel", "ffoe", "c1"); w.js('tab("r")'); step(w, 100, "rally", "foe", "c1"); w.go(at(101)); eq([w.js("fuel.runs.length"), /다시 셉니다/.test(w.js("note.text"))], [1, true], "화면 — 새로 건 집결로 바꾸면 알린다"); }
  { const w = await open(), e = w.main.getElementById("fixLeft"), name = () => w.main.getElementById("fixName").textContent, sync = (s, v) => { e.on.focus.forEach(f => f()); e.value = v; e.on.input.forEach(f => f()); w.go(at(s)); w.js("FUEL_DO.fsync('g',clockNow());saveFuel();draw()"); };
    step(w, 0, "fuel", "ffoe", "m1"); sync(10, "4:50"); step(w, 20, "fuel", "ffoe", "m2"); eq([name(), undo(w, "fuelEnd"), undo(w, "pip")], ["나", ["↶ 나 취소"], ["↶ 나 취소"]], "맞추고 나면 놓는다 — 다음에 누른 상대가 맞추기와 취소의 대상"); sync(30, "4:50"); eq(w.js("fuel.runs.map(r=>(r.land-fuel.runs[0].at)/1000)"), [352, 358], "둘째 상대를 맞춰도 첫째는 그대로 — 30+290+38");
    step(w, 31, "fuel", "faim"); sync(32, "4:28"); eq([w.js("fuel.runs[0].id===fuel.aim"), name()], [true, "가"], "눌러서 고른 상대는 맞춘 뒤에도 고른 채다"); }
  { const w = await open(); step(w, 0, "fuel", "ffoe", "m1"); w.js("FUEL_DO.fdel('m1',clockNow())"); ok(w.js("fuel.foes.length") === 2 && /먼저 취소/.test(w.js("note.text")), "세고 있는 상대를 지우려 하면 까닭을 말한다"); }
  { const w = await open(), txt = w.main.getElementById("planText"); w.js("plan=" + JSON.stringify(PLAN) + ";rebuild(null);draw()"); step(w, 1, "fuel", "ffoe", "c2"); txt.value = JSON.stringify(PLAN); w.js("apply()"); eq([w.js("fuel.runs.length"), /지워집니다/.test(w.main.getElementById("planHint").textContent)], [1, true], "주유에서 세는 배치 상대가 있어도 새 배치 전에 묻는다"); w.js("apply()"); eq(w.js("fuel.runs.length"), 0, "한 번 더 누르면 지운다"); }
  // 적는 칸
  { const w = await open({fuel: null}), e = id => w.main.getElementById(id), fire = (id, t, v) => { if (v !== undefined) e(id).value = v; for (const f of e(id).on[t] || []) f({target: e(id), key: "Enter", preventDefault() {}}); return e(id).value; };
    ok(/상대를 먼저 적으세요/.test(w.html("fuel")) && !e("fuelAdd").hidden, "처음 — 적는 칸이 열려 있다"); fire("addName", "input", "<b>가"); fire("addMarch", "keydown", "52"); eq([w.saved.fuel.foes.map(f => [f.name, f.march]), /&#60;b&#62;가/.test(w.html("fuel"))], [[["<b>가", 52]], true], "이름 · 행군 → Enter · 이름은 적은 글자 그대로");
    const need = () => e("fMyNote").hidden ? "" : e("fMyNote").textContent, runs = () => w.js("fuel.runs.length"); for (const r of ["fuel", "pip"]) { step(w, 1, r, "ffoe"); eq([runs(), need()], [0, "펫 없음 행군 시간을 적으세요 — 45(초)나 1:05(분:초)"], "비었으면 세지 않고 칸 옆에 무엇을 적을지 알린다 — " + r); } ok(/펫 없음 행군 시간을 적으세요/.test(text(w.html("pip"))) && /data-my="off"/.test(w.html("pip")), "작은 창에도 같은 칸과 같은 글");
    fire("fOff", "input", "40"); fire("fOn", "change", "32"); step(w, 1, "fuel", "ffoe"); eq([w.saved.fuel.off, w.saved.fuel.on, num(w, "fuel", "fh"), need()], [40, 32, "5:13", ""], "적는 대로 저장되고 그 뒤 누르면 센다");
    eq([fire("fSlack", "change", ""), fire("fSlack", "change", "2"), w.saved.fuel.slack, fire("fLead", "change", "15"), w.saved.fuel.lead], [1, 2, 2, 15, 15], "비운 여유는 기본값 · 여유와 알림도 저장"); }
  // 내 행군 시간 — 적은 값이 출발 시각에 그대로
  for (const n of [1, 3]) { const w = await open({fuel: {...F, off: null, on: null, n}}), e = id => w.main.getElementById(id), fire = (id, t, v) => { e(id).value = v; for (const f of e(id).on[t]) f({target: e(id)}); }, need = () => e("fMyNote").hidden ? "" : e("fMyNote").textContent, runs = () => w.js("fuel.runs.length"), N = (n === 1 ? "한 부대" : "세 부대") + " — ";
    const go = () => w.js(n === 1 ? "(fuelRows(fuel,clockNow())[0].leave-" + T + ")/1000" : "(volleyPlan(fuel,clockNow()).start-" + T + ")/1000"), base = n === 1 ? 353 : 352 - 1.5; // 세 부대 · 메인 전 2: 352 −1.5 −행군
    for (const [bad, why] of [["abc", "못 읽는 시간"], ["1:5", "못 읽는 시간"], ["1:75", "못 읽는 시간"], ["0", "1초부터 15:00까지"], ["16:00", "1초부터 15:00까지"], ["901", "1초부터 15:00까지"]]) { fire("fOff", "input", bad); fire("fOff", "change", bad); step(w, 0, "fuel", "ffoe", "m1"); ok(runs() === 0 && need().startsWith(why) && e("fOff").value === bad && w.saved.fuel.off === null && e("fOff").classList.contains("need"), N + "잘못 적으면 세지 않고 글은 고칠 수 있게 둔다 — " + bad, [runs(), need(), e("fOff").value, w.saved.fuel.off]); }
    for (const t of ["1", "1:", "1:0", "1:05"]) { fire("fOff", "input", t); } fire("fOff", "change", "1:05"); step(w, 0, "fuel", "ffoe", "m1"); eq([runs(), need(), go(), w.saved.fuel.off], [1, "", base - 65, 65], N + "1:05 → 65초");
    fire("fOn", "change", "52"); step(w, 1, "pip", "fpet"); eq(go(), base - 52, N + "펫 있음은 그 칸에 적은 52초"); step(w, 2, "pip", "fpet"); eq(go(), base - 65, N + "다시 펫 없음");
    fire("fOff", "input", "7"); fire("fOff", "input", "7:"); eq([w.saved.fuel.off, go()], [65, base - 65], N + "적다 만 글은 적기 전 값으로 — 앞서 읽은 7초가 남지 않는다"); fire("fOff", "change", "7:"); eq([go() > 0 && w.js("volleyKnown(fuel)"), need().startsWith("못 읽는"), w.saved.fuel.off, "bad" in w.saved.fuel], [false, true, 65, false], N + "못 읽는 채로 떠나면 출발 시각을 보이지 않는다 · 저장된 값은 마지막에 제대로 적은 것");
    const w2 = await openHelper(w.saved, at(5)); w2.go(at(5)); eq([w2.main.getElementById("fOff").value, w2.main.getElementById("fOn").value, w2.main.getElementById("fMyNote").hidden], ["1:05", "52", true], N + "닫았다 열면 마지막에 적은 시간 그대로"); }
  { const w = await open({fuel: {...F, on: null}}), e = id => w.main.getElementById(id); step(w, 0, "fuel", "fpet", "on"); w.js("FUEL_DO.fpet('on');draw()"); step(w, 0, "fuel", "ffoe"); eq([w.js("fuel.runs.length"), e("fMyNote").textContent.slice(0, 5), e("fOn").classList.contains("need"), e("fOff").classList.contains("need")], [0, "펫 있음 ", true, false], "지금 펫 쪽 칸이 비었으면 그 칸을 가리킨다"); }
  // 작은 창에서 적던 것 — 도우미 창의 칸이 본디다
  { const w = await open({fuel: {...F, off: 65}}), e = id => w.main.getElementById(id), fire = (id, t, v) => { e(id).value = v; for (const f of e(id).on[t]) f({target: e(id)}); }, small = (t, v) => w.js("for(const f of pip.document.on." + t + ")f({target:{value:" + JSON.stringify(v) + ",dataset:{my:'off'}}})"), runs = () => w.js("fuel.runs.length");
    small("input", "1:10"); eq([e("fOff").value, w.saved.fuel.off, /data-my/.test(w.html("pip"))], ["1:10", 70, true], "작은 창에서 적으면 도우미 창의 칸도 같다"); fire("fOff", "input", "50"); fire("fOff", "change", "50"); step(w, 0, "fuel", "ffoe", "m1"); eq([w.js("fuelRows(fuel,clockNow())[0].wait"), w.saved.fuel.off, /data-my/.test(w.html("pip"))], [303, 50, false], "그 뒤 도우미 창에서 고치면 나중에 적은 50초 — 352+1−50 · 세면 접힌다");
    w.js("fuel.runs=[];draw()"); small("input", ""); small("input", "0"); step(w, 1, "pip", "ffoe", "m1"); eq([runs(), w.js("fuel.bad.off"), w.saved.fuel.off], [0, true, 50], "지우고 못 읽는 글을 적은 채 누르면(칸을 떠난 신호가 안 와도) 세지 않는다"); small("input", "48"); small("change", "48"); step(w, 2, "pip", "ffoe", "m1"); eq([runs(), w.js("fuelMarch(fuel)")], [1, 48], "고치면 센다"); }
  // 카랠과 작은 창
  { const w = await openHelper({plan: PLAN, fuel: F}, at(0)); w.go(at(0)); eq(w.js("view"), "r", "처음에는 카랠 탭"); ok(w.btns("pip", "foe").length === 2 && !w.btns("pip", "ffoe").length, "작은 창은 카랠"); step(w, 0, "pip", "foe", "c1"); w.js('tab("f")'); w.go(at(1)); eq([w.btns("pip", "ffoe").map(b => b.text), w.btns("pip", "faim").map(b => b.text)], [["적 B 행군 52초", "가 행군 52초", "나 행군 38초"], ["적 A 진행 중"]], "주유 탭을 보면 작은 창도 주유 — 카랠에서 누른 상대가 진행 중");
    const w2 = await openHelper(w.saved, at(10)); w2.go(at(10)); eq([w2.js("fuel.runs.length"), w2.js("st.calls.length"), w2.js("Math.round(fuelRows(fuel,clockNow())[0].wait)")], [1, 1, 306], "다시 열어도 카랠과 주유가 같은 집결 하나를 센다");
    w.js('tab("s")'); w.go(at(2)); eq(w.btns("pip", "faim").length, 1, "설정을 봐도 작은 창은 그대로"); step(w, 3, "pip", "fundo"); eq([w.js("st.rallies.length"), w.saved.live.rallies.length, w.js("note.text")], [0, 0, "적 A 취소 — 카랠에서도 지웠습니다"], "주유에서 취소 → 카랠도"); w.js('tab("r")'); step(w, 4, "pip", "foe", "c1"); step(w, 5, "pip", "undo"); eq(w.js("fuel.runs.length"), 0, "카랠에서 취소 → 주유도"); }
  { const {st, ui} = E.makeState(J(PLAN), null, 0); E.tapFoe(st, ui, "c1", at(0)); const w = await openHelper({plan: PLAN, live: J(E.liveOf(st, ui))}, at(9)); w.go(at(9)); eq(w.js("fuel.runs.map(r=>(r.land-r.at)/1000)"), [355], "0.4.4 에서 세던 상대도 새 버전의 주유에 그대로 나온다"); }
  { const w = await openHelper({plan: PLAN, set: {sound: true, clock: 0}}, at(0)); w.go(at(0)); step(w, 0, "rally", "foe", "c2"); for (let s = 1; s < 352; s++) w.go(at(s)); eq([w.main.getElementById("tabF").textContent, w.js("cueLog"), w.js("fuelBusy(clockNow())")], ["주유", [], false], "내 행군을 안 적은 사람(카랠만 쓰는 사람)에게는 주유 알림도 숫자도 없다"); }
  // 알림과 탭 이름
  { const w = await open(); step(w, 0, "fuel", "ffoe", "m1"); w.js("cueLog.length=0;tab('j')"); w.go(at(290)); eq(w.main.getElementById("tabF").textContent, "주유 · 23", "다른 탭을 봐도 탭 이름에 남은 초"); for (let s = 3000; s < 3300; s++) w.go(at(s / 10)); eq([w.js("cueLog"), w.main.getElementById("tabF").textContent], [["ready", "go"], "주유"], "준비 · 출발 소리 한 번씩"); }
  { const w = await open(); step(w, 0, "fuel", "ffoe", "m2"); step(w, 40, "fuel", "ffoe", "m1"); w.js("tab('j')"); w.go(at(311)); eq(w.main.getElementById("tabF").textContent, "주유 · 42", "늦은 상대가 있어도 탭 이름은 다음 출발을 센다 — 353−311"); }
  { const w = await open({fuel: {...F, foes: Array.from({length: 12}, (_, i) => ({id: "m" + (i + 1), name: "더 " + i, march: 50})), seq: 12}}), seen = new Set(); for (let i = 0; i < 4; i++) { w.btns("pip", "ffoe").forEach(b => seen.add(b.v)); w.tap("pip", "fpage"); } eq(seen.size, 12, "상대가 열둘이어도 작은 창에서 넘겨 다 누를 수 있다"); }
}
console.log(`\n${"=".repeat(62)}\n통과 ${pass} · 실패 ${fails.length}`); if (fails.length) process.exit(1);
