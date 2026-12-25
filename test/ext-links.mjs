// 확장을 진짜 크로미움에 넣고(임시 프로필) 탭마다 아래 링크를 눌러 어느 주소가 열리는지 본다. 바깥으로는 한 줄도 안 나간다(전부 이 파일이 답한다).
// 설정 탭이 380×640 에 긴 주소로도 굴리지 않고 다 들어가는지도 여기서 잰다. Playwright 의 크로미움이 없으면 건너뛴다(exit 0) — 시스템 Chrome 은 --load-extension 을 안 받는다.
//   node test/ext-links.mjs   (SHOTS=폴더 를 주면 네 탭 그림을 남긴다 — 저장소 밖의 폴더로)
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from "node:fs";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
const T = dirname(fileURLToPath(import.meta.url)), X = join(T, "..", "extension"), OUT = process.env.SHOTS;
let chromium; try { ({chromium} = await import("playwright")); } catch { console.log("⏭ Playwright 없음 — 건너뜀"); process.exit(0); }
// 이 버전의 크로미움이 없으면 같은 폴더의 다른 버전이라도 쓴다(EXT_CHROME=경로 로 정할 수도 있다)
const own = chromium.executablePath(), base = own.replace(/[\\/]chromium-\d+[\\/].*$/, ""), exe = [process.env.EXT_CHROME, own, ...(existsSync(base) ? readdirSync(base) : []).filter(d => /^chromium-\d+$/.test(d)).sort().reverse().map(d => own.replace(/chromium-\d+/, d))].find(f => f && existsSync(f));
if (!exe) { console.log("⏭ Playwright 크로미움 없음 — 건너뜀"); process.exit(0); }
let pass = 0; const fails = [], ok = (c, n, g) => { if (c) pass++; else { fails.push(n); console.log("❌ " + n + (g === undefined ? "" : " — " + JSON.stringify(g))); } }, eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n, a);
// 가로채기가 새더라도 진짜 서버(특히 localhost:3001)에 닿지 않게 모든 이름을 이 서버로 돌린다
const leaks = [], srv = createServer((q, a) => { leaks.push(q.headers.host + q.url); a.end("leak"); }); await new Promise(r => srv.listen(0, "127.0.0.1", r));
// 묶음마다 제 프로필을 쓴다 — 서로 안 기대므로 나란히 돈다
const S0 = "https://alhena105.github.io/wos-calc/", Q = "?m=rally&l=jeronimo,mia,bradley&w=10,10,10&r=48,4,48&g=8", TAB = {r: "tabR", j: "tabJ", p: "tabP", s: "tabS"}, errs = [];
async function group(name, run) {
const dir = mkdtempSync(join(tmpdir(), "wos-ext-"));
const c = await chromium.launchPersistentContext(dir, {executablePath: exe, headless: false, viewport: {width: 380, height: 640}, args: ["--headless=new", `--disable-extensions-except=${X}`, `--load-extension=${X}`, `--host-resolver-rules=MAP * 127.0.0.1:${srv.address().port}`]});
try {
  await c.route(/^https?:/, r => r.fulfill({contentType: "text/html", body: "<title>ok</title>"}));
  const sw = c.serviceWorkers()[0] || await c.waitForEvent("serviceworker"), home = `chrome-extension://${new URL(sw.url()).host}/helper.html`;
  const p = await c.newPage(), until = async js => { for (let i = 0; i < 600; i++) { if (await p.evaluate(js)) return; await p.waitForTimeout(100); } throw new Error("안 됨 " + js); }; p.on("pageerror", e => errs.push(e.message));
  const load = async (more, lineup = true) => { await p.goto(home); await p.evaluate(`chrome.storage.local.clear().then(()=>chrome.storage.local.set(${JSON.stringify({set: {sound: false, clock: 0, ...more}})}))`); await p.reload(); await p.waitForSelector("#rally .mid");
    if (lineup) { await p.click("#tabJ"); await p.fill("#linkText", S0 + Q); await p.click("#linkAdd"); await p.waitForSelector("#joinOut .lu.on"); } };
  const click = async v => { await p.click("#" + TAB[v]); const [n] = await Promise.all([c.waitForEvent("page"), p.click("#foot")]); await n.waitForLoadState(); const u = n.url(); await n.close(); return u; };
  const all = async () => { const o = {}; for (const v of "rjps") o[v] = await click(v); return o; };
  const want = (b, sim, q = Q) => ({r: b + "?tab=svs", j: b + q, p: sim, s: b + "?tab=svs"});
  // 자리: 설정 탭은 굴리지 않고 다 보인다 · 어느 탭도 옆으로 안 넘친다
  const fit = () => p.evaluate(`(()=>{const m=document.querySelector("main:not([hidden])"),f=document.querySelector(".foot").getBoundingClientRect(),V=[...m.querySelectorAll("*")].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());return {over:Math.max(0,m.scrollHeight-m.clientHeight),side:Math.max(document.documentElement.scrollWidth,...V.map(r=>r.right),...[...document.querySelectorAll(".foot *")].map(e=>e.getBoundingClientRect().right))<=380,low:Math.round(Math.max(...V.map(r=>r.bottom)))<=Math.round(f.top),foot:f.bottom<=640.5,left:m.clientHeight-(Math.max(...V.map(r=>r.bottom))-m.getBoundingClientRect().top)}})()`);
  const good = async n => { const f = await fit(); ok(!f.over && f.side && f.low && f.foot, n, f); return f; };
  const far = () => p.evaluate(`["simFar","siteFar"].map(i=>document.getElementById(i).textContent)`);
  await run({c, p, load, all, click, want, until, good, far});
} catch (e) { fails.push(name + " 중단"); console.log("❌ " + name + " 중단 — " + e.message); } finally { await c.close(); rmSync(dir, {recursive: true, force: true, maxRetries: 5}); }
}
const LONG = "a-very-long-calculator-host-name-for-the-alliance.tools.example.com:8443";
const plan = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1, cities: [["c1", "en", "적 A", 55, "g1"], ["c2", "en", "적 B", 52, "g2"], ["c4", "us", "우리 1", 43], ["c5", "us", "우리 2", 39], ["c6", "us", "우리 3", 48], ["c8", "us", "우리 5", 41]].map(([id, side, name, march, grp = null], x) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp})), groups: [{id: "g1", name: "1조", ids: ["c4", "c5", "c6"]}, {id: "g2", name: "2조", ids: ["c8"]}]};
const LAYOUT = [["처음 주소", {}, null], ["긴 이름", {site: `https://${LONG}/calc`, sim: `https://${LONG}/ko`, clock: 1.2}, plan], ["둘 다 못 쓰는 주소", {site: `http://${LONG}/calc`, sim: `http://${LONG}/ko`, clock: 1.2}, plan]];
await Promise.all([
group("링크", async ({load, all, click, want}) => {
  await load({}); eq(await all(), want(S0, "http://localhost:3001/ko"), "누르면 열리는 곳 — 처음 주소");
  await load({}, false); eq(await click("j"), S0, "편성이 없으면 계산기");
  for (const site of ["https://example.com/calc", "https://example.com/calc/"]) { await load({site, sim: "https://sim.example.com/ko"}); eq(await all(), want("https://example.com/calc/", "https://sim.example.com/ko"), "누르면 열리는 곳 — " + site); }
}),
group("적기 · 못 쓰는 주소", async ({load, p, c}) => {
  // 주소를 적고 저장을 기다리지 않고 바로 누른다 — 방금 적은 주소로 간다
  await load({}); await p.click("#tabS"); await p.fill("#site", "https://new.example.com/x?tab=svs"); { const [n] = await Promise.all([c.waitForEvent("page"), p.click("#foot")]); eq(n.url(), "https://new.example.com/x/?tab=svs", "적자마자 눌러도 새 주소"); await n.close(); }
  // 못 쓰는 주소: 링크가 없고 버튼이 설정의 그 칸으로
  await load({site: "http://example.com/", sim: "http://example.com/ko"}); const n0 = c.pages().length;
  for (const [v, k] of [["r", "site"], ["j", "site"], ["p", "sim"], ["s", "site"]]) { await p.click("#" + TAB[v]); await p.evaluate("note=null;draw()"); eq([await p.isVisible("#foot"), await p.isVisible("#footBad")], [false, true], "못 쓰는 주소 — 링크 대신 버튼 " + v); await p.click("#footBad"); eq(await p.evaluate("[view,document.activeElement.id]"), ["s", k], "버튼 → 그 칸 " + v); }
  eq(c.pages().length, n0, "못 쓰는 주소로는 아무것도 안 열린다");
}),
...LAYOUT.map(L => group("자리 — " + L[0], async ({load, p, until, good, far}) => { const [n, more, pl] = L;
    await load(more); if (pl) { await p.evaluate(`chrome.storage.local.set({plan:${JSON.stringify(pl)}})`); await p.reload(); }
    for (const v of "rjp") { await p.click("#" + TAB[v]); await good(`${n} — ${v} 탭 자리`); }
    await p.click("#tabS"); await until('!!document.getElementById("key").textContent'); const f = await good(`${n} — 설정 탭 자리`); ok((await far()).every(Boolean), "두 칸의 안내가 다 있다", await far()); console.log(`   설정 탭 여유 ${f.left}px — ${n}`);
    for (const k of ["site", "sim"]) { await p.fill("#" + k, "https://"); await good(`${n} — 덜 적은 글 ${k}`); for (const t of ["x", '{"cities":[]}']) { await p.fill("#planText", t); await good(`${n} — 되돌린 안내 · 못 읽은 배치 글 ${t}`); } await p.fill("#planText", ""); }
})),
...(OUT ? [group("그림", async ({load, p, until}) => {
    await load({site: "https://calc.example.com/wos", sim: "https://sim.example.com/ko"}); await p.evaluate(`chrome.storage.local.set({plan:${JSON.stringify(plan)}})`); await p.reload(); await p.waitForSelector("#rally .foe"); await p.evaluate(readFileSync(join(T, "fake-report.js"), "utf8") + ";window.__f=fakeReport;window.__d=drawReport;0");
    await p.screenshot({path: join(OUT, "1-rally.png")}); await p.click("#tabJ"); await p.screenshot({path: join(OUT, "2-joiner.png")});
    await p.click("#tabP"); await p.evaluate(`(async()=>{const cv=new OffscreenCanvas(1920,1043);__d(cv,__f(3),{});startRead({blob:await cv.convertToBlob({type:"image/png"})})})()`); await until('rep.s!=="read"'); await p.evaluate("rep.troops&&rep.troops.forEach((q,i)=>{setUnit(i,RP_UNITS[q.k%3])});ours=0;note=null;draw()"); await p.screenshot({path: join(OUT, "3-report.png")});
    await p.click("#tabS"); await until('!!document.getElementById("key").textContent'); await p.screenshot({path: join(OUT, "4-settings.png")});
    await load({site: `http://${LONG}/calc`}); await p.screenshot({path: join(OUT, "5-joiner-unusable.png")}); await p.click("#footBad"); await p.screenshot({path: join(OUT, "6-settings-unusable.png")});
    await load({site: `https://${LONG}/calc`, sim: `https://${LONG}/ko`}); await p.click("#tabS"); await p.evaluate("note=null;draw()"); await p.screenshot({path: join(OUT, "7-settings-long.png")});
})] : []),
]);
srv.close(); eq([errs, leaks.filter(u => /example|github|localhost/.test(u))], [[], []], "화면 오류 0 · 새어 나간 요청 0");
console.log(fails.length ? `❌ ${fails.length} 실패 / ${pass + fails.length}` : `✅ 아래 링크(진짜 브라우저) ${pass} 통과`);
process.exit(fails.length ? 1 : 0);
