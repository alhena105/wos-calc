// 진짜 브라우저에서 도는 검사. 판정 로직이나 UI 문구를 건드렸으면 돌린다.
//   node test/browser.mjs
//
// playwright 가 없으면 실패가 아니라 건너뛴다(exit 0). 설치는 프로젝트 루트에서:
//   npm i -D playwright        (브라우저 바이너리는 ms-playwright 캐시에 이미 있으면 재사용)
// 실행 파일을 직접 지정하려면: PW_CHROME=/path/to/chrome node test/browser.mjs
import {fileURLToPath, pathToFileURL} from "node:url";
import {dirname, join} from "node:path";
import {existsSync, readdirSync} from "node:fs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = pathToFileURL(join(ROOT, "index.html")).href;

let chromium;
try { ({chromium} = await import("playwright")); }
catch {
  console.log("⏭  playwright 가 없어 건너뜁니다.  npm i -D playwright  로 설치하세요.");
  process.exit(0);
}

// 실행 파일 결정: PW_CHROME > 리눅스 CI 의 /opt/pw-browsers > playwright 기본 경로
function execPath() {
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const pool = "/opt/pw-browsers";
  if (existsSync(pool)) {
    const dir = readdirSync(pool).filter(d => d.startsWith("chromium-")).sort().pop();
    if (dir) {
      const bin = join(pool, dir, "chrome-linux", "chrome");
      if (existsSync(bin)) return bin;
    }
  }
  return undefined; // playwright 가 알아서 찾게 둔다
}

// ── 미니 러너 ──────────────────────────────────────────────────────────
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
function section(t) { console.log("\n── " + t + " " + "─".repeat(Math.max(0, 58 - t.length))); }

const browser = await chromium.launch({executablePath: execPath()});
const errors = [];
const ctx = await browser.newContext();
ctx.on("weberror", e => errors.push(String(e.error())));
// 편성 탭은 마지막 편성을 localStorage 에 두고 다음에 열 때 되살린다(2026-11-11). 이 컨텍스트의 페이지들은 저장소를 같이 쓰므로,
// 그대로 두면 앞 페이지가 남긴 편성으로 뒤 페이지가 열려 검사끼리 물린다 → 열 때마다 지운다. 저장·복원 자체는 아래 별도 컨텍스트에서 본다.
const COMP_KEY = "wos-calc:comp:v1";
await ctx.addInitScript(k => { try { localStorage.removeItem(k); } catch (e) {} }, COMP_KEY);

async function open(query, c = ctx) {
  const page = await c.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(PAGE + (query || ""));
  // ?tab=gear 로 열면 편성 탭이 감춰져 있으므로 "보인다"가 아니라 "붙었다"를 기다린다
  await page.waitForSelector("#out h2", {state: "attached"});
  return page;
}
// 병비 세 칸을 채우고 재계산을 기다린다
async function setRatio(page, prefix, v) {
  for (let i = 0; i < 3; i++) await page.fill("#" + prefix + (i + 1), String(v[i]));
  await page.waitForTimeout(50);
}
const outText = page => page.textContent("#out");

// ── 1. 기본 렌더 ───────────────────────────────────────────────────────
section("기본 렌더 (한국어)");
const ko = await open();
const koOut = await outText(ko);
// ④ 는 리더가 병종 전용·주기형 스킬을 들고 있을 때만 나온다. 기본 리더 조합엔 없으므로
// 항상 나오는 것만 본다 (unit.mjs 의 섹션 목록과 같은 기준).
// 2026-11-11: 조이너 안내가 맨 위로 올라왔고 번호는 화면 순서대로 다시 매긴다 → 제목으로 본다.
for (const sec of ["조이너 안내", "리더 구성", "SkillMod 칸 진단", "위젯"])
  ok(koOut.includes(sec), "섹션 " + sec + " 렌더");
{
  const heads = await ko.evaluate(() => [...document.querySelectorAll("#out h2")].map(h => h.textContent.trim()));
  ok(/^① 조이너 안내/.test(heads[0] || ""), "조이너 안내가 결과 맨 위 섹션이다", heads.map(h => h.slice(0, 12)).join(" | "));
  ok(heads.every((h, i) => h.startsWith("①②③④⑤⑥⑦"[i])), "섹션 번호가 화면 순서대로 매겨진다", heads.map(h => h.slice(0, 2)).join(""));
}
ok(errors.length === 0, "로드 중 에러 없음", errors.join(" | "));

// ── 2. 시트 판정 4상태 ─────────────────────────────────────────────────
section("시트 판정 4상태");
const CASES = [
  {name: "ban",     en: [60, 40, 0],  mine: [50, 0, 50],  expect: "금지 편성"},
  {name: "counter", en: [40, 0, 60],  mine: [60, 40, 0],  expect: "추천 카운터에 해당"},
  {name: "silent",  en: [60, 40, 0],  mine: [40, 40, 20], expect: "표에 없음"},
  {name: "noRow",   en: [34, 33, 33], mine: [40, 20, 40], expect: "해당 행 없음"},
];
for (const c of CASES) {
  await setRatio(ko, "r", c.mine);
  await setRatio(ko, "e", c.en);
  const t = await outText(ko);
  ok(t.includes(c.expect), "판정 " + c.name + " → \"" + c.expect + "\"",
     "상대 " + c.en.join("/") + " 내 " + c.mine.join("/"));
}
// 걷어낸 3채널 지표가 화면에 되살아나지 않았는지
{
  const t = await outText(ko);
  ok(!/참고 지표|대보병 화력|밴드 임계/.test(t), "3채널 지표 흔적 없음",
     (t.match(/참고 지표|대보병 화력|밴드 임계/g) || []).join(","));
}

// 수비는 같은 표를 반대로 읽는다 — 내 개리슨이 행 키, 들어오는 랠리가 비교 대상
await ko.click("#mDef");
await setRatio(ko, "r", [60, 40, 0]);      // 내 개리슨 60/40
await setRatio(ko, "e", [40, 20, 40]);     // 정석 카운터가 들어온다
ok(/정석 카운터가 왔습니다/.test(await outText(ko)), "수비: 추천 카운터가 오면 위협으로 표시");
await setRatio(ko, "e", [50, 0, 50]);      // 밴드 편성이 들어온다
ok(/금지 편성으로 왔습니다/.test(await outText(ko)), "수비: 밴드 편성이 오면 유리로 표시");
await setRatio(ko, "e", [40, 40, 20]);     // 표가 언급하지 않는 편성
{
  const t = await outText(ko);
  ok(/표에 없음/.test(t), "수비: 표가 침묵하면 판단 유보");
  // 문구에 "안전"이라는 낱말 자체는 나온다 — '"안전"이 아니라 "표에 없음"입니다' 로.
  // 그러니 낱말 유무가 아니라 그 경고가 붙어 있는지를 본다 (unit.mjs 와 같은 기준).
  ok(/"안전"이 아니라 "표에 없음"입니다/.test(t), "수비 silent 에 '안전이 아니다' 경고가 붙는다");
  ok(!/막아낼 수 있|안전합니다|문제 없습니다/.test(t), "수비: 침묵을 안전으로 렌더링하지 않는다");
}
await ko.click("#mAtk");
await setRatio(ko, "r", [40, 20, 40]);
await setRatio(ko, "e", [60, 40, 0]);
await ko.waitForTimeout(80);

// ── 2.5 초상 픽커 ──────────────────────────────────────────────────────
section("초상 픽커");
await ko.click("#pLan > summary");
await ko.waitForTimeout(60);
ok(await ko.isVisible("#gLan .pk[data-id='karol']"), "픽커를 열면 후보가 보인다");
await ko.click("#gLan .pk[data-id='karol']");
await ko.waitForTimeout(80);
ok(await ko.evaluate(() => document.getElementById("hLan").value) === "karol",
   "초상을 누르면 숨은 select 값이 바뀐다");
ok(!(await ko.evaluate(() => document.getElementById("pLan").open)), "고르면 픽커가 닫힌다");
ok(/카롤/.test(await outText(ko)), "고른 영웅이 결과에 반영된다");
{
  const broken = await ko.evaluate(() =>
    [...document.querySelectorAll(".pgrid img.hpic")].filter(i => i.complete && i.naturalWidth === 0).length);
  ok(broken === 0, "픽커 초상이 깨지지 않는다", broken + "개 깨짐");
}
// 고르면 픽커가 닫히므로(위에서 검사했다) 원복하려면 다시 열어야 한다
await ko.click("#pLan > summary");
await ko.waitForTimeout(60);
await ko.click("#gLan .pk[data-id='mia']");
await ko.waitForTimeout(60);

// ── 3. 입력 보조 ───────────────────────────────────────────────────────
section("프리셋 · 합계 경고");
await ko.click("#rPre .chip:has-text('60/40')");
await ko.waitForTimeout(50);
const preset = await ko.evaluate(() => [r1.value, r2.value, r3.value].join("/"));
ok(preset === "60/40/0", "프리셋 60/40 → 보60·창40·궁0", preset);
await setRatio(ko, "r", [60, 40, 20]);
ok((await ko.textContent("#rSum")).includes("120"), "합이 100이 아니면 경고");
await setRatio(ko, "r", [48, 4, 48]);
ok((await ko.textContent("#rSum")).trim() === "", "합이 100이면 경고 없음");

// ── 3.5 장비 탭 ────────────────────────────────────────────────────────
section("장비 탭");
await ko.click("#tabGear");
await ko.waitForTimeout(80);
ok(await ko.isVisible("#tab-gear"), "탭을 누르면 장비 탭이 보인다");
ok(!(await ko.isVisible("#tab-comp")), "편성 탭은 감춰진다");
ok(/tab=gear/.test(ko.url()), "URL 에 ?tab=gear 가 붙는다", ko.url());
// 아무것도 입력하지 않았으면 계획 대신 안내가 나와야 한다.
// 첫 화면에 36스텝·미스릴 1800 짜리 가짜 계획이 떠 있던 것을 Orca 브라우저에서 잡았다.
await ko.evaluate(() => {
  document.querySelectorAll("#gGrid input").forEach(i => { i.value = ""; });
  document.querySelector("#gGrid input").dispatchEvent(new Event("input", {bubbles: true}));
});
await ko.waitForTimeout(80);
{
  const t = await ko.textContent("#tab-gear");
  ok(/보유 장비를 입력하세요/.test(t), "입력이 없으면 안내가 나온다");
  ok(!(await ko.evaluate(() => !!document.getElementById("gSteps"))), "입력이 없으면 순서표가 없다");
  ok(await ko.evaluate(() => document.getElementById("gBudgetBox").hidden), "입력이 없으면 예산 슬라이더를 감춘다");
  ok(/좌우 사이클/.test(t) && /되돌릴 수 없는 것/.test(t), "참조표와 경고는 입력 전에도 보인다");
}
// 픽스처와 같은 입력을 넣으면 픽스처와 같은 총계가 나와야 한다
const FIX = {
  infantry: {helmet: [11, 1], gauntlet: [15, 61], belt: [15, 60], boots: [11, 2]},
  marksman: {helmet: [13, 59], gauntlet: [11, 1], belt: [11, 1], boots: [13, 59]},
  lancer:   {helmet: [13, 40], gauntlet: [11, 3], belt: [11, 1], boots: [13, 40]},
};
for (const t of Object.keys(FIX)) for (const sl of Object.keys(FIX[t])) {
  await ko.fill("#gm_" + t + "_" + sl, String(FIX[t][sl][0]));
  await ko.fill("#gl_" + t + "_" + sl, String(FIX[t][sl][1]));
}
await ko.fill("#gWk", "12");
await ko.waitForTimeout(120);
{
  const t = await ko.textContent("#gOutTop");
  ok(/1560/.test(t), "총 미스릴 1560", t.replace(/\s+/g, " ").slice(0, 120));
  ok(/\+1020/.test(t), "원정 +1020%p");
  ok(/130/.test(t), "주당 12 → 130주");
  const b = await ko.textContent("#gOutBot");
  ok(/Lv\.40\(탐험\) → Lv\.60/.test(b.replace(/\s+/g, " ")), "통행료 표기 Lv.40(탐험) → Lv.60");
  // 스텝 수는 GEAR_AXIS_SUB 에 따라 바뀐다. 상수로 박지 말고 엔진과 화면이 맞는지를 본다.
  const {rows, want} = await ko.evaluate(() => ({
    rows: document.querySelectorAll("#gSteps tbody tr:not(.gband)").length,
    want: gearPlan(gearInput()).steps.length,
  }));
  ok(rows === want && rows > 12, "순서표 행 수가 엔진 스텝 수와 같다", rows + " vs " + want);
  // 단계 띠 — 이 표의 1순위가 효율이 아니라 단계라는 걸 화면이 말해야 한다
  {
    const bands = await ko.evaluate(() =>
      [...document.querySelectorAll("#gSteps tbody tr.gband")].map(e => e.textContent.trim()));
    ok(bands.length >= 2 && bands[0].includes("+20"), "순서표에 단계 띠가 붙는다", bands.join(" / "));
    const back = await ko.evaluate(() => {
      const st = [...document.querySelectorAll("#gSteps tbody tr")].filter(r => r.classList.contains("gband"));
      return st.map(e => e.textContent.trim());
    });
    const num = back.map(x => parseInt(x.replace(/[^0-9]/g, ""), 10)).filter(n => !isNaN(n));
    ok(num.every((n, i) => !i || n > num[i - 1]), "단계 띠가 오름차순이다", back.join(" / "));
  }
  const lo = await ko.evaluate(() => document.querySelectorAll("#gSteps tbody tr.dead").length);
  ok(lo === 4, "맨 뒤 완성용 4행이 흐리게 표시된다", String(lo));
  ok(/맨 마지막 — 완성용/.test(await ko.textContent("#gOutBot")), "완성용 안내가 붙는다");
  // ⑤ 원본 우선순위표에 1~32 번호가 다 찍혀야 한다
  {
    const ns = await ko.evaluate(() =>
      [...document.querySelectorAll("#gOutBot .ono.on")].map(e => +e.textContent).sort((a, b) => a - b));
    ok(ns.length === 32 && ns[0] === 1 && ns[31] === 32 && new Set(ns).size === 32,
       "우선순위표에 번호 1~32 가 전부 찍힌다", ns.length + "개 " + ns.slice(0, 5).join(","));
    const blank = await ko.evaluate(() => document.querySelectorAll("#gOutBot .ono:not(.on)").length);
    ok(blank === 16, "번호 없는 칸이 16개 (보병 8 + 창병 8 · 궁병은 0)", String(blank));
    const done = await ko.evaluate(() => document.querySelectorAll("#gOutBot td.cdone").length);
    ok(done > 0, "이미 지난 칸에 ✓ 가 붙는다", String(done));
  }
  ok(/필수/.test(await ko.textContent("#gGridLegend")) && /추천/.test(await ko.textContent("#gGridLegend")),
     "범례가 필수·추천·통행료로 나뉜다", await ko.textContent("#gGridLegend"));
}
// 예산 슬라이더 — 줄이면 표가 짧아진다
await ko.evaluate(() => { const b = gBudget; b.value = "60"; b.dispatchEvent(new Event("input", {bubbles: true})); });
await ko.waitForTimeout(80);
{
  const rows = await ko.evaluate(() => document.querySelectorAll("#gSteps tbody tr:not(.gband)").length);
  ok(rows === 4, "예산 60 이면 4행만 남는다", String(rows));
  // 예산 슬라이더는 앞에서 자르는 게 아니라 그 예산 안 최선을 정확히 푼다
  ok(/최선의 조합/.test(await ko.textContent("#gBudgetN")), "예산 안내가 '최선의 조합'이라고 말한다",
     await ko.textContent("#gBudgetN"));
  {
    const cmp = await ko.evaluate(() => {
      const p = gearPlan(gearInput()), b = 300;
      let tr = 0; p.steps.forEach(s => { if (s.cumMithril <= b) tr += s.useful; });
      return {exact: gearBudgetPick(p.steps, b).value, trunc: tr};
    });
    ok(cmp.exact >= cmp.trunc, "예산 300 에서 정확해가 순서 자르기 이상", JSON.stringify(cmp));
  }
}
await ko.evaluate(() => { const b = gBudget; b.value = b.max; b.dispatchEvent(new Event("input", {bubbles: true})); });
await ko.waitForTimeout(80);
// 체크박스 → 진행률
await ko.click("#gSteps tbody tr:not(.gband) .gchk");
await ko.waitForTimeout(80);
ok(/체크 완료/.test(await ko.textContent("#gOutTop")), "체크하면 진행률이 요약에 뜬다");
// 마스터리 상한 경고 — 계산은 그대로 진행한다
// 마스터리는 돌파에만 걸린다. M11 은 Lv.20 을 뚫을 수 있고 Lv.40 은 못 하므로 +39 까지 정상이다.
// (예전에는 상한을 +20 으로 잡아 게임에서 멀쩡한 M11/+39 에 경고가 떴다.)
await ko.fill("#gm_infantry_helmet", "11");
await ko.fill("#gl_infantry_helmet", "39");
await ko.waitForTimeout(80);
ok((await ko.textContent("#gGridWarn")).trim() === "", "M11 / +39 는 경고가 없다",
   await ko.textContent("#gGridWarn"));
await ko.fill("#gl_infantry_helmet", "40");
await ko.waitForTimeout(80);
ok(/상한 \+39/.test(await ko.textContent("#gGridWarn")), "M11 / +40 은 상한 +39 초과로 경고",
   await ko.textContent("#gGridWarn"));
await ko.fill("#gl_infantry_helmet", "90");
await ko.waitForTimeout(80);
ok(/상한을 넘는/.test(await ko.textContent("#gGridWarn")), "마스터리 상한 초과 경고");
ok((await ko.textContent("#gOutBot")).length > 200, "경고가 떠도 계산은 계속된다");
await ko.fill("#gl_infantry_helmet", "1");
await ko.waitForTimeout(80);
// 총액이 줄었다 돌아오면 예산도 따라와야 한다 — 안 그러면 슬라이더가 낮은 값에 눌러앉아
// 스텝이 계속 감춰진다. Orca 브라우저에서 실제로 그렇게 잡혔다.
{
  const back = await ko.evaluate(() => ({
    rows: document.querySelectorAll("#gSteps tbody tr:not(.gband)").length,
    want: gearPlan(gearInput()).steps.length,
  }));
  ok(back.rows === back.want, "총액이 회복되면 예산 슬라이더도 따라와 전체가 돌아온다",
     back.rows + " vs " + back.want);
}
// 경고·한계는 접지 않고 전부 노출
{
  const n = await ko.evaluate(() => document.querySelectorAll("#gOutBot .callout li").length);
  ok(n >= 7, "경고 3 + 한계 4 가 모두 목록으로 노출", String(n));
  ok((await ko.evaluate(() => document.querySelectorAll("#gOutBot details").length)) === 0,
     "접어두지 않았다");
}
// 병비 합이 100이 아니면 경고 — 장비 쪽은 정규화하지 않으므로 두 축 무게가 실제로 틀어진다
await ko.fill("#ga2", "40");
await ko.waitForTimeout(80);
ok(/합이/.test(await ko.textContent("#gaSum")), "공격 병비 합계 경고", await ko.textContent("#gaSum"));
await ko.fill("#ga2", "4");
await ko.waitForTimeout(80);
ok((await ko.textContent("#gaSum")).trim() === "", "합이 100이면 경고 없음");

// 카드 그리드 — 화면 순서는 보 → 창 → 궁 (엔진 타이브레이크와 별개)
{
  const rows = await ko.evaluate(() =>
    [...document.querySelectorAll(".gsec>h4")].map(h => h.firstElementChild.nextSibling.textContent.trim()));
  ok(rows.join(",") === "보병,창병,궁병", "카드 행이 보 → 창 → 궁", rows.join(","));
  const cards = await ko.evaluate(() => document.querySelectorAll(".gcard").length);
  ok(cards === 12, "카드 12장", String(cards));
  // 병종 한 칸 안에서 2×2 — 고글·장갑 / 벨트·신발. 좌(고글·벨트)가 세로로 맞아야 한다.
  {
    const lay = await ko.evaluate(() => {
      const cs = [...document.querySelectorAll(".gsec")[0].querySelectorAll(".gcard")];
      const top = cs[0].getBoundingClientRect().top;
      return {
        cols: getComputedStyle(cs[0].parentElement).gridTemplateColumns.split(" ").length,
        row1: cs.filter(c => Math.abs(c.getBoundingClientRect().top - top) < 2).length,
        leftAligned: Math.abs(cs[0].getBoundingClientRect().left - cs[2].getBoundingClientRect().left) < 2,
      };
    });
    ok(lay.cols === 2 && lay.row1 === 2, "병종 한 칸이 2열 × 2줄", JSON.stringify(lay));
    ok(lay.leftAligned, "고글과 벨트(좌 계열)가 같은 열에 선다");
  }
  // 트랙이 입력을 따라 갱신되는가 — 카드를 다시 만들지 않고 트랙만 갈아끼운다
  await ko.fill("#gl_lancer_belt", "85");
  await ko.waitForTimeout(80);
  const t85 = await ko.textContent("#gt_lancer_belt");
  ok(/Lv\.85/.test(t85) && /Lv\.100/.test(t85), "레벨을 바꾸면 트랙이 따라간다", t85.replace(/\s+/g, " "));
  // 타이핑 중 포커스가 유지돼야 한다 (카드를 통째로 다시 만들면 여기서 깨진다)
  ok(await ko.evaluate(() => document.activeElement.id) === "gl_lancer_belt",
     "트랙이 갱신돼도 입력 포커스가 유지된다", await ko.evaluate(() => document.activeElement.id));
  await ko.fill("#gl_lancer_belt", "1");
  await ko.waitForTimeout(80);
}

// 접근명 — 그리드 24칸과 체크박스에 이름이 붙어 있어야 한다
{
  const noName = await ko.evaluate(() =>
    [...document.querySelectorAll("#gGrid input, .gchk")].filter(i => !i.getAttribute("aria-label")).length);
  ok(noName === 0, "그리드 입력과 체크박스에 aria-label 이 있다", noName + "개 누락");
}

// 표 칸이 두 줄로 접히지 않는다.
// 배포본에서 순서표의 "보병 고글" 이 접혔고(작업 칸이 폭을 다 먹어 조각 칸이 71px),
// 그걸 nowrap 으로 고치면서 예외를 .note 전체로 너무 넓게 줘서 이번엔 좌우 칸의 "방어" 가
// 24px 안에서 방/어 로 쪼개졌다(한글은 음절 사이에서 끊긴다). 둘 다 여기서 잡는다.
//
// 검사 단위가 중요하다:
//  - 칸 단위로 높이를 보면 패딩을 접힘으로 오인한다
//  - 뱃지가 섞인 칸은 getClientRects() 가 여러 개라 칸 단위 Range 로는 판정이 안 된다
//  - 자식이 있는 칸을 빼면 좌우 칸(<div class="note">)을 놓친다  ← 실제로 놓쳤다
//  → 표 안의 텍스트 노드마다 Range 로 줄 수를 센다. 일부러 접히는 .work/.cap 만 뺀다.
for (const w of [1400, 1024, 800, 600, 390, 320]) {
  const r = await ko.evaluate(width => {
    const st = document.createElement("style");
    st.id = "pwnarrow"; st.textContent = "html{width:" + width + "px!important}";
    document.head.appendChild(st);
    const bad = [];
    document.querySelectorAll("#tab-gear table").forEach(tb => {
      const tw = document.createTreeWalker(tb, NodeFilter.SHOW_TEXT);
      for (let n; (n = tw.nextNode());) {
        if (!n.textContent.trim()) continue;
        let skip = false;
        for (let e = n.parentElement; e && e !== tb; e = e.parentElement)
          if (e.classList.contains("work") || e.classList.contains("cap")) skip = true;
        if (skip) continue;
        const g = document.createRange(); g.selectNodeContents(n);
        if (new Set([...g.getClientRects()].map(x => Math.round(x.top))).size > 1)
          bad.push((tb.id || "table") + " [" + n.textContent.trim().slice(0, 14) + "]");
      }
    });
    const body = document.body.scrollWidth;
    st.remove();
    return {body, bad: [...new Set(bad)]};
  }, w);
  ok(r.bad.length === 0, w + "px 에서 표 안 글자가 접히지 않는다", r.bad.slice(0, 4).join(" / "));
  ok(r.body <= w + 2, w + "px 에서 본문이 가로로 넘치지 않는다", r.body + "px");
}

// 편성 탭으로 돌아가면 밴드 판정이 그대로다
await ko.click("#tabComp");
await ko.waitForTimeout(80);
ok(await ko.isVisible("#tab-comp"), "편성 탭으로 돌아온다");

