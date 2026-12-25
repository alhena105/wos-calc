// 확장의 리포트 읽기를 진짜 브라우저에서 지어낸 그림으로 검사한다. Playwright 나 extension/ocr/ 가 없으면 건너뛴다(exit 0).
//   node test/ext-report.mjs
import {readFileSync, existsSync} from "node:fs";
import {createServer} from "node:http";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import {missing} from "../tools/fetch-ocr.mjs";
const T = dirname(fileURLToPath(import.meta.url)), X = join(T, "..", "extension");
let chromium; try { ({chromium} = await import("playwright")); } catch { try { ({chromium} = await import("playwright-core")); } catch { console.log("⏭ Playwright 없음 — 건너뜀"); process.exit(0); } }
if (missing().length) { console.log("⏭ extension/ocr 없음 — 건너뜀 (node tools/fetch-ocr.mjs)"); process.exit(0); }
const exe = [process.env.PW_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(f => f && existsSync(f));
const srv = createServer((q, a) => { const f = decodeURIComponent(q.url.split("?")[0]); try { a.setHeader("content-type", /\.m?js$/.test(f) ? "text/javascript" : /\.wasm$/.test(f) ? "application/wasm" : /\.html$/.test(f) ? "text/html" : "application/octet-stream"); a.end(f === "/t.html" ? '<!doctype html><script src="/fake-report.js"></script>' : readFileSync(join(f === "/fake-report.js" ? T : X, f))); } catch { a.statusCode = 404; a.end(); } });
await new Promise(r => srv.listen(0, "127.0.0.1", r));
let pass = 0; const fails = [], ok = (c, n, g) => { if (c) pass++; else { fails.push(n); console.log("❌ " + n + (g === undefined ? "" : " — " + JSON.stringify(g).slice(0, 600))); } };
const b = await chromium.launch({executablePath: exe});
try {
  const read = async (seed, w, h, o = {}) => { const p = await b.newPage(); try { await p.goto(`http://127.0.0.1:${srv.address().port}/t.html`); return await p.evaluate(async ([seed, w, h, o]) => {
    const c = new OffscreenCanvas(w, h), d = fakeReport(seed); if (o.gap) d.troops[2] = null; if (o.same) d.stats[1] = d.stats[0]; drawReport(c, d, o); const blob = await c.convertToBlob({type: "image/png"});
    const k = new Worker("ocr-worker.js"), steps = [];
    const r = await new Promise(a => { k.onerror = e => a({fail: e.message}); k.onmessage = e => { if (e.data.step) steps.push(e.data.step); else a(e.data); }; k.postMessage({blob}); }); k.terminate();
    return {...r, steps, want: d}; }, [seed, w, h, o]); } finally { await p.close(); } };
  const good = (r, n, skip = []) => { ok(r.done, n + " — 표를 찾는다", r); if (!r.done) return; const c = r.done.cells;
    ok(c.every((x, i) => skip.includes(i) || x.why || x.v === r.want.stats[i]), n + " — 표시 없이 틀린 칸 0", c.map((x, i) => [i, r.want.stats[i], x.v, x.why]).filter(x => x[1] !== x[2]));
    ok(c.filter((x, i) => x.why && !skip.includes(i)).length <= 1, n + " — 확인할 칸 1 이하", c.filter(x => x.why));
    ok(r.done.troops.every((v, i) => v == null || v === r.want.troops[i]), n + " — 병력은 맞거나 빈칸", [r.done.troops, r.want.troops]); };
  const jobs = [
    async () => { for (const s of [1, 2]) good(await read(s, 3840, 2086), "4K 창 " + s); },
    async () => { good(await read(3, 1920, 1043), "절반 창"); good(await read(4, 1080, 1920, {gap: 1, same: 1}), "세로 화면 · 병종 둘 · 같은 값"); },
    async () => { const r = await read(5, 1920, 1043, {hide: [7], swapColor: [2]}); good(r, "가린 칸", [4, 5, 7]); if (r.done) { ok(r.done.cells[7].why === "unread" && r.done.cells[7].v == null, "가린 칸은 못 읽음", r.done.cells[7]); ok(r.done.cells[4].why === "color" && r.done.cells[5].why === "color", "색이 어긋난 줄은 둘 다 확인", r.done.cells.slice(4, 6)); }
      const n = await read(6, 1920, 1043, {none: 1}); ok(n.fail === "none" && !n.steps.includes("found"), "표가 없는 화면", n); },
    async () => { const r = await read(7, 1920, 1043, {shift: 5}); ok(r.fail === "part", "위가 잘린 표", r); const s = await read(8, 1200, 640); ok(s.fail === "small", "작은 창은 읽지 않고 알린다", s); },
  ];
  await Promise.all(jobs.map(j => j()));
} finally { await b.close(); srv.close(); }
console.log(fails.length ? `❌ ${fails.length} 실패 / ${pass + fails.length}` : `✅ 리포트 읽기(지어낸 그림) ${pass} 통과`);
process.exit(fails.length ? 1 : 0);
