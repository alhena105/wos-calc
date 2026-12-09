// SvS 캐슬 지도 · 랠리 트래커 검사. 브라우저 없이 돈다.
//   node test/svs-unit.mjs
//
// 이 파일의 정답지는 둘이다.
//   SVS_REF   WoS Guru 「SvS Castle Planner」 지도가 도시에 띄우는 「캐슬까지 행군」 표시값(2026-11-14 수집).
//             행군 추정식의 근거는 이것뿐이다 — 게임 공식이 아니라 이 점들에 맞춘 근사다.
//   산수      도착 = 집결 시작 + 집결 5분 + 행군. 카운터·동시 도착은 그 식을 거꾸로 센 것이라 손으로 검산한 값을 박아 둔다.
// 어긋나면 엔진이 틀린 것이다. SVS_REF 는 그 지도가 바뀌었을 때만 고친다.
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
import {boot} from "./dom.mjs";
import {PARTS} from "../build.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = p => readFileSync(join(ROOT, "src", p), "utf8");

const KNOWN_DEFECTS = {
  // 비어 있는 게 정상이다. unit.mjs 의 같은 이름 주석 참고.
};
let pass = 0, fail = 0, known = 0;
const fails = [], stale = [];
function ok(cond, name, detail) {
  const isKnown = Object.prototype.hasOwnProperty.call(KNOWN_DEFECTS, name);
  if (cond) { pass++; if (isKnown) stale.push(name); return true; }
  if (isKnown) { known++; console.log("   🔧 알려진 결함 — " + name + ": " + KNOWN_DEFECTS[name]); return false; }
  fail++; fails.push(name + (detail ? " — " + detail : "")); return false;
}
let SECTION = "";
function section(t) { SECTION = t; console.log("\n── " + t + " " + "─".repeat(Math.max(0, 58 - t.length))); }
function note(t) { console.log("   " + t); }
function summary() {
  console.log("\n" + "=".repeat(62));
  if (stale.length) console.log("✨ 고쳐진 것 같습니다 — KNOWN_DEFECTS 에서 지우세요: " + stale.join(", "));
  console.log("통과 " + pass + " · 실패 " + fail + (known ? " · 알려진 결함 " + known : ""));
  if (fail) { console.log("\n실패 목록:"); fails.forEach(f => console.log("  ❌ " + f)); }
}
// 검사 도중에 스크립트가 죽으면 요약이 안 나오고, 그때까지 잡아 둔 실패도 같이 사라진다
// (사보타주에서 변형 3종이 그렇게 "잡혔다" — 죽긴 했지만 무엇이 틀렸는지는 안 나왔다). 죽은 자리를 실패 한 줄로 남기고 요약을 찍는다.
process.on("uncaughtException", e => {
  fail++;
  fails.push("검사가 「" + SECTION + "」 절에서 죽었다 — " + String((e && e.stack) || e).split("\n").slice(0, 2).join(" ").replace(/\s+/g, " ").slice(0, 240));
  summary();
  process.exit(1);
});
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ── 로더 — 엔진만 (DOM 없이 돌아야 한다) ─────────────────────────────────
const EXPORTS = "SVS_GATHER,SVS_MS,SVS_CASTLE,SVS_ROWS,SVS_ROWS_MAIN,SVS_T0,SVS_K,SVS_GAP,SVS_GAP_MAX,SVS_STAGGER_MAX," +
  "SVS_SOON,SVS_GO,SVS_KEEP,SVS_MARCH_MAX,SVS_BUFF_MAX,SVS_CITY_MAX,SVS_LOG_MAX,SVS_NAME_MAX,SVS_TAG_MAX,SVS_TITLE_MAX,SVS_LS," +
  "SVS_DIRS,SVS_CAVEATS,I18N_TABLES," +
  "svsN,svsC0,svsC1,svsInGrid,svsInCastle,svsFree,svsDist,svsEst,svsRing,svsWhere,svsTurret," +
  "svsNewState,svsCity,svsCityAt,svsRally,svsMarch,svsCityPets,svsSetPets,svsSetCityPets,svsPetMix,svsLeads,svsText,svsMarchIn,svsAddCity,svsMoveCity,svsDelCity,svsDrop," +
  "svsDepart,svsLand,svsPhase,svsStartFor,svsBusy,svsTrigger,svsNudge,svsCancel,svsDelta,svsExpire,svsState," +
  "svsCounter,svsMatrix,svsSyncPlan,svsSyncStart,svsSyncEnd,svsSyncRows,svsMs,svsCd,svsSigned,svsUtc,svsClean,svsPlanOf," +
  "svsCallable,svsSetHold,svsAimed,svsAimOff,svsChain," +
  "SVS_LEADIN,SVS_LEADIN_MAX,SVS_MIN_OPEN,SVS_CLOCK_MAX,svsFirstLand,svsCallSlots,svsTooSoon,svsEarliest,svsCallStart,svsCallNowLand," +
  "svsCounterLand,svsCallNudge,svsPickMove,svsCallPhase,svsParseClock,svsAtLand," +
  "SVS_TBL,SVS_TBL_BUFF,SVS_PET_BUFF,SVS_BUFF_DEF,svsTblAt,svsTbl,svsEstBuff,svsAuto,svsAutoSrc,svsRingCells,"+
  "SVS_STAGGER_DEF,SVS_CIDS,svsCallOf,svsNextCid,svsInCall,svsCallFree,svsCallDrop,svsWaveLast,svsCallRekey,svsRekeyAll,svsWaitSet,svsWaitClear,svsWaitFire,"+
  "SVS_GROUP_MAX,svsGroup,svsGroupAdd,svsGroupDel,svsGroupName,svsGroupPut,svsGroupOut,svsGroupMove,svsUngroup,svsGroupFree,svsGroupCall,svsGroupWait,svsEnemyGroup,svsSetEnemyGroup,svsGroupFoes,svsGroupAims,svsCallClash";
function load(lang) {
  const code = src("i18n.js") + src("svs-data.js") + src("svs-engine.js") +
    "\n;globalThis.__api={" + EXPORTS + "};\n";
  const sandbox = {
    console, URLSearchParams,
    location: {search: lang ? "?lang=" + lang : "", href: "https://x/"},
    navigator: {language: "ko"},
    history: {replaceState() {}},
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, {filename: "svs.js"});
  return sandbox;
}
const CTX = load("ko");
const S = CTX.__api;
// 샌드박스에서 만든 객체는 프로토타입이 달라서 그대로는 비교가 안 된다 — JSON 으로 건넨다
const plain = v => JSON.parse(JSON.stringify(v));

// ── 정답지 ─────────────────────────────────────────────────────────────
// [우리 격자 x, y, WoS Guru 자리 표기, 버프 0 / 10 / 25 / 55 % 표시값(초)]
// 우리 격자는 (0,0) 이 북쪽 꼭짓점, 캐슬이 6..11 이다. 북동 성벽의 r 줄은 y = 6 − r, 번호 s 는 x = 5 + s.
const SVS_REF = [
  [6,  5, "wall · row 1 · slot 1", 52, 48, 43, 36],
  [7,  5, "wall · row 1 · slot 2", 47, 43, 39, 32],
  [8,  5, "wall · row 1 · slot 3", 44, 40, 36, 30],
  [6,  4, "wall · row 2 · slot 1", 61, 56, 50, 41],
  [7,  4, "wall · row 2 · slot 2", 57, 52, 47, 39],
  [8,  4, "wall · row 2 · slot 3", 55, 50, 45, 37],
  [6,  3, "wall · row 3 · slot 1", 71, 65, 58, 47],
  [7,  3, "wall · row 3 · slot 2", 67, 62, 55, 45],
  [8,  3, "wall · row 3 · slot 3", 65, 60, 53, 44],
  [5,  5, "corner · 캐슬 모서리에 대각으로 붙은 칸", 59, 54, 48, 40],
];
const REF_BUFFS = [0, 10, 25, 55];
// 1줄의 여섯 자리 — 좌우 대칭까지 본 값
const ROW1 = [52, 47, 44, 44, 47, 52];

const T0 = 1700000000000;            // 검사에 쓰는 가짜 "지금"(ms)
const sec = n => n * 1000;

// ── 1. 격자 ────────────────────────────────────────────────────────────
section("격자");
{
  ok(S.svsN() === S.SVS_CASTLE + S.SVS_ROWS * 2, "한 변 = 캐슬 + 줄 × 2", String(S.svsN()));
  ok(S.svsN() === 18 && S.svsC0() === 6 && S.svsC1() === 11, "지금 값: 18칸 · 캐슬 6..11",
     [S.svsN(), S.svsC0(), S.svsC1()].join("/"));
  let free = 0, castle = 0;
  for (let y = 0; y < S.svsN(); y++) for (let x = 0; x < S.svsN(); x++) {
    if (S.svsFree(x, y)) free++;
    if (S.svsInCastle(x, y)) castle++;
  }
  ok(castle === 36 && free === 18 * 18 - 36, "캐슬 36칸 · 놓을 수 있는 칸 288", castle + "/" + free);
  ok(!S.svsFree(-1, 0) && !S.svsFree(0, 18) && !S.svsFree(2.5, 3) && !S.svsFree("3", 3) && !S.svsFree(NaN, 1),
     "격자 밖 · 소수 · 문자열 좌표는 칸이 아니다");
  ok(!S.svsFree(6, 6) && !S.svsFree(11, 11) && S.svsFree(5, 6) && S.svsFree(12, 11), "캐슬 안에는 못 놓고 바로 옆은 놓는다");

  // 자리 이름 — 성벽 넷은 시계 방향으로 번호가 붙는다
  const w = (x, y) => plain(S.svsWhere(x, y));
  ok(eq(w(6, 5), {kind: "wall", dir: "NE", row: 1, slot: 1}) && eq(w(11, 5), {kind: "wall", dir: "NE", row: 1, slot: 6}),
     "북동 성벽 1줄: 1번이 북쪽 끝 · 6번이 동쪽 끝", JSON.stringify([w(6, 5), w(11, 5)]));
  ok(eq(w(12, 6), {kind: "wall", dir: "SE", row: 1, slot: 1}) && eq(w(14, 11), {kind: "wall", dir: "SE", row: 3, slot: 6}),
     "남동 성벽", JSON.stringify([w(12, 6), w(14, 11)]));
  ok(eq(w(11, 12), {kind: "wall", dir: "SW", row: 1, slot: 1}) && eq(w(6, 13), {kind: "wall", dir: "SW", row: 2, slot: 6}),
     "남서 성벽", JSON.stringify([w(11, 12), w(6, 13)]));
  ok(eq(w(5, 11), {kind: "wall", dir: "NW", row: 1, slot: 1}) && eq(w(0, 6), {kind: "wall", dir: "NW", row: 6, slot: 6}),
     "북서 성벽", JSON.stringify([w(5, 11), w(0, 6)]));
  ok(eq(w(5, 5), {kind: "corner", dir: "N", row: 1, a: 1, b: 1}) && w(12, 5).dir === "E" && w(12, 12).dir === "S" && w(5, 12).dir === "W",
     "모서리 넷은 북 · 동 · 남 · 서", JSON.stringify([w(5, 5), w(12, 5).dir, w(12, 12).dir, w(5, 12).dir]));
  ok(eq(w(0, 0), {kind: "corner", dir: "N", row: 6, a: 6, b: 6}) && eq(w(3, 5), {kind: "corner", dir: "N", row: 3, a: 3, b: 1}),
     "모서리의 줄 = 두 방향 거리 중 큰 쪽", JSON.stringify([w(0, 0), w(3, 5)]));
  // 성벽마다 줄마다 번호가 1..6 으로 겹치지 않는다
  {
    const seen = {};
    let bad = 0;
    for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) {
      if (!S.svsFree(x, y)) continue;
      const p = S.svsWhere(x, y);
      if (p.row !== S.svsRing(x, y)) bad++;
      if (p.kind !== "wall") continue;
      const k = p.dir + ":" + p.row + ":" + p.slot;
      if (seen[k] || p.slot < 1 || p.slot > 6) bad++;
      seen[k] = true;
    }
    ok(bad === 0 && Object.keys(seen).length === 4 * 6 * 6, "성벽 자리 144곳이 줄·번호로 하나씩 가려진다",
       bad + "건 · " + Object.keys(seen).length + "곳");
  }
  // 포탑은 캐슬의 네 모서리 칸 — 북쪽 꼭짓점에 가장 가까운 칸이 북 포탑이다
  const tur = d => plain(S.svsTurret(d));
  ok(eq(tur("N"), [6, 6]) && eq(tur("E"), [11, 6]) && eq(tur("S"), [11, 11]) && eq(tur("W"), [6, 11]), "포탑 넷의 자리",
     JSON.stringify(["N", "E", "S", "W"].map(tur)));
  ok(["N", "E", "S", "W"].every(d => S.svsInCastle(...tur(d))), "포탑은 캐슬 안에 선다");
}

// ── 2. 행군 추정 — WoS Guru 지도 표시값 대조 ─────────────────────────────
section("행군 추정 (WoS Guru 지도 표시값 대조)");
{
  // 버프 없음 10점은 전부 맞아야 한다
  const miss0 = SVS_REF.filter(r => S.svsEst(r[0], r[1], 0) !== r[3]);
  ok(miss0.length === 0, "버프 없음 10점이 전부 재현된다",
     miss0.map(r => r[2] + " " + S.svsEst(r[0], r[1], 0) + "≠" + r[3]).join(" · "));
  // 버프 구간은 ±1초 — 화면 문구가 그렇게 적는다
  let worst = 0, n = 0, exact = 0;
  const off = [];
  for (const r of SVS_REF) REF_BUFFS.forEach((b, i) => {
    const d = S.svsEst(r[0], r[1], b) - r[3 + i];
    n++;
    if (d === 0) exact++;
    if (Math.abs(d) > worst) worst = Math.abs(d);
    if (Math.abs(d) > 1) off.push(r[2] + " @" + b + "% " + (d > 0 ? "+" : "") + d);
  });
  ok(off.length === 0, "버프 10/25/55% 표시값이 전부 ±1초 안", off.join(" · "));
  note("표시값 " + n + "개 중 정확히 일치 " + exact + "개 · 최대 오차 " + worst + "초");
  ok(exact >= 30, "40개 중 30개 이상은 정확히 맞는다(근사가 무너지지 않았다)", String(exact));
  // 1줄 여섯 자리 — 가운데가 가장 가깝고 좌우 대칭
  const row1 = [6, 7, 8, 9, 10, 11].map(x => S.svsEst(x, 5, 0));
  ok(eq(row1, ROW1), "성벽 1줄 여섯 자리 52·47·44·44·47·52", row1.join("/"));
  // 네 방향 대칭 — 같은 거리면 같은 값
  {
    let bad = 0;
    const n18 = S.svsN() - 1;
    for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) {
      const v = S.svsEst(x, y, 0);
      if (v !== S.svsEst(n18 - x, y, 0) || v !== S.svsEst(x, n18 - y, 0) || v !== S.svsEst(y, x, 0)) bad++;
    }
    ok(bad === 0, "추정은 네 방향 대칭이다", bad + "칸");
  }
  // 멀수록 길고, 버프가 클수록 짧다
  ok(S.svsEst(8, 5, 0) < S.svsEst(8, 4, 0) && S.svsEst(8, 4, 0) < S.svsEst(8, 0, 0), "멀수록 길다");
  ok(S.svsEst(0, 0, 0) > S.svsEst(0, 0, 25) && S.svsEst(0, 0, 25) > S.svsEst(0, 0, 100), "버프가 클수록 짧다");
  ok(S.svsEst(8, 5) === S.svsEst(8, 5, 0), "버프를 안 주면 0 으로 센다");
  // 식 자체 — 상수가 data 에서 온다
  ok(S.svsEst(3, 2, 40) === Math.round(S.SVS_T0 + S.SVS_K * S.svsDist(3, 2) / 1.4), "추정 = T0 + K × 거리 ÷ (1 + 버프)");
  ok(near(S.svsDist(8, 5), Math.sqrt(0.5 * 0.5 + 3.5 * 3.5)), "거리는 칸 중심에서 캐슬 중심까지", String(S.svsDist(8, 5)));
}

// ── 3. 도시 놓기 · 옮기기 · 지우기 ───────────────────────────────────────
section("도시");
{
  const st = S.svsNewState();
  const a = S.svsAddCity(st, {x: 8, y: 5, side: "us", name: "  Alpha  ", tag: "ICE", lead: true});
  ok(a && a.id === "c1" && a.name === "Alpha" && a.side === "us" && a.lead === true && a.march === null,
     "도시를 놓는다 — 이름은 다듬고 실측은 비어 있다", JSON.stringify(a));
  ok(S.svsMarch(st, a) === 36, "실측이 없으면 자리의 값 — 캐슬에 붙은 줄은 칸별 표(1줄 가운데 36초)", String(S.svsMarch(st, a)));
  a.march = 47;
  ok(S.svsMarch(st, a) === 47, "실측을 넣으면 표를 덮는다");
  st.buff = 0;
  ok(S.svsMarch(st, a) === 47, "실측이 있으면 버프 설정이 값을 안 바꾼다");
  a.march = null;
  ok(S.svsMarch(st, a) === 36, "표 칸은 속도 버프 설정을 안 따른다(표가 가정한 버프가 따로 있다)", String(S.svsMarch(st, a)));
  {
    const far = S.svsAddCity(st, {x: 8, y: 2, side: "us", name: "Far"});           // 4줄 — 표 밖
    ok(S.svsMarch(st, far) === S.svsEst(8, 2, 0), "표 밖 칸은 추정 — 버프 0%", String(S.svsMarch(st, far)));
    st.buff = 25;
    ok(S.svsMarch(st, far) === S.svsEst(8, 2, 25) && S.svsMarch(st, far) < S.svsEst(8, 2, 0), "표 밖 칸은 속도 버프가 추정에 든다", String(S.svsMarch(st, far)));
    S.svsDelCity(st, far.id);
    st.seq = 1;
  }
  st.buff = 0;
  ok(S.svsAddCity(st, {x: 8, y: 5, side: "en"}) === null, "같은 칸에 둘은 못 놓는다");
  ok(S.svsAddCity(st, {x: 8, y: 8, side: "en"}) === null, "캐슬 안에는 못 놓는다");
  ok(S.svsAddCity(st, {x: 18, y: 0, side: "en"}) === null, "격자 밖에는 못 놓는다");
  ok(st.cities.length === 1 && st.seq === 1, "못 놓은 시도는 상태를 안 바꾼다", st.cities.length + "/" + st.seq);
  const b = S.svsAddCity(st, {x: 12, y: 8, side: "en", name: "Bravo", march: "61.4", lead: false});
  ok(b && b.side === "en" && b.march === 61 && b.lead === false, "상대 도시 · 실측은 정수 초로", JSON.stringify(b));
  ok(S.svsAddCity(st, {x: 0, y: 0, side: "zz"}).side === "us", "모르는 편은 우리로 둔다");
  ok(eq(plain(S.svsLeads(st, "us")).map(c => c.id), ["c1", "c3"]) && S.svsLeads(st, "en").length === 0,
     "리더 목록은 편과 리더 표시로 거른다");
  // 옮기기
  ok(S.svsMoveCity(st, "c1", 8, 4) && a.x === 8 && a.y === 4, "빈 칸으로 옮긴다");
  ok(!S.svsMoveCity(st, "c1", 12, 8) && !S.svsMoveCity(st, "c1", 7, 7) && !S.svsMoveCity(st, "zz", 1, 1) && a.y === 4,
     "남의 칸 · 캐슬 · 없는 도시로는 못 옮긴다");
  // 지우기 — 고른 목록에서도 빠진다
  st.pick = ["c1", "c3"];
  st.calls = [{cid: "A", land: T0, stagger: 0, kind: "at", vs: null, items: [{id: "c1", goal: T0, delta: null}, {id: "c3", goal: T0, delta: null}]}];
  ok(S.svsDelCity(st, "c1") && !S.svsCity(st, "c1") && eq(plain(st.pick), ["c3"]) && eq(plain(S.svsCallOf(st).items), [{id: "c3", goal: T0, delta: null}]),
     "지우면 동시 도착 목록에서도 빠진다", JSON.stringify([st.pick, S.svsCallOf(st).items]));
  ok(!S.svsDelCity(st, "c1"), "없는 도시를 지우면 false");
  S.svsDrop(st, "c3");
  ok(S.svsCallOf(st) === null && st.pick.length === 0 && !!S.svsCity(st, "c3"), "svsDrop: 남은 리더가 없으면 동시 도착도 끝난다(도시는 그대로)");
  S.svsDrop(st, "c3");
  ok(S.svsCallOf(st) === null, "svsDrop: 동시 도착이 없어도 안 죽는다");
  // 상한
  {
    const big = S.svsNewState();
    let n = 0;
    for (let y = 0; y < 18 && n < S.SVS_CITY_MAX + 5; y++) for (let x = 0; x < 18 && n < S.SVS_CITY_MAX + 5; x++)
      if (S.svsFree(x, y)) { S.svsAddCity(big, {x, y, side: "us"}); n++; }
    ok(big.cities.length === S.SVS_CITY_MAX, "도시 수 상한", String(big.cities.length));
  }
  // 입력 다듬기
  ok(S.svsMarchIn("") === null && S.svsMarchIn(null) === null && S.svsMarchIn("abc") === null && S.svsMarchIn(0) === null &&
     S.svsMarchIn(-5) === null && S.svsMarchIn("52") === 52 && S.svsMarchIn(52.6) === 53 && S.svsMarchIn(99999) === S.SVS_MARCH_MAX,
     "행군 입력: 비움·글자·0 이하는 비움, 숫자는 정수 초, 상한에서 자른다");
  ok(S.svsText("  a \n\t b\u0000c  ", 16) === "a b c" && S.svsText("x".repeat(40), 16).length === 16 && S.svsText(123, 16) === "" && S.svsText(null, 16) === "",
     "글자 입력: 제어 문자·겹친 공백을 걷고 길이를 자른다");
}

// ── 4. 랠리 — 집결 5분 + 행군 ────────────────────────────────────────────
section("랠리 (집결 5분 + 행군)");
function world() {
  const st = S.svsNewState();
  st.stagger = 0;   // 이 세계들은 연집 간격 0 시절에 만든 것이다(기본값은 2026-12-09 부터 1)
  S.svsAddCity(st, {x: 8, y: 5, side: "us", name: "U44", march: 44});    // c1
  S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "U60", march: 60});    // c2
  S.svsAddCity(st, {x: 12, y: 8, side: "en", name: "E50", march: 50});   // c3
  S.svsAddCity(st, {x: 12, y: 9, side: "en", name: "Efar", march: 75});  // c4
  S.svsAddCity(st, {x: 3, y: 3, side: "us", name: "Join", lead: false}); // c5 — 리더가 아니다
  return st;
}
{
  ok(S.SVS_GATHER === 300, "집결은 5분(300초) 고정", String(S.SVS_GATHER));
  const st = world();
  const r = S.svsTrigger(st, {city: "c3"}, T0);
  ok(r && r.id === "r6" && r.side === "en" && r.city === "c3" && r.name === "E50" && r.t0 === T0 && r.march === 50,
     "상대 리더를 누르면 그 순간부터 랠리가 선다", JSON.stringify(r));
  ok(S.svsDepart(r) === T0 + sec(300) && S.svsLand(r) === T0 + sec(350), "출발 = 시작 + 300초 · 도착 = 출발 + 행군");
  ok(S.svsPhase(r, T0) === "gather" && S.svsPhase(r, T0 + sec(299.9)) === "gather" && S.svsPhase(r, T0 + sec(300)) === "march" &&
     S.svsPhase(r, T0 + sec(349.9)) === "march" && S.svsPhase(r, T0 + sec(350)) === "landed", "집결 → 행군 → 도착");
  ok(S.svsStartFor(S.svsLand(r), 50) === T0, "도착 시각에서 거꾸로 세면 집결 시작이 나온다");
  // 한 리더는 랠리를 한 번에 하나만 연다
  ok(S.svsBusy(st, "c3", T0 + sec(10)) && S.svsTrigger(st, {city: "c3"}, T0 + sec(10)) === null && st.rallies.length === 1,
     "도착 전에는 같은 리더로 또 못 연다");
  ok(!S.svsBusy(st, "c3", T0 + sec(350)) && !!S.svsTrigger(st, {city: "c3"}, T0 + sec(350)), "도착한 뒤에는 다시 연다");
  ok(S.svsTrigger(st, {city: "zz"}, T0) === null, "없는 도시로는 못 연다");
  // 즉석 랠리 — 지도에 없는 리더
  const q = S.svsTrigger(st, {side: "en", name: " Ghost ", march: "58"}, T0);
  ok(q && q.city === null && q.name === "Ghost" && q.march === 58 && q.side === "en", "즉석 랠리 — 행군 시간만으로 선다", JSON.stringify(q));
  ok(S.svsTrigger(st, {side: "en", name: "x", march: ""}, T0) === null, "즉석 랠리는 행군 시간이 있어야 한다");
  // 취소
  ok(S.svsCancel(st, q.id) && !S.svsRally(st, q.id) && !S.svsCancel(st, q.id), "취소하면 사라진다");
}

// ── 5. 카운터 ──────────────────────────────────────────────────────────
// 상대 행군 50 · 간격 2. 우리 U44 는 상대가 건 뒤 50+2−44 = 8초에, U60 은 50+2−60 = −8초(이미 늦음)에 집결해야 한다.
section("카운터");
{
  ok(S.SVS_GAP === 2, "간격 기본값 2초(우리가 고른 값 — 화면이 그렇게 적는다)", String(S.SVS_GAP));
  const st = world();
  const en = S.svsTrigger(st, {city: "c3"}, T0);
  const rows = plain(S.svsCounter(st, en, T0));
  ok(rows.length === 2 && eq(rows.map(w => [w.id, w.fold]), [["c1", false], ["c2", true]]),
     "우리 리더만 · 간격을 맞출 수 있는 리더가 위(펴는 줄) · 상대가 건 순간 이미 늦은 리더는 아래(접는 줄)", rows.map(w => w.id + ":" + w.fold).join(","));
  const u44 = rows.find(w => w.id === "c1"), u60 = rows.find(w => w.id === "c2");
  ok(u44.start === T0 + sec(8) && near(u44.wait, 8), "U44: 상대가 건 뒤 (50 − 44 + 2) = 8초에 집결", u44.wait + "초");
  ok(u60.start === T0 - sec(8) && near(u60.wait, -8), "U60: (50 − 60 + 2) = −8초 — 상대와 동시에 걸어도 늦다", u60.wait + "초");
  ok(near(u44.ifNow, -6) && near(u60.ifNow, 10), "지금 집결하면: U44 는 상대보다 6초 먼저 · U60 은 10초 뒤", u44.ifNow + "/" + u60.ifNow);
  ok(u44.state === "soon" && u60.state === "late", "상태: 8초 남음 = 곧 · 8초 지남 = 지남", u44.state + "/" + u60.state);
  // 집결 5분은 양쪽이 같아서 식에서 사라진다 — 도착 기준으로 다시 세어도 같아야 한다
  ok(u44.start + sec(300 + 44) === S.svsLand(en) + sec(2), "그 시각에 집결하면 상대 도착 2초 뒤에 도착한다");
  // 시간이 흐르면
  const at = t => plain(S.svsCounter(st, en, T0 + sec(t))).find(w => w.id === "c1");
  ok(at(-30).state === "wait" && at(-2.01).state === "wait" && at(-2).state === "soon" && at(7.9).state === "soon" &&
     at(8).state === "go" && at(10.9).state === "go" && at(11).state === "late",
     "대기 → 곧(10초 전) → 지금(시각이 되고 3초) → 지남", [-30, -2, 7.9, 8, 10.9, 11].map(t => at(t).state).join(","));
  ok(S.svsState(10.01) === "wait" && S.svsState(10) === "soon" && S.svsState(0.01) === "soon" && S.svsState(0) === "go" &&
     S.svsState(-2.99) === "go" && S.svsState(-3) === "late", "상태 경계가 SVS_SOON · SVS_GO 를 따른다");
  // 집결함 — 제때 누르면 +2.0, 1.5초 늦게 누르면 +3.5
  const mine = S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(9.5));
  ok(mine && mine.vs === en.id && mine.vsLand === S.svsLand(en) && near(S.svsDelta(mine), 3.5), "1.5초 늦게 집결하면 상대 도착 +3.5초",
     String(S.svsDelta(mine)));
  const done = plain(S.svsCounter(st, en, T0 + sec(20))).find(w => w.id === "c1");
  ok(done.state === "done" && done.done === mine.id && near(done.delta, 3.5), "그 줄은 「집결함」과 실제 차이를 보인다", JSON.stringify(done));
  // 다른 랠리를 들고 있는 리더
  {
    const s2 = world();
    S.svsTrigger(s2, {city: "c1"}, T0 - sec(100));                 // U44 는 이미 자기 랠리 중
    const e2 = S.svsTrigger(s2, {city: "c3"}, T0);
    const row = plain(S.svsCounter(s2, e2, T0)).find(w => w.id === "c1");
    ok(row.state === "busy" && row.done === null && row.fold === true, "다른 랠리 중인 리더는 busy — 집결 시각을 지나서 도착하는 랠리면 접는다", JSON.stringify([row.state, row.fold]));
    ok(S.svsTrigger(s2, {city: "c1", vs: e2.id}, T0) === null, "그 리더로는 카운터를 못 연다");
  }
  // 간격을 바꾸면 그만큼 민다
  st.gap = 5;
  ok(near(plain(S.svsCounter(st, en, T0)).find(w => w.id === "c2").wait, -5), "간격 5초면 3초씩 늦춰진다");
  st.gap = 2;

  // 수기 보정 — 늦게 눌렀으면 시작을 당긴다. 이 랠리를 겨눈 우리 카운터의 차이도 같이 움직인다
  S.svsNudge(st, en.id, -5, 0);
  ok(en.t0 === T0 - sec(5) && S.svsLand(en) === T0 + sec(345) && mine.vsLand === S.svsLand(en) && near(S.svsDelta(mine), 8.5),
     "상대 시작을 5초 당기면 우리 카운터는 +8.5초가 된다", String(S.svsDelta(mine)));
  // 행군 보정 — 그 도시의 실측으로도 남는다
  S.svsNudge(st, en.id, 0, 3);
  ok(en.march === 53 && S.svsCity(st, "c3").march === 53 && near(S.svsDelta(mine), 5.5), "상대 행군 +3초 → 도시 실측도 53 · 차이 +5.5초",
     en.march + "/" + S.svsCity(st, "c3").march + "/" + S.svsDelta(mine));
  S.svsNudge(st, en.id, 0, -9999);
  ok(en.march === 1, "행군 보정은 1초 아래로 안 내려간다", String(en.march));
  ok(S.svsNudge(st, "zz", 1, 1) === null, "없는 랠리는 못 고친다");
  // 상대 랠리를 취소하면 우리 랠리는 남고 겨눔만 풀린다
  S.svsCancel(st, en.id);
  ok(S.svsRally(st, mine.id) && mine.vs === null && mine.vsLand === null && S.svsDelta(mine) === null, "상대 랠리를 취소하면 겨눔이 풀린다");
}

// ── 5-1. 접는 줄 ───────────────────────────────────────────────────────
// 상대 여섯이 한꺼번에 걸면 카드 여섯 장에 「다른 랠리 중」 · 「지남」만 스물 몇 줄이 깔린다(6 대 6 시뮬레이션에서 36줄 중 25줄).
// 간격을 맞출 길이 없는 리더는 접는다. 다만 접힘은 **누가 눌러야 바뀌는 값**(시작 시각 · 랠리 · 기록)만 본다 —
// 시간이 흘러서 줄이 접히면 누르려는 찰나에 버튼이 밀린다.
section("접는 줄 (svsCounter 의 fold)");
function worldF() {
  const st = S.svsNewState();
  st.stagger = 0;   // 이 세계들은 연집 간격 0 시절에 만든 것이다(기본값은 2026-12-09 부터 1)
  S.svsAddCity(st, {x: 8, y: 5, side: "us", name: "U44", march: 44});    // c1  상대 E50 이 건 뒤 +8초
  S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "U48", march: 48});    // c2  +4초
  S.svsAddCity(st, {x: 7, y: 4, side: "us", name: "U54", march: 54});    // c3  −2초 — 「지금」 구간 안(같이 걸면 된다)
  S.svsAddCity(st, {x: 8, y: 4, side: "us", name: "U55", march: 55});    // c4  −3초 — 같이 걸어도 「지금」 구간을 넘긴다
  S.svsAddCity(st, {x: 6, y: 3, side: "us", name: "U70", march: 70});    // c5  −18초
  S.svsAddCity(st, {x: 12, y: 8, side: "en", name: "E50", march: 50});   // c6
  S.svsAddCity(st, {x: 12, y: 9, side: "en", name: "E58", march: 58});   // c7
  return st;
}
const sig = rows => rows.map(w => w.id + (w.fold ? "*" : "")).join(" ");   // 줄의 순서와 접힘 — "c3 c2 c1 c4* c5*"
{
  ok(S.SVS_GO === 3, "「지금」 구간 3초(우리가 고른 값)", String(S.SVS_GO));
  // ① 상대가 건 순간에 이미 늦은 리더
  {
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0);
    const rows = plain(S.svsCounter(st, en, T0));
    ok(sig(rows) === "c3 c2 c1 c4* c5*", "펴는 줄은 집결 시각이 이른 순 · 접는 줄은 덜 늦는 순", sig(rows));
    ok(rows[0].state === "go" && rows[3].state === "late" && near(rows[0].wait, -2) && near(rows[3].wait, -3),
       "경계: −2초(「지금」 구간 안)는 편다 · −3초(구간 끝)는 접는다", rows.map(w => w.wait + ":" + w.state).join(" "));
    st.gap = 2.1;
    ok(sig(plain(S.svsCounter(st, en, T0))) === "c4 c3 c2 c1 c5*", "간격을 0.1초 늘리면 −2.9초가 되어 펴진다(간격은 사람이 바꾸는 값이다)", sig(plain(S.svsCounter(st, en, T0))));
  }
  // ② 그 리더의 다른 랠리가 집결 시각(+3초)을 지나서 도착한다 — U44 의 집결 시각은 +8초, 구간 끝은 +11초
  {
    const tie = t => { const st = worldF(); S.svsTrigger(st, {city: "c1"}, T0 + sec(t)); return {st, en: S.svsTrigger(st, {city: "c6"}, T0)}; };
    const a = tie(-333), b = tie(-333.1);           // U44 의 자기 랠리가 +11.0초 / +10.9초에 도착
    const ra = plain(S.svsCounter(a.st, a.en, T0)).find(w => w.id === "c1"), rb = plain(S.svsCounter(b.st, b.en, T0)).find(w => w.id === "c1");
    ok(ra.state === "busy" && ra.fold === true, "구간 끝(+11.0초)에 도착하는 랠리를 들고 있으면 접는다 — 누를 수 있는 순간이 없다", JSON.stringify([ra.state, ra.fold]));
    ok(rb.state === "busy" && rb.fold === false, "0.1초 먼저(+10.9초) 도착하면 편 채로 둔다 — 지금은 랠리 중이지만 제때 풀린다", JSON.stringify([rb.state, rb.fold]));
    ok(sig(plain(S.svsCounter(a.st, a.en, T0))) === "c3 c2 c1* c4* c5*", "접힌 줄 안에서도 덜 늦는 순(집결 시각이 늦은 리더가 앞)", sig(plain(S.svsCounter(a.st, a.en, T0))));
    const rb2 = plain(S.svsCounter(b.st, b.en, T0 + sec(10.9))).find(w => w.id === "c1");
    ok(rb2.state === "go" && rb2.fold === false, "그 랠리가 도착하면 그 줄은 「지금」이 된다(접힘은 그대로)", JSON.stringify([rb2.state, rb2.fold]));
    // 묶어 둔 랠리가 도착하고, 기록으로 내려간 뒤에도 접힌 채다
    const ra2 = plain(S.svsCounter(a.st, a.en, T0 + sec(11))).find(w => w.id === "c1");
    ok(ra2.state === "late" && ra2.fold === true, "묶어 둔 랠리가 도착해도 접힌 채다(이제 누를 수 있는 칩이 된다)", JSON.stringify([ra2.state, ra2.fold]));
    ok(S.svsExpire(a.st, T0 + sec(41)) && a.st.rallies.length === 1 && a.st.log.length === 1 && a.st.log[0].city === "c1",
       "(전제) 그 랠리가 기록으로 내려갔다 — 기록이 도시를 들고 있다", JSON.stringify(a.st.log[0]));
    const ra3 = plain(S.svsCounter(a.st, a.en, T0 + sec(41))).find(w => w.id === "c1");
    ok(ra3.state === "late" && ra3.fold === true, "기록으로 내려간 뒤에도 접힌 채다 — 「그때 다른 데 묶여 있었다」를 기록에서 읽는다", JSON.stringify([ra3.state, ra3.fold]));
  }
  // 제때 못 누른 줄은 접지 않는다 — 시간이 흘러서 접히면 버튼이 밀린다
  {
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0);
    const late = plain(S.svsCounter(st, en, T0 + sec(60)));
    ok(sig(late) === "c3 c2 c1 c4* c5*" && late.slice(0, 3).every(w => w.state === "late"), "아무도 안 눌렀으면 1분 뒤에도 줄은 그 자리다(전부 「지남」)", sig(late));
    // 그 리더가 다른 랠리를 걸면(누른 것이다) 그때 접힌다
    const e2 = S.svsTrigger(st, {city: "c7"}, T0 + sec(55));
    const mine = S.svsTrigger(st, {city: "c1", vs: e2.id}, T0 + sec(61));
    ok(!!mine && sig(plain(S.svsCounter(st, en, T0 + sec(61)))) === "c3 c2 c1* c4* c5*", "놓친 리더가 다른 상대에게 집결하면 이 카드에서는 접힌다", sig(plain(S.svsCounter(st, en, T0 + sec(61)))));
    const there = plain(S.svsCounter(st, e2, T0 + sec(61))).find(w => w.id === "c1");
    ok(there.state === "done" && there.fold === false, "겨눈 쪽 카드에서는 「집결함」 줄로 남는다", JSON.stringify([there.state, there.fold]));
    S.svsCancel(st, mine.id);
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(62)))) === "c3 c2 c1 c4* c5*", "그 랠리를 취소하면 다시 펴진다");
  }
  // 집결해도 줄은 제자리 — 편 줄은 편 채로 · 접힌 리더는 접는 줄 안에서 「집결함」
  {
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0);
    S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(4));            // U48 — 제때
    S.svsTrigger(st, {city: "c4", vs: en.id}, T0 + sec(5));            // U55 — 접힌 리더가 늦게라도
    const rows = plain(S.svsCounter(st, en, T0 + sec(6)));
    ok(sig(rows) === "c3 c2 c1 c4* c5*", "집결해도 순서 · 접힘은 그대로다", sig(rows));
    const u48 = rows.find(w => w.id === "c2"), u55 = rows.find(w => w.id === "c4");
    ok(u48.state === "done" && near(u48.delta, 2) && u55.state === "done" && near(u55.delta, 10), "제때 +2.0초 · 접힌 리더는 +10.0초로 「집결함」", u48.delta + "/" + u55.delta);
    // 다른 상대의 카드에서는 그 둘이 묶인 리더다
    const e2 = S.svsTrigger(st, {city: "c7"}, T0 + sec(6));
    ok(sig(plain(S.svsCounter(st, e2, T0 + sec(6)))) === "c3 c1 c2* c4* c5*", "다른 상대의 카드: 랠리 중인 둘은 접힌다", sig(plain(S.svsCounter(st, e2, T0 + sec(6)))));
  }
  // 상대보다 먼저 도착한 카운터는 상대 카드보다 먼저 기록으로 내려간다 — 그래도 그 줄은 「집결함」이다
  {
    const st = world(), en = S.svsTrigger(st, {city: "c3"}, T0);
    S.svsTrigger(st, {city: "c1", vs: en.id}, T0);                     // 8초 일찍 → 상대보다 6초 먼저 도착(T0+344)
    ok(S.svsExpire(st, T0 + sec(375)) && st.rallies.length === 1 && st.rallies[0].id === en.id && st.log[0].vs === en.id && st.log[0].city === "c1",
       "(전제) 우리 카운터가 먼저 기록으로 내려갔다 — 기록이 겨눈 랠리를 들고 있다", JSON.stringify(st.log[0]));
    const row = plain(S.svsCounter(st, en, T0 + sec(375))).find(w => w.id === "c1");
    ok(row.state === "done" && row.done === null && near(row.delta, -6) && row.fold === false, "그 줄은 「집결함 · −6.0초」 그대로다", JSON.stringify(row));
    // 기록의 카운터는 **그 리더**의 것이다 — 같은 상대를 겨눈 기록이 있다고 다른 리더의 줄까지 「집결함」이 되면 안 된다
    const other = plain(S.svsCounter(st, en, T0 + sec(375))).find(w => w.id === "c2");
    ok(other.state === "late" && other.delta === null && other.done === null, "집결하지 않은 다른 리더의 줄은 그대로 「지남」이다(차이 값도 없다)", JSON.stringify([other.state, other.delta, other.done]));
  }
  // 집결하지 않은 줄에는 차이 값이 없다 — 0 이 들어가면 화면이 「+0.0초」를 적는다
  {
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0);
    S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(4));
    const rows = plain(S.svsCounter(st, en, T0 + sec(5)));
    ok(rows.filter(w => w.id !== "c2").every(w => w.delta === null && w.done === null) && near(rows.find(w => w.id === "c2").delta, 2),
       "차이(delta)는 집결한 줄에만 있다", rows.map(w => w.id + ":" + w.delta).join(" "));
  }
  // 도시를 지우거나 리더 표시를 꺼도 남은 리더의 줄 · 접힘은 그대로다 — 기록 · 랠리가 없는 도시를 가리켜도 안 죽는다
  {
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0), e2 = S.svsTrigger(st, {city: "c7"}, T0);
    S.svsTrigger(st, {city: "c1", vs: e2.id}, T0 + sec(1));            // U44 는 E58 에 묶인다 → E50 카드에서 접힌다
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(1)))) === "c3 c2 c1* c4* c5*", "(전제) 다른 상대에게 간 U44 는 이 카드에서 접힌다", sig(plain(S.svsCounter(st, en, T0 + sec(1)))));
    S.svsDelCity(st, "c2");
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(2)))) === "c3 c1* c4* c5*", "도시를 지우면 그 줄만 빠진다", sig(plain(S.svsCounter(st, en, T0 + sec(2)))));
    S.svsCity(st, "c3").lead = false;
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(2)))) === "c1* c4* c5*", "리더 표시를 끄면 그 줄만 빠진다", sig(plain(S.svsCounter(st, en, T0 + sec(2)))));
    S.svsDelCity(st, "c1");                                            // 랠리를 들고 있는 도시를 지운다 — 랠리는 남는다
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(3)))) === "c4* c5*" && st.rallies.length === 3, "랠리 중인 도시를 지워도 남은 줄은 그대로다(그 랠리는 남는다)", sig(plain(S.svsCounter(st, en, T0 + sec(3)))));
    S.svsExpire(st, T0 + sec(376));                                    // U44 의 랠리(+345 도착)가 기록으로 — 없는 도시를 가리키는 기록
    const back = S.svsClean(plain(st));
    ok(st.log.length === 1 && st.log[0].city === "c1" && back.log[0].city === null && sig(plain(S.svsCounter(back, S.svsRally(back, en.id), T0 + sec(376)))) === "c4* c5*",
       "없는 도시를 가리키는 기록은 다시 읽을 때 도시를 비운다 — 남은 줄은 그대로", JSON.stringify([st.log[0].city, back.log[0].city]));
  }
  // 아무 순서로나 눌러 본다(씨앗 고정) — 줄의 순서와 접힘은 ① 시간만 흘러서는 ② 랠리가 기록으로 내려가서는 ③ 그 카드에서 [집결함] 을 눌러서는
  // ④ 저장했다 읽어서는 안 바뀐다. 손으로 고른 시나리오가 안 밟는 조합(연달아 여는 랠리 · 취소 · 보정 · 즉석 랠리 · 소수 간격)을 훑는다
  {
    let seed = 20261114;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, ri = n => Math.floor(rnd() * n);
    const cards = (st, now) => Object.fromEntries(st.rallies.filter(r => r.side === "en").map(r => [r.id, sig(plain(S.svsCounter(st, r, now)))]));
    const bad = [], ops = {trig: 0, adhoc: 0, press: 0, cancel: 0, nudge: 0, expire: 0, folded: 0};
    for (let it = 0; it < 250; it++) {
      const st = S.svsNewState();
      st.gap = [0, 2, 2.5, 5, 10][ri(5)];
      let now = T0;
      for (let i = 0, n = 4 + ri(4); i < n; i++) S.svsAddCity(st, {x: i, y: ri(5), side: i % 2 ? "en" : "us", name: "L" + i, march: 30 + ri(60)});
      for (let step = 0; step < 30; step++) {
        const op = ri(10), en = S.svsLeads(st, "en"), live = st.rallies.filter(r => r.side === "en");
        if (op < 2) { if (S.svsTrigger(st, {city: en[ri(en.length)].id}, now)) ops.trig++; }
        else if (op === 2) { S.svsTrigger(st, {side: "en", name: "adhoc", march: 30 + ri(60)}, now); ops.adhoc++; }
        else if (op < 5 && live.length) {
          const e = live[ri(live.length)], rows = S.svsCounter(st, e, now), w = rows[ri(rows.length)], was = sig(plain(rows));
          if (w && S.svsTrigger(st, {city: w.id, vs: e.id}, now)) {
            ops.press++;
            const is = sig(plain(S.svsCounter(st, e, now)));
            if (is !== was) bad.push("③ 눌러서 바뀜 " + was + " → " + is);
          }
        }
        else if (op === 5 && st.rallies.length) { S.svsCancel(st, st.rallies[ri(st.rallies.length)].id); ops.cancel++; }
        else if (op === 6 && st.rallies.length) { S.svsNudge(st, st.rallies[ri(st.rallies.length)].id, [-5, -1, 1, 5][ri(4)], ri(3) ? 0 : [-1, 1][ri(2)]); ops.nudge++; }
        else now += sec(ri(4) ? ri(30) : ri(200));
        const a = cards(st, now);
        ops.folded += Object.values(a).filter(s => s.includes("*")).length;
        now += sec(ri(120));
        const b = cards(st, now);
        for (const k in a) if (a[k] !== b[k]) bad.push("① 시간만으로 바뀜 " + a[k] + " → " + b[k]);
        if (S.svsExpire(st, now)) ops.expire++;
        const c = cards(st, now);
        for (const k in c) if (c[k] !== a[k]) bad.push("② 기록으로 내려가며 바뀜 " + a[k] + " → " + c[k]);
        const d = cards(S.svsClean(plain(st)), now);
        for (const k in c) if (c[k] !== d[k]) bad.push("④ 다시 읽으며 바뀜 " + c[k] + " → " + d[k]);
      }
    }
    ok(bad.length === 0, "아무 순서로 눌러도(250판 × 30수) 줄의 순서 · 접힘은 시간 · 기록 · 그 카드의 [집결함] · 다시 읽기로 안 바뀐다", bad.length + "건 — " + bad.slice(0, 3).join(" | "));
    ok(ops.press > 300 && ops.expire > 300 && ops.cancel > 200 && ops.nudge > 200 && ops.adhoc > 200 && ops.folded > 1000,
       "(전제) 그 훑기가 헛돌지 않았다 — 누르기 · 기록 · 취소 · 보정 · 즉석 랠리 · 접힌 카드를 실제로 밟았다", JSON.stringify(ops));
  }
  // 시간만 흘려 본다 — 아무도 안 누르는 동안 줄의 순서와 접힘은 한 번도 안 바뀐다
  {
    const st = worldF();
    S.svsTrigger(st, {city: "c5"}, T0 - sec(200));      // U70 도착 +170
    S.svsTrigger(st, {city: "c1"}, T0 - sec(335));      // U44 도착 +9  — E50 의 구간 끝(+11) 전에 풀린다
    S.svsTrigger(st, {city: "c2"}, T0 - sec(330));      // U48 도착 +18 — E50(+7) · E58(+18) 둘 다 못 간다
    const e1 = S.svsTrigger(st, {city: "c6"}, T0), e2 = S.svsTrigger(st, {city: "c7"}, T0 + sec(3));
    const first = {[e1.id]: sig(plain(S.svsCounter(st, e1, T0 + sec(3)))), [e2.id]: sig(plain(S.svsCounter(st, e2, T0 + sec(3))))};
    ok(first[e1.id] === "c3 c1 c2* c4* c5*" && first[e2.id] === "c4 c3 c1 c2* c5*", "(전제) 두 카드의 처음 모양", first[e1.id] + " / " + first[e2.id]);
    const seen = new Set(), moved = [];
    let steps = 0;
    for (let t = 3; t < 400; t += 0.7) {                // E50 카드는 +380초, E58 카드는 +391초에 내려간다
      const now = T0 + sec(t);
      S.svsExpire(st, now);
      for (const id of [e1.id, e2.id]) {
        const en = S.svsRally(st, id);
        if (!en) continue;
        const rows = plain(S.svsCounter(st, en, now));
        rows.forEach(w => seen.add(id + ":" + w.id + ":" + w.state));
        if (sig(rows) !== first[id]) moved.push(t.toFixed(1) + "초 " + id + " " + sig(rows));
        steps++;
      }
    }
    ok(moved.length === 0, "시간이 흘러도 줄의 순서 · 접힘이 안 바뀐다(" + steps + "번 훑음)", moved.slice(0, 3).join(" | "));
    // 헛돌지 않았는지 — 그사이 상태는 실제로 바뀌었고, 랠리는 기록으로 내려갔다
    ok(["busy", "go", "late"].every(s => seen.has(e1.id + ":c1:" + s)) && ["busy", "late"].every(s => seen.has(e2.id + ":c2:" + s)) &&
       ["busy", "soon", "go", "late"].every(s => seen.has(e2.id + ":c1:" + s)),
       "(전제) 훑는 동안 줄의 상태는 실제로 바뀌었다", [...seen].filter(k => /:c[12]:/.test(k)).join(" "));
    ok(st.rallies.length === 0 && st.log.length === 5 && st.log.every(g => typeof g.city === "string"), "(전제) 다섯 랠리가 전부 기록으로 내려갔다", String(st.log.length));
  }
}

// ── 5-2. 카운터 가능 표 ─────────────────────────────────────────────────
// 전투 전에 보는 표. 양쪽 집결이 같은 5분이라 "상대가 건 뒤 몇 초" 는 행군 차이 + 간격뿐이다.
section("카운터 가능 표 (svsMatrix)");
{
  const st = world();                                  // 우리 U44 · U60 (+ 리더가 아닌 Join) / 상대 E50 · Efar 75
  const mx = plain(S.svsMatrix(st));
  ok(eq(mx.us.map(c => [c.id, c.march, c.est]), [["c1", 44, false], ["c2", 60, false]]) && eq(mx.en.map(c => [c.id, c.march, c.est]), [["c3", 50, false], ["c4", 75, false]]),
     "행 = 우리 리더 · 열 = 상대 리더 · 리더가 아닌 도시는 없다", JSON.stringify([mx.us, mx.en]));
  ok(eq(mx.cells, [[{wait: 8, state: "soon", best: 2}, {wait: 33, state: "wait", best: 2}],
                   [{wait: -8, state: "late", best: 10}, {wait: 17, state: "wait", best: 2}]]),
     "칸 = 상대 행군 − 우리 행군 + 간격 · 가장 빨라도 max(간격, 우리 행군 − 상대 행군)", JSON.stringify(mx.cells));
  // 표의 칸은 그 상대가 실제로 랠리를 건 순간의 카운터 줄과 같아야 한다 — 표와 트래커가 다른 산수를 하면 안 된다
  {
    const bad = [];
    const big = worldF();
    S.svsAddCity(big, {x: 13, y: 8, side: "en", name: "E40", march: 40});
    S.svsAddCity(big, {x: 13, y: 9, side: "en", name: "E66", march: 66});
    for (const gap of [0, 2, 2.5, 10]) {
      big.gap = gap;
      const m = plain(S.svsMatrix(big));
      m.en.forEach((e, j) => {
        const s2 = S.svsClean(plain(big));
        const en = S.svsTrigger(s2, {city: e.id}, T0);
        const rows = plain(S.svsCounter(s2, en, T0));
        m.us.forEach((u, i) => {
          const c = m.cells[i][j], w = rows.find(x => x.id === u.id);
          if (!near((w.start - T0) / 1000, c.wait) || w.state !== c.state || w.fold !== (c.state === "late") || !near(c.best, Math.max(gap, w.ifNow)))
            bad.push(gap + ":" + u.name + "→" + e.name + " " + JSON.stringify(c) + " vs " + JSON.stringify([w.start - T0, w.state, w.fold, w.ifNow]));
        });
      });
    }
    ok(bad.length === 0, "표의 칸 = 그 상대가 건 순간의 카운터 줄(집결 시각 · 상태 · 접힘 · 가장 빠른 도착) — 간격 넷 × 20칸", bad.slice(0, 2).join(" | "));
    big.gap = 2;
    const m = plain(S.svsMatrix(big));
    ok(eq(m.us.map(c => c.march), [44, 48, 54, 55, 70]) && eq(m.en.map(c => c.march), [40, 50, 58, 66]), "둘 다 행군이 짧은 순", JSON.stringify([m.us.map(c => c.march), m.en.map(c => c.march)]));
  }
  // 실측이 없는 리더는 추정을 쓰고 그렇게 표시한다 — 버프는 추정에만 든다
  S.svsAddCity(st, {x: 6, y: 5, side: "us", name: "Uest"});             // c6 — 1줄 모서리 옆 칸 · 표 43초
  ok(eq(plain(S.svsMatrix(st)).us.map(c => [c.id, c.march, c.est, c.src]), [["c6", 43, true, "tbl"], ["c1", 44, false, "set"], ["c2", 60, false, "set"]]),
     "실측이 없으면 칸별 표(43초)를 쓰고 est · src=tbl 로 표시한다", JSON.stringify(plain(S.svsMatrix(st)).us));
  st.pets = true;
  ok(eq(plain(S.svsMatrix(st)).us.map(c => [c.id, c.march]), [["c6", 36], ["c1", 44], ["c2", 60]]), "펫을 켜면 표 칸만 펫 있음 표(36초)로 — 실측은 그대로");
  st.pets = false;
  st.buff = 25;
  ok(eq(plain(S.svsMatrix(st)).us.map(c => [c.id, c.march]), [["c6", 43], ["c1", 44], ["c2", 60]]), "버프 25%: 표 칸은 그대로 43초");
  st.buff = 0;
  // 간격
  st.gap = 10;
  {
    const m = plain(S.svsMatrix(st)), u60 = m.cells[m.us.findIndex(c => c.id === "c2")][0];
    ok(eq(u60, {wait: 0, state: "go", best: 10}), "간격 10초: U60 → E50 은 0초 — 건 순간 같이 눌러야 하는 자리(go)", JSON.stringify(u60));
  }
  st.gap = 0;
  ok(eq(plain(S.svsMatrix(st)).cells[0][0], {wait: 7, state: "soon", best: 0}), "간격 0초: 가장 빠른 도착은 +0초(같은 순간)", JSON.stringify(plain(S.svsMatrix(st)).cells[0][0]));
  // 한쪽이 비면 빈 표
  ok(eq(plain(S.svsMatrix(S.svsNewState())), {us: [], en: [], cells: []}), "리더가 없으면 빈 표");
  {
    const s2 = S.svsNewState();
    S.svsAddCity(s2, {x: 8, y: 5, side: "us", name: "A", march: 44});
    ok(eq(plain(S.svsMatrix(s2)).cells, [[]]) && plain(S.svsMatrix(s2)).en.length === 0, "상대 리더가 없으면 행만 있고 칸이 없다");
  }
}

// ── 5-3. 캐슬 도착 순서 — 연집 · 카운터 · 역카운터 ──────────────────────────
// 전략(사용자 설명 2026-11-15): 상대가 연집으로 건다 → 우리 다른 리더가 카운터 → 상대가 역카운터 → 우리가 다시 카운터 … 가 이어진다.
// 이름은 전부 도착 순서로만 붙는다. 손으로 센 시나리오(worldF · 간격 2초):
//   r8  E50   T0 에 검      → 도착 +350      상대 연집 1/2 (맨 앞)
//   r9  E58   T0+1 에 검    → 도착 +359      상대 연집 2/2 · 앞 도착 +9
//   r10 U48   T0+13 에 집결 → 도착 +361      카운터 · 앞 도착 +2        (359 + 2 − 348 = 13)
//   r11 Ghost T0+24 · 행군 45 → 도착 +369    역카운터 · 앞 도착 +8
//   r12 U44   T0+27 에 집결 → 도착 +371      카운터 · 앞 도착 +2        (369 + 2 − 344 = 27)
section("캐슬 도착 순서 (svsChain)");
function chainWorld(upTo) {
  const st = worldF();
  const r8 = S.svsTrigger(st, {city: "c6"}, T0);
  const r9 = upTo >= 9 ? S.svsTrigger(st, {city: "c7"}, T0 + sec(1)) : null;
  const r10 = upTo >= 10 ? S.svsTrigger(st, {city: "c2", vs: r9.id}, T0 + sec(13)) : null;
  const r11 = upTo >= 11 ? S.svsTrigger(st, {side: "en", name: "Ghost", march: 45}, T0 + sec(24)) : null;
  const r12 = upTo >= 12 ? S.svsTrigger(st, {city: "c1", vs: r11.id}, T0 + sec(27)) : null;
  return {st, r8, r9, r10, r11, r12};
}
const chainSig = ch => ch.items.map(x => x.id + ":" + x.side + ":" + x.role + ":" + x.pos + "/" + x.of + ":" + (x.since == null ? "-" : x.since) + ":" + (x.next ? x.next.id + "+" + x.nextGap : "-")).join(" | ");
{
  ok(eq(plain(S.svsChain(S.svsNewState()).items), []) && S.svsChain(S.svsNewState()).bare === null && S.svsChain(S.svsNewState()).covered === 0, "랠리가 없으면 빈 순서 · 경고 없음");
  {
    const w = chainWorld(8), ch = S.svsChain(w.st);
    ok(ch.items.length === 1 && ch.items[0].role === "open" && ch.items[0].of === 1 && ch.items[0].since === null && ch.items[0].next === null &&
       ch.bare && ch.bare.items.length === 1 && ch.bare.items[0].id === "r8" && ch.covered === 0,
       "상대 랠리 하나: 맨 앞 · 받는 우리 랠리 없음(bare)", chainSig(ch));
  }
  {
    const w = chainWorld(12), before = JSON.stringify(w.st), ch = S.svsChain(w.st);
    ok(w.r8.id === "r8" && w.r12.id === "r12" && [w.r8, w.r9, w.r10, w.r11, w.r12].map(r => (S.svsLand(r) - T0) / 1000).join() === "350,359,361,369,371",
       "(전제) 다섯 랠리의 도착이 +350 · +359 · +361 · +369 · +371", [w.r8, w.r9, w.r10, w.r11, w.r12].map(r => (S.svsLand(r) - T0) / 1000).join());
    ok(chainSig(ch) === "r8:en:open:1/2:-:r10+11 | r9:en:chain:2/2:9:r10+2 | r10:us:counter:1/1:2:r11+8 | r11:en:recounter:1/1:8:r12+2 | r12:us:counter:1/1:2:-",
       "연집 2 → 카운터 → 역카운터 → 카운터: 역할 · 연집 자리 · 앞 도착과의 차이 · 뒤따르는 반대편 도착", chainSig(ch));
    ok(ch.waves.length === 4 && ch.waves.map(v => v.side + v.items.length).join() === "en2,us1,en1,us1" && ch.waves[0].gapLast === 2 && ch.waves[0].gapFirst === 11 && ch.waves[3].next === null,
       "묶음 넷 — 상대 연집의 마지막 도착 뒤 2초 · 첫 도착 뒤 11초에 우리 도착", ch.waves.map(v => v.side + v.items.length + ":" + v.gapLast + "/" + v.gapFirst).join());
    ok(ch.bare === null && ch.covered === 2 && ch.sumLast === 4 && ch.sumFirst === 13 && ch.multi === true,
       "맨 뒤가 우리라 경고 없음 · 상대 도착 뒤 우리 도착까지 합계 4초(첫 도착부터 세면 13초)", [ch.covered, ch.sumLast, ch.sumFirst, ch.multi].join("/"));
    ok(ch.by.r11 === ch.items[3] && ch.by.r8.next === ch.by.r10 && ch.by.zz === undefined && !("constructor" in ch.by), "by 로 랠리 하나의 자리를 찾는다(원형 없는 표)");
    ok(JSON.stringify(w.st) === before, "svsChain 은 상태를 고치지 않는다");
    // 합계는 순서의 「카운터」 줄에 적힌 +N초를 더한 값과 같다 — 화면에서 사람이 그렇게 검산한다
    ok(ch.items.filter(x => x.role === "counter").reduce((s, x) => s + x.since, 0) === ch.sumLast, "합계 = 카운터 줄의 「앞 도착과의 차이」를 더한 값");
  }
  {
    // 역카운터가 들어온 순간 — 맨 뒤가 상대다
    const w = chainWorld(11), ch = S.svsChain(w.st);
    ok(ch.bare && ch.bare.items.map(x => x.id).join() === "r11" && ch.covered === 1 && ch.sumLast === 2 && ch.sumFirst === 11 && ch.by.r10.next.id === "r11" && ch.by.r11.next === null,
       "역카운터가 들어오면 그 랠리가 bare — 합계는 받은 묶음만 센다", chainSig(ch));
    // 그 역카운터를 취소하면 다시 맨 뒤가 우리
    S.svsCancel(w.st, "r11");
    ok(S.svsChain(w.st).bare === null && S.svsChain(w.st).by.r10.next === null, "역카운터를 취소하면 경고가 사라진다");
  }
  {
    // 연집으로 끝나는 순서 — 맨 뒤 묶음 전체가 bare
    const w = chainWorld(9), ch = S.svsChain(w.st);
    ok(ch.bare && ch.bare.items.map(x => x.id).join() === "r8,r9" && ch.covered === 0 && ch.sumLast === 0 && ch.multi === false && ch.items.every(x => x.next === null),
       "상대 연집만 있으면 묶음 전체가 bare · 합계 0", chainSig(ch));
    // 연집 사이(첫 도착 뒤 · 둘째 도착 앞)에 우리 랠리가 끼면 묶음이 갈린다 — U44 가 +352 에 도착
    S.svsTrigger(w.st, {city: "c1", vs: "r8"}, T0 + sec(8));
    const c2 = S.svsChain(w.st);
    ok(chainSig(c2) === "r8:en:open:1/1:-:r10+2 | r10:us:counter:1/1:2:r9+7 | r9:en:recounter:1/1:7:-" && c2.bare.items[0].id === "r9" && c2.multi === false,
       "연집의 첫 도착만 받으면 둘째 도착은 그 카운터를 받는 역카운터가 된다(도착 순서 그대로)", chainSig(c2));
  }
  {
    // 같은 순간이면 상대가 먼저 — 간격 0 으로 제때 누른 카운터는 「받는 랠리 +0」 이다. 0.1초라도 먼저 도착하면 순서가 뒤집힌다
    const st = worldF(); st.gap = 0;
    const en = S.svsTrigger(st, {city: "c6"}, T0), us = S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(6));
    ok(S.svsLand(us) === S.svsLand(en) && chainSig(S.svsChain(st)) === "r8:en:open:1/1:-:r9+0 | r9:us:counter:1/1:0:-", "같은 순간에 도착하면 상대 → 우리 순", chainSig(S.svsChain(st)));
    S.svsNudge(st, us.id, -0.1, 0);
    ok(chainSig(S.svsChain(st)) === "r9:us:open:1/1:-:r8+0.1 | r8:en:recounter:1/1:0.1:-" && S.svsChain(st).bare.items[0].id === "r8", "우리가 0.1초 먼저 도착하면 상대 도착이 맨 뒤다(받는 랠리 없음)", chainSig(S.svsChain(st)));
    // 동률 규칙은 랠리가 걸린 순서와 무관하다 — 우리 랠리가 목록에서 앞에 있어도(먼저 걸었어도) 같은 순간이면 상대가 먼저다
    const s2 = worldF();
    const u2 = S.svsTrigger(s2, {city: "c1"}, T0 + sec(6)), e2 = S.svsTrigger(s2, {city: "c6"}, T0);
    ok(s2.rallies[0] === u2 && S.svsLand(u2) === S.svsLand(e2) && chainSig(S.svsChain(s2)) === "r9:en:open:1/1:-:r8+0 | r8:us:counter:1/1:0:-", "우리 랠리를 먼저 걸었어도 같은 순간에 도착하면 상대 → 우리 순", chainSig(S.svsChain(s2)));
  }
  {
    // 셋 이상 이어지는 묶음 — 「앞 도착과의 차이」는 **바로 앞** 도착과의 차이다(묶음의 첫 도착부터 센 값이 아니다).
    // 둘짜리 묶음으로만 재면 둘이 같아서 이 검사가 헛돈다(독립 검증이 그 변형을 심어 통과시켰다)
    const st = worldF();
    S.svsTrigger(st, {city: "c6"}, T0);                                   // r8  상대 +350
    S.svsTrigger(st, {city: "c7"}, T0 + sec(1));                          // r9  상대 +359
    S.svsTrigger(st, {side: "en", name: "Ghost", march: 45}, T0 + sec(16));   // r10 상대 +361
    S.svsTrigger(st, {city: "c2"}, T0 + sec(15));                         // r11 우리 +363
    S.svsTrigger(st, {city: "c3"}, T0 + sec(16));                         // r12 우리 +370
    S.svsTrigger(st, {city: "c1"}, T0 + sec(20.5));                       // r13 우리 +364.5
    const ch = S.svsChain(st);
    ok(chainSig(ch) === "r8:en:open:1/3:-:r11+13 | r9:en:chain:2/3:9:r11+4 | r10:en:chain:3/3:2:r11+2 | r11:us:counter:1/3:2:- | r13:us:chain:2/3:1.5:- | r12:us:chain:3/3:5.5:-",
       "셋씩 이어지는 묶음: 셋째 줄의 차이는 둘째 도착부터 센다(상대 9 · 2 / 우리 1.5 · 5.5)", chainSig(ch));
    ok(ch.waves.length === 2 && ch.waves[0].gapLast === 2 && ch.waves[0].gapFirst === 13 && ch.sumLast === 2 && ch.sumFirst === 13 && ch.multi === true && ch.bare === null,
       "셋짜리 상대 연집: 마지막 도착 뒤 2초 · 첫 도착 뒤 13초", [ch.waves[0].gapLast, ch.waves[0].gapFirst, ch.sumLast, ch.sumFirst].join("/"));
  }
  {
    // 우리 랠리만 — 경고도 합계도 없다. 우리 둘이 이어 도착하면 연집
    const st = worldF();
    S.svsTrigger(st, {city: "c1"}, T0); S.svsTrigger(st, {city: "c2"}, T0);
    const ch = S.svsChain(st);
    ok(chainSig(ch) === "r8:us:open:1/2:-:- | r9:us:chain:2/2:4:-" && ch.bare === null && ch.covered === 0, "우리 랠리만 있으면 경고 없음 — 이어 도착하면 우리 연집", chainSig(ch));
  }
  {
    // 도착한 랠리는 KEEP 초 동안 순서에 남고, 기록으로 내려가면 빠진다 — 남은 랠리의 자리가 다시 매겨진다
    const w = chainWorld(12);
    ok(!S.svsExpire(w.st, T0 + sec(379.9)) && S.svsChain(w.st).items.length === 5, "도착 +30초 전에는 순서에 남는다");
    ok(S.svsExpire(w.st, T0 + sec(380)) && chainSig(S.svsChain(w.st)) === "r9:en:open:1/1:-:r10+2 | r10:us:counter:1/1:2:r11+8 | r11:en:recounter:1/1:8:r12+2 | r12:us:counter:1/1:2:-",
       "첫 랠리가 기록으로 내려가면 다음 랠리가 맨 앞이 된다", chainSig(S.svsChain(w.st)));
    // 저장했다가 다시 읽어도 같은 순서다
    ok(chainSig(S.svsChain(S.svsClean(plain(w.st)))) === chainSig(S.svsChain(w.st)), "svsClean 으로 다시 읽어도 순서가 같다");
  }
}

// ── 5-4. 연집 카운터 — 같은 상대 랠리를 받는 둘째 리더부터는 연집 간격만큼 뒤를 겨눈다 ────
// worldF 의 E50(T0 에 검 · 도착 +350) · 간격 2초. 첫 카운터 집결 시각: U44 +8 · U48 +4 · U54 −2 · U55 −3(접힘) · U70 −18(접힘).
section("연집 카운터 (연집 간격)");
{
  const row = (st, en, t, id) => plain(S.svsCounter(st, en, T0 + sec(t))).find(w => w.id === id);
  {
    // 연집 간격 0(기본) — 몇 명이 걸든 전원이 같은 순간을 겨눈다(예전 동작 그대로)
    const st = worldF(), en = S.svsTrigger(st, {city: "c6"}, T0);
    const s0 = sig(plain(S.svsCounter(st, en, T0)));
    S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(4));
    ok(st.stagger === 0 && S.svsAimed(st, en) === 1 && S.svsAimOff(st, en) === 2 && row(st, en, 4, "c1").start === T0 + sec(8) && sig(plain(S.svsCounter(st, en, T0 + sec(4)))) === s0,
       "연집 간격 0 이면 카운터를 걸어도 남은 줄의 집결 시각이 그대로다", row(st, en, 4, "c1").start - T0 + "ms");
  }
  {
    const st = worldF(); st.stagger = 1.5;
    const en = S.svsTrigger(st, {city: "c6"}, T0);
    const s0 = sig(plain(S.svsCounter(st, en, T0)));
    ok(s0 === "c3 c2 c1 c4* c5*" && S.svsAimed(st, en) === 0 && S.svsAimOff(st, en) === 2 && row(st, en, 0, "c1").start === T0 + sec(8),
       "아무도 안 걸었으면 연집 간격이 있어도 첫 카운터는 간격만(+2초)", s0 + " / " + S.svsAimOff(st, en));
    const first = S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(4));
    const c1 = row(st, en, 4, "c1"), c3 = row(st, en, 4, "c3"), c4 = row(st, en, 4, "c4");
    ok(S.svsAimed(st, en) === 1 && S.svsAimOff(st, en) === 3.5 && c1.start === T0 + sec(9.5) && near(c1.wait, 5.5) && c3.start === T0 - sec(0.5),
       "하나 걸면 남은 줄은 1.5초씩 밀린다 — U44 는 +9.5초에 집결", [c1.start - T0, c3.start - T0].join("/"));
    ok(c1.start + sec(300 + 44) === S.svsLand(en) + sec(3.5), "그 시각에 집결하면 상대 도착 3.5초 뒤(첫 카운터 1.5초 뒤)에 도착한다");
    ok(sig(plain(S.svsCounter(st, en, T0 + sec(4)))) === s0 && c4.fold === true,
       "밀려도 줄의 순서와 접힘은 그대로다 — 접힘은 첫 카운터 자리(간격만)로 정한다. U55 는 밀린 자리(−1.5초)면 「지금」 구간이지만 접힌 채다", sig(plain(S.svsCounter(st, en, T0 + sec(4)))));
    ok(row(st, en, 4, "c2").state === "done" && near(row(st, en, 4, "c2").delta, 2) && near(row(st, en, 4, "c1").ifNow, -2),
       "집결한 줄의 차이 · 「지금 집결하면」 은 그대로 상대 도착 기준이다(밀리지 않는다)", JSON.stringify([row(st, en, 4, "c2").delta, row(st, en, 4, "c1").ifNow]));
    // 둘째도 걸면 셋째 자리는 간격 + 2 × 연집 간격
    const second = S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(9.5));
    ok(near(S.svsDelta(second), 3.5) && S.svsAimed(st, en) === 2 && S.svsAimOff(st, en) === 5 && row(st, en, 9.5, "c3").start === T0 + sec(1) &&
       sig(plain(S.svsCounter(st, en, T0 + sec(9.5)))) === s0, "둘째가 걸면(+3.5초 도착) 셋째 자리는 +5초 — 순서 · 접힘 그대로", S.svsAimOff(st, en) + " / " + sig(plain(S.svsCounter(st, en, T0 + sec(9.5)))));
    // 도착 순서로 보면 우리 연집 1/2 · 2/2
    ok(chainSig(S.svsChain(st)) === "r8:en:open:1/1:-:r9+2 | r9:us:counter:1/2:2:- | r10:us:chain:2/2:1.5:-", "도착 순서: 카운터 둘이 1.5초 간격의 우리 연집으로 선다", chainSig(S.svsChain(st)));
    // 하나를 취소하면 그만큼 당겨진다
    S.svsCancel(st, first.id);
    ok(S.svsAimed(st, en) === 1 && row(st, en, 10, "c3").start === T0 - sec(0.5) && sig(plain(S.svsCounter(st, en, T0 + sec(10)))) === s0, "카운터 하나를 취소하면 남은 줄이 1.5초 당겨진다");
  }
  {
    // 자리는 상대 도착 기준이다 — 앞 카운터를 늦게 눌렀어도 다음 자리는 그 도착을 따라가지 않는다(독립 검증 F1).
    // 그래서 둘째 자리의 랠리가 첫 카운터보다 먼저 도착할 수 있고, 화면은 「연집 N번째」가 아니라 「N번째 자리」라고 적는다
    const st = worldF(); st.stagger = 1.5;
    const en = S.svsTrigger(st, {city: "c6"}, T0);
    const a = S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(9));      // U48 의 첫 자리 집결은 +4초 — 5초 늦게 눌렀다(상대 도착 +7초)
    ok(near(S.svsDelta(a), 7) && S.svsAimOff(st, en) === 3.5 && row(st, en, 9, "c1").start === T0 + sec(9.5),
       "첫 카운터가 5초 늦어도(+7초 도착) 둘째 자리는 그대로 상대 도착 +3.5초다", S.svsDelta(a) + " / " + S.svsAimOff(st, en));
    const b = S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(9.5));    // 둘째 자리에 제때
    ok(near(S.svsDelta(b), 3.5) && chainSig(S.svsChain(st)) === "r8:en:open:1/1:-:r10+3.5 | r10:us:counter:1/2:3.5:- | r9:us:chain:2/2:3.5:-",
       "둘째 자리의 랠리가 늦게 누른 첫 카운터보다 먼저 도착한다 — 도착 순서에서는 그쪽이 「카운터」다", chainSig(S.svsChain(st)));
  }
  {
    // 접힘 ②도 첫 카운터 자리로 잰다 — 밀린 집결 시각으로 재면 카운터를 하나 걸 때 접혀 있던 줄이 펴진다(그 카드의 줄이 움직인다).
    // U44 의 다른 랠리가 +14초에 도착한다: 첫 자리의 구간 끝(+11초)은 지났고, 7초 밀린 자리의 구간 끝(+18초)은 안 지났다.
    // (독립 검증의 퍼저가 이 변형을 잡았고 이 파일은 못 잡았다 — 묶인 랠리가 있는 경우를 안 밟고 있었다)
    const st = worldF(); st.stagger = 7;
    S.svsTrigger(st, {city: "c1"}, T0 - sec(330));                         // r8 — U44 의 자기 랠리, +14초 도착
    const en = S.svsTrigger(st, {city: "c6"}, T0);
    const s0 = sig(plain(S.svsCounter(st, en, T0)));
    S.svsTrigger(st, {city: "c2", vs: en.id}, T0 + sec(4));
    const s1 = sig(plain(S.svsCounter(st, en, T0 + sec(4))));
    ok(s0 === "c3 c2 c1* c4* c5*" && s1 === s0 && row(st, en, 4, "c1").start === T0 + sec(15) && row(st, en, 4, "c1").fold === true,
       "다른 랠리에 묶여 접힌 줄은 카운터가 하나 서서 7초 밀려도 접힌 채다(밀린 자리라면 맞출 수 있어도)", s0 + " → " + s1);
    ok(S.svsExpire(st, T0 + sec(44)) && st.log.length === 1 && sig(plain(S.svsCounter(st, en, T0 + sec(44)))) === s0, "그 랠리가 기록으로 내려간 뒤에도 같다(기록으로 재는 쪽도 첫 자리 기준)", sig(plain(S.svsCounter(st, en, T0 + sec(44)))));
  }
  {
    // 기록으로 내려간 카운터도 센다 — 일찍 건 카운터(상대보다 먼저 도착)가 상대 카드보다 먼저 기록으로 내려간 경우
    const st = worldF(); st.stagger = 2;
    const en = S.svsTrigger(st, {city: "c6"}, T0);
    S.svsTrigger(st, {city: "c1", vs: en.id}, T0);                       // U44 가 같이 걸었다 — +344 도착(상대보다 6초 먼저)
    ok(S.svsExpire(st, T0 + sec(375)) && st.rallies.length === 1 && st.log.length === 1 && S.svsAimed(st, en) === 1 && row(st, en, 375, "c2").start === T0 + sec(6),
       "먼저 기록으로 내려간 카운터도 연집 자리에 센다(살아 있는 랠리 + 기록)", S.svsAimed(st, en) + " / " + (row(st, en, 375, "c2").start - T0));
    // 다른 상대 랠리를 겨눈 카운터는 세지 않는다
    const e2 = S.svsTrigger(st, {city: "c7"}, T0 + sec(376));
    ok(S.svsAimed(st, e2) === 0 && S.svsAimOff(st, e2) === 2, "남의 카운터는 세지 않는다 — 상대 랠리마다 따로다");
  }
  {
    // 소수 간격의 합이 부동소수로 흐트러지지 않는다 · 훑기: 간격 넷 × 열린 줄을 차례로 눌러도 순서 · 접힘이 그대로다
    // (0.1 + 0.2 는 부동소수로 0.30000000000000004 다 — 화면의 「상대 도착 N초 뒤」 에 그대로 찍히면 안 된다. 딱 떨어지는 값으로 재면 이 검사가 헛돈다)
    const st = worldF(); st.gap = 0.1; st.stagger = 0.2;
    const en = S.svsTrigger(st, {city: "c6"}, T0);
    S.svsTrigger(st, {city: "c1", vs: en.id}, T0);
    ok(0.1 + 0.2 !== 0.3 && S.svsAimed(st, en) === 1 && S.svsAimOff(st, en) === 0.3, "간격 0.1 + 연집 간격 0.2 × 1 = 0.3 (0.1초 단위로 다듬는다)", String(S.svsAimOff(st, en)));
    let bad = 0, presses = 0;
    for (const stg of [0, 0.5, 2, 7]) {
      const s = worldF(); s.stagger = stg;
      const e = S.svsTrigger(s, {city: "c6"}, T0), s0 = sig(plain(S.svsCounter(s, e, T0)));
      ["c3", "c2", "c1", "c4", "c5"].forEach((id, i) => {
        if (S.svsTrigger(s, {city: id, vs: e.id}, T0 + sec(i * 0.5))) presses++;
        if (sig(plain(S.svsCounter(s, e, T0 + sec(i * 0.5)))) !== s0) bad++;
      });
    }
    ok(bad === 0 && presses === 20, "연집 간격 0 · 0.5 · 2 · 7초: 다섯을 차례로 걸어도 그 카드의 줄 순서 · 접힘이 한 번도 안 바뀐다", bad + " / " + presses);
    // 카운터 가능 표는 연집 간격을 모른다 — 첫 카운터 자리의 표다
    const a = worldF(), b = worldF(); b.stagger = 5;
    ok(eq(plain(S.svsMatrix(a)), plain(S.svsMatrix(b))), "카운터 가능 표는 연집 간격과 무관하다(첫 카운터 자리)");
  }
}

// ── 5-5. 수성 — 수성 중으로 표시한 우리 리더는 랠리를 열지 않는 것으로 본다 ─────────────
section("수성 (svsSetHold)");
{
  const st = worldF();
  ok(st.hold === null && S.svsCallable(st).length === 5, "처음에는 수성 표시가 없다 — 우리 리더 다섯이 전부 후보");
  ok(S.svsSetHold(st, "c1") === true && st.hold === "c1" && plain(S.svsCallable(st)).map(c => c.id).join() === "c2,c3,c4,c5", "표시하면 후보에서 빠진다", plain(S.svsCallable(st)).map(c => c.id).join());
  ok(!S.svsSetHold(st, "c6") && !S.svsSetHold(st, "zz") && st.hold === "c1", "상대 도시 · 없는 도시는 표시할 수 없다(그대로 둔다)");
  {
    const s2 = world();
    ok(!S.svsSetHold(s2, "c5") && s2.hold === null, "랠리 리더가 아닌 도시는 표시할 수 없다");
  }
  const en = S.svsTrigger(st, {city: "c6"}, T0);
  ok(sig(plain(S.svsCounter(st, en, T0))) === "c3 c2 c4* c5*", "카운터 줄에 수성 중인 리더가 없다(펴는 줄에도 접는 줄에도)", sig(plain(S.svsCounter(st, en, T0))));
  ok(plain(S.svsMatrix(st)).us.map(u => u.id).join() === "c2,c3,c4,c5" && plain(S.svsMatrix(st)).cells.length === 4, "카운터 가능 표의 행에서도 빠진다", plain(S.svsMatrix(st)).us.map(u => u.id).join());
  ok(S.svsTrigger(st, {city: "c1"}, T0) === null && S.svsTrigger(st, {city: "c1", vs: en.id}, T0) === null && st.rallies.length === 1, "수성 중인 리더로는 랠리도 카운터도 못 연다");
  ok(plain(S.svsSyncPlan(st, ["c1", "c2", "c3"], 0)).map(p => p.id).join() === "c3,c2", "동시 도착 계산에도 안 든다", plain(S.svsSyncPlan(st, ["c1", "c2", "c3"], 0)).map(p => p.id).join());
  // 한 명만 — 다른 리더를 표시하면 앞의 표시는 풀린다
  ok(S.svsSetHold(st, "c2") && st.hold === "c2" && sig(plain(S.svsCounter(st, en, T0))) === "c3 c1 c4* c5*" && !!S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(8)),
     "다른 리더를 표시하면 앞의 리더는 다시 후보다(한 명만)", sig(plain(S.svsCounter(st, en, T0))));
  // 풀기
  ok(S.svsSetHold(st, null) && st.hold === null && S.svsCallable(st).length === 5, "id 없이 부르면 푼다");
  {
    // 고른 목록 · 진행 중인 동시 도착에서도 빠진다 — 남은 리더의 목표는 그대로
    const s = world3();
    s.pick = ["c1", "c2", "c3"]; s.stagger = 2;
    S.svsSyncStart(s, T0);
    const goals = plain(S.svsCallOf(s).items).map(it => it.id + ":" + (it.goal - T0));
    S.svsSetHold(s, "c2");
    ok(eq(plain(s.pick), []) && plain(S.svsCallOf(s).items).map(it => it.id + ":" + (it.goal - T0)).join() === goals.filter(g => !/^c2:/.test(g)).join() && s.hold === "c2",
       "수성으로 표시하면 콜에서 빠지고 남은 리더의 목표는 그대로다(콜을 세우면 고른 목록은 비운다)", JSON.stringify(plain(S.svsCallOf(s).items)));
    // 살아 있는 랠리는 그대로 — 도착 순서에도 남는다
    const live = s.rallies.length;
    S.svsSetHold(s, s.rallies[0].city);
    ok(s.rallies.length === live && S.svsChain(s).items.length === live, "수성으로 표시해도 그 리더의 살아 있는 랠리는 그대로다");
  }
  {
    // 이미 집결한 카운터 줄은 수성으로 표시해도 그 카드에 남는다(독립 검증 F3) — 빼면 줄은 없는데 「N번째 자리」는 그 랠리를 세는 꼴이 된다.
    // (카운터를 건 리더를 그 뒤에 수성으로 표시하는 경우다 — 얼마나 흔한지는 모른다)
    const s = worldF(); s.stagger = 1.5;
    const e = S.svsTrigger(s, {city: "c6"}, T0);
    const k1 = S.svsTrigger(s, {city: "c1", vs: e.id}, T0 + sec(8));          // U44 — 펴는 줄에서 제때
    S.svsTrigger(s, {city: "c5", vs: e.id}, T0 + sec(8));                     // U70 — 접는 줄에서 늦게라도
    const before = plain(S.svsCounter(s, e, T0 + sec(8)));
    S.svsSetHold(s, "c1");
    const after = plain(S.svsCounter(s, e, T0 + sec(8)));
    ok(sig(before) === "c3 c2 c1 c4* c5*" && s.hold === "c1" && sig(after) === sig(before) && eq(after, before) && after[2].state === "done" && near(after[2].delta, 2) && S.svsAimed(s, e) === 2,
       "수성으로 표시해도 이미 집결한 줄은 그 자리에 「집결함」으로 남는다(차이 값까지 그대로)", sig(after));
    S.svsSetHold(s, "c5");
    ok(sig(plain(S.svsCounter(s, e, T0 + sec(8)))) === sig(before) && plain(S.svsCounter(s, e, T0 + sec(8)))[4].state === "done", "접는 줄에서 늦게 집결한 리더도 같다(접는 줄 안의 ✓ 가 남는다)", sig(plain(S.svsCounter(s, e, T0 + sec(8)))));
    // 그 리더가 겨누지 않은 상대 카드에는 줄이 없다 — 앞으로는 못 부른다
    const e2 = S.svsTrigger(s, {city: "c7"}, T0 + sec(9));
    ok(!plain(S.svsCounter(s, e2, T0 + sec(9))).some(w => w.id === "c5") && plain(S.svsCounter(s, e2, T0 + sec(9))).some(w => w.id === "c1") && S.svsTrigger(s, {city: "c5", vs: e2.id}, T0 + sec(400)) === null,
       "다른 상대 카드에는 수성 중인 리더의 줄이 없다(겨눈 카운터가 없다)", sig(plain(S.svsCounter(s, e2, T0 + sec(9)))));
    ok(k1.id === "r9" && S.svsRally(s, k1.id).city === "c1", "(전제) 그 줄의 랠리는 U44 의 카운터다");
    // 기록으로 내려간 카운터도 같다 — 같이 걸어 상대(+350)보다 먼저 도착(+344)한 카운터는 상대 카드보다 먼저 기록으로 내려간다
    {
      const s3 = worldF();
      const e3 = S.svsTrigger(s3, {city: "c6"}, T0);
      S.svsTrigger(s3, {city: "c1", vs: e3.id}, T0);
      S.svsSetHold(s3, "c1");
      ok(S.svsExpire(s3, T0 + sec(375)) && s3.rallies.length === 1 && s3.rallies[0].id === e3.id && s3.log.length === 1 &&
         sig(plain(S.svsCounter(s3, e3, T0 + sec(375)))) === "c3 c2 c1 c4* c5*" && plain(S.svsCounter(s3, e3, T0 + sec(375))).find(w => w.id === "c1").state === "done",
         "기록으로 내려간 카운터의 줄도 남는다(상대 카드는 아직 살아 있다)", sig(plain(S.svsCounter(s3, e3, T0 + sec(375)))));
    }
    // 그 카운터를 취소하면 줄도 사라진다 — 수성 중이라 다시 부를 수 없다
    {
      const s4 = worldF();
      const e4 = S.svsTrigger(s4, {city: "c6"}, T0), mine = S.svsTrigger(s4, {city: "c1", vs: e4.id}, T0 + sec(8));
      S.svsSetHold(s4, "c1");
      ok(sig(plain(S.svsCounter(s4, e4, T0 + sec(9)))) === "c3 c2 c1 c4* c5*" && S.svsCancel(s4, mine.id) && sig(plain(S.svsCounter(s4, e4, T0 + sec(9)))) === "c3 c2 c4* c5*",
         "그 카운터를 취소하면 줄도 사라진다", sig(plain(S.svsCounter(s4, e4, T0 + sec(9)))));
    }
  }
  {
    // 도시를 지우거나(svsDelCity) 동시 도착에서 빼는 길(svsDrop — 편 바꾸기 · 리더 표시 끄기)은 수성 표시도 지운다
    const s = worldF();
    S.svsSetHold(s, "c3"); S.svsDelCity(s, "c3");
    ok(s.hold === null, "수성 중인 도시를 지우면 표시도 사라진다");
    S.svsSetHold(s, "c4"); S.svsDrop(s, "c1");
    ok(s.hold === "c4", "다른 리더를 뺄 때는 표시가 남는다");
    S.svsDrop(s, "c4");
    ok(s.hold === null, "svsDrop 이 그 리더의 수성 표시를 지운다(편 바꾸기 · 리더 표시 끄기가 이 길이다)");
  }
  {
    // 저장값 정리
    const base = () => { const s = plain(worldF()); s.pick = ["c1", "c2"]; return s; };
    const cl = h => { const s = base(); s.hold = h; return S.svsClean(s); };
    ok(cl("c2").hold === "c2" && eq(plain(cl("c2").pick), ["c1"]), "저장된 수성 표시는 되살린다 — 그 리더는 고른 목록에서 뺀다", JSON.stringify(plain(cl("c2").pick)));
    ok(cl("c6").hold === null && cl("zz").hold === null && cl(3).hold === null && cl({}).hold === null && cl("constructor").hold === null, "상대 도시 · 없는 도시 · 엉뚱한 값은 버린다");
    {
      const s = plain(world()); s.hold = "c5";
      ok(S.svsClean(s).hold === null, "랠리 리더가 아닌 도시의 표시는 버린다");
    }
    {
      const s = plain(world3()); s.hold = "c1";
      s.calls = [{cid: "A", land: T0 + 400000, stagger: 0, items: [{id: "c1", goal: T0 + 400000, delta: null}, {id: "c2", goal: T0 + 400000, delta: null}]}];
      ok(plain(S.svsCallOf(S.svsClean(s)).items).map(it => it.id).join() === "c2", "수성 중인 리더는 되살린 동시 도착에도 못 든다", JSON.stringify(plain(S.svsCallOf(S.svsClean(s)))));
    }
    const p = worldF(); S.svsSetHold(p, "c1");
    ok(!("hold" in plain(S.svsPlanOf(p))), "내보내기에는 수성 표시를 싣지 않는다(전투 중의 상태다)");
  }
}

// ── 6. 동시 도착 ───────────────────────────────────────────────────────
// 행군 70 · 55 · 44. 같은 순간에 도착하려면 70 이 먼저, 55 는 15초 뒤, 44 는 26초 뒤에 집결한다.
section("동시 도착");
function world3() {
  const st = S.svsNewState();
  st.stagger = 0;   // 이 세계들은 연집 간격 0 시절에 만든 것이다(기본값은 2026-12-09 부터 1)
  S.svsAddCity(st, {x: 8, y: 5, side: "us", name: "A44", march: 44});   // c1
  S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "B55", march: 55});   // c2
  S.svsAddCity(st, {x: 6, y: 3, side: "us", name: "C70", march: 70});   // c3
  S.svsAddCity(st, {x: 12, y: 8, side: "en", name: "E50", march: 50});  // c4
  return st;
}
{
  const st = world3();
  const p0 = plain(S.svsSyncPlan(st, ["c1", "c2", "c3"], 0));
  ok(eq(p0.map(p => [p.id, p.off, p.landOff]), [["c3", 0, 0], ["c2", 15, 0], ["c1", 26, 0]]),
     "같은 순간: 행군이 긴 리더부터 · 0 / +15 / +26초", JSON.stringify(p0.map(p => [p.id, p.off])));
  const p2 = plain(S.svsSyncPlan(st, ["c1", "c2", "c3"], 2));
  ok(eq(p2.map(p => [p.id, p.off, p.landOff]), [["c3", 0, 0], ["c2", 17, 2], ["c1", 30, 4]]),
     "2초 간격: 0 / +17 / +30초에 집결 · 0 / +2 / +4초에 도착", JSON.stringify(p2.map(p => [p.id, p.off, p.landOff])));
  ok(p2.every(p => p.off + 300 + p.march === 370 + p.landOff), "집결 시각 + 5분 + 행군 = 도착 시각(검산)");
  ok(S.svsSyncPlan(st, ["c4", "zz", "c1"], 0).length === 1, "상대 도시 · 없는 도시는 계획에서 빠진다");
  ok(S.svsSyncPlan(st, [], 0).length === 0, "고른 리더가 없으면 빈 계획");

  // 시작 — 둘 이상 골라야 하고, 첫 리더의 집결이 지금 열린다
  st.pick = ["c1"];
  ok(S.svsSyncStart(st, T0) === null && S.svsCallOf(st) === null && st.rallies.length === 0, "한 명으로는 시작하지 않는다");
  st.pick = ["c1", "c2", "c3"];
  st.stagger = 2;
  const sy = S.svsSyncStart(st, T0);
  ok(sy && sy.land === T0 + sec(370) && sy.stagger === 2 &&
     eq(plain(sy.items), [{id: "c3", goal: T0 + sec(370), delta: null}, {id: "c2", goal: T0 + sec(372), delta: null}, {id: "c1", goal: T0 + sec(374), delta: null}]),
     "첫 도착 목표 = 지금 + 5분 + 가장 긴 행군 · 리더마다 목표 시각을 못 박는다", JSON.stringify(sy));
  ok(st.rallies.length === 1 && st.rallies[0].city === "c3" && st.rallies[0].goal === sy.land && S.svsDelta(st.rallies[0]) === 0,
     "첫 리더의 랠리가 목표 시각을 들고 선다");
  const rows = plain(S.svsSyncRows(st, T0));
  ok(eq(rows.map(w => [w.id, w.state]), [["c3", "done"], ["c2", "wait"], ["c1", "wait"]]) && near(rows[1].wait, 17) && near(rows[2].wait, 30),
     "남은 리더는 17초 · 30초 뒤에 집결", JSON.stringify(rows.map(w => [w.id, w.state, w.wait])));
  ok(S.svsSyncEnd(st) === T0 + sec(374), "마지막 도착 = 첫 도착 + 간격 × 2");
  // 둘째 리더가 1초 늦게 집결
  const g2 = rows[1].goal;
  const r2 = S.svsTrigger(st, {city: "c2", goal: g2}, T0 + sec(18));
  ok(near(S.svsDelta(r2), 1) && plain(S.svsSyncRows(st, T0 + sec(18)))[1].state === "done", "1초 늦으면 목표 +1.0초", String(S.svsDelta(r2)));
  // 행군을 고쳐도 목표 시각은 그대로 — 남은 리더의 집결 시각만 다시 나온다
  S.svsCity(st, "c1").march = 40;
  const again = plain(S.svsSyncRows(st, T0 + sec(18)));
  ok(S.svsCallOf(st).land === T0 + sec(370) && again[2].goal === T0 + sec(374) && again[2].start === T0 + sec(34),
     "행군 44 → 40 이면 목표는 그대로 · 집결은 4초 늦춰진다", JSON.stringify([again[2].goal - T0, again[2].start - T0]));
  // 이미 랠리 중인 리더가 끼면 시작하지 않는다
  {
    const s2 = world3();
    S.svsTrigger(s2, {city: "c1"}, T0);
    s2.pick = ["c1", "c2"];
    ok(S.svsSyncStart(s2, T0 + sec(5)) === null && S.svsCallOf(s2) === null && s2.rallies.length === 1, "랠리 중인 리더가 끼면 시작하지 않는다");
  }
  // 간격이 있으면 먼저 도착한 리더의 랠리가 동시 도착보다 먼저 기록으로 내려간다 — 그래도 그 줄은 「집결함」이다
  // (독립 검증 F1: 랠리는 자기 도착 +30초에 내려가는데 동시 도착은 마지막 도착 +30초까지 남는다)
  {
    const s = world3();
    s.pick = ["c1", "c2", "c3"]; s.stagger = 20;
    S.svsSyncStart(s, T0);                                              // 목표 370 · 390 · 410
    const goals = plain(S.svsCallOf(s).items).map(it => (it.goal - T0) / 1000);
    ok(eq(goals, [370, 390, 410]) && S.svsSyncEnd(s) === T0 + sec(410), "간격 20초: 목표 370 · 390 · 410초 — 마지막 도착 목표 410초", goals.join(","));
    S.svsTrigger(s, {city: "c2", goal: T0 + sec(390)}, T0 + sec(35));   // 제때
    S.svsTrigger(s, {city: "c1", goal: T0 + sec(410)}, T0 + sec(66.5)); // 0.5초 늦게
    S.svsExpire(s, T0 + sec(401));                                      // 첫 랠리(도착 370)만 기록으로
    let w = plain(S.svsSyncRows(s, T0 + sec(401)));
    ok(s.rallies.length === 2 && s.log.length === 1 && !!S.svsCallOf(s), "(전제) 첫 랠리만 기록으로 내려가고 동시 도착은 진행 중");
    ok(eq(w.map(x => [x.id, x.state, x.delta, x.done]), [["c3", "done", 0, null], ["c2", "done", 0, "r6"], ["c1", "done", 0.5, "r7"]]),
       "랠리가 기록으로 내려간 리더의 줄도 「집결함 · +0.0초」로 남는다", JSON.stringify(w.map(x => [x.id, x.state, x.delta, x.done])));
    ok(S.svsCallOf(s).items[0].delta === 0 && S.svsCallOf(s).items[1].delta === null, "차이는 랠리가 내려갈 때 옮겨 적는다(살아 있는 랠리는 랠리에서 잰다)");
    S.svsExpire(s, T0 + sec(439.9));
    w = plain(S.svsSyncRows(s, T0 + sec(439.9)));
    ok(!!S.svsCallOf(s) && s.rallies.length === 1 && eq(w.map(x => [x.state, x.delta]), [["done", 0], ["done", 0], ["done", 0.5]]),
       "마지막 도착 뒤 30초까지 세 줄이 다 「집결함」으로 남는다", JSON.stringify(w.map(x => [x.state, x.delta])));
    S.svsExpire(s, T0 + sec(440));
    ok(S.svsCallOf(s) === null, "그 뒤에 동시 도착이 끝난다");
    // 취소한 랠리는 「집결함」이 아니다 — 다시 누를 수 있어야 한다
    const s4 = world3();
    s4.pick = ["c2", "c3"];
    S.svsSyncStart(s4, T0);
    S.svsCancel(s4, s4.rallies[0].id);
    ok(plain(S.svsSyncRows(s4, T0 + sec(1)))[0].state !== "done", "첫 랠리를 취소하면 그 줄은 다시 열린다");
    // 간격 0 이면 목표 시각이 전부 같다 — 먼저 내려간 랠리의 차이가 아직 안 건 리더의 줄에 묻으면 안 된다
    // (재검증이 짚은 구멍: 차이를 옮겨 적을 때 리더를 안 가려도 간격이 있는 검사만으로는 통과했다)
    const s5 = world3();
    s5.pick = ["c1", "c2", "c3"];
    S.svsSyncStart(s5, T0);                                             // 셋 다 목표 370
    S.svsNudge(s5, s5.rallies[0].id, -5, 0);                            // 첫 리더: 5초 늦게 눌렀다 → 도착 365 · 395초에 기록으로
    S.svsTrigger(s5, {city: "c2", goal: T0 + sec(370)}, T0 + sec(15));  // 둘째는 제때 · 셋째(c1)는 안 건다
    S.svsExpire(s5, T0 + sec(396));
    const w5 = plain(S.svsSyncRows(s5, T0 + sec(396))).map(x => [x.id, x.state, x.delta]);
    ok(!!S.svsCallOf(s5) && s5.log.length === 1 && eq(w5, [["c3", "done", -5], ["c2", "done", 0], ["c1", "late", null]]),
       "간격 0(목표가 전부 같다): 내려간 랠리의 차이는 그 리더의 줄에만 적힌다 — 안 건 리더는 「지남」 그대로", JSON.stringify(w5));
  }
  // 진행 중에 리더가 빠져도 남은 리더의 목표 · 집결 시각은 그대로다
  // (독립 검증 F2: 목표를 목록의 자리로 세면 앞사람이 빠질 때 뒤가 한 칸씩 당겨진다)
  {
    const s = world3();
    s.pick = ["c1", "c2", "c3"]; s.stagger = 10;
    S.svsSyncStart(s, T0);                                              // 목표 370 · 380 · 390
    S.svsTrigger(s, {city: "c2", goal: T0 + sec(380)}, T0 + sec(25));
    const shot = () => plain(S.svsSyncRows(s, T0 + sec(30))).map(x => [x.id, x.state, x.goal - T0, x.start - T0]);
    const before = shot().filter(x => x[0] !== "c3");
    S.svsDelCity(s, "c3");                                              // 첫 리더를 지운다
    ok(eq(before, [["c2", "done", sec(380), sec(25)], ["c1", "wait", sec(390), sec(46)]]) && eq(shot(), before),
       "첫 리더를 지워도 남은 둘의 목표(380 · 390초) · 집결 시각 · 「집결함」은 그대로다", JSON.stringify(shot()));
    ok(S.svsCallOf(s).land === T0 + sec(370) && S.svsSyncEnd(s) === T0 + sec(390), "첫 도착 목표 · 마지막 도착 목표도 그대로");
    S.svsDrop(s, "c1");
    ok(S.svsSyncEnd(s) === T0 + sec(380) && eq(plain(s.pick), []), "마지막 리더가 빠지면 끝나는 시각이 당겨진다");
    S.svsDrop(s, "c2");
    ok(S.svsCallOf(s) === null && s.pick.length === 0 && s.cities.length === 3, "남은 리더가 없으면 동시 도착도 끝난다");
  }
}

// ── 7. 기록으로 내리기 ───────────────────────────────────────────────────
section("도착한 랠리 → 기록");
{
  ok(S.SVS_KEEP === 30, "도착 뒤 카드를 두는 시간 30초", String(S.SVS_KEEP));
  const st = world();
  const en = S.svsTrigger(st, {city: "c3"}, T0);                       // 도착 T0+350
  const us = S.svsTrigger(st, {city: "c1", vs: en.id}, T0 + sec(8));   // 도착 T0+352
  ok(!S.svsExpire(st, T0 + sec(379.9)) && st.rallies.length === 2 && st.log.length === 0, "도착하고 30초 안에는 그대로 둔다");
  ok(S.svsExpire(st, T0 + sec(380)) && st.rallies.length === 1 && st.log.length === 1, "30초가 지나면 기록으로 내린다");
  ok(eq(plain(st.log[0]), {side: "en", name: "E50", tag: "", city: "c3", vs: null, t0: T0, march: 50, land: T0 + sec(350), kind: "", delta: null}),
     "기록에는 편 · 이름 · 도시 · 시작 · 행군 · 도착이 남는다", JSON.stringify(st.log[0]));
  ok(us.vs === null && us.vsLand === T0 + sec(350) && near(S.svsDelta(us), 2), "상대 카드가 먼저 내려가도 우리 카운터의 차이는 남는다",
     JSON.stringify([us.vs, S.svsDelta(us)]));
  S.svsExpire(st, T0 + sec(400));
  ok(st.rallies.length === 0 && st.log.length === 2 && st.log[0].kind === "counter" && near(st.log[0].delta, 2) && st.log[0].side === "us",
     "우리 카운터는 「카운터 · +2.0초」로 기록된다(최신이 위)", JSON.stringify(st.log[0]));
  ok(st.log[0].city === "c1" && st.log[0].vs === null, "상대 카드가 먼저 내려간 카운터는 겨눔이 풀린 채 기록된다(그 카드는 이미 없다) · 도시는 남는다", JSON.stringify([st.log[0].city, st.log[0].vs]));
  {
    const q = S.svsNewState();
    S.svsTrigger(q, {side: "en", name: "Ghost", march: 40}, T0);
    S.svsExpire(q, T0 + sec(999));
    ok(q.log[0].city === null && q.log[0].vs === null, "즉석 랠리의 기록은 도시가 없다", JSON.stringify(q.log[0]));
  }
  ok(!S.svsExpire(st, T0 + sec(500)), "내릴 것이 없으면 false");
  // 상한
  {
    const s2 = S.svsNewState();
    for (let i = 0; i < S.SVS_LOG_MAX + 7; i++) S.svsTrigger(s2, {side: "en", name: "n" + i, march: 30}, T0 + i);
    S.svsExpire(s2, T0 + sec(9999));
    ok(s2.log.length === S.SVS_LOG_MAX && s2.rallies.length === 0, "기록 상한", String(s2.log.length));
  }
  // 동시 도착은 마지막 도착 뒤 30초에 끝난다
  {
    const s3 = world3();
    s3.pick = ["c1", "c3"];
    S.svsSyncStart(s3, T0);                                            // 목표 T0+370
    ok(!!S.svsCallOf(s3) && (S.svsExpire(s3, T0 + sec(399.9)), !!S.svsCallOf(s3)), "동시 도착은 마지막 도착 뒤 30초까지 남는다");
    S.svsExpire(s3, T0 + sec(400));
    ok(S.svsCallOf(s3) === null && s3.log.length === 1 && s3.log[0].kind === "sync" && s3.log[0].delta === 0, "그 뒤 사라지고 랠리는 「동시 도착」으로 기록된다",
       JSON.stringify(s3.log[0]));
  }
}

// ── 8. 표기 ────────────────────────────────────────────────────────────
section("표기");
{
  ok(S.svsMs(300) === "5:00" && S.svsMs(299.2) === "5:00" && S.svsMs(61) === "1:01" && S.svsMs(0.2) === "0:01" && S.svsMs(0) === "0:00" && S.svsMs(-4) === "0:00",
     "m:ss 는 올림 — 0:00 은 정말 지났을 때만");
  ok(S.svsCd(345) === "5:45" && S.svsCd(10) === "0:10" && S.svsCd(9.94) === "10.0" && S.svsCd(3.21) === "3.3" && S.svsCd(0.01) === "0.1" && S.svsCd(0) === "0:00",
     "카운트다운은 10초 아래에서 0.1초 단위", [345, 10, 9.94, 3.21, 0.01, 0].map(S.svsCd).join(" "));
  ok(S.svsSigned(2) === "+2.0" && S.svsSigned(-1.5) === "\u22121.5" && S.svsSigned(0) === "+0.0" && S.svsSigned(-0.04) === "+0.0" && S.svsSigned(3.46) === "+3.5",
     "부호 붙은 초 — −0.0 은 안 나온다", [2, -1.5, 0, -0.04, 3.46].map(S.svsSigned).join(" "));
  ok(S.svsUtc(0) === "00:00:00" && S.svsUtc(T0) === "22:13:20" && S.svsUtc(Date.UTC(2026, 11, 5, 12, 3, 9)) === "12:03:09", "UTC 시각", S.svsUtc(T0));
}

// ── 8b. 랠리 콜 — 시각 산수 ─────────────────────────────────────────────
// 정답지: 공개된 랠리 호출 도구를 분석한 보고서 §5 의 세 사례(그 도구가 낸 값과 독립 구현이 소수점까지 같았던 값).
//   now = 12:00:00.250 UTC. 입력: 집결(초) · 간격 · 준비 시간 · 착탄 순서대로의 행군.
//   어긋나면 엔진이 틀린 것이다.
section("랠리 콜 — 시각 산수 (보고서 §5)");
{
  const NOW12 = Date.UTC(2026, 11, 8, 12, 0, 0, 250);
  const hms = ms => S.svsUtc(ms);
  const CASES = [
    {name: "A", gather: 300, gap: 1, leadIn: 15, marches: [45, 62, 30], first: "12:06:17",
     slots: [["12:00:32", "12:05:32", "12:06:17"], ["12:00:16", "12:05:16", "12:06:18"], ["12:00:49", "12:05:49", "12:06:19"]]},
    {name: "B", gather: 60, gap: 2, leadIn: 5, marches: [20, 95, 95, 0], first: "12:02:39",
     slots: [["12:01:19", "12:02:19", "12:02:39"], ["12:00:06", "12:01:06", "12:02:41"], ["12:00:08", "12:01:08", "12:02:43"], ["12:01:45", "12:02:45", "12:02:45"]]},
    {name: "C", gather: 600, gap: 0, leadIn: 120, marches: [120, 12], first: "12:14:01",
     slots: [["12:02:01", "12:12:01", "12:14:01"], ["12:03:49", "12:13:49", "12:14:01"]]},
  ];
  for (const c of CASES) {
    const land0 = S.svsFirstLand(NOW12, c.marches, c.leadIn, c.gap, c.gather);
    ok(hms(land0) === c.first && land0 % 1000 === 0, "사례 " + c.name + ": 첫 도착 " + c.first + " (정수 초로 올림)", hms(land0));
    const got = plain(S.svsCallSlots(land0, c.marches, c.gap, c.gather)).map(x => [hms(x.open), hms(x.depart), hms(x.land)]);
    ok(eq(got, c.slots), "사례 " + c.name + ": 리더마다 집결 시작 / 출발 / 도착", JSON.stringify(got));
    // 「지금」 콜은 준비 시간 안에는 아무도 열지 않는다 — 가장 빠른 리더가 준비 시간(올림 포함) 뒤에 연다
    const opens = plain(S.svsCallSlots(land0, c.marches, c.gap, c.gather)).map(x => x.open);
    ok(Math.min(...opens) >= NOW12 + sec(c.leadIn) && Math.min(...opens) < NOW12 + sec(c.leadIn + 1), "사례 " + c.name + ": 가장 먼저 여는 리더가 준비 시간 뒤 1초 안에 연다",
       hms(Math.min(...opens)));
  }
  // 집결을 안 넘기면 5분(앱의 고정값)이다
  ok(S.svsFirstLand(NOW12, [45, 62, 30], 15, 1) === S.svsFirstLand(NOW12, [45, 62, 30], 15, 1, 300) && S.SVS_GATHER === 300, "집결 기본값 = SVS_GATHER(5분)");
  ok(S.svsFirstLand(NOW12, [], 15, 1) === Math.ceil(NOW12 / 1000) * 1000, "리더가 없으면 지금(올림)");

  // 최소 개설 여유 — 누가 3초 안에 열어야 하면 막는다
  ok(S.SVS_MIN_OPEN === 3, "최소 개설 여유 3초", String(S.SVS_MIN_OPEN));
  const at = (land0) => S.svsCallSlots(land0, [45, 62, 30], 1);   // 집결 5분
  const e = S.svsEarliest(NOW12, [45, 62, 30], 1);
  ok(e === S.svsFirstLand(NOW12, [45, 62, 30], 3, 1), "가장 이른 첫 도착 = 준비 시간 3초인 「지금」 콜", hms(e));
  ok(!S.svsTooSoon(plain(at(e)), NOW12), "제안한 시각은 막히지 않는다", hms(e));
  ok(S.svsTooSoon(plain(at(e - sec(1))), NOW12), "그보다 1초 이르면 막힌다", hms(e - sec(1)));
  // 경계 — 정확히 3초 남으면 통과 · 2.999초면 막힌다
  const one = l => S.svsCallSlots(l, [30], 0);
  const L3 = NOW12 + sec(3 + 300 + 30);
  ok(!S.svsTooSoon(plain(one(L3)), NOW12) && S.svsTooSoon(plain(one(L3 - 1)), NOW12), "경계: 3.000초 남으면 통과 · 2.999초면 막힘");

  // 시각 입력
  ok(S.svsParseClock("15:30") === 55800 && S.svsParseClock("15:30:45") === 55845 && S.svsParseClock("1530") === 55800 &&
     S.svsParseClock("153045") === 55845 && S.svsParseClock(" 9:05 ") === 32700 && S.svsParseClock("930") === 34200 && S.svsParseClock("0:00:00") === 0,
     "시각 입력: 15:30 · 15:30:45 · 1530 · 153045 · 9:05 · 930");
  for (const bad of ["24:00", "12:60", "12:30:60", "abc", "", null, "1:2:3:4", "12345678", "-1:00"])
    ok(S.svsParseClock(bad) === null, "못 읽는 시각은 null — " + JSON.stringify(bad));
  // 하루 중 초 → 기기 시계. 30초 넘게 지났으면 다음 날 · 시계 보정만큼 기기 시각이 당겨진다
  const D0 = Date.UTC(2026, 11, 8);
  ok(S.svsAtLand(NOW12, 12 * 3600 + 600, 0) === D0 + sec(12 * 3600 + 600), "오늘의 12:10:00");
  ok(S.svsAtLand(NOW12, 12 * 3600 - 20, 0) === D0 + sec(12 * 3600 - 20), "20초 지난 시각은 오늘 그대로(막힘 안내가 대신 말한다)");
  ok(S.svsAtLand(NOW12, 12 * 3600 - 31, 0) === D0 + sec(86400 + 12 * 3600 - 31), "31초 넘게 지난 시각은 다음 날");
  ok(S.svsAtLand(NOW12, 12 * 3600 + 600, 2) === D0 + sec(12 * 3600 + 598), "시계 보정 +2초 — 게임 12:10:00 은 기기 12:09:58");
  ok(S.svsAtLand(D0 + sec(86400 - 5), 10, 0) === D0 + sec(86400 + 10), "자정을 넘긴 시각(23:59:55 에 00:00:10)");
}

section("랠리 콜 — 콜 걸기 · 밀기 · 순서 · 단계");
{
  // 우리 리더 셋(행군 70 · 55 · 44) + 상대 하나
  const world = () => {
    const st = S.svsNewState();
    S.svsAddCity(st, {x: 8, y: 5, side: "us", name: "A44", march: 44});
    S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "B55", march: 55});
    S.svsAddCity(st, {x: 6, y: 3, side: "us", name: "C70", march: 70});
    S.svsAddCity(st, {x: 12, y: 8, side: "en", name: "E50", march: 50});
    st.pick = ["c1", "c2", "c3"]; st.stagger = 0;
    return st;
  };
  {
    const st = world();
    ok(st.order === "march" && st.leadIn === S.SVS_LEADIN && st.clock === 0 && S.SVS_LEADIN === 15, "새 상태: 행군 순 · 준비 15초 · 시계 보정 0");
    ok(plain(S.svsSyncPlan(st, st.pick, 0)).map(p => p.id).join() === "c3,c2,c1", "기본 착탄 순서는 행군이 긴 리더 먼저");
    // 순서 바꾸기 — 처음 바꾸면 보이는 순서를 받아 manual 로
    ok(S.svsPickMove(st, "c1", -1) && st.order === "manual" && eq(plain(st.pick), ["c3", "c1", "c2"]), "↑ — A44 를 둘째로(그때부터 직접 정한 순서)", JSON.stringify(plain(st.pick)));
    ok(!S.svsPickMove(st, "c3", -1) && !S.svsPickMove(st, "zz", 1), "맨 위에서 ↑ · 없는 리더는 못 옮긴다");
    const pl = plain(S.svsSyncPlan(st, st.pick, 2));
    ok(pl.map(p => p.id).join() === "c3,c1,c2" && eq(pl.map(p => p.landOff), [0, 2, 4]), "직접 정한 순서가 곧 착탄 순서 · 도착 간격은 순서대로");
    // 집결 순서는 식이 정한다 — max_j(행군 − j × 간격) = max(70, 44−2, 55−4) = 70 → off = 70 − (행군 − j × 간격)
    ok(eq(pl.map(p => p.off), [0, 28, 19]), "집결 시작 +0 · +28 · +19초 (B55 가 A44 보다 먼저 연다)", JSON.stringify(pl.map(p => p.off)));
    // 행군 순으로 되돌린 것과 기본이 같다
    st.order = "march";
    ok(plain(S.svsSyncPlan(st, st.pick, 2)).map(p => p.off).join() === "0,17,30", "행군 순으로 되돌리면 예전 계획 그대로(+17 · +30)");
  }
  {
    // 직접 정한 순서에서 맨 앞이 가장 먼저 여는 리더가 아닐 때 — ▶ 지금 시작은 가장 먼저 여는 리더를 연다
    const st = world();
    st.order = "manual"; st.pick = ["c1", "c3", "c2"];   // A44 먼저 착탄 · 간격 0
    const sy = S.svsSyncStart(st, T0);
    ok(sy && st.rallies.length === 1 && st.rallies[0].city === "c3" && sy.land === T0 + sec(370) && sy.kind === "first",
       "▶ 지금 시작 — 행군이 가장 긴 C70 이 지금 열고, 첫 도착은 지금 + 5분 + 70초", JSON.stringify([st.rallies[0] && st.rallies[0].city, sy && sy.land - T0]));
    ok(eq(plain(sy.items).map(i => (i.goal - T0) / 1000), [370, 370, 370]), "간격 0 — 셋 다 같은 순간을 겨눈다");
  }
  {
    // 지금 콜 — 준비 시간 15초: 첫 도착 = ceil(지금 + 15 + 300 + 70) · 아무 랠리도 시작하지 않는다
    const st = world();
    const land0 = S.svsCallNowLand(st, T0 + 250);
    ok(land0 === T0 + sec(386), "지금 콜 첫 도착 = 올림(지금 + 15 + 300 + 70)", String((land0 - T0) / 1000));
    const sy = S.svsCallStart(st, land0, T0 + 250, {kind: "now"});
    ok(sy && sy.kind === "now" && st.rallies.length === 0 && eq(plain(sy.items).map(i => i.id), ["c3", "c2", "c1"]), "콜이 서고 · 아무 랠리도 시작하지 않는다");
    const rows = plain(S.svsSyncRows(st, T0 + 250));
    ok(eq(rows.map(w => (w.start - T0) / 1000), [16, 31, 42]) && rows.every(w => w.state === "wait"), "집결 시작 +16 · +31 · +42초", JSON.stringify(rows.map(w => (w.start - T0) / 1000)));
    ok(S.svsCallStart(st, land0, T0, {kind: "now"}) === null, "콜이 진행 중이면 또 못 건다");
    // 콜 전체 밀기 — 목표가 같이 움직이고 · 연 리더의 랠리 목표도 따라간다
    S.svsTrigger(st, {city: "c3", goal: sy.items[0].goal}, T0 + sec(16));
    ok(S.svsCallNudge(st, 5) && S.svsCallOf(st).land === land0 + sec(5) && eq(plain(S.svsCallOf(st).items).map(i => (i.goal - T0) / 1000), [391, 391, 391]), "+5초 밀기 — 목표 전부 +5");
    ok(st.rallies[0].goal === land0 + sec(5) && S.svsDelta(st.rallies[0]) === -5, "이미 연 C70 은 랠리 그대로 · 목표 대비 −5초", String(S.svsDelta(st.rallies[0])));
    const r2 = plain(S.svsSyncRows(st, T0 + sec(17)));
    ok(r2[0].state === "done" && (r2[1].start - T0) / 1000 === 36, "연 줄은 「집결함」 그대로 · 안 연 줄은 5초 늦게", JSON.stringify(r2.map(w => [w.state, (w.start - T0) / 1000])));
    ok(S.svsCallNudge(st, -1) && S.svsCallOf(st).land === land0 + sec(4), "−1초 밀기");
    ok(!S.svsPickMove(st, "c1", -1), "콜이 진행 중이면 순서를 못 바꾼다");
  }
  {
    // 시각 지정 — 너무 이르면 막는다
    const st = world();
    const late = T0 + sec(300 + 70 + 2);   // C70 이 2초 안에 열어야 한다
    ok(S.svsCallStart(st, late, T0, {kind: "at"}) === null && S.svsCallOf(st) === null, "시각 지정: C70 이 2초 안에 열어야 하면 막는다");
    const e = S.svsEarliest(T0, plain(S.svsSyncPlan(st, st.pick, 0)).map(p => p.march), 0);
    ok(e === T0 + sec(373) && S.svsCallStart(st, e, T0, {kind: "at"}) && S.svsCallOf(st).kind === "at", "가장 이른 시각(+373초)이면 선다", String((e - T0) / 1000));
  }
  {
    // 카운터 콜 — 첫 도착 = 상대 도착 + 간격(+ 연집 간격 × 이미 건 카운터)
    const st = world();
    const en = S.svsTrigger(st, {city: "c4"}, T0);                 // 상대 도착 T0 + 350
    ok(S.svsCounterLand(st, en) === T0 + sec(352), "카운터 콜 첫 도착 = 상대 도착 + 2초");
    ok(S.svsCallStart(st, S.svsCounterLand(st, en), T0, {kind: "counter", vs: en.id}) === null, "상대와 같이 걸면 C70 은 못 맞춘다 — 막는다");
    st.pick = ["c1", "c2"];                                         // B55 는 집결 −3초(이미 늦음) → 막힌다
    ok(S.svsCallStart(st, S.svsCounterLand(st, en), T0, {kind: "counter", vs: en.id}) === null, "B55 도 3초 안에 열어야 해서 막는다");
    st.pick = ["c1"];                                               // A44 만 — 집결 +8초
    const sy = S.svsCallStart(st, S.svsCounterLand(st, en), T0, {kind: "counter", vs: en.id});
    ok(sy && sy.kind === "counter" && sy.vs === en.id && eq(plain(S.svsSyncRows(st, T0)).map(w => [w.id, (w.start - T0) / 1000]), [["c1", 8]]),
       "A44 만이면 선다 — 상대가 건 뒤 8초에 집결", JSON.stringify(plain(S.svsSyncRows(st, T0)).map(w => [w.id, (w.start - T0) / 1000])));
    // 상대 시작을 보정하면 카운터 콜이 따라간다
    S.svsNudge(st, en.id, -2, 0);
    ok(S.svsCallOf(st).land === T0 + sec(350), "상대 시작 −2초 보정 → 카운터 콜도 −2초", String((S.svsCallOf(st).land - T0) / 1000));
  }
  {
    // 단계 — 대기 · 곧 · 준비 · 지금 열기(8초) · 집결 중 · 행군 중 · 도착
    const w = {start: T0 + sec(100), goal: T0 + sec(100 + 300 + 40), march: 40, state: "wait"};
    const ph = t => plain(S.svsCallPhase(w, null, T0 + sec(t)));
    ok(ph(39).ph === "wait" && ph(40).ph === "soon" && ph(89.9).ph === "soon" && ph(90).ph === "ready" && ph(99.9).ph === "ready",
       "단계: 60초 넘게 대기 · 10초 넘게 곧 · 그 안은 준비", [39, 40, 89.9, 90, 99.9].map(t => ph(t).ph).join(","));
    ok(ph(100).ph === "open" && ph(108).ph === "open" && ph(108.1).ph === "fill", "0초부터 8초까지 「지금 열기」 · 그 뒤는 집결 중", [100, 108, 108.1].map(t => ph(t).ph).join(","));
    ok(ph(400).ph === "march" && ph(440).ph === "landed" && near(ph(400).t, 40) && near(ph(108.1).t, 291.9, 1e-6), "출발하면 행군 중 · 도착");
    ok(S.svsMs(ph(99.2).t) === "0:01" && S.svsMs(0) === "0:00" && S.svsMs(ph(39).t) === "1:01", "남은 시간은 올림 — 0:00 이 여는 순간", S.svsMs(ph(99.2).t));
    const done = Object.assign({}, w, {state: "done"});
    ok(plain(S.svsCallPhase(done, null, T0 + sec(50))).ph === "landed", "연 랠리가 기록으로 내려갔으면 도착");
    const r = {t0: T0 + sec(101), march: 40};
    ok(plain(S.svsCallPhase(done, r, T0 + sec(102))).ph === "fill" && plain(S.svsCallPhase(done, r, T0 + sec(401))).ph === "march", "열었음 뒤에는 그 랠리의 출발 · 도착으로 센다");
  }
  {
    // 저장값 정리 — 새 칸
    const p = plain(S.svsClean({order: "manual", leadIn: 999, clock: -9999, cities: []}));
    ok(p.order === "manual" && p.leadIn === S.SVS_LEADIN_MAX && p.clock === -S.SVS_CLOCK_MAX, "순서 · 준비 시간 · 시계 보정은 범위 안으로");
    const q = plain(S.svsClean({order: "x", leadIn: 1, clock: "2.26"}));
    ok(q.order === "march" && q.leadIn === S.SVS_MIN_OPEN && q.clock === 2.3, "모르는 순서는 행군 순 · 준비 시간 하한 = 최소 개설 여유 · 시계 보정은 0.1초", JSON.stringify([q.order, q.leadIn, q.clock]));
    const st = world();
    const en = S.svsTrigger(st, {city: "c4"}, T0);
    st.pick = ["c1"];
    S.svsCallStart(st, S.svsCounterLand(st, en), T0, {kind: "counter", vs: en.id});
    const c = plain(S.svsClean(plain(st)));
    ok(S.svsCallOf(c) && S.svsCallOf(c).kind === "counter" && S.svsCallOf(c).vs === en.id && eq(plain(S.svsClean(c)), c), "카운터 콜도 저장 · 왕복", JSON.stringify(S.svsCallOf(c)));
    ok(!("leadIn" in plain(S.svsPlanOf(st))) && !("clock" in plain(S.svsPlanOf(st))), "내보내기에는 준비 시간 · 시계 보정을 싣지 않는다(기기 · 전투 상태)");
  }
}

// ── 9. 저장값 정리 ──────────────────────────────────────────────────────
// ── 칸별 행군 표 (2026-12-08 · 오너 제공 그림 두 장) ─────────────────────
// 정답지는 그림에서 옮긴 값이다 — 변 하나를 모서리 칸에서 가운데로 읽은 초. 엔진의 SVS_TBL 을 베끼지 않고 여기에 다시 적는다.
//   안쪽 고리(캐슬에 붙은 1줄 · 한 변 8칸) · 바깥 고리(2줄 · 한 변 10칸) · 네 변 대칭
// 칸의 자리(k)도 엔진과 다른 방법으로 센다 — 그 줄의 모서리 칸 넷까지의 체비쇼프 거리 중 가장 작은 값.
const MARCH_IMG = {
  off: {1: [48, 43, 39, 36], 2: [61, 55, 50, 47, 45]},   // March Speed 25% - No Pets
  on:  {1: [40, 36, 32, 30], 2: [50, 45, 41, 39, 37]}    // March Speed 55% - Pets active
};
section("칸별 행군 표 (오너 그림 대조)");
{
  const n = S.svsN(), a0 = S.svsC0(), b0 = S.svsC1();
  const ringOf = (x, y) => Math.max(a0 - x, x - b0, a0 - y, y - b0);
  const kOf = (x, y, r) => {
    const lo = a0 - r, hi = b0 + r;
    return Math.min(...[[lo, lo], [hi, lo], [hi, hi], [lo, hi]].map(([cx, cy]) => Math.max(Math.abs(x - cx), Math.abs(y - cy))));
  };
  // 전 칸 — 두 펫 상태
  const want = {off: [], on: []}, got = {off: [], on: []}, bad = [];
  let covered = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = ringOf(x, y);
    for (const pk of ["off", "on"]) {
      const exp = r >= 1 && r <= 2 ? MARCH_IMG[pk][r][kOf(x, y, r)] : null;
      const v = S.svsTbl(x, y, pk === "on");
      if (v !== exp) bad.push(pk + " (" + x + "," + y + ") " + v + "≠" + exp);
      if (exp != null) { want[pk].push(exp); got[pk].push(v); }
    }
    if (r >= 1 && r <= 2) covered++;
  }
  ok(bad.length === 0, "18×18 전 칸 × 펫 끔/켬 — 표가 덮는 칸은 그림 값, 나머지는 null", bad.slice(0, 4).join(" · "));
  ok(covered === 64 && want.off.length === 64 && want.on.length === 64, "표가 덮는 칸은 64칸(안쪽 28 + 바깥 36)", String(covered));
  // 그림에서 센 개수 — 값마다 몇 칸인가(모서리 넷 · 나머지는 변마다 둘씩 여덟)
  const hist = arr => arr.reduce((h, v) => (h[v] = (h[v] || 0) + 1, h), {});
  ok(eq(hist(want.off), {36: 8, 39: 8, 43: 8, 45: 8, 47: 8, 48: 4, 50: 8, 55: 8, 61: 4}), "펫 없음 그림의 값별 칸 수", JSON.stringify(hist(want.off)));
  ok(eq(hist(want.on), {30: 8, 32: 8, 36: 8, 37: 8, 39: 8, 40: 4, 41: 8, 45: 8, 50: 4}), "펫 있음 그림의 값별 칸 수", JSON.stringify(hist(want.on)));
  ok(Math.min(...got.off) === 36 && Math.max(...got.off) === 61 && Math.min(...got.on) === 30 && Math.max(...got.on) === 50,
     "가장 빠른 곳 36초 / 30초 · 가장 느린 곳 61초 / 50초 — 그림 범례와 같다");
  // 그림의 자리와 맞대기 — 꼭짓점 · 안쪽 모서리 · 가운데 두 칸
  const at = (x, y) => [S.svsTbl(x, y, false), S.svsTbl(x, y, true)];
  ok(eq([at(4, 4), at(13, 4), at(13, 13), at(4, 13)], [[61, 50], [61, 50], [61, 50], [61, 50]]), "바깥 고리 꼭짓점 넷(북 · 동 · 남 · 서) = 61 / 50초");
  ok(eq([at(5, 5), at(12, 5), at(12, 12), at(5, 12)], [[48, 40], [48, 40], [48, 40], [48, 40]]), "안쪽 고리 모서리 넷 = 48 / 40초");
  ok(eq([at(8, 5), at(9, 5), at(12, 8), at(12, 9), at(8, 12), at(9, 12), at(5, 8), at(5, 9)], Array(8).fill([36, 30])), "안쪽 고리 변마다 가운데 두 칸 = 36 / 30초");
  ok(eq([at(8, 4), at(9, 4), at(13, 8), at(4, 9)], Array(4).fill([45, 37])), "바깥 고리 가운데 칸 = 45 / 37초");
  ok(eq([at(5, 4), at(6, 4), at(7, 4)], [[55, 45], [50, 41], [47, 39]]) && eq([at(6, 5), at(7, 5)], [[43, 36], [39, 32]]),
     "꼭짓점에서 가운데로 — 바깥 61·55·50·47·45 · 안쪽 48·43·39·36");
  // 칸 자리 이름표
  ok(eq(plain(S.svsTblAt(8, 5)), {ring: 1, k: 3}) && eq(plain(S.svsTblAt(4, 13)), {ring: 2, k: 0}) && S.svsTblAt(8, 3) === null && S.svsTblAt(8, 8) === null && S.svsTblAt(-1, 0) === null && S.svsTblAt(18, 4) === null,
     "svsTblAt — 줄 · 모서리에서 몇째 · 3줄 · 캐슬 안 · 격자 밖은 null");
  // 줄의 칸 목록
  for (const r of [1, 2]) {
    const cs = plain(S.svsRingCells(r)), keys = cs.map(c => c.join());
    ok(cs.length === (S.SVS_CASTLE + 2 * r) * 4 - 4 && new Set(keys).size === cs.length && cs.every(([x, y]) => ringOf(x, y) === r),
       r + "줄 칸 목록 — " + ((S.SVS_CASTLE + 2 * r) * 4 - 4) + "칸 · 겹침 없음 · 전부 그 줄", String(cs.length));
    ok(keys[0] === (a0 - r) + "," + (a0 - r) && keys[1] === (a0 - r + 1) + "," + (a0 - r), r + "줄 칸 목록은 북쪽 모서리 칸에서 시계 방향(북동 쪽)으로 시작한다", keys.slice(0, 2).join(" "));
  }
  // 데이터 꼴 — 줄 r 의 변은 CASTLE + 2r 칸, 모서리에서 가운데까지 (CASTLE + 2r)/2 칸
  ok(["off", "on"].every(pk => S.SVS_TBL[pk].length === 2 && S.SVS_TBL[pk].every((row, i) => row.length === (S.SVS_CASTLE + 2 * (i + 1)) / 2)), "SVS_TBL 꼴 — 줄마다 변 절반 길이");
  ok(S.SVS_TBL_BUFF.off === 25 && S.SVS_TBL_BUFF.on === 55 && S.SVS_PET_BUFF === 30 && S.SVS_BUFF_DEF === 25, "그림 제목의 속도 25% / 55% · 펫 버프 = 차이 30%p · 버프 기본값 25%");

  // 추정식과 대조 — 표가 덮는 64칸 × 펫 끔/켬 = 128 칸에서 몇 초 다른가
  {
    const diffs = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const pets of [false, true]) {
      const t = S.svsTbl(x, y, pets);
      if (t == null) continue;
      const e = S.svsEst(x, y, pets ? 55 : 25);
      if (e !== t) diffs.push([x, y, pets, e - t]);
    }
    const sig = diffs.map(d => (d[2] ? "on" : "off") + ":" + S.svsTblAt(d[0], d[1]).ring + ":" + S.svsTblAt(d[0], d[1]).k + ":" + d[3]);
    ok(diffs.length === 24 && diffs.every(d => d[3] === -1), "추정식(같은 버프)은 128칸 중 24칸에서 표보다 1초 짧고 나머지는 같다", diffs.length + "칸 · " + [...new Set(sig)].join(" "));
    ok(eq([...new Set(sig)].sort(), ["off:1:2:-1", "on:1:1:-1", "on:2:3:-1"]), "다른 자리 — 펫 없음 안쪽 셋째 칸(39) · 펫 있음 안쪽 둘째 칸(36) · 바깥 넷째 칸(39)", [...new Set(sig)].sort().join(" "));
  }

  // 쓰는 값 — 표 → 추정 → 실측이 덮는다
  {
    const st = S.svsNewState();
    ok(st.buff === 25 && st.pets === false, "새 상태: 속도 버프 25% · 펫 끔");
    const t = S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "T"});    // 바깥 고리 셋째 칸
    const f = S.svsAddCity(st, {x: 8, y: 2, side: "us", name: "F"});    // 4줄 — 표 밖
    ok(S.svsMarch(st, t) === 50 && S.svsAutoSrc(6, 4) === "tbl", "표 칸 — 펫 없음 50초", String(S.svsMarch(st, t)));
    ok(S.svsMarch(st, f) === S.svsEst(8, 2, 25) && S.svsAutoSrc(8, 2) === "est", "표 밖 칸 — 추정(속도 버프 25%)", String(S.svsMarch(st, f)));
    st.pets = true;
    ok(S.svsMarch(st, t) === 41, "펫 켬 — 표 칸은 펫 있음 표 41초", String(S.svsMarch(st, t)));
    ok(S.svsEstBuff(st) === 55 && S.svsMarch(st, f) === S.svsEst(8, 2, 55), "펫 켬 — 표 밖 추정에는 펫 버프 30%p 가 더해진다(25 + 30)", String(S.svsMarch(st, f)));
    t.march = 33; f.march = 70;
    ok(S.svsMarch(st, t) === 33 && S.svsMarch(st, f) === 70, "실측이 있으면 표도 추정도 덮는다(펫 켬)");
    st.pets = false;
    ok(S.svsMarch(st, t) === 33 && S.svsMarch(st, f) === 70, "실측은 펫을 꺼도 그대로");
    t.march = null;
    ok(S.svsMarch(st, t) === 50, "실측을 비우면 다시 표 값");
    ok(S.svsMoveCity(st, t.id, 5, 5) && S.svsMarch(st, t) === 48, "칸을 옮기면 그 칸의 표 값(안쪽 모서리 48초)");
    // 콜 시각이 펫을 따라 움직인다 — 지금 콜의 첫 도착 = 올림(지금 + 준비 + 집결 + 가장 긴 행군)
    st.pick = [t.id];
    const T = 1.7e12;
    const l0 = S.svsCallNowLand(st, T);
    st.pets = true;
    const l1 = S.svsCallNowLand(st, T);
    ok((l0 - T) / 1000 === S.SVS_LEADIN + S.SVS_GATHER + 48 && (l1 - T) / 1000 === S.SVS_LEADIN + S.SVS_GATHER + 40, "지금 콜의 첫 도착 — 펫 끔 48초 · 펫 켬 40초 기준", [(l0 - T) / 1000, (l1 - T) / 1000].join(" → "));
  }
  // 저장값
  {
    ok(S.svsClean({pets: true}).pets === true && S.svsClean({pets: "true"}).pets === false && S.svsClean({pets: 1}).pets === false && S.svsClean({}).pets === false,
       "svsClean — pets 는 true 만 켠다");
    ok(S.svsClean({}).buff === 25 && S.svsClean({buff: 0}).buff === 0, "svsClean — 버프가 없으면 기본 25% · 0 은 0 으로 남는다");
    const st = S.svsNewState(); st.pets = true;
    ok(S.svsPlanOf(st).pets === true && S.svsClean(JSON.parse(JSON.stringify(S.svsPlanOf(st)))).pets === true, "내보내기 · 붙여넣기에 펫 설정이 실린다");
  }
}

section("리더마다 펫 버프 (엔진)");
{
  // 리더 셋 — 1줄 모서리(표 48 / 40) · 2줄 가운데(표 45 / 37) · 4줄(표 밖 — 추정 25% / 55%)
  const mk = () => {
    const st = S.svsNewState();
    S.svsAddCity(st, {x: 5, y: 5, side: "us", name: "P1"});
    S.svsAddCity(st, {x: 13, y: 8, side: "us", name: "P2"});
    S.svsAddCity(st, {x: 8, y: 2, side: "us", name: "P3"});
    return st;
  };
  const E25 = S.svsEst(8, 2, 25), E55 = S.svsEst(8, 2, 55);
  ok(E25 > E55, "전제 — 표 밖 칸은 펫을 켜면 추정이 짧아진다", E25 + " → " + E55);
  const marches = st => st.cities.map(c => S.svsMarch(st, c));
  const own = st => st.cities.map(c => c.pets);
  {
    const st = mk();
    ok(eq(own(st), [null, null, null]) && eq(marches(st), [48, 45, E25]) && eq(plain(S.svsPetMix(st)), {on: 0, n: 3, state: "off"}),
       "새 도시는 전체 기본값(끔)을 따른다 — pets=null", JSON.stringify([own(st), marches(st)]));
    // 섞임 — P1 · P3 만 켠다
    ok(S.svsSetCityPets(st, "c1", true) && S.svsSetCityPets(st, "c3", true) && !S.svsSetCityPets(st, "zz", true), "한 리더씩 켠다(없는 도시는 false)");
    ok(eq(own(st), [true, null, true]) && eq(marches(st), [40, 45, E55]), "섞임 — P1 펫 표 40 · P2 펫 없음 표 45 · P3 펫 추정", JSON.stringify(marches(st)));
    ok(eq(plain(S.svsPetMix(st)), {on: 2, n: 3, state: "mixed"}) && st.pets === false, "전체 상태 = 섞임 2/3 · 기본값은 그대로 끔");
    // 콜 — 리더마다 자기 펫의 행군으로 집결 시각을 거꾸로 센다
    st.pick = ["c1", "c2", "c3"];
    const plan = plain(S.svsSyncPlan(st, st.pick, 0));
    ok(eq(plan.map(p => [p.id, p.march, p.pets]), [["c3", E55, true], ["c2", 45, false], ["c1", 40, true]]), "동시 도착 계획 — 리더마다 자기 펫의 행군 · 행군 긴 순", JSON.stringify(plan.map(p => [p.id, p.march])));
    const T = 1.7e12;
    const l0 = S.svsCallNowLand(st, T);
    ok((l0 - T) / 1000 === S.SVS_LEADIN + S.SVS_GATHER + E55, "지금 콜의 첫 도착 = 준비 + 집결 + 가장 긴 행군(P3 의 펫 추정)", String((l0 - T) / 1000));
    ok(S.svsCallStart(st, l0, T, {kind: "now"}), "콜을 건다");
    const rows = plain(S.svsSyncRows(st, T));
    ok(eq(rows.map(w => [w.id, w.march, w.pets, (w.goal - w.start) / 1000]), [["c3", E55, true, 300 + E55], ["c2", 45, false, 345], ["c1", 40, true, 340]]),
       "콜의 줄 — 집결 시작 = 도착 − (집결 + 그 리더의 행군) · pets 를 싣는다", JSON.stringify(rows.map(w => [w.id, w.march, w.pets])));
    // 콜이 서 있는 동안 한 리더의 펫을 바꾸면 그 리더의 집결 시각만 다시 센다(목표 도착은 그대로)
    const g2 = rows[1].goal;
    S.svsSetCityPets(st, "c2", true);
    const rows2 = plain(S.svsSyncRows(st, T));
    ok(rows2[1].goal === g2 && rows2[1].march === 37 && rows2[1].start === g2 - sec(300 + 37) && rows2[0].start === rows[0].start,
       "콜 중에 P2 펫을 켜면 P2 의 집결만 8초 늦어진다(목표는 그대로)", JSON.stringify([rows[1].start, rows2[1].start]));
  }
  // 전체 토글 — 모두 켬 / 모두 끔. 리더마다 덮어쓴 것을 지운다
  {
    const st = mk();
    S.svsSetCityPets(st, "c2", true);
    S.svsSetPets(st, true);
    ok(st.pets === true && eq(own(st), [null, null, null]) && eq(marches(st), [40, 37, E55]) && S.svsPetMix(st).state === "on", "전체 켬 — 모든 리더가 펫 표 · 덮어쓰기 없음");
    S.svsSetCityPets(st, "c1", false);   // 그 뒤 한 리더만 끈다
    ok(eq(own(st), [false, null, null]) && eq(marches(st), [48, 37, E55]) && eq(plain(S.svsPetMix(st)), {on: 2, n: 3, state: "mixed"}), "전체 켬 뒤 P1 만 끔 — P1 만 펫 없음 표 · 섞임 2/3");
    S.svsSetCityPets(st, "c1", true);    // 다시 켜면 기본값과 같아 덮어쓰기가 지워진다
    ok(eq(own(st), [null, null, null]) && S.svsPetMix(st).state === "on", "다시 켜면 기본값과 같으니 덮어쓰기를 지운다");
    S.svsSetCityPets(st, "c3", false);
    S.svsSetPets(st, false);
    ok(st.pets === false && eq(own(st), [null, null, null]) && eq(marches(st), [48, 45, E25]) && S.svsPetMix(st).state === "off", "전체 끔 — 섞임이었어도 모두 끔 · 덮어쓰기 없음");
    S.svsSetPets(st, true);
    const c4 = S.svsAddCity(st, {x: 6, y: 4, side: "us", name: "New"});
    ok(c4.pets === null && S.svsMarch(st, c4) === 41, "새로 놓는 도시는 마지막 전체 설정(켬)을 따른다 — 2줄 셋째 칸 펫 표 41초");
    const c5 = S.svsAddCity(st, {x: 7, y: 4, side: "us", name: "Own", pets: false});
    ok(c5.pets === false && S.svsMarch(st, c5) === 47, "놓을 때 pets 를 주면 그 리더만 따로(펫 없음 표 47초)");
    // 리더가 아닌 도시는 섞임을 세지 않는다
    const c6 = S.svsAddCity(st, {x: 3, y: 3, side: "us", name: "J", lead: false, pets: false});
    ok(S.svsPetMix(st).n === 5 && c6.pets === false, "섞임은 랠리 리더만 센다");
    ok(eq(plain(S.svsPetMix(S.svsNewState())), {on: 0, n: 0, state: "off"}), "리더가 없으면 기본값으로 on/off");
  }
  // 실측은 펫과 무관하게 덮는다
  {
    const st = mk();
    st.cities[0].march = 52; st.cities[2].march = 70;
    S.svsSetCityPets(st, "c1", true);
    ok(eq(marches(st), [52, 45, 70]), "실측은 그 리더의 펫이 켜져도 그대로");
    S.svsSetPets(st, true);
    ok(eq(marches(st), [52, 37, 70]), "전체 켬에도 실측은 그대로 · 실측 없는 P2 만 펫 표");
    st.cities[0].march = null;
    ok(S.svsMarch(st, st.cities[0]) === 40, "실측을 비우면 그 리더의 펫 표(40초)");
  }
  // 저장값 — 옛 저장값 · 꼴이 틀린 값 · 왕복
  {
    const old = S.svsClean({pets: true, buff: 25, cities: [{id: "c1", side: "us", x: 5, y: 5}, {id: "c2", side: "us", x: 13, y: 8}]});
    ok(eq(old.cities.map(c => c.pets), [null, null]) && eq(old.cities.map(c => S.svsMarch(old, c)), [40, 37]),
       "옛 저장값(도시에 pets 없음 · 전체 켬) — 모든 리더가 전체 설정을 따라 펫 표", JSON.stringify(old.cities));
    const old2 = S.svsClean({cities: [{id: "c1", side: "us", x: 5, y: 5}]});
    ok(old2.pets === false && old2.cities[0].pets === null && S.svsMarch(old2, old2.cities[0]) === 48, "옛 저장값(pets 자체가 없음) — 전부 끔");
    const junk = S.svsClean({pets: false, cities: [{x: 5, y: 5, pets: true}, {x: 13, y: 8, pets: "yes"}, {x: 8, y: 2, pets: false}, {x: 6, y: 4, pets: 1}]});
    ok(eq(junk.cities.map(c => c.pets), [true, null, null, null]), "도시 pets 는 true/false 만 받고, 기본값과 같으면 null 로 둔다", JSON.stringify(junk.cities.map(c => c.pets)));
    const st = mk();
    S.svsSetPets(st, true);
    S.svsSetCityPets(st, "c2", false);
    const plan = JSON.parse(JSON.stringify(S.svsPlanOf(st)));
    ok(eq(plan.cities.map(c => c.pets), [null, false, null]) && plan.pets === true, "내보내기에 리더마다 펫이 실린다");
    const back = S.svsClean(plan);
    ok(eq(back.cities.map(c => S.svsMarch(back, c)), [40, 45, E55]) && S.svsPetMix(back).state === "mixed", "붙여넣으면 섞인 펫 상태 그대로");
    const full = S.svsClean(JSON.parse(JSON.stringify(st)));
    ok(eq(full.cities.map(c => c.pets), [null, false, null]) && eq(plain(S.svsClean(plain(full))), plain(full)), "저장값 왕복 — 리더마다 펫이 남고 다시 정리해도 같다");
  }
}

section("저장값 정리 (svsClean)");
{
  const blank = plain(S.svsNewState());
  for (const junk of [null, undefined, 0, "x", [], {cities: "no"}, {cities: [null, 3, "c"]}])
    ok(eq(plain(S.svsClean(junk)), blank), "못 읽는 값은 빈 상태로 — " + JSON.stringify(junk));
  const st = S.svsClean({
    name: " SvS\n12/5 ", buff: "25.4", gap: 99, stagger: -3, seq: 2,
    cities: [
      {id: "c7", side: "en", name: "<b>x</b>", tag: "TOOLONGTAG", x: 8, y: 5, lead: true, march: 52},
      {id: "c7", side: "us", name: "dup id", x: 9, y: 5},                 // id 가 겹친다 → 새 id
      {id: "c9", side: "us", name: "same cell", x: 8, y: 5},              // 칸이 겹친다 → 버린다
      {id: "c10", side: "us", name: "in castle", x: 8, y: 8},             // 캐슬 안 → 버린다
      {id: "evil\"]", side: "us", name: "bad id", x: 0, y: 0, march: "abc"},
      {id: "c11", side: "us", name: "frac", x: 1.5, y: 2},                // 소수 좌표 → 버린다
    ],
    rallies: [
      {id: "r20", side: "en", city: "c7", name: "E", t0: T0, march: 52, vs: null},
      {id: "r21", side: "us", city: "nope", name: "U", t0: T0, march: 40, vs: "r20", vsLand: T0 + 1, goal: "x"},
      {id: "r22", side: "us", t0: "soon", march: 40},                      // 시각이 숫자가 아니다 → 버린다
      {id: "r23", side: "us", t0: T0, march: 0},                           // 행군이 없다 → 버린다
      {id: "r24", side: "us", t0: T0, march: 30, vs: "r99"},               // 없는 랠리를 겨눈다 → 겨눔만 지운다
      {id: "x1", side: "us", t0: T0, march: 30},                           // id 꼴이 아니다 → 버린다
    ],
    pick: ["c7", "c7", "zz"],
    sync: {land: T0, stagger: 999, items: [{id: "c7", goal: T0, delta: null}, {id: "zz", goal: T0, delta: null}]},
    log: [{side: "en", name: "old", march: 40, land: T0, kind: "weird", delta: "x"}, {land: "no"}, null],
  });
  const p = plain(st);
  ok(p.name === "SvS 12/5" && p.buff === 25 && p.gap === S.SVS_GAP_MAX && p.stagger === 0, "설정은 범위 안으로", JSON.stringify([p.name, p.buff, p.gap, p.stagger]));
  ok(p.cities.length === 3 && eq(p.cities.map(c => [c.x, c.y]), [[8, 5], [9, 5], [0, 0]]), "겹친 칸 · 캐슬 안 · 소수 좌표는 버린다",
     JSON.stringify(p.cities.map(c => [c.id, c.x, c.y])));
  ok(p.cities.every(c => /^c\d+$/.test(c.id)) && new Set(p.cities.map(c => c.id)).size === 3 && p.cities[0].id === "c7",
     "id 는 전부 c숫자 꼴이고 겹치지 않는다(겹치거나 이상하면 새로 준다)", p.cities.map(c => c.id).join(","));
  ok(p.cities[0].name === "<b>x</b>" && p.cities[0].tag === "TOOLON" && p.cities[2].march === null, "글자는 그대로 두되 길이는 자른다(지우는 건 화면 몫)",
     JSON.stringify(p.cities[0]));
  ok(eq(p.rallies.map(r => r.id), ["r20", "r21", "r24"]), "꼴이 안 맞는 랠리는 버린다", p.rallies.map(r => r.id).join(","));
  ok(p.rallies[1].city === null && p.rallies[1].vs === "r20" && p.rallies[1].goal === null && p.rallies[2].vs === null,
     "없는 도시 · 없는 랠리를 가리키는 값은 비운다", JSON.stringify(p.rallies.slice(1)));
  ok(p.seq >= 24 && p.seq >= Math.max(...p.cities.map(c => +c.id.slice(1))), "다음 id 가 기존 것과 안 겹치게 seq 를 맞춘다", String(p.seq));
  ok(eq(p.pick, []) && S.svsCallOf(p) === null, "고른 목록 · 동시 도착은 지도에 있는 우리 리더만(상대 도시 · 없는 도시뿐이면 비운다)",
     JSON.stringify([p.pick, S.svsCallOf(p)]));
  ok(p.log.length === 1 && p.log[0].kind === "" && p.log[0].delta === null && p.log[0].t0 === T0 - sec(340), "기록도 꼴을 맞춘다", JSON.stringify(p.log));
  // 한 번 더 거쳐도 그대로다
  ok(eq(plain(S.svsClean(p)), p), "정리한 값을 다시 정리해도 같다(왕복)");
  // 내보내기 — 배치와 설정만
  const plan = plain(S.svsPlanOf(st));
  ok(eq(Object.keys(plan).sort(), ["buff", "cities", "gap", "groups", "name", "pets", "stagger", "v"]) && plan.cities.length === 3,
     "내보내기에는 배치 · 설정 · 랠리 조만(랠리 · 기록 제외)", Object.keys(plan).join(","));
  const back = plain(S.svsClean(plan));
  ok(eq(back.cities, p.cities) && back.rallies.length === 0 && back.log.length === 0, "내보낸 것을 붙여넣으면 같은 배치가 된다");
  // 동시 도착 — 지도에 있는 우리 리더만 · 목표 시각이 숫자인 것만 · 한 리더는 한 번
  {
    const base = [{id: "c1", side: "us", x: 8, y: 5}, {id: "c2", side: "us", x: 6, y: 4}, {id: "c3", side: "en", x: 12, y: 8},
                  {id: "c4", side: "us", x: 3, y: 3, lead: false}];
    const s = plain(S.svsClean({
      cities: base,
      pick: ["c1", "c4", "c3", "c1", ["c2"], "constructor", "__proto__", 7, null],
      sync: {land: T0, stagger: 999, items: [
        {id: "c1", goal: T0, delta: "x"}, {id: "c1", goal: T0 + 5}, {id: "c2", goal: "soon"}, {id: "c2", goal: T0 + sec(4), delta: 1.5},
        {id: "c3", goal: T0}, {id: "c4", goal: T0}, {id: "zz", goal: T0}, {id: "constructor", goal: T0}, {id: ["c2"], goal: T0}, null, 7]},
    }));
    ok(eq(s.pick, ["c1"]), "고른 목록: 지도에 있는 우리 랠리 리더만 · 한 번씩(상대 · 리더 아님 · 배열 · constructor 는 버린다)", JSON.stringify(s.pick));
    ok(eq(S.svsCallOf(s), {cid: "A", land: T0, stagger: S.SVS_STAGGER_MAX, kind: "first", vs: null, items: [{id: "c1", goal: T0, delta: null}, {id: "c2", goal: T0 + sec(4), delta: 1.5}]}),
       "옛 저장값의 sync 는 A 콜로 옮긴다 — 우리 리더 · 숫자 목표만 남기고 간격은 범위 안으로", JSON.stringify(S.svsCallOf(s)));
    ok(eq(plain(S.svsClean(s)), s), "동시 도착이 든 상태도 다시 정리하면 같다(왕복)");
    ok(S.svsClean({cities: base, sync: {land: T0, stagger: 0, ids: ["c1", "c2"]}}).calls.length === 0 &&
       S.svsClean({cities: base, sync: {land: "x", stagger: 0, items: [{id: "c1", goal: T0}]}}).calls.length === 0 &&
       S.svsClean({cities: base, sync: {land: T0, stagger: 0, items: "c1"}}).calls.length === 0, "꼴이 다른 동시 도착은 버린다");
  }
  // 좌표는 숫자만 · 원형에 있는 이름을 id 로 읽지 않는다 (독립 검증 F8)
  {
    const s = plain(S.svsClean({
      cities: [{x: null, y: null, side: "us", name: "nowhere"}, {x: "8", y: "5", name: "strings"}, {name: "none"}, {x: true, y: false, name: "bools"},
               {id: "c1", side: "us", x: 8, y: 5}],
      rallies: [{id: "r1", side: "us", city: "constructor", t0: T0, march: 40, vs: "constructor"},
                {id: "r2", side: "us", city: ["c1"], t0: T0, march: 40, vs: "toString"},
                {id: "r3", side: "us", city: "c1", t0: T0, march: 40, vs: "r1"}],
    }));
    ok(s.cities.length === 1 && s.cities[0].id === "c1", "좌표가 숫자가 아닌 도시(null · 문자열 · 불리언 · 없음)는 버린다 — null 이 (0,0) 이 되지 않는다",
       JSON.stringify(s.cities.map(c => [c.name, c.x, c.y])));
    ok(eq(s.rallies.map(r => [r.city, r.vs]), [[null, null], [null, null], ["c1", "r1"]]), "원형에 있는 이름(constructor · toString)이나 배열을 도시 · 랠리로 읽지 않는다",
       JSON.stringify(s.rallies.map(r => [r.city, r.vs])));
  }
  // 기록의 도시 · 겨눈 랠리 — 카운터 줄의 접힘과 「집결함」이 이 둘을 읽는다(새로 고친 뒤에도 줄이 그대로여야 한다)
  {
    const s = plain(S.svsClean({
      cities: [{id: "c1", side: "us", x: 8, y: 5, march: 44}, {id: "c2", side: "en", x: 12, y: 8, march: 50}],
      log: [{side: "us", name: "A", city: "c1", vs: "r31", march: 44, land: T0, kind: "counter", delta: 2},
            {side: "us", name: "B", city: "c9", vs: "zz", march: 44, land: T0},                 // 없는 도시 · 꼴이 아닌 랠리 id
            {side: "us", name: "C", city: ["c1"], vs: 31, march: 44, land: T0},                  // 배열 · 숫자
            {side: "us", name: "D", city: "constructor", vs: "constructor", march: 44, land: T0},
            {side: "en", name: "old", march: 50, land: T0}],                                      // 예전 저장값(두 칸이 없다)
    }));
    ok(eq(s.log.map(g => [g.city, g.vs]), [["c1", "r31"], [null, null], [null, null], [null, null], [null, null]]),
       "기록의 도시는 지도에 있는 것만 · 겨눈 랠리는 r숫자 꼴만(예전 저장값은 둘 다 비운다)", JSON.stringify(s.log.map(g => [g.city, g.vs])));
    ok(s.seq === 31, "기록이 가리키는 랠리 id 를 새 랠리가 다시 받지 않게 seq 를 맞춘다", String(s.seq));
    ok(eq(plain(S.svsClean(s)), s), "기록이 든 상태도 다시 정리하면 같다(왕복)");
    // 새로 고친 뒤에도 — 먼저 내려간 카운터는 「집결함」, 묶여 있던 리더는 접힌 채
    const live = world(), en = S.svsTrigger(live, {city: "c3"}, T0);
    S.svsTrigger(live, {city: "c1", vs: en.id}, T0);
    S.svsExpire(live, T0 + sec(375));
    const re = S.svsClean(plain(live)), en2 = S.svsRally(re, en.id);
    ok(!!en2 && sig(plain(S.svsCounter(re, en2, T0 + sec(376)))) === sig(plain(S.svsCounter(live, en, T0 + sec(376)))) &&
       plain(S.svsCounter(re, en2, T0 + sec(376))).find(w => w.id === "c1").state === "done",
       "저장했다 읽어도 카운터 줄이 같다 — 먼저 내려간 카운터는 「집결함」 그대로", en2 ? sig(plain(S.svsCounter(re, en2, T0 + sec(376)))) : "랠리 없음");
    const next = S.svsTrigger(re, {side: "en", name: "n", march: 30}, T0 + sec(376));
    ok(next.id !== en.id && +next.id.slice(1) > +en.id.slice(1), "그 뒤에 서는 랠리는 새 id 를 받는다", next.id);
  }
  // 도시 수 상한
  {
    const many = [];
    for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) many.push({x, y, side: "us"});
    ok(S.svsClean({cities: many}).cities.length === S.SVS_CITY_MAX, "붙여넣기도 도시 수 상한을 지킨다");
  }
}

// ── 10. 엔진의 규칙 ─────────────────────────────────────────────────────
section("엔진 규칙 (소스)");
{
  const raw = src("svs-engine.js");
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  ok(!/\b(document|window|localStorage|getElementById|innerHTML|setInterval|setTimeout)\b/.test(code), "svs-engine.js 는 DOM · 타이머 · 저장소를 안 만진다");
  ok(!/Date\.now|new Date\(\)/.test(code), "svs-engine.js 는 시계를 직접 안 읽는다(지금 시각은 인자로 받는다)");
  ok(!/\bL\(/.test(code), "svs-engine.js 에는 화면 문구가 없다");
  // 모델 상수는 전부 svs-data.js 에 — 엔진에 남는 숫자는 단위 환산과 표기뿐이어야 한다
  {
    const bare = code
      .replace(/(?<=[(,=:\[!&|?{};]\s*)\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^\/\n\\])+\/[gimsuy]*/g, "RE")   // 정규식 리터럴
      .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "STR")
      .replace(/toFixed\(\d+\)/g, "toFixed()").replace(/slice\(\d+\)/g, "slice()");
    // 0·1 항등원 · 2 (가운데 = 절반) · 10 (0.1초 반올림 · 두 자리 채움) · 60 (분:초) · 100 (% → 비율)
    const nums = [...new Set(bare.match(/(?<![\w.])\d+(\.\d+)?/g) || [])].filter(n => !["0", "1", "2", "10", "60", "100"].includes(n));
    ok(nums.length === 0, "svs-engine.js 에 모델 상수 하드코딩 없음", nums.join(","));
  }
  for (const k of ["SVS_GATHER", "SVS_T0", "SVS_K", "SVS_CASTLE", "SVS_ROWS", "SVS_SOON", "SVS_GO", "SVS_KEEP"])
    ok(new RegExp("\\b" + k + "\\b").test(code), "엔진이 " + k + " 를 data 에서 읽는다");
  // 조립 순서 — svs-data 는 i18n 뒤, svs-engine 은 svs-data 뒤, svs-render 는 render 뒤, gear-render 가 맨 뒤
  const at = p => PARTS.indexOf(p);
  ok(at("i18n.js") < at("svs-data.js") && at("svs-data.js") < at("svs-engine.js") && at("svs-engine.js") < at("svs-render.js") &&
     at("render.js") < at("svs-render.js") && at("gear-render.js") === PARTS.length - 1, "조립 순서", PARTS.join(" → "));
}

// ── 11. i18n ───────────────────────────────────────────────────────────
section("i18n");
{
  const dump = () => JSON.stringify(S.SVS_CAVEATS) + JSON.stringify(S.SVS_DIRS);
  ok(/[가-힣]/.test(dump()), "한국어로 열면 방위 · 한계가 한글");
  ok(S.SVS_CAVEATS.length === 9 && Object.keys(S.SVS_DIRS).length === 8, "한계 9줄(칸별 행군 표 한 줄 포함) · 방위 8개", S.SVS_CAVEATS.length + "/" + Object.keys(S.SVS_DIRS).length);
  // 둘째 카운터부터의 자리가 무엇을 기준으로 하는지 — 늦게 누른 앞 카운터를 따라가지 않는다는 한계가 접히지 않는 한계 목록에 있다(독립 검증 F1)
  ok(S.SVS_CAVEATS.filter(c => /둘째 카운터부터의 자리는 <b>상대 도착 기준<\/b>입니다\(간격 \+ 연집 간격 × 이미 건 카운터 수\) — 앞 카운터를 늦게 눌렀어도 그 도착을 따라가지 않습니다\./.test(c)).length === 1,
     "한계 목록이 「자리는 상대 도착 기준 · 늦게 누른 앞 카운터를 따라가지 않는다」 를 적는다");
  vm.runInContext("LANG='en'; I18N_TABLES.forEach(function(f){f();});", CTX);
  const left = [...new Set((dump().match(/[가-힣][가-힣 ·]*/g) || []))].slice(0, 3);
  ok(!/[가-힣]/.test(dump()), "언어를 토글하면 SVS_CAVEATS · SVS_DIRS 에 한글이 남지 않는다", left.join(" | "));
  ok(S.SVS_DIRS.NE === "NE" && S.SVS_DIRS.N === "N", "영어 방위", JSON.stringify(S.SVS_DIRS));
  vm.runInContext("LANG='ko'; I18N_TABLES.forEach(function(f){f();});", CTX);
  ok(S.SVS_DIRS.NE === "북동", "되돌리면 다시 한글");
  // 한계 문구가 숫자를 상수에서 읽는다 — 상수를 고치면 문구도 따라온다
  const cav = S.SVS_CAVEATS.join(" ");
  ok(cav.includes(String(S.SVS_K)) && cav.includes(S.SVS_T0 + "초") && cav.includes(S.SVS_GAP + "초") && cav.includes("도시 " + S.SVS_CASTLE + "칸"),
     "한계 문구의 수치가 상수와 같다");
  ok(/게임 공식이 아닙니다/.test(cav) && /WoS Guru/.test(cav) && /우리가 고른 값/.test(cav) && /이 브라우저에만/.test(cav) && /5분 고정/.test(cav),
     "한계 문구가 근거의 종류를 밝힌다(근사 · 출처 · 우리가 고른 값 · 저장 범위 · 집결 고정)");
}

// ── 11-1. 여러 콜 · 연집 맨 뒤 카운터 · 대기 콜 (엔진 · 2026-12-09) ─────────────────────
section("여러 콜 · 연집 맨 뒤 카운터 · 대기 콜 (엔진)");
{
  const T = 1700000000000;
  // 우리 셋(행군 30 · 32 · 34) · 상대 셋(50 · 46 · 40). 실측을 넣어 칸별 표와 무관하게 만든다
  function world() {
    const st = S.svsNewState();
    const add = o => S.svsAddCity(st, o).id;
    const ids = {
      ace: add({x: 8, y: 5, side: "us", name: "Ace", march: 30}),
      bolt: add({x: 9, y: 5, side: "us", name: "Bolt", march: 32}),
      cyan: add({x: 10, y: 5, side: "us", name: "Cyan", march: 34}),
      rex: add({x: 12, y: 8, side: "en", name: "Rex", march: 50}),
      sly: add({x: 12, y: 9, side: "en", name: "Sly", march: 46}),
      tor: add({x: 12, y: 10, side: "en", name: "Tor", march: 40}),
    };
    return {st, ids};
  }
  ok(S.SVS_STAGGER_DEF === 1 && S.svsNewState().stagger === 1, "연집 간격 기본값은 1초 (2026-12-09 — 예전 0)");
  ok(S.SVS_CIDS === "ABCDEFGH", "콜 이름표는 A~H — 동시에 여덟까지");
  {
    const {st, ids} = world();
    st.pick = [ids.ace];
    const a = S.svsCallStart(st, T + sec(400), T, {kind: "at"});
    ok(a && a.cid === "A" && eq(plain(st.pick), []) && st.order === "march", "첫 콜은 A — 고른 목록과 착탄 순서는 비운다");
    st.pick = [ids.bolt, ids.cyan];
    const b = S.svsCallStart(st, T + sec(420), T, {kind: "at"});
    ok(b && b.cid === "B" && st.calls.length === 2, "다른 리더로 둘째 콜 — B");
    ok(S.svsInCall(st, ids.ace, T) === "A" && S.svsInCall(st, ids.cyan, T) === "B" && S.svsInCall(st, ids.rex, T) === null, "리더가 어느 콜에 묶였는가");
    st.pick = [ids.ace];
    ok(S.svsCallStart(st, T + sec(500), T, {kind: "at"}) === null && st.calls.length === 2, "한 리더는 한 번에 한 콜에만 — 이미 콜 A 에 든 리더로는 새 콜을 못 세운다");
    ok(S.svsCallDrop(st, "A") && S.svsNextCid(st) === "A" && S.svsCallOf(st, "B") === b && S.svsCallOf(st, "") === b, "콜 A 를 끝내면 그 이름표가 다시 빈다 · 빈 이름표는 첫 콜");
    st.pick = [ids.ace];
    ok(S.svsCallStart(st, T + sec(500), T, {kind: "at"}).cid === "A", "빈 이름표를 다시 쓴다 — 서 있는 콜이 안 쓰는 가장 앞 글자");
    // 여덟이 다 서면 더 못 세운다
    const full = S.svsNewState();
    "ABCDEFGH".split("").forEach(c => full.calls.push({cid: c, land: T, stagger: 0, kind: "at", vs: null, items: []}));
    ok(S.svsNextCid(full) === null, "여덟 개가 다 서면 이름표가 없다");
    // 리더가 콜에 묶인 상태가 풀리는 때 — 그 리더의 랠리가 도착하면
    const {st: s2, ids: i2} = world();
    s2.pick = [i2.ace];
    const c2 = S.svsCallStart(s2, T + sec(340), T, {kind: "at"});   // Ace 집결 = 340 − 330 = T+10
    S.svsTrigger(s2, {city: i2.ace, goal: c2.items[0].goal}, T + sec(10));
    ok(S.svsInCall(s2, i2.ace, T + sec(339)) === "A" && S.svsInCall(s2, i2.ace, T + sec(341)) === null, "그 리더의 랠리가 도착하면 콜에서 풀린다");
  }
  // 연집 맨 뒤 카운터 — 상대 Rex(0초 · 도착 350) · Sly(1초 · 도착 347). 둘은 한 연집이고 맨 뒤는 Rex 다
  {
    const {st, ids} = world();
    st.stagger = 1; st.gap = 2;
    const rex = S.svsTrigger(st, {city: ids.rex}, T);
    const sly = S.svsTrigger(st, {city: ids.sly}, T + sec(1));
    ok(S.svsLand(sly) === T + sec(347) && S.svsLand(rex) === T + sec(350), "Sly 도착 347 · Rex 도착 350 (Sly 가 먼저 도착한다)");
    ok(S.svsWaveLast(st, sly.id) === rex.id && S.svsWaveLast(st, rex.id) === rex.id, "Sly 가 든 연집의 맨 뒤 = Rex");
    st.pick = [ids.ace, ids.bolt];
    const last = S.svsRally(st, S.svsWaveLast(st, sly.id));
    const a = S.svsCallStart(st, S.svsCounterLand(st, last), T + sec(1), {kind: "counter", vs: last.id});
    ok(a && a.vs === rex.id && a.land === T + sec(352), "카운터 콜은 연집 맨 뒤(Rex 350) + 간격 2초 = 352 를 겨눈다", a && (a.land - T) / 1000);
    ok(eq(plain(a.items.map(it => [it.id, (it.goal - T) / 1000])), [[ids.bolt, 352], [ids.ace, 353]]), "행군이 긴 Bolt 가 먼저 · 연집 간격 1초 뒤 Ace",
       JSON.stringify(plain(a.items)));
    // 상대가 연집에 Tor 를 더 건다 — 12초에 걸어 352 도착. 아무도 안 열었으니 콜이 새 맨 뒤로 옮겨 간다
    const tor = S.svsTrigger(st, {city: ids.tor}, T + sec(12));
    ok(S.svsLand(tor) === T + sec(352) && S.svsWaveLast(st, rex.id) === tor.id, "Tor(도착 352)가 같은 연집의 새 맨 뒤");
    ok(eq(plain(S.svsRekeyAll(st)), ["A"]) && a.vs === tor.id && a.land === T + sec(354) &&
       eq(plain(a.items.map(it => (it.goal - T) / 1000)), [354, 355]), "아직 아무도 안 연 카운터 콜은 새 맨 뒤 + 2초로 옮긴다 (354 · 355)");
    ok(eq(plain(S.svsRekeyAll(st)), []), "이미 맨 뒤를 겨누면 그대로");
    // Bolt 가 연 뒤로는 옮기지 않는다
    S.svsTrigger(st, {city: ids.bolt, goal: a.items[0].goal, vs: a.vs}, T + sec(22));
    st.cities.push({id: "cx", side: "en", name: "Late", tag: "", x: 13, y: 8, lead: true, march: 40, pets: null});
    S.svsTrigger(st, {city: "cx"}, T + sec(15));   // 도착 355 — 연집이 아니다(354 에 우리 Bolt 가 끼었다)
    const late2 = st.rallies[st.rallies.length - 1];
    ok(S.svsWaveLast(st, tor.id) === tor.id && S.svsWaveLast(st, late2.id) === late2.id, "우리 도착이 사이에 끼면 다른 연집이다");
    ok(eq(plain(S.svsRekeyAll(st)), []) && a.land === T + sec(354), "누가 열었으면 콜은 옮기지 않는다");
  }
  // 대기 콜 — 리더와 순서만 세워 두었다가 상대가 걸면 그 연집의 카운터 콜로 선다
  {
    const {st, ids} = world();
    st.gap = 2;
    st.pick = [ids.cyan];
    const w = S.svsWaitSet(st);
    ok(w && eq(plain(w.ids), [ids.cyan]) && eq(plain(st.pick), []), "대기 콜을 세우면 고른 목록은 비고 대기 콜이 리더를 든다");
    const rex = S.svsTrigger(st, {city: ids.rex}, T);
    const cl = S.svsWaitFire(st, rex.id, T);
    ok(cl && cl.cid === "A" && cl.kind === "counter" && cl.vs === rex.id && cl.land === T + sec(352) && st.wait === null,
       "상대가 걸면 대기 콜이 카운터 콜 A 로 선다 — Rex 350 + 2초", cl && (cl.land - T) / 1000);
    ok(cl.items[0].goal === T + sec(352) && (cl.items[0].goal - T) / 1000 - 34 - 300 === 18, "Cyan 은 18초에 집결을 연다");
    ok(S.svsWaitFire(st, rex.id, T) === null, "대기 콜이 없으면 아무 일도 안 한다");
    // 너무 늦게 걸리면 못 선다 — 대기 콜은 그대로 남는다
    const {st: s2, ids: i2} = world();
    s2.cities.find(c => c.id === i2.rex).march = 10;   // Rex 행군 10 → 도착 310 · Cyan 집결 = 312 − 334 < 0
    s2.pick = [i2.cyan]; S.svsWaitSet(s2);
    const r2 = S.svsTrigger(s2, {city: i2.rex}, T);
    ok(S.svsWaitFire(s2, r2.id, T) === null && s2.wait && s2.calls.length === 0, "누가 3초 안에 열어야 하면 대기 콜을 안 걸고 그대로 둔다");
    ok(S.svsWaitFire(s2, "nope", T) === null, "없는 랠리에는 안 건다");
    // 우리 랠리로는 안 걸린다
    const {st: s3, ids: i3} = world();
    s3.pick = [i3.cyan]; S.svsWaitSet(s3);
    const us = S.svsTrigger(s3, {city: i3.ace}, T);
    ok(S.svsWaitFire(s3, us.id, T) === null && s3.wait, "우리 랠리에는 대기 콜이 안 걸린다");
    // 연집이면 맨 뒤를 겨눈다
    const {st: s4, ids: i4} = world();
    s4.gap = 2; s4.pick = [i4.cyan]; S.svsWaitSet(s4);
    const rx = S.svsTrigger(s4, {city: i4.rex}, T);
    const sy = S.svsTrigger(s4, {city: i4.sly}, T + sec(1));
    const c4 = S.svsWaitFire(s4, sy.id, T + sec(1));
    ok(c4 && c4.vs === rx.id && c4.land === T + sec(352), "연집 둘째가 걸린 순간이면 그 연집의 맨 뒤(Rex)를 겨눈다");
    // svsDrop — 대기 콜에서도 빠진다
    const {st: s5, ids: i5} = world();
    s5.pick = [i5.cyan, i5.ace]; S.svsWaitSet(s5);
    S.svsDrop(s5, i5.cyan);
    ok(s5.wait && eq(plain(s5.wait.ids), [i5.ace]), "리더를 빼면 대기 콜에서도 빠진다");
    S.svsDrop(s5, i5.ace);
    ok(s5.wait === null, "대기 콜의 리더가 다 빠지면 대기 콜이 사라진다");
    ok(S.svsSetHold(s5, i5.bolt) && s5.hold === i5.bolt, "수성 표시도 svsDrop 을 거친다");
  }
  // 옛 저장값 · 정리
  {
    const base = [{id: "c1", side: "us", name: "A1", x: 8, y: 5, lead: true, march: 30}, {id: "c2", side: "us", name: "A2", x: 9, y: 5, lead: true, march: 32},
      {id: "c3", side: "en", name: "E1", x: 12, y: 8, lead: true, march: 50}];
    const old = S.svsClean({cities: base, sync: {land: T, stagger: 0, items: [{id: "c1", goal: T, delta: null}, {id: "c2", goal: T + 1000, delta: null}]}});
    ok(old.calls.length === 1 && old.calls[0].cid === "A" && old.calls[0].kind === "first" && old.calls[0].items.length === 2, "옛 저장값의 sync(콜 하나)는 콜 A 로 옮긴다");
    ok(old.stagger === 1, "연집 간격이 없는 옛 저장값은 기본값 1초");
    ok(S.svsClean({cities: base, stagger: 0}).stagger === 0, "저장된 0 은 0 그대로 — 사용자가 고른 값이다");
    const two = S.svsClean({cities: base, stagger: 1, calls: [
      {cid: "B", land: T, stagger: 1, kind: "counter", vs: "r9", items: [{id: "c1", goal: T, delta: null}]},
      {cid: "B", land: T, stagger: 1, kind: "weird", items: [{id: "c2", goal: T, delta: null}]},
      {cid: "Z", land: "x", items: []}]});
    ok(two.calls.length === 2 && two.calls[0].cid === "B" && two.calls[1].cid === "A" && two.calls[1].kind === "first" && two.calls[0].vs === null,
       "콜 정리 — 겹친 이름표는 남는 앞 글자 · 모르는 종류는 first · 없는 상대 랠리는 vs 없음 · 꼴이 틀린 콜은 버림", JSON.stringify(plain(two.calls).map(c => c.cid + c.kind)));
    const w = S.svsClean({cities: base, wait: {ids: ["c2", "c2", "c3", "zz"], order: "manual"}});
    ok(w.wait && eq(plain(w.wait.ids), ["c2"]) && w.wait.order === "manual", "대기 콜 정리 — 우리 랠리 리더만 · 중복 없이");
    ok(S.svsClean({cities: base, wait: {ids: ["c3"]}}).wait === null && S.svsClean({cities: base, wait: "x"}).wait === null, "남는 리더가 없으면 대기 콜 없음");
    ok(!("wait" in plain(S.svsPlanOf(S.svsClean({cities: base, wait: {ids: ["c1"]}})))) && !("calls" in plain(S.svsPlanOf(old))),
       "내보내기(JSON)에는 콜 · 대기 콜이 안 실린다");
  }
}

// ── 11-2. 랠리 조 (엔진 · 2026-12-09) ──────────────────────────────────────
section("랠리 조 (엔진)");
{
  const T = 1700000000000;
  // 우리 넷(행군 30 · 32 · 34 · 36) + 리더 아님 하나 · 상대 둘(50 · 46)
  function gworld() {
    const st = S.svsNewState();
    const add = o => S.svsAddCity(st, o).id;
    const ids = {
      ace: add({x: 8, y: 5, side: "us", name: "Ace", march: 30}),
      bolt: add({x: 9, y: 5, side: "us", name: "Bolt", march: 32}),
      cyan: add({x: 10, y: 5, side: "us", name: "Cyan", march: 34}),
      dax: add({x: 11, y: 5, side: "us", name: "Dax", march: 36}),
      join: add({x: 3, y: 3, side: "us", name: "Join", lead: false}),
      rex: add({x: 12, y: 8, side: "en", name: "Rex", march: 50}),
      sly: add({x: 12, y: 9, side: "en", name: "Sly", march: 46}),
    };
    st.gap = 2; st.stagger = 1;
    return {st, ids};
  }
  ok(S.SVS_GROUP_MAX === 8 && eq(plain(S.svsNewState().groups), []), "새 상태의 조는 빈 목록 · 조는 여덟까지");
  {
    const {st, ids} = gworld();
    const g = S.svsGroupAdd(st, "1조");
    ok(g && /^g\d+$/.test(g.id) && g.name === "1조" && eq(plain(g.ids), []) && S.svsGroup(st, g.id) === g, "조를 만든다 — 이름 · 빈 명단");
    ok(S.svsGroupPut(st, g.id, ids.ace) && S.svsGroupPut(st, g.id, ids.bolt) && S.svsGroupPut(st, g.id, ids.cyan) &&
       eq(plain(g.ids), [ids.ace, ids.bolt, ids.cyan]), "넣은 순서가 착탄 순서 — Ace → Bolt → Cyan");
    ok(!S.svsGroupPut(st, g.id, ids.ace) && !S.svsGroupPut(st, g.id, ids.rex) && !S.svsGroupPut(st, g.id, ids.join) && !S.svsGroupPut(st, g.id, "c999") &&
       !S.svsGroupPut(st, "g999", ids.dax) && g.ids.length === 3, "이미 든 리더 · 상대 · 리더 아닌 도시 · 없는 도시 · 없는 조는 안 들어간다");
    ok(S.svsGroupMove(st, g.id, ids.cyan, -1) && eq(plain(g.ids), [ids.ace, ids.cyan, ids.bolt]) &&
       !S.svsGroupMove(st, g.id, ids.ace, -1) && !S.svsGroupMove(st, g.id, ids.bolt, 1) && S.svsGroupMove(st, g.id, ids.cyan, 1) &&
       eq(plain(g.ids), [ids.ace, ids.bolt, ids.cyan]), "↑↓ 로 순서를 바꾼다 — 맨 앞을 더 앞으로 · 맨 뒤를 더 뒤로는 안 된다");
    ok(S.svsGroupName(st, g.id, "  Alpha  ") && g.name === "Alpha" && !S.svsGroupName(st, "g999", "x"), "조 이름을 고친다");
    const g2 = S.svsGroupAdd(st, "2조");
    ok(S.svsGroupPut(st, g2.id, ids.ace) && S.svsGroupPut(st, g2.id, ids.dax) && g.ids.indexOf(ids.ace) >= 0, "한 리더가 여러 조에 들 수 있다");
    ok(S.svsGroupOut(st, g2.id, ids.dax) && eq(plain(g2.ids), [ids.ace]) && !S.svsGroupOut(st, g2.id, ids.dax), "조에서 뺀다");
    S.svsDelCity(st, ids.ace);
    ok(eq(plain(g.ids), [ids.bolt, ids.cyan]) && eq(plain(g2.ids), []), "도시를 지우면 모든 조에서 빠진다");
    S.svsUngroup(st, ids.bolt);
    ok(eq(plain(g.ids), [ids.cyan]), "svsUngroup — 리더 표시를 끄거나 편을 바꿀 때(화면이 부른다)");
    S.svsSetHold(st, ids.cyan);
    ok(eq(plain(g.ids), [ids.cyan]), "수성 표시는 조에서 빼지 않는다(전투 중의 상태다)");
    ok(S.svsGroupDel(st, g2.id) && st.groups.length === 1 && !S.svsGroupDel(st, g2.id), "조를 지운다");
    while (st.groups.length < 8) S.svsGroupAdd(st, "x");
    ok(S.svsGroupAdd(st, "nine") === null && st.groups.length === 8, "아홉째 조는 안 만들어진다");
  }
  // 조로 콜 — 지금 콜 · 고른 목록은 건드리지 않는다 · 착탄 순서 = 조의 순서
  {
    const {st, ids} = gworld();
    const g1 = S.svsGroupAdd(st, "1조"), g2 = S.svsGroupAdd(st, "2조");
    [ids.ace, ids.bolt, ids.cyan].forEach(id => S.svsGroupPut(st, g1.id, id));
    [ids.ace, ids.dax].forEach(id => S.svsGroupPut(st, g2.id, id));
    st.pick = [ids.dax];   // 리더 고르기에 만들던 목록
    const res = S.svsGroupCall(st, g1.id, "now", T);
    const cl = res.cl;
    ok(cl && cl.cid === "A" && cl.kind === "now" && cl.grp === g1.id && res.out.length === 0, "조로 지금 콜 — 콜 A · 조 id 가 붙는다");
    ok(eq(plain(cl.items.map(it => it.id)), [ids.ace, ids.bolt, ids.cyan]), "착탄 순서는 조의 순서 그대로(행군 순이면 Cyan 이 먼저다)",
       JSON.stringify(plain(cl.items.map(it => it.id))));
    ok(eq(plain(cl.items.map(it => (it.goal - cl.land) / 1000)), [0, 1, 2]), "연집 간격 1초씩 — 0 · 1 · 2");
    ok(cl.land === S.svsFirstLand(T, [30, 32, 34], st.leadIn, 1), "첫 도착 = 준비 시간을 둔 「지금」 값(조의 순서로 계산)");
    ok(eq(plain(st.pick), [ids.dax]) && st.order === "march", "리더 고르기에 만들던 목록과 순서는 그대로 남는다");
    // 다른 콜에 든 리더는 빼고 건다 — 경고용 out
    const f = S.svsGroupFree(st, g2.id, T);
    ok(eq(plain(f.ids), [ids.dax]) && eq(plain(f.out), [{id: ids.ace, why: "call", cid: "A"}]), "Ace 는 콜 A 에 묶였다 — 빼고 Dax 만", JSON.stringify(plain(f)));
    // 카운터 — 상대 Rex(0초 · 350) · Sly(1초 · 347) 연집 맨 뒤 Rex + 2초
    const rex = S.svsTrigger(st, {city: ids.rex}, T);
    const sly = S.svsTrigger(st, {city: ids.sly}, T + sec(1));
    const r2 = S.svsGroupCall(st, g2.id, "counter", T + sec(1), sly.id);
    ok(r2.cl && r2.cl.cid === "B" && r2.cl.kind === "counter" && r2.cl.vs === rex.id && r2.cl.land === T + sec(352) && r2.cl.grp === g2.id,
       "조로 카운터 — Sly 를 눌러도 연집 맨 뒤 Rex + 2초 = 352", r2.cl && (r2.cl.land - T) / 1000);
    ok(eq(plain(r2.cl.items.map(it => it.id)), [ids.dax]) && r2.out.length === 1 && r2.out[0].id === ids.ace, "빼고 건 리더를 돌려준다(화면이 경고한다)");
    // 조원이 다 묶였으면 못 건다
    const r3 = S.svsGroupCall(st, g2.id, "now", T + sec(2));
    ok(r3.cl === null && r3.ids.length === 0 && st.calls.length === 2, "쓸 리더가 없으면 콜을 안 건다");
    // 콜이 끝나도 조는 남는다
    ok(S.svsCallDrop(st, "A") && st.groups.length === 2 && eq(plain(g1.ids), [ids.ace, ids.bolt, ids.cyan]), "콜을 끝내도 조는 그대로");
    ok(eq(plain(S.svsGroupFree(st, g1.id, T + sec(2)).ids), [ids.ace, ids.bolt, ids.cyan]), "콜이 끝나면 조원이 다시 비어 있다");
    // 수성 · 다른 랠리 중
    S.svsSetHold(st, ids.bolt);
    S.svsTrigger(st, {city: ids.cyan}, T + sec(2));
    const f2 = S.svsGroupFree(st, g1.id, T + sec(3));
    ok(eq(plain(f2.ids), [ids.ace]) && eq(plain(f2.out.map(o => o.why)), ["hold", "busy"]), "수성 중 · 랠리 중인 조원도 빼고 이유를 단다", JSON.stringify(plain(f2.out)));
    ok(S.svsGroupCall(st, "g999", "now", T).cl === null, "없는 조는 아무 일도 안 한다");
  }
  // 막힘 — 누가 3초 안에 열어야 하면 콜을 안 걸고 그 첫 도착을 돌려준다(화면이 「가장 이른 시각」을 낸다)
  {
    const {st, ids} = gworld();
    const g = S.svsGroupAdd(st, "1조");
    [ids.ace, ids.bolt].forEach(id => S.svsGroupPut(st, g.id, id));
    const q = S.svsTrigger(st, {side: "en", name: "Q", march: 10}, T - sec(290));   // 도착 T+20 → 카운터 T+22
    st.pick = [ids.cyan];
    const res = S.svsGroupCall(st, g.id, "counter", T, q.id);
    ok(res.cl === null && res.land === T + sec(22) && res.vs === q.id && eq(plain(res.ids), [ids.ace, ids.bolt]) && st.calls.length === 0,
       "막히면 콜 없음 · 겨눈 첫 도착과 상대를 돌려준다", JSON.stringify([res.land && (res.land - T) / 1000, res.vs]));
    ok(eq(plain(st.pick), [ids.cyan]) && st.order === "march", "막혀도 고른 목록은 그대로");
  }
  // 대기 콜로 — 상대가 걸면 그 조가 카운터 콜로 선다
  {
    const {st, ids} = gworld();
    const g = S.svsGroupAdd(st, "1조");
    [ids.cyan, ids.ace].forEach(id => S.svsGroupPut(st, g.id, id));
    const w = S.svsGroupWait(st, g.id, T);
    ok(w.wait && eq(plain(st.wait), {ids: [ids.cyan, ids.ace], order: "manual", grp: g.id}), "조를 대기 콜로 — 조의 순서(manual) · 조 id", JSON.stringify(plain(st.wait)));
    const rex = S.svsTrigger(st, {city: ids.rex}, T + sec(1));
    const cl = S.svsWaitFire(st, rex.id, T + sec(1));
    ok(cl && cl.grp === g.id && cl.kind === "counter" && eq(plain(cl.items.map(it => it.id)), [ids.cyan, ids.ace]) && st.wait === null,
       "상대가 걸자 조의 순서 그대로 카운터 콜이 섰다 · 조 id 가 콜로 옮겨 간다");
    const s2 = gworld().st;
    const g2 = S.svsGroupAdd(s2, "빈 조");
    ok(S.svsGroupWait(s2, g2.id, T).wait === null && s2.wait === null, "빈 조로는 대기 콜을 안 세운다");
    // 리더 고르기로 세운 대기 콜에는 조 id 가 없다
    const s3 = gworld();
    s3.st.pick = [s3.ids.ace];
    S.svsWaitSet(s3.st);
    const r3 = S.svsTrigger(s3.st, {city: s3.ids.rex}, T);
    const c3 = S.svsWaitFire(s3.st, r3.id, T);
    ok(c3 && !("grp" in c3), "조 없이 세운 대기 콜에서 선 콜에는 grp 가 없다");
  }
  // 저장값 정리 · 내보내기
  {
    const {st, ids} = gworld();
    const g = S.svsGroupAdd(st, "1조");
    [ids.bolt, ids.ace].forEach(id => S.svsGroupPut(st, g.id, id));
    const back = plain(S.svsClean(JSON.parse(JSON.stringify(st))));
    ok(eq(back.groups, plain(st.groups)), "저장 → 읽기 왕복에서 조가 그대로(순서까지)");
    const old = JSON.parse(JSON.stringify(st)); delete old.groups;
    ok(eq(plain(S.svsClean(old).groups), []), "조가 없는 옛 저장값은 빈 목록으로 읽는다");
    const plan = plain(S.svsPlanOf(st));
    ok(eq(plan.groups, [{id: g.id, name: "1조", ids: [ids.bolt, ids.ace]}]), "내보내기(JSON)에 조가 실린다");
    ok(eq(plain(S.svsClean(plan).groups), plan.groups), "붙여넣으면 같은 조가 된다");
    // 꼴이 틀린 값
    const cities = plain(st.cities);
    const dirty = S.svsClean({cities, groups: [
      {id: "g40", name: "A<b>", ids: [ids.ace, ids.rex, "c999", ids.ace, ids.join, 7, ids.bolt]},
      {id: "g40", name: "dup", ids: [ids.cyan]},
      {id: "x1", name: 5, ids: "c1"},
      null, "g", 42,
      {name: "B"}, {name: "C"}, {name: "D"}, {name: "E"}, {name: "F"}, {name: "G"}, {name: "H"},
    ]});
    ok(dirty.groups.length === 8, "조는 여덟까지만 읽는다", String(dirty.groups.length));
    ok(dirty.groups[0].id === "g40" && dirty.groups[0].name === "A<b>" && eq(plain(dirty.groups[0].ids), [ids.ace, ids.bolt]),
       "조원은 지도에 있는 우리 랠리 리더만 · 중복 없이(상대 · 없는 도시 · 리더 아님 · 숫자는 버린다)", JSON.stringify(plain(dirty.groups[0])));
    ok(dirty.groups[1].id !== "g40" && /^g\d+$/.test(dirty.groups[1].id) && dirty.groups[2].name === "" && eq(plain(dirty.groups[2].ids), []),
       "겹친 id · 꼴 틀린 id 는 새 id · 이름이 글자가 아니면 빈 이름");
    ok(new Set(dirty.groups.map(g => g.id)).size === 8 && dirty.seq >= 40, "조 id 는 겹치지 않고 seq 가 따라 올라간다");
    const nx = S.svsAddCity(dirty, {x: 13, y: 13, side: "us", name: "New"});
    ok(!dirty.groups.some(g => g.id === "g" + nx.id.slice(1)) && +nx.id.slice(1) > 40, "새 id 가 조 id 와 안 겹친다");
    ok(eq(plain(S.svsClean(plain(dirty))), plain(dirty)), "정리한 값을 다시 정리해도 같다");
    // 콜 · 대기 콜의 grp — 있는 조만
    const cg = S.svsClean({cities, groups: [{id: "g40", name: "A", ids: [ids.ace]}],
      calls: [{cid: "A", land: T, items: [{id: ids.ace, goal: T}], grp: "g40"}, {cid: "B", land: T, items: [{id: ids.bolt, goal: T}], grp: "g77"}],
      wait: {ids: [ids.cyan], grp: "g77"}});
    ok(cg.calls[0].grp === "g40" && !("grp" in cg.calls[1]) && !("grp" in cg.wait), "콜 · 대기 콜의 조 id 는 있는 조만 남긴다");
  }
}

// ── 12. 렌더 (최소 DOM 스텁) ────────────────────────────────────────────
section("상대 리더 → 카렐 조 (엔진)");
{
  const T = 1700000000000;
  function mworld() {
    const st = S.svsNewState();
    const add = o => S.svsAddCity(st, o).id;
    const ids = {
      ace: add({x: 8, y: 5, side: "us", name: "Ace", march: 30}),
      bolt: add({x: 9, y: 5, side: "us", name: "Bolt", march: 32}),
      dax: add({x: 11, y: 5, side: "us", name: "Dax", march: 36}),
      rex: add({x: 12, y: 8, side: "en", name: "Rex", march: 50}),
      vex: add({x: 12, y: 9, side: "en", name: "Vex", march: 46}),
      foe: add({x: 12, y: 10, side: "en", name: "Foe", lead: false}),
    };
    st.gap = 2; st.stagger = 1;
    const g1 = S.svsGroupAdd(st, "1조"), g2 = S.svsGroupAdd(st, "2조");
    S.svsGroupPut(st, g1.id, ids.ace); S.svsGroupPut(st, g1.id, ids.bolt); S.svsGroupPut(st, g2.id, ids.dax);
    return {st, ids, g1: g1.id, g2: g2.id};
  }
  {
    const {st, ids, g1, g2} = mworld();
    ok(S.svsCity(st, ids.rex).grp === null && S.svsCity(st, ids.ace).grp === null, "새 도시는 이어 둔 조가 없다(grp null)");
    ok(S.svsSetEnemyGroup(st, ids.rex, g1) && S.svsEnemyGroup(st, ids.rex) === g1, "상대 랠리 리더에 조를 잇는다");
    ok(S.svsSetEnemyGroup(st, ids.vex, g1) && eq(S.svsGroupFoes(st, g1).map(c => c.name), ["Rex", "Vex"]), "한 조를 여러 상대에 이어도 된다");
    ok(S.svsSetEnemyGroup(st, ids.vex, g2) && S.svsEnemyGroup(st, ids.vex) === g2 && eq(S.svsGroupFoes(st, g1).map(c => c.name), ["Rex"]), "다른 조로 바꾼다");
    ok(!S.svsSetEnemyGroup(st, ids.ace, g1) && !S.svsSetEnemyGroup(st, ids.foe, g1) && !S.svsSetEnemyGroup(st, ids.rex, "g999") && !S.svsSetEnemyGroup(st, "c999", g1) &&
       S.svsEnemyGroup(st, ids.rex) === g1, "우리 도시 · 리더 아닌 상대 · 없는 조 · 없는 도시는 안 받는다(그대로 둔다)");
    ok(S.svsSetEnemyGroup(st, ids.rex, "") && S.svsEnemyGroup(st, ids.rex) === null && S.svsSetEnemyGroup(st, ids.rex, g1), "빈 값이면 푼다");
    S.svsCity(st, ids.foe).grp = g1;
    ok(S.svsEnemyGroup(st, ids.foe) === null, "리더 표시가 없는 상대는 값이 남아 있어도 잇지 않은 것으로 읽는다");
    // 저장 · 내보내기
    const plan = S.svsPlanOf(st);
    ok(plan.cities.filter(c => c.name === "Rex")[0].grp === g1 && plan.cities.filter(c => c.name === "Ace")[0].grp === null, "내보내기(JSON)에 이어 둔 조가 실린다");
    const back = S.svsClean(JSON.parse(JSON.stringify(plan)));
    ok(S.svsEnemyGroup(back, ids.rex) === g1 && S.svsEnemyGroup(back, ids.vex) === g2 && S.svsCity(back, ids.foe).grp === null, "붙여넣기 · 새로 고침으로 되살아난다(리더 아닌 상대의 값은 버린다)");
    const old = JSON.parse(JSON.stringify(plan)); old.cities.forEach(c => { delete c.grp; });
    const o2 = S.svsClean(old);
    ok(o2.cities.length === 6 && o2.cities.every(c => c.grp === null) && o2.groups.length === 2, "옛 저장값(필드 없음)은 전부 「없음」으로 읽는다");
    const bad = JSON.parse(JSON.stringify(plan));
    bad.cities.forEach(c => { if (c.name === "Rex") c.grp = "g999"; if (c.name === "Ace") c.grp = g1; if (c.name === "Vex") c.grp = 5; });
    const b2 = S.svsClean(bad);
    ok(S.svsCity(b2, ids.rex).grp === null && S.svsCity(b2, ids.ace).grp === null && S.svsCity(b2, ids.vex).grp === null, "없는 조 · 우리 도시에 붙은 값 · 꼴이 틀린 값은 버린다");
    // 조를 지우면 풀린다
    ok(S.svsGroupDel(st, g2) && S.svsCity(st, ids.vex).grp === null && S.svsEnemyGroup(st, ids.rex) === g1, "조를 지우면 그 조에 이어 둔 상대는 「없음」");
  }
  {
    // 이미 이 연집을 받는 그 조의 콜 · 콜의 auto 저장
    const {st, ids, g1} = mworld();
    S.svsSetEnemyGroup(st, ids.rex, g1);
    const r = S.svsTrigger(st, {city: ids.rex}, T);
    ok(S.svsGroupAims(st, g1, r.id) === null, "아직 콜이 없으면 null");
    const res = S.svsGroupCall(st, g1, "counter", T, r.id);
    res.cl.auto = r.id;
    ok(S.svsGroupAims(st, g1, r.id) === res.cl, "그 조가 이 연집 맨 뒤를 받는 카운터 콜이 있으면 그 콜");
    const v = S.svsTrigger(st, {city: ids.vex}, T + sec(5));   // Vex(46초) 는 Rex(50초) 보다 1초 늦게 닿는다 → 같은 연집의 새 맨 뒤
    ok(eq(S.svsRekeyAll(st), ["A"]) && res.cl.vs === v.id && S.svsGroupAims(st, g1, r.id) === res.cl && S.svsGroupAims(st, g1, v.id) === res.cl,
       "상대가 연집에 더 걸면 아직 안 연 그 콜은 새 맨 뒤로 옮겨 가고, 여전히 그 연집을 받는 콜로 읽힌다");
    // 콜 A 의 첫 도착(= Vex +2) 보다 늦게 닿는 상대는 옮기지 않는다 — 이 콜이 받은 뒤에 오는 것이다
    const landA = res.cl.land;
    const adhoc = S.svsTrigger(st, {side: "en", name: "Late", march: "50"}, T + sec(4));   // 도착 = Rex +4 > 콜 A 첫 도착(Vex+2 = Rex+3)
    ok(eq(S.svsRekeyAll(st), []) && res.cl.vs === v.id && res.cl.land === landA && S.svsWaveLast(st, r.id) === adhoc.id,
       "우리 첫 도착보다 늦게 닿는 상대는 같은 연집(상대끼리 이어짐)이어도 콜을 옮기지 않는다");
    const adhoc2 = S.svsTrigger(st, {side: "en", name: "Tie", march: "50"}, T + sec(3));     // 도착 = Rex +3 = 콜 A 첫 도착 — 같은 순간은 상대가 먼저
    ok(eq(S.svsRekeyAll(st), ["A"]) && res.cl.vs === adhoc.id && res.cl.land === S.svsCounterLand(st, adhoc),
       "같은 순간에 닿는 상대(Tie)는 먼저 닿는 것으로 보고 옮긴다 — 옮긴 뒤에는 Late 도 우리보다 먼저라 그 뒤까지 이어 옮긴다");
    const back = S.svsClean(JSON.parse(JSON.stringify(st)));
    ok(back.calls[0].auto === r.id && back.calls[0].grp === g1, "콜의 auto(저절로 건 상대 랠리) 가 저장값에 남는다");
    const bad = JSON.parse(JSON.stringify(st)); bad.calls[0].auto = "x<b>";
    ok(S.svsClean(bad).calls[0].auto === undefined, "꼴이 틀린 auto 는 버린다");
  }
  {
    // 부딪힘 — 도착 구간이 겹치는 콜 · 받는 상대보다 다른 상대가 먼저 닿음
    const {st, ids, g1, g2} = mworld();
    const r = S.svsTrigger(st, {city: ids.rex}, T);
    const a = S.svsGroupCall(st, g1, "counter", T, r.id).cl;          // Ace · Bolt — Rex 도착 +2 · +3
    ok(eq(plain(S.svsCallClash(st, a)), {overlap: [], order: []}), "혼자면 부딪힘 없음");
    const b = S.svsGroupCall(st, g2, "counter", T, r.id).cl;          // Dax — 같은 자리(+2)
    ok(eq(plain(S.svsCallClash(st, b)), {overlap: ["A"], order: []}) && eq(plain(S.svsCallClash(st, a)).overlap, ["B"]), "같은 상대를 받는 두 조 — 도착 구간이 겹친다");
    S.svsCallNudge(st, 5, b.cid);
    ok(S.svsCallClash(st, b).overlap.length === 0, "한쪽을 밀어 비키면 겹침이 사라진다");
    // 받는 상대 도착과 우리 첫 도착 사이에 다른 상대가 닿으면 순서가 바뀐다 — 콜이 이미 열려 못 옮겨진 경우
    const st2 = mworld(); const s2 = st2.st;
    const r2 = S.svsTrigger(s2, {city: st2.ids.rex}, T);
    const c2 = S.svsGroupCall(s2, st2.g1, "counter", T, r2.id).cl;
    const late = S.svsTrigger(s2, {city: st2.ids.vex}, T + sec(4.5));   // Vex 도착 = Rex +0.5초 — 우리 첫 도착(+2) 전
    ok(eq(plain(S.svsCallClash(s2, c2)).order, [late.id]), "받는 상대 도착과 우리 도착 사이에 다른 상대가 닿으면 order 에 그 랠리");
  }
}

section("렌더 — 탭 · 배치");
const NOW = 1700000000000;
function fakeStore(init) {
  const m = new Map(Object.entries(init || {}));
  return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _m: m};
}
/** 스텁을 띄우고 시계를 고정한다. clock.t 를 바꾸면 화면의 "지금" 이 바뀐다. */
function open(lang, globals) {
  const a = boot(lang, globals || {});
  const clock = {t: NOW};
  a.js("svsNow=function(){return __clock.t;}");
  return {a, clock, set(t) { clock.t = t; a.js("__clock.t=" + t); }};
}
function openAt(lang, globals) {
  const g = Object.assign({__clock: {t: NOW}}, globals || {});
  const a = boot(lang, g);
  a.js("svsNow=function(){return __clock.t;}");
  // 버튼 흉내 — data-* 속성만 읽는다. a.js(`svsLiveClick(__B({act:"trig",id:"c4"}))`)
  a.js("var __B=function(o){return {getAttribute:function(k){var v=o[String(k).replace(/^data-/,'')];return v===undefined?null:String(v);}};};");
  return {a, at(t) { a.js("__clock.t=" + t); return this; }};
}
const strip = h => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
function seed(a) {
  a.js(`(function(){
    svsAddCity(SVS,{x:8,y:5,side:"us",name:"Novasong",tag:"ICE",march:44});
    svsAddCity(SVS,{x:6,y:4,side:"us",name:"Polarborn",tag:"ICE",march:60});
    svsAddCity(SVS,{x:12,y:8,side:"en",name:"Rimemark",tag:"WLF",march:50});
    svsAddCity(SVS,{x:14,y:9,side:"en",name:"Hailborn"});   // 3줄 — 칸별 표 밖이라 추정. 속도 버프 55% 에서 44초
    SVS.buff=55;
    svsAddCity(SVS,{x:3,y:3,side:"us",name:"Joiner",lead:false});
  })()`);
}
const PIECES = ["svMap", "svSel", "svTrig", "svLive", "svFree", "svNx", "svFs", "svMx", "svRoster", "svPetAll", "svOut", "svTerms", "svBasis", "svMuteBox", "svGrps"];
const screen = a => PIECES.map(id => a.el(id).innerHTML).join("\n");
const shown = (a, id) => a.el(id).hidden === false;

{
  const {a} = openAt("ko");
  a.tab("svs");
  ok(a.el("tab-svs").hidden === false && a.el("tab-comp").hidden === true && a.el("tab-gear").hidden === true, "SvS 탭을 열면 나머지 둘이 감춰진다");
  ok(a.el("tabSvs").classList.contains("on") && a.js("GEAR_TAB") === "svs", "탭 버튼 표시 · GEAR_TAB = svs");
  ok(a.js("SVS_TAB") === "setup" && shown(a, "svPSetup") && !shown(a, "svPFight") && !shown(a, "svPSet"), "진행 중인 것이 없으면 「배치」 탭으로 연다");
  // 빈 지도
  const map0 = a.el("svMap").innerHTML;
  ok(map0.startsWith("<svg ") && map0.endsWith("</svg>"), "지도는 SVG 하나");
  ok((map0.match(/class="svcell/g) || []).length === 288 && (map0.match(/ data-c="\d+,\d+"/g) || []).length === 288, "칸 288개 — 전부 누를 수 있다");
  ok((map0.match(/class="svtur"/g) || []).length === 4 && />캐슬</.test(map0) && !/NaN|undefined|Infinity/.test(map0), "캐슬 · 포탑 넷 · 좌표에 NaN 없음");
  ok(/빈 칸.*누르면/.test(strip(a.el("svSel").innerHTML)), "아무것도 안 골랐으면 안내가 뜬다");
  ok(/아직 놓은 도시가 없습니다/.test(a.el("svRoster").innerHTML), "명단이 비었다고 말한다");
  ok(/진행 중인 랠리가 없습니다/.test(a.el("svLive").innerHTML) && /data-k="empty"/.test(a.el("svLive").innerHTML), "타임라인이 비었다고 말한다");
  ok(/data-act="pets"/.test(a.el("svPetAll").innerHTML) && !/data-act="pets"/.test(a.el("svBasis").innerHTML), "🐾 전체 버튼은 명단 머리에 · 기준 문구는 설정 탭에");
  ok(/data-act="mute"/.test(a.el("svMuteBox").innerHTML), "소리 버튼은 머리에 늘 있다");
  // 설정 탭 — 한계 · 낱말 · 기준
  {
    const out = strip(a.el("svOut").innerHTML);
    const cav = plain(a.js("SVS_CAVEATS"));
    const missing = cav.filter(w => !out.includes(strip(w).slice(0, 24)));
    ok(missing.length === 0 && !/<details/.test(a.el("svOut").innerHTML), "한계가 설정 탭에 접히지 않고 전부 있다", missing.length + "건 누락");
    ok(/도착 = 집결 시작 \+ 집결 5분 \+ 행군 시간/.test(out), "계산식이 적혀 있다");
    ok(/data-k="terms"/.test(a.el("svTerms").innerHTML) && /역역카운터/.test(a.el("svTerms").innerHTML) && /대기 콜/.test(a.el("svTerms").innerHTML),
       "낱말 — 연집 · 카운터 · 역카운터 · 역역카운터 · 콜 · 대기 콜");
    ok(/data-k="basis"/.test(a.el("svBasis").innerHTML) && /data-k="petrule"/.test(a.el("svBasis").innerHTML), "행군 기준 · 펫 규칙");
  }
  a.js('svsSetTab("set")');
  ok(shown(a, "svPSet") && !shown(a, "svPSetup") && !shown(a, "svPFight"), "⚙ 설정 탭");
  a.js('svsSetTab("fight");svsDraw()');
  ok(shown(a, "svPFight") && a.el("svMap").classList.contains("live") && a.el("tab-svs").classList.contains("svfight"), "⚔ 전투 탭 — 지도는 전투 모드");
  ok(/data-act="adhoc"/.test(a.el("svTrig").innerHTML) && /지도에 상대 랠리 리더가 없습니다/.test(a.el("svTrig").innerHTML), "트리거 줄 — 상대 리더가 없다고 말하고 즉석 버튼은 있다");
  ok(/다음 할 일/.test(strip(a.el("svNx").innerHTML)) && !/data-act="sdone"/.test(a.el("svNx").innerHTML), "다음 할 일 — 할 일이 없으면 그렇다고 말한다");
  ok(a.el("svFs").hidden === true && a.el("svFs").innerHTML === "", "전체화면은 닫혀 있다");
  a.js('svsSetTab("setup");svsDraw()');

  // 폼으로 놓는다 · 이스케이프
  a.js("svsMapTap(null,[8,5])");
  ok(/class="svcell sel" data-c="8,5"/.test(a.el("svMap").innerHTML) && /캐슬까지 표 36초/.test(strip(a.el("svSel").innerHTML)), "빈 칸을 고르면 칸별 표 행군이 나온다");
  a.js('SVS_FORM.side="en";SVS_FORM.name="Frost<b>";SVS_FORM.tag="RVN";SVS_FORM.march="52";svsAddHere()');
  ok(a.js("SVS.cities.length") === 1 && /Frost&lt;b&gt;/.test(a.el("svSel").innerHTML) && !/Frost<b>/.test(screen(a)), "「여기에 놓기」 · 이름의 꺾쇠는 글자로");
  a.js('svsDelCity(SVS,SVS.cities[0].id);SVS_SEL=null;svsDraw()');

  seed(a);
  a.js("svsDraw()");
  // 리더 명단 — 칸 · 🐾 · 행군 · 🛡 를 한 표에
  {
    const ros = a.el("svRoster").innerHTML;
    ok(ros.startsWith('<div class="xscroll"><table class="svtb svldr">'), "리더 명단은 한 표(.svldr) · .xscroll 안");
    const names = [...ros.matchAll(/<b>(?:★ )?([A-Za-z]+)<\/b>/g)].map(m => m[1]);
    ok(eq(names, ["Novasong", "Polarborn", "Joiner", "Hailborn", "Rimemark"]), "명단 순서: 우리 → 상대 · 리더 먼저 · 행군 짧은 순", names.join(","));
    ok((ros.match(/data-cell="c\d+"/g) || []).length === 5 && (ros.match(/data-m="c\d+"/g) || []).length === 5, "도시마다 칸 고르기 · 실측 입력칸");
    ok((ros.match(/data-act="cpet"/g) || []).length >= 2 && (ros.match(/data-act="hold"/g) || []).length === 2, "🐾 리더마다 · 🛡 는 우리 랠리 리더(둘)에만");
    ok(/data-act="rsel"/.test(ros), "이름을 누르면 지도에서 고른다");
  }
  // 수성 — 명단의 🛡
  const nova = a.js('SVS.cities.filter(function(c){return c.name==="Novasong";})[0].id');
  a.js(`svsSetHold(SVS,"${nova}");svsCommit()`);
  ok(/<tr class="hold">/.test(a.el("svRoster").innerHTML) && /data-k="holdnote"/.test(a.el("svRoster").innerHTML) &&
     new RegExp('data-act="hold" data-id="' + nova + '" aria-pressed="true"').test(a.el("svRoster").innerHTML), "🛡 를 켜면 그 줄이 수성으로 표시되고 안내가 붙는다");
  ok(/class="svcity us lead hold/.test(a.el("svMap").innerHTML), "지도의 핀에도 수성 표시");
  a.js("svsSetHold(SVS,null);svsCommit()");
  ok(!/<tr class="hold">/.test(a.el("svRoster").innerHTML), "다시 누르면 푼다");
  // 카운터 가능 표는 배치 탭의 접기 안
  ok(/<div class="xscroll"><table class="svmx">/.test(a.el("svMx").innerHTML), "카운터 가능 표가 그려진다(접기 안)");
}

// ── 12-1. 전투 — 상대 3 → 우리 카운터 → 상대 역카운터 → 우리 역역카운터 ───────────────
section("전투 화면 — 타임라인 · 다음 할 일 · 전체화면");
{
  const {a, at} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[10,5,"us","Cyan",34],[12,8,"en","Rex",50],[12,9,"en","Sly",46],[12,10,"en","Tor",40]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=1;svsSetTab("fight");svsDraw();
  })()`);
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const rid = n => a.js(`(SVS.rallies.filter(function(r){return r.name==="${n}";})[0]||{}).id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  const L = () => a.el("svLive").innerHTML, NX = () => a.el("svNx").innerHTML;
  {
    const tg = a.el("svTrig").innerHTML;
    ok((tg.match(/data-act="trig"/g) || []).length === 3 && /Rex/.test(tg) && /Sly/.test(tg) && /Tor/.test(tg) && !/Ace/.test(tg), "트리거 줄에는 상대 리더만");
  }
  // ① 상대 Rex(0초) · Sly(1초) — 한 연집
  click({act: "trig", id: id("Rex")});
  at(NOW + sec(1)); click({act: "trig", id: id("Sly")});
  {
    const live = L(), t = strip(live);
    ok(a.js("SVS.rallies.length") === 2 && /상대 연집 2/.test(t) && /data-k="nocover"/.test(live), "상대 둘이 한 묶음 「상대 연집 2」 · 받는 우리 랠리 없음", t.slice(0, 160));
    ok(t.indexOf("Sly") < t.indexOf("Rex"), "도착이 이른 Sly 가 위");
    ok(new RegExp('data-act="trig" data-id="' + id("Rex") + '" data-bz="[^"]+" data-busy="1" disabled').test(a.el("svTrig").innerHTML), "랠리 중인 상대 버튼은 잠긴다");
    ok(/맨 뒤\(Rex [0-9:]+\) 다음 카운터/.test(t), "맨 끝 자리: 「맨 뒤(Rex) 다음 카운터 · 새 콜」", (t.match(/＋ 맨 뒤[^＋]*/) || [""])[0].slice(0, 60));
    ok(/data-act="compose"/.test(live), "「＋ 리더 고르기」");
    ok(a.el("tabSvs") && a.js("(svEl('svTabN')||{}).textContent") !== undefined, "(탭 배지 노드)");
  }
  // 고르지 않고 카운터 콜 → 안내
  click({act: "ccall", r: rid("Sly")});
  ok(a.js("SVS.calls.length") === 0 && /data-k="nopick"/.test(L()) && a.js("SVS_COMPOSE") === true, "리더를 안 고르고 카운터 콜을 누르면 고르라고 한다");
  // ② Ace · Bolt 를 골라 Sly 를 누른다 → 연집 맨 뒤(Rex) 를 받는 콜 A
  click({act: "pick", id: id("Ace")}); click({act: "pick", id: id("Bolt")});
  ok((L().match(/class="chip svpk on"/g) || []).length === 2 && /<ol class="svpo">/.test(L()), "고른 리더 칩 · 착탄 순서 목록");
  ok(new RegExp('data-act="ccall" data-r="' + rid("Rex") + '">📣 Rex 다음 카운터 콜 \\(\\+2초\\)').test(L()), "맨 끝 자리의 카운터 콜 버튼은 맨 뒤 상대(Rex)를 겨눈다");
  click({act: "ccall", r: rid("Sly")});
  {
    const cl = a.js("JSON.stringify(SVS.calls[0])"), c = JSON.parse(cl);
    ok(c.cid === "A" && c.kind === "counter" && c.vs === rid("Rex") && c.land === NOW + sec(352), "Sly 에서 눌러도 연집 맨 뒤 Rex + 2초 = 352 를 겨눈다", cl.slice(0, 120));
    const live = L(), t = strip(live);
    ok(/<div class="grp us live" data-g="c:A"/.test(live) && /<span class="cid">A<\/span><b>카운터<\/b>/.test(live), "우리 묶음: 콜 A · 「카운터」 · 지금 열 콜이라 강조");
    ok(/data-k="cover">콜 A 가 받음 · Rex \+2\.0초/.test(live), "상대 묶음에 「콜 A 가 받음」");
    ok(/<div class="lnk">↓ <b>카운터 \+2\.0초 · 콜 A<\/b><\/div>/.test(live), "묶음 사이 「↓ 카운터 +2.0초 · 콜 A」", (live.match(/<div class="lnk">[\s\S]*?<\/div>/) || [""])[0]);
    ok(/data-k="opened">0\/2 열었음/.test(live), "콜 묶음의 「0/2 열었음」");
    ok(t.indexOf("Bolt") < t.indexOf("Ace"), "행군이 긴 Bolt 가 먼저 도착");
    // 다음 할 일 — Bolt · 집결 20초
    const nx = NX();
    ok(/<span class="cid dk">A<\/span>→ Rex \+2\.0초 · 1\/2/.test(nx) && /<div class="who">Bolt/.test(nx), "다음 할 일: 콜 A · 받는 상대 · Bolt", strip(nx).slice(0, 100));
    ok(/data-cc="A:[^"]+" data-cp="soon" data-cd="cc:A:[^"]+">0:19</.test(nx), "큰 카운트다운 — 집결까지 19초(곧)", (nx.match(/data-cp="\w+"[^>]*>[^<]*/) || [""])[0]);
    ok(/data-act="sdone" data-cid="A"/.test(nx) && /data-act="fs"/.test(nx), "열었음 · ⛶ 전체화면");
    ok(/<div class="c" data-call="A">/.test(nx) && /data-act="cnudge" data-cid="A" data-v="-1"/.test(nx) && /data-act="chat" data-cid="A"/.test(nx) && /data-act="callend" data-cid="A"/.test(nx),
       "콜마다 ±1초 · 채팅 · 끝 (넓은 화면 카드)");
    ok(/Ace[\s\S]*콜 A/.test(strip(a.el("svFree").innerHTML)), "우리 리더 목록에 「콜 A」");
  }
  // ③ 상대가 연집에 Tor 를 더 건다 (12초 · 도착 352) → 콜 A 가 새 맨 뒤 + 2초(354)로 옮겨 간다
  at(NOW + sec(12)); click({act: "trig", id: id("Tor")});
  {
    ok(a.js("SVS.calls[0].land") === NOW + sec(354) && a.js("SVS.calls[0].vs") === rid("Tor"), "아무도 안 연 카운터 콜은 새 맨 뒤(Tor) + 2초로 옮긴다");
    ok(/data-k="flash">콜 A 을\(를\) 이 연집의 새 맨 뒤\(<b>Tor<\/b>\) 다음으로 옮겼습니다/.test(L()), "옮겼다고 타임라인 머리에 적는다", (L().match(/data-k="flash">[^<]*/) || [""])[0]);
    ok(/상대 연집 3/.test(strip(L())), "상대 연집 3");
  }
  // ④ Bolt 22초 · Ace 25초에 연다
  at(NOW + sec(22));
  a.js("svsTick();svsDraw()");
  ok(/data-cp="open"/.test(NX()) && /<div class="who">Bolt/.test(NX()), "집결 시각 — 다음 할 일이 「지금」 단계", (NX().match(/data-cp="\w+"/) || [""])[0]);
  click({act: "sdone", cid: "A", id: id("Bolt")});
  at(NOW + sec(25)); click({act: "sdone", cid: "A", id: id("Ace")});
  ok(a.js("SVS.rallies.length") === 5 && /data-k="opened">2\/2 열었음/.test(L()) && /열 리더 없음/.test(strip(NX())), "둘 다 열면 2/2 · 다음 할 일은 비었다");
  // ⑤ 다음 콜을 대기 콜로 세운다 (Cyan) → 상대가 즉석 Vex(40초 행군) 를 26초에 걸면 바로 콜 B
  click({act: "compose"}); click({act: "pick", id: id("Cyan")});
  ok(/data-act="pick" data-id="[^"]+" aria-pressed="false" disabled>[^<]*Bolt/.test(L()) || new RegExp('data-act="pick" data-id="' + id("Bolt") + '" aria-pressed="false" disabled').test(L()),
     "콜 A 에 묶인 Bolt 는 고를 수 없다");
  click({act: "waitset"});
  ok(a.js("SVS.wait && SVS.wait.ids.length") === 1 && /data-k="wait">⏸ 대기 콜: <b>Cyan<\/b>/.test(L()), "대기 콜: Cyan");
  at(NOW + sec(26));
  a.js('svEl("svAdName").value="Vex";svEl("svAdM").value="40";svsAdhoc()');
  {
    const c = JSON.parse(a.js("JSON.stringify(SVS.calls[1]||null)"));
    ok(c && c.cid === "B" && c.vs === rid("Vex") && c.land === NOW + sec(368) && a.js("SVS.wait") === null, "상대가 걸자 대기 콜이 콜 B 로 섰다 — Vex 366 + 2초");
    ok(/data-k="flash">⏸ 대기 콜이 <b>콜 B<\/b> 로 섰습니다 — → Vex \+2\.0초/.test(L()), "섰다고 적는다");
    const live = L(), t = strip(live);
    const titles = [...live.matchAll(/<div class="grp (en|us)[^"]*"[\s\S]*?<b>([^<]+)<\/b>/g)].map(m => m[1] + ":" + m[2]);
    ok(eq(titles, ["en:상대 연집 3", "us:카운터", "en:상대 역카운터", "us:역역카운터"]), "타임라인: 상대 연집 3 → 카운터(A) → 상대 역카운터 → 역역카운터(B)", titles.join(" | "));
    const links = [...live.matchAll(/<div class="lnk">↓ <b>([^<]+)<\/b>/g)].map(m => m[1]);
    ok(eq(links, ["카운터 +2.0초 · 콜 A", "역카운터 +11.0초", "역역카운터 +2.0초 · 콜 B"]), "묶음 사이 줄", links.join(" | "));
    ok(/data-k="cover">콜 B 가 받음 · Vex \+2\.0초/.test(live), "Vex 묶음에 「콜 B 가 받음」");
    ok(/data-k="gaps">/.test(live), "합계 줄");
    const nx = NX();
    ok(/<span class="cid dk">B<\/span>→ Vex \+2\.0초/.test(nx) && /<div class="who">Cyan/.test(nx) && (nx.match(/data-call="[AB]"/g) || []).length === 2, "다음 할 일: 콜 B 의 Cyan · 콜 둘이 다 보인다");
  }
  // ⑥ 채팅용 문장 — 받는 상대 랠리 이름
  {
    const txt = a.js('svsChatText(svsNow(),"B")');
    ok(/^📣 콜 B · 카운터 콜 → Vex \(상대 도착 [0-9:]+ UTC · \+2\.0초\)/.test(txt) && /1\. Cyan — 집결 /.test(txt), "채팅: 콜 B → Vex · Cyan 의 집결 시각", txt.split("\n")[0]);
    click({act: "chat", cid: "B"});
    ok(/<textarea class="svchat"/.test(L()) && a.js("SVS_CHAT.cid") === "B", "채팅 문장은 그 콜 묶음 안에 보인다");
  }
  // ⑦ 전체화면
  click({act: "fs", cid: ""});
  {
    const fs = a.el("svFs").innerHTML;
    ok(a.el("svFs").hidden === false && /<div class="hero">/.test(fs) && /<div class="who">Cyan/.test(fs) && /data-act="sdone" data-cid="B"/.test(fs), "전체화면: 다음 리더 · 큰 숫자 · 열었음");
    ok(/data-act="fscall" data-cid="A"/.test(fs) && /data-act="fscall" data-cid="B" class="on"/.test(fs), "콜 바꾸기 버튼 A · B (B 가 켜짐)");
  }
  click({act: "fscall", cid: "A"});
  ok(/콜 A — 모두 열었습니다 ✓/.test(a.el("svFs").innerHTML), "콜 A 로 바꾸면 「모두 열었습니다」");
  click({act: "fsx"});
  ok(a.el("svFs").hidden === true && a.js("SVS_FS") === null, "닫기");
  // ⑧ 콜 밀기 · 끝
  click({act: "cnudge", cid: "B", v: 1});
  ok(a.js("SVS.calls[1].land") === NOW + sec(369), "콜 B +1초");
  click({act: "callend", cid: "B"});
  ok(a.js("SVS.calls.length") === 1 && !/data-g="c:B"/.test(L()), "콜 B 끝내기");
  // ⑨ 묶음 ⋯ — 보정 · 취소
  click({act: "gx", g: "e:" + rid("Sly")});
  ok(new RegExp('data-act="t0" data-r="' + rid("Rex") + '" data-v="-5"').test(L()) && new RegExp('data-act="cancel" data-r="' + rid("Tor") + '"').test(L()), "상대 묶음 ⋯ — 랠리마다 시작 보정 · 취소");
  // ⑩ 비우기 — 두 번 눌러야
  click({act: "wipe"});
  ok(a.js("SVS.rallies.length") > 0 && /한 번 더 누르면 지웁니다/.test(L()), "비우기 첫 누름은 확인만");
  click({act: "wipe"});
  ok(a.js("SVS.rallies.length") === 0 && a.js("SVS.calls.length") === 0 && a.js("SVS.wait") === null, "두 번 누르면 랠리 · 콜 · 대기 콜을 비운다");
}
// ── 12-1b. QA 수정 (2026-12-10) — 「열었음」 차이 · 앞 묶음을 안 받는 콜의 이름 · 하단 바 조정 · 트리거 줄 ───────────────
section("QA 수정 — 열었음 차이 · 콜 이름 · 하단 바 · 트리거 줄");
{
  const {a, at} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[10,5,"us","Cyan",34],[12,8,"en","Rex",50],[12,9,"en","Sly",46],[12,10,"en","Tor",40]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=1;svsSetTab("fight");svsDraw();
  })()`);
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  const L = () => a.el("svLive").innerHTML, NX = () => a.el("svNx").innerHTML;
  const titles = () => [...L().matchAll(/<div class="grp (en|us)[^"]*"[\s\S]*?<b>([^<]+)<\/b>/g)].map(m => m[1] + ":" + m[2]);
  // 트리거 줄 — 굴리는 틀 · › 단추 · 붙박이 이름표
  ok(a.el("svTrigW") && a.el("svTrigM"), "트리거 줄은 #svTrigW 안 · › 단추(넘칠 때만 보인다 — 브라우저 검사가 본다)");
  ok(a.el("svTrig").innerHTML.startsWith('<span class="lbl">상대가 걸면 →</span>'), "트리거 줄 맨 앞은 이름표 「상대가 걸면 →」");
  {
    const css = src("part1.html");
    ok(/\.svtg \.lbl\{[^}]*position:sticky;left:0/.test(css) && /\.svtgw\.ovr:after\{/.test(css) && /\.svtgm\{/.test(css),
       "CSS — 이름표 붙박이(sticky) · 넘치면 오른쪽 흐림 · › 단추");
    ok(/<div class="svtgw" id="svTrigW"><div class="svtg" id="svTrig"><\/div><button type="button" class="svtgm" id="svTrigM" hidden>›<\/button><\/div>/.test(css), "마크업 — 굴리는 줄과 › 단추");
  }
  // ① 상대 Rex(0초 · 도착 350) → 콜 A = Bolt(목표 352 · 열기 20) · Ace(353 · 23)
  click({act: "trig", id: id("Rex")});
  click({act: "pick", id: id("Ace")}); click({act: "pick", id: id("Bolt")});
  click({act: "ccall", r: a.js("SVS.rallies[0].id")});
  ok(a.js("SVS.calls[0].land") === NOW + sec(352), "콜 A — Rex + 2초");
  // ② Bolt 를 1.5초 일찍 연다
  at(NOW + sec(18.5)); click({act: "sdone", cid: "A", id: id("Bolt")});
  {
    const live = L(), nx = NX(), bolt = a.js(`SVS.rallies.filter(function(r){return r.city==="${id("Bolt")}";})[0].t0`);
    ok(bolt === NOW + sec(18.5), "누른 순간이 Bolt 의 집결 시작 — 실제 도착(350.5)으로 선다");
    ok(/data-k="openoff">⏩ <b>Bolt<\/b> 1\.5초 일찍 열었음 → 1\.5초 일찍 도착 \([0-9:]+\)\. 콜 A의 나머지 1명은 목표 그대로입니다 — 함께 맞추려면 「콜 밀기」\./.test(live),
       "콜 묶음 안의 안내: 1.5초 일찍 열었음 → 1.5초 일찍 도착 · 나머지는 그대로", (live.match(/data-k="openoff">[^<]*(<b>[^<]*<\/b>)?[^<]*/) || [""])[0]);
    ok(/data-k="dv" title="[^"]+">−1\.5초<\/span><span class="ok">✓/.test(live), "Bolt 줄에 「−1.5초」 표시", (live.match(/data-k="dv"[^>]*>[^<]*/) || [""])[0]);
    ok(/data-k="nxoff">⏩ <b>Bolt<\/b> 1\.5초 일찍 열었음/.test(nx), "다음 할 일 바에도 잠깐 뜬다");
    ok(!/카운터가 되지 않습니다/.test(live), "상대 도착(350) 뒤에 닿으면 경고는 없다");
    ok(a.js(`SVS.calls[0].items.filter(function(it){return it.id==="${id("Ace")}";})[0].goal`) === NOW + sec(353), "결정 — 나머지 리더(Ace)의 목표는 옮기지 않는다");
  }
  // ③ Ace 는 0.3초 늦게 — 허용(±1초) 안이라 아무 표시도 없다
  at(NOW + sec(23.3)); click({act: "sdone", cid: "A", id: id("Ace")});
  ok((L().match(/data-k="dv"/g) || []).length === 1 && a.js("SVS_OPENMSG.id") === id("Bolt"), "허용 안(0.3초)이면 표시 없음 · 앞 안내를 덮지 않는다");
  // ④ 8초 지나면 바에서는 사라지고 묶음 안에는 남는다
  at(NOW + sec(27)); a.js("svsTick();svsDraw()");
  ok(!/data-k="nxoff"/.test(NX()) && /data-k="openoff"/.test(L()), "8초 뒤 — 바에서는 사라지고 콜 묶음 안에는 남는다");
  // ⑤ 상대 Sly(24초 · 도착 370) → 우리 「지금 콜」 B(Cyan · 30초 → 도착 379) — 아무것도 안 겨눈 콜이라 「역역카운터」가 아니다
  at(NOW + sec(24)); click({act: "trig", id: id("Sly")});
  at(NOW + sec(30)); click({act: "compose"}); click({act: "pick", id: id("Cyan")}); click({act: "callnow"});
  {
    const c = JSON.parse(a.js("JSON.stringify(SVS.calls[1]||null)"));
    ok(c && c.cid === "B" && c.kind === "now" && c.land === NOW + sec(379), "콜 B — 지금 콜 · 도착 379", JSON.stringify(c).slice(0, 100));
    ok(eq(titles(), ["en:상대 랠리", "us:카운터", "en:상대 역카운터", "us:지금 콜"]), "이름: 상대 랠리 → 카운터(A) → 상대 역카운터 → 지금 콜(B) — 「역역카운터」 아님", titles().join(" | "));
    const links = [...L().matchAll(/<div class="lnk">↓ <b>([^<]+)<\/b>/g)].map(m => m[1]);
    ok(eq(links, ["카운터 +0.5초 · 콜 A", "역카운터 +16.7초", "+9.0초 · 콜 B"]), "묶음 사이 줄도 받지 않는 콜에는 이름을 안 붙인다", links.join(" | "));
    ok(/data-k="terms"/.test(a.el("svTerms").innerHTML) && /받을 때만/.test(a.el("svTerms").innerHTML), "낱말 풀이에 이름 규칙(받을 때만)");
  }
  // ⑥ 하단 바 — 콜 단추로 조정 줄을 펼친다 · 콜 바꾸기 · ±1 · 채팅 · 끝
  {
    const nx = NX();
    ok(/data-act="nxmore" aria-expanded="false"[^>]*>B ⇄ ▾<\/button>/.test(nx) && !/data-k="nxctl"/.test(nx), "콜이 둘이면 「B ⇄ ▾」 단추 · 접힌 채", (nx.match(/data-act="nxmore"[^>]*>[^<]*/) || [""])[0]);
  }
  click({act: "nxmore"});
  {
    const nx = NX();
    ok(a.js("SVS_NXMORE") === true && a.el("tab-svs").classList.contains("svnxx") && /data-act="nxmore" aria-expanded="true"/.test(nx), "펼치면 aria-expanded · 탭 아래 여백(svnxx)");
    ok(/data-act="nxcall" data-cid="" aria-pressed="true">자동/.test(nx) && /data-act="nxcall" data-cid="A" aria-pressed="false">A 2\/2 ✓/.test(nx) && /data-act="nxcall" data-cid="B" aria-pressed="false">B 0\/1/.test(nx),
       "콜 바꾸기 — 자동 · A 2/2 ✓ · B 0/1");
    ok(/data-k="nxctl"[\s\S]*data-act="cnudge" data-cid="B" data-v="-1"[\s\S]*data-act="cnudge" data-cid="B" data-v="1"[\s\S]*data-act="chat" data-cid="B"[\s\S]*data-act="callend" data-cid="B"/.test(nx),
       "조정 줄 — 보이는 콜(B)의 −1 · +1 · 💬 · 끝");
  }
  click({act: "nxcall", cid: "A"});
  ok(a.js("SVS_NXC") === "A" && /콜 A — 모두 열었습니다 ✓/.test(NX()) && /data-act="cnudge" data-cid="A" data-v="-1"/.test(NX()) && /data-act="nxcall" data-cid="A" aria-pressed="true"/.test(NX()),
     "콜 A 로 바꾸면 바가 콜 A(모두 열었음)를 보이고 조정도 A");
  click({act: "nxcall", cid: "B"}); click({act: "cnudge", cid: "B", v: -1});
  ok(a.js("SVS.calls[1].land") === NOW + sec(378) && /<div class="who">Cyan/.test(NX()) && a.js("SVS_NXMORE") === true, "바의 −1초 → 콜 B 378 · 펼친 채");
  click({act: "chat", cid: "B"});
  ok(/data-act="chat" data-cid="B"[^>]*>💬 ✓ 복사함/.test(NX()), "바의 💬 — 복사했다고 단추에 적는다");
  click({act: "nxcall", cid: ""});
  ok(a.js("SVS_NXC") === "" && /data-act="nxcall" data-cid="" aria-pressed="true"/.test(NX()), "「자동」으로 되돌린다");
  // ⑦ Cyan 을 6초 늦게(열기 44 → 50) — 늦은 안내
  at(NOW + sec(50)); click({act: "sdone", cid: "B", id: id("Cyan")});
  ok(/data-k="openoff">⏪ <b>Cyan<\/b> 6초 늦게 열었음 → 6초 늦게 도착/.test(L()) && /data-k="nxoff">⏪ <b>Cyan<\/b> 6초 늦게/.test(NX()) && /data-k="dv"[^>]*>\+6\.0초/.test(L()),
     "6초 늦게 — 묶음 · 바 · 줄의 +6.0초");
  ok(!/나머지/.test((L().match(/data-k="openoff">⏪[^\n]*?<\/p>/) || [""])[0]), "나머지 리더가 없으면 「나머지」 문장은 없다");
  // ⑧ 바의 「끝」 — 안내 · 고른 콜을 같이 지운다
  click({act: "nxcall", cid: "B"}); click({act: "callend", cid: "B"});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS_OPENMSG") === null && a.js("SVS_NXC") === "", "콜 B 끝 — 안내 · 고른 콜도 지운다");
  click({act: "nxmore"});
  ok(a.js("SVS_NXMORE") === false && !a.el("tab-svs").classList.contains("svnxx") && !/data-k="nxctl"/.test(NX()), "다시 누르면 접힌다");
  // ⑨ 콜 밀기는 그 콜의 안내를 지운다(목표가 바뀌어 안내의 시각이 묵는다)
  a.js(`SVS_OPENMSG={cid:"A",id:"${id("Bolt")}",rid:SVS.rallies.filter(function(r){return r.city==="${id("Bolt")}";})[0].id,t:svsNow(),short:"x",html:"x"};svsDraw()`);
  ok(/data-k="openoff"/.test(L()), "(안내를 다시 세운다)");
  click({act: "cnudge", cid: "A", v: 1});
  ok(a.js("SVS_OPENMSG") === null && !/data-k="openoff"/.test(L()), "콜 밀기 → 그 콜의 안내를 지운다");
}
// 카운터 콜을 일찍 열어 상대보다 먼저 닿으면 경고 · 조 이름 · 앞 묶음 뒤에 건 상대
{
  const {a, at} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[12,8,"en","Rex",50],[12,9,"en","Sly",46]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=1;svsSetTab("fight");svsDraw();
  })()`);
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  const L = () => a.el("svLive").innerHTML;
  const titles = () => [...L().matchAll(/<div class="grp (en|us)[^"]*"[\s\S]*?<b>([^<]+)<\/b>/g)].map(m => m[1] + ":" + m[2]);
  click({act: "trig", id: id("Rex")});
  click({act: "pick", id: id("Ace")}); click({act: "ccall", r: a.js("SVS.rallies[0].id")});
  ok(a.js("SVS.calls[0].land") === NOW + sec(352), "콜 A — Ace 목표 352 · 열기 22");
  at(NOW + sec(18)); click({act: "sdone", cid: "A", id: id("Ace")});
  ok(/data-k="openoff">⏩ <b>Ace<\/b> 4초 일찍 열었음 → 4초 일찍 도착 \([0-9:]+\)\. ⚠ 상대\(Rex\) 도착보다 2\.0초 먼저 닿습니다 — 카운터가 되지 않습니다\.<\/p>/.test(L()),
     "상대보다 먼저 닿으면 경고 · 나머지가 없으면 그 문장 없음", (L().match(/data-k="openoff">[\s\S]*?<\/p>/) || [""])[0]);
  ok(/data-k="nxoff">⏩ <b>Ace<\/b> 4초 일찍 열었음 → 4초 일찍 도착 · ⚠ 상대보다 먼저/.test(a.el("svNx").innerHTML), "바의 짧은 안내에도 ⚠");
  // 조 이름 — 앞 묶음을 안 받는 조 콜은 조 이름으로
  a.js(`(function(){var g=svsGroupAdd(SVS,"1조");svsGroupPut(SVS,g.id,"${id("Bolt")}");svsCommit();})()`);
  at(NOW + sec(400));    // Rex · Ace 가 도착한 뒤
  click({act: "gcall", k: "now", r: a.js("SVS.groups[0].id")});
  ok(a.js("SVS.calls.filter(function(c){return c.grp;}).length") === 1, "1조 지금 콜");
  ok(titles().slice(-1)[0] === "us:1조", "앞 묶음을 안 받는 조 콜의 이름은 조 이름", titles().join(" | "));
  // 우리 묶음(1조 · 도착 747)이 도착한 뒤에 건 상대 랠리 — 받는 게 아니라 「상대 랠리」
  at(NOW + sec(760)); click({act: "trig", id: id("Sly")});
  {
    const t = titles();
    ok(t.slice(-2).join("|") === "us:1조|en:상대 랠리", "앞 우리 묶음이 도착한 뒤에 건 상대는 「상대 랠리」 — 카운터 이름 없음", t.join(" | "));
  }
}
// 영어
{
  const {a} = openAt("en");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[12,8,"en","Rex",50]].forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;svsSetTab("fight");svsDraw();
  })()`);
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  click({act: "trig", id: id("Rex")});
  click({act: "pick", id: id("Ace")}); click({act: "ccall", r: a.js("SVS.rallies[0].id")});
  a.js("__clock.t=" + (NOW + sec(19))); click({act: "sdone", cid: "A", id: id("Ace")});
  ok(/data-k="openoff">⏩ <b>Ace<\/b> opened 3s early → lands 3s early/.test(a.el("svLive").innerHTML), "영어 — opened 3s early → lands 3s early");
  click({act: "compose"}); click({act: "pick", id: id("Bolt")}); click({act: "callnow"});
  click({act: "nxmore"});
  const nx = a.el("svNx").innerHTML;
  ok(/aria-label="Call controls · switch call/.test(nx) && /data-act="nxcall" data-cid="">Auto|aria-pressed="true">Auto/.test(nx) && /data-act="callend" data-cid="B">End/.test(nx), "영어 — 바 조정 줄");
  ok(/answers/.test(a.el("svTerms").innerHTML) && !/[가-힣]/.test(nx + a.el("svTerms").innerHTML + a.el("svLive").innerHTML), "영어 — 한글 0 · 이름 규칙 풀이");
}
// 대기 콜이 못 서는 경우 · 지도 탭 · 막힌 콜 · 동시 도착
section("전투 화면 — 막힘 · 동시 도착 · 지도");
{
  const {a, at} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[12,8,"en","Rex",10]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=1;svsSetTab("fight");svsDraw();
  })()`);
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  click({act: "compose"}); click({act: "pick", id: id("Ace")}); click({act: "waitset"});
  a.js(`svsMapTap("${id("Rex")}",null)`);   // 전투 탭에서 지도의 상대 리더를 누른다
  ok(a.js("SVS.rallies.length") === 1 && a.js("SVS.calls.length") === 0 && a.js("SVS.wait.ids.length") === 1, "Rex 행군 10 — 대기 콜이 너무 늦어 못 서고 그대로 남는다");
  ok(/data-k="flash">⏸ 대기 콜을 걸지 못했습니다/.test(a.el("svLive").innerHTML), "못 섰다고 적는다");
  click({act: "waitclear"});
  ok(a.js("SVS.wait") === null, "대기 콜 취소");
  // 막힌 카운터 콜 → 가장 이른 시각 버튼
  click({act: "compose"}); click({act: "pick", id: id("Ace")});
  const rex = a.js("SVS.rallies[0].id");
  click({act: "ccall", r: rex});
  ok(a.js("SVS.calls.length") === 0 && /data-k="blocked">⛔/.test(a.el("svLive").innerHTML) && /data-act="callearly"/.test(a.el("svLive").innerHTML), "3초 안에 열어야 하면 막고 「가장 이른 시각으로 콜」");
  click({act: "callearly", r: rex});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS.calls[0].kind") === "counter", "가장 이른 시각으로 콜 — 카운터 콜로 선다");
  a.js("svsCallDrop(SVS,'A');SVS.rallies=[];svsCommit()");
  // 동시 도착 — 둘을 고르고 ▶ (첫 리더가 지금 연다)
  click({act: "compose"}); click({act: "pick", id: id("Ace")}); click({act: "pick", id: id("Bolt")});
  ok(/data-act="syncgo"/.test(a.el("svLive").innerHTML), "둘 이상 고르면 ▶ 동시 도착");
  click({act: "syncgo"});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS.calls[0].kind") === "first" && a.js("SVS.rallies.length") === 1 && a.js("SVS.rallies[0].name") === "Bolt", "▶ 를 누르면 콜이 서고 첫 리더(행군이 긴 Bolt)의 랠리가 지금 선다");
  ok(/<span class="cid">A<\/span><b>동시 도착<\/b>/.test(a.el("svLive").innerHTML), "동시 도착 콜은 「동시 도착」");
  // 지금 콜 · 시각 지정
  a.js("svsCallDrop(SVS,'A');SVS.rallies=[];svsCommit()");
  click({act: "compose"}); click({act: "pick", id: id("Ace")});
  click({act: "callnow"});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS.calls[0].kind") === "now" && a.js("SVS.calls[0].land") === a.js("svsFirstLand(svsNow(),[30],SVS.leadIn,1)"), "⏱ 지금 콜");
  a.js("svsCallDrop(SVS,'A');svsCommit()");
  click({act: "compose"}); click({act: "pick", id: id("Ace")});
  a.js('SVS_AT="99:99"');
  click({act: "callat"});
  ok(a.js("SVS.calls.length") === 0 && /data-k="badtime"/.test(a.el("svLive").innerHTML), "못 읽는 시각은 안내");
  a.js("SVS_AT=svsGT(svsNow()+600000)");
  click({act: "callat"});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS.calls[0].kind") === "at", "🕐 이 시각에 콜");
}

// ── 14-1. 랠리 조 화면 (2026-12-09) — 배치 탭에서 만들고 전투 탭에서 한 번에 콜 ─────────────
section("랠리 조 화면");
{
  const ls = fakeStore();
  const {a, at} = openAt("ko", {localStorage: ls});
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[10,5,"us","Cyan",34],[11,5,"us","Dax",36],[5,8,"us","Eko",38],[5,9,"us","Fyn",40],
     [12,8,"en","Rex",50],[12,9,"en","Sly",46],[12,10,"en","Tor",40]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=1;svsSetTab("setup");svsDraw();
  })()`);
  a.js("var __I=function(o,v){return {value:v,getAttribute:function(k){var x=o[String(k).replace(/^data-/,'')];return x===undefined?null:String(x);}};};");
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const rid = n => a.js(`(SVS.rallies.filter(function(r){return r.name==="${n}";})[0]||{}).id`);
  const gclick = o => a.js("svsGrpClick(__B(" + JSON.stringify(o) + "))");
  const ginput = (o, v) => a.js("svsGrpInput(__I(" + JSON.stringify(o) + "," + JSON.stringify(v) + "))");
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  const G = () => a.el("svGrps").innerHTML, LV = () => a.el("svLive").innerHTML;
  const gid = i => a.js(`SVS.groups[${i}].id`);
  const memOf = h => [...h.matchAll(/<li data-gm="([^"]+)"><b>([^<]+)<\/b>/g)].map(m => m[2]);

  ok(/data-k="ghelp"/.test(G()) && /data-act="gnew"/.test(G()) && !/class="svgx"/.test(G()), "처음 — 안내와 「＋ 새 조」 버튼뿐");
  ok(/랠리 조/.test(a.el("svLbGrp").innerHTML), "패널 제목");
  // 1조: Ace → Bolt → Cyan
  gclick({act: "gnew"});
  ok(a.js("SVS.groups.length") === 1 && a.js("SVS.groups[0].name") === "1조" && new RegExp('data-act="gname" data-r="' + gid(0) + '"[^>]*value="1조"').test(G()),
     "「＋ 새 조」 — 이름 1조로 하나 생긴다");
  ok((G().match(/<option value="c\d+">/g) || []).length === 6 && !/>Rex /.test(G()), "넣기 목록에는 우리 랠리 리더만(상대 없음)");
  ["Ace", "Bolt", "Cyan"].forEach(n => ginput({act: "gadd", r: gid(0)}, id(n)));
  ok(eq(memOf(G()), ["Ace", "Bolt", "Cyan"]) && (G().match(/<option value="c\d+">/g) || []).length === 3, "넣은 순서대로 · 넣은 리더는 목록에서 빠진다");
  ginput({act: "gadd", r: gid(0)}, id("Ace"));
  ok(a.js("SVS.groups[0].ids.length") === 3, "같은 리더를 두 번 넣지 않는다(input 뒤 change 가 또 와도)");
  ok(new RegExp('data-act="gup" data-r="' + gid(0) + '" data-id="' + id("Ace") + '" disabled').test(G()), "맨 앞의 ↑ 는 잠긴다");
  gclick({act: "gdn", r: gid(0), id: id("Ace")});
  ok(eq(memOf(G()), ["Bolt", "Ace", "Cyan"]), "↓ 로 순서를 바꾼다");
  gclick({act: "gup", r: gid(0), id: id("Ace")});
  ok(eq(memOf(G()), ["Ace", "Bolt", "Cyan"]), "↑ 로 되돌린다");
  // 2조: Dax → Eko → Fyn
  gclick({act: "gnew"});
  ["Dax", "Eko", "Fyn"].forEach(n => ginput({act: "gadd", r: gid(1)}, id(n)));
  ginput({act: "gname", r: gid(1)}, "2조 <b>");
  ok(a.js("SVS.groups[1].name") === "2조 <b>" && /value="2조"/.test(G()), "이름을 고친다 — 치는 동안 패널은 다시 그리지 않는다");
  a.js("svsDrawGrps()");
  ok(/value="2조 &lt;b&gt;"/.test(G()) && !/2조 <b>/.test(G()), "꺾쇠는 글자로");
  ginput({act: "gname", r: gid(1)}, "2조");
  // 지우기는 두 번
  gclick({act: "gnew"});
  const g3 = gid(2);
  gclick({act: "gdel", r: g3});
  ok(a.js("SVS.groups.length") === 3 && /한 번 더 누르면 지웁니다/.test(G()), "🗑 한 번 — 아직 안 지운다");
  gclick({act: "gdel", r: g3});
  ok(a.js("SVS.groups.length") === 2 && !G().includes('data-gid="' + g3 + '"'), "두 번 누르면 지운다");
  ok(JSON.parse(ls._m.get(S.SVS_LS)).groups.length === 2, "조는 곧바로 저장된다");

  // 전투 — 상대가 없으면 「지금 콜」 · 「대기」
  a.js('svsSetTab("fight");svsDraw()');
  {
    const lv = LV(), t = strip(lv);
    ok((lv.match(/class="svgr"/g) || []).length === 2 && /data-k="groups"/.test(lv), "맨 끝 자리에 조 두 줄");
    ok(/1조 Ace → Bolt → Cyan/.test(t) && /2조 Dax → Eko → Fyn/.test(t), "조 이름 · 착탄 순서", t.slice(0, 200));
    ok((lv.match(/data-act="gcall" data-k="now"/g) || []).length === 2 && (lv.match(/data-act="gwait"/g) || []).length === 2 && !/data-k="counter"/.test(lv),
       "상대 랠리가 없으면 조마다 「⏱ 지금 콜」 · 「⏸ 대기」");
  }
  // 상대 셋 → 1조 카운터 (한 번)
  click({act: "trig", id: id("Rex")});
  at(NOW + sec(1)); click({act: "trig", id: id("Sly")});
  at(NOW + sec(2)); click({act: "trig", id: id("Tor")});
  {
    const lv = LV(), tail = a.js("svsWaveLast(SVS," + JSON.stringify(rid("Rex")) + ")");
    ok((lv.match(/data-act="gcall" data-k="counter"/g) || []).length === 2 && new RegExp('data-r="' + gid(0) + '" data-en="' + tail + '">📣 카운터 \\(\\+2초\\)').test(lv),
       "맨 뒤가 상대면 조마다 「📣 카운터」 — 연집 맨 뒤를 겨눈다");
  }
  const tail1 = a.js("svsWaveLast(SVS," + JSON.stringify(rid("Rex")) + ")");
  const want1 = a.js("svsCounterLand(SVS,svsRally(SVS," + JSON.stringify(tail1) + "))");
  click({act: "gcall", k: "counter", r: gid(0), en: tail1});
  {
    const c = JSON.parse(a.js("JSON.stringify(SVS.calls[0]||null)"));
    ok(c && c.cid === "A" && c.grp === gid(0) && c.kind === "counter" && c.vs === tail1 && c.land === want1, "한 번 눌러 1조 카운터 콜 A", JSON.stringify(c).slice(0, 140));
    ok(eq(c.items.map(it => it.id), [id("Ace"), id("Bolt"), id("Cyan")]), "착탄 순서는 조의 순서 그대로");
    const lv = LV();
    ok(/data-k="flash">📣 <b>1조<\/b> → 콜 A — 1조 · → /.test(lv), "타임라인 머리에 「1조 → 콜 A」", (lv.match(/data-k="flash">[^\n]{0,80}/) || [""])[0]);
    ok(/<span class="cid">A<\/span><b>카운터<\/b><span class="note">1조 · → /.test(lv), "콜 묶음에 조 이름");
    ok(/<span class="cid dk">A<\/span>1조 · → /.test(a.el("svNx").innerHTML), "다음 할 일에 조 이름");
    const row1 = (lv.match(new RegExp('<div class="svgr" data-gr="' + gid(0) + '"[\\s\\S]*?</div>')) || [""])[0];
    ok(/<span class="go" title="콜 A 진행 중"><s>Ace<\/s><span class="note">\(A\)/.test(row1) && /data-k="gnone"/.test(row1), "1조 줄 — 조원이 콜 A 에 묶였다고 · 쓸 리더 없음");
    ok(/<span class="gm" title="[^"]*Ace \(콜 A 진행 중\)/.test(row1), "조 줄은 한 줄 — 조원 전체와 긴 사유는 title 에");
    ok(a.js("SVS.pick.length") === 0 && a.js("SVS_COMPOSE") === false, "고른 목록은 손대지 않았다");
    ok(/콜 A · 1조 · 카운터/.test(a.js('svsChatText(svsNow(),"A")')), "채팅 문장에 조 이름", a.js('svsChatText(svsNow(),"A")').split("\n")[0]);
  }
  // 상대 셋이 다시 → 2조 카운터. 2조에 Ace 도 넣어 두었다(여러 조) — 콜 A 에 묶였으니 빼고 경고
  a.js(`svsGroupPut(SVS,${JSON.stringify(gid(1))},${JSON.stringify(id("Ace"))});svsCommit()`);
  at(NOW + sec(30)); click({act: "trig", id: id("Rex")});   // 이미 랠리 중이면 안 걸린다
  a.js(`(function(){var n=svsNow();svsTrigger(SVS,{side:"en",name:"Vex",march:40},n);svsTrigger(SVS,{side:"en",name:"Wol",march:42},n+1000);svsTrigger(SVS,{side:"en",name:"Xan",march:44},n+2000);svsDraw();})()`);
  at(NOW + sec(32));
  const tail2 = a.js("svsWaveLast(SVS," + JSON.stringify(rid("Vex")) + ")");
  click({act: "gcall", k: "counter", r: gid(1), en: tail2});
  {
    const c = JSON.parse(a.js("JSON.stringify(SVS.calls[1]||null)"));
    ok(c && c.cid === "B" && c.grp === gid(1) && c.vs === tail2 && eq(c.items.map(it => it.id), [id("Dax"), id("Eko"), id("Fyn")]),
       "2조 카운터 콜 B — Ace 는 빠지고 Dax → Eko → Fyn", JSON.stringify(c && c.items.map(it => it.id)));
    ok(/data-k="flash">📣 <b>2조<\/b> → 콜 B[\s\S]*⚠ 뺀 리더: <b>Ace<\/b>\(콜 A 진행 중\)/.test(LV()), "다른 콜에 묶인 리더를 빼고 걸었다고 경고");
    const titles = [...LV().matchAll(/<div class="grp (en|us)[^"]*"[\s\S]*?<b>([^<]+)<\/b>/g)].map(m => m[1] + ":" + m[2]);
    ok(eq(titles, ["en:상대 연집 3", "us:카운터", "en:상대 역카운터 3", "us:역역카운터"]), "타임라인: 상대 3 → 1조 카운터 → 상대 3 → 2조 카운터", titles.join(" | "));
  }
  // 콜이 끝나도 조는 남는다
  click({act: "callend", cid: "A"}); click({act: "callend", cid: "B"});
  ok(a.js("SVS.calls.length") === 0 && a.js("SVS.groups.length") === 2 && a.js("SVS.groups[0].ids.length") === 3, "콜을 끝내도 조는 그대로");
  // 대기 콜로 — 다음 상대 랠리에 바로 선다
  at(NOW + sec(40));
  a.js("SVS.rallies=[];SVS.log=[];svsDraw()");
  click({act: "gwait", r: gid(0)});
  ok(a.js("SVS.wait && SVS.wait.grp") === gid(0) && /data-k="wait">⏸ 대기 콜: <b>1조<\/b> — <b>Ace<\/b>/.test(LV()) && !/data-act="gwait"/.test(LV()), "조를 대기 콜로 — 대기 콜 줄에 조 이름 · 「⏸ 대기」 버튼은 사라진다");
  click({act: "trig", id: id("Sly")});
  ok(a.js("SVS.calls.length===1&&SVS.calls[0].grp") === gid(0) && a.js("SVS.wait") === null && /⏸ 대기 콜이 <b>콜 A<\/b> 로 섰습니다 — 1조 · /.test(LV()),
     "상대가 걸자 1조가 콜 A 로 섰다");
  click({act: "callend", cid: "A"});
  // 막힘 — 리더 고르기로 불러와 이유와 「가장 이른 시각」을 보인다
  a.js(`(function(){SVS.rallies=[];svsTrigger(SVS,{side:"en",name:"Q",march:10},svsNow()-290000);svsDraw();})()`);
  click({act: "gcall", k: "counter", r: gid(1), en: rid("Q")});
  ok(a.js("SVS.calls.length") === 0 && a.js("SVS.pick.join()") === [id("Dax"), id("Eko"), id("Fyn"), id("Ace")].join() && a.js("SVS.order") === "manual" &&
     /data-k="blocked"/.test(LV()) && /data-act="callearly"/.test(LV()), "막히면 조를 리더 고르기에 불러오고 막힌 이유 · 「가장 이른 시각으로 콜」");
  click({act: "callearly", r: rid("Q")});
  ok(a.js("SVS.calls.length") === 1 && a.js("SVS.calls[0].kind") === "counter", "「가장 이른 시각으로 콜」 로 건다");
  click({act: "callend", cid: "A"});
  // 조 이름을 누르면 리더 고르기로 불러온다
  a.js("SVS.rallies=[];SVS.pick=[];SVS.order='march';SVS_COMPOSE=false;svsDraw()");
  click({act: "gload", r: gid(0)});
  ok(a.js("SVS.pick.join()") === [id("Ace"), id("Bolt"), id("Cyan")].join() && a.js("SVS.order") === "manual" && a.js("SVS_COMPOSE") === true &&
     (LV().match(/class="chip svpk on"/g) || []).length === 3, "조 이름 → 리더 고르기에 조원 · 순서 그대로");
  click({act: "compose"});

  // 새로 고침 — 조가 되살아난다
  {
    const o2 = openAt("ko", {localStorage: fakeStore({[S.SVS_LS]: ls._m.get(S.SVS_LS)})});
    o2.a.tab("svs");
    ok(o2.a.js("SVS.groups.map(function(g){return g.name+':'+g.ids.length;}).join()") === "1조:3,2조:4", "새로 고쳐도 조가 그대로", o2.a.js("JSON.stringify(SVS.groups)"));
    ok(/1조/.test(o2.a.el("svGrps").innerHTML) && /2조/.test(o2.a.el("svGrps").innerHTML), "배치 탭 조 패널이 되살아난다");
  }
  // 리더 표시를 끄거나 · 편을 바꾸거나 · 지우면 조에서 빠진다
  a.js(`svsSetTab("setup");SVS_SEL={id:${JSON.stringify(id("Bolt"))}};svsSelInput({getAttribute:function(k){return k==="data-f"?"lead":null;},checked:false})`);
  ok(a.js("SVS.groups[0].ids.indexOf(" + JSON.stringify(id("Bolt")) + ")") === -1 && eq(memOf(G().split('class="svgx"')[1]), ["Ace", "Cyan"]), "리더 표시를 끄면 조에서 빠진다");
  a.js(`SVS_SEL={id:${JSON.stringify(id("Cyan"))}};svsSelClick(__B({cside:"en"}))`);
  ok(a.js("SVS.groups[0].ids.join()") === id("Ace"), "상대 편으로 바꾸면 조에서 빠진다");
  const aceId = id("Ace");
  a.js(`SVS_SEL={id:${JSON.stringify(aceId)}};svsSelClick(__B({act:"del"}))`);
  ok(a.js("SVS.groups[0].ids.length") === 0 && a.js("SVS.groups[1].ids.indexOf(" + JSON.stringify(aceId) + ")") === -1, "지우면 모든 조에서 빠진다");
  a.js('svsSetTab("fight");svsDraw()');
  ok((LV().match(/class="svgr"/g) || []).length === 1, "빈 조는 전투 탭에 줄을 안 띄운다");
  // 우리 리더가 없으면 패널이 그렇게 말한다
  {
    const {a: b} = openAt("ko");
    b.tab("svs");
    ok(/우리 랠리 리더를 먼저 지도에 놓으세요/.test(b.el("svGrps").innerHTML) && !/data-act="gnew"/.test(b.el("svGrps").innerHTML), "우리 리더가 없으면 먼저 놓으라고 한다");
  }
  // 아홉째 조는 못 만든다
  a.js("while(SVS.groups.length<SVS_GROUP_MAX)svsGroupAdd(SVS,'x');svsSetTab('setup');svsDraw()");
  ok(/data-act="gnew" disabled/.test(G()) && /조는 8개까지입니다/.test(G()), "여덟 개면 「＋ 새 조」가 잠긴다");
}
// 영어 — 조 패널 · 조 줄
{
  const {a} = openAt("en");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[12,8,"en","Rex",50]].forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    var g=svsGroupAdd(SVS,svsGrpNew());svsGroupPut(SVS,g.id,"c1");svsGroupPut(SVS,g.id,"c2");svsDraw();
  })()`);
  ok(a.js("SVS.groups[0].name") === "Group 1" && /＋ New group/.test(a.el("svGrps").innerHTML) && !/[가-힣]/.test(a.el("svGrps").innerHTML + a.el("svLbGrp").innerHTML),
     "영어 조 패널에 한글이 없다");
  a.js('svsSetTab("fight");svsTrigger(SVS,{city:"c3"},svsNow());svsDraw()');
  const lv = a.el("svLive").innerHTML;
  ok(/📣 Counter \(\+2s\)/.test(lv) && !/[가-힣]/.test(lv), "영어 조 줄", (lv.match(/[가-힣][^<]{0,20}/) || [""])[0]);
}

// ── 15. 저장 · 붙여넣기 · 칸별 표 화면 ─────────────────────────────────────
section("상대 리더 → 카렐 조 화면 — 자동 카운터 · 되돌리기 · 오더");
{
  const ls = fakeStore();
  const clip = [];
  const nav = {language: "ko", clipboard: {writeText: t => { clip.push(t); return Promise.resolve(); }}};
  const {a, at} = openAt("ko", {localStorage: ls, navigator: nav});
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[10,5,"us","Cyan",34],[11,5,"us","Dax",36],[5,8,"us","Eko",38],[5,9,"us","Fyn",40],
     [12,8,"en","Rex",50],[12,9,"en","Sly",46],[12,10,"en","Tor",40],[12,11,"en","Vex",60]]
      .forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    SVS.gap=2;SVS.stagger=2;svsSetTab("setup");svsDraw();
  })()`);
  a.js("var __I=function(o,v){return {value:v,getAttribute:function(k){var x=o[String(k).replace(/^data-/,'')];return x===undefined?null:String(x);}};};");
  const id = n => a.js(`SVS.cities.filter(function(c){return c.name==="${n}";})[0].id`);
  const rid = n => a.js(`(SVS.rallies.filter(function(r){return r.name==="${n}";}).slice(-1)[0]||{}).id`);
  const click = o => a.js("svsLiveClick(__B(" + JSON.stringify(o) + "))");
  const gclick = o => a.js("svsGrpClick(__B(" + JSON.stringify(o) + "))");
  const ginput = (o, v) => a.js("svsGrpInput(__I(" + JSON.stringify(o) + "," + JSON.stringify(v) + "))");
  const mpick = (n, v) => a.js("svsMapPick(__I(" + JSON.stringify({emap: id(n)}) + "," + JSON.stringify(v) + "))");
  const R = () => a.el("svRoster").innerHTML, G = () => a.el("svGrps").innerHTML, LV = () => a.el("svLive").innerHTML, NX = () => a.el("svNx").innerHTML;
  const calls = () => JSON.parse(a.js("JSON.stringify(SVS.calls)"));
  const gid = i => a.js(`SVS.groups[${i}].id`);
  const hms = ms => new Date(ms).toISOString().slice(11, 19);
  // 오더 글 — 엔진 값(콜의 목표 · 도시 행군)에서 손으로 다시 짠다
  const order = (cid, gname, en) => {
    const c = calls().filter(x => x.cid === cid)[0], land = JSON.parse(a.js(`svsLand(svsRally(SVS,${JSON.stringify(c.vs)}))`));
    const parts = c.items.map((it, i) => {
      const m = a.js(`svsMarch(SVS,svsCity(SVS,${JSON.stringify(it.id)}))`), t = hms(it.goal - (300 + m) * 1000), nm = a.js(`svsCity(SVS,${JSON.stringify(it.id)}).name`);
      return nm + " " + t + (i ? "" : " 열기");
    });
    const d = Math.round((c.land - land) / 100) / 10;
    return "[" + gname + " 카렐 → " + en + "] " + parts.join(" · ") + " · 도착 " + en + (d < 0 ? "−" : "+") + Math.abs(d) + "초";
  };

  // 배치 — 조가 없으면 상대 줄은 「—」
  ok(/data-k="nomap"/.test(R()) && !/data-emap=/.test(R()), "조가 없으면 상대 줄의 카렐 조 칸은 「—」");
  gclick({act: "gnew"}); ["Ace", "Bolt", "Cyan"].forEach(n => ginput({act: "gadd", r: gid(0)}, id(n)));
  gclick({act: "gnew"}); ["Dax", "Eko", "Fyn"].forEach(n => ginput({act: "gadd", r: gid(1)}, id(n)));
  {
    const r = R();
    ok((r.match(/<select class="svmap" data-emap="c\d+"/g) || []).length === 4 && !new RegExp('data-emap="' + id("Ace") + '"').test(r), "상대 랠리 리더 줄마다 카렐 조 select(우리 줄에는 없다)");
    ok(/🛡 수성 · 🔗 카렐 조/.test(r) && /<option value="">🔗 없음<\/option><option value="g\d+">🔗 1조<\/option><option value="g\d+">🔗 2조<\/option>/.test(r), "머리 · 옵션 — 없음 · 1조 · 2조");
    ok(/data-k="maphelp"/.test(G()) && (G().match(/data-k="gfoes">🔗 이어 둔 상대 없음/g) || []).length === 2, "조 패널 — 안내 · 조마다 「이어 둔 상대 없음」");
  }
  ok(mpick("Rex", gid(0)) && mpick("Tor", gid(0)) && mpick("Vex", gid(1)) && !mpick("Vex", gid(1)), "고르면 잇는다(같은 값이면 건너뛴다 — input 뒤 change)");
  a.js("svsDrawRoster()");
  ok(new RegExp('data-emap="' + id("Rex") + '"[^>]*>.*<option value="' + gid(0) + '" selected>').test(R()), "명단에 고른 조가 선택된 채로");
  ok(/data-k="gfoes">🔗 자동 카운터: <b>Rex<\/b> · <b>Tor<\/b>/.test(G()) && /data-k="gfoes">🔗 자동 카운터: <b>Vex<\/b>/.test(G()), "조 패널에 이어 둔 상대");
  ok(JSON.parse(ls._m.get(S.SVS_LS)).cities.filter(c => c.name === "Rex")[0].grp === gid(0), "곧바로 저장된다");
  a.js('svsSetTab("fight");svsDraw()');
  ok(/>Rex<span>50초 표 <i data-k="tmap">→1조<\/i><\/span>/.test(a.el("svTrig").innerHTML) || /Rex<span>[^<]*<i data-k="tmap">→1조<\/i>/.test(a.el("svTrig").innerHTML), "트리거 버튼에 「→1조」");
  ok(!/Sly<span>[^<]*<i/.test(a.el("svTrig").innerHTML), "이어 두지 않은 상대는 표시 없음");

  // ① Rex 가 건다 → 1조 자동 카운터 = 콜 A · 오더 복사
  click({act: "trig", id: id("Rex")});
  {
    const c = calls();
    ok(c.length === 1 && c[0].cid === "A" && c[0].grp === gid(0) && c[0].kind === "counter" && c[0].auto === rid("Rex") && c[0].vs === rid("Rex"), "빨간 버튼 한 번 — 1조 카운터 콜 A 가 선다(auto = Rex 랠리)");
    ok(eq(c[0].items.map(x => x.id), [id("Ace"), id("Bolt"), id("Cyan")]), "착탄 순서는 조의 순서");
    const lv = LV();
    ok(/data-k="flash">🔗 <b>Rex<\/b> → <b>1조<\/b> 자동 카운터 = <b>콜 A<\/b>/.test(lv), "타임라인 머리 안내", (lv.match(/data-k="flash">.{0,90}/) || [""])[0]);
    ok(/data-k="auto">🔗 <b>Rex<\/b> → <b>1조<\/b> 자동 카운터 /.test(lv) && /data-act="undo" data-cid="A"/.test(lv), "콜 묶음 안에 「Rex → 1조 자동 카운터」 · ↶ 되돌리기");
    const want = order("A", "1조", "Rex");
    ok(a.js('svsOrderText(svsNow(),"A")') === want, "오더 글 — [1조 카렐 → Rex] Ace … 열기 · Bolt … · Cyan … · 도착 Rex+2초", a.js('svsOrderText(svsNow(),"A")') + " | " + want);
    ok(/ · 도착 Rex\+2초$/.test(want), "도착은 Rex 도착 +간격");
    ok(clip.length === 1 && clip[0] === want, "누른 순간 오더를 클립보드에 복사한다");
    ok(/data-act="ord" data-cid="A" data-os="ok"[^>]*>📣 복사됨 ✓/.test(lv), "묶음의 버튼 — 「📣 복사됨 ✓」");
    const nx = NX();
    ok(/data-k="nxord">🔗 Rex → 1조 <button[^>]*data-act="ord" data-cid="A"/.test(nx) && /data-act="undo" data-cid="A">↶/.test(nx), "다음 할 일 바에 「🔗 Rex → 1조 · 📣 · ↶」");
    ok((nx.match(/data-act="ord" data-cid="A"/g) || []).length === 2, "넓은 화면 카드의 콜 목록에도 📣(바 + 목록)");
    click({act: "fs", cid: "A"});
    ok(/data-act="ord" data-cid="A"/.test(a.el("svFs").innerHTML), "전체화면에도 📣 오더");
    click({act: "fsx"});
    click({act: "nxmore"});
    ok(/data-k="nxctl"[\s\S]*data-act="ord" data-cid="A"/.test(NX()), "좁은 화면 조정 줄에도 📣 오더");
    click({act: "nxmore"});
  }
  // ② 8초 뒤 바의 안내는 사라지고(오더 그대로면) 묶음 안내는 남는다
  at(NOW + sec(9)); a.js("svsDrawNx();svsDrawLive()");
  ok(!/data-k="nxord"/.test(NX()) && /data-k="auto"/.test(LV()), "8초 뒤 — 바 안내는 사라지고 묶음 안내는 남는다");
  // ③ 밀면 오더가 바뀜 → 다시 복사
  click({act: "cnudge", cid: "A", v: 1});
  {
    const lv = LV(), nx = NX();
    ok(a.js('svsOrdState("A",svsNow())') === "ch" && /data-k="ordch">오더가 바뀌었습니다/.test(lv) && /data-os="ch"[^>]*>⚠ 📣 다시 복사/.test(lv), "콜을 밀면 「오더가 바뀌었습니다 · ⚠ 📣 다시 복사」");
    ok(/data-k="nxord">오더 바뀜 <button/.test(nx), "바에도 「오더 바뀜」");
    click({act: "ord", cid: "A"});
    ok(clip.length === 2 && clip[1] === order("A", "1조", "Rex") && /도착 Rex\+3초$/.test(clip[1]) && a.js('svsOrdState("A",svsNow())') === "ok", "다시 복사 — 새 오더(도착 Rex+3초)");
  }
  // ④ 일찍 열면 바뀜 — 연 리더는 「열었음 (−N초)」
  {
    const st = a.js(`svsSyncRows(SVS,svsNow(),"A")[0].start`);
    at(st - sec(3)); click({act: "sdone", cid: "A", id: id("Ace")});
    const t = a.js('svsOrderText(svsNow(),"A")');
    ok(/^\[1조 카렐 → Rex\] Ace \d\d:\d\d:\d\d 열었음 \(−3초\) · Bolt /.test(t) && a.js('svsOrdState("A",svsNow())') === "ch", "3초 일찍 열면 오더가 「Ace … 열었음 (−3초)」로 바뀌고 「다시 복사」", t);
    ok(!/data-act="undo"/.test(LV()), "누가 열었으면 ↶ 되돌리기는 없다");
    const n0 = calls().length;
    click({act: "undo", cid: "A"});
    ok(calls().length === n0 && calls()[0].cid === "A", "누가 열었으면 되돌리기를 눌러도 콜이 그대로(연 랠리는 못 되돌린다)");
  }
  // ⑤ Sly(이어 두지 않음)가 같은 연집에 더 건다 → 콜은 이미 열렸으니 못 옮긴다 · 새 콜 없음
  const nCalls = calls().length;
  click({act: "trig", id: id("Sly")});
  ok(calls().length === nCalls, "이어 두지 않은 상대는 예전처럼 — 콜이 새로 서지 않는다");
  // ⑥ 대기 콜이 먼저: 2조 대기 → Tor(1조에 이음)가 건다 → 대기 콜(2조)이 서고 1조는 안 건다
  click({act: "wipe"}); click({act: "wipe"});
  at(NOW + sec(60));
  click({act: "gwait", r: gid(1)});
  click({act: "trig", id: id("Tor")});
  {
    const c = calls();
    ok(c.length === 1 && c[0].grp === gid(1) && !c[0].auto, "대기 콜(2조)이 먼저 선다 — 이어 둔 1조는 안 건다");
    ok(/대기 콜\(콜 A\)이 먼저라 걸지 않았습니다/.test(LV()), "그렇게 적는다");
  }
  // ⑦ 대기 콜이 같은 조면 그 콜이 곧 자동 카운터
  click({act: "wipe"}); click({act: "wipe"});
  at(NOW + sec(500));
  click({act: "gwait", r: gid(0)});
  click({act: "trig", id: id("Rex")});
  {
    const c = calls();
    ok(c.length === 1 && c[0].grp === gid(0) && c[0].auto === rid("Rex") && /data-k="auto"/.test(LV()), "대기 콜이 같은 조면 그 콜에 「자동」이 붙는다(한 콜)");
  }
  // ⑧ 다시 걸림 — 같은 조에 이은 Tor 가 같은 연집에 더 건다(아직 안 엶) → 새 맨 뒤로 옮기고 새로 걸지 않는다
  at(NOW + sec(503)); click({act: "trig", id: id("Tor")});   // Tor 행군 40 — Rex(50) 보다 7초 먼저 닿는다
  {
    const c = calls(), lv = LV();
    ok(c.length === 1 && /이미 콜 A 로 이 연집 맨 뒤를 받고 있습니다/.test(lv), "같은 조에 이은 상대가 또 걸면 새 콜 대신 「이미 콜 A」", (lv.match(/data-k="flash">.{0,160}/) || [""])[0]);
  }
  // ⑨ 다른 상대 → 다른 조: Vex(2조) 가 건다 → 콜 B
  at(NOW + sec(504)); click({act: "trig", id: id("Vex")});
  {
    const c = calls();
    ok(c.length === 2 && c[1].cid === "B" && c[1].grp === gid(1) && c[1].auto === rid("Vex"), "다른 상대 → 다른 조 — 2조 콜 B");
    ok(a.js('svsOrderText(svsNow(),"B")') === order("B", "2조", "Vex"), "콜 B 오더");
    ok(c[0].vs === rid("Rex") && !/옮겼습니다|겹칩니다/.test((LV().match(/data-k="flash">[^]*?<\/p>/) || [""])[0]),
       "Vex 는 1조 콜 A 의 첫 도착보다 늦게 닿는다 — 콜 A 는 Rex 를 그대로 받고(안 옮긴다) Vex 는 2조가 받는다", (LV().match(/data-k="flash">.{0,300}/) || [""])[0]);
  }
  // ⑩ 되돌리기
  click({act: "undo", cid: "B"});
  ok(calls().length === 1 && /data-k="flash">↶ 자동 카운터\(콜 B · 2조\)를 되돌렸습니다 — Vex 랠리는 그대로입니다/.test(LV()) && rid("Vex"), "↶ 한 번 — 콜 B 를 걷고 Vex 랠리는 남는다");
  ok(new RegExp('data-act="gcall" data-k="\\w+" data-r="' + gid(1) + '"').test(LV()), "2조를 다시 걸 수 있다 — 조 줄에 버튼");
  // ⑫ 조를 지우면 이은 것도 풀린다 · 새로 고침 뒤에도 이어져 있다
  {
    const saved = JSON.parse(ls._m.get(S.SVS_LS));
    ok(saved.cities.filter(c => c.name === "Tor")[0].grp === gid(0) && saved.calls[0].auto, "저장값에 이음 · auto 가 있다");
    const {a: b} = openAt("ko", {localStorage: ls});
    b.tab("svs");
    ok(b.js(`svsEnemyGroup(SVS,${JSON.stringify(id("Rex"))})`) === gid(0) && /data-k="auto"/.test(b.el("svLive").innerHTML), "새로 고침 — 이음 · 자동 카운터 표시가 그대로");
  }
  click({act: "wipe"}); click({act: "wipe"});
  gclick({act: "gdel", r: gid(1)}); gclick({act: "gdel", r: gid(1)});
  ok(a.js(`svsEnemyGroup(SVS,${JSON.stringify(id("Vex"))})`) === null && !/data-k="tmap">→2조/.test(a.el("svTrig").innerHTML), "조를 지우면 이어 둔 상대가 풀린다");
  // ⑬ 편을 바꾸면 풀린다
  a.js(`SVS_SEL={id:${JSON.stringify(id("Tor"))}};svsSelClick(__B({cside:"us"}))`);
  ok(a.js(`svsCity(SVS,${JSON.stringify(id("Tor"))}).grp`) === null, "상대 도시를 우리 편으로 바꾸면 이음이 풀린다");
}
{
  // 쓸 리더 없음 — 조의 유일한 리더가 수성 중
  const {a} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[12,8,"en","Rex",50]].forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    var g=svsGroupAdd(SVS,"1조");svsGroupPut(SVS,g.id,SVS.cities[0].id);svsSetEnemyGroup(SVS,SVS.cities[1].id,g.id);
    svsSetHold(SVS,SVS.cities[0].id);SVS.gap=2;svsSetTab("fight");svsDraw();
  })()`);
  a.js(`svsLiveClick(__B({act:"trig",id:SVS.cities[1].id}))`);
  const lv = a.el("svLive").innerHTML;
  ok(a.js("SVS.calls.length") === 0 && a.js("SVS.rallies.length") === 1 && /data-k="flash">⛔ [^<]*<b>Rex<\/b>[\s\S]*지금 쓸 리더가 없습니다\. ⚠ 뺀 리더: <b>Ace<\/b>/.test(lv),
     "쓸 리더가 없으면 콜 없이 그렇게 적고 뺀 리더를 댄다(상대 랠리는 선다)", (lv.match(/data-k="flash">.{0,240}/) || [""])[0]);
}
{
  // 자동 복사가 막힌 브라우저 — 오더 글을 상자에 띄운다
  const {a} = openAt("ko");
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[12,8,"en","Rex",50]].forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    var g=svsGroupAdd(SVS,"1조");svsGroupPut(SVS,g.id,SVS.cities[0].id);svsSetEnemyGroup(SVS,SVS.cities[1].id,g.id);
    SVS.gap=2;svsSetTab("fight");svsDraw();
  })()`);
  a.js(`svsLiveClick(__B({act:"trig",id:SVS.cities[1].id}))`);
  const lv = a.el("svLive").innerHTML;
  ok(a.js("SVS.calls.length") === 1 && /data-k="ordfail">자동 복사가 막혔습니다/.test(lv) && /<textarea class="svchat svord" readonly[^>]*>\[1조 카렐 → Rex\] Ace \d\d:\d\d:\d\d 열기 · 도착 Rex\+2초<\/textarea>/.test(lv),
     "클립보드가 없으면 「자동 복사가 막혔습니다」 + 오더 글 상자", (lv.match(/data-k="ordfail".{0,200}/) || [""])[0]);
  ok(/data-k="nxord"/.test(a.el("svNx").innerHTML), "바에도 오더 버튼이 남는다(막힘)");
}
{
  // 영어
  const clip = [];
  const {a} = openAt("en", {navigator: {language: "en", clipboard: {writeText: t => { clip.push(t); return Promise.resolve(); }}}});
  a.tab("svs");
  a.js(`(function(){
    [[8,5,"us","Ace",30],[9,5,"us","Bolt",32],[12,8,"en","Rex",50]].forEach(function(p){svsAddCity(SVS,{x:p[0],y:p[1],side:p[2],name:p[3],march:p[4]});});
    var g=svsGroupAdd(SVS,"Group 1");svsGroupPut(SVS,g.id,SVS.cities[0].id);svsGroupPut(SVS,g.id,SVS.cities[1].id);svsSetEnemyGroup(SVS,SVS.cities[2].id,g.id);
    SVS.gap=2;SVS.stagger=2;svsSetTab("setup");svsDraw();
  })()`);
  ok(/🛡 Garrison · 🔗 Counter group/.test(a.el("svRoster").innerHTML) && /🔗 Auto counter for: <b>Rex<\/b>/.test(a.el("svGrps").innerHTML), "영어 — 표 머리 · 조 패널");
  a.js('svsSetTab("fight");svsDraw()');
  a.js(`svsLiveClick(__B({act:"trig",id:SVS.cities[2].id}))`);
  const t = a.js('svsOrderText(svsNow(),"A")'), lv = a.el("svLive").innerHTML;
  ok(/^\[Group 1 counter → Rex\] Ace open \d\d:\d\d:\d\d · Bolt \d\d:\d\d:\d\d · land Rex\+2s$/.test(t) && clip[0] === t, "영어 오더 — [Group 1 counter → Rex] Ace open … · Bolt … · land Rex+2s", t);
  ok(/🔗 <b>Rex<\/b> → <b>Group 1<\/b> auto counter/.test(lv) && />↶ Undo</.test(lv) && />📣 Copied ✓</.test(lv), "영어 — 자동 카운터 줄 · 되돌리기 · 복사됨");
  ok(!/[가-힣]/.test(lv + a.el("svNx").innerHTML + a.el("svTrig").innerHTML + a.el("svRoster").innerHTML + a.el("svGrps").innerHTML), "영어 화면에 한글 없음");
}

section("칸별 행군 표 화면");
{
  const {a} = openAt("ko");
  a.tab("svs");
  const map = () => a.el("svMap").innerHTML;
  const tt = () => Object.fromEntries([...map().matchAll(/<text class="svtt" data-tt="(\d+,\d+)"[^>]*>(\d+)<\/text>/g)].map(m => [m[1], +m[2]]));
  ok(Object.keys(tt()).length === 64 && tt()["4,4"] === 61 && tt()["8,5"] === 36 && tt()["5,5"] === 48, "빈 지도: 표가 덮는 64칸에 표 값이 적힌다(펫 없음)", Object.keys(tt()).length);
  {
    const b = a.el("svBasis").innerHTML;
    ok(/data-act="pets" aria-pressed="false"[^>]*>🐾 펫 버프 끔/.test(a.el("svPetAll").innerHTML), "펫 버프 토글(명단 머리) — 처음은 끔", a.el("svPetAll").innerHTML.slice(0, 120));
    ok(/캐슬에 붙은 2줄\(64칸\)은 <b>칸별 표<\/b>: 모든 행군 보너스 최대 \(속도 25%\)/.test(b) && /그 밖은 <b>추정<\/b>\(속도 버프 25%\)/.test(b), "가정을 적는다 — 행군 보너스 최대 · 속도 25% · 표 밖은 추정", strip(b));
  }
  a.js(`(function(){
    svsAddCity(SVS,{x:5,y:5,side:"us",name:"Lead1"});
    svsAddCity(SVS,{x:13,y:8,side:"us",name:"Lead2"});
    svsAddCity(SVS,{x:8,y:2,side:"us",name:"Lead3"});
    svsAddCity(SVS,{x:12,y:9,side:"en",name:"Foe",march:50});
    svsDraw();
  })()`);
  ok(Object.keys(tt()).length === 61 && !("5,5" in tt()) && !("12,9" in tt()), "도시가 선 칸(셋)에는 표 값을 안 적는다", Object.keys(tt()).length);
  ok(/Lead1[^<]*캐슬까지 48초 \(표 · 펫 없음 · 속도 25%\)/.test(map()) && /Lead3[^<]*캐슬까지 \d+초 \(추정 · 속도 버프 25%\)/.test(map()), "툴팁이 표/추정을 가른다");
  {
    const ros = a.el("svRoster").innerHTML;
    ok(/<th>칸<\/th><th>🐾<\/th><th>행군 \(실측 · 쓰는 값\)<\/th>/.test(ros) && /data-use="c1">48초<\/b> <span class="note" data-src="c1">표</.test(ros) && /data-use="c3">\d+초<\/b> <span class="note" data-src="c3">추정</.test(ros),
       "명단: 쓰는 값 옆에 출처(표 · 추정)를 적는다");
    const sel = (ros.match(/<select class="svcellsel" data-cell="c1"[\s\S]*?<\/select>/) || [""])[0];
    ok((sel.match(/<option /g) || []).length === 64 && (sel.match(/<optgroup /g) || []).length === 2, "명단의 칸 고르기 — 표 칸 64개를 두 줄로 묶는다", (sel.match(/<option /g) || []).length);
    ok(/<option value="5,5" selected>북 모서리 1줄 \(1,1\) · 48초<\/option>/.test(sel) && /<option value="13,8" disabled>[^<]*· 45초 · 사용 중<\/option>/.test(sel), "지금 칸은 골라져 있고 · 다른 도시의 칸은 못 고른다");
    const sel3 = (ros.match(/<select class="svcellsel" data-cell="c3"[\s\S]*?<\/select>/) || [""])[0];
    ok((sel3.match(/<option /g) || []).length === 65 && /<option value="8,2" selected>지금: 북동 성벽 4줄 3번 · 추정 \d+초/.test(sel3), "표 밖 도시는 맨 앞에 지금 자리(추정)를 둔다");
  }
  // 선택 패널에서 칸을 고르면 옮기고 행군이 표에서 채워진다
  const pick = (id, v) => a.js('SVS_SEL={id:"' + id + '"};svsSelInput({getAttribute:function(k){return k==="data-f"?"cell":null;},value:"' + v + '"})');
  a.js('SVS_SEL={id:"c3"};svsDrawSel()');
  ok(/📍 칸 고르기/.test(a.el("svSel").innerHTML) && /<select class="svcellsel" data-f="cell"/.test(a.el("svSel").innerHTML), "선택 패널에 칸 고르기가 있다");
  pick("c3", "6,4");
  ok(a.js('svsCity(SVS,"c3").x+","+svsCity(SVS,"c3").y') === "6,4" && a.js('svsMarch(SVS,svsCity(SVS,"c3"))') === 50, "칸을 고르면 도시가 옮겨지고 행군은 표 50초", a.js('svsMarch(SVS,svsCity(SVS,"c3"))'));
  ok(/옮겼습니다 — 행군 표 50초 \(펫 없음 · 속도 25%\)/.test(a.el("svSel").innerHTML), "옮긴 뒤 안내가 표 값을 적는다");
  pick("c3", "13,8");
  ok(a.js('svsCity(SVS,"c3").x') === 6 && /그 칸에는 다른 도시가 있습니다/.test(a.el("svSel").innerHTML), "다른 도시가 선 칸은 못 고른다");
  // 실측은 표를 덮는다 — 칸을 옮겨도 지우지 않고 알린다 · 「표 값 쓰기」 로 비운다
  a.js('svsCity(SVS,"c3").march=58;svsDraw()');
  pick("c3", "7,4");
  ok(a.js('svsMarch(SVS,svsCity(SVS,"c3"))') === 58 && /실측 58초가 이 칸의 표 47초 \(펫 없음 · 속도 25%\)을\(를\) 덮고 있습니다/.test(a.el("svSel").innerHTML), "실측이 있으면 표를 덮고 그렇게 알린다");
  ok(/data-act="usetbl">표 값 쓰기 \(47초\)/.test(a.el("svSel").innerHTML), "「표 값 쓰기」 버튼");
  a.js('svsSelClick({getAttribute:function(k){return k==="data-act"?"usetbl":null;}})');
  ok(a.js('svsCity(SVS,"c3").march') === null && a.js('svsMarch(SVS,svsCity(SVS,"c3"))') === 47 && !/data-act="usetbl"/.test(a.el("svSel").innerHTML), "「표 값 쓰기」 — 실측을 비우고 표 47초");
  // 펫 토글 — 지도 · 명단 · 전투 탭의 우리 리더 · 고르기 칩이 따라온다
  a.js('svsSetMode("live");SVS_COMPOSE=true;svsDraw()');
  const live = () => a.el("svLive").innerHTML + a.el("svFree").innerHTML;
  const fr = (n, s, pet) => new RegExp("<b>" + n + "</b>" + (pet ? " 🐾" : "") + ' <span class="note">' + s + "초</span>").test(a.el("svFree").innerHTML);
  ok(fr("Lead1", 48) && fr("Lead2", 45) && fr("Lead3", 47) && /data-act="pick"[^>]*>Lead1 · 48초<\/button>/.test(a.el("svLive").innerHTML), "전투 탭 — 우리 리더 · 고르기 칩이 표 값 48 · 45 · 47초");
  ok(/data-src="c1">표</.test(a.el("svRoster").innerHTML) && /data-src="c3">표</.test(a.el("svRoster").innerHTML), "명단이 표 값을 「표」 라고 적는다");
  const toggle = () => a.js("SVS.pets=!SVS.pets;SVS_CHAT=null;svsCommit()");
  toggle();
  ok(a.js("SVS.pets") === true && /aria-pressed="true"[^>]*>🐾 펫 버프 모두 켬/.test(a.el("svPetAll").innerHTML) && /펫 최대 \(속도 55%\)/.test(a.el("svBasis").innerHTML) && /속도 버프 55% · 펫 포함/.test(a.el("svBasis").innerHTML),
     "펫 켬 — 토글 · 가정 문구(펫 최대 · 55% · 표 밖 추정 55%)");
  ok(tt()["4,4"] === 50 && tt()["8,5"] === 30 && tt()["7,5"] === 32, "펫 켬 — 지도의 표 값이 펫 있음 그림으로", JSON.stringify([tt()["4,4"], tt()["8,5"]]));
  ok(fr("Lead1", 40, 1) && fr("Lead2", 37, 1) && fr("Lead3", 39, 1) && /data-act="pick"[^>]*>Lead1 · 40초 🐾<\/button>/.test(a.el("svLive").innerHTML), "펫 켬 — 우리 리더 40 · 37 · 39초 (🐾 표시)");
  ok(/data-use="c1">40초</.test(a.el("svRoster").innerHTML) && /data-src="c1">표</.test(a.el("svRoster").innerHTML), "펫 켬 — 명단의 쓰는 값도 따라온다");
  toggle();
  ok(a.js("SVS.pets") === false && tt()["4,4"] === 61 && fr("Lead1", 48), "다시 끄면 펫 없음 표로 돌아온다");
  // 실측 덮어쓰기 — 명단 입력칸에 넣은 값은 펫과 무관하게 그대로
  a.js('svsCity(SVS,"c2").march=44;svsCommit()');
  ok(fr("Lead2", 44) && /data-src="c2">실측</.test(a.el("svRoster").innerHTML), "실측 44초는 「실측」 으로 그대로");
  toggle();
  ok(fr("Lead2", 44, 1) && fr("Lead1", 40, 1), "펫을 켜도 실측 44초는 그대로 · 표 칸만 바뀐다");
  toggle();
  // 영어
  a.js('setLang("en")');
  ok(/🐾 Pet buff off/.test(a.el("svPetAll").innerHTML) && /every march bonus maxed \(speed 25%\)/.test(a.el("svBasis").innerHTML), "영어 — 토글과 가정", strip(a.el("svBasis").innerHTML).slice(0, 100));
  ok(/data-src="c1">table</.test(a.el("svRoster").innerHTML) && !/[가-힣]/.test(a.el("svBasis").innerHTML + a.el("svRoster").innerHTML + a.el("svPetAll").innerHTML), "영어 — 「table」 표시 · 한글 없음");
}

section("리더마다 펫 버프 화면");
{
  const KEY = S.SVS_LS;
  const ls = fakeStore();
  let {a} = openAt("ko", {localStorage: ls});
  a.tab("svs");
  a.js(`(function(){
    svsAddCity(SVS,{x:5,y:5,side:"us",name:"P1"});
    svsAddCity(SVS,{x:13,y:8,side:"us",name:"P2"});
    svsAddCity(SVS,{x:8,y:2,side:"us",name:"P3"});
    svsCommit();
  })()`);
  const E25 = S.svsEst(8, 2, 25), E55 = S.svsEst(8, 2, 55);
  const basis = () => a.el("svPetAll").innerHTML + a.el("svBasis").innerHTML, ros = () => a.el("svRoster").innerHTML, live = () => a.el("svLive").innerHTML;
  const fr = (n, s, pet) => new RegExp("<b>" + n + "</b>" + (pet ? " 🐾" : "") + ' <span class="note">' + s + "초</span>").test(a.el("svFree").innerHTML);
  const petBtn = (h, id) => (h.match(new RegExp('<button[^>]*data-act="cpet" data-id="' + id + '"[^>]*>[^<]*</button>')) || [""])[0];
  ok(/aria-pressed="false"[^>]*>🐾 펫 버프 모두 끔/.test(basis()) && /data-k="petrule"/.test(basis()), "처음 — 전체 「모두 끔」 · 규칙 문구", strip(basis()).slice(0, 60));
  ok(/<th>🐾<\/th>/.test(ros()) && ["c1", "c2", "c3"].every(id => /aria-pressed="false"/.test(petBtn(ros(), id)) && />🐾 끔<\/button>$/.test(petBtn(ros(), id))), "명단 — 리더마다 🐾 끔 버튼");
  // 섞임 — P1 · P3 만 켠다(명단의 🐾)
  a.js('svsPetTap("c1");svsPetTap("c3")');
  ok(/aria-pressed="mixed"[^>]*>🐾 펫 버프 섞임 \(2\/3 켬\)/.test(basis()) && /class="chip svpet mix"/.test(basis()), "전체 버튼이 섞임 2/3 을 보여 준다(aria-pressed=mixed)", strip(basis()).slice(0, 60));
  ok(/펫 켠 리더는 펫 최대\(속도 55%\), 끈 리더는 속도 25%/.test(basis()) && /켠 리더 속도 버프 55% · 펫 포함 · 끈 리더 속도 버프 25%/.test(basis()), "섞임이면 기준 문구가 두 표를 다 적는다");
  ok(/aria-pressed="true"[^>]*>🐾 켬\*<\/button>$/.test(petBtn(ros(), "c1")) && />🐾 끔<\/button>$/.test(petBtn(ros(), "c2")) && /class="chip svcpet on own"/.test(petBtn(ros(), "c3")),
     "명단 — P1 · P3 켬(* = 따로 정함) · P2 끔");
  ok(/data-use="c1">40초</.test(ros()) && /data-use="c2">45초</.test(ros()) && new RegExp('data-use="c3">' + E55 + "초<").test(ros()), "명단의 쓰는 값 — 리더마다 자기 펫 (40 · 45 · 추정)");
  a.js('SVS_SEL={id:"c2"};svsDrawSel()');
  ok(/data-act="cpet" data-id="c2"/.test(a.el("svSel").innerHTML) && /표 45초 \(펫 없음 · 속도 25%\)/.test(a.el("svSel").innerHTML), "고른 도시 패널에도 그 리더의 🐾 와 펫 기준");
  a.js('svsSelClick({getAttribute:function(k){return k==="data-act"?"cpet":null;}})');
  ok(a.js('svsMarch(SVS,svsCity(SVS,"c2"))') === 37 && /표 37초 \(펫 있음 · 속도 55%\)/.test(a.el("svSel").innerHTML) && /🐾 모두 켬|펫 버프 모두 켬/.test(basis()),
     "고른 도시 패널의 🐾 — P2 를 켜면 37초 · 셋 다 켜져 「모두 켬」");
  a.js('svsPetTap("c2")');   // 다시 끔 — 섞임
  // 전투 모드 · 콜
  a.js('svsSetMode("live");svsDraw()');
  ok(fr("P1", 40, 1) && fr("P2", 45) && fr("P3", E55, 1), "전투 탭의 우리 리더 — 펫 켠 리더만 🐾");
  const press = (o) => a.js("svsLiveClick({getAttribute:function(k){return " + JSON.stringify(o) + "[k]||null;}})");
  press({"data-act": "pick", "data-id": "c1"}); press({"data-act": "pick", "data-id": "c2"}); press({"data-act": "pick", "data-id": "c3"});
  ok(/✓ P1 · 40초 🐾/.test(live()) && /✓ P2 · 45초<\/button>/.test(live()), "고르기 칩에도 🐾");
  press({"data-act": "callnow"});
  ok(a.js("svsCallOf(SVS).land") === NOW + sec(S.SVS_LEADIN + 300 + E55), "지금 콜 — 가장 긴 행군은 P3 의 펫 추정");
  ok(/<b>P1<\/b><span class="pet"[^>]*>🐾<\/span><span class="note">40초<\/span>/.test(live()) && /<b>P2<\/b><span class="note">45초<\/span>/.test(live()), "타임라인 줄 — 리더마다 자기 행군 · 펫 켠 리더에 🐾");
  press({"data-act": "chat", "data-cid": "A"});
  {
    const lines = a.js("SVS_CHAT.text").split("\n");
    ok(lines.length === 5 && /^1\. P3 🐾 — 집결 /.test(lines[1]) && /^2\. P2 — 집결 .* 행군 45초 /.test(lines[2]) && /^3\. P1 🐾 — 집결 .* 행군 40초 /.test(lines[3]) && /🐾 = 펫 버프 켬\)$/.test(lines[4]),
       "채팅 문장 — 펫 켠 리더 이름 옆 🐾 · 맨 끝에 범례", JSON.stringify(lines));
    // 각 리더의 집결 = 도착 − (300 + 자기 행군)
    const rows = a.js("JSON.stringify(svsSyncRows(SVS," + NOW + ").map(function(w){return [w.id,(w.goal-w.start)/1000];}))");
    ok(rows === JSON.stringify([["c3", 300 + E55], ["c2", 345], ["c1", 340]]), "콜의 집결 시각이 리더마다 자기 펫 행군으로", rows);
  }
  // 전체 토글 — 섞임 → 모두 켬 → 모두 끔
  a.js("svsPetAllTap()");
  ok(a.js("SVS.pets") === true && a.js("SVS.cities.map(function(c){return c.pets;}).join()") === ",," && /펫 버프 모두 켬/.test(basis()) && a.js("SVS_CHAT") === null,
     "전체 버튼(섞임에서) — 모두 켬 · 리더마다 덮어쓴 것을 지움 · 묵은 채팅 문장 지움");
  ok(fr("P2", 37, 1) && !/\*<\/button>/.test(ros()), "모두 켬 — P2 도 37초 🐾 · * 없음");
  ok(a.js('svsSyncRows(SVS,' + NOW + ').map(function(w){return w.march;}).join()') === E55 + ",37,40", "진행 중인 콜도 새 펫으로 다시 센다");
  a.js("svsPetAllTap()");
  ok(a.js("SVS.pets") === false && /펫 버프 모두 끔/.test(basis()) && fr("P1", 48), "다시 누르면 모두 끔");
  // 전체 뒤 한 리더만 덮어쓰기
  a.js("svsPetAllTap()");
  a.js('svsPetTap("c2")');
  ok(/섞임 \(2\/3 켬\)/.test(basis()) && /aria-pressed="false"[^>]*>🐾 끔\*<\/button>$/.test(petBtn(ros(), "c2")) && fr("P2", 45) && fr("P1", 40, 1),
     "전체 켬 뒤 P2 만 끔 — P2 만 펫 없음(끔*) · 섞임 2/3");
  // 섞임에서 전체 버튼은 언제나 모두 켬 — 기본값이 이미 켬(true)이어도 끄지 않는다
  a.js("svsPetAllTap()");
  ok(a.js("SVS.pets") === true && a.js("SVS.cities.map(function(c){return svsMarch(SVS,c);}).join()") === "40,37," + E55 && /펫 버프 모두 켬/.test(basis()),
     "섞임(기본값 켬)에서 전체 버튼 — 모두 켬(끄지 않는다)");
  a.js('svsPetTap("c2")');
  // 실측은 펫과 무관
  a.js('svsCity(SVS,"c1").march=52;svsCommit()');
  ok(fr("P1", 52, 1), "실측 52초 — 펫이 켜져 있어도 그대로");
  a.js('svsPetTap("c1")');
  ok(fr("P1", 52), "실측이 있으면 그 리더의 펫을 꺼도 그대로");
  a.js('svsPetTap("c1");svsCity(SVS,"c1").march=null;svsCommit()');
  // 새로 고침 — 리더마다 펫이 남는다
  const saved = ls._m.get(KEY);
  ok(eq(JSON.parse(saved).cities.map(c => c.pets), [null, false, null]) && JSON.parse(saved).pets === true, "저장값에 리더마다 펫이 실린다", saved.slice(0, 200));
  ({a} = openAt("ko", {localStorage: fakeStore({[KEY]: saved})}));
  a.tab("svs");
  ok(/섞임 \(2\/3 켬\)/.test(a.el("svPetAll").innerHTML) && a.js('svsCity(SVS,"c2").pets') === false && a.js('svsMarch(SVS,svsCity(SVS,"c2"))') === 45 && a.js('svsMarch(SVS,svsCity(SVS,"c1"))') === 40,
     "새로 고쳐도 섞인 펫 상태가 남는다");
  // 옛 저장값 — 도시에 pets 가 없고 전체 켬
  {
    const oldSaved = JSON.stringify({v: 1, buff: 25, pets: true, cities: [{id: "c1", side: "us", x: 5, y: 5, lead: true, march: null}, {id: "c2", side: "us", x: 13, y: 8, lead: true, march: null}]});
    const o = openAt("ko", {localStorage: fakeStore({[KEY]: oldSaved})});
    o.a.tab("svs");
    ok(/펫 버프 모두 켬/.test(o.a.el("svPetAll").innerHTML) && o.a.js("SVS.cities.map(function(c){return svsMarch(SVS,c);}).join()") === "40,37" && !/\*<\/button>/.test(o.a.el("svRoster").innerHTML),
       "옛 저장값(리더 펫 없음 · 전체 켬) — 모두 켬으로 열린다");
  }
  // 영어
  a.js('setLang("en")');
  ok(/Pet buff mixed \(2\/3 on\)/.test(a.el("svPetAll").innerHTML) && /<th>🐾<\/th>/.test(a.el("svRoster").innerHTML) && />🐾 off\*<\/button>/.test(a.el("svRoster").innerHTML),
     "영어 — 섞임 · 명단 머리 · 리더 버튼");
  ok(!/[가-힣]/.test(a.el("svBasis").innerHTML + a.el("svRoster").innerHTML + a.el("svPetAll").innerHTML), "영어 — 펫 문구에 한글 없음");
}

section("저장 · 붙여넣기");
{
  const KEY = S.SVS_LS;
  // 처음 — 저장값이 없으면 빈 지도
  const ls = fakeStore();
  let o = openAt("ko", {localStorage: ls});
  o.a.tab("svs");
  ok(o.a.js("SVS.cities.length") === 0 && o.a.js("SVS_MODE") === "edit", "저장값이 없으면 빈 지도 · 배치 모드");
  o.a.js("svsMapTap(null,[8,5])");
  o.a.js('SVS_FORM.name="Keep";SVS_FORM.march="47";svsAddHere()');
  ok(ls._m.has(KEY) && JSON.parse(ls._m.get(KEY)).cities[0].name === "Keep", "도시를 놓으면 곧바로 저장된다", String(ls._m.get(KEY)).slice(0, 60));
  o.a.js('svsSetMode("live");svsMapTap("c1",null)');
  ok(JSON.parse(ls._m.get(KEY)).rallies.length === 1, "랠리도 저장된다(새로 고쳐도 카운트다운이 이어진다)");
  // 다시 연다 — 되살아난다
  const saved = ls._m.get(KEY);
  o = openAt("ko", {localStorage: fakeStore({[KEY]: saved})});
  o.a.tab("svs");
  ok(o.a.js("SVS.cities.length") === 1 && o.a.js("SVS.cities[0].march") === 47 && o.a.js("SVS.rallies.length") === 1 && o.a.js("SVS.rallies[0].t0") === NOW,
     "다시 열면 배치와 진행 중인 랠리가 되살아난다");
  ok(/<b>Keep<\/b>/.test(o.a.el("svLive").innerHTML) && /<b>우리 랠리<\/b>/.test(o.a.el("svLive").innerHTML), "되살린 랠리가 타임라인에 보인다");
  ok(o.a.js("SVS_MODE") === "live" && o.a.el("svMap").classList.contains("live"), "진행 중인 랠리가 있으면 전투 모드로 열린다");
  ok(o.a.el("svGap").value === "2" && o.a.el("svBuff").value === "25" && o.a.el("svStag").value === "1", "설정 입력칸에 값이 채워진다(속도 버프 기본값 = 표의 가정 25% · 연집 간격 기본 1초)");
  // 한참 뒤에 열면 — 도착한 랠리는 기록으로
  o = openAt("ko", {localStorage: fakeStore({[KEY]: saved})});
  o.at(NOW + sec(9999));
  o.a.tab("svs");
  ok(o.a.js("SVS.rallies.length") === 0 && o.a.js("SVS.log.length") === 1, "한참 뒤에 열면 도착한 랠리는 기록으로 내려가 있다");
  // 깨진 저장값
  for (const bad of ["{not json", "null", "[]", "42", '{"cities":"x","rallies":{}}'])
    {
      const b = openAt("ko", {localStorage: fakeStore({[KEY]: bad})});
      b.a.tab("svs");
      ok(b.a.js("SVS.cities.length") === 0 && b.a.el("svMap").innerHTML.startsWith("<svg "), "깨진 저장값으로도 열린다 — " + bad);
    }
  // 저장이 막힌 브라우저
  {
    const b = openAt("ko", {localStorage: {getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }}});
    b.a.tab("svs");
    b.a.js("svsMapTap(null,[8,5]);svsAddHere()");
    ok(b.a.js("SVS.cities.length") === 1 && /class="svcity /.test(b.a.el("svMap").innerHTML), "저장이 막혀도 화면은 돈다");
  }
  // 소스 — localStorage 는 두 줄, 둘 다 try 안
  {
    const lines = src("svs-render.js").split("\n").filter(l => /localStorage\./.test(l));
    ok(lines.length === 4 && lines.every(l => /try\{/.test(l)), "localStorage 접근은 svsSave · svsLoad · 소리 켬/끔(읽기 · 쓰기) 네 줄뿐이고 전부 try 안", lines.length + "줄");
    ok(/SVS=svsClean\(d\)/.test(src("svs-render.js")), "읽은 값은 svsClean 을 거친다");
  }
  // 붙여넣기 — 배치만 받는다
  {
    const b = openAt("ko", {localStorage: fakeStore()});
    b.a.tab("svs");
    seed(b.a);
    b.a.js('svsTrigger(SVS,{city:"c3"},svsNow())');
    const json = JSON.stringify(plain(b.a.js("svsPlanOf(SVS)")));
    ok(!/rallies|log|sync/.test(json), "내보낸 JSON 에 랠리 · 기록이 없다");
    const c = openAt("ko", {localStorage: fakeStore()});
    c.a.tab("svs");
    ok(c.a.js("svsApplyJson(" + JSON.stringify(json) + ")") === true && c.a.js("SVS.cities.length") === 5 && c.a.js("SVS.rallies.length") === 0, "붙여넣으면 같은 배치가 선다");
    ok(c.a.js('svsApplyJson("{oops")') === false && c.a.js('svsApplyJson("[]")') === false && c.a.js('svsApplyJson("{\\"x\\":1}")') === false && c.a.js("SVS.cities.length") === 5,
       "못 읽는 JSON 은 거절하고 지금 배치를 그대로 둔다");
    // 남이 보낸 JSON 에 랠리가 끼어 있어도 받지 않는다
    const evil = JSON.stringify({cities: [{x: 0, y: 0, side: "en", name: "X"}], rallies: [{id: "r1", side: "en", t0: NOW, march: 30}], log: [{land: NOW, march: 30}]});
    ok(c.a.js("svsApplyJson(" + JSON.stringify(evil) + ")") === true && c.a.js("SVS.cities.length") === 1 && c.a.js("SVS.rallies.length") === 0 && c.a.js("SVS.log.length") === 0,
       "붙여넣은 JSON 의 랠리 · 기록은 버린다");
    // [적용] — 전투 중이면 두 번 눌러야 하고, 무엇을 지우는지 미리 말한다 (독립 검증 F6)
    {
      const d = openAt("ko", {localStorage: fakeStore()});
      d.a.tab("svs");
      seed(d.a);
      const tap = t => d.a.js("svsApplyTap(" + JSON.stringify(t) + ")");
      ok(tap(json) === "ok" && d.a.js("SVS.cities.length") === 5, "진행 중인 랠리가 없으면 [적용] 한 번에 적용된다");
      d.a.js('svsTrigger(SVS,{city:"c3"},svsNow())');
      ok(tap("{oops") === "bad" && d.a.js("SVS.rallies.length") === 1 && d.a.js("SVS_ARMED") === null, "못 읽는 JSON 은 확인을 묻기 전에 거절한다");
      ok(tap(json) === "arm" && d.a.js("SVS.rallies.length") === 1, "진행 중인 랠리가 있으면 첫 누름은 확인만 — 랠리가 그대로다");
      d.at(NOW + sec(6));
      ok(tap(json) === "arm" && d.a.js("SVS.rallies.length") === 1, "5초가 지나면 처음부터 다시 묻는다");
      ok(tap(json) === "ok" && d.a.js("SVS.rallies.length") === 0 && d.a.js("SVS.cities.length") === 5, "이어서 한 번 더 누르면 적용하고 랠리를 지운다");
      d.a.js('SVS.pick=["c1","c2"];svsSyncStart(SVS,svsNow());svsCancel(SVS,SVS.rallies[0].id)');
      ok(d.a.js("SVS.rallies.length") === 0 && d.a.js("svsCallOf(SVS)") !== null && tap(json) === "arm", "랠리가 없어도 동시 도착이 진행 중이면 묻는다");
      const code = src("svs-render.js");
      ok(/지금 배치를 덮어쓰고, 진행 중인 랠리 · 콜 · 대기 콜 · 기록도 지웁니다/.test(code) && !/지금 배치를 덮어씁니다\./.test(code),
         "붙여넣기 안내가 랠리 · 콜 · 대기 콜 · 기록도 지운다고 미리 말한다");
      ok(/진행 중이던 랠리 · 콜 · 기록은 지웠습니다/.test(code) && /svsApplyTap\(ta\.value\)/.test(code), "[적용] 버튼은 svsApplyTap 을 거치고, 지운 것을 결과에 적는다");
    }
  }
}

// ── 16. 글자 지우기 — 이름에 무엇이 와도 마크업이 안 깨진다 ───────────────────
section("이름 이스케이프");
{
  const {a} = openAt("ko");
  a.tab("svs");
  const bad = `"><img src=x onerror=1>'&`;      // 16자 안
  a.js("svsAddCity(SVS,{x:8,y:5,side:'en',name:" + JSON.stringify(bad) + ",tag:'<i>\"',march:50})");
  a.js("svsAddCity(SVS,{x:6,y:4,side:'us',name:" + JSON.stringify(`A"B'C<D>&E`) + ",march:44})");
  a.js('SVS.pick=["c2"];svsTrigger(SVS,{city:"c1"},svsNow());svsTrigger(SVS,{side:"en",name:' + JSON.stringify("<svg/onload=1>") + ',march:40},svsNow());svsMapTap("c1",null)');
  a.js("svsDraw()");
  const all = screen(a);
  ok(!/<img|<i>"|<svg\/onload|onerror=1>/.test(all.replace(/&lt;/g, "")) && !/<img /.test(all), "꺾쇠가 태그로 안 나온다");
  ok(all.includes("&quot;&gt;&lt;img") && all.includes("A&quot;B&#39;C&lt;D&gt;&amp;E"), "따옴표 · 꺾쇠 · & 가 전부 바뀐다");
  // 속성 안에서 따옴표가 새지 않는다 — aria-label · value 를 뽑아 보면 원래 글자가 그대로 돌아온다
  const un = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const val = (a.el("svSel").innerHTML.match(/data-f="name"[^>]*? value="([^"]*)"/) || [])[1];
  ok(val !== undefined && un(val) === bad.slice(0, 16), "고치는 폼의 value 속성이 이름을 그대로 담는다", String(val));
  const aria = [...a.el("svMap").innerHTML.matchAll(/aria-label="([^"]*)"/g)].map(m => un(m[1]));
  ok(aria.some(t => t.startsWith(bad.slice(0, 16) + " [")), "지도 aria-label 속성이 안 깨진다", aria[1]);
  // 이름이 들어가는 자리를 전부 띄워 놓고 훑는다 — 동시 도착 계획 · 진행 · 카운터 · 기록 · 안내문
  {
    const b = openAt("ko");
    b.a.tab("svs");
    const nm = i => "<zz" + i + ">'\"&";
    b.a.js("(function(){var n=" + JSON.stringify([nm(1), nm(2), nm(3)]) + ";" +
      "svsAddCity(SVS,{x:8,y:5,side:'us',name:n[0],tag:'<t1>',march:44});svsAddCity(SVS,{x:6,y:4,side:'us',name:n[1],tag:'<t2>',march:60});" +
      "svsAddCity(SVS,{x:12,y:8,side:'en',name:n[2],tag:'<t3>',march:50});SVS.pick=['c1','c2'];svsDraw();})()");
    const seen = [];
    const shot = tag => { const h = screen(b.a); seen.push(tag + ":" + (/<zz\d|<t\d>/.test(h) ? "RAW" : "ok")); return h; };
    ok(/data-act="syncgo"/.test(shot("계획")), "(전제) 동시 도착 계획과 시작 버튼이 떠 있다");
    b.a.js('svsSetMode("live");svsMapTap("c3",null);svsMapTap("c3",null)');     // 랠리 + 「이미 진행 중」 안내
    shot("카운터");
    b.a.js("svsSyncStart(SVS,svsNow());svsDraw()");
    ok(/data-cc="A:c1"/.test(shot("동시 도착 진행")), "(전제) 동시 도착 콜 줄이 떠 있다");
    b.at(NOW + sec(9999)); b.a.js("svsTick()");
    ok(/id="svLog"/.test(shot("기록")), "(전제) 기록이 떠 있다");
    b.a.js('svsSetMode("edit");svsMapTap("c1",null)'); shot("고른 도시");
    b.a.js('SVS_MOVE="c1";svsDrawSel()'); shot("옮기는 중");
    b.a.js('SVS_MOVE=null;svsMapTap(null,[0,0]);SVS_FORM.name=' + JSON.stringify(nm(4)) + ';svsAddHere()'); shot("놓은 뒤 안내");
    ok(seen.every(x => x.endsWith(":ok")), "이름 · 태그의 꺾쇠가 어느 화면에서도 태그로 안 나온다", seen.join(" "));
  }
  // 태그 수가 맞는다 — 열린 g 와 닫힌 g
  const mp = a.el("svMap").innerHTML;
  ok((mp.match(/<g /g) || []).length === (mp.match(/<\/g>/g) || []).length && (mp.match(/<g /g) || []).length === 2, "지도 마크업의 짝이 맞는다");
}

// ── 17. 영어 화면 — 한글이 남지 않는다 ────────────────────────────────────
section("영어 화면");
function fill(a) {
  seed(a);
  a.js(`(function(){
    var now=svsNow();
    SVS.pick=["c1","c2"]; SVS.stagger=2;                // 우리 리더 둘
    svsTrigger(SVS,{city:"c4"},now);                    // 상대 랠리
    svsTrigger(SVS,{city:"c2",vs:SVS.rallies[0].id},now+8000);
    svsTrigger(SVS,{side:"en",name:"Ghost",march:40},now-400000);   // 곧 기록으로
    svsExpire(SVS,now+1);
    svsDraw();
  })()`);
}
const STATIC_IDS = ["tabSvs", "svTabSu", "svTabFt", "svIntro", "svLbMap", "svLbMapF", "svZf", "svAdGo", "svCavSum", "svTermsSum", "svBasisSum", "svLbClock", "svLbLeadIn", "svLbMx", "svLbRoster", "svLbGrp", "svLbName", "svLbGap", "svLbStag", "svLbBuff",
  "svExport", "svImport", "svApply", "svReset", "svLegend"];
const hangulIn = (a, ids) => ids.map(id => [id, (a.el(id).innerHTML + " " + a.el(id).placeholder).match(/[가-힣][가-힣 ·]*/g)]).filter(x => x[1]).map(x => x[0] + ":" + x[1][0]);
{
  // ① 처음부터 영어
  const {a} = openAt("en");
  a.tab("svs");
  fill(a);
  for (const mode of ["live", "edit"]) {
    a.js('svsSetMode("' + mode + '");svsDraw()');
    const left = hangulIn(a, PIECES.concat(STATIC_IDS, ["svAdName", "svAdM"]));
    ok(left.length === 0, "?lang=en 으로 열면 한글이 없다 (" + mode + ")", left.slice(0, 4).join(" | "));
  }
  // 고른 도시 · 빈 칸 · 옮기는 중 · 동시 도착 진행 중
  a.js('svsMapTap("c2",null)');
  ok(hangulIn(a, ["svSel"]).length === 0 && /Selected city/.test(a.el("svSel").innerHTML), "고른 도시 폼(영어)", hangulIn(a, ["svSel"]).join());
  a.js("svsMapTap(null,[0,0])");
  ok(hangulIn(a, ["svSel"]).length === 0 && /N corner · row 6/.test(strip(a.el("svSel").innerHTML)), "빈 칸 폼(영어)", strip(a.el("svSel").innerHTML).slice(0, 80));
  a.js('SVS_MOVE="c2";svsDrawSel()');
  ok(hangulIn(a, ["svSel"]).length === 0 && /tap an empty cell/.test(a.el("svSel").innerHTML), "옮기는 중(영어)");
  a.js('SVS_MOVE=null;SVS.rallies=[];svsSyncStart(SVS,svsNow());svsDraw()');
  ok(hangulIn(a, PIECES).length === 0 && /<b>Sync landing<\/b>/.test(a.el("svLive").innerHTML), "동시 도착 진행 중(영어)", hangulIn(a, PIECES).join());
  ok(/Castle/.test(a.el("svMap").innerHTML) && /NE wall · row 1 · slot 3/.test(a.el("svMap").innerHTML), "지도 라벨(영어)");
  ok(a.js('svsCdText("cw","zz","zz",0)') === "" && a.js('svsCdText("dep","zz","",0)') === "", "없는 랠리의 카운트다운은 빈 글자");

  // ② 한국어로 열고 English 를 누른 경로
  const k = openAt("ko");
  k.a.tab("svs");
  fill(k.a);
  ok(hangulIn(k.a, PIECES).length > 0, "(대조) 한국어 화면에는 한글이 있다");
  k.a.el("svAdM").value = ""; k.a.js("svsAdhoc()");
  ok(/행군 시간/.test(k.a.el("svAdMsg").textContent), "(대조) 즉석 랠리 안내가 한글로 떠 있다");
  k.a.setLang("en");
  ok(k.a.el("svAdMsg").textContent === "", "지나간 안내(#svAdMsg)도 언어를 바꾸면 지운다", k.a.el("svAdMsg").textContent);
  const left2 = hangulIn(k.a, PIECES.concat(STATIC_IDS, ["svAdName", "svAdM"]));
  ok(left2.length === 0, "한국어로 열고 English 를 눌러도 한글이 안 남는다", left2.slice(0, 4).join(" | "));
  ok(k.a.el("svIoMsg").textContent === "", "지나간 안내(#svIoMsg)는 언어를 바꾸면 지운다");
  k.a.setLang("ko");
  ok(/캐슬/.test(k.a.el("svMap").innerHTML) && /지도/.test(k.a.el("svLbMapF").innerHTML) && /전투/.test(k.a.el("svTabFt").innerHTML), "다시 한국어로 돌아온다");
}

// ── 18. 탭 전환 · 딥링크 ────────────────────────────────────────────────
section("탭 · 딥링크");
{
  let url = "";
  const a = boot("ko", {URL, history: {replaceState(_s, _t, u) { url = String(u); }}});   // 스텁에는 URL 이 없다 — 주소를 보려면 넣어 준다
  a.tab("svs");
  ok(/[?&]tab=svs\b/.test(url), "SvS 탭은 ?tab=svs 로 주소에 남는다", url);
  a.tab("gear");
  ok(/[?&]tab=gear\b/.test(url) && a.el("tab-svs").hidden === true && a.el("tab-gear").hidden === false, "장비 탭 딥링크는 그대로다", url);
  a.tab("comp");
  ok(!/tab=/.test(url) && a.el("tab-comp").hidden === false && a.el("tab-svs").hidden === true && a.el("tab-gear").hidden === true, "편성 탭은 주소에 안 적는다", url);
  a.tab("bogus");
  ok(a.js("GEAR_TAB") === "comp" && a.el("tab-comp").hidden === false, "모르는 탭 이름은 편성으로");
  ok(a.js('gearTabOf("svs")') === "svs" && a.js('gearTabOf("gear")') === "gear" && a.js("gearTabOf(null)") === "comp" && a.js('gearTabOf("__proto__")') === "comp", "딥링크 값은 아는 탭만 받는다");
  // 마크업
  const html = src("part1.html");
  ok(/<button id="tabComp" class="on"><\/button><button id="tabGear"><\/button><button id="tabSvs"><\/button>/.test(html), "탭 버튼 셋");
  ok(/<div id="tab-svs" hidden>/.test(html), "#tab-svs 는 처음에 감춰져 있다");
  const ids = ["svTabs", "svPSetup", "svPFight", "svPSet", "svTrig", "svNx", "svFs", "svFree", "svPetAll", "svMuteBox", "svMapS", "svMapF", "svWrap", "svMap", "svLegend", "svSel", "svLive", "svMx", "svAdName", "svAdM", "svAdGo", "svAdMsg", "svRoster",
    "svName", "svGap", "svStag", "svBuff", "svExport", "svImport", "svApply", "svReset", "svIoMsg", "svJson", "svOut", "svZo", "svZi", "svZf", "svZv"].concat(STATIC_IDS.filter(i => i !== "tabSvs"));
  const miss = ids.filter(id => !new RegExp('id="' + id + '"').test(html));
  ok(miss.length === 0, "화면 코드가 찾는 id 가 전부 마크업에 있다", miss.join(","));
  // 화면 코드가 찾는 id 를 소스에서 뽑아 반대로도 본다
  const used = [...new Set([...src("svs-render.js").matchAll(/(?:svEl|set|on|ph|lab|put|numIn)\("(sv[A-Za-z]+|tabSvs|tab-svs)"/g)].map(m => m[1]))];
  const miss2 = used.filter(id => !new RegExp('id="' + id + '"').test(html));
  ok(used.length >= 25 && miss2.length === 0, "svs-render.js 가 부르는 id " + used.length + "개가 전부 마크업에 있다", miss2.join(","));
  // 지도 상자만 굴러간다 · 표는 .xscroll
  ok(/\.svwrap\{[^}]*overflow:auto/.test(html), "지도는 자기 상자 안에서만 굴러간다(.svwrap)");
  const tables = [...src("svs-render.js").matchAll(/<table/g)].length, wrapped = [...src("svs-render.js").matchAll(/<div class="xscroll"><table/g)].length;
  ok(tables === wrapped && tables === 3, "svs-render.js 의 표 " + tables + "개(명단 · 기록)가 전부 .xscroll 안", tables + "/" + wrapped);
  // 닫는 script 태그를 주석에도 글자 그대로 쓰지 않는다
  for (const f of ["svs-data.js", "svs-engine.js", "svs-render.js"])
    ok(!/<\/script/i.test(src(f)), f + " 에 닫는 script 태그 글자가 없다");
}

// ── 결과 ───────────────────────────────────────────────────────────────
summary();
if (fail) process.exit(1);