// 넘침 검사는 오랫동안 장비 탭에만 걸려 있었다. 배포본을 390px 로 열어 보니
// **편성 탭**의 ⑤ 순위표(자연폭 368px)와 ② 칸 진단표가 본문을 통째로 밀고 있었다
// (390px 에서 본문 401px). 장비 탭이 .xscroll 로 푼 문제를 편성 탭만 안 풀고 있었다.
// 2026-09-13 육안 검증에서 발견. 두 탭 다 검사한다.
// ⚠️ 이 검사는 오랫동안 「↘ 장당 한계 배율」 문단이 **없는** 상태만 지나갔다 — 이 시점 편성이
// 제로니모·미아·알론소 60/40/0 이라 겹치는 영웅이 없어서다(2026-09-14 검증에서 지적).
// 실제 위험은 없었지만(문단은 세로로만 자란다) 검사가 안 덮는 자리였다. 겹침 편성으로 바꿔 둔다.
await ko.evaluate(() => {
  const set = (id, v) => {
    const e = document.getElementById(id);
    e.value = v;
    e.dispatchEvent(new Event("change"));
  };
  set("gcap", "7"); set("hInf", "jeronimo"); set("hLan", "mia"); set("hMar", "gwen");
});
await setRatio(ko, "r", [48, 4, 48]);
ok(/↘/.test(await outText(ko)),
   "겹침 편성에서 장당 한계 배율 문단이 뜬다 (아래 넘침 검사가 이 상태를 지나간다)");

for (const w of [1400, 768, 430, 390, 360, 320]) {
  const r = await ko.evaluate(width => {
    const st = document.createElement("style");
    st.id = "pwnarrow2"; st.textContent = "html{width:" + width + "px!important}";
    document.head.appendChild(st);
    const body = document.body.scrollWidth;
    // 어느 표가 범인인지 같이 남긴다 — .xscroll 안이면 굴러도 되므로 뺀다
    // html{width:N} 로 폭을 흉내내므로 clientWidth 는 안 따라온다 — 주입한 폭을 기준으로 본다
    const cw = width, guilty = [];
    document.querySelectorAll("#tab-comp table").forEach(t => {
      if (t.closest(".xscroll")) return;
      if (t.getBoundingClientRect().right > cw + 1)
        guilty.push([...t.querySelectorAll("thead th")].map(x => x.innerText.trim()).join("/").slice(0, 40));
    });
    st.remove();
    return {body, guilty};
  }, w);
  ok(r.body <= w + 2, "편성 탭 " + w + "px 에서 본문이 가로로 넘치지 않는다",
     r.body + "px" + (r.guilty.length ? " · 범인: " + r.guilty.join(" | ") : ""));
}
// 위 검사는 「병종 전용 · 주기형 스킬 판정」 섹션이 **없는** 편성만 지나갔다(제로니모·미아·그웬에는 병종 전용 스킬이 없다).
// 그 섹션의 「실제 병종 메커니즘」 안내에는 표가 셋 있는데 .xscroll 밖이어서, 영어 화면 320px 에서 병종 스탯 표가 본문을 25px 밀고 있었다
// (2026-11-13 · 아모세 리더로 화면을 확인하다 발견). 병종 전용 스킬을 가진 리더로, 진짜 뷰포트에서, 한·영 둘 다 본다 — 영어가 더 넓다.
for (const [lang, q] of [["한국어", ""], ["영어", "?lang=en"]]) {
  const p = await open(q);
  await p.evaluate(() => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("gcap", "4"); set("hInf", "ahmose"); set("hLan", "reina"); set("hMar", "lynn");
  });
  await setRatio(p, "r", [60, 40, 0]);
  ok((await p.evaluate(() => document.querySelectorAll("#out .callout table.hgrid").length)) === 3,
     lang + " — 병종 전용 스킬 리더(아모세)면 병종 메커니즘 안내의 표 셋이 뜬다 (아래 넘침 검사가 이 상태를 지나간다)");
  for (const w of [430, 390, 360, 320]) {
    await p.setViewportSize({width: w, height: 800});
    const r = await p.evaluate(() => {
      const cw = document.documentElement.clientWidth, guilty = [];
      document.querySelectorAll("#tab-comp table").forEach(t => {
        if (t.closest(".xscroll")) return;
        if (t.getBoundingClientRect().right > cw + 1) guilty.push([...t.querySelectorAll("thead th")].map(x => x.innerText.trim()).join("/").slice(0, 40));
      });
      return {body: document.documentElement.scrollWidth, cw, guilty};
    });
    ok(r.body <= r.cw + 2, lang + " — 병종 전용 섹션이 뜬 편성도 " + w + "px 에서 본문이 가로로 넘치지 않는다",
       r.body + "px / " + r.cw + "px" + (r.guilty.length ? " · 범인: " + r.guilty.join(" | ") : ""));
  }
  await p.close();
}
ok(!/tab=gear/.test(ko.url()), "URL 에서 tab=gear 가 빠진다", ko.url());
ok(/①/.test(await outText(ko)), "편성 결과가 그대로 있다");

// ── 3.7 조이너 안내 — 시트 카드 · 계산 카드 (2026-11-11) ────────────────
// 지금 편성은 제로니모·미아·그웬 48/4/48 Gen 7 — 시트가 노라를 3칸 적은 행이다.
section("조이너 안내 — 시트 카드 · 계산 카드");
{
  const j = await ko.evaluate(() => {
    const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
    const names = s => qa(s).map(e => e.textContent.replace(/^\d/, "").trim());
    const box = s => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return {l: r.left, r: r.right, t: r.top, b: r.bottom}; };
    return {
      sheet: names('#sheet .srow [data-k="main"] .hc'), rec: names("#rec > p > b .hc"),
      cmp: !!q("#cmp"), cmpText: q("#cmp") ? q("#cmp").textContent : "",
      broken: qa("#out img.hpic").filter(i => i.complete && i.naturalWidth === 0).length,
      // 칩 줄만 flex 여야 한다 — 설명 문단의 굵은 글씨까지 flex 가 되면 줄이 깨진다(실제로 그렇게 됐다)
      flexB: qa("#out .jcard p.cap b, #out .jcard p.note b").filter(b => getComputedStyle(b).display === "flex").length,
      chipFlex: getComputedStyle(q("#rec > p > b")).display,
      open: ["single", "how", "tips"].map(id => q("#" + id) ? q("#" + id).open : null),
      sb: box("#sheet"), rb: box("#rec"),
    };
  });
  // Gen 7 행의 4번 칸은 시트 원문이 "Norah/Patrick" 이다 — 한 칸에 두 이름이 그대로 보여야 한다
  ok(j.sheet.join() === "노라,노라,노라,노라/패트릭", "시트 카드가 시트 칸을 그대로 싣는다 (노라 3칸 + 노라/패트릭 칸)", j.sheet.join(","));
  ok(j.rec.length === 4 && j.rec.filter(x => x === "노라").length < 3, "계산 카드는 네 명을 따로 고른다 (노라 3장을 쌓지 않는다)", j.rec.join(","));
  ok(j.cmp && /칸 중/.test(j.cmpText), "시트 vs 계산 비교 문단이 뜬다");
  ok(j.broken === 0, "카드의 초상이 깨지지 않는다", j.broken + "개");
  ok(j.flexB === 0 && j.chipFlex === "flex", "칩 줄만 flex 고 설명 문단의 굵은 글씨는 그대로다", "문단 속 flex " + j.flexB + " · 칩 줄 " + j.chipFlex);
  ok(j.open.every(x => x === false), "순위표 · 계산 방식 · 시트 머리말은 접힌 채로 뜬다", j.open.join(","));
  ok(j.sb && j.rb && j.rb.l >= j.sb.r - 1 && Math.abs(j.rb.t - j.sb.t) < 4, "넓은 화면에서는 시트 카드와 계산 카드가 나란히 선다",
     j.sb && j.rb ? "시트 " + Math.round(j.sb.l) + "~" + Math.round(j.sb.r) + " · 계산 " + Math.round(j.rb.l) + "~" + Math.round(j.rb.r) : "카드 없음");
  // 접힌 것은 눌러야 열린다
  await ko.click("#how > summary");
  ok(await ko.evaluate(() => document.getElementById("how").open), "「계산 방식과 한계」를 누르면 펼쳐진다");
  ok(await ko.isVisible("#how .callout"), "펼치면 감소 계열 안내가 보인다");
  await ko.click("#how > summary");
  // 숫자를 고친 직후의 첫 클릭이 삼켜지지 않는다 — 입력칸에서 포커스가 빠질 때 오는 change 가 결과를 통째로 다시 그리면
  // 누르던 요소가 사라진다. 결과가 같으면 다시 그리지 않으므로 살아 있어야 한다.
  await ko.fill("#r3", "48");
  await ko.click("#single > summary");
  ok(await ko.evaluate(() => document.getElementById("single").open), "병비 칸을 만진 직후에도 순위표 접기가 첫 클릭에 열린다");
  // 열어 둔 접기는 입력이 바뀌어 다시 그려져도 열린 채다
  await setRatio(ko, "r", [50, 2, 48]);
  ok(await ko.evaluate(() => document.getElementById("single").open), "병비를 바꿔도 열어 둔 순위표는 열린 채다");
  await ko.click("#single > summary");
  await setRatio(ko, "r", [48, 4, 48]);
  ok(!(await ko.evaluate(() => document.getElementById("single").open)), "닫아 둔 접기는 닫힌 채다");

  // 좁은 화면에서는 위아래로 쌓인다
  await ko.setViewportSize({width: 390, height: 900});
  const m = await ko.evaluate(() => { const b = id => document.getElementById(id).getBoundingClientRect();
    return {st: b("sheet").top, sb: b("sheet").bottom, rt: b("rec").top, w: document.body.scrollWidth}; });
  ok(m.rt >= m.sb - 1, "390px 에서는 시트 카드 아래에 계산 카드가 온다", "시트 끝 " + Math.round(m.sb) + " · 계산 시작 " + Math.round(m.rt));
  ok(m.w <= 392, "390px 에서 본문이 가로로 넘치지 않는다", m.w + "px");
  await ko.setViewportSize({width: 1280, height: 720});

  // 병비가 다른 시트 행 안내(📍) — 버튼을 누르면 그 병비로 옮겨 간다
  await ko.evaluate(() => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("gcap", "4"); set("hInf", "ahmose"); set("hLan", "philly"); set("hMar", "lynn");
  });
  await setRatio(ko, "r", [60, 40, 0]);
  ok(await ko.isVisible('#sheet [data-k="near"]'), "병비가 맞는 행이 없으면 리더가 같은 행을 안내한다");
  ok(!(await ko.evaluate(() => !!document.getElementById("cmp"))), "그때는 비교 문단이 없다 (병비가 다른 행과는 비교하지 않는다)");
  await ko.click('#sheet button[data-r="50,2,48"]');
  await ko.waitForTimeout(80);
  const after = await ko.evaluate(() => ({r: [r1.value, r2.value, r3.value].join("/"), near: !!document.querySelector('#sheet [data-k="near"]'),
    mult: !!document.querySelector("#sheet .srow .mult"), cmp: !!document.getElementById("cmp")}));
  ok(after.r === "50/2/48" && !after.near && after.mult && after.cmp, "병비 버튼을 누르면 그 병비로 바뀌고 시트 행이 잡힌다", JSON.stringify(after));
  ok((await ko.evaluate(k => ((JSON.parse(localStorage.getItem(k) || "{}").cur || {}).r || []).join("/"), COMP_KEY)) === "50/2/48",
     "병비 버튼으로 바꾼 것도 마지막 편성으로 저장된다 (입력칸을 거치지 않는 경로)");

  // 시트가 답을 둘 적어 둔 자리 — 블록 두 개
  await ko.evaluate(() => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("gcap", "12"); set("hInf", "herbjorg"); set("hLan", "lloyd"); set("hMar", "ligeia");
  });
  await setRatio(ko, "r", [60, 20, 20]);
  ok((await ko.evaluate(() => document.querySelectorAll("#sheet .srow").length)) === 2, "시트가 답을 둘 적은 편성은 두 블록이 다 뜬다");
  ok((await ko.evaluate(() => document.querySelectorAll("#cmp .cmprow").length)) === 2, "비교 문단도 행마다 뜬다 (대표 행 하나만 고르지 않는다)");

  // 이름을 펴서 실은 칸에는 시트 원문 표기가 같이 보인다 — Gen 5 헥터·노라·린 50/20/30 의 4번 칸은 시트가 별표 없이 "Jessie" 라고 적었다
  await ko.evaluate(() => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("gcap", "5"); set("hInf", "hector"); set("hLan", "norah"); set("hMar", "lynn");
  });
  await setRatio(ko, "r", [50, 20, 30]);
  const rawChip = await ko.evaluate(() => {
    const chips = [...document.querySelectorAll('#sheet .srow [data-k="main"] .hc')];
    const c = chips[3], raw = c && c.querySelector("i.raw"), note = document.querySelector('#sheet [data-k="raw"]');
    const cr = c && c.getBoundingClientRect(), card = document.getElementById("sheet").getBoundingClientRect();
    return {n: chips.length, raw: raw ? raw.textContent : null, vis: raw ? raw.getBoundingClientRect().width > 0 : false,
            imgs: c ? c.querySelectorAll("img").length : 0, inside: !!cr && cr.right <= card.right + 1, note: note ? note.textContent : ""};
  });
  ok(rawChip.n === 4 && rawChip.raw === "Jessie" && rawChip.vis && rawChip.imgs === 3 && rawChip.inside,
     "펴서 실은 칸에 시트 원문 표기(Jessie)가 보이고 칩이 카드 밖으로 나가지 않는다", JSON.stringify(rawChip).slice(0, 160));
  ok(/우리 해석/.test(rawChip.note) && /Jessie\*/.test(rawChip.note), "범례에 없는 표기는 우리 해석이라고 밝힌다", rawChip.note.slice(0, 120));
  await ko.setViewportSize({width: 390, height: 900});
  ok((await ko.evaluate(() => document.body.scrollWidth)) <= 392, "원문 표기가 붙은 칩도 390px 에서 넘치지 않는다");
  await ko.setViewportSize({width: 1280, height: 720});

  // 리더를 다 비웠다가 같은 리더를 다시 고르면 결과가 돌아온다 (2026-11-11 리뷰 — 안내문이 그대로 남던 버그)
  const setLeaders = (a, b, c) => ko.evaluate(([a, b, c]) => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("hInf", a); set("hLan", b); set("hMar", c);
  }, [a, b, c]);
  const before = await ko.evaluate(() => document.getElementById("out").innerHTML.length);
  await setLeaders("", "", "");
  const empty = await ko.evaluate(() => ({t: document.getElementById("out").textContent, sheet: !!document.getElementById("sheet")}));
  ok(/리더를 한 명 이상 선택하세요/.test(empty.t) && !empty.sheet, "리더를 다 비우면 안내문만 남는다", empty.t.slice(0, 60));
  await setLeaders("hector", "norah", "lynn");
  const back = await ko.evaluate(() => ({sheet: !!document.getElementById("sheet"), rec: document.querySelectorAll("#rec > p > b .hc").length, n: document.getElementById("out").innerHTML.length}));
  ok(back.sheet && back.rec === 4 && back.n === before, "같은 리더를 다시 고르면 조이너 안내가 돌아온다", JSON.stringify(back) + " · 전 " + before);

  // 원래 편성으로 되돌린다 (아래 검사들이 기본 상태를 기대한다)
  await ko.evaluate(() => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
    set("gcap", "7"); set("hInf", "jeronimo"); set("hLan", "mia"); set("hMar", "gwen");
  });
  await setRatio(ko, "r", [48, 4, 48]);
}

// ?tab=gear 딥링크
{
  const dl = await open("?tab=gear");
  ok(await dl.isVisible("#tab-gear"), "?tab=gear 딥링크로 바로 장비 탭이 열린다");
  ok(!(await dl.isVisible("#tab-comp")), "딥링크에서 편성 탭은 감춰져 있다");
  await dl.close();
}

