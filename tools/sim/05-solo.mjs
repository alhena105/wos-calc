// 솔로 행군(일반공격) 조합 점수의 독립 대조 — 엔진 코드(engine.js)를 안 보고 설계서 §2.1~§2.3 의 식만으로 다시 세웠다.
// 스킬 항은 formula.mjs(엔진과 따로 만든 버킷 산수)의 collect/prod 에 솔로 규칙 둘(§2.2 ① 스킬 데미지 계수 — 2026-12-25 부터 추가 타격(SKILL)은 서로 더하고 VSTROOP 만 저마다 곱한다 · ② 발동 병종 0%)을 얹고,
// 스탯 항은 data.js 가 아니라 test/fixtures-wiki.mjs(위키 정답지)의 원정 공격력 · 전무 파괴력으로 계산한다.
// 병종 가중(병사 1명의 공격·방어·체력·파괴력 · 2026-11-18)은 이 파일 안의 글자 표(UNIT)에서 — data.js 의 표를 읽지 않는다.
// 대조: Gen 1~최대 × 병비 5종 × 기본 스탯 5종 × 불의 수정 0·5·8 의 전 조합 점수(상대 차 ≤ 1e-9)와 1위 조합. 어긋나면 exit 1.
// --all-fc 면 불의 수정 0~8 전부(9레벨 · 시간 약 3배).
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

// ── 자기 점검 (사보타주 X27) — 스탯이 위키 정답지가 아닌 곳에서 오면 이 대조는 순환논이 된다 ──
const SELF = readFileSync(fileURLToPath(import.meta.url), "utf8");
const FIX_URL = new URL("../../test/fixtures-wiki.mjs", import.meta.url);
{
  const why = [];
  const tok = ["WIKI", "GEN"].join("_");                       // data.js 의 세대 스탯 표 이름 — 문자 그대로 쓰지 않는다
  if (SELF.includes(tok)) why.push("소스가 data.js 의 위키 스탯 표(" + tok + ")를 가리킨다");
  const tokU = ["TROOP", "T10"].join("_");                     // data.js 의 병사 능력치 표 이름 — 병종 가중은 아래 UNIT 글자 표에서만
  if (SELF.includes(tokU)) why.push("소스가 data.js 의 병사 능력치 표(" + tokU + ")를 가리킨다");
  // api 객체에서 스탯이나 엔진 솔로 계산을 꺼내 쓰는 자리
  const apiStat = new RegExp("\\bE\\s*(?:\\.|\\[\\s*[\"'`])\\s*(?:" + ["WI" + "KI", "SOLO_" + "LH", "solo" + "Score", "solo" + "Atoms", "solo" + "Stat", "solo" + "W", "TRO" + "OP"].join("|") + ")");
  // E.byId / E.HEROES 를 만지는 줄이 스탯 필드를 읽는 자리
  const apiHero = new RegExp("\\bE\\s*(?:\\.|\\[\\s*[\"'`])\\s*(?:" + ["by" + "Id", "HER" + "OES"].join("|") + ")");
  const statFld = new RegExp("\\.\\s*(?:" + ["atk", "def", "gear", "leth", "hp", "wq"].join("|") + ")\\b");
  const destr = new RegExp("\\}\\s*=\\s*E\\b");                // api 객체를 구조 분해로 꺼내면 위 두 검사가 못 본다 — 금지
  SELF.split("\n").forEach((ln, i) => {
    if (apiStat.test(ln)) why.push((i + 1) + "행: api 객체의 스탯/솔로 계산을 읽는다");
    if (apiHero.test(ln) && statFld.test(ln)) why.push((i + 1) + "행: api 영웅 객체에서 스탯 필드를 읽는다");
    if (destr.test(ln)) why.push((i + 1) + "행: api 객체를 구조 분해한다");
  });
  if (!FIX_URL.pathname.endsWith("/test/fixtures-wiki.mjs")) why.push("정답지 경로가 test/fixtures-wiki.mjs 가 아니다: " + FIX_URL.pathname);
  if (why.length) throw new Error("자기 점검 실패 (X27):\n  " + why.join("\n  "));
}
const FIX = await import(FIX_URL.href);
if (!Array.isArray(FIX.WIKI_HEROES) || FIX.WIKI_HEROES.length < 64) throw new Error("자기 점검 실패 (X27): 정답지에 WIKI_HEROES 가 없거나 짧다");
console.log("자기 점검 통과 (X27) — 스탯 출처 " + FIX_URL.pathname.split("/").slice(-2).join("/") + " · data.js 위키 스탯/엔진 솔로 계산 참조 없음");

