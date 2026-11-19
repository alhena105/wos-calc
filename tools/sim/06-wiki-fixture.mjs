// 위키 정답지 만들기 — tools/sim/wiki/heroes.json(위키 수집본) → test/fixtures-wiki.mjs
//   node tools/sim/06-wiki-fixture.mjs           # 쓴다
//   node tools/sim/06-wiki-fixture.mjs --check   # 다시 만들어 저장소의 파일과 바이트가 같은지만 본다(쓰지 않음)
//
// 04-sheet-fixture.mjs 와 같은 성격이다 — 대조가 아니라 **정답지를 만드는** 단계다. 정답지는 data.js 가 아니라 위키에서 뽑는다.
// data.js 는 딱 한 군데만 읽는다: 위키 영문명을 영웅 id 로 잇는 열쇠(영문명을 소문자·영숫자로 접어 맞춘다). 값은 하나도 안 가져온다.
//
// 바로잡는 것(위키 표기 흔들림) — 바꾼 자리는 정답지의 WIKI_FIXES 에 원문과 함께 남긴다:
//   · 앞의 "+" 와 뒤의 "%" 를 뗀다              "+780.62%" → 780.62
//   · 쉼표 뒤가 숫자 두 자리로 끝나면 소수점     "447,50%"  → 447.5   (엘리프 전용무기 HP)
//   · 쉼표 뒤가 숫자 세 자리면 천 단위            "2,301.84%" → 2301.84
// 그 밖의 꼴이 나오면 던진다 — 모르는 표기를 추측으로 읽지 않는다.
import {readFileSync, writeFileSync, existsSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", "..");
const SRC = join(HERE, "wiki", "heroes.json"), OUT = join(ROOT, "test", "fixtures-wiki.mjs");
const W = JSON.parse(readFileSync(SRC, "utf8"));

const sb = {}; vm.createContext(sb);
vm.runInContext(readFileSync(join(ROOT, "src", "data.js"), "utf8") + "\n;globalThis.__H=HEROES.map(h=>({id:h.id,en:h.en}));", sb);
const fold = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const idOf = new Map(sb.__H.map(h => [fold(h.en), h.id]));

const fixes = [];
function num(raw, who, field) {
  if (raw == null) return null;
  let s = String(raw).trim(), v;
  const m = s.match(/^\+?([0-9.,]+)%?$/);
  if (!m) throw new Error(who + " " + field + ": 모르는 표기 " + JSON.stringify(raw));
  let d = m[1];
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(d)) d = d.replace(/,/g, "");        // 천 단위 쉼표
  else if (/^\d+,\d{2}$/.test(d)) d = d.replace(",", ".");                 // 쉼표 소수
  if (!/^\d+(\.\d+)?$/.test(d)) throw new Error(who + " " + field + ": 모르는 표기 " + JSON.stringify(raw));
  v = +d;
  if (String(raw) !== d + "%") fixes.push({en: who, field, raw: String(raw), value: v});
  return v;
}
// 전무 스킬의 대상 부대 — 국문 원문(「수성 부대」·「집결 부대」로 표기가 고르다)에서 읽고 영문으로 확인한다.
// 영문은 표기가 흔들린다(Defense Troops' · DefenderTroops' · City's Defenders · rallies his troops · rallied troops) — 둘이 엇갈리면 던진다.
function widgetSide(w, who) {
  const ko = /수성 ?부대|방어 부대/.test(w.koText) ? "defender" : /집결 부대|랠리 부대|집결에/.test(w.koText) ? "rally" : null;
  const d = /defen(?:der|ders|ding|se troops)|city defense/i.test(w.enText), r = /\brall(?:y|ying|ied|ies)\b/i.test(w.enText);
  const en = d && !r ? "defender" : r && !d ? "rally" : null;
  const side = ko || en;
  if (!side || (ko && en && ko !== en)) throw new Error(who + " 전무 side 판정 불가: en=" + en + " ko=" + ko);
  return side;
}
// 전무 스킬의 스탯 — 마지막 "15%" 바로 앞에 나오는 스탯 낱말(영문 "Defense Troops' Attack by 15%" 의 Defense 는 부대 이름이다).
// 영문은 "15% increased Health" 처럼 뒤에 오기도 해서 그 꼴을 먼저 본다. 국문은 영문 원문이 앞에 붙은 페이지가 있어(애슐린) 마지막 "15%" 를 쓴다.
// 영문과 국문을 각각 읽어 둘이 같아야 한다. 영문 오타 "Deffense"(노라 True Grit)와 국문 "치명타"(도미닉 — 파괴력)도 받는다.
const EN_W = [["Lethality", /\blethality\b/gi], ["Attack", /\battack\b/gi], ["Defense", /\bdef+en[cs]e\b/gi], ["Health", /\b(?:health|hp)\b/gi]];
const KO_W = [["Lethality", /파괴력|치명타/g], ["Attack", /공격력/g], ["Defense", /방어력/g], ["Health", /HP|체력|생명력/g]];
function lastBefore(text, words) {
  const ends = [...text.matchAll(/15\s*%/g)]; if (!ends.length) return null;
  const head = text.slice(0, ends[ends.length - 1].index);
  let best = null, at = -1;
  for (const [k, re] of words) for (const m of head.matchAll(re)) if (m.index > at) { at = m.index; best = k; }
  return best;
}
function widgetStat(w, who) {
  const after = w.enText.match(/15\s*%\s+increased\s+(\w+)/i);
  const en = after ? (EN_W.find(([, re]) => new RegExp(re.source, "i").test(after[1])) || [null])[0] : lastBefore(w.enText, EN_W);
  const ko = lastBefore(w.koText, KO_W);
  if (!en || !ko || ko !== en) throw new Error(who + " 전무 stat 판정 불가: en=" + en + " ko=" + ko);
  return en;
}
const trimLv = s => String(s || "").replace(/\s*\(?Lv\.?\s*\d+\)?\s*$/i, "").trim();

