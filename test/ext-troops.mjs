// 리포트의 병력 줄 — 아이콘 자리 · 레벨 · FC · 지문 · 시뮬레이터로 넘기는 값(순수 함수) · 리포트 탭에서 배우기 · 고치기 · 보내기(진짜 helper.js). 그림은 전부 지어낸 색 덩어리다.
//   node test/ext-troops.mjs
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {openHelper} from "./ext-dom.mjs";
const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
let pass = 0; const fails = [];
const ok = (c, name, got) => { if (c) pass++; else { fails.push(name); console.log("❌ " + name + (got === undefined ? "" : " — " + JSON.stringify(got))); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);
const ctx = vm.createContext({btoa, atob, TextEncoder, Uint8Array});
vm.runInContext(readFileSync(join(X, "report.js"), "utf8") + "\nglobalThis.E={rpIcons,rpRing,rpLevel,rpThrice,rpCount,rpAgree,rpFc,rpPrint,rpPrints,rpFar,rpKnown,rpPack,rpUnpack,rpSideWhy,rpHandoff,RP_CELLS,RP_SAME};", ctx);
const E = ctx.E;

// ── 자리 찾기: 배경 위에 네모를 놓는다 ──
const N = 64, W = 12 * N, H = 5 * N, TOP = 6.4, SLOT = [-4.815, -3.12, -1.432, 1.463, 3.155, 4.85], S = 1.52 * N;
const scene = (list, low = 4 * N) => { const d = new Uint8ClampedArray(W * H * 4).fill(255), box = (x, y, w, h, c) => { for (let b = Math.max(0, Math.round(y)); b < Math.min(H, y + h); b++) for (let a = Math.round(x); a < x + w; a++) d.set(c, (b * W + a) * 4); };
  box(0, 0, W, H, [248, 234, 224]); for (const t of list) { const x = (SLOT[t.k] + 6) * N - S / 2, y = low - S; box(x, y, S, S, [90, 60, 40]); if (t.badge) box(x + S * .75, y - S * .1, S * .28, S * .3, t.badge); if (t.over) box(x - 5, 0, S + 10, y + 4, [120, 90, 80]); } return d; };
const at = d => { const f = E.rpIcons(d, N, H, TOP); return f.icons.map(q => q && q.k); };
eq(at(scene([0, 1, 2, 3, 4, 5].map(k => ({k})))), [0, 1, 2, 3, 4, 5], "여섯 자리 모두");
eq(at(scene([{k: 0}, {k: 1}, {k: 4}, {k: 5}])), [0, 1, null, null, 4, 5], "빈 자리는 빈 자리 — 당겨진 병력");
eq(at(scene([{k: 0}, {k: 5}])), [0, null, null, null, null, 5], "한 편에 하나씩");
for (const up of [0, 40, 80, 120]) { const f = E.rpIcons(scene([{k: 0}, {k: 3}], 4.6 * N - up), N, H, TOP); ok(f.icons[0] && Math.abs(f.icons[0].y - (4.6 * N - up - S)) < 2.5, "줄의 높이를 찾는다 — " + up, f.icons[0]); }
eq(E.rpIcons(scene([]), N, H, TOP).seen, 0, "병력 줄이 안 보인다");
{ const q = E.rpIcons(scene([{k: 0, badge: [79, 168, 238]}, {k: 1}, {k: 2, over: 1}]), N, H, TOP).icons;
  ok(q[0].prot >= .25 && q[0].above <= .1, "배지 있음", q[0]); ok(q[1].prot < .25 && q[1].above <= .1, "배지 없음", q[1]); ok(q[2].above > .1, "위가 가려짐", q[2]); }
for (const [c, name] of [[[79, 168, 238], "blue"], [[192, 80, 224], "purple"], [[248, 234, 224], ""]]) { const d = scene([{k: 0, badge: c}]); eq(E.rpRing(d, N, H, E.rpIcons(d, N, H, TOP).icons[0]), name, "배지 색 " + (name || "모름")); }

// ── 글자 ──
eq(["Lv.10.3", "Lv 9.7", "lv.11.0", "Lv.1.0", "Lv.11.9", "Lv.12.0", "Lv.0.9", "Lv.10", "10.3", "Lv.10.35", ""].map(E.rpLevel), [10.3, 9.7, 11, 1, 11.9, null, null, null, null, null, null], "레벨은 적힌 그대로 소수 한 자리 · 1.0~11.9");
eq(["555", "101010", "999", "111", "55", "565", "000", "121212", "1010", ""].map(E.rpThrice), [5, 10, 9, 1, null, null, null, null, null, null], "배지 숫자는 셋이 모두 같아야 한다");
eq(["123,456", "1,234,567", "77", "1l3,456", "123,45", "12345"].map(E.rpCount), [123456, 1234567, 77, null, null, null], "병력 수");
const r = (v, c = .95) => ({v, c});
eq([E.rpAgree([r(5), r(5)]), E.rpAgree([r(5), r(6)]), E.rpAgree([r(5), r(6), r(5)]), E.rpAgree([r(5), r(null), r(5)]), E.rpAgree([r(5), r(6, .5), r(5)]), E.rpAgree([r(5), r(5, .79)]), E.rpAgree([r(null), r(null)]), E.rpAgree([r(5)])],
  [{v: 5, why: ""}, {v: 5, why: "differ"}, {v: 5, why: "differ"}, {v: 5, why: ""}, {v: 5, why: ""}, {v: 5, why: "differ"}, {v: null, why: "unread"}, {v: 5, why: "differ"}], "믿을 만한 둘이 같고 다른 말이 없어야 통과");
const on = {above: 0, prot: .6}, got = {v: 5, why: ""};
eq([E.rpFc(on, "blue", got), E.rpFc(on, "purple", got), E.rpFc(on, "", got), E.rpFc({above: 0, prot: .1}, "", null), E.rpFc({above: .5, prot: .6}, "blue", got), E.rpFc(on, "purple", {v: 5, why: "differ"})],
  [{v: 5, why: ""}, {v: 5, why: "color"}, {v: 5, why: "color"}, {v: 0, why: ""}, {v: null, why: "cut"}, {v: 5, why: "differ"}], "FC — 배지 색과 어긋나면 확인 · 없으면 0 · 가려지면 모름");
{ const okFor = (ring, list) => { for (let v = 1; v <= 10; v++) ok((E.rpFc(on, ring, {v, why: ""}).why === "") === list.includes(v), `배지 ${ring} — ${v}`); }; okFor("brown", [1, 2, 3]); okFor("blue", [4, 5]); okFor("purple", [6, 7, 8]); okFor("gold", [9, 10]); }

// ── 지문: 지어낸 48×48 그림 ──
const art = (kind, o = {}) => { const d = new Uint8ClampedArray(48 * 48 * 4); for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const X = x - (o.dx || 0), Y = y - (o.dy || 0), hit = kind === 0 ? X > 14 && X < 32 && Y > 10 : kind === 1 ? Math.abs(X - 24) < Y / 3 : Math.hypot(X - 22, Y - 20) < 11;
  let c = hit ? [[60, 64, 72], [230, 220, 200], [220, 190, 60]][kind] : [[180, 110, 50], [60, 120, 190], [130, 70, 40]][kind]; if (o.level && y > 35) c = [240, 240, 240]; if (o.badge && x > 33 && y < 14) c = [200, 40, 30]; c = c.map(v => v * (o.gain || 1) + (o.lift || 0)); d.set([...c, 255], (y * 48 + x) * 4); } return d; };
