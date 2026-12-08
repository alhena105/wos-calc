// 위키 영웅 스냅숏 받기 — whiteoutsurvival.wiki 의 영웅 목록(영문·국문)과 영웅 개별 페이지를 받아 heroes.json 을 만든다.
//   node tools/sim/wiki/collect.mjs            # 받은 페이지는 tools/sim/out/wiki/ 에 캐시(gitignore) — 있으면 다시 안 받는다
//   node tools/sim/wiki/collect.mjs --fresh    # 캐시를 무시하고 다시 받는다
// 그다음 `node tools/sim/06-wiki-fixture.mjs` 가 heroes.json → test/fixtures-wiki.mjs(정답지)를 만든다.
//
// 이 파일은 **값을 고치지 않는다.** 숫자는 위키가 찍은 글자 그대로(예: 엘리프 전용무기 HP "447,50%" · 쉼표 소수) 문자열로 남기고,
// 바로잡기는 06 이 한다 — 원문과 해석을 한 파일에 섞지 않으려는 것이다.
// 요청에는 일반 브라우저 User-Agent 만 싣는다(개인정보 없음). 받은 HTML 은 정규식으로 읽기만 한다.
import {readFileSync, writeFileSync, existsSync, mkdirSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "..", "out", "wiki");
const SITE = "https://www.whiteoutsurvival.wiki";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const FRESH = process.argv.includes("--fresh");
mkdirSync(CACHE, {recursive: true});

