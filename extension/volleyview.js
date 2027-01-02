"use strict";
// 주유 탭과 작은 창의 몰아 보내기 화면(내 부대가 둘 이상일 때). 셈은 volley.js 가 한다.
// 세는 동안 보이는 것은 셋이다 — 첫 출발까지 · 메인 · 메인 전과 뒤의 부대 수. 나머지는 한 번 눌러 펴는 자리에 둔다
// 누르는 동안에는 손이 게임에 있다 — 시작한 뒤로는 시각에 따라 저절로 넘어가고, 부대마다 누를 버튼은 없다
const volleyOn = () => fuel.n > 1;
const volleyPressing = now => { const p = volleyOn() && volleyPlan(fuel, now); return !!p && p.state === "press"; };
const VOLLEY_ROWS = 12;
let fuelFold = null, fuelOwn = false, fuelAsked = false;              // 편 자리 하나 who 메인 바꾸기 · fix 시간 맞추기 · set 설정 · list 도착 순서 / 부대별 행군을 폈나 / 행군을 몰라 설정을 한 번 펴 줬나
// 메인 집결 하나(같은 초에 여럿이면 고른 상대 · 없으면 늦은 쪽)
const volleyMainRun = p => { const a = p.hits[p.m].runs; return a.find(r => fuelWho(r) === fuel.main) || a[a.length - 1]; };