const {api} = await import("./lib.mjs");
const {makeSim} = await import("./formula.mjs");
const E = api();
const sim = makeSim(E);
const t0 = Date.now();

// ── 스탯 (위키 정답지에서만) ──
const CLS = ["infantry", "lancer", "marksman"];
const RK = {infantry: "inf", lancer: "lan", marksman: "mar"};
const LH = 0.75;                                              // 설계서 가정 A2 — 파괴력·체력 기본 = 0.75 × 공격 기본
// 병사 1명의 능력치 — 위키 「Fire Crystal Troop Stats」 게임 화면 캡처(2024-04-12)를 이 파일에 다시 옮겼다(data.js 를 안 본다).
// [공격, 방어, 체력, 파괴력] · 인덱스 0 = 불의 수정 없음(T10 · 병영 Lv.30) · 1..8 = 불의 수정 1..8
const UNIT = {
  inf: [[10, 13, 15, 10], [11, 14, 16, 10], [12, 16, 17, 11], [13, 17, 18, 12], [13, 18, 19, 13], [14, 20, 20, 13], [14, 21, 21, 13], [15, 22, 22, 14], [15, 23, 23, 15]],
  lan: [[13, 11, 11, 14], [14, 12, 11, 15], [16, 13, 12, 16], [17, 14, 13, 17], [18, 14, 13, 18], [20, 15, 14, 19], [21, 15, 14, 20], [22, 16, 15, 21], [23, 17, 15, 22]],
  mar: [[13, 9, 9, 14], [14, 10, 10, 15], [16, 11, 11, 16], [17, 12, 12, 17], [18, 13, 12, 18], [20, 13, 13, 19], [21, 14, 13, 20], [22, 14, 14, 21], [23, 15, 14, 22]]};
const WS = {};                                                 // id → {gen, cls, a: 원정 공격%, g: 전무 원정 파괴력%}
for (const w of FIX.WIKI_HEROES) {
  if (!w.id) continue;                                         // 레어 4명 — 대상 아님
  if (w.atk !== w.def) throw new Error(w.id + ": 원정 공격% ≠ 방어% — 모델 전제(f 가 화력·버팀에서 같다)가 깨진다");
  if (w.gear && w.gear.leth !== w.gear.hp) throw new Error(w.id + ": 전무 파괴력% ≠ HP%");
  WS[w.id] = {gen: w.gen, cls: w.cls, a: w.atk, g: w.gear ? w.gear.leth : 0};
}
// 영웅 명단 · 세대 · 병종이 data.js 와 같은가 (스탯이 아니라 신원만 본다)
{
  const ids = new Set(Object.keys(WS)), dataIds = new Set(E.HEROES.map(h => h.id));
  const miss = [...dataIds].filter(id => !ids.has(id)), extra = [...ids].filter(id => !dataIds.has(id));
  if (miss.length || extra.length) throw new Error("명단 불일치 — 정답지에 없음: " + miss + " · data 에 없음: " + extra);
  for (const h of E.HEROES) { const w = WS[h.id]; if (w.gen !== h.gen || w.cls !== h.cls) throw new Error(h.id + ": 세대/병종 불일치"); }
}

// ── 스킬 (data.js 의 원정 스킬 — 영웅마다 한 번만 만든다) ──
const SK = {};
for (const h of E.HEROES) SK[h.id] = h.exp.map(e => ({h, e}));
// 규칙 ② — 위키 원문이 내 특정 병종의 공격을 발동 주체로 적은 스킬 6개 (설계서 §2.2 표). 린 Oonai Cadenza 는 넣지 않는다.
const TRIGGER = {
  "norah/Momentum": "lan", "sonya/Bounty Temptation": "lan",
  "eleonora/Soaring Flame": "inf", "gisela/Scavengeworks": "inf", "hank/Flying Sparks": "inf", "aiden/Starfire Wall": "inf",
};
for (const k of Object.keys(TRIGGER)) {
  const [id, n] = k.split("/");
  if (!SK[id] || !SK[id].some(s => s.e.n === n)) throw new Error("발동 병종 스킬을 data 에서 못 찾음: " + k);
}
// 규칙 ① — 버킷 없는 계수로 넣는 슬롯(엔진 상수를 읽는다 — 비어 있으면 ① 은 아무것도 안 더한다)
const SOLO_SET = new Set(E.SOLO_SKILL || []);
// 스킬 정의가 데이터로 같은지 — 이름(n)과 설명 문구는 빼고 수치 필드만 본다. also 는 내용 전부.
const FIELDS = ["slot", "v", "p", "pc", "k", "tgt", "bk", "partial"];
const canon = o => o == null ? null : Object.keys(o).sort().map(k => [k, o[k] && typeof o[k] === "object" ? canon(o[k]) : o[k]]);
const defKey = e => JSON.stringify(FIELDS.map(f => e[f] ?? null).concat([canon(e.also)]));

