/* ── i18n ──────────────────────────────────────────────────────────────
   L(ko,en)  : 인라인 문자열 쌍. 본문 옆에 번역을 두어 누락을 막는다.
   HN(hero)  : 영웅 표시명 (LANG에 따라 kr/en)
   STR       : part1.html의 정적 마크업 대응표
   언어 결정 순서: ?lang= 쿼리 > navigator.language > 기본 ko
------------------------------------------------------------------------ */
var LANG=(function(){
 try{
  var q=new URLSearchParams(location.search).get("lang");
  if(q==="en"||q==="ko")return q;
  var n=(navigator.language||"ko").toLowerCase();
  return n.indexOf("ko")===0?"ko":"en";
 }catch(e){return "ko";}
})();
function L(ko,en){return LANG==="en"?en:ko;}

/* i18nFill(빈표, 만들기) — 언어에 따라 내용이 달라지는 표를 만든다.
   최상위에서 const X={...L()...} 로 두면 로드 시점 언어로 굳는다. ?lang=en 직행은
   멀쩡해도 한국어로 열고 English 를 누른 경로에서 한글이 그대로 남는다.
   그래서 표는 여기에 등록해두고 setLang() 이 다시 채운다.
   객체(배열)는 그대로 두고 내용만 갈아끼우므로 이미 붙잡아둔 참조도 같이 갱신된다. */
var I18N_TABLES=[];
function i18nFill(target,build){
 function apply(){
  var v=build();
  if(Array.isArray(target)){target.length=0;Array.prototype.push.apply(target,v);}
  else{Object.keys(target).forEach(function(k){delete target[k];});Object.assign(target,v);}
 }
 apply(); I18N_TABLES.push(apply); return target;
}
function HN(h){return LANG==="en"?(h.en||h.kr):h.kr;}
var CLSN={infantry:["보병","Infantry"],lancer:["창병","Lancer"],marksman:["궁병","Marksman"]};
function CN(c){return L(CLSN[c][0],CLSN[c][1]);}