// ── 3.8 편성 저장 · 이전 편성 (2026-11-11) ─────────────────────────────
// 저장이 살아 있는 별도 컨텍스트 — 위의 공유 컨텍스트는 열 때마다 저장된 편성을 지운다.
// 머무는 시간(HIST_SETTLE_MS)은 검사가 그때그때 바꾼다: "금방 지나간다" 는 기본값(초 단위)에 맡기고, "머물렀다" 는 100ms 로 줄여 기다린다.
// 타이머와 경주하는 단계는 한 번의 evaluate 로 묶었다(값 바꾸기 + 픽커 열기) — 클릭 사이 시간에 기대면 느린 기계에서 흔들린다.
section("편성 저장 · 이전 편성");
{
  const hctx = await browser.newContext();
  hctx.on("weberror", e => errors.push(String(e.error())));
  // 이 절은 앞 단계가 만든 칩을 다음 단계가 누른다 — 한 군데가 어긋나면 "없는 칩을 기다리다" 30초 뒤에 스크립트가 통째로 죽고 요약이 안 나온다
  // (사보타주에서 변형 4종이 그렇게 걸렸다). 기다림을 줄이고, 멈추면 실패 한 줄로 남긴 뒤 다음 절로 넘어간다.
  hctx.setDefaultTimeout(6000);
  try {
  const p = await open("", hctx);
  const reload = async pg => { await pg.reload(); await pg.waitForSelector("#out h2", {state: "attached"}); };
  const stored = pg => pg.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), COMP_KEY);
  const state = pg => pg.evaluate(() => {
    const v = id => document.getElementById(id).value, t = id => document.getElementById(id).textContent.trim();
    return {l: ["hInf", "hLan", "hMar"].map(v).join(), w: ["wInf", "wLan", "wMar"].map(v).join(), r: ["r1", "r2", "r3"].map(v).join("/"),
            e: ["e1", "e2", "e3"].map(v).join("/"), g: v("gcap"), def: document.getElementById("mDef").classList.contains("on"),
            sk: document.getElementById("skHeavy").checked, pick: ["sInf", "sLan", "sMar"].map(t).join(" | "), lab: t("eLab"), key: luKey(luState())};
  });
  const outHtml = pg => pg.evaluate(() => document.getElementById("out").innerHTML);
  const chips = pg => pg.evaluate(() => [...document.querySelectorAll("#hist .hgo")].map(b => b.getAttribute("data-k")));
  const histHidden = pg => pg.evaluate(() => getComputedStyle(document.getElementById("hist")).display === "none");
  const pick = async (pg, det, id) => { await pg.click("#" + det + " > summary"); await pg.click("#" + det + " .pk[data-id='" + id + "']"); await pg.waitForTimeout(40); };
  const settle = (pg, ms) => pg.evaluate(n => { HIST_SETTLE_MS = n; }, ms);
  const chipSel = k => '#hist .hgo[data-k="' + k + '"]';

  // ── 처음 방문 ──
  ok((await stored(p)) === null && (await histHidden(p)), "처음 열면 아무것도 저장하지 않고 이전 편성 자리는 감춰져 있다");

  // ── ① 마지막 편성이 새로 고쳐도 그대로다 — 진짜 클릭·타이핑으로 만든다 ──
  await pick(p, "pMar", "wayne");
  await p.selectOption("#gcap", "6");
  await p.fill("#wMar", "8");
  await setRatio(p, "e", [60, 40, 0]);
  await p.check("#skHeavy");
  await p.click("#mDef");
  await p.waitForTimeout(60);
  const s1 = await state(p), out1 = await outHtml(p);
  await reload(p);
  const s2 = await state(p), out2 = await outHtml(p);
  ok(s2.l === "jeronimo,mia,wayne" && s2.w === "10,10,8" && s2.r === "48/4/48" && s2.e === "60/40/0" && s2.g === "6" && s2.def && s2.sk,
     "새로 고쳐도 리더 · 전무 · 내 병비 · 상대 병비 · 서버 세대 · 모드 · 토글이 그대로다", JSON.stringify(s2));
  ok(/웨인/.test(s2.pick) && JSON.stringify(s2) === JSON.stringify(s1), "초상 픽커 표시와 상대 병비 라벨도 닫기 전과 같다", s2.pick + " / " + s2.lab);
  ok(out2 === out1, "새로 고친 화면의 결과가 닫기 전과 같다", out1.length + " → " + out2.length);
  ok((await chips(p)).length === 0, "지금 화면의 편성은 이전 편성 칩으로 나오지 않는다");
  const kA = s2.key;

  // ── ② 언제 칩이 생기는가 ──
  await pick(p, "pInf", "flint");          // 되살린 편성을 떠난다
  ok((await chips(p)).join(" ; ") === kA && (await p.isVisible(chipSel(kA))), "되살린 편성을 떠나면 그 편성이 칩으로 생긴다", (await chips(p)).join(" ; "));
  await pick(p, "pLan", "philly");         // 곧바로 다음 리더 — 중간 편성(플린트·미아·웨인)은 머문 적이 없다
  ok((await chips(p)).join(" ; ") === kA, "리더를 이어서 바꾸는 중간 편성은 칩으로 남지 않는다", (await chips(p)).join(" ; "));
  // 머문다 — 전무를 고치면(같은 편성의 딸린 값) 그때부터 다시 잰다
  await settle(p, 100);
  await p.fill("#wInf", "9");
  await p.waitForTimeout(350);
  await settle(p, 3000);
  await setRatio(p, "r", [60, 40, 0]);
  const kX = "defender|flint,philly,wayne|48/4/48|6";
  ok((await chips(p)).join(" ; ") === [kX, kA].join(" ; "), "머물렀던 편성을 떠나면 맨 앞 칩으로 들어가고, 병비를 타이핑하는 중간 숫자는 안 남는다", (await chips(p)).join(" ; "));
  ok((await stored(p)).hist[0].w.join() === "9,10,8", "떠날 때의 전무 레벨이 그 편성과 같이 저장된다");
  // 픽커를 열어 둔 시간은 머문 시간이 아니다 — 값 바꾸기와 픽커 열기를 한 번에 해서 타이머와 경주하지 않는다
  await settle(p, 100);
  await p.evaluate(() => { const w = document.getElementById("wInf"); w.value = "10"; w.dispatchEvent(new Event("input", {bubbles: true}));
                           document.getElementById("pMar").open = true; });
  await p.waitForTimeout(450);
  await settle(p, 3000);
  await p.click("#gMar .pk[data-id='alonso']");
  await p.waitForTimeout(40);
  ok((await chips(p)).join(" ; ") === [kX, kA].join(" ; "), "픽커를 열어 둔 채 흐른 시간은 머문 것으로 치지 않는다 (60/40 중간 편성이 안 남는다)", (await chips(p)).join(" ; "));

  // ── ③ 불러오기 ──
  const beforeLoad = await outHtml(p);
  await p.click(chipSel(kA));
  await p.waitForTimeout(60);
  const s3 = await state(p);
  ok(s3.key === kA && s3.l === "jeronimo,mia,wayne" && s3.w === "10,10,8" && s3.r === "48/4/48" && s3.e === "60/40/0" && s3.def && s3.sk,
     "칩을 누르면 그 편성이 입력칸에 통째로 들어간다", JSON.stringify(s3));
  ok(/웨인/.test(s3.pick) && (await outHtml(p)) === out1 && out1 !== beforeLoad, "픽커 표시와 결과도 불러온 편성의 것이다", s3.pick);
  // 방금까지의 편성(플린트·필리·알론소 60/40)은 머문 적이 없다 — 그래도 칩으로 덮어쓸 때는 남긴다. 안 남기면 만들던 편성으로 돌아갈 길이 없다
  const kZ = "defender|flint,philly,alonso|60/40/0|6";
  ok((await chips(p)).join(" ; ") === [kZ, kX].join(" ; "), "불러온 편성은 목록에서 빠지고, 방금까지의 편성은 머문 적이 없어도 맨 앞 칩으로 남는다", (await chips(p)).join(" ; "));
  // 병비를 고친 직후의 첫 클릭이 삼켜지지 않는다 — 포커스가 빠지며 오는 change 가 목록을 다시 그리면 누르던 칩이 사라진다
  await p.fill("#r1", "47");
  await p.click(chipSel(kA));
  await p.waitForTimeout(60);
  ok((await state(p)).r === "48/4/48", "병비 칸을 만진 직후에도 칩이 첫 클릭에 불러와진다", (await state(p)).r);
  // 더블클릭 — 첫 클릭에 목록이 한 칸 밀려 같은 자리에 방금까지의 편성이 와 있다. 둘째 클릭을 받으면 제자리로 돌아가 버린다
  await p.dblclick(chipSel(kX));
  await p.waitForTimeout(80);
  ok((await state(p)).key === kX && (await chips(p))[0] === kA, "칩을 더블클릭해도 한 번만 불러온다 (방금 떠난 편성이 첫 칩이다)", (await state(p)).key + " · 칩 " + (await chips(p)).join(" ; "));
  // 키보드 — 칩은 버튼이라 Enter 로도 불러와진다. 눌린 칩은 사라지므로 포커스를 맨 앞 칩(방금 떠난 편성)으로 옮긴다
  const focusAt = () => p.evaluate(() => { const a = document.activeElement; return a && a.closest && a.closest("#hist") ? a.className + "|" + a.getAttribute("data-k") : "밖(" + (a ? a.tagName : "") + ")"; });
  await p.focus(chipSel(kA));
  await p.keyboard.press("Enter");
  await p.waitForTimeout(60);
  ok((await state(p)).key === kA && (await chips(p))[0] === kX, "칩에 포커스를 두고 Enter 를 눌러도 불러와진다", (await state(p)).key);
  ok((await focusAt()) === "hgo|" + kX, "불러온 뒤 포커스가 맨 앞 칩에 있다 — body 로 빠지지 않는다 (Enter 한 번 더면 되돌아간다)", await focusAt());

  // ── ④ 지우기 — 새로 고쳐도 지워진 채다 ──
  const kT = "defender|jeronimo,mia,wayne|47/4/48|6";   // 위에서 47 을 치다 만 편성 — 칩으로 떠났으므로 남아 있다
  // 가운데 칩을 지운다 — 맨 앞 칩을 지우면 "그 자리" 와 "맨 앞" 이 같아서 포커스 검사가 헛돈다
  ok((await chips(p)).join(" ; ") === [kX, kT, kZ].join(" ; "), "(전제) 칩 셋 — 방금 떠난 편성 · 47 을 치다 만 편성 · 만들다 떠난 편성", (await chips(p)).join(" ; "));
  await p.focus('#hist .hx[data-k="' + kT + '"]');
  await p.keyboard.press("Enter");
  await p.waitForTimeout(40);
  ok((await chips(p)).join(" ; ") === [kX, kZ].join(" ; ") && (await state(p)).key === kA, "✕ 는 그 칩만 지운다 — 나머지 칩과 지금 편성은 그대로다", (await chips(p)).join(" ; "));
  ok((await focusAt()) === "hx|" + kZ, "지운 뒤 포커스가 그 자리에 온 칩의 ✕ 에 있다", await focusAt());
  // ✕ 에는 더블클릭 가드가 없다 — 이어 누르는 클릭(detail 2)도 지워야 한다. 가드를 걸면 연달아 지울 때 첫 번째만 지워진다
  // (detail 2 인 클릭을 직접 쏜다 — Playwright 의 clickCount 옵션으로는 detail 이 안 올라가서, 가드를 일부러 걸어도 이 검사가 통과했다)
  await p.click("#hist .hx");
  await p.evaluate(() => document.querySelector("#hist .hx").dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 2})));
  await p.waitForTimeout(40);
  ok((await chips(p)).length === 0 && (await histHidden(p)) && (await state(p)).key === kA, "칩을 다 지우면 자리도 감춘다 (✕ 는 이어 누르는 클릭도 받는다)", (await chips(p)).join(" ; "));
  await reload(p);
  ok((await chips(p)).length === 0 && (await state(p)).key === kA, "지운 편성은 새로 고쳐도 돌아오지 않는다", (await chips(p)).join(" ; "));
  // 모드 버튼도 편성을 바꾸는 것이다
  await p.click("#mAtk");
  await p.waitForTimeout(40);
  ok((await stored(p)).cur.m === "rally" && (await chips(p)).join(" ; ") === kA, "공성/수성을 바꾸면 저장되고, 떠난 쪽이 칩으로 남는다", (await chips(p)).join(" ; "));

  // ── ⑤ 칩이 많을 때 — 12개 ──
  await p.evaluate(k => {
    const d = JSON.parse(localStorage.getItem(k));
    d.hist = Array.from({length: 12}, (_, i) => ({m: i % 2 ? "defender" : "rally", l: ["jeronimo", i % 3 ? "mia" : "", "alonso"], w: ["10", "10", "10"],
      r: [String(40 + i), "10", String(50 - i)], e: ["", "", ""], g: i % 4 ? "6" : "99", sk: 0, t: 100 - i}));
    localStorage.setItem(k, JSON.stringify(d));
  }, COMP_KEY);
  await reload(p);
  const many = await p.evaluate(async () => {
    const row = document.querySelector("#hist .hrow");
    row.scrollIntoView(); await new Promise(r => setTimeout(r, 250));
    const imgs = [...document.querySelectorAll("#hist img")];
    return {n: document.querySelectorAll("#hist .hchip").length, body: document.body.scrollWidth, vw: window.innerWidth,
            rowFits: row.scrollWidth <= row.clientWidth + 1, rows: new Set([...row.children].map(c => Math.round(c.getBoundingClientRect().top))).size,
            broken: imgs.filter(i => i.complete && i.naturalWidth === 0).length, imgs: imgs.length};
  });
  ok(many.n === 12 && many.imgs === 32 && many.broken === 0, "칩 12개가 다 뜨고 초상이 깨지지 않는다", JSON.stringify(many));
  ok(many.body <= many.vw + 1 && many.rowFits && many.rows > 1, "넓은 화면에서는 칩이 여러 줄로 접힌다 (본문이 넘치지 않는다)", JSON.stringify(many));
  await p.setViewportSize({width: 390, height: 900});
  const narrow = await p.evaluate(() => { const row = document.querySelector("#hist .hrow");
    return {body: document.body.scrollWidth, scrolls: row.scrollWidth > row.clientWidth + 1, rows: new Set([...row.children].map(c => Math.round(c.getBoundingClientRect().top))).size,
            chipH: Math.round(row.children[0].getBoundingClientRect().height)}; });
  ok(narrow.body <= 392, "390px 에서 칩 12개가 본문을 가로로 밀지 않는다", narrow.body + "px");
  ok(narrow.scrolls && narrow.rows === 1, "좁은 화면에서는 한 줄로 두고 그 줄만 옆으로 민다 (입력 패널이 길어지지 않는다)", JSON.stringify(narrow));
  ok(narrow.chipH >= 30, "칩이 손가락으로 누를 만한 높이다", narrow.chipH + "px");
  await p.setViewportSize({width: 320, height: 800});
  ok((await p.evaluate(() => document.body.scrollWidth)) <= 322, "320px 에서도 넘치지 않는다");
  await p.setViewportSize({width: 1280, height: 720});

  // ── ⑥ 언어 ──
  await p.click("#lgEn");
  await p.waitForTimeout(120);
  const enHist = await p.evaluate(() => document.getElementById("hist").innerHTML);
  ok(/Earlier lineups/.test(enHist) && !/[가-힣]/.test(enHist), "English 로 바꾸면 칩의 툴팁 · 접근명 · 머리말까지 영어가 된다", (enHist.match(/[가-힣]+/g) || []).slice(0, 5).join(","));
  await p.click("#lgKo");
  await p.waitForTimeout(120);
  ok(/이전 편성/.test(await p.textContent("#hist")), "한국어로 돌아오면 칩도 한국어다");
  {
    const e = await open("?lang=en", hctx);
    const h = await e.evaluate(() => document.getElementById("hist").innerHTML);
    ok((await chips(e)).length === 12 && !/[가-힣]/.test(h), "?lang=en 으로 바로 열어도 저장된 편성이 영어 칩으로 뜬다", (h.match(/[가-힣]+/g) || []).slice(0, 5).join(","));
    await e.close();
  }

  // ── ⑦ 깨진 저장값 · 저장이 막힌 브라우저 ──
  await p.evaluate(k => localStorage.setItem(k, "{bad"), COMP_KEY);
  await reload(p);
  const s7 = await state(p);
  ok(s7.l === "jeronimo,mia,alonso" && s7.g === "4" && (await chips(p)).length === 0, "저장값이 깨졌으면 기본 편성으로 열린다", JSON.stringify(s7).slice(0, 120));
  await pick(p, "pMar", "wayne");
  ok((await stored(p)).cur.l.join() === "jeronimo,mia,wayne", "깨진 저장값은 다음 저장 때 멀쩡한 값으로 덮인다");
  await hctx.close();
  {
    const bctx = await browser.newContext();
    bctx.on("weberror", e => errors.push(String(e.error())));
    await bctx.addInitScript(() => { Object.defineProperty(window, "localStorage", {get() { throw new Error("storage blocked"); }}); });
    const b = await open("", bctx);
    await pick(b, "pMar", "wayne");
    await setRatio(b, "r", [60, 40, 0]);
    const sb = await state(b);
    ok(sb.l === "jeronimo,mia,wayne" && sb.r === "60/40/0" && /웨인/.test(await outText(b)) && (await histHidden(b)),
       "저장소 접근이 막힌 브라우저에서도 계산은 그대로 돈다 (목록만 없다)", JSON.stringify(sb).slice(0, 120));
    await bctx.close();
  }
  } catch (e) {
    ok(false, "편성 저장 시나리오가 끝까지 돈다", String(e).split("\n")[0].slice(0, 200));
  } finally {
    await hctx.close().catch(() => {});
  }
  ok(errors.length === 0, "편성 저장 시나리오에서 에러 없음", errors.slice(0, 3).join(" | "));
}