const st = k => E.rpPrints(art(k))[4], learned = [0, 1, 2].map(k => ({t: ["shield", "lancer", "marksman"][k], f: st(k)}));
eq([E.RP_CELLS.length, st(0).length], [71, 213], "지문은 213바이트");
eq(E.rpPrints(art(1)).map(p => p.length), Array(9).fill(213), "밀어 본 아홉 장");
for (const [n, o] of [["그대로", {}], ["레벨 글자가 다르다", {level: 1}], ["배지가 붙었다", {badge: 1}], ["어둡다", {gain: .8}], ["누렇게 바랬다", {gain: .85, lift: 25}], ["한 칸 밀렸다", {dx: 1, dy: -1}]]) eq([0, 1, 2].map(k => E.rpKnown(E.rpPrints(art(k, o)), learned)), [0, 1, 2], "배운 그림을 알아본다 — " + n);
eq([0, 1, 2].map(k => E.rpKnown(E.rpPrints(art(k)), learned.filter((m, i) => i !== k))), [-1, -1, -1], "안 배운 그림은 모른다고 한다"); eq(E.rpKnown(E.rpPrints(art(0)), []), -1, "아무것도 안 배웠다");
eq(E.rpUnpack(JSON.parse(JSON.stringify(E.rpPack(learned)))).map(m => [m.t, [...m.f]]), learned.map(m => [m.t, [...m.f]]), "저장했다가 읽어도 같다"); eq(Object.keys(E.rpPack([{...learned[0], pic: 1}])[0]), ["t", "f"], "지문과 병종만 저장한다"); eq(E.RP_SAME, .05, "같은 그림의 문턱 — 진짜 그림에서 잰 빈 구간(0.032~0.070) 안");
eq(E.rpUnpack([{t: "dragon", f: E.rpPack(learned)[0].f}, {t: "shield", f: "AAAA"}, {t: "shield", f: "%%"}, null, {t: "shield"}, E.rpPack(learned)[1]]).map(m => m.t), ["lancer"], "깨진 저장은 버린다"); eq([E.rpUnpack(null), E.rpUnpack({})], [[], []], "저장이 없다");
eq([["shield", "lancer", "marksman"], ["shield", "marksman"], ["marksman"], [], [null, "shield", null], ["lancer", "shield"], ["shield", null, "shield"], ["marksman", "lancer", "marksman"]].map(E.rpSideWhy), ["", "", "", "", "", "order", "twice", "twice"], "한 편의 차례");