var STR={
 title:["WOS 편성 계산기 — 조이너·위젯·칸 진단","WOS Formation Calculator — joiners, widgets, slot saturation"],
 h1:['WOS 편성 계산기 <span class="cap">— 조이너 · 위젯 · 칸 진단</span>',
     'WOS Formation Calculator <span class="cap">— joiners · widgets · slot diagnosis</span>'],
 sub:['리더 3명과 병비를 넣으면 그 편성의 <b>조이너를 두 가지로 안내</b>합니다 — <b>Ton 시트가 적어 둔 조합(기본 4칸 · 대안 · 비고)</b>과 <b>버킷 공식으로 계산한 추천</b>. 아래로 SkillMod 칸 포화 · 위젯 발동 · 병종 전용 스킬 판정이 이어집니다. 영웅 64명(Gen 1~18) 데이터 내장.',
      'Enter three leaders and a troop ratio and you get the joiners for that lineup <b>two ways</b>: <b>the set the Ton sheet lists (four main slots, alternatives, notes)</b> and <b>the pick calculated from the bucket formula</b>. SkillMod slot saturation, widget activation and class-locked skill checks follow below. 64 heroes (Gen 1-18) built in.'],
 // 일반공격(솔로) 모드의 머리 설명 — 솔로 화면에는 「시트」라는 말이 없다(사용자 결정). setMode · applyStatic 이 모드에 맞춰 고른다
 subSolo:['<b>일반공격(솔로 행군)</b> — 조이너 없이 리더 셋만 싸우는 행군입니다. 병비와 서버 세대를 넣으면 고를 수 있는 리더 조합을 <b>원정 스킬 × 영웅·전무 스탯</b>으로 줄 세우고, 리더를 고르면 그 조합의 순위와 스킬 진단을 함께 보여 줍니다.',
   '<b>Solo march</b> — a march with no joiners, just your three leaders. Enter a troop ratio and server generation and every available leader trio is ranked by <b>expedition skills × hero and gear stats</b>; pick leaders to see where that trio ranks and how its skills fare.'],
 mAtk:["⚔️ 공성","⚔️ Rally"], mDef:["🛡️ 수성","🛡️ Garrison"], mSolo:["🏃 일반공격(솔로)","🏃 Solo march"],
 lbSoloBase:["계정 기본 스탯","Account base stats"],
 soloBaseHelp:["프로필 › 군사 개요의 공격력 보너스(전 병종 + 병종별) 합에 가까운 값. 모르면 그대로 두세요.",
   "Closest to your profile's attack bonus (all troops + troop type). Leave as is if unsure."],
 lbSoloFc:["병영 불의 수정 (T10 병사)","Troop camp Fire Crystal (T10 troops)"],
 // {{nx}} 는 applyStatic 이 병사 능력치 표의 행 수(SOLO_FCS)로 채운다
 soloFcHelp:["보병·창병·궁병 병영이 모두 같은 레벨이라고 가정합니다. 병사 능력치는 공식 위키 표에서 읽습니다 — 불의 수정 {{nx}} 이상과 T11 은 병종별 수치가 없어 고를 수 없습니다.",
   "Assumes all three troop camps are at the same level. Soldier stats come from the official wiki's table — Fire Crystal {{nx}}+ and T11 have no per-troop figures there, so they are not offered."],
 // {{sk}} · {{base}} · {{at}} 자리는 applyStatic 이 엔진 상수(SOLO_SKILL · SOLO_BASE_DEF · WIKI_AT)로 채운다 — 숫자를 글자로 박지 않는다
 assumpSolo:["<b>일반공격 가정</b> — 일반공격 모드는 모든 영웅 5성 · 전용무기 Lv.10 · 계정 기본 스탯(기본 {{base}}%) · T10 병사(세 병영이 같은 불의 수정 레벨)를 가정하고, {{sk}} 조이너는 없고 전무의 집결/수성 +% 는 꺼집니다. 영웅·전무 원정 스탯은 공식 위키({{at}} 수집) 값이고, 병사 능력치도 공식 위키 표입니다.",
   "<b>Solo-march assumptions</b> — solo-march mode assumes every hero at 5★ with exclusive gear Lv.10, your account base stats (default {{base}}%) and T10 troops (all three camps at the same Fire Crystal level), and {{sk}} No joiners; the gear's rally/defender % is off. Hero and gear expedition stats are the official wiki's (collected {{at}}), and so are the soldier stats."],
 lbInf:["보병 리더","Infantry leader"], lbLan:["창병 리더","Lancer leader"], lbMar:["궁병 리더","Marksman leader"],
 wTip:["전무 레벨","Exclusive-gear level"],
 lbMine:['내 병비 <span class="cap">(보 / 창 / 궁 — 세 칸 모두 채우세요)</span>',
         'My ratio <span class="cap">(inf / lancer / marksman — fill all three)</span>'],
 lbEnA:["상대 방어 병비 (선택)","Their defense ratio (optional)"],
 lbEnD:["들어오는 랠리 병비 (선택)","Incoming rally ratio (optional)"],
 phInf:["보","inf"], phLan:["창","lan"], phMar:["궁","mar"],
 lbGcap:["서버 최대 세대 (조이너 풀 제한)","Server's highest generation (limits the joiner pool)"],
 lbSkHeavy:["상대 스킬 데미지 많음 (무명·레이나 안내용)","Opponent has heavy skill damage (for the Wu Ming / Reina hints)"],
 assump:['<b>계산 가정</b> — 원정스킬은 전부 Lv.5(4성 이상)로 간주 · 확률·주기 스킬은 <b>기대값</b>으로 환산 · 병종 전용 딜 스킬은 보병 가중치 0.1을 적용한 <b>딜 지분</b>으로 환산(보병은 탱커라 병력 비중 대비 딜이 적음 — 0.1 은 우리가 고른 값) · <b>보병만 버프하는 딜 스킬</b>(플린트 S1 · 아모세 S2·S3 · 헥터 S2 의 보병 몫 · 헤르보르 S3 의 피해량 몫)과 아모세 S1 의 보병 몫은 실전 가치를 잴 자료가 없어 <b>배율에서 제외</b>(같은 스킬의 다른 병종 몫은 그대로 계산) · 일반공격 한정 스킬은 총딜의 50%를 일반공격으로 가정 · 한 스킬이 두 버킷을 채우면(공격+방어 등) 다른 버킷이라 <b>곱함</b> · <b>스킬 데미지</b>(추가피해·추가공격·N% 피해·치명률)와 리더 전용 버킷(보호막·표식 대상·특정 병종 상대·추가 피해·스킬 데미지↑)은 수치 모델이 없어 <b>배율에서 제외</b> · 버킷이 정해지지 않은 병종 한정 스킬은 <b>버킷 없이 따로 곱함</b>(같은 스킬끼리만 합산) · 같은 버킷의 확률형은 <b>효과가 겹치지 않고 발동 확률만 오름</b> · 미아·플로라는 <b>병종마다 50% 판정</b> · 그웬 S1 은 일부 공격에만 걸려 0.5 로 감쇄(근거 없는 값) · 버킷 분류 근거는 Ton 2026-11-10 영상의 원정스킬 버킷표.<br>전무 레벨 0 = 미보유 · 숫자 옆 칸이 전무 레벨입니다. 병비 합이 100이 아니면 자동으로 정규화합니다.',
   '<b>Assumptions</b> — every expedition skill is treated as Lv.5 (4★ or above) · chance-based and periodic skills are converted to <b>expected value</b> · class-locked damage skills are converted to a <b>damage share</b> with infantry weighted 0.1 (infantry tanks, so it contributes less damage than its headcount — 0.1 is our own choice) · <b>infantry-only damage skills</b> (Flint S1, Ahmose S2/S3, the infantry part of Hector S2, the damage part of Hervor S3) and the infantry part of Ahmose’s S1 are <b>not scored</b> because there is no data to value them (other troop types’ parts of the same skill still count) · normal-attack-only skills assume 50% of total damage is normal attacks · a skill that fills two buckets (attack + defense etc.) <b>multiplies</b>, since they are different buckets · <b>skill damage</b> (extra damage, extra attack, N% damage, crit rate) and leader-only buckets (shield, marked target, vs a troop type, extra damage, skill damage up) have no numeric model and are <b>left out of the multiplier</b> · class-locked skills with no confirmed bucket are <b>multiplied on their own, outside any bucket</b> (only the same skill adds to itself) · chance skills in the same bucket <b>do not stack their effect — only the trigger chance rises</b> · Mia and Flora <b>roll 50% per troop type</b> · Gwen’s S1 only hits some attacks and is scaled by 0.5 (an unsourced value) · bucket classification follows the expedition-skill bucket table in Ton’s 2026-11-10 video.<br>Exclusive-gear level 0 = not owned; the box beside each hero is its level. If the ratio does not add to 100 it is normalised automatically.'],
 srcData:['데이터 출처: <a href="https://wosheroes.com/">wosheroes</a> · <a href="https://www.whiteoutsurvival-community.com/">whiteoutsurvival-community</a> · <a href="https://www.whiteoutsurvival.wiki/">whiteoutsurvival.wiki</a> (2026-08-15 수집 · Gen14~17 2026-08-22 보강 · Gen 18 과 원정 스탯 2026-11-17 위키) · 영웅 초상: <a href="https://www.whiteoutsurvival.wiki/">whiteoutsurvival.wiki</a> (© Century Games)',
   'Data: <a href="https://wosheroes.com/">wosheroes</a> · <a href="https://www.whiteoutsurvival-community.com/">whiteoutsurvival-community</a> · <a href="https://www.whiteoutsurvival.wiki/">whiteoutsurvival.wiki</a> (collected 2026-08-15; Gen 14-17 added 2026-08-22; Gen 18 and expedition stats from the wiki, 2026-11-17) · Hero portraits: <a href="https://www.whiteoutsurvival.wiki/">whiteoutsurvival.wiki</a> (© Century Games)'],
 // assumpSolo 의 {{sk}} 자리 — 엔진 상수 SOLO_SKILL 이 비었는지에 따라 하나를 고른다(applyStatic)
 assumpSoloSk:["스킬 데미지(추가 타격 — 여럿이면 서로 더함) · 특정 병종 상대 피해를 계수로 넣습니다(일반공격 모드에만 — 공성·수성 계산은 그대로 뺍니다).","counts skill damage (extra hits, added together) and damage vs a troop type as a coefficient (solo march only — rally and defense still leave them out)."],
 assumpSoloNoSk:["스킬 데미지는 점수에 넣지 않습니다.","leaves skill damage out of the score."],
 srcModel:['계산 모델: <a href="https://blog.astris.kr/posts/f7a87706-3c2f-40c0-b282-d77a311ab4e3">랠리 편성 × 조이너 스킬 × 데미지 공식 통합 해설</a> · 확률/주기 스킬은 기대값으로 환산한 근사치입니다.',
   'Model: <a href="https://blog.astris.kr/posts/adb04f46-d525-46a6-810c-940b72f26c77">Rally Comps × Joiner Skills × the Damage Formula</a> · chance and periodic skills are expected-value approximations.'],
 // 공유 줄(render.js 「공유」 절) — 채팅용 복사 · 편성 링크 복사
 shChat:["💬 채팅용 복사","💬 Copy for chat"],
 ownHelp:["Ton 시트 조이너 명단에 오른 영웅 중 <b>내 계정에 원정 스킬 Lv.5 로 키워 둔</b> 영웅을 눌러 담으세요. 담으면 조이너 안내에 「🎒 보유 영웅으로」 카드가 생깁니다. 이 브라우저에만 저장되고 링크에는 안 들어갑니다.",
  "Tap the heroes from the Ton sheet’s joiner list that <b>your account has at expedition skill Lv.5</b>. Once you pick any, the joiner guide gains a “🎒 With your heroes” card. Saved in this browser only and never put in shared links."],
 ownClear:["모두 해제","Clear all"], shLink:["🔗 링크 복사","🔗 Copy link"],
 shBox:["복사한 글","Copied text"],
 pick:["— 선택 —","— select —"],
 needLeader:["리더를 한 명 이상 선택하세요.","Select at least one leader."]
};
function S(k){return STR[k][LANG==="en"?1:0];}
function applyStatic(){
 document.title=S("title");
 document.documentElement.lang=LANG;
 var set=function(id,html){var el=document.getElementById(id); if(el)el.innerHTML=html;};
 var solo=document.getElementById("mSolo"); solo=!!(solo&&solo.classList.contains("on"));
 set("h1",S("h1")); set("sub",S(solo?"subSolo":"sub"));   // 언어를 바꿔도 지금 모드의 설명을 낸다
 set("mAtk",S("mAtk")); set("mDef",S("mDef")); set("mSolo",S("mSolo"));
 set("lbSoloBase",S("lbSoloBase")); set("soloBaseHelp",S("soloBaseHelp"));
 set("lbSoloFc",S("lbSoloFc")); set("soloFcHelp",S("soloFcHelp").replace("{{nx}}",typeof SOLO_FCS!=="undefined"?SOLO_FCS.length:""));
 set("assumpSolo",S("assumpSolo").replace("{{sk}}",S(typeof SOLO_SKILL!=="undefined"&&SOLO_SKILL.length?"assumpSoloSk":"assumpSoloNoSk"))
   .replace("{{base}}",typeof SOLO_BASE_DEF!=="undefined"?SOLO_BASE_DEF:"").replace("{{at}}",typeof WIKI_AT!=="undefined"?WIKI_AT:""));
 set("lbInf",S("lbInf")); set("lbLan",S("lbLan")); set("lbMar",S("lbMar"));
 set("lbMine",S("lbMine")); set("lbGcap",S("lbGcap")); set("lbSkHeavy",S("lbSkHeavy"));
 set("assump",S("assump")); set("srcData",S("srcData")); set("srcModel",S("srcModel"));
 set("shChat",S("shChat")); set("shLink",S("shLink"));
 var sb=document.getElementById("shareBox"); if(sb)sb.setAttribute&&sb.setAttribute("aria-label",S("shBox"));
 ["wInf","wLan","wMar"].forEach(function(id){var e=document.getElementById(id); if(e)e.title=S("wTip");});
 [["r1","phInf"],["r2","phLan"],["r3","phMar"],["e1","phInf"],["e2","phLan"],["e3","phMar"]]
   .forEach(function(p){var e=document.getElementById(p[0]); if(e)e.placeholder=S(p[1]);});
 var d=document.getElementById("mDef").classList.contains("on");
 document.getElementById("eLab").innerHTML=d?S("lbEnD"):S("lbEnA");
 document.getElementById("lgKo").classList.toggle("on",LANG==="ko");
 document.getElementById("lgEn").classList.toggle("on",LANG==="en");
}
function setLang(l){
 if(l===LANG)return;
 LANG=l;
 try{var u=new URL(location.href); u.searchParams.set("lang",l); history.replaceState(null,"",u);}catch(e){}
 I18N_TABLES.forEach(function(f){f();});   // 굳은 표를 새 언어로 다시 채운다
 applyStatic(); rebuildSelects(); calc();
}