// ── 3.9 SvS 탭 — 지도 · 랠리 트래커 (2026-11-14) ───────────────────────
// 별도 컨텍스트 — 지도와 진행 중인 랠리를 localStorage 에 둔다.
// 집결 5분을 기다릴 수는 없으므로 **페이지의 시계(svsNow)를 민다.** 100ms 틱은 진짜 타이머 그대로 돈다 —
// "틱이 버튼을 갈아끼워 클릭이 삼켜지는가" 는 스텁으로 못 보고 여기서만 볼 수 있다.
// 앞 단계가 만든 것을 다음 단계가 누르는 시나리오라 try/catch 로 감싼다(편성 저장 절과 같은 이유).
section("SvS 탭 — 지도 · 랠리 트래커");
{
  const sctx = await browser.newContext();
  sctx.on("weberror", e => errors.push(String(e.error())));
  sctx.setDefaultTimeout(6000);
  try {
    const p = await open("?tab=svs", sctx);
    const reload = async () => { await p.reload(); await p.waitForSelector("#svMap svg", {state: "attached"}); };
    const st = () => p.evaluate(() => ({
      mode: SVS_MODE, cities: SVS.cities.map(c => [c.id, c.side, c.name, c.march, c.lead].join(":")),
      rallies: SVS.rallies.map(r => [r.side, r.city || r.name, r.march].join(":")), log: SVS.log.length, pick: SVS.pick.join(), sync: !!SVS.sync}));
    // 페이지 시계를 n 밀리초 앞으로 — 그리고 틱을 한 번 돌려 화면을 맞춘다
    const skew = ms => p.evaluate(n => { window.__skew = (window.__skew || 0) + n; svsNow = function () { return Date.now() + window.__skew; }; svsTick(); }, ms);
    const rows = sel => p.evaluate(s => [...document.querySelectorAll(s + " .svrow")].map(li => [li.getAttribute("data-cs"), li.getAttribute("data-st"), li.innerText.replace(/\s+/g, " ").trim()]), sel);
    // 본문 넘침 · 범인 · 줄 안에서 숫자와 버튼이 잘리는지
    const fit = () => p.evaluate(() => {
      const cw = document.documentElement.clientWidth, guilty = [], clip = [], squeeze = [];
      document.querySelectorAll("#tab-svs *").forEach(e => {
        if (e.closest(".svwrap") || e.closest(".xscroll")) return;
        const r = e.getBoundingClientRect();
        if (r.width && r.right > cw + 1) guilty.push(e.tagName + "." + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0, 24) + ":" + Math.round(r.right));
      });
      document.querySelectorAll("#tab-svs .svrow").forEach(li => {
        const a = li.getBoundingClientRect();
        li.querySelectorAll(".svw,.svdo,.tag").forEach(k => { const b = k.getBoundingClientRect(); if (b.right > a.right + 1 || b.left < a.left - 1) clip.push(li.getAttribute("data-cs") + ":" + k.className); });
        // 이름 칸이 숫자 · 버튼에 밀려 찌그러지면 이름이 글자 단위로 꺾인다(320px 에서 "Polarb / orn" 이 됐다) — 그럴 때는 줄을 바꿔야 한다
        const who = li.querySelector(".svwho").getBoundingClientRect().width;
        if (who < 130) squeeze.push(li.getAttribute("data-cs") + ":" + Math.round(who));
      });
      // 접는 줄의 칩도 줄 밖으로 안 나간다
      document.querySelectorAll("#tab-svs .svfold").forEach(li => {
        const a = li.getBoundingClientRect();
        li.querySelectorAll(".svlate").forEach(k => { const b = k.getBoundingClientRect(); if (b.right > a.right + 1 || b.left < a.left - 1) clip.push("fold:" + k.textContent.trim().slice(0, 12)); });
      });
      return {body: document.documentElement.scrollWidth, cw, guilty: guilty.slice(0, 4), clip, squeeze};
    });
    // 접는 줄 — 카드마다 [머리 글자, 칩 …]. 칩 = "태그:도시:잠김:글자"
    const folds = () => p.evaluate(() => [...document.querySelectorAll("#svCards .svr.en")].map(card => {
      const li = card.querySelector(".svfold");
      return {rid: card.getAttribute("data-ph"), rows: [...card.querySelectorAll(".svrow")].map(r => r.getAttribute("data-cs").split(":")[2] + ":" + r.getAttribute("data-st")).join(" "),
        txt: li ? li.querySelector(".svfl").innerText.replace(/\s+/g, " ").trim() : "",
        chips: li ? [...li.querySelectorAll(".svlate")].map(b => [b.tagName, b.getAttribute("data-id") || b.getAttribute("data-fd"), !!b.disabled, b.textContent.replace(/\s+/g, " ").trim()].join(":")) : []};
    }));

    // ── ① 탭 · 딥링크 ──
    ok((await p.isVisible("#tab-svs")) && !(await p.isVisible("#tab-comp")) && !(await p.isVisible("#tab-gear")), "?tab=svs 로 열면 SvS 탭만 보인다");
    ok(await p.evaluate(() => document.getElementById("tabSvs").classList.contains("on") && !document.getElementById("tabComp").classList.contains("on")), "탭 버튼은 SvS 가 켜져 있다");
    await p.click("#tabComp");
    ok((await p.isVisible("#tab-comp")) && !(await p.isVisible("#tab-svs")) && !/tab=/.test(p.url()), "편성 탭을 누르면 SvS 탭이 감춰지고 주소에서 tab 이 빠진다", p.url());
    await p.click("#tabGear");
    ok((await p.isVisible("#tab-gear")) && !(await p.isVisible("#tab-svs")) && /tab=gear/.test(p.url()), "장비 탭도 그대로 열린다", p.url());
    await p.click("#tabSvs");
    ok((await p.isVisible("#tab-svs")) && !(await p.isVisible("#tab-gear")) && /tab=svs/.test(p.url()), "SvS 탭을 누르면 주소에 ?tab=svs 가 붙는다", p.url());

    // ── ② 빈 지도 ──
    const m0 = await p.evaluate(() => { const r = document.querySelector("#svMap svg").getBoundingClientRect(); return {cells: document.querySelectorAll("#svMap [data-c]").length, w: r.width, h: r.height, mode: SVS_MODE}; });
    ok(m0.cells === 288 && m0.w > 600 && m0.h > 300 && m0.mode === "edit", "빈 지도 — 누를 수 있는 칸 288개 · 배치 모드", JSON.stringify(m0));
    ok(/^\d\d:\d\d:\d\d$/.test((await p.textContent('#tab-svs [data-cd="clock"]')).trim()), "UTC 시계가 뜬다");

    // ── ③ 진짜 클릭 · 타이핑으로 도시를 놓는다 ──
    const place = async (cell, side, name, march) => {
      await p.click('#svMap [data-c="' + cell + '"]');
      await p.click('#svSel [data-fside="' + side + '"]');
      await p.fill('#svSel [data-n="name"]', name);
      await p.fill('#svSel [data-n="march"]', march == null ? "" : String(march));
      await p.click('#svSel [data-act="add"]');
    };
    await p.click('#svMap [data-c="8,5"]');
    ok(/표 36초/.test(await p.innerText("#svSel")) && (await p.isVisible('#svSel [data-act="add"]')), "빈 칸을 누르면 그 칸의 행군(캐슬에 붙은 줄은 칸별 표 36초)과 놓기 입력이 뜬다", (await p.innerText("#svSel")).slice(0, 80));
    await place("8,5", "us", "Alpha", 44);
    await place("6,4", "us", "Bravo", 60);
    await place("12,8", "en", "Echo", 50);
    await p.click('#svMap [data-c="8,13"]');                 // 넷째는 Enter 로 놓는다 · 행군은 비워 둔다(추정을 쓴다)
    await p.fill('#svSel [data-n="name"]', "Foxtrot");
    await p.press('#svSel [data-n="name"]', "Enter");
    const s3 = await st();
    ok(s3.cities.join(" ") === "c1:us:Alpha:44:true c2:us:Bravo:60:true c3:en:Echo:50:true c4:en:Foxtrot::true", "클릭 · 타이핑 · Enter 로 도시 넷이 놓인다", s3.cities.join(" "));
    const m3 = await p.evaluate(() => ({pins: document.querySelectorAll("#svMap .svcity").length, free: document.querySelectorAll("#svMap [data-c]").length,
      names: [...document.querySelectorAll("#svMap .svnm")].map(t => t.textContent).join(), ros: document.querySelectorAll("#svRoster tbody tr").length}));
    ok(m3.pins === 4 && m3.free === 284 && m3.ros === 4 && /Alpha/.test(m3.names) && /Foxtrot/.test(m3.names), "지도에 핀 넷 · 이름표 · 명단 네 줄", JSON.stringify(m3));

    // ── ④ 명단에서 실측을 넣는다 — 포커스가 안 날아간다 ──
    await p.click('#svRoster [data-m="c4"]');
    await p.keyboard.type("47");
    const r4 = await p.evaluate(() => ({use: document.querySelector('#svRoster [data-use="c4"]').textContent, march: SVS.cities[3].march,
      focus: document.activeElement && document.activeElement.getAttribute("data-m"), val: document.activeElement && document.activeElement.value}));
    ok(r4.march === 47 && /47/.test(r4.use) && r4.focus === "c4" && r4.val === "47", "명단에 한 글자씩 쳐도 칸이 그대로다 · 쓰는 값이 따라온다", JSON.stringify(r4));

    // ── ⑤ 도시를 골라 고친다 — 치는 동안 입력칸이 그대로다 ──
    await p.click('#svMap .svcity[data-id="c2"]');
    ok((await p.inputValue('#svSel [data-f="name"]')) === "Bravo", "도시를 누르면 그 도시가 선택 패널에 뜬다");
    await p.click('#svSel [data-f="name"]');
    await p.keyboard.press("End");
    await p.keyboard.type("Two");
    const r5 = await p.evaluate(() => ({name: SVS.cities[1].name, focus: document.activeElement && document.activeElement.getAttribute("data-f"),
      map: [...document.querySelectorAll("#svMap .svnm")].map(t => t.textContent).join(), ros: document.getElementById("svRoster").innerText}));
    ok(r5.name === "BravoTwo" && r5.focus === "name" && /BravoTwo/.test(r5.map) && /BravoTwo/.test(r5.ros), "이름을 치는 동안 포커스가 남고 지도 · 명단이 따라온다", JSON.stringify(r5).slice(0, 160));
    // 이름의 꺾쇠는 글자로 나온다 — 진짜 DOM 에서 본다
    await p.fill('#svSel [data-f="name"]', "<b id=zz>x</b>");
    ok(await p.evaluate(() => !document.querySelector("#tab-svs #zz") && /<b id=zz>/.test(document.getElementById("svRoster").innerText)), "이름에 넣은 태그는 글자로 나온다(요소가 안 생긴다)");
    await p.fill('#svSel [data-f="name"]', "Bravo");

    // ── ⑥ 새로 고쳐도 배치가 남는다 ──
    await reload();
    const s6 = await st();
    ok(s6.cities.join(" ") === "c1:us:Alpha:44:true c2:us:Bravo:60:true c3:en:Echo:50:true c4:en:Foxtrot:47:true" && s6.mode === "edit" && (await p.isVisible("#tab-svs")),
       "새로 고쳐도 도시 넷이 그대로다 · 랠리가 없으면 배치 모드", s6.cities.join(" ") + " " + s6.mode);

    // ── ⑦ 전투 — 지도에서 상대 리더를 누르면 랠리가 시작된다 ──
    await p.click('#svMode [data-v="live"]');
    await p.click('#svMap .svcity[data-id="c3"]');
    const s7 = await st();
    ok(s7.rallies.join() === "en:c3:50" && s7.mode === "live", "전투 모드에서 상대 리더를 누르면 그 리더의 랠리가 기록된다", s7.rallies.join());
    const c7 = await p.evaluate(() => ({cards: document.querySelectorAll("#svCards .svr.en").length, land: document.querySelector('#svCards [data-cd^="land:"]').textContent,
      dep: document.querySelector('#svCards [data-cd^="dep:"]').textContent, line: document.querySelectorAll("#svMap .svline.en").length}));
    ok(c7.cards === 1 && /^5:(50|49)$/.test(c7.land) && /^(5:00|4:59)$/.test(c7.dep) && c7.line === 1, "랠리 카드 — 출발까지 5:00 · 도착까지 5:50 · 지도에 선", JSON.stringify(c7));
    ok(await p.evaluate(() => { const d = document.querySelector("#svMap .svdot"); return !!d && getComputedStyle(d).display === "none"; }),
       "집결 중에는 랠리의 점을 감춘다(도시 핀 위에 겹친다)");
    const k7 = await rows("#svCards"), f7 = (await folds())[0];
    ok(k7.length === 1 && k7[0][0].endsWith(":c1") && k7[0][1] === "soon" && /집결 시작까지 [78]\.\d/.test(k7[0][2]) && !/가장 빨라도/.test(await p.innerText("#tab-svs")),
       "카운터 줄 — 간격을 맞출 수 있는 Alpha(44초)만 줄로 뜬다 · 8초 뒤 집결", k7.map(r => r.slice(1).join(" ")).join(" | "));
    ok(/^그 밖 1명 — 간격을 못 맞춥니다/.test(f7.txt) && f7.chips.length === 1 && /^BUTTON:c2:false:Bravo \+1[01]초$/.test(f7.chips[0]) &&
       (await p.evaluate(() => { const li = document.querySelector("#svCards .svfold"), row = document.querySelector("#svCards .svrow"); return li.getBoundingClientRect().top >= row.getBoundingClientRect().bottom - 1 && li.getBoundingClientRect().height < 90; })),
       "접는 줄 — 이미 늦은 Bravo(60초)는 줄 아래 칩 하나로 접힌다(누를 수 있다)", f7.txt.slice(0, 30) + " · " + f7.chips.join(" "));
    // 카운터 가능 표 — 전투 전에 보는 표가 같은 값을 싣는다
    const x7 = await p.evaluate(() => { const t = document.querySelector("#svMx table.svmx"); return t ? {wrap: !!t.closest(".xscroll"), vis: t.getBoundingClientRect().height > 40,
      head: [...t.querySelectorAll("thead th")].map(h => h.innerText.replace(/\s+/g, " ").trim()), rows: [...t.querySelectorAll("tbody tr")].map(r => [...r.children].map(c => (c.getAttribute("data-k") ? c.getAttribute("data-k") + ":" : "") + c.innerText.replace(/\s+/g, " ").trim()))} : null; });
    ok(x7 && x7.wrap && x7.vis && x7.head.join("|") === "우리 ↓ · 상대 →|Foxtrot 47초|Echo 50초" &&
       JSON.stringify(x7.rows) === JSON.stringify([["Alpha 44초", "ok:5초 뒤", "ok:8초 뒤"], ["Bravo 60초", "no:✕ 도착 +13초", "no:✕ 도착 +10초"]]),
       "카운터 가능 표 — 우리 둘 × 상대 둘 · Alpha 는 5초 · 8초 뒤 · Bravo 는 둘 다 ✕", JSON.stringify(x7));
    ok(/어느 상대에게도.*못 맞추는 우리 리더: Bravo/.test(await p.innerText("#svMx")), "표 아래가 아무도 못 받는 우리 리더(Bravo)를 짚는다");

    // ── ⑧ 틱은 글자만 고친다 — 노드를 갈아끼우지 않는다 ──
    await p.evaluate(() => { document.querySelector('#svCards [data-cd^="cw:"][data-cd$=":c1"]').__mark = 1; document.querySelector('#svCards .svdo[data-id="c1"]').__mark = 1;
      document.querySelector('#svCards .svlate[data-id="c2"]').__mark = 1; document.querySelector("#svMx table").__mark = 1;
      window.__t0 = document.querySelector('#svCards [data-cd^="land:"]').textContent + document.querySelector('#svCards [data-cd^="cw:"][data-cd$=":c1"]').textContent; });
    await p.waitForTimeout(1300);
    const t8 = await p.evaluate(() => ({num: document.querySelector('#svCards [data-cd^="cw:"][data-cd$=":c1"]').__mark === 1, btn: document.querySelector('#svCards .svdo[data-id="c1"]').__mark === 1,
      moved: window.__t0 !== document.querySelector('#svCards [data-cd^="land:"]').textContent + document.querySelector('#svCards [data-cd^="cw:"][data-cd$=":c1"]').textContent}));
    ok(t8.moved, "틱이 돌아 숫자가 줄어든다");
    ok(t8.num && t8.btn, "틱이 지나가도 숫자 노드와 [집결함] 버튼은 같은 노드다(통째로 다시 그리지 않는다)", JSON.stringify(t8));
    await skew(await p.evaluate(() => svsCounter(SVS, SVS.rallies[0], svsNow()).filter(w => w.id === "c1")[0].wait * 1000 + 800));
    const g8 = await rows("#svCards");
    ok(g8[0][1] === "go" && /지금!/.test(g8[0][2]) && (await p.evaluate(() => document.querySelector('#svCards .svdo[data-id="c1"]').__mark === 1)),
       "집결 시각이 막 지나면 줄이 「지금!」으로 바뀐다 — 그때도 버튼은 같은 노드다(상태는 속성만 고친다)", g8[0].slice(1).join(" "));
    const c8 = await p.evaluate(() => { const b = document.querySelector('#svCards .svlate[data-id="c2"]'); return {same: b.__mark === 1, txt: b.textContent.replace(/\s+/g, " ").trim(), mx: document.querySelector("#svMx table").__mark === 1}; });
    ok(c8.same && /^Bravo \+(19|20)초$/.test(c8.txt), "접힌 칩의 숫자도 틱이 제자리에서 고친다 — 8.8초 뒤 「+19초」 · 같은 노드", JSON.stringify(c8));
    ok(c8.mx, "카운터 가능 표는 틱이 건드리지 않는다(시각이 안 드는 표)");

    // ── ⑨ [집결함] — 우리 랠리가 카운터로 묶인다 ──
    await p.click('#svCards .svdo[data-id="c1"]');
    const s9 = await st(), k9 = await rows("#svCards");
    ok(s9.rallies.join() === "en:c3:50,us:c1:44" && k9[0][1] === "done" && /상대 도착 [+−]\d+\.\d초 집결함/.test(k9[0][2]), "[집결함] 을 누르면 우리 랠리가 시작되고 줄이 상대 도착 대비 차이를 적는다", k9[0].slice(1).join(" "));
    ok(await p.evaluate(() => !!document.querySelector("#svCards .svr.us") && /상대 도착 대비/.test(document.querySelector("#svCards .svr.us").innerText)), "우리 랠리 카드가 「상대 도착 대비」를 보인다");

    // ── ⑩ 누르고 있는 동안에는 다시 그리지 않는다 — 클릭이 삼켜지지 않는다 ──
    // 즉석 랠리 하나를 「끝나서 기록으로 넘어가기 직전」에 두고, 다른 랠리의 [취소] 를 누른 채로 그 순간을 넘긴다.
    await p.fill("#svAdName", "Quick");
    await p.fill("#svAdM", "30");
    // 폼은 트래커 아래에 있다 — 카드가 하나 서면 그 높이만큼 밀린다. 연달아 넣을 수 있게 폼은 화면의 같은 자리여야 한다
    const adAt = () => p.evaluate(() => { const r = document.getElementById("svAdGo").getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY}; });
    await p.locator("#svAdGo").scrollIntoViewIfNeeded();
    const ad0 = await adAt();
    await p.click("#svAdGo");
    const ad1 = await adAt();
    ok((await st()).rallies.join() === "en:c3:50,us:c1:44,en:Quick:30", "즉석 상대 랠리 — 이름과 행군 초만으로 시작한다", (await st()).rallies.join());
    ok(ad1.doc - ad0.doc > 100 && Math.abs(ad1.top - ad0.top) <= 1.5, "즉석 랠리 폼 — 위에 카드가 새로 서도 누른 버튼은 화면의 같은 자리다",
       "화면 " + ad0.top.toFixed(1) + " → " + ad1.top.toFixed(1) + " · 문서 " + Math.round(ad0.doc) + " → " + Math.round(ad1.doc));
    await p.evaluate(() => { const q = SVS.rallies.filter(r => r.name === "Quick")[0]; window.__jump = svsLand(q) + SVS_KEEP * SVS_MS - 1500 - svsNow(); });
    await skew(await p.evaluate(() => window.__jump));
    await p.waitForTimeout(350);                               // 시계를 민 직후의 다시 그리기(랠리들이 도착함으로 바뀐다)가 지나가게 둔다
    ok(await p.evaluate(() => document.querySelectorAll("#svCards .svr").length === 3 && SVS.log.length === 0 && !SVS_DIRTY), "(전제) 랠리 셋이 아직 카드로 떠 있고 밀린 다시 그리기가 없다");
    const cancel = '#svCards .svr.us [data-act="cancel"]';
    await p.evaluate(s => { document.querySelector(s).__mark = 1; }, cancel);
    await p.hover(cancel);
    await p.mouse.down();
    await p.waitForTimeout(2200);                              // 이 사이에 Quick 이 기록으로 넘어간다
    const h10 = await p.evaluate(s => ({log: SVS.log.length, dirty: SVS_DIRTY, down: SVS_DOWN, same: !!document.querySelector(s) && document.querySelector(s).__mark === 1,
      cards: document.querySelectorAll("#svCards .svr").length}), cancel);
    ok(h10.log === 1 && h10.dirty && h10.down && h10.same && h10.cards === 3, "누르고 있는 동안 랠리가 끝나도 화면을 갈아끼우지 않고 미룬다", JSON.stringify(h10));
    await p.mouse.up();
    await p.waitForTimeout(350);
    const s10 = await st();
    ok(s10.rallies.join() === "en:c3:50" && s10.log === 1, "손을 떼면 그 클릭이 그대로 먹는다 — 우리 랠리가 취소된다", s10.rallies.join() + " log " + s10.log);
    ok(await p.evaluate(() => document.querySelectorAll("#svCards .svr").length === 1 && !!document.getElementById("svLog") && /Quick/.test(document.getElementById("svLog").textContent)),
       "미뤄 둔 다시 그리기가 손을 뗀 뒤에 돈다 — 카드 하나 · 기록에 Quick");

    // ── ⑪ 키보드 — 지도의 리더에 포커스를 두고 Enter ──
    await p.focus('#svMap .svcity[data-id="c4"]');
    await p.keyboard.press("Enter");
    ok((await st()).rallies.join() === "en:c3:50,en:c4:47", "지도의 리더에서 Enter 를 누르면 랠리가 시작된다", (await st()).rallies.join());

    // ── ⑫ 전투 중에 새로 고친다 — 랠리가 남고 전투 모드 그대로다 ──
    // (페이지 시계를 민 것은 새로 고치면 사라진다. 그래서 진짜 시계로 「방금 시작한」 랠리를 하나 만들어 두고 본다.)
    await p.evaluate(() => { SVS.rallies = []; SVS.log = []; svsNow = function () { return Date.now(); }; window.__skew = 0; svsCommit(); });
    await p.click('#svLive [data-act="trig"][data-id="c3"]');
    await reload();
    const s12 = await st();
    ok(s12.rallies.join() === "en:c3:50" && s12.mode === "live" && (await p.evaluate(() => document.querySelectorAll("#svCards .svr.en").length === 1 && document.getElementById("svMap").classList.contains("live"))),
       "전투 중에 새로 고쳐도 랠리가 남고 전투 모드로 열린다", s12.rallies.join() + " " + s12.mode);
    ok(/^5:(4\d|50)$/.test(await p.textContent('#svCards [data-cd^="land:"]')), "되살린 랠리의 남은 시간이 이어서 간다", await p.textContent('#svCards [data-cd^="land:"]'));

    // ── ⑬ 동시 도착 ──
    await p.click('#svLive [data-act="pick"][data-id="c1"]');
    await p.click('#svLive [data-act="pick"][data-id="c2"]');
    const pl = (await rows("#svLive")).filter(r => r[0] === null);
    ok(pl.length === 2 && /^1\. Bravo 행군 60초 · 같이 도착 집결 시작 먼저 ↑ ↓$/.test(pl[0][2]) && /^2\. Alpha 행군 44초 · 같이 도착 집결 시작 \+16초 ↑ ↓$/.test(pl[1][2]), "동시 도착 계획 — 행군이 긴 Bravo 가 먼저 · Alpha 는 +16초", pl.map(r => r[2]).join(" | "));
    await p.click('#svLive [data-act="syncgo"]');
    const sy = (await rows("#svLive")).filter(r => r[0] && r[0].startsWith("s:"));
    ok(sy.length === 2 && sy[0][1] === "done" && sy[1][1] === "wait" && /집결 시작까지 0:1[56]/.test(sy[1][2]) && (await st()).rallies.join() === "en:c3:50,us:c2:60",
       "시작을 누르면 첫 리더의 랠리가 시작되고 다음 리더의 집결까지 센다", sy.map(r => r.slice(1).join(" ")).join(" | "));
    // 진행 중에 설정의 간격을 고쳐도 진행 중인 것은 그대로다 — 머리말이 설정값을 읽으면 거짓말이 된다
    await p.fill("#svStag", "5");
    const hd = await p.evaluate(() => document.getElementById("svLive").textContent.replace(/\s+/g, " "));
    const sy5 = (await rows("#svLive")).filter(r => r[0] && r[0].startsWith("s:"));
    ok(/같은 순간에 도착하도록/.test(hd) && !/5초 간격으로 도착하도록/.test(hd) && /설정의 연집 간격\(5초\)은 다음 동시 도착부터 적용됩니다/.test(hd) && /집결 시작까지 0:1[456]/.test(sy5[1][2]),
       "진행 중에 간격 설정을 5초로 고쳐도 머리말 · 줄은 그대로이고, 새 값은 다음부터라고 적는다", hd.slice(hd.indexOf("동시 도착"), hd.indexOf("동시 도착") + 60) + " … " + sy5[1][2]);
    await p.fill("#svStag", "0");
    ok(!/다음 동시 도착부터/.test(await p.evaluate(() => document.getElementById("svLive").textContent)), "설정을 되돌리면 그 문장이 사라진다");
    // 틱이 동시 도착 줄의 상태도 제자리에서 고친다 — 대기 → 곧
    // (재검증이 짚은 구멍: 틱의 동시 도착 갈래를 죽여도 아무 검사도 못 잡았다. 스텁으로는 못 보는 자리다)
    const waitC1 = () => p.evaluate(() => Math.round(svsSyncRows(SVS, svsNow()).filter(w => w.id === "c1")[0].wait * 1000));
    await p.evaluate(() => { document.querySelector('#svLive [data-cs="s::c1"]').__mark = 1; });
    await skew((await waitC1()) - 6000);
    await p.waitForTimeout(250);
    const t13 = await p.evaluate(() => { const e = document.querySelector('#svLive [data-cs="s::c1"]'); return {st: e.getAttribute("data-st"), same: e.__mark === 1, txt: e.querySelector(".svw").textContent}; });
    ok(t13.st === "soon" && t13.same && /^\d\.\d$/.test(t13.txt), "틱이 동시 도착 줄의 상태를 제자리에서 고친다 — 대기 → 곧 · 0.1초 단위 · 같은 노드", JSON.stringify(t13));
    await skew((await waitC1()) + 200);
    // 동시 도착 줄의 [집결함] 을 누르면 그 위에 우리 랠리 카드가 하나 더 선다 — 누른 줄이 그만큼 아래로 밀리면 안 된다
    const sRow = '#svLive [data-cs="s::c1"]';
    await p.locator(sRow + " .svdo").scrollIntoViewIfNeeded();
    const h0 = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY}; }, sRow);
    await p.click(sRow + ' .svdo[data-act="sdone"][data-id="c1"]');   // 줄의 버튼 — 위 카운트다운 칸에도 같은 「열었음」이 있다
    const h1 = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, cards: document.querySelectorAll("#svCards .svr").length}; }, sRow);
    ok(h1.cards === 3 && h1.doc - h0.doc > 40 && Math.abs(h1.top - h0.top) <= 1.5, "동시 도착 줄의 [집결함] — 위에 카드가 새로 서도 누른 줄은 화면의 같은 자리다",
       "화면 " + h0.top.toFixed(1) + " → " + h1.top.toFixed(1) + " · 문서 " + Math.round(h0.doc) + " → " + Math.round(h1.doc));
    const sy2 = (await rows("#svLive")).filter(r => r[0] && r[0].startsWith("s:"));
    ok(sy2.every(r => r[1] === "done") && /목표 \+0\.\d초 집결함/.test(sy2[1][2]) && (await st()).rallies.join() === "en:c3:50,us:c2:60,us:c1:44",
       "제때 [집결함] 을 누르면 목표 대비 +0.x초로 적힌다", sy2.map(r => r.slice(1).join(" ")).join(" | "));

    // ── ⑭ 폭 — 랠리 카드 · 카운터 줄 · 동시 도착 줄 · 명단이 다 떠 있는 상태에서 ──
    // 상대 Echo 의 카드에서는 우리 둘 다 동시 도착 랠리에 묶여 있다 → 줄 없이 접는 줄 하나(「2명 모두」 · 잠긴 칩 둘)
    const f14 = (await folds())[0];
    ok((await rows("#svLive")).length >= 2 && (await p.evaluate(() => document.querySelectorAll("#svCards .svr").length)) === 3 &&
       f14.rows === "" && /^우리 리더 2명 모두 — 간격을 못 맞춥니다/.test(f14.txt) && f14.chips.join(" ") === "BUTTON:c1:true:Alpha 랠리 중 BUTTON:c2:true:Bravo 랠리 중",
       "(전제) 카드 셋 · 동시 도착 줄 둘 · 상대 카드는 접는 줄 하나(둘 다 랠리 중이라 칩이 잠겨 있다)", JSON.stringify(f14));
    for (const w of [1400, 1280, 768, 430, 390, 360, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit();
      ok(r.body <= r.cw + 2, "SvS 탭 " + w + "px 에서 본문이 가로로 넘치지 않는다", r.body + "px / " + r.cw + "px" + (r.guilty.length ? " · 범인: " + r.guilty.join(" | ") : ""));
      ok(r.clip.length === 0 && r.squeeze.length === 0, "SvS 탭 " + w + "px 에서 줄의 숫자 · 버튼이 줄 밖으로 안 나가고 이름 칸이 안 찌그러진다", r.clip.concat(r.squeeze).join(" | "));
    }
    // 좁은 화면에서 지도는 자기 상자 안에서만 굴러간다 · 확대 버튼
    await p.setViewportSize({width: 390, height: 900});
    const z0 = await p.evaluate(() => { const w = document.getElementById("svWrap"); return {map: document.getElementById("svMap").getBoundingClientRect().width, wrap: w.clientWidth, sw: w.scrollWidth}; });
    await p.click("#svZi");
    const z1 = await p.evaluate(() => ({map: document.getElementById("svMap").getBoundingClientRect().width, body: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, zv: document.getElementById("svZv").textContent}));
    ok(z1.map > z0.map + 50 && z1.body <= z1.cw + 2 && /%/.test(z1.zv), "＋ 를 누르면 지도만 커지고 본문은 안 넘친다", JSON.stringify(z0) + " → " + JSON.stringify(z1));
    await p.click("#svZf");
    ok(await p.evaluate(() => { const w = document.getElementById("svWrap"); return w.scrollWidth <= w.clientWidth + 1; }), "「맞춤」을 누르면 지도가 상자에 딱 맞는다");
    // 영어 — 낱말이 길어 더 넓다
    await p.click("#lgEn");
    await p.waitForTimeout(120);
    for (const w of [430, 390, 360, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit();
      ok(r.body <= r.cw + 2 && r.clip.length === 0 && r.squeeze.length === 0, "영어 — SvS 탭 " + w + "px 에서 본문이 안 넘치고 줄이 안 잘리고 이름 칸이 안 찌그러진다", r.body + "px / " + r.cw + "px " + r.guilty.concat(r.clip, r.squeeze).join(" | "));
    }
    const enTxt = await p.evaluate(() => document.getElementById("tab-svs").innerText + [...document.querySelectorAll("#tab-svs [title],#tab-svs [aria-label],#tab-svs [placeholder]")]
      .map(e => (e.getAttribute("title") || "") + (e.getAttribute("aria-label") || "") + (e.getAttribute("placeholder") || "")).join(" ") + [...document.querySelectorAll("#tab-svs title")].map(e => e.textContent).join(" "));
    ok(!/[가-힣]/.test(enTxt), "한국어로 열고 English 를 눌러도 SvS 탭(랠리 · 동시 도착 · 명단이 뜬 상태)에 한글이 없다", [...new Set(enTxt.match(/[가-힣][가-힣 ·]*/g) || [])].slice(0, 5).join(" | "));
    ok(/sync landing/i.test(enTxt) && /Started/.test(enTxt) && /Rally tracker/i.test(enTxt), "영어 문구로 바뀌어 있다", enTxt.replace(/\s+/g, " ").slice(0, 120));
    await p.click("#lgKo");
    await p.setViewportSize({width: 1280, height: 720});
    // 출발한 랠리는 점이 나타나 캐슬 쪽으로 움직인다
    await skew(await p.evaluate(() => svsDepart(SVS.rallies[0]) + 3000 - svsNow()));
    await p.waitForTimeout(250);
    const d14 = await p.evaluate(() => {
      const r = SVS.rallies[0], d = document.querySelector('#svMap .svdot[data-mr="' + r.id + '"]');
      return {show: getComputedStyle(d).display !== "none", phase: d.getAttribute("data-phase"),
              moved: Math.round(Math.abs(+d.getAttribute("cx") - +d.getAttribute("data-x1")) + Math.abs(+d.getAttribute("cy") - +d.getAttribute("data-y1"))),
              label: document.querySelector('#svCards [data-pl="' + r.id + '"]').textContent, n: SVS.rallies.length};
    });
    ok(d14.show && d14.phase === "march" && d14.moved >= 1 && d14.label === "행군 중" && d14.n === 3, "출발하면 점이 나타나 캐슬 쪽으로 움직이고 카드가 「행군 중」이 된다", JSON.stringify(d14));

    // ── ⑮ 비우기는 두 번 눌러야 한다 ──
    await p.click('#svLive [data-act="wipe"]');
    ok((await st()).rallies.length === 3, "「랠리 · 기록 비우기」 한 번으로는 안 지워진다");
    await p.click('#svLive [data-act="wipe"]');
    const s15 = await st();
    ok(s15.rallies.length === 0 && s15.log === 0 && !s15.sync && s15.cities.length === 4, "두 번째에 랠리 · 기록만 지워지고 도시는 남는다", JSON.stringify(s15).slice(0, 140));

    // ── ⑯ 내보내기 → 전부 지우기 → 붙여넣기 ──
    await p.click("#svExport");
    const json = await p.inputValue("#svJson");
    ok(/"Alpha"/.test(json) && !/rallies|"log"/.test(json), "내보낸 JSON 에 배치가 들어 있고 랠리 · 기록은 없다", json.slice(0, 80));
    await p.click("#svReset");
    ok((await st()).cities.length === 4, "「전부 지우기」도 한 번으로는 안 지워진다");
    await p.click("#svReset");
    ok((await st()).cities.length === 0 && (await p.evaluate(() => document.querySelectorAll("#svMap .svcity").length)) === 0, "두 번째에 지도가 빈다");
    await p.click("#svImport");
    await p.fill("#svJson", json);
    await p.click("#svApply");
    const s16 = await st();
    ok(s16.cities.join(" ") === "c1:us:Alpha:44:true c2:us:Bravo:60:true c3:en:Echo:50:true c4:en:Foxtrot:47:true" && (await p.evaluate(() => document.querySelectorAll("#svMap .svcity").length)) === 4,
       "붙여넣어 적용하면 도시 넷이 되살아난다", s16.cities.join(" "));
    // 전투 중에 붙여넣으면 — 무엇이 지워지는지 미리 말하고, [적용] 은 두 번 눌러야 한다
    await p.click('#svMode [data-v="live"]');
    await p.click('#svLive [data-act="trig"][data-id="c3"]');
    await p.click("#svImport");
    const im = await p.textContent("#svIoMsg");
    ok(/지금 배치를 덮어쓰고, 진행 중인 랠리 · 동시 도착 · 기록도 지웁니다/.test(im), "붙여넣기 안내가 랠리 · 동시 도착 · 기록도 지운다고 미리 말한다", im);
    await p.fill("#svJson", json);
    await p.click("#svApply");
    const a1 = await p.evaluate(() => ({r: SVS.rallies.length, msg: document.getElementById("svIoMsg").textContent, open: !document.getElementById("svJson").hidden}));
    ok(a1.r === 1 && /한 번 더 누르면/.test(a1.msg) && a1.open, "랠리가 진행 중이면 [적용] 첫 누름은 확인만 — 랠리가 그대로다", JSON.stringify(a1));
    await p.click("#svApply");
    const a2 = await p.evaluate(() => ({r: SVS.rallies.length, c: SVS.cities.length, msg: document.getElementById("svIoMsg").textContent, cards: document.querySelectorAll("#svCards .svr").length}));
    ok(a2.r === 0 && a2.c === 4 && a2.cards === 0 && /진행 중이던 랠리 · 동시 도착 · 기록은 지웠습니다/.test(a2.msg), "둘째 누름에 적용하고, 랠리를 지웠다고 적는다", JSON.stringify(a2));
    await p.fill("#svJson", "{bad").catch(() => {});

    // ── ⑯-1 접는 줄 · 누른 줄은 제자리 — 상대 셋이 연달아 건다 ──
    // 우리 넷(Alpha 44 · Charlie 47 · Delta 49 · Bravo 60) · 상대 셋(Foxtrot 47 · Echo 50 · Golf 55).
    // 한 리더가 집결하면 다른 카드에서 그 리더가 접힌다 — 그때 누른 줄이 화면에서 밀리면 이어 누른 손가락이 엉뚱한 버튼에 닿는다. 스텁으로는 못 보는 자리다.
    await p.evaluate(() => {
      window.__skew = 0; svsNow = function () { return Date.now(); };
      svsAddCity(SVS, {x: 7, y: 4, side: "us", name: "Charlie", march: 47});
      svsAddCity(SVS, {x: 9, y: 5, side: "us", name: "Delta", march: 49});
      svsAddCity(SVS, {x: 13, y: 8, side: "en", name: "Golf", march: 55});
      svsCommit();
    });
    const ids = await p.evaluate(() => Object.fromEntries(SVS.cities.map(c => [c.name, c.id])));
    const mx = await p.evaluate(() => [...document.querySelectorAll("#svMx tbody tr")].map(r => [...r.children].map(c => (c.getAttribute("data-k") ? c.getAttribute("data-k") + ":" : "") + c.innerText.replace(/\s+/g, " ").trim()).join(" | ")));
    ok(mx.join(" / ") === ["Alpha 44초 | ok:5초 뒤 | ok:8초 뒤 | ok:13초 뒤", "Charlie 47초 | ok:2초 뒤 | ok:5초 뒤 | ok:10초 뒤", "Delta 49초 | edge:즉시 도착 +2초 | ok:3초 뒤 | ok:8초 뒤",
      "Bravo 60초 | no:✕ 도착 +13초 | no:✕ 도착 +10초 | no:✕ 도착 +5초"].join(" / "), "카운터 가능 표 — 리더를 놓으면 따라온다(우리 넷 × 상대 셋 · 0초 칸은 「즉시」)", mx.join(" / "));
    for (const nm of ["Echo", "Golf", "Foxtrot"]) await p.click('#svLive [data-act="trig"][data-id="' + ids[nm] + '"]');
    const f0 = await folds();
    const byName = Object.fromEntries((await p.evaluate(() => SVS.rallies.map(r => [r.name, r.id]))));
    const want = id => f0.find(c => c.rid === id);
    ok(f0.length === 3 && f0.map(c => c.rid).join() === [byName.Foxtrot, byName.Echo, byName.Golf].join() &&
       f0.every(c => c.rows.split(" ").map(s => s.split(":")[0]).sort().join() === [ids.Alpha, ids.Charlie, ids.Delta].sort().join() && c.chips.length === 1 && c.chips[0].startsWith("BUTTON:" + ids.Bravo + ":false:Bravo +")),
       "상대 셋이 걸면 카드 셋(도착이 이른 순) — 카드마다 맞출 수 있는 셋은 줄로 · 못 맞추는 Bravo 는 칩으로", JSON.stringify(f0.map(c => [c.rows, c.chips.join(" ")])));
    ok(want(byName.Golf).rows.split(" ")[0].startsWith(ids.Delta + ":") && want(byName.Golf).rows.split(" ")[2].startsWith(ids.Alpha + ":"), "줄은 집결 시각이 이른 순(행군이 긴 Delta 가 위)", want(byName.Golf).rows);

    // 맨 아래 Golf 카드에서 Alpha 의 [집결함] 을 누른다 — 위의 두 카드에서 Alpha 가 접혀 카드가 줄어든다
    const rowSel = '#svCards [data-cs="c:' + byName.Golf + ":" + ids.Alpha + '"]';
    await p.locator(rowSel + " .svdo").scrollIntoViewIfNeeded();
    const y0 = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, sy: window.scrollY}; }, rowSel);
    await p.click(rowSel + " .svdo");
    const y1 = await p.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, st: e.getAttribute("data-st")}; }, rowSel);
    const f1 = await folds();
    ok(y1.st === "done" && f1.slice(0, 2).every(c => !c.rows.includes(ids.Alpha + ":") && c.chips[0] === "BUTTON:" + ids.Alpha + ":true:Alpha 랠리 중" && c.chips.length === 2 && /^그 밖 2명/.test(c.txt)),
       "Alpha 가 집결하면 다른 두 카드에서는 Alpha 가 접힌다 — 잠긴 칩 「랠리 중」(덜 늦는 리더가 앞)", JSON.stringify(f1.map(c => [c.rows, c.chips.join(" ")])));
    ok(y0.doc - y1.doc > 40, "(전제) 위의 카드가 줄어 그 줄의 문서 위치가 실제로 올라갔다", Math.round(y0.doc) + " → " + Math.round(y1.doc));
    ok(Math.abs(y1.top - y0.top) <= 1.5, "누른 줄은 화면의 같은 자리에 있다(밀린 만큼 화면을 따라 옮긴다)", y0.top.toFixed(1) + " → " + y1.top.toFixed(1) + " (스크롤 " + Math.round(y0.sy) + ")");
    ok(want(byName.Golf).rows.split(" ").map(s => s.split(":")[0]).join() === f1[2].rows.split(" ").map(s => s.split(":")[0]).join() && f1[2].chips.length === 1,
       "누른 카드 안의 줄 순서는 그대로다(집결한 줄도 제자리)", f1[2].rows);

    // 접힌 Bravo 의 칩을 빠르게 두 번 누른다(Echo 카드) — 랠리는 하나만 서고, 칩은 제자리에서 ✓ 표시가 된다
    const chipSel = '#svCards [data-ph="' + byName.Echo + '"] .svlate[data-id="' + ids.Bravo + '"]';
    await p.locator(chipSel).scrollIntoViewIfNeeded();
    const b0 = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return {x: r.left, y: r.top, h: r.height, n: SVS.rallies.length}; }, chipSel);
    await p.dblclick(chipSel);
    const b1 = await p.evaluate(a => { const e = document.querySelector('#svCards [data-ph="' + a[0] + '"] .svlate[data-fd="' + a[1] + '"]'), r = e ? e.getBoundingClientRect() : null;
      return {tag: e ? e.tagName : "", txt: e ? e.textContent.replace(/\s+/g, " ").trim() : "", x: r ? r.left : -1, y: r ? r.top : -1, h: r ? r.height : -1, n: SVS.rallies.length,
              vs: SVS.rallies.filter(q => q.city === a[1]).map(q => q.vs).join()}; }, [byName.Echo, ids.Bravo]);
    ok(b1.n === b0.n + 1 && b1.vs === byName.Echo, "접힌 리더의 칩을 누르면 늦은 카운터가 선다 — 두 번 눌러도 하나만", JSON.stringify(b1));
    ok(b1.tag === "SPAN" && /^✓ Bravo \+\d\d\.\d초$/.test(b1.txt) && Math.abs(b1.x - b0.x) <= 1.5 && Math.abs(b1.y - b0.y) <= 1.5,
       "그 칩은 같은 자리에서 ✓ 표시(버튼이 아니다)로 바뀐다 — 이어 누른 손가락이 다른 버튼에 안 닿는다", JSON.stringify([b0, b1]));
    ok(Math.abs(b1.h - b0.h) <= 0.5, "✓ 표시의 높이는 칩과 같다 — 접는 줄의 높이가 안 바뀌어 아래 줄이 안 밀린다", b0.h.toFixed(1) + "px → " + b1.h.toFixed(1) + "px");
    const f2 = await folds();
    ok(f2[0].chips.join(" ") === "BUTTON:" + ids.Alpha + ":true:Alpha 랠리 중 BUTTON:" + ids.Bravo + ":true:Bravo 랠리 중" && f2[2].chips.join(" ") === "BUTTON:" + ids.Bravo + ":true:Bravo 랠리 중",
       "다른 카드에서는 Bravo 의 칩이 잠긴다(「랠리 중」)", JSON.stringify(f2.map(c => c.chips.join(" "))));

    // 카드의 「시작 보정」 — 맨 아래 Golf 카드를 10초 당기면 도착이 가장 일러져 맨 위로 올라간다. 누른 카드는 화면의 같은 자리여야 한다
    // (줄이 아니라 카드에 달린 버튼이라, 화면 고정이 줄만 잡으면 여기서 카드가 손가락 밑에서 사라진다)
    const cardSel = '#svCards [data-ph="' + byName.Golf + '"]', nudge = v => cardSel + ' [data-act="t0"][data-v="' + v + '"]';
    const cardAt = () => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, ord: [...document.querySelectorAll("#svCards .svr.en")].map(e => e.getAttribute("data-ph")).join()}; }, cardSel);
    await p.locator(nudge(-5)).scrollIntoViewIfNeeded();
    const c0 = await cardAt();
    await p.click(nudge(-5));
    await p.click(nudge(-5));
    const c1 = await cardAt();
    ok(c0.ord === [byName.Foxtrot, byName.Echo, byName.Golf].join() && c1.ord === [byName.Golf, byName.Foxtrot, byName.Echo].join() && c0.doc - c1.doc > 100,
       "(전제) 시작을 10초 당긴 Golf 카드가 맨 위로 올라갔다", c0.ord + " → " + c1.ord + " · 문서 " + Math.round(c0.doc) + " → " + Math.round(c1.doc));
    ok(Math.abs(c1.top - c0.top) <= 1.5, "카드의 버튼(시작 보정)을 눌러 카드 순서가 바뀌어도 누른 카드는 화면의 같은 자리다", c0.top.toFixed(1) + " → " + c1.top.toFixed(1));
    await p.click(nudge(5));
    await p.click(nudge(5));
    const c2 = await cardAt(), fBack = await folds();
    ok(c2.ord === c0.ord && Math.abs(c2.top - c0.top) <= 1.5 && JSON.stringify(fBack.map(c => c.chips)) === JSON.stringify(f2.map(c => c.chips)),
       "되돌리면 카드 순서 · 접는 줄이 그대로 돌아온다 — 이번에도 누른 카드는 제자리", c2.ord + " · " + c0.top.toFixed(1) + " → " + c2.top.toFixed(1));

    // 폭 — 줄 · 접는 줄 · 표가 다 떠 있는 상태에서
    for (const w of [1400, 768, 430, 390, 360, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit();
      ok(r.body <= r.cw + 2 && r.clip.length === 0 && r.squeeze.length === 0, "접는 줄 · 카운터 가능 표가 뜬 상태 — " + w + "px 에서 본문이 안 넘치고 줄 · 칩이 안 잘린다", r.body + "px / " + r.cw + "px " + r.guilty.concat(r.clip, r.squeeze).join(" | "));
    }
    const x16 = await p.evaluate(() => { const x = document.querySelector("#svMx .xscroll"), pn = x.closest(".panel").getBoundingClientRect(), r = x.getBoundingClientRect(); return {in: r.right <= pn.right + 1 && r.left >= pn.left - 1, scroll: x.scrollWidth > x.clientWidth}; });
    ok(x16.in, "320px 에서 카운터 가능 표는 자기 상자 안에서만 굴러간다", JSON.stringify(x16));
    await p.click("#lgEn");
    await p.waitForTimeout(120);
    for (const w of [430, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit();
      ok(r.body <= r.cw + 2 && r.clip.length === 0 && r.squeeze.length === 0, "영어 — 접는 줄 · 카운터 가능 표가 뜬 상태 " + w + "px 에서 본문이 안 넘치고 줄 · 칩이 안 잘린다", r.body + "px / " + r.cw + "px " + r.guilty.concat(r.clip, r.squeeze).join(" | "));
    }
    const en16 = await p.evaluate(() => document.getElementById("svLive").innerText + " " + document.getElementById("svMx").innerText + " " + document.getElementById("svLbMx").innerText);
    ok(!/[가-힣]/.test(en16) && /more — cannot make the gap/.test(en16) && /in a rally/.test(en16) && /at once/i.test(en16) && /in 13s/.test(en16) && /counter table/i.test(en16),
       "영어 — 접는 줄 · 칩 · 카운터 가능 표에 한글이 없다", [...new Set(en16.match(/[가-힣][가-힣 ·]*/g) || [])].slice(0, 5).join(" | ") || en16.replace(/\s+/g, " ").slice(0, 100));
    await p.click("#lgKo");
    await p.setViewportSize({width: 1280, height: 720});

    // 묶어 둔 랠리가 도착하면 칩이 열린다 — 위의 리더 버튼이 열릴 때 같이 다시 그린다
    await skew(await p.evaluate(a => svsLand(SVS.rallies.filter(q => q.city === a)[0]) + 400 - svsNow(), ids.Alpha));
    await p.waitForTimeout(350);
    const f3 = await folds();
    ok(f3.length >= 1 && f3.every(c => c.rid === byName.Golf || /^BUTTON:[^:]+:false:Alpha \+\d+초$/.test(c.chips.filter(k => k.includes(":Alpha"))[0] || "")) &&
       (await p.evaluate(a => !document.querySelector('#svLive [data-act="trig"][data-id="' + a + '"]').disabled, ids.Alpha)),
       "Alpha 의 랠리가 도착하면 다른 카드의 Alpha 칩이 열리고 숫자가 뜬다(접힌 채로)", JSON.stringify(f3.map(c => c.chips.join(" "))));

    // 키보드 — 누른 버튼은 표시(✓ · 「집결함」)로 바뀌어 사라진다. 포커스가 body 로 빠지면 다음 Tab 이 트래커 맨 앞에서 다시 시작한다
    const focusAt = () => p.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? "body" : a.tagName + "|" + (a.getAttribute("data-fd") || "") + "|" + (a.getAttribute("data-cs") || "") + "|" + a.textContent.replace(/\s+/g, " ").trim().slice(0, 24); });
    const kChip = '#svCards [data-ph="' + byName.Foxtrot + '"] .svlate[data-id="' + ids.Alpha + '"]';
    await p.focus(kChip);
    await p.keyboard.press("Enter");
    const fk1 = await focusAt();
    ok((await p.evaluate(a => SVS.rallies.filter(q => q.city === a[0] && q.vs === a[1]).length, [ids.Alpha, byName.Foxtrot])) === 1 && new RegExp("^SPAN\\|" + ids.Alpha + "\\|\\|✓ Alpha \\+").test(fk1),
       "칩에서 Enter — 늦은 카운터가 서고 포커스는 그 자리의 ✓ 표시로 간다(body 로 안 빠진다)", fk1);
    const kRow = "c:" + byName.Golf + ":" + ids.Charlie;
    await p.focus('#svCards [data-cs="' + kRow + '"] .svdo');
    await p.keyboard.press("Enter");
    const fk2 = await focusAt();
    ok(fk2.startsWith("LI||" + kRow + "|Charlie") && (await p.evaluate(s => document.querySelector('#svCards [data-cs="' + s + '"]').getAttribute("data-st"), kRow)) === "done",
       "줄의 [집결함] 에서 Enter — 포커스는 「집결함」이 된 그 줄로 간다", fk2);
    await p.click('#svCards [data-cs="c:' + byName.Golf + ":" + ids.Delta + '"] .svdo');
    const fk3 = await focusAt();
    ok(!/^(LI|SPAN)\|/.test(fk3) && (await p.evaluate(a => SVS.rallies.some(q => q.city === a), ids.Delta)), "마우스로 누른 줄에는 포커스를 옮기지 않는다(포커스 링이 안 뜬다)", fk3);
    // 즉석 랠리를 행군 칸의 Enter 로 — 이 길도 폼을 제자리에 둔다
    await p.fill("#svAdName", "Kilo");
    await p.fill("#svAdM", "33");
    await p.focus("#svAdM");
    const ak0 = await p.evaluate(() => { const r = document.getElementById("svAdGo").getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, n: SVS.rallies.length}; });
    await p.keyboard.press("Enter");
    const ak1 = await p.evaluate(() => { const r = document.getElementById("svAdGo").getBoundingClientRect(); return {top: r.top, doc: r.top + window.scrollY, n: SVS.rallies.length}; });
    ok(ak1.n === ak0.n + 1 && ak1.doc - ak0.doc > 100 && Math.abs(ak1.top - ak0.top) <= 1.5, "즉석 랠리를 Enter 로 넣어도 폼은 화면의 같은 자리다",
       "화면 " + ak0.top.toFixed(1) + " → " + ak1.top.toFixed(1) + " · 문서 " + Math.round(ak0.doc) + " → " + Math.round(ak1.doc));
    // 뒷정리 — 다음 단계(영어로 바로 열기)는 도시 넷을 기대한다
    await p.evaluate(a => { a.forEach(id => svsDelCity(SVS, id)); SVS.rallies = []; SVS.log = []; SVS.sync = null; window.__skew = 0; svsNow = function () { return Date.now(); }; svsCommit(); }, [ids.Charlie, ids.Delta, ids.Golf]);
    ok((await st()).cities.length === 4 && (await st()).rallies.length === 0, "(뒷정리) 도시 넷 · 랠리 없음");

    // ── ⑯-2 연쇄 — 캐슬 도착 순서 · 카드의 연쇄 표시 · 수성 · 연집 간격 (2026-11-15) ──
    // 전략: 상대가 연집으로 건다 → 우리 다른 리더가 카운터 → 상대가 역카운터 → 우리가 다시 카운터.
    // 우리 셋(Alpha 44 · Charlie-Longname 47 · Bravo 60 = 수성) · 상대 둘(Foxtrot 47 · Echo 50) + 즉석 상대 하나(행군 60).
    {   // (이름이 앞 단계와 겹치지 않게 블록으로 가둔다)
    await p.evaluate(() => { svsAddCity(SVS, {x: 7, y: 4, side: "us", name: "Charlie-Longname", march: 47}); svsCommit(); });
    const cid = await p.evaluate(() => Object.fromEntries(SVS.cities.map(c => [c.name.split("-")[0], c.id])));
    const holdSel = id => '#svLive [data-act="hold"][data-id="' + id + '"]';
    const trigSel = id => '#svLive [data-act="trig"][data-id="' + id + '"]';
    await p.click(holdSel(cid.Bravo));
    await p.evaluate(s => { document.querySelector(s).__m = 1; }, holdSel(cid.Bravo));
    await p.waitForTimeout(350);
    const h1 = await p.evaluate(a => {
      const b = document.querySelector(a[0]), t = document.querySelector(a[1]), pin = document.querySelector("#svMap .svcity.hold .svpin"), nt = document.querySelector('#svMx [data-k="hold"]');
      return {hold: SVS.hold, on: b.getAttribute("aria-pressed"), same: b.__m === 1, dis: t.disabled, bz: t.hasAttribute("data-bz"), txt: t.innerText.replace(/\s+/g, " ").trim(),
              pins: document.querySelectorAll("#svMap .svcity.hold").length, sw: pin ? getComputedStyle(pin).strokeWidth : "", mx: nt ? nt.innerText : "",
              mxRows: [...document.querySelectorAll("#svMx tbody tr th")].map(e => e.innerText.replace(/\s+/g, " ").trim().split(" ")[0]).join(),
              picks: [...document.querySelectorAll('#svLive [data-act="pick"]')].map(e => e.getAttribute("data-id")).join()};
    }, [holdSel(cid.Bravo), trigSel(cid.Bravo)]);
    ok(h1.hold === cid.Bravo && h1.on === "true" && h1.dis && !h1.bz && /Bravo/.test(h1.txt) && /수성 중/.test(h1.txt), "수성 칩을 누르면 켜지고 그 리더의 버튼이 잠긴다(「수성 중」)", JSON.stringify(h1));
    ok(h1.pins === 1 && h1.sw === "3px" && /Bravo/.test(h1.mx) && h1.mxRows === "Alpha,Charlie-Longname" && h1.picks === [cid.Alpha, cid.Charlie].join(),
       "지도의 그 도시에 테두리 · 카운터 가능 표와 동시 도착 고르기에서 빠진다", JSON.stringify(h1));
    ok(h1.same, "잠긴 수성 버튼 때문에 틱이 트래커를 계속 다시 그리지 않는다(350ms 뒤에도 같은 칩 노드)");
    // 키보드 — 칩은 다시 그려져도 포커스가 그 칩에 남는다
    await p.focus(holdSel(cid.Bravo));
    await p.keyboard.press("Enter");
    const hk1 = await p.evaluate(() => { const a = document.activeElement; return [String(SVS.hold), a && a.getAttribute("data-act"), a && a.getAttribute("data-id"), a && a.getAttribute("aria-pressed")].join("|"); });
    await p.keyboard.press("Enter");
    const hk2 = await p.evaluate(() => { const a = document.activeElement; return [String(SVS.hold), a && a.getAttribute("data-act"), a && a.getAttribute("data-id"), a && a.getAttribute("aria-pressed")].join("|"); });
    ok(hk1 === "null|hold|" + cid.Bravo + "|false" && hk2 === cid.Bravo + "|hold|" + cid.Bravo + "|true", "칩에서 Enter — 풀리고 다시 켜진다 · 포커스는 그 칩에 남는다", hk1 + " → " + hk2);
    // 새로 고쳐도 남는다
    await reload();
    ok(await p.evaluate(a => SVS.hold === a[0] && document.querySelector(a[1]).getAttribute("aria-pressed") === "true", [cid.Bravo, holdSel(cid.Bravo)]), "새로 고쳐도 수성 표시가 남는다");
    await p.click('#svMode [data-v="live"]');
    await p.fill("#svStag", "1.5");
    ok((await p.evaluate(() => SVS.stagger)) === 1.5, "(전제) 연집 간격 1.5초");

    const ordOf = () => p.evaluate(() => [...document.querySelectorAll("#svLive .svord .svo")].map(li => [li.getAttribute("data-od"), li.classList.contains("en") ? "en" : "us", li.getAttribute("data-phase"), li.querySelector(".svon").innerText.replace(/\s+/g, " ").trim(), li.querySelector(".svoi").innerText.replace(/\s+/g, " ").trim()].join("|")));
    const noteOf = k => p.evaluate(s => { const e = document.querySelector('#svLive [data-k="' + s + '"]'); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, k);
    const tagsOf = r => p.evaluate(s => [...document.querySelectorAll('#svCards [data-ph="' + s + '"] .svlk .tag')].map(t => t.getAttribute("data-k") + ":" + t.innerText.replace(/\s+/g, " ").trim()), r);
    const ridOf = () => p.evaluate(() => Object.fromEntries(SVS.rallies.map(r => [r.name.split("-")[0], r.id])));
    const settle = () => p.waitForTimeout(350);

    await p.click(trigSel(cid.Echo));
    const o1 = await p.evaluate(() => ({ord: document.querySelectorAll("#svLive .svord").length, lk: [...document.querySelectorAll("#svCards .svlk .tag")].map(t => t.getAttribute("data-k") + ":" + t.innerText.trim()).join(" | ")}));
    ok(o1.ord === 0 && o1.lk === "nocover:받는 우리 랠리 없음", "상대 랠리가 하나면 목록은 없고 카드에 「받는 우리 랠리 없음」", JSON.stringify(o1));
    await p.click(trigSel(cid.Foxtrot));
    let rid = await ridOf();
    const o2 = await ordOf();
    ok(o2.length === 2 && o2[0] === rid.Foxtrot + "|en|gather|🔴 Foxtrot|연집 1/2" && new RegExp("^" + rid.Echo + "\\|en\\|gather\\|🔴 Echo\\|\\+[23]\\.\\d초 · 연집 2/2$").test(o2[1]),
       "둘째 상대 랠리가 서면 「캐슬 도착 순서」가 뜬다 — 이른 순 · 연집 자리", o2.join(" / "));
    ok(/맨 뒤 도착 2건이 상대\(Foxtrot · Echo\)입니다 — 그 뒤에 도착하는 우리 랠리가 없습니다/.test(await noteOf("tail")) && (await noteOf("gaps")) === "" && /어느 랠리가 이기는지는 계산하지 않습니다/.test(await noteOf("terms")),
       "맨 뒤가 상대 연집이면 경고 줄 · 낱말 풀이가 뜬다", await noteOf("tail"));
    ok((await p.evaluate(b => document.querySelectorAll('#svCards [data-cs$=":' + b + '"], #svCards .svlate[data-id="' + b + '"]').length, cid.Bravo)) === 0 &&
       (await rows("#svCards")).length === 4, "카운터 줄에 수성 중인 Bravo 가 없다(줄에도 칩에도) — 카드 둘에 Alpha · Charlie 줄만", JSON.stringify((await rows("#svCards")).map(r => r[0])));
    // 틱 — 목록의 남은 시간은 같은 노드에서 줄어든다
    await settle();
    const k0 = await p.evaluate(() => { const li = document.querySelector("#svLive .svord .svo"), b = li.querySelector(".svot"); li.__m = 1; b.__m = 1; return b.textContent; });
    await p.waitForTimeout(1300);
    const k1 = await p.evaluate(() => { const li = document.querySelector("#svLive .svord .svo"), b = li.querySelector(".svot"); return {txt: b.textContent, same: li.__m === 1 && b.__m === 1}; });
    ok(k1.same && k1.txt !== k0 && /^\d:\d\d$/.test(k0) && /^\d:\d\d$/.test(k1.txt), "틱이 도착 순서의 남은 시간을 제자리에서 고친다(같은 노드)", k0 + " → " + JSON.stringify(k1));

    // Charlie 가 Echo 를 받는다(제때) — 남은 Alpha 줄은 연집 간격만큼 밀린다
    const echoCard = '#svCards [data-ph="' + rid.Echo + '"]';
    await skew(Math.round((await p.evaluate(a => svsCounter(SVS, svsRally(SVS, a[0]), svsNow()).filter(w => w.id === a[1])[0].wait, [rid.Echo, cid.Charlie])) * 1000) + 300);
    const snap = () => p.evaluate(a => ({w: svsCounter(SVS, svsRally(SVS, a[0]), svsNow()).filter(w => w.id === a[1])[0].wait, t: svsNow(),
      rows: [...document.querySelectorAll(a[2] + " .svrow")].map(li => li.getAttribute("data-cs").split(":")[2]).join(), jl: document.querySelector(a[2] + " .jlab").innerText.replace(/\s+/g, " ").trim()}), [rid.Echo, cid.Alpha, echoCard]);
    const q0 = await snap();
    await p.click('#svCards [data-cs="c:' + rid.Echo + ":" + cid.Charlie + '"] .svdo');
    const q1 = await snap();
    ok(/^카운터 상대 도착 2초 뒤에 우리 랠리가 도착하려면$/i.test(q0.jl) && /^카운터 · 2번째 자리 상대 도착 3\.5초 뒤에 우리 랠리가 도착하려면 \(간격 2초 \+ 연집 간격 1\.5초 × 1\)$/i.test(q1.jl),
       "카운터 하나가 서면 그 카드의 머리말이 「2번째 자리 · 3.5초」가 된다", q0.jl + " → " + q1.jl);
    // 수성 표시를 방금 카운터를 건 Charlie 로 옮긴다 — 그 카드의 「집결함」 줄 · 머리말은 그대로여야 한다(독립 검증 F3)
    {
      // (줄의 상태는 시간이 흐르면 바뀌므로 Charlie 의 「집결함」만 본다 — 나머지는 줄이 있는지만)
      const cardOf = () => p.evaluate(a => {
        const li = document.querySelector(a[0] + ' [data-cs$=":' + a[1] + '"]');
        return {hold: SVS.hold, ids: [...document.querySelectorAll(a[0] + " .svrow")].map(e => e.getAttribute("data-cs").split(":")[2]).join(),
                charlie: li ? li.getAttribute("data-st") : "(없음)", bravo: document.querySelectorAll(a[0] + ' [data-cs$=":' + a[2] + '"], ' + a[0] + ' .svlate[data-id="' + a[2] + '"]').length,
                jl: document.querySelector(a[0] + " .jlab").innerText.replace(/\s+/g, " ").trim()};
      }, [echoCard, cid.Charlie, cid.Bravo]);
      const c0 = await cardOf();
      await p.click(holdSel(cid.Charlie));
      const c1 = await cardOf();
      ok(c0.hold === cid.Bravo && c0.charlie === "done" && c0.bravo === 0 && c1.hold === cid.Charlie && c1.charlie === "done" && c1.jl === c0.jl && c1.bravo === 1,
         "카운터를 건 리더를 수성으로 표시해도 그 카드의 「집결함」 줄과 머리말이 남는다(풀린 Bravo 는 그 카드로 돌아온다)", JSON.stringify(c0) + " → " + JSON.stringify(c1));
      await p.click(holdSel(cid.Bravo));
      const c2 = await cardOf();
      ok(c2.hold === cid.Bravo && c2.ids === c0.ids && c2.charlie === "done" && c2.bravo === 0 && c2.jl === c0.jl, "표시를 Bravo 로 되돌리면 그 카드가 원래대로다", JSON.stringify(c2));
    }
    ok(Math.abs((q1.w - q0.w) + (q1.t - q0.t) / 1000 - 1.5) < 0.05 && q1.rows === q0.rows && q0.rows.split(",").length === 2, "남은 Alpha 줄의 집결 시각이 1.5초 밀린다 — 줄의 순서는 그대로",
       (q1.w - q0.w + (q1.t - q0.t) / 1000).toFixed(3) + " · " + q0.rows + " → " + q1.rows);
    rid = await ridOf();
    const o3 = await ordOf();
    ok(o3.length === 3 && new RegExp("^" + rid.Charlie + "\\|us\\|gather\\|🔵 Charlie-Longname\\|\\+2\\.[2-9]초 · 카운터$").test(o3[2]) && (await noteOf("tail")) === "" &&
       /합계 2\.[2-9]초 \(연집은 마지막 도착부터 센 값 · 첫 도착부터 세면 [45]\.\d초\)\.$/.test(await noteOf("gaps")), "카운터가 서면 목록 맨 뒤에 「카운터」 · 경고가 사라지고 합계 줄이 선다", o3.join(" / ") + " · " + (await noteOf("gaps")));
    const t3 = [await tagsOf(rid.Foxtrot), await tagsOf(rid.Echo), await tagsOf(rid.Charlie)].map(t => t.join(" , "));
    ok(/^wave:연집 1\/2 , cover:받는 우리 랠리 · Charlie-Longname \+[45]\.\d초$/.test(t3[0]) && /^wave:연집 2\/2 , cover:받는 우리 랠리 · Charlie-Longname \+2\.\d초$/.test(t3[1]) && /^role:카운터 · 상대 도착 \+2\.\d초$/.test(t3[2]),
       "카드의 연쇄 표시 — 상대 카드: 받는 우리 랠리 · 우리 카드: 카운터", t3.join(" / "));

    // 즉석 상대 랠리(행군 60초)가 그 뒤에 도착한다 = 역카운터
    await p.fill("#svAdName", "Hotel-Lima-Mike9");
    await p.fill("#svAdM", "60");
    await p.click("#svAdGo");
    rid = await ridOf();
    const o4 = await ordOf();
    ok(o4.length === 4 && new RegExp("^" + rid.Hotel + "\\|en\\|gather\\|🔴 Hotel-Lima-Mike9\\|\\+1\\d\\.\\d초 · 역카운터$").test(o4[3]) && /맨 뒤 도착이 상대\(Hotel-Lima-Mike9\)입니다/.test(await noteOf("tail")) &&
       /맨 뒤 상대 도착은 받는 랠리가 없어 뺐습니다\.$/.test(await noteOf("gaps")), "역카운터가 들어오면 목록에 「역카운터」 · 다시 경고 · 합계 줄이 그 도착을 뺐다고 적는다", o4.join(" / ") + " · " + (await noteOf("tail")));
    const t4 = [await tagsOf(rid.Charlie), await tagsOf(rid.Hotel)].map(t => t.join(" , "));
    ok(/, hit:역카운터 들어옴 · Hotel-Lima-Mike9 \+1\d\.\d초$/.test(t4[0]) && /^role:역카운터 · 우리 도착 \+1\d\.\d초 , nocover:받는 우리 랠리 없음$/.test(t4[1]), "우리 카드에 「역카운터 들어옴」 · 그 상대 카드에 「받는 우리 랠리 없음」", t4.join(" / "));
    // Alpha 가 그 역카운터를 받는다
    await skew(Math.round((await p.evaluate(a => svsCounter(SVS, svsRally(SVS, a[0]), svsNow()).filter(w => w.id === a[1])[0].wait, [rid.Hotel, cid.Alpha])) * 1000) + 300);
    await p.click('#svCards [data-cs="c:' + rid.Hotel + ":" + cid.Alpha + '"] .svdo');
    rid = await ridOf();
    const o5 = await ordOf();
    ok(o5.length === 5 && o5.map(o => o.split("|")[1]).join() === "en,en,us,en,us" && /카운터$/.test(o5[4]) && !/역카운터/.test(o5[4]) && (await noteOf("tail")) === "" && /합계 [45]\.\d초 \(/.test(await noteOf("gaps")) &&
       /cover:받는 우리 랠리 · Alpha \+2\.\d초$/.test((await tagsOf(rid.Hotel)).join(" , ")), "역카운터를 다시 받으면 경고가 사라진다 — 상대 2 → 우리 → 상대 → 우리", o5.join(" / ") + " · " + (await noteOf("gaps")));

    // 폭 — 도착 순서 다섯 줄 · 카드 표시 · 수성 칩 · 16자 이름이 다 떠 있는 상태에서
    // 이름은 **넓은 글자 16자**로 바꿔 놓고 잰다 — 라틴 16자는 좁아서 줄이 안 꺾이고 이름이 안 끊겨도 들어간다(변형을 심어 보니 그랬다). 한글 이름의 폭이다
    await p.evaluate(a => {
      const wide = ["一二三四五六七八九十甲乙丙丁戊己", "子丑寅卯辰巳午未申酉戌亥天地玄黃"];
      svsRally(SVS, a[0]).name = wide[0]; svsCity(SVS, a[1]).name = wide[1];
      SVS.rallies.forEach(r => { if (r.city === a[1]) r.name = wide[1]; });
      svsCommit();
    }, [rid.Hotel, cid.Charlie]);
    const chainFit = () => p.evaluate(() => {
      const bad = [];
      document.querySelectorAll("#svLive .svo, #svCards .svlk, #svLive .svhold").forEach(box => {
        const a = box.getBoundingClientRect();
        [...box.children].forEach(k => { const b = k.getBoundingClientRect(); if (b.width && (b.right > a.right + 1 || b.left < a.left - 1)) bad.push(String(box.className).slice(0, 10) + ">" + k.textContent.trim().slice(0, 14) + ":" + Math.round(b.right - a.right)); });
      });
      // 목록의 이름 칸이 숫자 · 표시에 밀려 찌그러지면 이름이 글자 단위로 꺾인다 — 그럴 때는 표시가 아랫줄로 내려가야 한다(카운터 줄의 이름 칸과 같은 기준)
      document.querySelectorAll("#svLive .svo .svon").forEach(n => { const w = n.getBoundingClientRect().width; if (w < 108) bad.push("svon 찌그러짐:" + n.textContent.trim().slice(0, 8) + ":" + Math.round(w)); });
      // 이름이 길면 줄 안에서 끊겨야 한다 — 목록 줄의 높이가 한 줄보다 커져도 글자가 줄 밖으로 나가면 안 된다
      document.querySelectorAll("#svLive .svo").forEach(li => { if (li.scrollWidth > li.clientWidth + 1) bad.push("svo 넘침:" + li.getAttribute("data-od") + ":" + (li.scrollWidth - li.clientWidth)); });
      return bad;
    });
    for (const w of [1400, 768, 430, 390, 360, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit(), c = await chainFit();
      ok(r.body <= r.cw + 2 && r.clip.length === 0 && r.squeeze.length === 0 && c.length === 0, "도착 순서 · 연쇄 표시 · 수성 칩이 뜬 상태 — " + w + "px 에서 본문이 안 넘치고 글자가 상자 밖으로 안 나간다",
         r.body + "px / " + r.cw + "px " + r.guilty.concat(r.clip, r.squeeze, c).join(" | "));
    }
    await p.click("#lgEn");
    await p.waitForTimeout(120);
    for (const w of [430, 360, 320]) {
      await p.setViewportSize({width: w, height: 900});
      const r = await fit(), c = await chainFit();
      ok(r.body <= r.cw + 2 && r.clip.length === 0 && r.squeeze.length === 0 && c.length === 0, "영어 — 도착 순서 · 연쇄 표시 · 수성 칩이 뜬 상태 " + w + "px 에서 본문이 안 넘치고 글자가 상자 밖으로 안 나간다",
         r.body + "px / " + r.cw + "px " + r.guilty.concat(r.clip, r.squeeze, c).join(" | "));
    }
    const enCh = await p.evaluate(() => document.getElementById("svLive").innerText + " " + document.getElementById("svMx").innerText + " " + document.getElementById("svLbStag").innerText + " " +
      [...document.querySelectorAll("#svMap .svcity.hold [aria-label], #svMap .svcity.hold title, #svMap .svcity.hold")].map(e => (e.getAttribute("aria-label") || "") + e.textContent).join(" "));
    ok(!/[가-힣]/.test(enCh) && /castle landing order/i.test(enCh) && /re-counter · /.test(enCh) && /chain 1\/2/.test(enCh) && /covered · /.test(enCh) && /re-countered · /.test(enCh) && /garrison/.test(enCh) && /chain interval/i.test(enCh),
       "영어 — 도착 순서 · 연쇄 표시 · 수성 · 연집 간격 문구에 한글이 없다", [...new Set(enCh.match(/[가-힣][가-힣 ·]*/g) || [])].slice(0, 5).join(" | ") || enCh.replace(/\s+/g, " ").slice(0, 120));
    await p.click("#lgKo");
    await p.setViewportSize({width: 1280, height: 720});

    // 출발하면 그 줄의 data-phase 가 제자리에서 바뀌고, 도착하면 흐려진다
    await settle();
    await p.evaluate(r => { document.querySelector('#svLive .svo[data-od="' + r + '"]').__m = 1; }, rid.Foxtrot);
    await skew(await p.evaluate(r => svsDepart(svsRally(SVS, r)) + 400 - svsNow(), rid.Foxtrot));
    const pm = await p.evaluate(r => { const li = document.querySelector('#svLive .svo[data-od="' + r + '"]'); return {ph: li.getAttribute("data-phase"), same: li.__m === 1}; }, rid.Foxtrot);
    ok(pm.ph === "march" && pm.same, "랠리가 출발하면 목록의 그 줄이 제자리에서 「행군」 단계가 된다(같은 노드)", JSON.stringify(pm));
    await skew(await p.evaluate(r => svsLand(svsRally(SVS, r)) + 400 - svsNow(), rid.Foxtrot));
    await settle();
    const pl = await p.evaluate(r => { const li = document.querySelector('#svLive .svo[data-od="' + r + '"]'); return {ph: li.getAttribute("data-phase"), op: getComputedStyle(li).opacity, txt: li.querySelector(".svot").textContent}; }, rid.Foxtrot);
    ok(pl.ph === "landed" && pl.op === "0.6" && pl.txt === "도착", "도착한 랠리의 줄은 흐려지고 「도착」이라고 적는다", JSON.stringify(pl));
    // 뒷정리
    await p.evaluate(a => { svsDelCity(SVS, a); SVS.rallies = []; SVS.log = []; SVS.sync = null; SVS.hold = null; SVS.stagger = 0; window.__skew = 0; svsNow = function () { return Date.now(); }; svsCommit(); }, cid.Charlie);
    ok((await st()).cities.length === 4 && (await st()).rallies.length === 0 && (await p.evaluate(() => SVS.hold)) === null, "(뒷정리) 도시 넷 · 랠리 없음 · 수성 표시 없음");
    }
    await p.close();

    // ── ⑰ 영어로 바로 연다 · 저장이 막힌 브라우저 ──
    const e = await open("?lang=en&tab=svs", sctx);
    const eTxt = await e.evaluate(() => document.getElementById("tab-svs").innerText);
    ok(!/[가-힣]/.test(eTxt) && /Battle/.test(eTxt) && (await e.evaluate(() => SVS.cities.length)) === 4, "?lang=en&tab=svs 로 바로 열어도 한글이 없다 · 저장된 배치가 그대로 뜬다",
       [...new Set(eTxt.match(/[가-힣][가-힣 ·]*/g) || [])].slice(0, 5).join(" | "));
    await e.close();
    {
      const bctx = await browser.newContext();
      bctx.on("weberror", x => errors.push(String(x.error())));
      bctx.setDefaultTimeout(6000);
      await bctx.addInitScript(() => { Object.defineProperty(window, "localStorage", {get() { throw new Error("storage blocked"); }}); });
      const b = await open("?tab=svs", bctx);
      await b.click('#svMap [data-c="8,5"]');
      await b.fill('#svSel [data-n="name"]', "Solo");
      await b.click('#svSel [data-act="add"]');
      await b.click('#svMode [data-v="live"]');
      await b.click('#svMap .svcity[data-id="c1"]');
      ok(await b.evaluate(() => SVS.cities.length === 1 && SVS.rallies.length === 1 && document.querySelectorAll("#svCards .svr.us").length === 1),
         "저장소 접근이 막힌 브라우저에서도 지도와 트래커는 그대로 돈다");
      await bctx.close();
    }
  } catch (e) {
    ok(false, "SvS 시나리오가 끝까지 돈다", String(e).split("\n")[0].slice(0, 220));
  } finally {
    await sctx.close().catch(() => {});
  }
  ok(errors.length === 0, "SvS 시나리오에서 에러 없음", errors.slice(0, 3).join(" | "));
}

// ── 3.10 SvS 칸별 행군 표 · 펫 버프 (2026-12-08) ─────────────────────────
// 오너 그림 두 장(펫 없음 25% · 펫 있음 55%)의 표 — 엔진 값은 svs-unit 이 324칸 × 2 로 본다.
// 여기서는 스텁이 못 보는 것: 진짜 select · 토글 클릭 · 포커스 · 새로 고침 · 390/320px 넘침 · 영어 한글 0.
section("SvS 칸별 행군 표 · 펫 버프");
{
  const tctx = await browser.newContext();
  tctx.on("weberror", e => errors.push(String(e.error())));
  tctx.setDefaultTimeout(6000);
  try {
    const p = await open("?tab=svs", tctx);
    const use = id => p.textContent('#svRoster [data-use="' + id + '"]');
    const auto = id => p.textContent('#svRoster [data-auto="' + id + '"]');
    const tt = xy => p.textContent('#svMap [data-tt="' + xy + '"]');
    const place = async (cell, name) => {
      await p.click('#svMap [data-c="' + cell + '"]');
      await p.click('#svSel [data-fside="us"]');
      await p.fill('#svSel [data-n="name"]', name);
      await p.fill('#svSel [data-n="march"]', "");
      await p.click('#svSel [data-act="add"]');
    };
    ok(await p.evaluate(() => document.querySelectorAll("#svMap .svtt").length === 64), "빈 지도 — 캐슬에 붙은 두 줄 64칸에 표 값이 적힌다");
    ok((await tt("5,5")) === "48" && (await tt("4,4")) === "61" && (await tt("8,5")) === "36", "지도 글자: 1줄 모서리 48 · 2줄 꼭짓점 61 · 1줄 가운데 36");
    ok((await p.getAttribute('#svBasis [data-act="pets"]', "aria-pressed")) === "false", "펫 버프는 기본 꺼짐");

    // ① 세 리더를 놓는다 — 둘은 표 칸, 하나는 표 밖(추정)
    await place("5,5", "Alpha");
    await place("4,8", "Bravo");
    await place("8,2", "Charlie");
    const ids = await p.evaluate(() => SVS.cities.map(c => c.name + "=" + c.id).join(" "));
    const id = n => new RegExp(n + "=(c\\d+)").exec(ids)[1];
    const A = id("Alpha"), B = id("Bravo"), C = id("Charlie");
    ok((await use(A)) === "48초" && (await use(B)) === "45초", "표 칸에 놓으면 행군이 표 값으로 채워진다 (48 · 45)", (await use(A)) + " " + (await use(B)));
    ok(/추정/.test(await auto(C)) && /표/.test(await auto(A)), "표 밖 칸은 「추정」, 표 칸은 「표」라고 적는다", (await auto(C)) + " / " + (await auto(A)));
    ok(await p.evaluate(() => document.querySelectorAll("#svMap .svtt").length === 62), "도시가 선 표 칸(둘)에는 지도 글자를 안 적는다");

    // ② 선택 패널의 칸 고르기 — Charlie 를 1줄 가운데(8,5)로
    await p.click('#svMap .svcity[data-id="' + C + '"]');
    await p.selectOption('#svSel select[data-f="cell"]', "8,5");
    ok((await p.evaluate(i => { const c = SVS.cities.find(x => x.id === i); return c.x + "," + c.y; }, C)) === "8,5" && (await use(C)) === "36초",
       "선택 패널에서 칸을 고르면 도시가 옮겨지고 행군이 표 값(36초)이 된다", await use(C));
    ok(await p.evaluate(() => [...document.querySelectorAll('#svSel select[data-f="cell"] option')].some(o => o.value === "5,5" && o.disabled)),
       "다른 도시가 선 칸은 고를 수 없다(disabled)");
    await p.evaluate(() => { const s = document.querySelector('#svSel select[data-f="cell"]'); s.value = "9,5"; s.dispatchEvent(new Event("change", {bubbles: true})); });
    ok((await p.evaluate(i => { const c = SVS.cities.find(x => x.id === i); return c.x + "," + c.y; }, C)) === "9,5" && (await use(C)) === "36초",
       "change 만 쏘는 환경에서도 선택 패널의 칸 고르기가 먹는다 (9,5 · 36초)", await use(C));

    // ③ 명단의 칸 고르기 — Bravo 를 2줄 6번(6,4) 으로
    await p.selectOption('#svRoster select[data-cell="' + B + '"]', "6,4");
    ok((await use(B)) === "50초", "명단에서 칸을 고르면 그 줄의 쓰는 값이 바뀐다 (50초)", await use(B));
    ok(await p.evaluate(i => document.activeElement && document.activeElement.getAttribute("data-cell") === i, B), "명단 select 를 고른 뒤에도 포커스가 그 select 에 남는다");

    // ④ 실측 — 표를 덮는다
    await p.fill('#svRoster [data-m="' + B + '"]', "52");
    await p.waitForTimeout(80);
    ok((await use(B)) === "52초", "실측을 넣으면 표 값을 덮는다 (52초)", await use(B));

    // ⑤ 펫 토글 — 표 칸과 지도 글자가 펫 있음 표로, 실측은 그대로
    await p.click('#svBasis [data-act="pets"]');
    ok((await p.getAttribute('#svBasis [data-act="pets"]', "aria-pressed")) === "true" && /55%/.test(await p.textContent("#svBasis")),
       "펫 버튼을 누르면 aria-pressed=true 이고 기준 문구가 55% 로 바뀐다");
    ok(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-act") === "pets"), "펫 버튼을 누른 뒤 포커스가 그 버튼에 남는다");
    ok((await use(A)) === "40초" && (await use(C)) === "30초" && (await use(B)) === "52초", "펫 있음: 표 칸 48→40 · 36→30, 실측 52 는 그대로",
       [await use(A), await use(C), await use(B)].join(" "));
    ok((await auto(B)) === "41초 표" && (await tt("4,4")) === "50", "명단의 「표 · 추정」 칸과 지도 글자도 펫 있음 표로 (2줄 2번 41 · 꼭짓점 50)", (await auto(B)) + " / " + (await tt("4,4")));

    // ⑥ 「표 값 쓰기」 — 실측을 지운다
    await p.click('#svMap .svcity[data-id="' + B + '"]');
    await p.click('#svSel [data-act="usetbl"]');
    ok((await use(B)) === "41초" && (await p.inputValue('#svRoster [data-m="' + B + '"]')) === "", "「표 값 쓰기」 를 누르면 실측이 비고 표 값(41초)을 쓴다", await use(B));

    // ⑦ 새로 고침 — 펫과 자리가 남는다
    await p.reload(); await p.waitForSelector("#svMap svg", {state: "attached"});
    ok((await p.getAttribute('#svBasis [data-act="pets"]', "aria-pressed")) === "true" && (await use(A)) === "40초", "새로 고쳐도 펫 켬과 표 값이 남는다");

    // ⑧ 전투 모드 — 리더 버튼과 「지금」 콜의 도착 시각이 펫을 따른다
    await p.click('#svMode [data-v="live"]');
    const goTxt = () => p.textContent('#svLive .svgo[data-id="' + A + '"]');
    ok(/40초 표/.test(await goTxt()), "전투 모드 리더 버튼이 「40초 표」 로 적힌다", await goTxt());
    await p.click('#svMode [data-v="edit"]');
    await p.click('#svBasis [data-act="pets"]');
    await p.click('#svMode [data-v="live"]');
    ok(/48초 표/.test(await goTxt()), "펫을 끄면 리더 버튼이 「48초 표」 로", await goTxt());

    // ⑨ 넘침 — 390 · 320px
    for (const w of [390, 320]) {
      await p.setViewportSize({width: w, height: 900});
      await p.click('#svMode [data-v="edit"]');
      await p.click('#svMap .svcity[data-id="' + A + '"]');
      const f = await p.evaluate(() => {
        const cw = document.documentElement.clientWidth, bad = [];
        document.querySelectorAll("#tab-svs *").forEach(e => {
          if (e.closest(".svwrap") || e.closest(".xscroll")) return;
          const r = e.getBoundingClientRect();
          if (r.width && r.right > cw + 1) bad.push(e.tagName + "." + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0, 20) + ":" + Math.round(r.right));
        });
        const sel = document.querySelector('#svSel select[data-f="cell"]').getBoundingClientRect(), pan = document.getElementById("svSel").getBoundingClientRect();
        return {body: document.documentElement.scrollWidth, cw, bad: bad.slice(0, 4), selIn: sel.left >= pan.left - 1 && sel.right <= pan.right + 1 && sel.width > 120};
      });
      ok(f.body <= f.cw && !f.bad.length && f.selIn, w + "px: 본문 넘침 0 · 칸 고르기가 선택 패널 안에 들어간다", JSON.stringify(f));
    }
    await p.setViewportSize({width: 1280, height: 900});

    // ⑩ 영어 — 한글 0
    const e = await open("?tab=svs&lang=en", tctx);
    await e.click('#svMap .svcity[data-id="' + A + '"]');
    const ko = await e.evaluate(() => /[가-힣]/.test(document.getElementById("svBasis").innerText + document.getElementById("svSel").innerText + document.getElementById("svRoster").innerText));
    ok(!ko && /cell table/.test(await e.textContent("#svBasis")), "영어 화면: 펫 기준 · 칸 고르기 · 명단에 한글 없음");
    await e.close();
  } catch (e) {
    ok(false, "SvS 칸별 표 시나리오가 끝까지 돈다", String(e).split("\n")[0].slice(0, 220));
  } finally {
    await tctx.close().catch(() => {});
  }
  ok(errors.length === 0, "SvS 칸별 표 시나리오에서 에러 없음", errors.slice(0, 3).join(" | "));
}

// ── 3.11 SvS 리더마다 펫 버프 (2026-12-08) ─────────────────────────────
// 전체 🐾 = 모든 리더를 한 번에(섞임이면 모두 켬) · 리더마다 🐾 = 그 리더만 덮어쓴다(*). 엔진 값은 svs-unit 이 본다.
// 여기서는 진짜 클릭 · 포커스 · 콜 칸 · 채팅 문장 · 새로 고침 · 390/320px 넘침 · 영어 한글 0.
section("SvS 리더마다 펫 버프");
{
  const pctx = await browser.newContext();
  pctx.on("weberror", e => errors.push(String(e.error())));
  pctx.setDefaultTimeout(6000);
  try {
    const p = await open("?tab=svs", pctx);
    const use = id => p.textContent('#svRoster [data-use="' + id + '"]');
    const pet = id => '#svRoster [data-act="cpet"][data-id="' + id + '"]';
    const all = '#svBasis [data-act="pets"]';
    const place = async (cell, name) => {
      await p.click('#svMap [data-c="' + cell + '"]');
      await p.click('#svSel [data-fside="us"]');
      await p.fill('#svSel [data-n="name"]', name);
      await p.click('#svSel [data-act="add"]');
    };
    await place("5,5", "Alpha");     // 1줄 모서리 — 표 48 / 40
    await place("13,8", "Bravo");    // 2줄 가운데 — 표 45 / 37
    await place("8,2", "Charlie");   // 4줄 — 표 밖(추정)
    const ids = await p.evaluate(() => SVS.cities.map(c => c.name + "=" + c.id).join(" "));
    const id = n => new RegExp(n + "=(c\\d+)").exec(ids)[1];
    const A = id("Alpha"), B = id("Bravo"), C = id("Charlie");
    const E25 = await p.evaluate(() => svsEst(8, 2, 25)), E55 = await p.evaluate(() => svsEst(8, 2, 55));
    ok((await p.getAttribute(all, "aria-pressed")) === "false" && /모두 끔/.test(await p.textContent(all)) && (await p.getAttribute(pet(A), "aria-pressed")) === "false",
       "처음 — 전체 「모두 끔」 · 리더마다 🐾 끔");

    // ① 섞임 — Alpha · Charlie 만 켠다
    await p.click(pet(A));
    ok(await p.evaluate(i => document.activeElement && document.activeElement.getAttribute("data-act") === "cpet" && document.activeElement.getAttribute("data-id") === i, A),
       "명단의 🐾 를 누른 뒤 포커스가 그 버튼에 남는다");
    await p.click(pet(C));
    ok((await p.getAttribute(all, "aria-pressed")) === "mixed" && /섞임 \(2\/3 켬\)/.test(await p.textContent(all)), "전체 버튼 — 섞임 2/3 (aria-pressed=mixed)", await p.textContent(all));
    ok((await use(A)) === "40초" && (await use(B)) === "45초" && (await use(C)) === E55 + "초", "쓰는 값 — Alpha 40 · Bravo 45 · Charlie 펫 추정", [await use(A), await use(B), await use(C)].join(" "));
    ok(/🐾 켬\*/.test(await p.textContent(pet(A))) && /🐾 끔$/.test((await p.textContent(pet(B))).trim()), "따로 정한 리더는 * 표시", await p.textContent(pet(A)));

    // ② 전투 모드 — 리더 버튼 · 콜 칸 · 채팅 문장
    await p.click('#svMode [data-v="live"]');
    const go = i => p.textContent('#svLive .svgo[data-id="' + i + '"]');
    ok(/40초 표 🐾/.test(await go(A)) && /45초 표$/.test((await go(B)).trim()) && new RegExp(E55 + "초 추정 🐾").test(await go(C)), "리더 버튼 — 펫 켠 리더만 🐾", [await go(A), await go(B), await go(C)].join(" | "));
    for (const i of [A, B, C]) await p.click('#svLive [data-act="pick"][data-id="' + i + '"]');
    await p.click('#svLive [data-act="callnow"]');
    const cc = i => p.textContent('#svLive [data-cc="' + i + '"] .svccx');
    ok(/행군 40초 🐾/.test(await cc(A)) && /행군 45초 · /.test(await cc(B)) && new RegExp("행군 " + E55 + "초 🐾").test(await cc(C)), "콜 칸 — 리더마다 자기 행군 · 펫 켠 리더에 🐾", await cc(B));
    const starts = await p.evaluate(() => svsSyncRows(SVS, svsNow()).map(w => w.id + ":" + Math.round((w.goal - w.start) / 1000)).join(" "));
    ok(starts === [C + ":" + (300 + E55), B + ":345", A + ":340"].join(" "), "콜의 집결 시각 = 도착 − (집결 + 그 리더의 행군)", starts);
    await p.click('#svLive [data-act="chat"]');
    const chat = (await p.inputValue("#svLive textarea.svchat")).split("\n");
    ok(/^1\. Charlie 🐾 — /.test(chat[1]) && /^2\. Bravo — /.test(chat[2]) && /^3\. Alpha 🐾 — /.test(chat[3]) && /🐾 = 펫 버프 켬/.test(chat[4]), "채팅 문장 — 펫 켠 리더 옆 🐾 · 범례", JSON.stringify(chat));

    // ③ 전체 버튼 — 섞임에서 누르면 모두 켬(콜도 다시 센다) · 다시 누르면 모두 끔
    await p.click(all);
    ok((await p.getAttribute(all, "aria-pressed")) === "true" && /모두 켬/.test(await p.textContent(all)) && (await use(B)) === "37초" && !/\*/.test(await p.textContent("#svRoster")),
       "전체 버튼 — 모두 켬 · Bravo 37초 · * 없음");
    ok(/행군 37초 🐾/.test(await cc(B)) && !(await p.$("#svLive textarea.svchat")), "진행 중인 콜 칸도 새 펫으로 · 묵은 채팅 문장은 지운다");
    ok(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-act") === "pets"), "전체 버튼을 누른 뒤 포커스가 그 버튼에 남는다");
    await p.click(all);
    ok((await p.getAttribute(all, "aria-pressed")) === "false" && (await use(A)) === "48초" && (await use(C)) === E25 + "초", "다시 누르면 모두 끔 (48 · 추정 25%)");

    // ④ 전체 켬 뒤 한 리더만 덮어쓴다
    await p.click(all);
    await p.click(pet(B));
    ok((await p.getAttribute(all, "aria-pressed")) === "mixed" && /🐾 끔\*/.test(await p.textContent(pet(B))) && (await use(B)) === "45초" && (await use(A)) === "40초",
       "전체 켬 뒤 Bravo 만 끔 — 섞임 · Bravo 45초(끔*) · Alpha 40초");

    // ⑤ 실측 — 펫과 무관
    await p.fill('#svRoster [data-m="' + A + '"]', "52");
    await p.waitForTimeout(80);
    await p.click(pet(A));
    ok((await use(A)) === "52초", "실측 52초는 그 리더의 펫을 꺼도 그대로", await use(A));
    await p.click(pet(A));
    await p.fill('#svRoster [data-m="' + A + '"]', "");
    await p.waitForTimeout(80);

    // ⑥ 새로 고침 — 리더마다 펫이 남는다
    await p.reload(); await p.waitForSelector("#svMap svg", {state: "attached"});
    ok((await p.getAttribute(all, "aria-pressed")) === "mixed" && (await use(A)) === "40초" && (await use(B)) === "45초" && /🐾 끔\*/.test(await p.textContent(pet(B))),
       "새로 고쳐도 섞인 펫 상태가 남는다");

    // ⑦ 넘침 — 390 · 320px (명단 · 고른 도시 · 기준 줄)
    for (const w of [390, 320]) {
      await p.setViewportSize({width: w, height: 900});
      await p.click('#svMode [data-v="edit"]');
      await p.click('#svMap .svcity[data-id="' + B + '"]');
      const f = await p.evaluate(() => {
        const cw = document.documentElement.clientWidth, bad = [];
        document.querySelectorAll("#tab-svs *").forEach(e => {
          if (e.closest(".svwrap") || e.closest(".xscroll")) return;
          const r = e.getBoundingClientRect();
          if (r.width && r.right > cw + 1) bad.push(e.tagName + "." + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0, 20) + ":" + Math.round(r.right));
        });
        const b = document.querySelector('#svSel [data-act="cpet"]').getBoundingClientRect(), g = document.querySelector('#svBasis [data-act="pets"]').getBoundingClientRect();
        return {body: document.documentElement.scrollWidth, cw, bad: bad.slice(0, 4), btn: b.right <= cw && b.width > 30, all: g.right <= cw && g.height < 40};
      });
      ok(f.body <= f.cw && !f.bad.length && f.btn && f.all, w + "px: 본문 넘침 0 · 고른 도시의 🐾 · 전체 🐾 가 화면 안 · 한 줄", JSON.stringify(f));
    }
    await p.setViewportSize({width: 1280, height: 900});

    // ⑧ 영어 — 한글 0
    const e = await open("?tab=svs&lang=en", pctx);
    await e.click('#svMap .svcity[data-id="' + B + '"]');
    const ko = await e.evaluate(() => /[가-힣]/.test(document.getElementById("svBasis").innerText + document.getElementById("svSel").innerText + document.getElementById("svRoster").innerText));
    ok(!ko && /mixed \(2\/3 on\)/.test(await e.textContent('#svBasis [data-act="pets"]')), "영어 화면: 섞임 · 리더 🐾 에 한글 없음");
    await e.close();
  } catch (e) {
    ok(false, "SvS 리더마다 펫 시나리오가 끝까지 돈다", String(e).split("\n")[0].slice(0, 220));
  } finally {
    await pctx.close().catch(() => {});
  }
  ok(errors.length === 0, "SvS 리더마다 펫 시나리오에서 에러 없음", errors.slice(0, 3).join(" | "));
}

// ── 일반공격(솔로) (2026-11-17) ─────────────────────────────────────────
// 판정 로직은 unit.mjs 가 본다. 여기서는 스텁이 못 보는 것 — 진짜 클릭 · 첫 클릭 · details 유지 · 넘침 · 저장 · 초상 로드.
section("일반공격(솔로)");
{
  const sctx = await browser.newContext();
  sctx.on("weberror", e => errors.push(String(e.error())));
  sctx.setDefaultTimeout(6000);
  await sctx.addInitScript(k => { try { if (!sessionStorage.getItem("keep")) localStorage.removeItem(k); } catch (e) {} }, COMP_KEY);
  // 고르기 — 픽커가 하는 일과 같다(값 + change)
  const setSel = (pg, kv) => pg.evaluate(o => {
    Object.entries(o).forEach(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); });
  }, kv);
  // 실제로 그려졌는가 — hidden 속성을 보지 않는다. 속성이 붙어 있어도 CSS(인라인 display 등)가 이기면 화면에 그대로 보인다(#skBox 가 그랬다 · 2026-11-18)
  const vis = (pg, id) => pg.evaluate(i => { const e = document.getElementById(i); if (!e) return false; const cs = getComputedStyle(e);
    return cs.display !== "none" && cs.visibility !== "hidden" && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0; }, id);
  try {
    const p = await open("", sctx);
    // B1 모드 전환
    ok(!(await vis(p, "soloBaseBox")) && !(await vis(p, "soloFcBox")), "B1 처음에는 기본 스탯 · 불의 수정 칸이 감춰져 있다");
    await p.click("#mSolo");
    await p.waitForSelector("#soloRank", {state: "attached"});
    const b1 = await p.evaluate(() => ({on: mSolo.classList.contains("on") && !mAtk.classList.contains("on"), base: soloBase.value, fc: soloFc.value,
      txt: document.getElementById("out").textContent}));
    ok(b1.on && b1.base === "600" && b1.fc === "0" && (await vis(p, "soloBaseBox")) && (await vis(p, "soloFcBox")) && !(await vis(p, "eBox")) && !(await vis(p, "skBox")),
       "B1 일반공격을 누르면 결과가 바뀌고 기본 스탯(600%) · 불의 수정(없음)이 보이며 상대 병비 줄 · 스킬 데미지 토글이 감춰진다", JSON.stringify(b1).slice(0, 80));
    ok(!/시트|조이너 안내/.test(b1.txt), "B1 솔로 화면에 시트 · 조이너 안내가 없다");
    await p.click("#mAtk");
    await p.waitForSelector("#rec", {state: "attached"});
    ok((await vis(p, "eBox")) && !(await vis(p, "soloBaseBox")) && !(await vis(p, "soloFcBox")) && /조이너 안내/.test(await outText(p)), "B1 공성으로 돌아가면 원래대로다 (불의 수정 칸도 감춰진다)");
    await p.click("#mDef");
    await p.waitForSelector("#out h2", {state: "attached"});
    ok(!(await vis(p, "soloFcBox")) && !(await vis(p, "soloBaseBox")), "B1 수성에서도 기본 스탯 · 불의 수정 칸이 감춰져 있다");
    await p.click("#mSolo");
    await p.waitForSelector("#soloRank", {state: "attached"});

    // B2 「이 조합으로 보기」 — 병비 칸을 고친 직후의 첫 클릭
    await setSel(p, {gcap: "7"});
    await p.fill("#r1", "60"); await p.fill("#r2", "40"); await p.fill("#r3", "0");
    await p.waitForTimeout(60);
    await p.fill("#r1", "61");                       // 칸에 포커스가 있는 채로
    const want = await p.getAttribute("#soloRank button[data-l]", "data-l");
    await p.click("#soloRank button[data-l]");      // 포커스가 빠지며 change 가 한 번 더 온다 — 그 클릭이 삼켜지면 안 된다
    await p.waitForTimeout(80);
    const b2 = await p.evaluate(() => ({l: [hInf.value, hLan.value, hMar.value].join(","), mine: (document.getElementById("soloMine") || {}).textContent || "",
      pick: [sInf, sLan, sMar].map(e => e.textContent.trim()).join("|")}));
    ok(b2.l === want && /1위|#1/.test(b2.mine), "B2 병비를 고친 직후 「이 조합으로 보기」 첫 클릭에 리더 셋이 바뀌고 내 조합이 1위로 뜬다", JSON.stringify(b2).slice(0, 120));
    ok(b2.pick.split("|").every(s => s && !/^–$/.test(s)), "B2 초상 픽커 표시도 따라 바뀐다", b2.pick);

    // B3 기본 스탯 변경 — 표가 바뀌고 열어 둔 details 는 그대로
    await setSel(p, {gcap: "7"});                   // 60/40 · 600% 와 400% 의 1위가 다른 세대(2026-11-18 측정 — 병사 능력치 가중 뒤 Gen 13 은 같아졌다)
    await p.fill("#r1", "60"); await p.waitForTimeout(60);
    await p.click("#soloSlots > summary");
    const top600 = await p.getAttribute("#soloRank button[data-l]", "data-l");
    await p.selectOption("#soloBase", "400");
    await p.waitForTimeout(80);
    const b3 = await p.evaluate(() => ({top: document.querySelector("#soloRank button[data-l]").getAttribute("data-l"),
      open: document.getElementById("soloSlots").open, base: document.querySelector('#out [data-k="base"]').textContent}));
    ok(b3.top !== top600 && b3.base === "400", "B3 기본 스탯을 바꾸면 순위표가 바뀐다 (Gen 7 · 60/40: " + top600 + " → " + b3.top + ")");
    ok(b3.open, "B3 열어 둔 「칸별 순위」 접기가 그대로 열려 있다");
    await p.selectOption("#soloBase", "600");
    // B3b 병영 불의 수정 — 고르면 머리 · 병사 능력치 표가 바뀌고 열어 둔 접기는 그대로 · 바꾼 직후 「이 조합으로 보기」 첫 클릭이 먹는다
    await p.waitForTimeout(80);
    await p.selectOption("#soloFc", "8");
    await p.waitForTimeout(80);
    const b3b = await p.evaluate(() => ({fc: document.querySelector('#out [data-k="fc"]').textContent, open: document.getElementById("soloSlots").open,
      inf: [...document.querySelectorAll('#soloUnit tr[data-c="infantry"] td')].slice(1, 5).map(t => t.textContent).join("/")}));
    ok(b3b.fc === "불의 수정 8" && b3b.inf === "15/23/23/15" && b3b.open, "B3 불의 수정 8 을 고르면 머리 · 병사 능력치 표(보병 15/23/23/15)가 바뀌고 열어 둔 접기는 그대로다", JSON.stringify(b3b));
    await p.selectOption("#soloFc", "5");
    const want3 = await p.getAttribute("#soloRank button[data-l]:not([data-l=\"" + (await p.evaluate(() => [hInf.value, hLan.value, hMar.value].join(","))) + "\"])", "data-l");
    await p.click("#soloRank button[data-l=\"" + want3 + "\"]");
    await p.waitForTimeout(80);
    const b3c = await p.evaluate(() => ({l: [hInf.value, hLan.value, hMar.value].join(","), fc: soloFc.value, h: document.querySelector('#out [data-k="fc"]').textContent}));
    ok(b3c.l === want3 && b3c.fc === "5" && b3c.h === "불의 수정 5", "B3 불의 수정을 바꾼 직후 「이 조합으로 보기」 첫 클릭에 리더가 바뀌고 레벨은 그대로다", JSON.stringify(b3c));
    await p.selectOption("#soloFc", "0");

    // B4 넘침 — 표 셋이 다 뜨는 입력(Gen 17 · 60/40 · 내 조합 있음)에서 접기까지 다 열고, 한·영 × 여섯 폭
    for (const [lang, q] of [["한국어", ""], ["영어", "?lang=en"]]) {
      const w4 = await open(q, sctx);
      await w4.click("#mSolo");
      await setSel(w4, {gcap: "17", hInf: "aiden", hLan: "bertha", hMar: "bradley"});
      await setRatio(w4, "r", [60, 40, 0]);
      await w4.evaluate(() => document.querySelectorAll("#out details").forEach(d => { d.open = true; }));
      await w4.selectOption("#soloFc", "8");
      const n = await w4.evaluate(() => ["soloRank", "soloDiag", "soloStat", "soloWikiGen", "soloWikiAll", "soloSlots", "soloUnit", "soloFcBox"].filter(id => document.getElementById(id)).length);
      ok(n === 8, lang + " — B4 솔로 화면의 표 · 접기 · 불의 수정 칸이 전부 떴다 (아래 넘침 검사가 이 상태를 지나간다)", n + "/8");
      for (const w of [1400, 1024, 768, 430, 390, 320]) {
        await w4.setViewportSize({width: w, height: 800});
        const r = await w4.evaluate(() => {
          const cw = document.documentElement.clientWidth, guilty = [];
          document.querySelectorAll("#tab-comp table").forEach(t => {
            if (t.closest(".xscroll")) return;
            if (t.getBoundingClientRect().right > cw + 1) guilty.push([...t.querySelectorAll("thead th")].map(x => x.innerText.trim()).join("/").slice(0, 40));
          });
          return {body: document.documentElement.scrollWidth, cw, guilty};
        });
        ok(r.body <= r.cw + 2, lang + " — B4 솔로 화면 " + w + "px 에서 본문이 가로로 넘치지 않는다", r.body + "px / " + r.cw + "px" + (r.guilty.length ? " · 범인: " + r.guilty.join(" | ") : ""));
      }
      await w4.close();
    }

    // B5 저장 · 복원 — 모드 · 기본 스탯 · 리더
    const s = await open("", sctx);
    await s.evaluate(() => sessionStorage.setItem("keep", "1"));   // 이 페이지는 새로 고쳐도 저장값을 지우지 않는다
    await s.click("#mSolo");
    await setSel(s, {gcap: "9", hInf: "magnus", hLan: "fred", hMar: "xura"});
    await setRatio(s, "r", [50, 20, 30]);
    await s.selectOption("#soloBase", "900");
    await s.selectOption("#soloFc", "5");
    await s.waitForTimeout(80);
    const before = await s.evaluate(() => document.getElementById("out").innerHTML);
    await s.reload(); await s.waitForSelector("#out h2", {state: "attached"});
    const b5 = await s.evaluate(() => ({solo: mSolo.classList.contains("on"), base: soloBase.value, fc: soloFc.value, l: [hInf.value, hLan.value, hMar.value].join(","), g: gcap.value,
      r: [r1.value, r2.value, r3.value].join("/"), out: document.getElementById("out").innerHTML}));
    ok(b5.solo && b5.base === "900" && b5.fc === "5" && b5.l === "magnus,fred,xura" && b5.g === "9" && b5.r === "50/20/30", "B5 새로 고쳐도 일반공격 모드 · 기본 스탯 900% · 불의 수정 5 · 리더 · 세대 · 병비가 그대로다", JSON.stringify(b5).slice(0, 120));
    ok(b5.out === before && (await vis(s, "soloBaseBox")), "B5 되살린 화면의 결과가 닫기 전과 같다");
    await setSel(s, {hInf: "gregory"});              // 되살린 편성을 떠나면 칩이 된다
    await s.waitForTimeout(60);
    const tip = await s.evaluate(() => { const b = document.querySelector("#hist .hgo"); return b ? b.getAttribute("title") + " " + b.textContent : ""; });
    ok(/일반공격 · 900% · 불의 수정 5/.test(tip) && /🏃/.test(tip), "B5 이전 편성 칩에 일반공격 · 기본 스탯 · 불의 수정 레벨이 적힌다", tip.slice(0, 80));
    await s.click("#hist .hgo");
    await s.waitForTimeout(80);
    const b5b = await s.evaluate(() => ({solo: mSolo.classList.contains("on"), base: soloBase.value, fc: soloFc.value, l: hInf.value}));
    ok(b5b.solo && b5b.base === "900" && b5b.fc === "5" && b5b.l === "magnus", "B5 칩을 누르면 일반공격 · 900% · 불의 수정 5 편성으로 돌아간다", JSON.stringify(b5b));
    await s.evaluate(() => sessionStorage.removeItem("keep"));
    await s.close();

    // B6 영어 직행 — 한글 잔존 0
    const e6 = await open("?lang=en", sctx);
    await e6.click("#mSolo");
    await setSel(e6, {gcap: "6", hLan: "norah"});
    await setRatio(e6, "r", [48, 4, 48]);
    await e6.selectOption("#soloFc", "8");
    const t6 = (await outText(e6)) + (await e6.textContent("#soloBaseBox")) + (await e6.textContent("#soloFcBox")) + (await e6.textContent("#assumpSolo"));
    const left = [...new Set((t6.match(/[가-힣][가-힣 ·]*/g) || []))].slice(0, 4);
    ok(/Lineup ranking/.test(t6) && !/[가-힣]/.test(t6), "B6 ?lang=en 의 일반공격 화면에 한글이 없다", left.join(" | "));
    await e6.close();

    // B7 Gen 18 초상 · 시간
    await setSel(p, {gcap: "99", hInf: "jordan", hLan: "nikola", hMar: "aisha"});
    await p.waitForTimeout(80);
    const b7 = await p.evaluate(async () => {
      const imgs = [...document.querySelectorAll("#out img")].filter(i => /(jordan|nikola|aisha)\.webp/.test(i.src));
      // 초상은 loading="lazy" 라 화면 밖이면 영영 안 받는다 — 즉시 받게 바꾸고, 그래도 안 오면 3초 뒤 그대로 센다(기다림이 검사를 멈추지 않게)
      const wait = i => i.complete && i.naturalWidth > 0 ? 0 : new Promise(r => { i.addEventListener("load", r, {once: true}); i.addEventListener("error", r, {once: true}); });
      imgs.forEach(i => { i.loading = "eager"; });
      await Promise.race([Promise.all(imgs.map(wait)), new Promise(r => setTimeout(r, 3000))]);
      return [...new Set(imgs.filter(i => i.naturalWidth > 0).map(i => i.src.match(/(\w+)\.webp/)[1]))].sort().join(",");
    });
    ok(b7 === "aisha,jordan,nikola", "B7 Gen 18 초상 3장이 실제로 로드된다", b7);
    const ms = await p.evaluate(() => { const t = []; for (let i = 0; i < 3; i++) { SOLO_TB = null; const t0 = performance.now(); calc(); t.push(performance.now() - t0); } return t.map(x => x.toFixed(0)); });
    console.log("   시간 — Gen 18 · 60/40 · 표를 새로 만드는 calc() 한 번: " + ms.join(" / ") + " ms (인수 기준 31: 200ms 이하)");
    ok(Math.min(...ms.map(Number)) < 200, "B7 솔로 계산 한 번(표 + 정렬 + 앞뒤 기본 스탯 + 그리기)이 Gen 18 에서 200ms 를 넘지 않는다", ms.join("/"));
    await p.close();

    // B8 2026-11-18 — 링크 색 · 좁은 화면의 버튼 · 모드 버튼 줄바꿈 · 「시트」 없는 편성 탭
    for (const [lang, q] of [["한국어", ""], ["영어", "?lang=en"]]) {
      const w8 = await open(q, sctx);
      await w8.click("#mSolo");
      await setSel(w8, {gcap: "7", hInf: "edith", hLan: "norah", hMar: "lynn"});
      await setRatio(w8, "r", [60, 40, 0]);
      await w8.evaluate(() => document.querySelectorAll("#out details").forEach(d => { d.open = true; }));
      // 결과 안의 링크가 브라우저 기본 파랑(방문 전 · 뒤)이 아니다 — 솔로(규칙 칩 · 위키 · 계산 방식)와 공성 양쪽
      const linkC = () => w8.evaluate(() => { const a = [...document.querySelectorAll("#out a")], acc = (() => { const s = document.createElement("span"); s.style.color = "var(--accent)"; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; })();
        return {n: a.length, ids: [...new Set(a.map(x => (x.closest("[id]") || {}).id))].join(","), bad: a.filter(x => getComputedStyle(x).color !== acc).map(x => getComputedStyle(x).color + " " + x.textContent.slice(0, 20))}; });
      const ls = await linkC();
      ok(ls.n >= 3 && /soloRules/.test(ls.ids) && /soloWiki/.test(ls.ids) && /soloHow/.test(ls.ids) && !ls.bad.length, lang + " — B8 솔로 결과의 링크가 강조색(--accent)이다 — 브라우저 기본 파랑이 아니다 (#soloRules · #soloWiki · #soloHow)", ls.n + "개 · " + ls.ids + " · " + ls.bad.slice(0, 2).join(" | "));
      // 편성 탭 전체(입력 · 픽커 · 결과)에 「시트」 · sheet 가 화면 글자로 없다 — 픽커를 열어 배지까지 본다
      await w8.evaluate(() => document.querySelectorAll("#tab-comp details.pick").forEach(d => { d.open = true; }));
      const it = await w8.evaluate(() => document.getElementById("tab-comp").innerText);
      const hit = (it.match(/.{0,30}(시트|sheet).{0,20}/i) || [""])[0];
      ok(!/시트|sheet/i.test(it), lang + " — B8 일반공격 모드의 편성 탭(머리 설명 · 픽커 배지 · 결과)에 「시트」 · sheet 가 보이지 않는다", hit);
      await w8.evaluate(() => document.querySelectorAll("#tab-comp details.pick").forEach(d => { d.open = false; }));
      await w8.click("#mAtk"); await w8.waitForSelector("#rec", {state: "attached"});
      const lr = await linkC();
      ok(!lr.bad.length, lang + " — B8 공성 결과의 링크도 강조색이다", lr.n + "개 · " + lr.bad.slice(0, 2).join(" | "));
      ok(/시트|sheet/i.test(await w8.evaluate(() => document.getElementById("sub").innerText)), lang + " — B8 공성으로 돌아오면 머리 설명이 원래(시트 안내)대로다");
      await w8.click("#mSolo"); await w8.waitForSelector("#soloRank", {state: "attached"});
      if (lang === "한국어") {
        // 390px — Top 5 의 「이 조합으로 보기」 버튼 · 「점수 외」 칸이 음절마다 끊기지 않는다(표는 .xscroll 안에서 굴러간다)
        await w8.setViewportSize({width: 390, height: 800});
        const lines = await w8.evaluate(() => {
          const nl = el => { const out = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
            while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n);
              out.push(new Set([...r.getClientRects()].map(x => Math.round(x.top))).size); } return out; };
          const words = el => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim().split(/\s+/).length);
          const btn = [...document.querySelectorAll("#soloRank button[data-l]")].map(b => nl(b)).flat();
          const uns = [...document.querySelectorAll("#soloRank td.note")].map(td => nl(td)).flat();
          // 머리글은 공백에서는 접혀도 된다(keep-all) — 낱말 가운데서만 안 끊기면 된다: 줄 수 ≤ 낱말 수
          const th = [...document.querySelectorAll("#soloRank th, #soloDiag th, #soloStat th, #soloSlots th")].filter(t => t.textContent.trim()).map(t => [nl(t)[0], words(t)[0]]);
          return {btn, uns, th, body: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth};
        });
        ok(lines.btn.length === 5 && lines.btn.every(n => n === 1), "B8 390px — Top 5 의 「이 조합으로 보기」 버튼 5개가 각각 한 줄이다", lines.btn.join(","));
        ok(lines.uns.length >= 5 && lines.uns.every(n => n === 1), "B8 390px — 「점수 외」 칸의 이름 하나하나가 한 줄이다(음절마다 끊기지 않는다)", lines.uns.join(","));
        ok(lines.th.length >= 10 && lines.th.every(([n, w]) => n <= w) && lines.body <= lines.cw + 2, "B8 390px — 솔로 표 머리글이 낱말 가운데서 끊기지 않고(줄 수 ≤ 낱말 수) 본문은 넘치지 않는다", lines.th.map(x => x.join("/")).join(",") + " · " + lines.body + "/" + lines.cw);
        // 320px — 모드 버튼 「일반공격(솔로)」 가 낱말 가운데서 끊기지 않는다
        await w8.setViewportSize({width: 320, height: 800});
        const mb = await w8.evaluate(() => { const b = document.getElementById("mSolo"), r = document.createRange(); r.selectNodeContents(b);
          const rows = {}; [...r.getClientRects()].forEach(x => { const k = Math.round(x.top); rows[k] = (rows[k] || 0) + 1; });
          // 줄마다 그 줄에 놓인 글자를 모은다 — 「일반공격」 이 두 줄에 걸치면 실패
          const t = b.textContent, per = []; for (let i = 0; i < t.length; i++) { const q = document.createRange(); q.setStart(b.firstChild, i); q.setEnd(b.firstChild, i + 1); const rc = q.getClientRects()[0]; if (rc) per.push([Math.round(rc.top), t[i]]); }
          const byRow = {}; per.forEach(([y, c]) => { byRow[y] = (byRow[y] || "") + c; }); return Object.values(byRow); });
        ok(mb.some(s => s.includes("일반공격")), "B8 320px — 모드 버튼의 「일반공격」 이 두 줄로 끊기지 않는다", mb.join(" ⏎ "));
      }
      await w8.close();
    }
  } catch (e) {
    ok(false, "일반공격(솔로) 절이 끝까지 돌았다", String(e).split("\n")[0].slice(0, 160));
  }
  await sctx.close();
}