// 머리말 · 큰 숫자 · 요약 · 메인. 작은 창은 띠와 바꾸기 버튼이 없다
function volleyHero(p, now, tiny) {
  const s = p.state, n = (p.vol ? p.vol.u : volleyMys(fuel)).length, main = p.hits[p.m], toMain = (main.land - now) / SVS_MS, till = toMain > 0 ? svsMs(toMain) : "도착함";
  const head = s === "none" ? "메인 도착까지" : s === "late" ? "시작 시각 지남" : s === "press" ? `${n}부대 · 지금 누를 부대` : s === "done" ? `${n}부대 모두 출발 · 메인까지` : `첫 출발까지${fuel.shift ? ` · ${svsSgn(fuel.shift)}초 옮김` : ""}`;
  const big = num("vh", s === "press" ? p.cur + "번" : s === "late" ? "+" + (-p.wait < 60 ? Math.floor(-p.wait) + "초" : svsMs(-p.wait)) : s === "none" || s === "done" ? till : left(p.wait), "vn");
  const say = s === "none" ? null : volleySay(p), line = say ? num("vs", (s === "late" ? "지금이면 " : "") + say.text, "vsum" + (say.bad ? " bad" : "")) : tiny ? fuelNoteHtml() : `<span class="vsum">내 행군 시간을 적으면 나옵니다</span>`;
  const go = s === "late" ? btn("vgo", volleyKey(p), "지금 시작", "go") : "";
  const who = `<div class="row vmain"><b class="tag">메인${volleyGuess(p) ? "(추정)" : ""}</b><b class="cut" title="${esc(volleyName(main))}">${esc(volleyName(main))}</b>${num("vt", s === "done" || s === "none" ? "" : toMain > 0 ? "도착까지 " + till : till, "t sub")}<span class="grow"></span>${!tiny && p.chain.length + main.runs.length > 2 ? btn("vfold", "who", "바꾸기", "xs", `aria-expanded="${fuelFold === "who"}"`) : ""}</div>`;
  return `<div class="vbox ${s}"><div class="row"><span class="sub sm cut grow">${head}</span>${fuelUndo(fuelTarget({ ...fuel, aim: null }, now), "xs")}</div><div class="vbig">${big}${go}</div><p class="cut">${line}</p>${tiny || s === "none" || fuelFold === "list" || fuelFold === "set" ? "" : volleyStrip(p)}${who}</div>`;
}
const volleyKey = p => p.hits[p.chain[0]].runs[0].id;   // 묶음이 바뀌면 버튼이 잠깐 쉬게 번호를 단다
// 메인을 가운데 세운 한 줄 — 「1 2 3 │메인│ 4 5」. 도착이 빠른 순서다
function volleyStrip(p) {
  const h = p.hits[p.m], us = p.units.slice().sort((a, b) => a.land - b.land || a.no - b.no), no = f => us.filter(f).map(u => `<b>${u.no}</b>`).join("");
  return `<div class="strip"><span class="l">${no(u => u.land < h.start)}</span><span class="m">메인${no(u => u.land >= h.start && u.land <= h.land)}</span><span>${no(u => u.land > h.land)}</span></div>`;
}
// 세는 중에 바로 눌러도 되는 것 — 작고 조용하게
function volleyQuick(p) {
  const s = p.state, go = s === "press" || (s === "done" && p.hits[p.m].land > clockNow()) || ((s === "wait" || s === "soon") && p.wait <= VOLLEY_NEAR);
  const nudge = p.vol ? btn("vundo", String(p.vol.at), "↶ 시작 취소", "s", 'title="시작하지 않은 것으로 하고 다시 셉니다"') : s === "wait" || s === "soon" ? btn("vpush", "-1", "−1초", "s", 'title="시작을 1초 앞당기기"') + btn("vpush", "1", "+1초", "s", 'title="시작을 1초 늦추기"') : "";
  return btn("fpet", fuel.pets ? "off" : "on", `${fuelPets()} ⇄`, "s", 'title="펫 없음 · 있음 바꾸기"') + `<span class="row nudge">${nudge}</span>` + (go ? btn("vgo", volleyKey(p), "지금 시작", "s") : "");
}
// 아직 안 건 상대만. 앞 집결은 안 눌러도 되고, 눌러도 메인이 그대로면 시작은 안 바뀐다
function volleyFoes(now, max) {
  const all = fuelFoes(st, fuel).filter(f => !fuelOn(fuel, f.id, now));
  return all.length ? gridHtml({ all, page: fuelPage, turn: "fpage", tap: "ffoe", on: () => null, sub: f => `${f.march}초`, name: f => f.name }, true, max) : "";
}
// 메인 바꾸기 — 지금 묶음의 상대들. 고르면 접힌다
function volleyWho(p, now) {
  const all = p.chain.flatMap(i => p.hits[i].runs).filter(r => now < r.land), at = volleyMainRun(p), chip = r => btn("vmain", fuelWho(r), `<span class="cut">${esc(r.name) || "상대"}</span> ${num("vw" + r.id, svsMs((r.land - now) / SVS_MS))}`, "s un" + (r === at ? " at" : ""), `aria-pressed="${r === at && !p.guess}"`);
  return `<section class="card"><p class="sm sub">메인 집결을 고르세요</p><div class="chips">${all.map(chip).join("")}${p.guess ? "" : btn("vmain", "", "자동(마지막에 오는 상대)", "s")}</div></section>`;
}
// 접어 두는 자세한 목록 — 상대와 내 부대를 도착 순서로. 같은 순간이면 상대가 먼저
function volleyList(p, now) {
  const at = volleyMainRun(p), all = p.hits.flatMap((h, i) => h.runs.map(r => ({ t: r.land, r, i }))).filter(x => now < x.t + SVS_KEEP * SVS_MS).concat(p.flow.map(u => ({ t: u.land, u }))).sort((a, b) => a.t - b.t || !!a.u - !!b.u || (a.u ? a.u.no - b.u.no : 0));
  // 길면 지난 것 · 앞서 보낸 부대 · 지금 부대 차례로 줄인다 — 아직 안 온 상대는 여기서만 맞추고 취소하니 끝까지 남긴다
  const drop = [...new Set([...all.filter(x => x.t <= now), ...all.filter(x => x.u && !p.units.includes(x.u)), ...all.filter(x => x.u).reverse()])].slice(0, Math.max(0, all.length - VOLLEY_ROWS)), show = all.filter(x => !drop.includes(x)).slice(0, VOLLEY_ROWS), hid = all.length - show.length;
  const till = (k, t) => `<span class="t">${num(k, t > now ? svsMs((t - now) / SVS_MS) : "도착")}</span>`;
  const row = x => {
    if (x.u) { const k = p.vol || !p.units.includes(x.u) ? x.u.no + "_" + x.u.leave : "c" + x.u.no; return `<li><b>${x.u.no}번</b><span class="sm cut sub">${num("vp" + k, volleyOff(p, x.t))}</span>${till("vt" + k, x.t)}</li>`; }
    const r = x.r, nm = esc(r.name) || "상대";
    return `<li class="en${r === at ? " main" : ""}"><b class="cut" title="${nm}">${nm}</b>${now < x.t ? btn("vfix", r.id, "맞추기", "xs", `title="${nm} — 남은 시간으로 맞추기"`) + btn("fundo", r.id, "↶", "xs", `title="${nm} 취소" aria-label="${nm} 취소"`) : ""}${till("ve" + r.id, x.t)}</li>`;
  };
  return `<section class="card"><h3>도착 순서${hid ? ` <span class="pill">외 ${hid}</span>` : ""}</h3><ul class="tl">${show.map(row).join("")}</ul></section>`;
}
const moreBtn = () => btn("vmore", "", `⚙ ${fuel.n}부대`, "s", 'title="부대 수 · 누르는 간격 · 부대별 행군"');
function volleyHtml(now) {
  const p = volleyPlan(fuel, now), fold = (k, text, title) => btn("vfold", k, text, "s" + (fuelFold === k ? " at" : ""), `aria-expanded="${fuelFold === k}" title="${title}"`);
  const foes = fuelFold === "list" ? "" : volleyFoes(now, fuelFold === "set" ? 4 : 8);
  return `<section class="card vcard">${volleyHero(p, now)}</section><div class="row calm">${volleyQuick(p)}</div>` +
    `<div class="row calm">${fold("fix", "시간 맞추기", "늦게 눌렀을 때 — 게임에 보이는 남은 시간으로 맞춥니다")}${fold("set", "설정", "내 행군 · 부대 수 · 누르는 간격 · 메인 전 부대 수")}${fold("list", "자세히", "상대와 내 부대의 도착 순서")}</div>` +
    (foes ? `<div class="calm more"><p class="sm mut">다른 집결 — 메인 앞 집결은 안 눌러도 됩니다</p>${foes}</div>` : "") + (fuelFold === "who" ? volleyWho(p, now) : fuelFold === "list" ? volleyList(p, now) : "");   // 바꾸기는 맨 아래 — 고르고 접힐 때 다른 버튼이 그 자리로 오지 않게
}
function volleyPip(now) {
  const p = volleyPlan(fuel, now);
  return volleyHero(p, now, true) + `<div class="calm">${volleyFoes(now, 4)}</div>` + `<div class="row calm">${fuelPipAsk() ? fuelPipField() : ""}${volleyQuick(p)}</div>`;
}
// 1부대로 쓸 때 — 상대가 여럿이면 어느 상대 뒤가 메인 바로 앞인지만 한마디로
function volleyHint(now) {
  const p = volleyPlan(fuel, now);
  if (!p || p.chain.length < 2) return "";
  const i = p.m > p.chain[0] ? p.m - 1 : p.m, nm = volleyName(p.hits[i]);
  return `<span class="sm sub cut" title="${esc(`${volleyName(p.hits[p.m])} — ${p.guess ? "마지막에 와서 메인으로 추정" : "메인"}`)}">한 부대면 ${esc(volleyShort(nm, 8))} 뒤${i < p.m ? "(메인 앞)" : ""}</span>`;
}