// An(일반공격 한정)은 칸 하나다 — CLAUDE.md: 리더든 조이너든 v×NA_SHARE 를 An 칸에 합산, 칸값 = 1 + NA_SHARE×Σv.
// formula.mjs 의 collect 는 An 을 스킬마다 따로 곱한다(self:<영웅>/<스킬>) — 같은 스킬끼리만 합쳐서, 서로 다른 An 스킬 둘
// (레이나 S1 · 카라 S2)이 한 조합에 들면 (1.15)² 이 되어 1.30 과 어긋난다. 랠리 대조(02)에는 그 조합이 안 나와서 드러나지 않았다.
// 그래서 An 은 collect 에 넘기지 않고 여기서 칸 하나로 더한다. 아래 단언이 이 지름길의 전제(An 이 본체에만 · also 없음)를 지킨다.
const NA = E.NA_SHARE;
for (const id in SK) for (const {e} of SK[id]) {
  if (e.also && e.also.slot === "An") throw new Error(id + "/" + e.n + ": also 에 An — An 지름길 전제가 깨졌다");
  if (e.slot === "An" && (e.also || e.off || e.v == null || e.partial || e.pc)) throw new Error(id + "/" + e.n + ": An 스킬에 also/off/null/partial/pc — 지름길 전제가 깨졌다");
}

const skillCache = new Map();
function skillTerm(ids, r, rKey) {
  const ck = rKey + "|" + ids.join(",");
  const hit = skillCache.get(ck); if (hit) return hit;
  const list = [], nonAn = []; let anSum = 0;
  for (const id of ids) for (const s of SK[id]) {
    const t = TRIGGER[id + "/" + s.e.n];
    if (t && r[t] === 0) continue;                             // ② 발동 병종 0% — 스킬 통째로 없다
    list.push(s);
    if (s.e.slot === "An") anSum += s.e.v; else nonAn.push(s);
  }
  const anBucket = 1 + NA * anSum;
  const bucket = sim.prod(sim.collect(nonAn, r)) * anBucket;  // 기존 버킷 규칙 (SKILL·VSTROOP·v:null·off 는 여기서 빠진다) + An 칸 하나
  const bucketRaw = sim.prod(sim.collect(list, r));            // 참고용 — formula.mjs 그대로(An 을 스킬마다 따로)
  // ① SKILL(추가 타격)은 전부 더해 (1 + Σ v·지분) 하나로. VSTROOP 은 (1 + n·v·지분) — 정의가 같은 스킬끼리는 더하고, 다른 스킬끼리는 곱한다
  let hitSum = 0;
  const groups = new Map();
  for (const {e} of list) {
    const parts = [e];
    if (e.also) parts.push(Object.assign({}, e, e.also, {also: null, off: e.also.off || 0}));  // also 는 본체 필드를 물려받는다(formula.mjs 와 같은 관례)
    parts.forEach((q, idx) => {
      if (!SOLO_SET.has(q.slot) || q.v == null || q.off) return;
      if (q.slot === "SKILL") { hitSum += q.v * (q.tgt ? sim.share({tgt: q.tgt, k: "dmg"}, r) : 1); return; }
      const key = defKey(e) + "#" + idx;
      const g = groups.get(key);
      if (g) { g.n++; return; }
      groups.set(key, {n: 1, v: q.v, sh: q.tgt ? sim.share({tgt: q.tgt, k: "dmg"}, r) : 1});
    });
  }
  let fac = 1 + hitSum;
  for (const g of groups.values()) fac *= 1 + g.n * g.v * g.sh;
  const out = {sk: bucket * fac, skRaw: bucketRaw * fac, nAn: list.filter(s => s.e.slot === "An").length};
  skillCache.set(ck, out);
  return out;
}

