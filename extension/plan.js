"use strict";
// 플래너 「JSON 내보내기」 글 읽기. 저장은 하지 않는다 — {ok, plan, sum, warn[]} 또는 {ok:false, err, hint}
const PLAN_KEEP = "지금 쓰던 배치는 그대로 있습니다.";
function readPlan(text) {
  const bad = (err, hint) => ({ ok: false, err, hint: (hint || "플래너 ⚙ 탭의 「JSON 내보내기」 글을 처음부터 끝까지 복사하세요.") + " " + PLAN_KEEP });
  const s = String(text == null ? "" : text).replace(/^\uFEFF/, "").trim();
  if (!s) return bad("붙여넣은 글이 없습니다");
  let d;
  try { d = JSON.parse(s); } catch (e) {
    if (s[0] !== "{") return bad(s.endsWith("}") && /"(cities|groups|side|name)"\s*:/.test(s) ? "글의 앞부분이 빠졌습니다" : "플래너에서 내보낸 글이 아닙니다");
    return bad(s.endsWith("}") ? "글의 일부가 깨졌습니다" : "글이 중간에 끊겼습니다");
  }
  if (!d || typeof d !== "object" || Array.isArray(d) || !Array.isArray(d.cities)) return bad("플래너에서 내보낸 글이 아닙니다");
  if (d.v !== undefined && d.v !== 1) return bad("도우미가 모르는 새 형식입니다", "도우미를 새 버전으로 바꾼 뒤 다시 넣으세요.");
  if (!Array.isArray(d.groups)) return bad("예전 형식이라 랠리 조가 없습니다", "플래너 페이지를 새로 고치고 조를 만든 뒤 다시 내보내세요.");
  const st = svsClean(d), foes = svsLeads(st, "en"), ours = svsLeads(st, "us"), groups = st.groups.filter(g => g.ids.length);
  if (!foes.length) return bad("상대 랠리 리더가 없습니다", "플래너에서 상대 도시를 놓고 「랠리 리더」를 켠 뒤 다시 내보내세요.");
  if (!groups.length) return bad("리더가 든 랠리 조가 없습니다", "플래너 배치 탭의 「랠리 조」에 우리 리더를 넣은 뒤 다시 내보내세요.");
  const warn = [], names = a => a.length > 3 ? a.slice(0, 3).join(" · ") + " 외 " + (a.length - 3) : a.join(" · ");
  const lost = d.cities.length - st.cities.length;
  if (lost > 0) warn.push(`도시 ${lost}곳은 자리가 잘못되어 뺐습니다.`);
  const free = foes.filter(c => !groups.some(g => g.id === svsEnemyGroup(st, c.id)));
  if (free.length) warn.push(`${names(free.map(svsNm))} — 이어 둔 조가 없어 누를 때 고릅니다.`);
  return { ok: true, plan: svsPlanOf(st), warn, sum: `상대 ${foes.length} · 우리 ${ours.length} · 조 ${groups.length}` };
}
