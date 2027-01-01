"use strict";
// 주유 탭과 작은 창의 몰아 보내기 화면(내 부대가 둘 이상일 때). 셈은 volley.js 가 한다.
// 누르는 동안에는 손이 게임에 있다 — 시작한 뒤로는 시각에 따라 저절로 넘어가고, 부대마다 누를 버튼은 없다
const volleyOn = () => fuel.n > 1;
const volleyPressing = now => { const p = volleyOn() && volleyPlan(fuel, now); return !!p && p.state === "press"; };
const VOLLEY_ROWS = 10;
const volleyBtns = (s, id) => ({ go: btn("vgo", id, "지금 시작", s === "late" ? "go" : ""), undo: v => btn("vundo", String(v.at), "↶ 시작 취소", "s", 'title="시작하지 않은 것으로 하고 다시 셉니다"') });
const nudgeHtml = p => p.state === "none" || p.state === "late" ? "" : p.vol ? volleyBtns("").undo(p.vol) : btn("vpush", "-1", "−1초", "s", 'title="시작을 1초 앞당기기"') + btn("vpush", "1", "+1초", "s", 'title="시작을 1초 늦추기"');

function volleyHero(p, now) {
  const s = p.state, n = (p.vol ? p.vol.u : volleyMys(fuel)).length, main = p.hits[p.m], toMain = (main.land - now) / SVS_MS, say = s === "none" ? null : volleySay(p), B = volleyBtns(s, p.hits[p.chain[0]].runs[0].id);   // 묶음이 바뀌면 버튼이 잠깐 쉬게 번호를 단다
  const moved = fuel.shift ? ` · 시작 ${svsSgn(fuel.shift)}초` : "", my = volleyMys(fuel), same = my.every(x => x === my[0]);
  const head = s === "none" ? "상대 도착까지" : s === "late" ? "시작 시각 지남" : s === "press" ? `${n}부대 · ${fuel.step}초마다` : s === "done" ? `${n}부대 모두 출발` : `첫 출발까지${same ? ` · ${my[0]}초` : ""}${moved}`;
  const who = s === "press" ? `${p.cur}번 출발` : s === "done" ? (toMain > 0 ? "메인까지" : "메인 도착함") : s === "none" ? esc(volleyName(main)) : `${n}부대${s === "late" ? "" : " 연달아"}`;
  const text = s === "press" ? `${p.cur}번!` : s === "late" ? "+" + volleySecs(-p.wait * SVS_MS) : s === "none" || s === "done" ? (toMain > 0 ? svsMs(toMain) : "") : left(p.wait), big = num("vh", text, "n" + (s === "soon" || s === "press" ? "" : " l"));
  const line = s === "none" ? `<span class="warn">아래 「내 행군」을 적으면 출발 시각이 나옵니다</span>` : num("vs", (s === "late" ? "지금이면 " : "") + say.text, say.warn ? "warn" : "");
  const go = s === "late" || s === "press" || (s === "done" ? toMain > 0 : s !== "none" && p.wait <= VOLLEY_NEAR);
  return `<div class="fh ${s === "press" ? "now" : s}"><div class="cd"><div class="who"><span class="sub sm cut">${head}</span><b class="cut">${who}</b></div>${big}${go ? B.go : ""}</div><p class="sm sub cut">${line}</p></div>`;
}
// 타격과 내 부대를 도착 순서로. 같은 순간이면 타격이 먼저
function volleyItems(p, now) {
  return p.hits.map((h, i) => ({ t: h.land, h, i })).filter(x => now < x.t + SVS_KEEP * SVS_MS).concat(p.flow.map(u => ({ t: u.land, u }))).sort((a, b) => a.t - b.t || !!a.u - !!b.u || (a.u ? a.u.no - b.u.no : 0));
}
function volleyList(p, now) {
  // 길면 지난 것 · 먼저 오는 상대 · 메인 뒤의 먼 상대 차례로 줄인다 — 내 부대와 메인과 그 바로 앞 타격은 남긴다
  const all = volleyItems(p, now), hits = all.filter(x => x.h && x.i !== p.m && x.i !== p.m - 1), drop = [...new Set([...all.filter(x => x.t <= now), ...hits.filter(x => x.i < p.m), ...hits.filter(x => x.i > p.m).reverse()])].slice(0, Math.max(0, all.length - VOLLEY_ROWS)), show = all.filter(x => !drop.includes(x)).slice(0, VOLLEY_ROWS), hid = all.length - show.length;
  const till = (k, t) => `<span class="t">${num(k, t > now ? svsMs((t - now) / SVS_MS) : "도착")}</span>`;
  const row = x => {
    if (x.u) { const at = volleyAt(p.hits, x.t), bad = at.same >= 0 || at.after < 0, k = p.vol || !p.units.includes(x.u) ? x.u.no + "_" + x.u.leave : "c" + x.u.no; return `<li><b>${x.u.no}번</b><span class="sm cut ${bad ? "warn" : "sub"}">${num("vp" + k, at.after < 0 && at.same < 0 ? "첫 타격보다 먼저" : volleyPos(p, x.t))}</span>${till("vt" + k, x.t)}</li>`; }
    const who = x.h.runs.find(r => fuelWho(r) === fuel.main) || x.h.runs[x.h.runs.length - 1], m = x.i === p.m, nm = esc(volleyName(x.h));
    return `<li class="en${m ? " main" : ""}"><b class="cut" title="${nm}">${nm}</b>${btn("vmain", fuelWho(who), m ? (p.guess ? "메인(추정)" : "★ 메인") : "메인으로", "xs" + (m ? " warn" : ""), `aria-pressed="${m && !p.guess}" title="${m && !p.guess ? "누르면 지정을 풉니다" : "이 상대를 메인 집결로 정합니다"}"`)}${till("ve" + x.h.runs[0].id, x.t)}</li>`;
  };
  return `<section class="card"><h3>도착 순서${hid ? ` <span class="pill">외 ${hid}</span>` : ""}<span class="grow"></span>${nudgeHtml(p)}${moreBtn()}</h3><ul class="tl">${show.map(row).join("")}</ul></section>`;
}
const moreBtn = () => btn("vmore", "", `⚙ ${fuel.n}부대`, "s", 'title="부대 수 · 누르는 간격 · 부대별 행군"');
function volleyHtml(now) {
  const p = volleyPlan(fuel, now), foes = fuelFoes(st, fuel);
  return fuelGrid(now, foes.length > 3 || p.hits.length > 2 || fuelEdit, 8) + `<section class="card hero">${volleyHero(p, now)}</section>` + (fuelEdit || fuelMore ? "" : volleyList(p, now));
}
// 작은 창의 한 줄 — 「적 가 ▸ 1 ▸ 적 나 ▸ 2 3 ▸ 메인 ▸ 4」
function volleyStrip(p, now) {
  const all = volleyItems(p, now).filter(x => x.t > now || !x.u), out = [];
  for (const x of all) { const w = out[out.length - 1]; if (!x.u) { out.push(x); continue; }
    const no = volleyAt(p.hits, x.t).same >= 0 ? `<u title="타격과 같은 순간">${x.u.no}</u>` : x.u.no; if (w && w.u) w.u.push(no); else out.push({ u: [no] }); }
  const late = out.length > 11 ? out.length - 11 : 0;   // 길면 이미 지난 앞쪽부터 줄인다
  return `<div class="strip">${out.slice(late).map(x => x.u ? `<b class="me">${x.u.join(" ")}</b>` : x.i === p.m ? `<b class="main">메인${p.guess ? "?" : ""}</b>` : `<span class="foeat">${esc(volleyShort(volleyName(x.h), 4))}</span>`).join("<i>▸</i>")}</div>`;
}
function volleyPip(now) {
  const p = volleyPlan(fuel, now), t = fuelTarget(fuel, now);
  return `<div class="row">${btn("fpet", fuel.pets ? "off" : "on", `${fuelPets()} ⇄`, "s" + (fuel.pets ? " at" : ""), 'title="펫 없음 · 있음 바꾸기"')}${nudgeHtml(p)}<span class="grow"></span>${fuelUndo(t, "s")}</div>` +
    volleyHero(p, now) + volleyStrip(p, now) + fuelGrid(now, true, 8);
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
let fuelMore = false, fuelOwn = false;             // 몰아 보내기 설정을 폈나 · 부대별 행군을 폈나
const VOLLEY_DO = {
  vgo: (v, now) => { const x = volleyGo(fuel, now, now); if (x) { sound(); volleyRing(x, now); } },   // 늦게 시작할 때는 소리 장치가 쉬고 있다 — 먼저 깨운다
  vundo: (v, now) => { volleyUndo(fuel, v, now); },
  vpush: v => { fuel.shift += +v; },
  vmain: v => { fuel.main = fuel.main === v ? null : v; },
  vn: v => { fuel.n = +v; fuelFields(); },
  vmore: () => { fuelMore = !fuelMore; },
  vown: () => { fuelOwn = !fuelOwn; fuelFields(); },
};
const OWN = Array.from({ length: FUEL_UNITS }, (_, k) => "fOwn" + (k + 1));
function volleyFields() {
  for (const b of $("fN").children || []) { const on = +b.dataset.v === fuel.n; b.classList.toggle("pri", on); b.setAttribute("aria-pressed", String(on)); }
  const p = fuel.pets ? "on" : "off", many = fuel.n > 1, own = fuel.own.slice(0, fuel.n).filter(o => o[p] != null).length;
  setField("fStep", fuel.step); hide($("fStepBox"), !many); hide($("fOwnOn"), !many); hide($("fOwnRow"), !many || !fuelOwn);
  $("fOwnOn").textContent = "부대별 행군" + (own ? ` ${own}` : "") + (fuelOwn ? " ▴" : " ▾"); $("fOwnOn").classList.toggle("warn", own > 0);
  $("fOwnWhat").textContent = `행군이 다른 부대만 적으세요 (${fuelPets()}일 때 · 비우면 내 행군)`;
  OWN.forEach((id, k) => { setField(id, fuel.own[k][p]); $(id).placeholder = String(fuelMarch(fuel) ?? "–"); hide($(id).parentNode || $(id), k >= fuel.n); });
}
function volleyListen() {
  const save = () => { volleyFields(); saveFuel(); draw(); };
  const on = (id, get, put1, read, bad) => { const go = leave => { const e = $(id), text = e.value.trim(), v = read(text);
      if (v === undefined) { if (leave) { e.value = get() ?? ""; say(bad); } return; }
      if (!text && !leave && v != null) return;    // 간격을 지우고 새로 적는 중
      put1(v); if (leave) e.value = v ?? ""; save(); };
    $(id).addEventListener("input", () => go(false)); $(id).addEventListener("change", () => go(true)); };
  on("fStep", () => fuel.step, v => { fuel.step = v; }, t => t ? fuelStepSec(t) ?? undefined : FUEL_STEP, `${FUEL_STEP_MIN}~${FUEL_STEP_MAX} 사이의 초로 적으세요 (예: 1 · 1.5)`);
  OWN.forEach((id, k) => { const p = () => fuel.pets ? "on" : "off"; on(id, () => fuel.own[k][p()], v => { fuel.own[k][p()] = v; }, t => t ? fuelSec(t, SVS_MARCH_MAX, false) ?? undefined : null, `1~${SVS_MARCH_MAX} 사이의 초로 적으세요`); });
}
// 부대 수 칸은 세지 않을 때는 늘 보이고, 세는 동안에는 자리를 내준다(도착 순서의 ⚙ 로 편다)
function volleyBoxes(now) {
  const n = fuelShown(fuel, now).length, many = volleyOn() && n > 0;
  if (!n) fuelMore = false;
  hide($("fMe2"), many && !fuelMore); hide($("fTroop"), n > 0 && !fuelMore && (many || n > 2)); hide($("fMoreOff"), !(n > 0 && fuelMore)); hide($("fixHow"), many && !fuelMore);
}