// ── 스탯 항 = 화력 × 버팀 ──
// 화력 가중 = 병력 × 공격 × 파괴력 · 버팀 가중 = 병력 × 방어 × 체력 (각각 합 1 로 나눔) — 병사 능력치는 UNIT[병종][불의 수정]
const fOf = (a, g, B) => (1 + B + a / 100) * (1 + LH * B + g / 100) / ((1 + B) * (1 + LH * B));
function weights(r, fc) {
  const n = CLS.map(c => r[RK[c]]), u = CLS.map(c => UNIT[RK[c]][fc]);
  const d = u.map((x, i) => n[i] * x[0] * x[3]), h = u.map((x, i) => n[i] * x[1] * x[2]);
  const sd = d.reduce((x, y) => x + y, 0), sh = h.reduce((x, y) => x + y, 0);
  return {fire: d.map(x => (sd > 0 ? x / sd : 0)), stay: h.map(x => (sh > 0 ? x / sh : 0))};
}
function statTerm(ids, b, w) {
  const B = b / 100; let fire = 0, stay = 0;
  ids.forEach((id, i) => {
    const x = WS[id], f = fOf(x.a, x.g, B);
    fire += w.fire[i] * f;
    stay += w.stay[i] * f;
  });
  return fire * stay;
}

// ── 대조 ──
const RATIOS = [[60, 40, 0], [50, 20, 30], [48, 4, 48], [40, 20, 40], [0, 50, 50]];
const BASES = E.SOLO_BASES, GMAX = E.soloMaxGen();
const FCS = process.argv.includes("--all-fc") ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 5, 8];
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const TOL = 1e-9;
let rows = 0, combos = 0, countBad = [], setBad = 0, maxS = 0, maxSk = 0, maxSt = 0, worst = null, top1Bad = [], tieTop = 0;
const raw = {rows: 0, max: 0, worst: null, onlyTwoAn: true, top1Bad: 0};   // 참고 — formula.mjs 의 An 처리를 그대로 썼을 때
const perRatio = {};
for (let gcap = 1; gcap <= GMAX; gcap++) {
  const pool = CLS.map(c => Object.keys(WS).filter(id => WS[id].cls === c && WS[id].gen <= gcap));
  const trios = [];
  for (const a of pool[0]) for (const b of pool[1]) for (const c of pool[2]) trios.push([a, b, c]);
  for (const ratio of RATIOS) {
    const r = E.norm(...ratio), rKey = ratio.join("/");
    const tb = E.soloTable(gcap, r);
    const pr = perRatio[rKey] = perRatio[rKey] || {rows: 0, top1: 0, top1Bad: 0, maxS: 0};
    for (const fc of FCS) for (const base of BASES) {
      combos++;
      const w = weights(r, fc);
      const eng = E.soloRank(tb, r, base, fc);
      if (eng.length !== trios.length) countBad.push(`g${gcap} ${rKey} ${base}%: 엔진 ${eng.length} vs 독립 ${trios.length}`);
      const mine = new Map();
      let top = -Infinity, topRaw = -Infinity, argRaw = null;
      for (const t of trios) {
        const q = skillTerm(t, r, rKey), st = statTerm(t, base, w), s = q.sk * st, sRaw = q.skRaw * st;
        mine.set(t.join(","), {s, sk: q.sk, st, sRaw, nAn: q.nAn});
        if (s > top) top = s;
        if (sRaw > topRaw) { topRaw = sRaw; argRaw = t.join(","); }
      }
      const ties = trios.filter(t => rel(mine.get(t.join(",")).s, top) <= TOL).map(t => t.join(","));
      if (ties.length > 1) tieTop++;
      if (eng.length && rel(mine.get(eng[0].ids.join(",")).sRaw, topRaw) > TOL) raw.top1Bad++;
      for (const row of eng) {
        const k = row.ids.join(","), m = mine.get(k);
        if (!m) { setBad++; continue; }
        rows++; pr.rows++;
        const dR = rel(m.sRaw, row.s);
        if (dR > TOL) { raw.rows++; if (m.nAn < 2) raw.onlyTwoAn = false; }
        if (dR > raw.max) { raw.max = dR; raw.worst = {gcap, ratio: rKey, base, fc, ids: k, sRaw: m.sRaw, s: row.s}; }
        const dS = rel(m.s, row.s), dSk = row.sk != null ? rel(m.sk, row.sk) : 0, dSt = row.st != null ? rel(m.st, row.st) : 0;
        if (dS > maxS) { maxS = dS; worst = {gcap, ratio: rKey, base, fc, ids: k, mine: m, eng: {s: row.s, sk: row.sk, st: row.st}}; }
        if (dS > pr.maxS) pr.maxS = dS;
        if (dSk > maxSk) maxSk = dSk;
        if (dSt > maxSt) maxSt = dSt;
      }
      pr.top1++;
      const e1 = eng.length ? eng[0].ids.join(",") : "(없음)";
      if (!ties.includes(e1)) {
        pr.top1Bad++;
        top1Bad.push({gcap, ratio: rKey, base, fc, engine: e1, engS: eng[0] && eng[0].s, mine: ties.join(" | "), myS: top, engMine: mine.get(e1) && mine.get(e1).s});
      }
    }
  }
}

