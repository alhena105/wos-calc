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
const enOut = (await outText(en)) + (await en.textContent("#tab-gear"));
ok(enOut.includes("Leaders"), "?lang=en 이면 영어로 뜬다");
const HANGUL = /[가-힣]/;
const enHits = enOut.split("\n").filter(l => HANGUL.test(l)).slice(0, 3);
ok(!HANGUL.test(enOut), "영어로 열면 결과에 한글이 없다", enHits.join(" | "));

await ko.click("#tabGear");
await ko.click("#lgEn");
await ko.waitForTimeout(120);
const toggled = (await outText(ko)) + (await ko.textContent("#tab-gear"));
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