// ── 3.95 공유 — 채팅용 복사 · 편성 링크 (2026-12-03) ─────────────────────
// 진짜 클립보드로 본다(권한을 준 별도 컨텍스트). 링크로 열면 입력칸 · 결과가 같은지, 주소창에서 편성 값이 걷히는지, 자동 복사가 막혔을 때 직접 복사할 상자가 뜨는지.
section("공유 — 채팅용 복사 · 편성 링크");
{
  const shctx = await browser.newContext();
  shctx.on("weberror", e => errors.push(String(e.error())));
  shctx.setDefaultTimeout(6000);
  try {
    await shctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    // Windows 클립보드는 줄바꿈을 \r\n 으로 돌려준다 — 비교 전에 맞춘다
    const clip = pg => pg.evaluate(() => navigator.clipboard.readText()).then(t => t.replace(/\r\n/g, "\n"));
    const state = pg => pg.evaluate(() => JSON.stringify(luState()));
    const p = await open("?lang=ko&m=rally&l=jeronimo,mia,bradley&r=48,4,48&g=8", shctx);
    ok(await p.evaluate(() => ["hInf", "hLan", "hMar", "gcap"].map(id => document.getElementById(id).value).join()) === "jeronimo,mia,bradley,8",
       "링크로 열면 링크의 편성이 입력칸에 들어간다");
    ok(/브레들리/.test(await p.textContent("#sMar")), "초상 픽커도 링크의 리더를 보인다");
    ok(!/[?&](l|m|r|g)=/.test(p.url()) && /lang=ko/.test(p.url()), "주소창에서 편성 값은 걷히고 lang 은 남는다", p.url());
    await p.click("#shChat");
    await p.waitForFunction(() => /복사했습니다/.test(document.getElementById("shareMsg").textContent));
    const c1 = await clip(p), box = await p.inputValue("#shareBox");
    ok(c1 === box && c1.split("\n").length === 4 && /^⚔️ 공성 · 제로니모/.test(c1) && /📋 시트 조합\(원문\): 노라 · 노라 · 노라 · 헨드릭/.test(c1),
       "💬 채팅용 복사 — 클립보드와 상자의 글이 같고 네 줄이다", c1.replace(/\n/g, " | "));
    await p.click("#shLink");
    await p.waitForFunction(() => /링크를 복사했습니다/.test(document.getElementById("shareMsg").textContent));
    const link = await clip(p), st = await state(p), outHtml = await p.innerHTML("#out");
    ok(/\?m=rally&l=jeronimo,mia,bradley&w=10,10,10&r=48,4,48&g=8$/.test(link), "🔗 링크 복사 — 지금 편성의 링크", link);
    const q = await shctx.newPage();
    q.on("pageerror", e => errors.push(String(e)));
    await q.goto(link); await q.waitForSelector("#out h2", {state: "attached"});
    ok(await state(q) === st && await q.innerHTML("#out") === outHtml, "복사한 링크로 새로 열면 입력칸 · 결과가 글자까지 같다");
    // 입력을 바꾸면 결과가 바뀌고, 복사한 글 상자는 묵은 것이라 닫힌다
    await setRatio(p, "r", [50, 0, 50]);
    ok(await p.isHidden("#shareBox") && (await p.textContent("#shareMsg")) === "", "입력을 바꾸면 복사한 글 상자 · 안내가 사라진다");
    // 첫 클릭이 안 삼켜진다 — 병비를 고치고 곧바로 복사를 누른다(포커스가 빠지며 change 가 한 번 더 온다)
    await p.fill("#r1", "60"); await p.click("#shChat");
    await p.waitForFunction(() => /복사했습니다/.test(document.getElementById("shareMsg").textContent));
    ok(/병비 60\/0\/50|병비 55\/0\/45/.test(await clip(p)), "병비를 고친 직후 첫 클릭으로 복사된다 — 고친 값이 들어간다", (await clip(p)).split("\n")[0]);
    // 링크 편성은 머문 것으로 친다 — 바꾸고 나면 이전 편성 칩에 남는다
    ok(await p.evaluate(() => document.querySelectorAll("#hist .hgo").length) >= 1, "링크로 연 편성을 바꾸면 이전 편성 칩에 남는다");
    // 좁은 화면 — 공유 줄이 본문을 밀지 않는다
    for (const w of [390, 320]) {
      await p.setViewportSize({width: w, height: 800}); await p.click("#shChat"); await p.waitForTimeout(80);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(ov <= 0, w + "px — 공유 줄 · 복사한 글 상자가 본문을 넘치게 하지 않는다", ov + "px");
    }
    await q.close(); await p.close();
    // 자동 복사가 막힌 브라우저 — 상자에 글을 띄우고 골라 둔다
    const bctx = await browser.newContext();
    await bctx.addInitScript(() => { try { Object.defineProperty(navigator, "clipboard", {value: {writeText: () => Promise.reject(new Error("denied"))}}); } catch (e) {} });
    const b = await open("?lang=ko&l=jeronimo,mia,bradley&r=48,4,48&g=8", bctx);
    await b.click("#shChat");
    await b.waitForFunction(() => /막혀/.test(document.getElementById("shareMsg").textContent));
    const sel = await b.evaluate(() => { const t = document.getElementById("shareBox"); return [!t.hidden, document.activeElement === t, t.selectionEnd - t.selectionStart, t.value.length]; });
    ok(sel[0] && sel[1] && sel[2] === sel[3] && sel[3] > 0, "자동 복사가 막히면 상자에 글을 띄우고 전부 골라 둔다(바로 복사할 수 있게)", JSON.stringify(sel));
    await bctx.close();
    // 영어
    const e = await open("?lang=en&l=jeronimo,mia,bradley&r=48,4,48&g=8", shctx);
    await e.click("#shChat");
    await e.waitForFunction(() => /Copied/.test(document.getElementById("shareMsg").textContent));
    const ce = await clip(e), bar = await e.textContent("#share");
    ok(!/[가-힣]/.test(ce + bar), "영어 화면 — 공유 줄 · 복사한 글에 한글이 없다", (ce + bar).slice(0, 80));
    await e.close();
  } catch (e) {
    ok(false, "공유 절이 끝까지 돌았다", String(e).split("\n")[0].slice(0, 160));
  }
  await shctx.close();
}