// ── 소리 ── 시작하는 순간 나머지 박자까지 한꺼번에 예약한다(0.1초마다 도는 그리기에 맞추면 박자가 흔들린다)
function volleyRing(v, now) { hush(); cue("start"); for (const u of v.u) if (u.leave > v.at && u.leave > now) cue("beat", (u.leave - now) / SVS_MS); }

// ── 누르기 ──
const volleyFold = k => { fuelFold = fuelFold === k ? null : k; fuelEdit = false; fuelPin = null; };
const VOLLEY_DO = {
  vgo: (v, now) => { const x = volleyGo(fuel, now, now); if (x) { sound(); volleyRing(x, now); } },   // 늦게 시작할 때는 소리 장치가 쉬고 있다 — 먼저 깨운다
  vundo: (v, now) => { volleyUndo(fuel, v, now); },
  vpush: v => { fuel.shift += +v; },
  vmain: v => { fuel.main = v || null; fuelFold = null; },
  vn: v => { fuel.n = +v; if (fuel.n > 1 && fuel.pre != null) fuel.pre = fuelPre(fuel); fuelFields(); },
  vpre: v => { fuel.pre = +v; fuelFields(); },
  vmore: () => { fuelFold = fuelFold === "set" ? null : "set"; },   // 한 부대일 때의 ⚙
  vfold: k => { volleyFold(k); if (k === "fix" && fuelFold) { draw(); $("fixLeft").focus(); } },
  vfix: v => { fuelFold = "fix"; fuelPin = v; draw(); $("fixLeft").focus(); },
  vown: () => { fuelOwn = !fuelOwn; fuelFields(); },
};
const OWN = Array.from({ length: FUEL_UNITS }, (_, k) => "fOwn" + (k + 1));
function volleyFields() {
  const p = fuelPet(fuel), many = fuel.n > 1, own = fuel.own.slice(0, fuel.n).filter(o => o[p] != null).length;
  for (const [id, v] of [["fN", fuel.n], ["fPre", fuelPre(fuel)]]) for (const b of $(id).children || []) { const on = +b.dataset.v === v; b.classList.toggle("pri", on); b.setAttribute("aria-pressed", String(on)); if (id === "fPre") hide(b, +b.dataset.v >= fuel.n); }
  $("fPost").textContent = `· 뒤 ${fuel.n - fuelPre(fuel)}`;
  setField("fStep", fuel.step); hide($("fStepBox"), !many); hide($("fPreBox"), !many); hide($("fSlackBox"), many); hide($("fOwnOn"), !many); hide($("fOwnRow"), !many || !fuelOwn);   // 여유는 한 부대일 때만 쓴다
  $("fOwnOn").textContent = "부대별 행군" + (own ? ` ${own}` : "") + (fuelOwn ? " ▴" : " ▾"); $("fOwnOn").classList.toggle("warn", own > 0);
  $("fOwnWhat").textContent = `행군이 다른 부대만 적으세요 (${fuelPets()}일 때 · 비우면 내 행군)`;
  OWN.forEach((id, k) => { setField(id, fuelShow(fuel.own[k][p])); $(id).placeholder = fuelShow(fuelMarch(fuel)) || "–"; hide($(id).parentNode || $(id), k >= fuel.n); });
}
function volleyListen() {
  const save = () => { volleyFields(); saveFuel(); draw(); };
  const on = (id, get, put1, read, bad) => { let was; const go = leave => { const e = $(id), text = e.value.trim(), v = read(text);
      if (was === undefined) was = get();
      if (v === undefined) { put1(was); if (leave) { was = undefined; e.value = fuelShow(get()); say(bad); } save(); return; }   // 「1:05」를 적는 도중의 「1:」 — 앞서 읽은 1초가 남지 않게 적기 전 값으로
      if (!text && !leave && v != null) return;    // 간격을 지우고 새로 적는 중
      put1(v); if (leave) { was = undefined; e.value = fuelShow(v); } save(); };
    $(id).addEventListener("input", () => go(false)); $(id).addEventListener("change", () => go(true)); };
  on("fStep", () => fuel.step, v => { fuel.step = v; }, t => t ? fuelStepSec(t) ?? undefined : FUEL_STEP, `${FUEL_STEP_MIN}~${FUEL_STEP_MAX} 사이의 초로 적으세요 (예: 1 · 1.5)`);
  OWN.forEach((id, k) => { on(id, () => fuel.own[k][fuelPet(fuel)], v => { fuel.own[k][fuelPet(fuel)] = v; }, t => t ? fuelSec(t, SVS_MARCH_MAX, false) ?? undefined : null, `${k + 1}번 부대 — ${FUEL_HOW}로 적으세요`); });
}
// 무엇을 펴 둘까. 몰아 보내기를 세는 동안에는 내 행군 · 설정 · 시간 맞추기가 접힌다 → 시간 맞추는 칸을 보일까
function volleyBoxes(now) {
  const n = fuelShown(fuel, now).length, many = volleyOn() && n > 0;
  if (!n) fuelFold = null;
  const lost = many && !volleyKnown(fuel);
  if (lost && !fuelAsked) { fuelFold = "set"; fuelEdit = false; }   // 행군을 모르게 되면 적는 칸을 한 번 편다. 그 뒤로는 사람이 접고 편다
  fuelAsked = lost;
  if (fuelFold === "who") { const p = volleyPlan(fuel, now); if (!many || p.chain.length + p.hits[p.m].runs.length < 3) fuelFold = null; }   // 고를 상대가 하나만 남았다
  const set = fuelFold === "set";
  hide($("fuelMe"), many && !set); hide($("fTroop"), n > 2 && !many && !set); hide($("fMoreOff"), !(n > 0 && set && !many));
  return many ? fuelFold === "fix" : true;
}