// ── 시뮬레이터로 넘기는 값: 약속 v1 의 시험값 ──
{ const side = (stats, troops) => ({stats, troops}), t = (u, lv, fc, n) => ({u, lv, fc, n}), ours = side([101.1, 102.2, 103.3, 104.4, 201.1, 202.2, 203.3, 204.4, 301.1, 302.2, 303.3, 304.4], [t("shield", 10.3, 5, 1000), t("lancer", 9.7, 2, 2000), t("marksman", 11, 6, 3000)]), foe = side(Array(12).fill(50.5), [t("shield", 10, 0, 4000), t("marksman", 10.9, 4, 5000)]);
  const url = E.rpHandoff("http://localhost:3001/ko", ours, foe), [a, b] = url.split("#wosr1=");
  eq(a, "http://localhost:3001/ko", "주소는 그대로"); ok(/^[A-Za-z0-9_-]+$/.test(b), "base64url · 채움 글자 없음"); eq(JSON.parse(Buffer.from(b, "base64url").toString("utf8")), {v: 1, ours, foe}, "풀면 같은 값");
  for (const n of [1, 10, 100]) ok(/#wosr1=[A-Za-z0-9_-]+$/.test(E.rpHandoff("http://localhost:3001/ko", side(foe.stats, [t("shield", 10, 0, n)]), foe)), "길이가 달라도 채움 글자 없음 — " + n);
  eq(E.rpHandoff("http://localhost:3001/ko?x=1#old=2#3", ours, foe), "http://localhost:3001/ko?x=1#wosr1=" + b, "주소에 # 이 있으면 갈아 끼운다"); }

// ── 리포트 탭 ── 읽기 결과를 지어내 넣고, 그려진 버튼을 누른다
const result = (over = {}) => ({at: {x: 0, y: 0, w: 1, h: 1}, cells: Array.from({length: 24}, (_, i) => ({v: 100.5 + i, why: ""})),
  troops: [[0, 0, 10.3, 5, 1000], [1, 1, 9.7, 2, 2000], [2, 2, 11, 6, 3000], [4, 0, 10, 0, 4000], [5, 2, 10.9, 4, 5000]].map(([k, a, lv, fc, n]) => ({k, cut: false, prints: E.rpPrints(art(a, {level: 1})), pic: null, lv: {v: lv, why: ""}, fc: {v: fc, why: ""}, n: {v: n, why: ""}})), ...over});
const show = async (d = result(), store = {}) => { const w = await openHelper(store, 1e6); w.put = d => { w.ctx.__d = d; w.js("rep=doneOf(__d); matchTroops(); ours=null; tab('p')"); }; w.put(d);
  w.wait = () => w.go(w.now() + 1000); w.types = () => w.js("rep.troops.map(q=>q.t||'?').join()"); w.left = () => w.js("remains().join('|')"); w.note = () => w.js("note?note.text:''");
  w.learn = (...L) => L.forEach(t => { const b = w.btns("rep", "learn").find(b => b.v.endsWith("|" + t)); ok(b && w.tap("rep", "learn", b.v), "고르기 버튼 — " + t); w.wait(); });
  w.fix = (k, text) => { w.tap("rep", "edit", k); w.ctx.__t = text; w.js(`cellOf("${k}").draft=__t`); w.tap("rep", "cellok", k); w.js("draw()"); }; return w; };
const sent = u => { const [a, b] = u.split("#wosr1="); return [a, JSON.parse(Buffer.from(b, "base64url").toString("utf8"))]; };
const soon = () => new Promise(r => setImmediate(r));   // 보낸 뒤의 안내는 배경 스크립트의 답을 받고 나서 적는다
const LEARNED = {icons: JSON.parse(JSON.stringify(E.rpPack(learned)))};
{ const w = await show(); eq(w.types(), "?,?,?,?,?", "처음에는 모두 묻는다 — 자리로 정하지 않는다"); eq(w.js("askAt()"), 0, "맨 앞부터");
  w.tap("rep", "sim"); eq(w.opened, [], "모르는 병종이 있으면 안 보낸다"); ok(/왼쪽 1번째 병력 병종/.test(w.note()) && /외 2개/.test(w.note()), "남은 것의 이름을 말한다", w.note());
  w.learn("shield"); eq(w.types(), "shield,?,?,shield,?", "같은 그림은 두 편이 한 번에"); eq(w.note(), "", "고치면 묵은 안내를 지운다"); w.learn("lancer", "marksman"); eq([w.types(), w.left()], ["shield,lancer,marksman,shield,marksman", ""], "세 번이면 끝");
  eq([w.saved.icons.length, w.saved.icons.map(m => Object.keys(m).join()), w.saved.icons.map(m => m.t)], [3, ["t,f", "t,f", "t,f"], ["shield", "lancer", "marksman"]], "저장하는 것은 지문과 병종뿐"); ok(!JSON.stringify(w.saved).includes("1000") && !w.saved.rep, "값은 저장하지 않는다");
  w.tap("rep", "sim"); eq([w.opened, w.btns("rep", "whose").map(b => b.text)], [[], ["왼쪽", "오른쪽", "✕"]], "우리 쪽을 안 골랐으면 묻는다"); w.tap("rep", "whose", "1");
  const [a, v] = sent(w.opened[0]), side = s => Array.from({length: 12}, (_, i) => 100.5 + i * 2 + s), t = (u, lv, fc, n) => ({u, lv, fc, n});
  eq(a, "http://localhost:3001/ko", "주소"); eq(v, {v: 1, ours: {stats: side(1), troops: [t("shield", 10, 0, 4000), t("marksman", 10.9, 4, 5000)]}, foe: {stats: side(0), troops: [t("shield", 10.3, 5, 1000), t("lancer", 9.7, 2, 2000), t("marksman", 11, 6, 3000)]}}, "오른쪽이 우리 — 약속 v1");
  w.tap("rep", "sim"); eq(w.opened.length, 2, "고른 뒤에는 바로 보낸다"); eq(w.main.clip, undefined, "클립보드를 안 쓴다"); }
{ const w = await show(result(), LEARNED); eq(w.types(), "shield,lancer,marksman,shield,marksman", "다시 열어도 배운 것을 안다");
  w.tap("rep", "unit", "0"); w.wait(); w.learn("lancer"); eq([w.types(), w.saved.icons.map(m => m.t)], ["lancer,lancer,marksman,lancer,marksman", ["lancer", "lancer", "marksman"]], "고치면 저장된 것을 덮어쓴다");
  ok(/왼쪽 병종 겹침/.test(w.left()) && w.js("askAt()") === 1, "겹치면 뒤의 것을 묻는다", w.left()); w.js("ours=0"); w.tap("rep", "sim"); eq([w.opened, w.btns("rep", "fine")], [[], []], "겹친 것은 확인으로 넘길 수 없다");
  w.learn("shield"); eq(w.left(), "우리 병종 순서", "순서가 어긋나면 묻는다"); w.tap("rep", "sim"); eq(w.opened, [], "순서를 확인하기 전에는 안 보낸다"); w.tap("rep", "fine"); eq(w.left(), "", "이 순서가 맞음"); w.tap("rep", "sim"); eq(w.opened.length, 1, "확인하면 보낸다");
  w.tap("rep", "unit", "1"); w.wait(); w.learn("marksman"); ok(/우리 병종 겹침/.test(w.left()), "겹치면 앞의 확인과 상관없이 묻는다", w.left()); w.learn("shield"); ok(/우리 병종 순서/.test(w.left()), "병종이 바뀌면 앞의 순서 확인은 무효다", w.left());
  w.js("tab('s')"); w.tap("rally", "x"); const click = () => { for (const f of w.main.on.click) f({detail: 1, target: {closest: () => ({dataset: {a: "forget", v: ""}, disabled: false})}}); }; click(); eq(w.saved.icons.length, 3, "한 번으로는 안 지운다"); click(); eq([w.saved.icons, w.types()], [[], "?,?,?,?,?"], "배운 것을 모두 지우면 다시 묻는다"); }
{ const w = await show(result(), LEARNED); w.js("ours=0"); for (const [k, text, val] of [["s0", "77.7", 77.7], ["s23", "+1,234.5%", 1234.5], ["t0.lv", "10.6", 10.6], ["t0.fc", "10", 10], ["t1.fc", "0", 0], ["t0.n", "1,234,567", 1234567]]) { w.fix(k, text); eq([w.js(`cellOf("${k}").v`), w.left()], [val, ""], "확인된 값도 고친다 — " + k); }
  for (const [k, text] of [["t0.lv", "12"], ["t0.lv", "0.9"], ["t0.lv", "10.35"], ["t0.fc", ""], ["t0.fc", "11"], ["t0.n", "0"], ["t0.n", "12.5"], ["t0.n", ""], ["s0", "12a"]]) { const was = w.js(`cellOf("${k}").v`); w.fix(k, text); ok(w.left() !== "", `잘못 적은 값은 안 받는다 — ${k} ${text}`); w.tap("rep", "sim"); eq(w.opened, [], "고치는 중에는 안 보낸다"); w.js(`undoCell("${k}")`); eq([w.js(`cellOf("${k}").v`), w.left()], [was, ""], "되돌리기"); }
  w.tap("rep", "sim"); const v = sent(w.opened[0])[1]; eq([v.ours.stats[0], v.foe.stats[11], v.ours.troops[0]], [77.7, 1234.5, {u: "shield", lv: 10.6, fc: 10, n: 1234567}], "고친 값이 간다"); }
for (const f of ["lv", "fc", "n"]) for (const why of ["unread", "differ"]) { const d = result(); d.troops[1][f] = {v: why === "differ" ? 5 : null, why}; const w = await show(d, LEARNED); w.js("ours=0"); w.tap("rep", "sim"); eq([w.opened, w.left()], [[], "우리 창병 " + {lv: "레벨", fc: "FC", n: "병력 수"}[f]], `못 미더운 ${f} — 안 보내고 이름을 말한다`); }
{ const d = result(); d.cells[7].why = "color"; const w = await show(d, LEARNED); w.js("ours=1"); w.tap("rep", "sim"); eq([w.opened, w.left()], [[], "우리 방패병 HP"], "능력치도 같다"); w.tap("rep", "cellok", "s7"); w.tap("rep", "sim"); eq(w.opened.length, 1, "✓ 로 확인하면 보낸다"); }
{ const w = await show(result({troops: null})); eq(w.left(), "왼쪽 병력|오른쪽 병력", "병력 줄이 안 보이면 그것부터"); w.js("ours=0"); w.tap("rep", "sim"); eq(w.opened, [], "그냥은 안 보낸다"); w.tap("rep", "bare"); w.tap("rep", "sim"); eq(sent(w.opened[0])[1].ours.troops, [], "병력 없이 진행"); }
{ const d = result(); d.troops = d.troops.map(q => ({...q, cut: true})); const w = await show(d); w.learn("shield", "lancer", "marksman", "shield"); eq([w.types(), w.saved.icons], ["shield,lancer,marksman,shield,?", []], "가려진 그림은 배우지 않고 그 자리만 정한다"); }
{ const w = await show(result(), LEARNED); w.js("ours=0"); w.js("rep.troops[0].n.why='differ'"); const t = w.js("tableText()").split("\n"); eq(t.slice(13), ["우리\t방패병 Lv.10.3 · FC5 · 1,000?", "우리\t창병 Lv.9.7 · FC2 · 2,000", "우리\t궁병 Lv.11.0 · FC6 · 3,000", "상대\t방패병 Lv.10.0 · FC 없음 · 4,000", "상대\t궁병 Lv.10.9 · FC4 · 5,000", "확인하지 않은 칸 1개 — ? 가 붙은 값과 병종을 게임과 견주어 보세요"], "표 복사에 병력이 한 줄씩"); eq(t.length, 19, "표 줄 수"); }
{ const w = await show(result(), {...LEARNED, set: {sound: true, clock: 0, sim: "http://example.com/ko"}}); w.js("ours=0"); w.tap("rep", "sim"); eq(w.opened, [], "저장된 주소를 쓸 수 없으면 아무 데로도 안 보낸다"); ok(/보내지 않았습니다/.test(w.note()) && /설정/.test(w.note()), "까닭을 말한다", w.note());
  const to = w => (/<p class="[^"]*\bto"[^>]*>(.*?)<\/p>/.exec(w.html("rep")) || [])[1].replace(/<[^>]+>/g, ""), at = async (sim, own = 0) => { const w = await show(result(), {...LEARNED, set: {sound: true, clock: 0, sim}}); w.js(`ours=${own}`); w.js("draw()"); return w; };
  ok(/쓸 수 없습니다/.test(to(w)), "보내기 옆에도 적는다", to(w)); for (const [sim, want] of [[undefined, "보낼 곳 localhost:3001 · 이 컴퓨터"], ["", "보낼 곳 localhost:3001 · 이 컴퓨터"], ["https://sim.example.com/ko?a=1", "보낼 곳 sim.example.com"]]) eq(to(await at(sim)), want, "보내기 옆에 갈 곳 — " + sim);
  { const q = await at("https://example.com/ko", null); q.tap("rep", "sim"); eq([q.btns("rep", "whose").length, to(q)], [3, "보낼 곳 example.com"], "어느 쪽인지 물을 때도 보인다"); const d = await at(undefined); d.tap("rep", "sim"); eq(sent(d.opened[0])[0], "http://localhost:3001/ko", "안 바꾼 사람은 처음 주소"); await soon(); ok(/이 컴퓨터의 시뮬레이터 서버/.test(d.note()), "이 컴퓨터면 서버를 켜라고", d.note()); }
  const y = await show(result(), {...LEARNED, set: {sound: true, clock: 0, sim: "https://example.com/ko?a=1#b"}}); y.js("ours=0"); y.tap("rep", "sim"); eq([y.opened.length, sent(y.opened[0])[0], new URL(y.opened[0]).search], [1, "https://example.com/ko?a=1", "?a=1"], "https 주소로 묻지 않고 보낸다 · 값은 # 뒤에만"); await soon(); ok(/example\.com/.test(y.note()) && /로그인/.test(y.note()) && !/이 컴퓨터/.test(y.note()), "밖의 주소면 로그인 안내", y.note());
  const x = await show(result(), {...LEARNED, set: {sound: true, clock: 0, sim: "http://localhost:3005/ko?a=1#b"}}); x.js("ours=0"); x.tap("rep", "sim"); eq(sent(x.opened[0])[0], "http://localhost:3005/ko?a=1", "바꾼 주소 · # 갈아 끼우기"); }
{ const w = await show(result(), LEARNED); eq([w.js("icons.length"), (await openHelper({icons: "깨짐"}, 1e6)).js("icons.length")], [3, 0], "깨진 저장은 빈 것으로 연다"); ok(!/clipboard\.write\(|ClipboardItem/.test(readFileSync(join(X, "reader.js"), "utf8")), "그림을 클립보드에 넣지 않는다"); }
console.log(fails.length ? `❌ ${fails.length} 실패 / ${pass + fails.length}` : `✅ 병력 줄 ${pass} 통과`);
process.exit(fails.length ? 1 : 0);