// ── 3.96 보유 영웅 풀 — 「🎒 보유 영웅으로」 (2026-12-03) ─────────────────
// 진짜 클릭 · 키보드로 담고, 새로 고쳐도 남는지, 좁은 화면에서 넘치지 않는지, 일반공격에서 감추는지, 저장이 막혀도 도는지.
section("보유 영웅 풀");
{
  const octx = await browser.newContext();
  octx.on("weberror", e => errors.push(String(e.error())));
  octx.setDefaultTimeout(6000);
  try {
    const p = await open("?lang=ko&l=jeronimo,mia,bradley&r=48,4,48&g=8", octx);
    ok(await p.isHidden("#recOwn") && !(await p.evaluate(() => document.getElementById("own").open)), "처음에는 보유 영웅 카드가 없고 칸은 접혀 있다");
    await p.click("#ownSum");
    for (const id of ["patrick", "hendrik", "norah", "philly", "jessie"]) await p.click('#ownGrid button[data-id="' + id + '"]');
    await p.waitForSelector("#recOwn");
    const picks = () => p.evaluate(() => [...document.querySelectorAll("#recOwn h3+p img")].map(i => /heroes\/([a-z-]+)\.webp/.exec(i.src)[1]).join());
    ok(await picks() === "patrick,hendrik,norah,philly", "담으면 조이너 안내에 카드가 생기고 넷을 고른다(한 영웅 한 장)", await picks());
    ok(/제시 — 단독 ×1\.200/.test(await p.textContent("#recOwn [data-k=wait]")), "넷에 못 든 영웅은 대기에 적힌다");
    ok(await p.evaluate(() => document.getElementById("own").open), "담는 동안 칸이 열린 채다(결과가 다시 그려져도)");
    // 키보드 — Enter 로 빼고, 포커스가 그 버튼에 남는다
    await p.focus('#ownGrid button[data-id="philly"]'); await p.keyboard.press("Enter");
    const kb = await p.evaluate(() => [document.activeElement && document.activeElement.getAttribute("data-id"), document.querySelector('#ownGrid button[data-id="philly"]').getAttribute("aria-pressed")]);
    ok(kb[0] === "philly" && kb[1] === "false", "키보드로 빼면 aria-pressed 가 바뀌고 포커스가 그 버튼에 남는다", kb.join());
    ok(!/필리/.test(await p.textContent("#recOwn h3+p")), "뺀 영웅은 카드에서도 빠진다");
    // 새로 고쳐도 남는다
    await p.reload(); await p.waitForSelector("#out h2", {state: "attached"});
    ok(await p.isVisible("#recOwn") && (await p.evaluate(() => document.querySelectorAll('#ownGrid [aria-pressed="true"]').length)) === 4, "새로 고쳐도 담은 영웅 · 카드가 그대로다");
    // 좁은 화면 — 칸을 열고 카드가 뜬 채로 넘침 0
    await p.click("#ownSum");
    for (const w of [390, 320]) {
      await p.setViewportSize({width: w, height: 800}); await p.waitForTimeout(80);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(ov <= 0, w + "px — 보유 영웅 격자 · 카드가 본문을 넘치게 하지 않는다", ov + "px");
    }
    await p.setViewportSize({width: 1280, height: 900});
    // 일반공격 — 칸 · 카드가 안 보인다
    await p.click("#mSolo"); await p.waitForTimeout(80);
    ok(await p.isHidden("#own") && !(await p.$("#recOwn")), "일반공격에서는 보유 영웅 칸 · 카드가 안 보인다");
    await p.click("#mAtk");
    // 모두 해제
    await p.click("#ownSum").catch(() => {});
    if (!(await p.evaluate(() => document.getElementById("own").open))) await p.click("#ownSum");
    await p.click("#ownClear"); await p.waitForTimeout(80);
    ok(!(await p.$("#recOwn")) && await p.isHidden("#ownClear"), "「모두 해제」를 누르면 카드가 사라지고 버튼도 숨는다");
    await p.close();
    // 영어
    const e = await open("?lang=en&l=jeronimo,mia,bradley&r=48,4,48&g=8", octx);
    await e.click("#ownSum"); await e.click('#ownGrid button[data-id="norah"]'); await e.waitForSelector("#recOwn");
    const t = (await e.textContent("#own")) + (await e.textContent("#recOwn"));
    ok(!/[가-힣]/.test(t), "영어 화면 — 보유 영웅 칸 · 카드에 한글이 없다", t.slice(0, 80));
    await e.close();
    // 저장이 막힌 브라우저 — 담는 동안은 돌고, 계산이 안 죽는다
    const bctx = await browser.newContext();
    await bctx.addInitScript(() => { try { Object.defineProperty(window, "localStorage", {get() { throw new Error("blocked"); }}); } catch (e) {} });
    const b = await open("?lang=ko&l=jeronimo,mia,bradley&r=48,4,48&g=8", bctx);
    await b.click("#ownSum"); await b.click('#ownGrid button[data-id="norah"]');
    ok(await b.isVisible("#recOwn"), "저장이 막힌 브라우저에서도 담으면 카드가 뜬다(저장만 안 될 뿐)");
    await bctx.close();
  } catch (e) {
    ok(false, "보유 영웅 절이 끝까지 돌았다", String(e).split("\n")[0].slice(0, 160));
  }
  await octx.close();
}

