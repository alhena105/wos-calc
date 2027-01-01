// 확장 도우미를 브라우저 없이 띄운다 — 진짜 helper.js 를 돌려, 그려진 버튼을 보고 누른다(어느 버튼이 누구를 가리키는지 검사하려고).
//   const w = await openHelper({plan, live, set}, 시각)  ·  w.go(시각) 시계를 옮기고 한 번 그린다
//   w.btns("pip"|"rally", "undo") → [{v, text, held, disabled}]  ·  w.tap(창, 동작, 값의 앞부분?) 손가락으로 누른 것과 같은 길
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import vm from "node:vm";
const X = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
const FILES = [...readFileSync(join(X, "helper.html"), "utf8").matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
const CODE = FILES.map(f => readFileSync(join(X, f), "utf8")).join("\n") + "\nglobalThis.W={js:s=>eval(s)};";
const classes = () => { const s = new Set(); return {add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)), contains: c => s.has(c), toggle: (c, on) => { on ? s.add(c) : s.delete(c); }}; };
function el(id, doc) {
  let html = "", kids = [];
  const e = {id, ownerDocument: doc, dataset: {}, classList: classes(), style: {setProperty() {}}, value: "", textContent: "", hidden: false, scrollHeight: 0, clientHeight: 0, on: {},
    addEventListener(t, f) { (e.on[t] ??= []).push(f); }, contains: () => false, focus() {}, append() {}, getAttribute: k => e[k], setAttribute(k, v) { e[k] = v; }, removeAttribute(k) { delete e[k]; }, getContext: () => null,
    querySelector: () => null, querySelectorAll: q => q === "[data-a]" ? kids : []};
  Object.defineProperty(e, "innerHTML", {get: () => html, set: v => { html = String(v);
    kids = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].filter(m => /data-a=/.test(m[1])).map(m => { const at = k => (m[1].match(new RegExp(`${k}="([^"]*)"`)) || [])[1], cl = classes();
      const b = {dataset: {a: at("data-a"), id: at("data-id"), v: (at("data-v") || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))}, disabled: /\sdisabled/.test(m[1]), classList: cl, cls: at("class") || "", pressed: at("aria-pressed"), title: at("title") || "", text: m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()};
      b.closest = () => b; return b; }); }});
  return e;
}
function doc() {
  const byId = {}, d = el("doc"); d.body = el("", d); d.activeElement = null;
  d.getElementById = id => byId[id] ??= el(id, d); d.createElement = () => el("", d); d.defaultView = {addEventListener() {}, navigator: {clipboard: {writeText: async t => { d.clip = t; }}}};
  return d;
}
export async function openHelper(store, at) {
  const main = doc(), small = doc(), saved = JSON.parse(JSON.stringify(store)), J = o => JSON.parse(JSON.stringify(o)), opened = [];
  const win = {screenX: 0, screenY: 0, outerWidth: 0, screen: {}};
  const chrome = {storage: {local: {get: async () => J(saved), set: async o => { Object.assign(saved, J(o)); }}}, commands: {getAll: async () => []}, windows: {getCurrent: async () => ({type: "normal"}), getAll: async () => []},
    runtime: {onMessage: {addListener() {}}, getManifest: () => JSON.parse(readFileSync(join(X, "manifest.json"), "utf8")), getURL: s => s, sendMessage: async m => m.kind === "sim" ? (opened.push(m.to), {ok: true, again: false}) : null}};
  const g = vm.createContext({performance, btoa, atob, TextEncoder, Uint8Array, console, URLSearchParams, URL, document: main, window: win, location: {hash: "", pathname: "/"}, history: {replaceState() {}}, navigator: main.defaultView.navigator, chrome, innerWidth: 380, innerHeight: 640, setInterval() {}, setTimeout: f => { f(); }, clearTimeout() {}, JSON});
  vm.runInContext(`var __now=${at};` + CODE.replace("var clockNow = () => Date.now()", "var clockNow = () => __now"), g);
  for (let i = 0; i < 20; i++) await null;
  await new Promise(r => setImmediate(r));
  const js = s => g.W.js(s), roots = {pip: small.body, rally: main.getElementById("rally"), rep: main.getElementById("rep"), fuel: main.getElementById("fuelOut"), fuelEnd: main.getElementById("fuelEnd")};
  g.__pip = {document: small, outerWidth: 0, close() {}}; js("pip=__pip; listen(pip.document); draw()");
  const w = {js, ctx: g, saved, opened, main, now: () => js("__now"), go: t => { js(`__now=${t}`); js("tick()"); }, html: r => roots[r].innerHTML,
    btns: (r, a) => roots[r].querySelectorAll("[data-a]").filter(b => !a || b.dataset.a === a).map(b => ({a: b.dataset.a, v: b.dataset.v, text: b.text, held: b.classList.contains("hold"), disabled: b.disabled, pressed: b.pressed, title: b.title})),
    tap(r, a, v = "") { const b = roots[r].querySelectorAll("[data-a]").find(b => b.dataset.a === a && !b.disabled && b.dataset.v.startsWith(v)); if (!b) return false; for (const f of (r === "pip" ? small : main).on.click) f({target: b, detail: 1}); return true; }};
  return w;
}
