// 시뮬레이터 탭 다시 쓰기 · 소리 장치 쉬기 · 화면 다시 계산 — 확장을 진짜 크로미움에 넣고(임시 프로필) 잰다. 바깥으로는 한 줄도 안 나간다(전부 이 파일이 답한다).
//   node test/ext-sim.mjs      Playwright 의 크로미움이 없으면 건너뛴다(exit 0)
// 여기 시뮬레이터는 지어낸 것이다. 진짜처럼 #wosr1= 값을 받자마자 주소에서 지운다(/ko). /login 은 안 받는 화면 · /once 는 열릴 때 한 번만 받는 화면 · /slow 는 늦게 열리는 화면
import {existsSync, mkdtempSync, readdirSync, rmSync} from "node:fs";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
let chromium; try { ({chromium} = await import("playwright")); } catch { console.log("⏭ Playwright 없음 — 건너뜀"); process.exit(0); }
const own = chromium.executablePath(), base = own.replace(/[\\/]chromium-\d+[\\/].*$/, ""), exe = [process.env.EXT_CHROME, own, ...(existsSync(base) ? readdirSync(base) : []).filter(d => /^chromium-\d+$/.test(d)).sort().reverse().map(d => own.replace(/chromium-\d+/, d))].find(f => f && existsSync(f));
if (!exe) { console.log("⏭ Playwright 크로미움 없음 — 건너뜀"); process.exit(0); }
let pass = 0; const fails = [], ok = (c, n, g) => { if (c) pass++; else { fails.push(n); console.log("❌ " + n + (g === undefined ? "" : " — " + JSON.stringify(g))); } }, eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n, a);
const PAGE = p => `<!doctype html><title>x</title><h1>-</h1><script>window.got=[];function take(){if(!location.hash.startsWith("#wosr1="))return;const v=JSON.parse(atob(location.hash.slice(7).replace(/-/g,"+").replace(/_/g,"/")));got.push(v.ours.stats[0]);document.querySelector("h1").textContent=v.ours.stats[0];history.replaceState(null,"",location.pathname+location.search)}${p === "/login" ? "" : "take();"}${p === "/login" || p === "/once" ? "" : 'addEventListener("hashchange",take)'}</script>`;
const srv = createServer((q, a) => { const p = q.url.split("?")[0]; a.setHeader("content-type", "text/html"); setTimeout(() => a.end(PAGE(p)), p === "/slow" ? 2500 : 0); }); await new Promise(r => srv.listen(0, "127.0.0.1", r));
const PORT = srv.address().port, U = `http://127.0.0.1:${PORT}`, OTHER = `http://localhost:${PORT}/other`, sleep = ms => new Promise(r => setTimeout(r, ms)), errs = [];
async function group(name, run) {
  const dir = mkdtempSync(join(tmpdir(), "wos-ext-"));
  const c = await chromium.launchPersistentContext(dir, {executablePath: exe, headless: false, viewport: null, args: ["--headless=new", `--disable-extensions-except=${X}`, `--load-extension=${X}`, "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"]});
  try {
    const sw = c.serviceWorkers()[0] || await c.waitForEvent("serviceworker"), home = `chrome-extension://${new URL(sw.url()).host}/helper.html`;
    // 진짜 도우미처럼 따로 뜬 작은 창에서 연다. sim = 설정의 시뮬레이터 주소
    const helper = async (set = {}, more = {}) => { const w = c.waitForEvent("page"); const k = await c.newPage(); await w; await k.goto(home); await k.evaluate(s => chrome.storage.local.set(s), {set: {sound: false, clock: 0, sim: U + "/ko", ...set}, ...more});
      const [p] = await Promise.all([c.waitForEvent("page"), k.evaluate(u => { chrome.windows.create({url: u, type: "popup", width: 396, height: 679}); }, home)]); await k.close(); p.on("pageerror", e => errs.push(e.message)); await p.waitForSelector("#rally .mid, #rally .card, #rally .foe"); await sleep(300);
      await p.evaluate(() => { window.asked = window.told = 0; const f = chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage = async m => { asked++; try { return await f(m); } finally { told++; } }; }); return p; };
    // 값 하나(v)로 다 확인된 리포트를 지어내고 「시뮬레이터로 보내기」를 진짜로 누른다
    const fill = (p, v) => p.evaluate(v => { tab("p"); rep = {s: "done", at: null, pick: null, bare: true, fine: [false, false], cells: Array.from({length: 24}, () => ({v, why: "", draft: ""})), troops: null}; ours = 0; draw(); }, v);
    const send = async (p, v, wait = true) => { await fill(p, v); await p.click('#rep [data-a="sim"]'); if (wait) await done(p); };
    const worker = () => c.serviceWorkers()[0] || c.waitForEvent("serviceworker"), done = async p => { for (let i = 0; i < 300; i++) { if (await p.evaluate("asked>0&&asked===told") && await (await worker()).evaluate(() => !simNav && !simLast).catch(() => false)) return; await sleep(100); } throw new Error("보내기가 안 끝난다"); };   // 답이 다 왔고 탭도 조용해졌다
    const tabs = (at = U) => c.pages().filter(p => p.url().startsWith(at)), shown = p => p.textContent("h1"), got = p => p.evaluate("got");
    const stop = async p => { const s = await c.newCDPSession(p); await s.send("ServiceWorker.enable"); await s.send("ServiceWorker.stopAllWorkers"); await s.detach(); await sleep(500); };
    await run({c, helper, fill, send, done, tabs, shown, got, stop, worker});
  } catch (e) { fails.push(name + " 중단"); console.log("❌ " + name + " 중단 — " + e.message); } finally { await c.close(); rmSync(dir, {recursive: true, force: true, maxRetries: 5}); }
}
const plan = {v: 1, name: "예시", buff: 25, pets: false, gap: 2, stagger: 1, cities: [["c1", "en", "적 A", 55, "g1"], ["c4", "us", "우리 1", 43]].map(([id, side, name, march, grp = null], x) => ({id, side, name, tag: "", x, y: 0, lead: true, march, pets: null, grp})), groups: [{id: "g1", name: "1조", ids: ["c4"]}]};
await Promise.all([
group("다시 쓰기", async ({helper, send, tabs, shown, got}) => {
  const p = await helper(), want = Array.from({length: 12}, (_, i) => 101 + i);
  for (const v of want) await send(p, v);
  eq(tabs().length, 1, "12번 보내도 탭은 하나"); eq(await got(tabs()[0]), want, "보낸 값이 차례대로 다 들어간다"); eq(await shown(tabs()[0]), "112", "화면에 마지막 값이 보인다");
  ok(/열려 있던 시뮬레이터 탭/.test(await p.evaluate("note.text")), "다시 썼다고 말한다", await p.evaluate("note.text"));
  await send(p, 112); await send(p, 112); eq([tabs().length, (await got(tabs()[0])).slice(-3)], [1, [112, 112, 112]], "같은 리포트를 이어서 보내도 매번 들어간다");
}),
group("빠르게 두 번", async ({c, helper, fill, done, tabs, got}) => {
  const p = await helper(), b = '#rep [data-a="sim"]'; await fill(p, 201); await p.evaluate(s => { const e = document.querySelector(s); e.click(); e.click(); }, b); await done(p); eq([tabs().length, await got(tabs()[0])], [1, [201]], "이어 누른 두 번 — 탭 하나 · 한 번만");
  await tabs()[0].close(); await fill(p, 202); await p.click(b); await fill(p, 203); await p.click(b); await done(p); eq([tabs().length, (await got(tabs()[0])).at(-1)], [1, 203], "값을 바꿔 이어 눌러도 탭 하나 · 나중 값");
}),
group("도우미 닫기 · 잠들기 · 앞으로", async ({c, helper, send, tabs, got, stop, worker}) => {
  let p = await helper(); await send(p, 301); await p.close(); p = await helper(); await send(p, 302); eq([tabs().length, await got(tabs()[0])], [1, [301, 302]], "도우미를 닫았다 열어도 그 탭");
  await stop(p); await send(p, 303); eq([tabs().length, await got(tabs()[0])], [1, [301, 302, 303]], "배경 스크립트가 잠들었다 깨도 그 탭");
  const other = await c.newPage(); await other.goto(OTHER); const at = await p.evaluate(async () => { const id = (await chrome.storage.session.get("simTab")).simTab.id, t = await chrome.tabs.get(id); await chrome.windows.update(t.windowId, {state: "minimized"}); return [id, t.active]; }); eq(at[1], false, "준비 — 다른 탭이 앞에 있고 창은 최소화");
  await send(p, 304); eq(await p.evaluate(async id => { const t = await chrome.tabs.get(id), w = await chrome.windows.get(t.windowId); return [t.active, w.state !== "minimized", w.type]; }, at[0]), [true, true, "normal"], "다시 쓴 탭과 그 창이 앞으로 온다"); eq((await got(tabs()[0])).at(-1), 304, "그때도 값이 들어간다");
}),
group("다른 탭은 안 건드린다", async ({c, helper, send, tabs, got, stop}) => {
  const hand = await c.newPage(); await hand.goto(U + "/ko"); const p = await helper(); await send(p, 401); eq([tabs().length, await got(hand)], [2, []], "손으로 연 같은 주소의 탭은 안 쓴다");
  let mine = tabs().find(t => t !== hand); await mine.goto(OTHER); await send(p, 402); eq([mine.url(), await got(mine), tabs().length], [OTHER, [], 2], "다른 사이트로 옮긴 탭은 그대로 두고 새 탭");
  mine = tabs().find(t => t !== hand); await stop(p); await mine.goto(OTHER + "?2"); await send(p, 403); eq([mine.url(), tabs().length], [OTHER + "?2", 2], "배경 스크립트가 자는 동안 옮겨도 안다");
  mine = tabs().find(t => t !== hand); await mine.reload(); await send(p, 404); eq([await got(mine), tabs().length], [[], 3], "새로 고친 탭은 옮긴 탭과 구별할 수 없어 새 탭을 연다");
  await tabs().at(-1).close(); const n = tabs().length; await send(p, 405); eq([tabs().length, await got(tabs().at(-1))], [n + 1, [405]], "닫았으면 새 탭");
  const was = tabs().at(-1); await p.evaluate(s => { set.sim = s; }, U + "/ko?b=1"); await send(p, 406); eq([await got(was), await got(tabs().at(-1))], [[405], [406]], "설정의 주소가 바뀌면 새 탭"); await send(p, 407); eq(await got(tabs().at(-1)), [406, 407], "그 뒤로는 새 탭을 다시 쓴다");
  await p.evaluate(() => chrome.storage.session.set({simTab: {id: 987654321, base: set.sim}})); await stop(p); const m = tabs().length; await send(p, 408); eq([tabs().length, await got(tabs().at(-1))], [m + 1, [408]], "없는 탭 번호가 남아 있어도 새 탭으로 간다"); ok(!(await p.evaluate(() => chrome.storage.local.get())).simTab, "탭 번호는 브라우저를 끄면 사라지는 곳에만 둔다");
}),
group("값을 안 받는 화면", async ({helper, send, tabs, got, stop, worker}) => {
  const p = await helper({sim: U + "/login"}); await send(p, 501); eq(await p.evaluate(() => chrome.storage.session.get("simTab")), {simTab: null}, "로그인 화면은 기억하지 않는다");
  await p.evaluate(s => { set.sim = s; }, U + "/once"); await send(p, 502); await send(p, 503); eq(await got(tabs(U + "/once").at(-1)), [503], "열려 있던 화면이 새 값을 안 받으면 새 탭으로 열어 값이 사라지지 않는다");
  await p.evaluate(s => { set.sim = s; }, U + "/slow"); await send(p, 504); await send(p, 505); eq([tabs(U + "/slow").length, await got(tabs(U + "/slow")[0])], [1, [504, 505]], "늦게 열리는 시뮬레이터");
}),
group("소리 장치", async ({c, helper}) => {
  let p = await helper({sound: true}, {plan}); const S = () => p.evaluate("ac?ac.state:'없음'"), until = async (want, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await S() === want) return Date.now() - t; await sleep(20); } return "안 됨: " + await S(); };
  // 실제로 나간 소리를 잰다 — 스피커로 가는 길에 측정기를 끼운다
  const meter = () => p.evaluate(() => { const C = AudioContext, was = AudioNode.prototype.connect; window.loud = []; AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination && !this.__m) { const m = this.context.createAnalyser(); m.__m = 1; m.fftSize = 32768; was.call(this, m); was.call(m, to); const d = new Float32Array(32768), t0 = performance.now(), row = {t: clockNow(), peak: 0}; loud.push(row); const go = () => { m.getFloatTimeDomainData(d); for (const v of d) row.peak = Math.max(row.peak, Math.abs(v)); if (performance.now() - t0 < 600) setTimeout(go, 100); }; go(); return to; } return was.call(this, to, ...a); }; window.off = 0; clockNow = () => Date.now() + off; });
  await meter(); eq(await S(), "없음", "창을 열기만 하면 소리 장치를 안 만든다"); await p.click("#tabJ"); await p.click("#tabR"); await sleep(400); eq(await S(), "없음", "콜이 없으면 눌러도 안 켠다");
  // 여는 시각까지 s초 남은 자리로 시계를 민다
  const near = s => p.evaluate(s => { const w = Math.min(...queueOf(st, clockNow()).map(q => q.wait)); off += (w - s) * 1000; return w; }, s), foe = () => p.click('#rally [data-a="foe"]'), undo = async () => { await p.waitForSelector('#rally [data-a="undo"]:not(.hold)'); await p.click('#rally [data-a="undo"]'); };
  const first = async n => { await p.evaluate("loud=[];cueLog=[];0"); await near(5.6); await sleep(1300); const r = await p.evaluate("({log:cueLog,loud:loud.map(x=>x.peak>.05)})"); eq([r.log[0], r.loud[0]], [5, true], n + " — 5초 전 첫 소리가 실제로 난다"); };
  await foe(); const on = await until("running"); ok(on < 1000, "콜을 세우면 켜진다", on); await first("첫 콜"); await undo(); ok((await until("suspended")) < 1000, "콜을 취소하면 쉰다", await S());
  await sleep(8000); eq(await S(), "suspended", "콜이 없는 동안 계속 쉰다"); await foe(); const re = await until("running"); ok(re < 1000, "오래 쉰 뒤에도 콜을 세우면 켜진다", re); await first("오래 쉰 뒤의 콜");
  // 소리 끄기 · 켜기
  await p.click("#tabS"); await p.click("#sound"); ok((await until("suspended")) < 1000, "콜이 있어도 소리를 끄면 쉰다"); await p.click("#sound"); ok((await until("running")) < 1000, "다시 켜면 돌아온다"); await p.click("#tabR"); await undo(); await until("suspended");
  // 누른 그 순간에 소리가 나야 하는 가장 급한 경우
  // 켜는 데 0.5초가 넘으면 일부러 안 울린다 — 바쁜 컴퓨터를 생각해 세 번까지 해 본다
  for (let i = 0; i < 3; i++) { await p.evaluate(() => { window.loud = []; st.calls.push({}); sound(); st.calls.pop(); cue(3); }); await sleep(1200); if (await p.evaluate("loud.length")) break; await until("suspended"); }
  eq(await p.evaluate("loud.map(x=>x.peak>.05)"), [true], "켜지는 중에 울릴 차례가 와도 놓치지 않는다"); await until("suspended");
  // 콜이 있는 채로 다시 열기 (누르기 전에 조용한 것은 여기서 못 본다 — 이 검사 도구가 창을 누른 것으로 만든다)
  await p.evaluate("off=0;0"); await foe(); await sleep(300); await p.close(); p = await helper({sound: true}); await p.click("#tabJ"); ok((await until("running")) < 1000, "다시 연 창 — 아무 데나 누르면 켜진다", await S());
}),
group("화면 다시 계산", async ({c, helper}) => {
  const p = await helper({}, {plan}), s = await c.newCDPSession(p); await s.send("Performance.enable"); const n = async () => (await s.send("Performance.getMetrics")).metrics.find(m => m.name === "RecalcStyleCount").value;
  for (const v of ["R", "J", "P", "S"]) { await p.click("#tab" + v); await p.mouse.move(5, 300); await sleep(1200); const a = await n(), t = await p.evaluate("window.__d||(()=>{window.__d=1;window.__t=0;const f=keepAim;keepAim=(...a)=>{__t++;return f(...a)}})(),window.__t=0"); await sleep(2000); const k = await n() - a; ok(k <= 2 && await p.evaluate("__t") > 10, `가만히 두면 화면을 다시 계산하지 않는다 — ${v} 탭 2초에 ${k}번`, k); }
  await p.evaluate("tab('r');set.site='http://example.com/';draw()"); eq([await p.isVisible("#foot"), await p.isVisible("#footBad")], [false, true], "바뀔 때는 바뀐다"); await p.evaluate("set.site='';draw()"); eq([await p.isVisible("#foot"), await p.isVisible("#footBad")], [true, false], "돌아올 때도");
}),
]);
srv.close(); eq(errs, [], "화면 오류 0");
console.log(fails.length ? `❌ ${fails.length} 실패 / ${pass + fails.length}` : `✅ 시뮬레이터 탭 · 소리 · 다시 계산(진짜 브라우저) ${pass} 통과`);
process.exit(fails.length ? 1 : 0);