// ── 3.97 결과 요약 · 버킷 배지 · 모바일 하단 바 (2026-12-03) ─────────────
// 요약 줄이 결과 맨 위에 보이는지 · 배지가 칩 줄을 넘치게 하지 않는지 · 하단 바가 좁은 화면에서만, 결과가 화면 밖일 때만 뜨는지.
section("결과 요약 · 배지 · 하단 바");
{
  const mctx = await browser.newContext();
  mctx.on("weberror", e => errors.push(String(e.error())));
  mctx.setDefaultTimeout(6000);
  try {
    const p = await open("?lang=ko&l=jeronimo,mia,bradley&r=48,4,48&g=8", mctx);
    const st = () => p.evaluate(() => { const b = document.getElementById("mbar"), cs = getComputedStyle(b), r = b.getBoundingClientRect();
      return {shown: cs.display !== "none" && r.height > 0, bottom: Math.round(r.bottom), vh: innerHeight, pad: getComputedStyle(document.body).paddingBottom,
              body: document.documentElement.scrollWidth - innerWidth}; });
    // 데스크톱 — 요약 줄은 보이고 하단 바는 없다
    ok(await p.isVisible("#jsum") && /🧮 계산/.test(await p.textContent("#jsum")), "데스크톱 — 결과 맨 위 요약 줄이 보인다");
    ok(!(await st()).shown, "데스크톱(1280) — 하단 바는 안 보인다");
    const badges = await p.evaluate(() => [...document.querySelectorAll("#rec h3+p .bb")].map(b => getComputedStyle(b).display !== "none" && b.getBoundingClientRect().height > 0).length);
    ok(badges === 4, "계산 카드 칩 넷에 배지가 하나씩 보인다", String(badges));
    // 모바일 390 — 페이지 맨 위(결과가 화면 밖)면 바가 화면 아래에 붙는다
    await p.setViewportSize({width: 390, height: 800}); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(120);
    let s = await st();
    ok(s.shown && Math.abs(s.bottom - s.vh) <= 1 && s.pad !== "0px", "390px · 페이지 맨 위 — 하단 바가 화면 아래에 붙고 본문에 그만큼 여백이 생긴다", JSON.stringify(s));
    const barIds = await p.evaluate(() => [...document.querySelectorAll("#mbar img")].map(i => /heroes\/([a-z-]+)\.webp/.exec(i.src)[1]).join());
    const recIds = await p.evaluate(() => [...document.querySelectorAll("#rec h3+p img")].map(i => /heroes\/([a-z-]+)\.webp/.exec(i.src)[1]).join());
    ok(barIds === recIds && /×2\.353/.test(await p.textContent("#mbar")), "하단 바 = 계산 카드의 넷 · 배율", barIds + " / " + recIds);
    ok(s.body <= 0, "390px — 하단 바가 본문을 넘치게 하지 않는다", s.body + "px");
    // 「결과로」 — 결과까지 내려가면 바가 사라진다(첫 클릭에)
    await p.click("#mbGo"); await p.waitForTimeout(900);
    const top = await p.evaluate(() => Math.round(document.getElementById("out").getBoundingClientRect().top));
    ok(top < 120 && !(await st()).shown, "「결과로 ↓」 한 번에 결과로 내려가고 바가 사라진다", "out.top=" + top);
    // 다시 위로 — 바가 돌아온다 / 리더 픽커를 열면 감춘다(팝오버를 가리지 않게)
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(150);
    ok((await st()).shown, "위로 올라오면 바가 다시 보인다");
    await p.click("#pInf > summary"); await p.waitForTimeout(150);
    ok(!(await st()).shown, "리더 픽커를 열면 바가 숨는다");
    await p.click("#pInf > summary"); await p.waitForTimeout(150);
    ok((await st()).shown, "픽커를 닫으면 다시 보인다");
    // 320 — 넘침 0
    await p.setViewportSize({width: 320, height: 700}); await p.waitForTimeout(120);
    s = await st();
    ok(s.shown && s.body <= 0, "320px — 하단 바가 보이고 본문이 넘치지 않는다", JSON.stringify(s));
    // 결과 영역(요약 줄 · 배지 칩)도 320/390 에서 넘치지 않는다
    for (const w of [390, 320]) {
      await p.setViewportSize({width: w, height: 800}); await p.evaluate(() => document.getElementById("jsum").scrollIntoView()); await p.waitForTimeout(80);
      const ov = await p.evaluate(() => { const j = document.getElementById("jsum"); return {body: document.documentElement.scrollWidth - innerWidth, j: j.scrollWidth - j.clientWidth}; });
      ok(ov.body <= 0 && ov.j <= 1, w + "px — 요약 줄 · 배지 칩이 넘치지 않는다", JSON.stringify(ov));
    }
    // 일반공격 — 바가 없다
    await p.evaluate(() => scrollTo(0, 0)); await p.click("#mSolo"); await p.waitForTimeout(150);
    ok(!(await st()).shown && (await p.evaluate(() => getComputedStyle(document.body).paddingBottom)) === "0px", "일반공격에서는 하단 바도 여백도 없다");
    await p.click("#mAtk"); await p.waitForTimeout(150);
    ok((await st()).shown, "공성으로 돌아오면 바가 돌아온다");
    // 장비 탭 — 바가 없다
    await p.click("#tabGear");
    await p.waitForTimeout(150);
    ok(!(await st()).shown, "장비 탭에서는 하단 바가 안 보인다");
    await p.close();
    // 영어
    const e = await open("?lang=en&l=jeronimo,mia,bradley&r=48,4,48&g=8", mctx);
    await e.setViewportSize({width: 390, height: 800}); await e.evaluate(() => scrollTo(0, 0)); await e.waitForTimeout(120);
    const et = (await e.textContent("#mbar")) + (await e.textContent("#jsum")) + (await e.textContent("#rec"));
    ok(!/[가-힣]/.test(et) && /Results ↓/.test(et), "영어 — 하단 바 · 요약 줄 · 배지에 한글이 없다", et.slice(0, 80));
    await e.close();
  } catch (e) {
    ok(false, "결과 요약 · 하단 바 절이 끝까지 돌았다", String(e).split("\n")[0].slice(0, 160));
  }
  await mctx.close();
}