// ── 요약 ──
const f6 = x => x == null ? "—" : (+x).toPrecision(10);
console.log(`설정: Gen 1~${GMAX} × 병비 ${RATIOS.length}종 × 기본 스탯 ${BASES.join("/")}% × 불의 수정 ${FCS.join("/")} = ${combos}판 · DW ${JSON.stringify(E.DW)}(스킬 항의 병종 한정 몫에만) · SOLO_SKILL [${[...SOLO_SET]}] · LH ${LH}`);
for (const [k, p] of Object.entries(perRatio))
  console.log(`  ${k.padEnd(9)} 행 ${String(p.rows).padStart(7)} · 1위 일치 ${p.top1 - p.top1Bad}/${p.top1} · 최대 상대 차 ${p.maxS.toExponential(2)}`);
console.log(`비교한 행 ${rows} · 행 수 불일치 ${countBad.length} · 엔진 조합이 독립 열거에 없음 ${setBad} · 1위 동률(독립 쪽) ${tieTop}판`);
console.log(`최대 상대 차 — 점수 ${maxS.toExponential(3)} · 스킬 항 ${maxSk.toExponential(3)} · 스탯 항 ${maxSt.toExponential(3)} (기준 ≤ ${TOL})`);
if (worst) console.log(`가장 큰 차: g${worst.gcap} ${worst.ratio} ${worst.base}% fc${worst.fc} ${worst.ids} — 독립 s ${f6(worst.mine.s)} (sk ${f6(worst.mine.sk)} · st ${f6(worst.mine.st)}) · 엔진 s ${f6(worst.eng.s)} (sk ${f6(worst.eng.sk)} · st ${f6(worst.eng.st)})`);
console.log(`1위 불일치 ${top1Bad.length}/${combos}`);
for (const x of top1Bad.slice(0, 10))
  console.log(`  g${x.gcap} ${x.ratio} ${x.base}% fc${x.fc}: 엔진 ${x.engine} (엔진 s ${f6(x.engS)} · 독립 s ${f6(x.engMine)}) vs 독립 ${x.mine} (${f6(x.myS)})`);
for (const x of countBad.slice(0, 5)) console.log("  행 수: " + x);
console.log(`참고 — formula.mjs 의 An 처리(스킬마다 따로 곱함) 그대로면: 차이 > ${TOL} 인 행 ${raw.rows} · 최대 ${raw.max.toExponential(3)} · 1위 불일치 ${raw.top1Bad}/${combos} · ` +
  (raw.rows ? (raw.onlyTwoAn ? "전부 서로 다른 An 스킬 둘(레이나 S1 + 카라 S2)이 든 조합" : "An 둘이 아닌 조합도 있다 — 다른 원인!") : "차이 없음"));
if (raw.worst) console.log(`  예: g${raw.worst.gcap} ${raw.worst.ratio} ${raw.worst.base}% ${raw.worst.ids} — formula.mjs 그대로 ${f6(raw.worst.sRaw)} · 엔진 ${f6(raw.worst.s)} (비 ${f6(raw.worst.sRaw / raw.worst.s)} = 1.15²/1.30)`);
console.log(`소요 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
const fail = maxS > TOL || top1Bad.length > 0 || countBad.length > 0 || setBad > 0;
console.log(fail ? "❌ 불일치 있음" : "✅ 독립 구현과 엔진 일치");
process.exitCode = fail ? 1 : 0;
