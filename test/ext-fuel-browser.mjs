// 주유 탭을 진짜 크로미움에서(임시 프로필) 눌러 본다 — 적기 · 세기 · 맞추기 · 보냄 · 펫 · 카랠과 같이 쓰기 · 닫았다 열기 · 소리 · 한 화면에 들어가는가.
// 바깥으로는 한 줄도 안 나간다. 이름과 숫자는 지어낸 것이다. Playwright 의 크로미움이 없으면 건너뛴다(exit 0).
//   node test/ext-fuel-browser.mjs   (SHOTS=폴더 를 주면 그림을 남긴다 — 저장소 밖의 폴더로)
import {existsSync, mkdtempSync, readdirSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension"), OUT = process.env.SHOTS;
let chromium; try { ({chromium} = await import("playwright")); } catch { console.log("⏭ Playwright 없음 — 건너뜀"); process.exit(0); }
const own = chromium.executablePath(), base = own.replace(/[\\/]chromium-\d+[\\/].*$/, ""), exe = [process.env.EXT_CHROME, own, ...(existsSync(base) ? readdirSync(base) : []).filter(d => /^chromium-\d+$/.test(d)).sort().reverse().map(d => own.replace(/chromium-\d+/, d))].find(f => f && existsSync(f));
if (!exe) { console.log("⏭ Playwright 크로미움 없음 — 건너뜀"); process.exit(0); }
let pass = 0; const fails = [], errs = [], ok = (c, n, g) => { if (c) pass++; else { fails.push(n); console.log("❌ " + n + (g === undefined ? "" : " — " + JSON.stringify(g))); } }, eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n, a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const city = (id, side, name, march, x, grp = null) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp});
const PLAN = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1, cities: [city("c1", "en", "적 A", 55, 0, "g1"), city("c2", "en", "적 B", 52, 1), city("c4", "us", "우리 1", 43, 4)], groups: [{id: "g1", name: "1조", ids: ["c4"]}]};
async function group(name, run) {
  const dir = mkdtempSync(join(tmpdir(), "wos-ext-"));
  const c = await chromium.launchPersistentContext(dir, {executablePath: exe, headless: false, viewport: null, args: ["--headless=new", `--disable-extensions-except=${X}`, `--load-extension=${X}`, "--host-resolver-rules=MAP * ~NOTFOUND"]});
  try {
    const sw = c.serviceWorkers()[0] || await c.waitForEvent("serviceworker"), home = `chrome-extension://${new URL(sw.url()).host}/helper.html`;
    // 진짜 도우미처럼 따로 뜬 380×640 창에서 연다. store = 미리 저장된 것 · off = 시계를 민 만큼(ms)
    const helper = async (store, off = 0) => { const k = await c.newPage(); await k.goto(home); if (store) await k.evaluate(s => chrome.storage.local.set(s), {set: {sound: false, clock: 0}, ...store});
      const [p] = await Promise.all([c.waitForEvent("page"), k.evaluate(u => { chrome.windows.create({url: u, type: "popup", width: 396, height: 679}); }, home)]); await k.close(); p.on("pageerror", e => errs.push(e.message)); await p.waitForSelector("main:not([hidden]) .mid, main:not([hidden]) .foe, main:not([hidden]) .vcard");
      await p.evaluate(off => { window.off = off; clockNow = () => Date.now() + window.off; }, off); await sleep(250); return p; };
    const jump = async (p, s) => { await p.evaluate(s => { off += s * 1000; }, s); await sleep(250); };
    const small = async p => { const [q] = await Promise.all([c.waitForEvent("page"), p.click('main:not([hidden]) [data-a="pip"]')]); q.on("pageerror", e => errs.push(e.message)); for (let i = 0; i < 50 && !await p.evaluate("!!pip&&pip.document.styleSheets.length>0"); i++) await sleep(100); await sleep(400); return q; };
    const shot = async (p, n) => { if (!OUT) return; await p.evaluate("typeof note==='undefined'||(note=null)"); await sleep(150); await p.screenshot({path: join(OUT, n + ".png")}); };
    // 한 화면: 아래로 굴러가지 않고 · 옆으로 안 넘치고 · 아무것도 창 밖에 없고 · 눌러야 하는 글이 안 잘린다
    const fit = p => p.evaluate(() => { const V = [...document.querySelectorAll("body *")].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden"), B = V.map(e => e.getBoundingClientRect()), box = e => e.scrollHeight - e.clientHeight;
      return {w: [innerWidth, innerHeight], side: Math.max(...B.map(r => r.right)) <= innerWidth + .5, low: Math.max(...B.map(r => r.bottom)) <= innerHeight + .5, over: V.filter(e => /^(fuel|fuelOut|rally)$/.test(e.id) || e === document.body).map(box).filter(n => n > 1),
        cut: V.filter(e => (e.matches("button.b:not(.un),.cd .n,.fh>p,.vn,.vbox>p,.vmain .t,.vmain .tag,.strip,.tabs button,#fuel label,#fuelFix .sm,.tl .t,#note")) && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim().slice(0, 30)),
        wrap: V.filter(e => e.matches(".tl .t,.tl .sub,.tl b,.cd .n,.q *,.vn,.vsum,.vmain *") && e.getClientRects()[0].height > parseFloat(getComputedStyle(e).fontSize) * 1.9).map(e => e.textContent.trim()),
        hit: [...document.querySelectorAll("button,input,select")].filter(e => e.getClientRects().length && !e.disabled).filter(e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(t && (t === e || e.contains(t))); }).map(e => e.textContent.trim().slice(0, 30) || e.id)}; });
    const good = async (p, n, w) => { const f = await fit(p); ok(f.side && f.low && !f.over.length && !f.cut.length && !f.wrap.length && !f.hit.length && (!w || (f.w[0] === w[0] && f.w[1] === w[1])), "한 화면 — " + n, f); };
    await run({c, helper, jump, small, shot, good});
  } catch (e) { fails.push(name + " 중단"); console.log("❌ " + name + " 중단 — " + e.message); } finally { await c.close(); rmSync(dir, {recursive: true, force: true, maxRetries: 5}); }
}
const H = [380, 640], big = p => p.textContent('[data-n="fh"]');
const F = (more = {}) => ({off: 39, on: 32, spot: null, pets: false, slack: 1, lead: 10, foes: [{id: "m1", name: "적 가", march: 52}, {id: "m2", name: "적 나", march: 38}], runs: [], aim: null, seq: 2, ...more});
await Promise.all([
group("혼자 쓰기", async ({helper, jump, small, shot, good}) => {
  let p = await helper({}); await p.click("#tabF"); ok(await p.isVisible("#fuelAdd"), "배치가 없어도 적는 칸부터 나온다"); await good(p, "처음", H); await shot(p, "1-처음");
  await p.click("#addName"); await p.keyboard.type("적 가"); await p.keyboard.press("Tab"); await p.keyboard.type("52"); await p.keyboard.press("Enter"); await p.keyboard.type("적 나"); await p.keyboard.press("Tab"); await p.keyboard.type("38"); await p.click('[data-a="fadd"]');
  eq(await p.$$eval("#fuelOut .foe b", a => a.map(e => e.textContent)), ["적 가", "적 나"], "이름 · 행군을 이어서 적는다"); await good(p, "적는 중", H); await p.click('#fuelEnd [data-a="fedit"]');
  await p.fill("#fOff", "39"); await p.fill("#fOn", "32"); await good(p, "대기 중", H); await shot(p, "2-대기");
  await p.click('#fuelOut .foe >> text="적 가"'); ok(/^5:1[34]$/.test(await big(p)), "누르면 바로 센다 — 300+52+1−39=314초", await big(p)); await jump(p, 4); await p.click('#fuelOut .foe >> text="적 나"'); ok(/^(5:00|4:59)$/.test(await big(p)), "먼저 나갈 상대가 크게 — 300+38+1−39=300초", await big(p)); await good(p, "둘", H); await shot(p, "3-둘");
  // 펫 — 한 번에
  await p.click("#petOn"); await sleep(150); ok(/^5:0[67]$/.test(await big(p)), "펫 있음 32초 → 7초 늦게 나간다", await big(p)); await p.click("#petOff");
  // 놓친 시작 맞추기 — 적는 동안 글이 안 지워지고, 적기 시작한 상대가 그대로다
  await p.click('#fuelOut .foe.run >> text="적 가"'); await p.click("#fixLeft"); await p.keyboard.type("1:0", {delay: 150}); await sleep(300); await p.keyboard.type("0"); eq(await p.inputValue("#fixLeft"), "1:00", "적는 동안 칸을 다시 만들지 않는다"); await p.click('[data-a="fsync"][data-v="g"]'); await sleep(150); ok(/^1:1[34]$/.test(await big(p)) && /적 가/.test(await p.textContent("#fuelOut .hero b")), "집결 남은 1:00 → 60+52+1−39=74초", await big(p));
  // 새로 고침 · 닫았다 열기
  await p.reload(); await p.evaluate(() => { window.off = 4000; clockNow = () => Date.now() + window.off; }); await sleep(300); eq([await p.evaluate("view"), await p.inputValue("#fOff"), await p.inputValue("#fOn"), await p.evaluate("fuelRows(fuel,clockNow()).length")], ["f", "39", "32", 2], "새로 고쳐도 주유 탭 · 행군 · 세던 상대가 그대로"); ok(/^1:(1[0-4]|0\d)$/.test(await big(p)), "이어서 센다", await big(p)); await p.close(); p = await helper(null, 4000); eq([await p.evaluate("view"), await p.evaluate("fuelRows(fuel,clockNow()).length")], ["f", 2], "닫았다 열어도");
  // 작은 창
  const q = await small(p); await good(q, "작은 창 · 둘", [340, 220]); await shot(q, "6-작은창-둘"); const w = await p.evaluate("fuelRows(fuel,clockNow())[0].wait"); await jump(p, w - 7); await good(q, "작은 창 · 곧", [340, 220]); await shot(q, "7-작은창-곧"); await good(p, "곧", H); await shot(p, "4-곧");
  await jump(p, 7); ok(await q.textContent('[data-n="fh"]') === "지금!", "출발 순간", await q.textContent('[data-n="fh"]')); await good(q, "작은 창 · 지금", [340, 220]); await shot(q, "8-작은창-지금"); await jump(p, 5); ok(/^상대 도착 [67]초 뒤 도착$/.test(await q.textContent('[data-n="fd"]')), "지나면 실제 차이", await q.textContent('[data-n="fd"]')); await good(q, "작은 창 · 지남", [340, 220]); await shot(q, "9-작은창-지남"); await good(p, "지남", H); await shot(p, "5-지남");
  await q.click('[data-a="fsent"]'); await sleep(150); ok(/적 나/.test(await q.textContent(".cd .who b")) && /적 가 보냄/.test(await q.textContent(".q")), "작은 창에서 보냈음 → 다음 상대", await q.textContent("body")); await good(q, "작은 창 · 보냄", [340, 220]); await good(p, "보냄", H);
  await sleep(700); await q.click('[data-a="fpet"]'); await sleep(150); eq(await p.evaluate("fuel.pets"), true, "작은 창에서 펫 전환"); await q.click('[data-a="fundo"]'); await sleep(150); eq(await p.evaluate("fuel.runs.map(r=>r.name)"), ["적 나"], "작은 창에서 고른 상대 취소");
}),
group("카랠과 같이", async ({helper, jump, small, shot, good}) => {
  const p = await helper({plan: PLAN, fuel: F({foes: []})}); await p.click('#rally .foe >> text="적 A"'); await sleep(200); await good(p, "카랠 탭(탭이 다섯)", H); ok(/^주유 · 5:1\d$/.test(await p.textContent("#tabF")), "카랠에서 누르면 주유 탭 이름에도 남은 시간 — 356−39=317초", await p.textContent("#tabF"));
  await p.click("#tabF"); eq(await p.$$eval("#fuelOut .foe", a => a.map(e => e.textContent)), ["적 A진행 중", "적 B행군 52초"], "또 누르지 않아도 진행 중"); const q = await small(p); await good(q, "작은 창 · 하나", [340, 220]); await p.click("#tabR"); await sleep(150); ok(!!(await q.$('[data-a="open"]')), "카랠 탭을 보면 작은 창도 카랠"); await good(q, "작은 창 · 카랠", [340, 220]); await p.click("#tabF");
  await sleep(700); await p.click('#fuelEnd [data-a="fundo"]'); await sleep(150); eq(await p.evaluate("[st.rallies.length,st.calls.length,fuel.runs.length]"), [0, 0, 0], "주유에서 취소하면 카랠 콜까지"); await p.click("#tabR"); await p.click('#rally .foe >> text="적 A"'); await sleep(700); await p.click('#rally [data-a="undo"]'); await sleep(200); eq(await p.evaluate("fuel.runs.length"), 0, "카랠에서 취소하면 주유도");
  await p.click("#tabF"); await p.click('#fuelOut .foe >> text="적 B"'); await sleep(150); eq(await p.evaluate("[st.rallies.length,fuel.runs.length]"), [0, 1], "주유에서만 누른 것은 카랠 콜을 안 세운다");
}),
group("많고 긴 경우", async ({helper, jump, small, shot, good}) => {
  // 이름이 길고(한글 16자) 상대 열둘, 여섯이 진행 중
  const t = Date.now(), foes = Array.from({length: 12}, (_, i) => ({id: "m" + (i + 1), name: (i + "번째아주긴이름을가진상대편집결장").slice(0, 16), march: 50 + i})), runs = foes.slice(0, 8).map((f, i) => ({id: "f" + (20 + i), foe: f.id, name: f.name, march: f.march, at: t - 200000 + i * 3000, land: t - 200000 + i * 3000 + (300 + f.march) * 1000, src: null, srcLand: null, sent: i === 7 ? t + 1000 : null, gone: false}));
  const p = await helper({set: {sound: false, clock: 0, mode: "f"}, fuel: F({foes, runs, seq: 40})}); await good(p, "여덟 진행 중 · 긴 이름", H); await shot(p, "10-많음"); await p.click('#fuelEnd [data-a="fedit"]'); await sleep(150); await good(p, "많을 때 적는 칸", H); await p.click('#fuelEnd [data-a="fedit"]'); const q = await small(p); await good(q, "작은 창 · 여덟", [340, 220]); await shot(q, "11-작은창-많음");
  await p.evaluate("fuelMirror({rallies:[{id:'r9',side:'en',city:'m1',t0:clockNow(),march:50}]},{...fuel,runs:fuel.runs.map(r=>({...r,fix:true}))},clockNow(),t=>say(t,12))"); await sleep(250); ok(/맞춘 시간 그대로/.test(await p.textContent("#note")), "긴 안내가 떴다"); await good(p, "긴 안내", H); await good(q, "작은 창 · 긴 안내", [340, 220]);
  await p.evaluate("fuel.off=null;draw()"); await sleep(150); await good(p, "내 행군을 모름", H); await good(q, "작은 창 · 내 행군을 모름", [340, 220]); await p.selectOption("#fSpot", "2-4"); await sleep(150); eq([await p.evaluate("fuelMarch(fuel)"), await p.getAttribute("#fOff", "placeholder")], [45, "45"], "자리로 고르면 표의 값(2줄 가운데 45초)"); await p.fill("#fOff", "50"); eq(await p.evaluate("fuelMarch(fuel)"), 50, "직접 적은 값이 먼저");
  await p.evaluate("fuel.runs=[];draw()"); await sleep(150); await good(p, "열둘 대기", H); await good(q, "작은 창 · 열둘 대기", [340, 220]);
}),
// 몰아 보내기 — 상대 하나 · 다섯. 세는 중 · 곧 · 누르는 중 · 모두 출발 · 늦음을 두 창에서
...[1, 5].map(k => group("몰아 보내기 화면 · 상대 " + k, async ({helper, jump, small, shot, good}) => {
  const t = Date.now(), foes = ["적 가", "적 나", "적 다", "적 라", "적 마"].map((name, i) => ({id: "m" + (i + 1), name, march: 50})), runs = foes.slice(5 - k).map((f, i) => ({id: "f" + (20 + i), foe: f.id, name: f.name, march: 50, mv: null, fix: false, at: t, land: t + 347000 - (k - 1 - i) * 3000, src: null, srcLand: null, sent: null, gone: false}));
  const p = await helper({set: {sound: false, clock: 0, mode: "f"}, fuel: F({foes, seq: 40, n: 5, runs})}), q = await small(p), pl = x => p.evaluate(x => volleyPlan(fuel, clockNow())[x], x), fold = async v => { await p.click('#fuelOut [data-a="vfold"][data-v="' + v + '"]'); await sleep(150); };
  const both = async n => { await good(p, n + " · 상대 " + k, H); await good(q, "작은 창 · " + n + " · 상대 " + k, [340, 220]); await shot(p, "2" + k + "-상대" + k + "-" + n); await shot(q, "3" + k + "-작은창-상대" + k + "-" + n); }, stop = e => p.evaluate(e => { const at = eval(e); clockNow = () => at; draw(); }, e);
  await both("1-세는중"); eq(await Promise.all([p, q].map(w => w.$$eval(".vn", a => a.map(e => parseFloat(getComputedStyle(e).fontSize))))), [[88], [64]], "가장 큰 글자는 첫 출발까지 남은 시간 하나"); eq([await p.$$eval("#fuel input,#fuel select,#fuel .tl", a => a.filter(e => e.getClientRects().length).length), await p.$$eval("#fuelOut .foe", a => a.length)], [0, 5 - k], "세는 동안 적는 칸 · 목록이 없고 안 건 상대만 남는다");
  for (const v of ["fix", "set", "list", ...(k > 1 ? ["who"] : [])]) { await fold(v); await good(p, "펴기 " + v + " · 상대 " + k, H); await shot(p, "4" + k + "-상대" + k + "-펴기-" + v); if (v === "fix") eq(await p.evaluate("document.activeElement.id"), "fixLeft", "한 번 눌러 바로 적는다"); await fold(v); }
  await p.click('[data-a="fedit"]'); await sleep(100); await good(p, "상대 적는 칸 · 상대 " + k, H); await p.click('[data-a="fedit"]');
  const spots = () => p.$$eval('#fuelOut .calm .b', a => a.filter(e => /vfold|fpet/.test(e.dataset.a)).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; })), s0 = await spots(), still = async n => eq(await spots(), s0, "버튼 자리가 안 움직인다 · " + n);
  await jump(p, await pl("wait") - 7); await both("2-곧"); await jump(p, await pl("wait") + .3); await stop("fuel.vols[0].u[2].leave+300"); await both("3-누르는중"); await still("누르는 중"); eq([await p.textContent('[data-n="vh"]'), await q.textContent('[data-n="vh"]')], ["3번", "3번"], "지금 누를 번호가 가장 크게");
  await stop("fuel.vols[0].u[4].leave+5000"); await both("4-모두출발"); await still("모두 출발"); await p.evaluate("fuel.stop=fuel.vols[0].at;fuel.vols=[]"); await stop("fuel.stop+4300"); await both("5-늦음"); await still("늦음"); await stop("fuel.stop+2300"); await good(q, "작은 창 · 조금 늦음", [340, 220]); await p.evaluate("fuel.runs=[];draw()"); await sleep(150); await both("0-대기");
})),
group("몰아 보내기", async ({helper, jump, small, shot, good}) => {
  // 상대 다섯이 3초 남짓 간격으로 건다 · 내 부대 다섯
  const names = ["적 가", "적 나", "적 다", "적 라", "적 마"], foes = names.map((name, i) => ({id: "m" + (i + 1), name, march: 50}));
  const p = await helper({set: {sound: false, clock: 0, mode: "f"}, fuel: F({foes, seq: 5})}), pl = (w, k) => w.evaluate(k => volleyPlan(fuel, clockNow())[k], k), N = w => w.textContent('[data-n="vh"]'), say = w => w.textContent('[data-n="vs"]'), fold = async v => { await p.click('#fuelOut [data-a="vfold"][data-v="' + v + '"]'); await sleep(150); };
  await p.click('#fN [data-v="5"]'); await sleep(150); eq([await p.evaluate("fuel.n"), await p.getAttribute('#fN [data-v="5"]', "aria-pressed"), await p.isVisible("#fStep"), await p.getAttribute('#fPre [data-v="3"]', "aria-pressed"), await p.isVisible("#fSlack")], [5, "true", true, "true", false], "부대 수를 고르면 누르는 간격 · 메인 전 부대 수가 나오고 여유는 숨는다"); await good(p, "몰아 보내기 · 대기", H); await p.click("#fOwnOn"); await good(p, "몰아 보내기 · 부대별 행군", H); await p.click("#fOwnOn");
  for (const n of names) { await p.click('#fuelOut .foe >> text="' + n + '"'); await jump(p, 2.1); await sleep(450); } eq([await pl(p, "m"), await pl(p, "guess"), await say(p)], [4, true, "메인 전 3 · 뒤 2"], "하나씩 걸 때마다 마지막이 메인(추정)"); await good(p, "몰아 보내기 · 상대 다섯 부대 다섯", H); const s0 = await pl(p, "start"), land = i => p.evaluate(i => fuel.runs[i].land, i);
  await fold("who"); await p.click('#fuelOut [data-a="vmain"] >> nth=2'); await sleep(150); eq([await pl(p, "m"), await pl(p, "guess"), await p.$$eval('#fuelOut [data-a="vmain"]', a => a.length), await pl(p, "start") - s0], [2, false, 0, await land(2) - await land(4)], "한 자리에서 메인을 바꾸면 접히고 첫 출발이 그만큼 옮겨진다"); await good(p, "메인 지정", H); await fold("who"); await p.click('#fuelOut [data-a="vmain"] >> text="자동(마지막에 오는 상대)"'); await sleep(150); eq(await pl(p, "start"), s0, "자동으로 되돌리기");
  await fold("set"); await p.fill("#fStep", "1.5"); await p.click('#fPre [data-v="4"]'); await sleep(150); eq([await p.evaluate("[fuel.step,fuel.pre]"), await p.isVisible("#fSpot"), await say(p)], [[1.5, 4], true, "메인 전 4 · 뒤 1"], "세는 동안에도 설정을 펴서 고친다"); await p.click("#fOwnOn"); await good(p, "몰아 보내기 · 설정과 부대별 행군", H); await p.click("#fOwnOn"); await p.fill("#fStep", "1"); await p.click('#fPre [data-v="3"]'); await fold("set"); ok(!(await p.isVisible("#fStep")), "다시 접힌다");
  // 늦게 눌렀을 때 — 메인의 남은 시간을 맞춘다
  await fold("fix"); await p.keyboard.type("4:59"); await p.click('#fuelFix [data-v="g"]'); await sleep(150); ok(Math.abs(await pl(p, "wait") - (299 + 50 - 2.5 - 39)) < 1 && !(await p.isVisible("#fuelFix")), "집결 4:59 남음 — 299+50−2.5−39초 뒤 첫 출발, 맞추면 접힌다", await pl(p, "wait")); eq(await p.evaluate("volleyMainRun(volleyPlan(fuel,clockNow())).name"), "적 마", "맞춘 것은 메인");
  await p.reload(); await p.evaluate(() => { window.off = 13000; clockNow = () => Date.now() + window.off; }); await sleep(300); eq([await p.evaluate("fuel.n"), await pl(p, "state")], [5, "wait"], "새로 고쳐도 이어서 센다");
  // 시작 시각이 지나면 손대지 않아도 1 → 5
  const r = await small(p); await jump(p, await pl(p, "wait") - .6); const seen = []; for (let i = 0; i < 75; i++) { const t = await N(r); if (seen[seen.length - 1] !== t) seen.push(t); await sleep(90); }
  eq(seen.slice(0, 6), ["1", "1번", "2번", "3번", "4번", "5번"], "저절로 넘어간다"); eq([await pl(p, "state"), await p.evaluate("fuel.vols.length")], ["done", 1], "모두 출발");
  await p.reload(); await p.evaluate(o => { window.off = o; clockNow = () => Date.now() + window.off; }, await p.evaluate("fuel.vols[0].u[4].leave-Date.now()+3000")); await sleep(300); eq(await pl(p, "state"), "done", "새로 고쳐도 보낸 부대가 그대로"); await r.close().catch(() => {});
  // 잘못 시작 · 늦게 시작
  await p.click('#fuelOut [data-a="vundo"]'); await sleep(300); eq(await pl(p, "state"), "late", "시작 취소"); const k = await small(p); await sleep(700); await k.click('[data-a="vgo"]'); await sleep(150); eq([await pl(p, "state"), await N(k)], ["press", "1번"], "작은 창에서 지금 시작");
  // 이름이 길고 상대가 많아도
  const t = await p.evaluate("clockNow()"), many = Array.from({length: 12}, (_, i) => ({id: "m" + (i + 1), name: (i + "번째아주긴이름을가진상대편집결장").slice(0, 16), march: 50})); await p.evaluate(([t, many]) => { fuel.vols = []; fuel.foes = many; fuel.runs = many.slice(0, 8).map((f, i) => ({id: "f" + (50 + i), foe: f.id, name: f.name, march: 50, mv: null, fix: false, at: t, land: t + 100000 + i * 4300, src: null, srcLand: null, sent: null, gone: false})); draw(); }, [t, many]); await sleep(200);
  await good(p, "몰아 보내기 · 긴 이름 여덟", H); await good(k, "작은 창 · 긴 이름 여덟", [340, 220]); await shot(p, "51-많음"); await shot(k, "52-작은창-많음"); for (const v of ["who", "list", "set", "fix"]) { await fold(v); await good(p, "긴 이름 · 펴기 " + v, H); if (v === "list") eq(await p.$$eval("#fuelOut .tl li", a => [a.length, a.filter(e => e.matches(".main")).length, a.filter(e => e.querySelector('[data-a="vfix"]')).length]), [12, 1, 8], "줄여도 아직 안 온 상대는 다 남는다"); await fold(v); }
  await p.evaluate("fuel.runs.forEach(r=>{r.land=clockNow()+130000});fuel.runs[7].land+=600;draw()"); await sleep(150); await good(p, "같은 초에 여덟", H); await good(k, "작은 창 · 같은 초에 여덟", [340, 220]); await p.evaluate("fuel.runs.forEach((r,i)=>{r.land=clockNow()+100000+i*4300});draw()"); for (const d of [67, 35]) { await jump(p, d); await sleep(700); await good(p, "긴 이름 · " + await pl(p, "state") + d, H); await good(k, "작은 창 · 긴 이름 · " + d, [340, 220]); }
  await p.evaluate("fuel.off=null;draw()"); await sleep(150); await good(p, "몰아 보내기 · 행군을 모름", H); ok(await p.isVisible("#fOff"), "적는 칸을 저절로 편다"); await good(k, "작은 창 · 몰아 보내기 · 행군을 모름", [340, 220]); await p.fill("#fOff", ""); await p.keyboard.type("45", {delay: 200}); eq([await p.evaluate("fuel.off"), await p.isVisible("#fOff")], [45, true], "두 자리를 적는 동안 접히지 않는다");
}),
group("박자 소리", async ({helper, jump}) => {
  const t = Date.now(), p = await helper({set: {sound: true, clock: 0, mode: "f"}, fuel: F({n: 3, runs: [{id: "f9", foe: "m1", name: "적 가", march: 52, at: t, land: t + 352000, src: null, srcLand: null, sent: null, gone: false}]})});
  await p.click("#tabF"); for (let i = 0; i < 40 && await p.evaluate("ac?ac.state:''") !== "running"; i++) await sleep(50);
  await p.evaluate(() => { window.tones = []; const was = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (t) { tones.push([this.frequency.value, t]); return was.call(this, t); }; cueLog.length = 0; });
  await jump(p, await p.evaluate("volleyPlan(fuel,clockNow()).wait") - .3); await sleep(600); const [cues, hz, gaps] = await p.evaluate("[cueLog.filter(c=>c!=='ready'),tones.map(t=>t[0]).filter(f=>f!==660),(a=>a.slice(1).map(x=>x-a[0]))(tones.filter(t=>t[0]===880||t[0]===1000).map(t=>t[1]))]");
  eq([cues.length, cues[0], hz], [3, "start", [880, 1320, 1000, 1000]], "시작 소리 하나와 짧은 박자 둘"); ok(Math.abs(gaps[1] - gaps[0] - 1) < .02 && gaps[0] > .85 && gaps[0] <= 1.01, "박자는 소리 시계로 1초 간격", gaps);
  await p.evaluate("window.cut=0;const d=beats.disconnect.bind(beats);beats.disconnect=()=>{cut++;d()}"); await sleep(500); await p.click('#fuelOut [data-a="vundo"]'); eq(await p.evaluate("[cut,beats]"), [1, null], "시작 취소하면 남은 박자를 끊는다");
  // 늦게 시작 — 소리 장치가 쉬고 있어도 깨워서 낸다
  await jump(p, 6); for (let i = 0; i < 60 && await p.evaluate("ac.state") !== "suspended"; i++) await sleep(50); eq([await p.evaluate("ac.state"), await p.evaluate("volleyPlan(fuel,clockNow()).state")], ["suspended", "late"], "늦으면 소리 장치가 쉰다"); await p.evaluate("tones.length=0"); await p.click('#fuelOut [data-a="vgo"]'); await sleep(500); eq(await p.evaluate("tones.map(t=>t[0])"), [880, 1320, 1000, 1000], "지금 시작 — 시작 소리와 박자가 다 난다");
}),
group("소리 · 가만히 두기", async ({c, helper, jump}) => {
  const p = await helper({set: {sound: true, clock: 0, mode: "f"}, fuel: F()}), S = () => p.evaluate("ac?ac.state:'없음'"), until = async want => { for (let i = 0; i < 60; i++) { if (await S() === want) return true; await sleep(50); } return false; };
  await p.click("#tabF"); await sleep(300); eq(await S(), "없음", "셀 것이 없으면 소리 장치를 안 켠다"); await p.click('#fuelOut .foe >> text="적 나"'); ok(await until("running"), "누르면 켜진다", await S());
  // 진짜로 나간 소리를 잰다
  await p.evaluate(() => { const was = AudioNode.prototype.connect; window.loud = 0; AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination && !this.__m) { const m = this.context.createAnalyser(); m.__m = 1; was.call(this, m); was.call(m, to); const d = new Float32Array(m.fftSize); const end = performance.now() + 700, go = () => { m.getFloatTimeDomainData(d); loud = Math.max(loud, ...d); if (performance.now() < end) setTimeout(go, 15); }; go(); return to; } return was.call(this, to, ...a); }; cueLog.length = 0; });
  const w = () => p.evaluate("fuelRows(fuel,clockNow())[0].wait"); await jump(p, await w() - 10.6); await sleep(1100); eq([await p.evaluate("cueLog"), await p.evaluate("loud>.05")], [["ready"], true], "10초 전 소리가 난다"); await p.evaluate("loud=0"); await jump(p, await w() - .6); await sleep(1100); eq([await p.evaluate("cueLog"), await p.evaluate("loud>.05")], [["ready", "go"], true], "출발 순간 소리가 난다");
  // 출발 소리 도중에 보냈음 → 소리를 끝까지 내고 쉰다. 도중에 쉬면 남은 소리가 다음 상대를 누를 때 난다
  await p.evaluate("loud=0;cue('go')"); await p.click('#fuelOut [data-a="fsent"]'); eq(await S(), "running", "소리가 나는 동안에는 쉬지 않는다"); ok(await until("suspended"), "보내면 쉰다", await S()); ok(await p.evaluate("performance.now()>ringing"), "소리가 끝난 뒤에 쉰다");
  await p.evaluate("set.sound=false;fuel.runs=[];draw()"); await p.click('#fuelOut .foe >> text="적 가"'); await sleep(300); await p.evaluate("cueLog.length=0"); eq(await S(), "suspended", "소리를 끄면 안 켠다");
  await p.evaluate("fuel.runs=[];draw()"); const s = await c.newCDPSession(p); await s.send("Performance.enable"); const n = async () => (await s.send("Performance.getMetrics")).metrics.find(m => m.name === "RecalcStyleCount").value; await p.mouse.move(5, 300); await sleep(1200); const a = await n(); await sleep(2000); const k = await n() - a; ok(k <= 2, `가만히 두면 화면을 다시 계산하지 않는다 — 2초에 ${k}번`, k);
}),
]);
eq(errs, [], "화면 오류 0");
console.log(fails.length ? `❌ ${fails.length} 실패 / ${pass + fails.length}` : `✅ 주유(진짜 브라우저) ${pass} 통과`);
process.exit(fails.length ? 1 : 0);