// ── 4. 언어 ────────────────────────────────────────────────────────────
section("언어");
const en = await open("?lang=en&tab=gear");
const enOut = (await outText(en)) + (await en.textContent("#tab-gear")) + (await en.textContent("#tab-svs"));
ok(enOut.includes("Leaders"), "?lang=en 이면 영어로 뜬다");
const HANGUL = /[가-힣]/;
const enHits = enOut.split("\n").filter(l => HANGUL.test(l)).slice(0, 3);
ok(!HANGUL.test(enOut), "영어로 열면 결과에 한글이 없다", enHits.join(" | "));

await ko.click("#tabGear");
await ko.click("#lgEn");
await ko.waitForTimeout(120);
const toggled = (await outText(ko)) + (await ko.textContent("#tab-gear")) + (await ko.textContent("#tab-svs"));
ok(toggled.includes("Leaders"), "토글하면 영어로 바뀐다");
const tHits = [...new Set((toggled.match(/[가-힣][가-힣 ·]*/g) || []))].slice(0, 6);
ok(!HANGUL.test(toggled), "한국어로 열고 English 를 눌러도 결과에 한글이 없다", tHits.join(" | "));

ok(errors.length === 0, "전체 시나리오에서 에러 없음", errors.slice(0, 3).join(" | "));
await browser.close();

// ── 결과 ───────────────────────────────────────────────────────────────
console.log("\n" + "=".repeat(62));
console.log("통과 " + pass + " · 실패 " + fail + (known ? " · 알려진 결함 " + known + "건" : ""));
if (fail) { console.log("\n실패 목록:"); fails.forEach(f => console.log("  ❌ " + f)); }
if (stale.length) {
  console.log("\n고쳐진 것 같습니다 — KNOWN_DEFECTS 에서 지우세요:");
  stale.forEach(s => console.log("  ✨ " + s));
}
process.exit(fail ? 1 : 0);