async function get(url, file) {
  const p = join(CACHE, file);
  if (!FRESH && existsSync(p)) return readFileSync(p, "utf8");
  const r = await fetch(url, {headers: {"User-Agent": UA}});
  if (!r.ok) throw new Error(url + " → " + r.status);
  const t = await r.text();
  writeFileSync(p, t);
  return t;
}
const clean = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&#8217;|&#8216;|&rsquo;|&lsquo;|[‘’]/g, "'").replace(/&#8220;|&#8221;|&quot;|&ldquo;|&rdquo;|[“”]/g, '"')
  .replace(/&#8211;|&ndash;/g, "-").replace(/&#8212;|&mdash;/g, "—").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
  .replace(/\s+/g, " ").trim();

// ── 목록: 탭(rare · epic · generation-N) 안의 카드. 영문·국문은 카드 이미지 파일명으로 짝짓는다 ──
function cards(h) {
  const panes = [...h.matchAll(/<div class="tab-pane[^"]*"\s+id="([^"]+)"/g)].map(m => ({id: m[1], at: m.index}));
  const out = [];
  panes.forEach((p, i) => {
    const seg = h.slice(p.at, i + 1 < panes.length ? panes[i + 1].at : h.length);
    seg.split("pet-card-item").slice(1).forEach((c, k) => {
      const icons = [...c.matchAll(/uploads\/[\d/]+([a-z0-9_\-]+)\.png" height="30"/gi)].map(m => m[1]);
      const img = (c.match(/<img src="([^"]+)"[^>]*class="img-fluid align-self-center pet-image"/) || [])[1] || "";
      const a = c.match(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/);
      if (a) out.push({pane: p.id.replace(/-en$/, ""), k, cls: icons[0], img: img.split("/").pop(), url: a[1], name: clean(a[2])});
    });
  });
  return out;
}
// ── 개별 페이지 ──
const sect = (h, id) => { const i = h.indexOf('id="' + id + '"'); if (i < 0) return ""; const j = h.indexOf('class="content-section', i + 10); return h.slice(i, j < 0 ? h.length : j); };
const pane = (h, id) => { const i = h.indexOf('id="' + id + '"'); if (i < 0) return ""; const e = [h.indexOf('class="tab-pane', i + 10), h.indexOf('class="content-section', i + 10)].filter(x => x > 0).sort((a, b) => a - b)[0]; return h.slice(i, e || h.length); };
const skills = seg => [...seg.matchAll(/<h5 class="">([\s\S]*?)<\/h5>\s*(?:<\/div>\s*)?<p class="mt-2">([\s\S]*?)<\/p>/g)].map(m => ({n: clean(m[1]), d: clean(m[2])}));
// 표 머리(<strong>…</strong>)와 행(<th>이름</th><td>값</td>) — 값은 **찍힌 글자 그대로**
const tables = seg => [...seg.matchAll(/<thead>[\s\S]*?<strong>([\s\S]*?)<\/strong>[\s\S]*?<\/thead>\s*<tbody[^>]*>([\s\S]*?)<\/tbody>/g)]
  .map(m => ({h: clean(m[1]), rows: [...m[2].matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => [clean(x[1]), clean(x[2])])}));
function page(h) {
  h = h.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  const cut = h.indexOf('id="skills"'), top = h.slice(0, cut > 0 ? cut : h.length), sp = sect(h, "special");
  return {stats: statGroups(top), exped: skills(pane(h, "expedition-skills")),
    gearName: clean((sp.match(/<div class="row-3">\s*<h5 class="">([\s\S]*?)<\/h5>/) || [])[1] || ""), gearTables: tables(sp), special: skills(sp)};
}
// 영웅 자체 스탯은 표가 아니라 div 묶음이다(hero-stats-group) — 묶음 제목 → [[이름, 값], …]
const statGroups = h => Object.fromEntries([...h.matchAll(/<div class="hero-stats-group-title">([\s\S]*?)<\/div>([\s\S]*?)(?=<div class="hero-stats-group[ "]|<div class="col-lg-9)/g)]
  .map(m => [clean(m[1]), [...m[2].matchAll(/<span>([\s\S]*?)<\/span>\s*<\/div>\s*<div class="hero-stats-value">([\s\S]*?)<\/div>/g)].map(x => [clean(x[1]), clean(x[2])])]));
const row = (t, name) => { const r = t && t.rows.find(x => x[0].toLowerCase() === name); return r ? r[1] : null; };

const en = cards(await get(SITE + "/heroes/", "index-en.html")), ko = cards(await get(SITE + "/ko/heroes/", "index-ko.html"));
// 영문·국문 짝: 카드 그림 파일명이 한 장에만 맞으면 그것. 그림이 다른 카드(예: 료유키 4.jpg ↔ Ling Xue 凌雪350.jpg)는
// 같은 탭 · 같은 병종에서 아직 짝이 없는 카드를 순서대로 맞춘다. 순서만 믿으면 탭 안 순서가 다를 때 엉뚱하게 붙는다(실제로 그랬다).
const pair = new Map(), used = new Set();
ko.forEach((k, i) => { const c = en.filter(x => x.img === k.img); if (c.length === 1 && !used.has(c[0])) { pair.set(i, c[0]); used.add(c[0]); } });
ko.forEach((k, i) => { if (pair.has(i)) return;
  const rest = en.filter(x => !used.has(x) && x.pane === k.pane && x.cls === k.cls), mine = ko.filter((y, j) => !pair.has(j) && y.pane === k.pane && y.cls === k.cls);
  const e = rest[mine.indexOf(k)]; if (e) { pair.set(i, e); used.add(e); } });
const heroes = [];
for (let i = 0; i < ko.length; i++) {
  const k = ko[i], e = pair.get(i);
  if (!e) throw new Error("영문 짝을 못 찾음: " + k.name);
  // 캐시 파일 이름은 주소에서 딴다 — 목록 순번으로 지으면 짝짓기가 바뀔 때 다른 영웅의 캐시를 읽는다
  const cf = (p, u) => p + "-" + u.replace(/\/+$/, "").split("/").pop().toLowerCase().replace(/[^a-z0-9-]/g, "_") + ".html";
  const pe = page(await get(e.url, cf("en", e.url))), pk = page(await get(k.url, cf("ko", k.url)));
  const ex = pe.stats.Expedition ? {rows: pe.stats.Expedition} : null, ge = pe.gearTables.find(t => /Expedition/i.test(t.h));
  // 전용무기 원정 스킬(위젯)은 special 의 마지막 스킬이다 — 이름 앞에 붙은 레벨 표기를 떼지 않고 그대로 둔다(06 이 정리)
  const ws = pe.special.length ? pe.special[pe.special.length - 1] : null, wk = pk.special.length ? pk.special[pk.special.length - 1] : null;
  heroes.push({pane: k.pane, cls: k.cls, en: e.name, ko: k.name, enUrl: e.url, koUrl: decodeURI(k.url),
    exped: ex ? {attack: row(ex, "attack"), defense: row(ex, "defense")} : null,
    gear: pe.gearName ? {en: pe.gearName, ko: pk.gearName, lethality: row(ge, "lethality"), health: row(ge, "health")} : null,
    skills: pe.exped.map((s, j) => ({en: s.n, ko: (pk.exped[j] || {}).n || "", enText: s.d, koText: (pk.exped[j] || {}).d || ""})),
    widget: ws ? {en: ws.n, ko: wk ? wk.n : "", enText: ws.d, koText: wk ? wk.d : ""} : null});
}
// ── 가이드 「Lineup Guide For Expedition」 의 첫 문단 · 「Server Timeline/Age」 의 세대별 서버 일차 ──
const GUIDE = SITE + "/lineup-guide-for-expedition/", TIMELINE = SITE + "/server-timeline-age/";
const gh = await get(GUIDE, "guide-lineup-for-expedition.html"), gb = gh.slice(gh.indexOf('class="my-post-content"'));
const para = [...gb.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m => clean(m[1])).find(p => /best stats/.test(p));
if (!para) throw new Error("가이드 문단을 못 찾음");
const th = await get(TIMELINE, "server-timeline-age.html");
const days = Object.fromEntries([...th.matchAll(/<summary><strong>\s*Day\s*(\d+)\s*:\s*Gen\s*(\d+)\s*Heroes\s*<\/strong><\/summary>/g)].map(m => [m[2], m[1]]));
if (!days["1"]) throw new Error("서버 타임라인을 못 읽음");
const out = {collected: new Date().toISOString().slice(0, 10), site: SITE,
  note: "whiteoutsurvival.wiki 영웅 목록 탭(rare/epic/generation-N)과 영웅 개별 페이지(영문 Stats·Exclusive Gear 표, 영문·국문 #expedition-skills · #special). 숫자는 찍힌 글자 그대로의 문자열이고, 문장은 태그를 걷고 둥근 따옴표를 곧은 따옴표로 · 공백을 하나로 접었을 뿐이다.",
  guide: {url: GUIDE, text: para}, timeline: {url: TIMELINE, days},
  heroes};
writeFileSync(join(HERE, "heroes.json"), JSON.stringify(out, null, 1) + "\n");
console.log("영웅 " + heroes.length + "명 → tools/sim/wiki/heroes.json");