const heroes = W.heroes.map(h => {
  const rar = h.pane === "rare" ? "rare" : h.pane === "epic" ? "epic" : "leg";
  const gen = rar === "rare" ? null : rar === "epic" ? 0 : +h.pane.replace("generation-", "");
  if (rar === "leg" && !(gen >= 1)) throw new Error(h.en + ": 세대 탭을 못 읽음 " + h.pane);
  const id = idOf.get(fold(h.en)) || null;
  if (!id && rar !== "rare") throw new Error(h.en + ": data.js 에 같은 영문명의 영웅이 없다");
  const atk = num(h.exped && h.exped.attack, h.en, "atk"), def = num(h.exped && h.exped.defense, h.en, "def");
  const g = h.gear ? {en: trimLv(h.gear.en), ko: h.gear.ko, leth: num(h.gear.lethality, h.en, "gear.leth"), hp: num(h.gear.health, h.en, "gear.hp")} : null;
  const w = h.widget ? {en: trimLv(h.widget.en), ko: trimLv(h.widget.ko), side: widgetSide(h.widget, h.en), stat: widgetStat(h.widget, h.en),
    enText: h.widget.enText, koText: h.widget.koText} : null;
  return {id, en: h.en, ko: h.ko, gen, cls: h.cls, rar, atk, def, gear: g,
    // 스킬 이름 끝의 레벨 표기(엘리프 페이지만 "Shackling Veil Lv.5" 꼴)는 전무 이름처럼 뗀다 — 이름 대조가 레벨 글자로 어긋나지 않게
    skills: h.skills.map(s => ({en: trimLv(s.en), ko: trimLv(s.ko), enText: s.enText, koText: s.koText})), widget: w, url: h.enUrl};
});

const days = Object.fromEntries(Object.entries(W.timeline.days).map(([g, d]) => [+g, +d]));
const J = v => JSON.stringify(v);
const lines = [
  "// 자동 생성 — `node tools/sim/06-wiki-fixture.mjs` 가 tools/sim/wiki/heroes.json(위키 수집본)에서 만든다. **손으로 고치지 말 것.**",
  "// 출처: " + W.site + " (영웅 목록 · 영웅 개별 페이지 · 「Lineup Guide For Expedition」 · 「Server Timeline/Age」) — 공개 자료다.",
  "// 숫자는 위키 표기를 바로잡아 수로 옮겼고(바꾼 자리는 WIKI_FIXES), 문장은 위키 글자 그대로다.",
  "// 이 파일은 정답지다 — unit.mjs 가 data.js 의 WIKI_GEN · WIKI_GEN_EX · SOLO_NOTE · SOLO_WQ · WIKI_DAY 와 영웅 명단을 이것과 대조하고,",
  "// tools/sim/05-solo.mjs 가 스탯을 data.js 가 아니라 여기서 읽어 솔로 순위를 따로 잰다.",
  "export const WIKI_COLLECTED = " + J(W.collected) + ";",
  "export const WIKI_SITE = " + J(W.site) + ";",
  "export const WIKI_GUIDE = " + J(W.guide) + ";",
  "export const WIKI_DAYS = " + J(days) + ";",
  "export const WIKI_FIXES = [", ...fixes.map(f => " " + J(f) + ","), "];",
  "export const WIKI_HEROES = [", ...heroes.map(h => " " + J(h) + ","), "];", ""];
const text = lines.join("\n");
if (process.argv.includes("--check")) {
  const same = existsSync(OUT) && readFileSync(OUT, "utf8") === text;
  console.log(same ? "정답지 그대로 — 다시 만들어도 바이트가 같다" : "정답지가 다르다 — 다시 만들 것");
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, text);
console.log("영웅 " + heroes.length + "명 (레어 " + heroes.filter(h => h.rar === "rare").length + ") · 표기 바로잡기 " + fixes.length + "건 → test/fixtures-wiki.mjs (" + text.length + "자)");
