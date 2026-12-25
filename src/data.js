// WOS 편성 계산기 — 영웅 데이터베이스
// 출처: wosheroes.com / whiteoutsurvival-community.com / whiteoutsurvival.wiki (2026-08-15 수집)
// pc:<확률> — 그 확률이 **병종마다 독립으로** 굴러가는 스킬. v 는 1병종 기준값이고,
//   엔진이 편성 병종 수 n 으로 (1−(1−pc)^n)/pc 를 곱해 기대값을 다시 낸다.
//   근거: 원문 "Grants all troops' attack a 50% chance of cursing the target" +
//   볼트 「랠리 조이너 선정 규칙·개리슨 운영 (Ton)」 §6 — 3병종이면 87.5% 발동, 기대값 43.75%.
// bk:"A"|"D" — slot:"X" 전용. 병종 한정이지만 원문이 "Damage Dealt / Damage Taken" 스탯을
//   올리는(내리는) 스킬이라는 표시다. 이런 스킬은 일반 칸과 같은 스탯이므로 칸을 우회하면 안 되고,
//   병종 딜 지분(dmg) 또는 병력 지분(sur)으로 환산해 그 칸에 합산한다. 근거는 wosheroes 원문이고,
//   "extra damage / 추가피해" 처럼 타격에 붙는 것은 다른 기전이라 bk 를 달지 않는다.
// stack:1 — 시트가 **한 행에 같은 칸을 두 번 이상 적은** 영웅. 지금 둘이다 — 노라(11행) · 패트릭(2행).
//   ⚠️ 이 목록을 기억으로 적지 말 것. `SHEET_COMPS` 에서 기계적으로 세서 맞춰야 한다 —
//   실제로 2026-09-13 까지 "노라 하나뿐"이라고 적어 두었는데 Gen 1 두 행의 패트릭을 놓치고 있었다.
//   `unit.mjs` 가 **stack 이 붙은 영웅 집합 == 시트가 겹쳐 쓴 영웅 집합** 을 검사한다.
//   근거 — 노라: 볼트 「랠리 참여자 영웅 가이드」 257행 "스택 시에도 효율이 좋은 특수 케이스".
//   패트릭: Gen 1 은 풀이 얇아서 **2장째 패트릭(×1.185)이 20% 계열(세르게이·바히티 ×1.167)보다 낫다.**
//   우리 순위표에서도 그렇게 나온다(사용자가 짚어준 이유이고, 숫자로 확인됐다).
//   ⚠️ 단 **고를 수 있게만** 해 주는 플래그지 "쌀라"는 지시가 아니다. 둘째 장은 같은 칸에
//   합연산으로 들어가 자기끼리 포화한다 — 순수 계산은 더 나을 때만 집는다.
// slot:"SKILL" — 스킬 데미지. **배율에 넣지 않는다** (2026-11-10, Ton 영상 버킷표 · 사용자 결정 "전 세대 일관 적용").
//   예전 slot:"AH"(추가피해·추가공격·N% 피해 — 칸 없이 따로 곱함)와 병종 한정 추가피해 X 를 전부 여기로 옮겼다.
//   Ton 표가 Gen 1~9 를 SKILL 로 분류했고, 표에 없는 Gen 10+ 는 **같은 원문 문구**(extra damage · extra attack ·
//   N% damage · joint strike · crit rate)를 같은 쪽으로 보냈다. 스킬 데미지가 SkillMod 버킷과 어떻게 곱해지는지
//   수치 모델이 없어서 "따로 곱한다"는 것도 가정이었다 — 이제는 진단 패널에만 칩으로 띄운다.
// 리더 전용 버킷(조이너 S1 로는 못 가져오는 것 · 수치 모델 없음 → 배율 제외, 칩으로만 표시):
//   SKILLUP=스킬 데미지↑(무명 S3) · VSTROOP=특정 적 병종 상대 피해↑(브레들리 S2 · 가로얼 S2 · 엘리노어 S3)
//   TARGET=표식 대상 피해↑(레니 S2·S3) · EXTRA=추가 피해(레니 S1 · 고든 S1) · SHIELD=보호막(가토 S2 · 엘리프 S3)
// v:null — Ton 표가 버킷은 적었는데 data 에 수치가 없는 효과. **값을 지어내지 않는다** → 배율 제외 + "수치 미확인".
//   무명 S1 · 헤르보르 S2 · 시걸 S3(일반공격 받피 −25% / 스킬 받피 −30%)도 버킷이 미확정이라 v:null 이다.
//   조이너로서 레니·무명은 수치 대신 규칙 레이어(engine.js joinerRules)가 안내한다.
// unsure:1 — Ton 표에서도 "?" 로 적힌 자리. 값은 그대로 배율에 들어가고 화면에 플래그만 단다.
// off:1 — 값은 적혀 있지만 **실전 가치를 잴 자료가 없어 배율에 넣지 않는 몫** (2026-11-13 사용자 결정 둘).
//   화면에는 숨기지 않고 "배율에서 뺀 몫" 으로 적는다. v:null 과 다르다 — 수치는 있다. 지금 여섯 몫이고 규칙은 둘이다:
//   ① **보병 전용 딜 몫 전부** (slot:"X" · k:"dmg" · tgt:"infantry") — 플린트 S1 · 아모세 S2 · 아모세 S3 · 헥터 S2 의 보병 몫 · 헤르보르 S3 의 피해량 몫.
//      (헤르보르는 손으로 꼽을 때 빠뜨렸고 아래 검사가 잡았다 — 이 명단을 기억으로 적지 말 것.)
//      사용자: "보병만 버프하는 스킬이라 효율이 좋을 수가 없다." 처음에는 보병 딜 가중(DW.infantry)만 0.3 → 0.1 로 낮췄는데,
//      그러면 시트 편성(보병 ≤60%)에서는 빠져도 보병 72% 부터 플린트가 20% 계열을 다시 넘고 90% 에서는 Top 1 이 플린트 3장이었다.
//      가중을 더 낮춰도 경계만 밀린다(0.05 → 84%). 시트는 보병 60% 를 넘는 병비를 한 줄도 안 적어 그 위로는 잴 자료가 없다 → 뺐다.
//      규칙이 기계적이라 unit.mjs 가 "X·dmg·infantry 몫은 전부 off" 를 검사한다 — 새 영웅에 같은 꼴이 생기면 그 검사가 먼저 알려 준다.
//      (bk:"A" 는 그대로 둔다 — 원문이 Damage Dealt 스탯이라는 분류는 여전히 참이고, off 는 "점수에 안 넣는다" 는 별개 표시다.)
//   ② 아모세 Viper Formation 의 보병 몫(k:"sur") — 그 영웅 주석 참고.
//   ⚠️ 같은 스킬의 나머지 몫은 그대로 계산한다(헥터 S2 의 궁병 몫 · 헤르보르 S3 의 받피 몫 · 아모세 S1 의 창·궁 몫).
//   ⚠️ 보병 전용 **생존** 몫으로 넓히지 않았다 — 가토·기젤라(보병 방어 +30%)는 시트 등재 조이너라 0 이면 오히려 시트와 어긋난다.
//   새로 달 때는 근거(왜 값을 못 믿는가)를 여기나 그 영웅 주석에 적을 것.
// partial:1 — 그웬 S1. "일부 공격에만 걸린다"(Ton) → engine.js 의 GWEN_EFF(0.5) 로 감쇄. 0.5 는 근거 없는 값이다(사용자 결정).
// 제시·제셀·제로니모(S1)·린(S1) 은 slot:"E"(파괴력) 다 — wosheroes 원문은 "damage dealt" 지만
//   실험으로 나눈 집결원 스킬 분류표(2026-10-17 사용자 제공)가 넷을 블랑쉬·알론소와 같은 LETHALITY UP 에,
//   소냐·도미닉을 따로 DAMAGE DEALT UP 에 둔다. 시트 Rally Joiners 범례 "Blanchette type of skills
//   (lethality) is also additive" 와도 맞는다. 2026-11-10 Ton 버킷표가 같은 분류를 다시 확인했고,
//   나탈리아 S3 · 몰리 S3("all troops damage +25%")도 같은 표에서 파괴력이라 E 로 옮겼다.
//   같은 표가 가토·기젤라(병종 한정 방어력)를 DEFENSE UP 에 넣어 bk:"DEF" 를 붙였다(bk 규칙 그대로).
//   표의 룸 보겐(적 파괴력↓)·그레고리 방어 10%* 는 원문과 달라 따르지 않았다.
// slot 코드 — 공격 버킷: A=피해량↑ An=일반공격피해↑ B=공격력↑ E=파괴력↑ F=적방어↓ G=적받는피해↑
//            방어 버킷: C=체력↑ D=받는피해↓ DEF=방어력↑ H=적공격↓ I=적파괴력↓ J=적피해량↓ DODGE=회피
//            배율 제외: SKILL SKILLUP VSTROOP TARGET EXTRA SHIELD · X=병종한정/주기형 · ECO=비전투
// s:1 = Ton 시트의 **조이너 명단**에 오른 영웅 (19명). 리더로만 나오는 영웅은 붙이지 않는다 —
//       이 플래그를 쓰는 곳이 ⑤ 의 "시트 등재 영웅만" 조이너 추천 하나뿐이기 때문이다.
//       2026-09-01 갱신(시트 Gen 10+ 탭 신설): 범례의 "Sergey = Bahiti, Lumak Bokan" 과
//       Gen 1 행 대체 조이너 Ling Xue 를 반영해 룸 보겐·료유키를 넣고,
//       시트에 리더로만 나오는 몰리·알론소·그렉을 뺐다. 조이너 명단 자체는 Gen 8 이하 그대로다.
const HEROES = [
// ── Epic (원정스킬 2개, 전용무기 없음) ──
{id:"jessie",s:1,kr:"제시",en:"Jessie",cls:"lancer",gen:0,rar:"epic",
 exp:[{n:"Stand of Arms",slot:"E",v:.25,t:"전 부대 피해량 +25% (실험 분류: 파괴력 칸)",te:"all troops damage +25% (tested: lethality slot)"},
      {n:"Bulwarks",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"}],w:null},
{id:"jasser",s:1,kr:"제셀",en:"Jasser",cls:"marksman",gen:0,rar:"epic",
 exp:[{n:"Tactical Genius",slot:"E",v:.25,t:"전 부대 피해량 +25% (실험 분류: 파괴력 칸)",te:"all troops damage +25% (tested: lethality slot)"},
      {n:"Enlightened Warfare",slot:"ECO",v:0,t:"연구 속도 +15%",te:"research speed +15%"}],w:null},
{id:"seoyoon",s:1,kr:"서윤",en:"Seo-yoon",cls:"marksman",gen:0,rar:"epic",
 exp:[{n:"Rallying Beat",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Soothing Dance",slot:"ECO",v:0,t:"의무실 치료 속도 +50%",te:"infirmary healing speed +50%"}],w:null},
{id:"patrick",s:1,stack:1,kr:"패트릭",en:"Patrick",cls:"lancer",gen:0,rar:"epic",
 exp:[{n:"Super Nutrients",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"},
      {n:"Caloric Booster",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"}],w:null},
{id:"sergey",s:1,kr:"세르게이",en:"Sergey",cls:"infantry",gen:0,rar:"epic",
 exp:[{n:"Defenders' Edge",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"},
      {n:"Weaken",slot:"H",v:.20,t:"적 전 부대 공격력 −20%",te:"all enemy troops attack −20%"}],w:null},
{id:"bahiti",s:1,kr:"바히티",en:"Bahiti",cls:"marksman",gen:0,rar:"epic",
 exp:[{n:"Sixth Sense",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"},
      {n:"Fluorescence",slot:"SKILL",v:.25,p:"50%",pe:"50% chance",t:"50% 확률 피해량 +50%",te:"50% chance: damage +50%"}],w:null},
{id:"lumak",s:1,kr:"룸 보겐",en:"Lumak Bokan",cls:"lancer",gen:0,rar:"epic",
 exp:[{n:"Tactical Deception",slot:"I",v:.20,t:"적 전 부대 피해량 −20% (Ton 버킷표 두 장 모두 적 파괴력↓ 칸)",te:"all enemy troops damage −20% (both Ton bucket tables: enemy lethality down)"},
      {n:"Emerald Warrior",slot:"ECO",v:0,t:"사냥 행군 속도 +100%",te:"hunting march speed +100%"}],w:null},
{id:"gina",kr:"지나",en:"Gina",cls:"marksman",gen:0,rar:"epic",
 exp:[{n:"Endurance Training",slot:"ECO",v:0,t:"체력 소모 −20%",te:"stamina cost −20%"},
      {n:"Quick Paced",slot:"ECO",v:0,t:"사냥 행군 속도 +100%",te:"hunting march speed +100%"}],w:null},
{id:"lingxue",s:1,kr:"료유키",en:"Ling Xue",cls:"lancer",gen:0,rar:"epic",
 exp:[{n:"Fearsome Aura",slot:"H",v:.20,t:"적 전 부대 공격력 −20%",te:"all enemy troops attack −20%"},
      {n:"Total Control",slot:"ECO",v:0,t:"훈련 속도 +20%",te:"training speed +20%"}],w:null},
// ── Gen 1 ──
{id:"jeronimo",s:1,kr:"제로니모",en:"Jeronimo",cls:"infantry",gen:1,rar:"leg",
 exp:[{n:"Battle Manifesto",slot:"E",v:.25,t:"전 부대 피해량 +25% (실험 분류: 파괴력 칸)",te:"all troops damage +25% (tested: lethality slot)"},
      {n:"Swordmentor",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Expert Swordsmanship",slot:"A",v:.15,p:"4턴중 2턴",pe:"2 turns out of 4",t:"4턴마다 2턴 피해량 +30% (시간평균 15%)",te:"2 turns out of every 4: damage +30% (time-averaged 15%)"}],
 w:{side:"rally",stat:"Attack",name:"Discernment"}},
{id:"natalia",kr:"나탈리아",en:"Natalia",cls:"infantry",gen:1,rar:"leg",
 exp:[{n:"Feral Protection",slot:"D",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 받는 피해 −50%",te:"40% chance: damage taken −50%"},
      {n:"Queen of the Wild",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Call of the Wild",slot:"E",v:.25,t:"전 부대 피해량 +25% (Ton 버킷표: 파괴력 칸)",te:"all troops damage +25% (Ton bucket table: lethality)"}],
 w:{side:"rally",stat:"Lethality",name:"Invincibles"}},
{id:"molly",kr:"몰리",en:"Molly",cls:"lancer",gen:1,rar:"leg",
 exp:[{n:"Snow's Grace",slot:"D",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 받는 피해 −50%",te:"40% chance: damage taken −50%"},
      {n:"Ice Dominion",slot:"SKILL",v:.25,p:"50%",pe:"50% chance",t:"50% 확률 피해량 +50%",te:"50% chance: damage +50%"},
      {n:"Youthful Rage",slot:"E",v:.25,t:"전 부대 피해량 +25% (Ton 버킷표: 파괴력 칸)",te:"all troops damage +25% (Ton bucket table: lethality)"}],
 w:{side:"defender",stat:"Lethality",name:"Snowy Blessing"}},
{id:"zinman",s:1,kr:"진먼",en:"Zinman",cls:"marksman",gen:1,rar:"leg",
 exp:[{n:"Implacable",slot:"DEF",v:.10,t:"방어력 +10% / 체력 +10%",te:"defense +10% / health +10%",also:{slot:"C",v:.10}},
      {n:"Bastionist",slot:"ECO",v:0,t:"자원 소모 −15% / 건설 속도 +15%",te:"resource cost −15% / construction speed +15%"},
      {n:"Positional Battler",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"}],
 w:{side:"defender",stat:"Attack",name:"Defend to Attack"}},
// ── Gen 2 ──
{id:"flint",kr:"플린트",en:"Flint",cls:"infantry",gen:2,rar:"leg",
 // Pyromaniac — 보병 전용 딜 몫이라 배율 제외(off:1 · 2026-11-13 사용자 결정 · 머리말 off 항목 ①). 조이너 플린트는 어떤 병비에서도 ×1.000 이다.
 exp:[{n:"Pyromaniac",slot:"X",k:"dmg",v:1.0,tgt:"infantry",bk:"A",off:1,t:"보병 피해량 +100%",te:"infantry damage +100%"},
      {n:"Burning Resolve",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Immolation",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"}],
 w:{side:"defender",stat:"Attack",name:"Dragonbreath"}},
{id:"philly",s:1,kr:"필리",en:"Philly",cls:"lancer",gen:2,rar:"leg",
 exp:[{n:"Vigor Tactics",slot:"B",v:.15,t:"공격력 +15% / 방어력 +10%",te:"attack +15% / defense +10%",also:{slot:"DEF",v:.10}},
      // 2026-09-14 정정: "25% chance of dealing 200% damage" — 그 공격이 200% 가 되는 것이라 증분은 +100% → .25×1.00 = .25.
      // 레이나 Shadow Blade 는 "extra attack" 이라 별도 타격이므로 .50 그대로다.
      {n:"Dosage Boost",slot:"SKILL",v:.25,p:"25%",pe:"25% chance",t:"25% 확률 200% 피해",te:"25% chance: 200% damage"},
      {n:"Energizing Shot",slot:"D",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 받는 피해 −50%",te:"40% chance: damage taken −50%"}],
 w:{side:"defender",stat:"Health",name:"First Aid Training"}},
{id:"alonso",kr:"알론소",en:"Alonso",cls:"marksman",gen:2,rar:"leg",
 exp:[{n:"Onslaught",slot:"E",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 파괴력 +50%",te:"40% chance: lethality +50%"},
      {n:"Iron Strength",slot:"J",v:.10,p:"20%",pe:"20% chance",t:"20% 확률 적 피해량 −50%",te:"20% chance: enemy damage −50%"},
      {n:"Poison Harpoon",slot:"SKILL",v:.25,p:"50%",pe:"50% chance",t:"50% 확률 추가피해 +50%",te:"50% chance: +50% extra damage"}],
 w:{side:"rally",stat:"Lethality",name:"Harpoon Enhancement"}},
// ── Gen 3 ──
{id:"logan",kr:"로건",en:"Logan",cls:"infantry",gen:3,rar:"leg",
 exp:[{n:"Lion's Might",slot:"H",v:.20,t:"적 전 부대 공격력 −20%",te:"all enemy troops attack −20%"},
      {n:"Lion Intimidation",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"},
      {n:"Leader Inspiration",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"}],
 w:{side:"defender",stat:"Defense",name:"Strong Protection"}},
{id:"mia",s:1,kr:"미야",en:"Mia",cls:"lancer",gen:3,rar:"leg",
 exp:[{n:"Bad Luck Streak",slot:"G",v:.25,p:"50%",pe:"50% chance",pc:.5,t:"병종마다 50% 확률 적 받는 피해 +50%",te:"each troop type: 50% chance, enemy damage taken +50%"},
      // 2026-11-10: Ton 버킷표가 스킬 데미지(SKILL)로 분류 → 배율 제외. (09-14 에 원문 "Attack" 을 근거로 A→B 로 옮겼던 것을 다시 뒤집었다.
      // 형제 문장 몰리 Ice Dominion · 바히티 Fluorescence 도 같은 표에서 SKILL 이다.)
      {n:"Lucky Charm",slot:"SKILL",v:.25,p:"50%",pe:"50% chance",t:"50% 확률 공격력 +50%",te:"50% chance: attack +50%"},
      {n:"Ritual Deciphering",slot:"D",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 받는 피해 −50%",te:"40% chance: damage taken −50%"}],
 w:{side:"rally",stat:"Attack",name:"Rally of Fate"}},
{id:"greg",kr:"그렉",en:"Greg",cls:"marksman",gen:3,rar:"leg",
 exp:[{n:"Sword of Justice",slot:"A",v:.08,p:"20%",pe:"20% chance",t:"20% 확률 피해량 +40%(3턴)",te:"20% chance: damage +40% (3 turns)"},
      {n:"Deterrence of Law",slot:"J",v:.10,p:"20%",pe:"20% chance",t:"20% 확률 적 피해량 −50%",te:"20% chance: enemy damage −50%"},
      {n:"Law and Order",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"}],
 w:{side:"rally",stat:"Health",name:"Trumpet of Justice"}},
// ── Gen 4 ──
{id:"ahmose",kr:"아모세",en:"Ahmose",cls:"infantry",gen:4,rar:"leg",
 exp:[// 2026-09-14 정정: 창·궁 30% 몫(.30×2/4 = .15)이 빠져 있었다 — 헥터 Rampant 와 같은 "두 병종 다른 값" 구조라 also 로 단다.
      // 보병이 4회마다 공격을 쉬는 비용은 모델에 자리가 없어 못 싣는다(예전과 같다).
      // 원문이 문자 그대로 "reducing damage taken" 이라 bk:"D" 다(노라·에디스와 같은 규칙). 예전엔 빠져 있었다.
      // ⚠️ "보병이 4회마다 공격을 쉰다"는 비용은 여전히 안 실린다 → 아모세는 과대평가 쪽이고, 시트 미등재라 #rec 에는 안 들지만
      // #recAll(이론) 에는 든다(2026-09-14 실측: bk 없이 39행 · bk 넣고 16행 · also 없던 예전 2행).
      // 2026-11-13 (사용자 결정): 보병 −70% 몫(.35)은 **배율에서 뺀다**(off:1). 병력 비중으로 환산하면 이 몫만으로 +17~21% 라
      // 아모세가 ×1.25~1.27 로 25% 조이너와 나란히 섰고, 「계산 추천 — 전체 영웅」에 13/60 행 올라왔다. 사용자: "보병만 버프하는 스킬이라
      // 효율이 좋을 수가 없다." 시트도 아모세를 조이너로 적은 적이 없다. 보병 전용 생존 버프의 실전 가치도, 같이 붙는 대가
      // (원문 "pauses the attack once every four times" — 2026-11-13 wosheroes 재확인)도 잴 자료가 없어 **값을 고쳐 넣지 않고 뺐다.**
      // ⚠️ "대가를 못 실어서 뺐다" 가 근거의 전부가 아니다. 그 대가를 어림하면 — 보병 공격 4회 중 1회 = 보병 딜의 25% → 총딜의 0.25 × 보병 딜 지분 —
      // 시트의 보병 최대 병비 60/40 에서 3.3%(48/4/48 에서 2.1%)이고, 같은 병비에서 뺀 몫은 +21%(+16.8%)다. 대가만으로는 이 몫이 안 지워진다.
      // (어림이다 — "공격을 쉰다" 가 딜을 정확히 1/4 깎는다는 실측은 없다. unit.mjs 「보병 전용 몫」 절이 이 산수를 다시 센다.)
      // 창·궁 −30% 몫(.15)은 그대로 계산한다 → 본체를 그쪽으로 두고 보병 몫을 also 로 돌렸다(조이너 판정 라벨도 창·궁 비중을 본다).
      {n:"Viper Formation",slot:"X",k:"sur",v:.15,tgt:"mar+lan",bk:"D",also:{slot:"X",k:"sur",v:.35,tgt:"infantry",bk:"D",off:1},t:"보병이 4회마다 공격을 쉬고, 2턴 보병 받피 −70% · 창·궁 −30%",te:"infantry pause their attack once every four times; for 2 turns infantry damage taken −70%, lancer/marksman −30%"},
      // S2 · S3 도 보병 전용 딜 몫이라 배율 제외(off:1 · 머리말 off 항목 ①) — 플린트 S1 과 같은 잣대다. S3 의 "대상 받피 +25%" 몫은 원래 v:null.
      {n:"Prayer of Flame",slot:"X",k:"dmg",v:1.0,tgt:"infantry",bk:"A",off:1,t:"보병 피해량 +100%",te:"infantry damage +100%"},
      {n:"Blade of Light",slot:"X",k:"dmg",v:.60,tgt:"infantry",unsure:1,off:1,also:{slot:"G",v:null},t:"보병 공격당 피해 +60% & 대상 받피 +25%",te:"infantry, per attack: +60% damage & target takes +25% damage"}],
 w:{side:"defender",stat:"Health",name:"Oath of Guardian"}},
{id:"reina",s:1,kr:"레이나",en:"Reina",cls:"lancer",gen:4,rar:"leg",
 exp:[{n:"Assassin's Instinct",slot:"An",v:.30,t:"일반공격 피해 +30%",te:"normal-attack damage +30%"},
      {n:"Swift Jive",slot:"DODGE",v:.20,t:"일반공격 20% 회피",te:"20% chance to dodge normal attacks"},
      {n:"Shadow Blade",slot:"SKILL",k:"dmg",v:.50,tgt:"lancer",t:"창병 25% 확률 200% 추가공격",te:"lancers, 25% chance: a 200% extra attack"}],
 w:{side:"rally",stat:"Lethality",name:"Fiery Invasion"}},
{id:"lynn",s:1,kr:"린",en:"Lynn",cls:"marksman",gen:4,rar:"leg",
 exp:[{n:"Song of Lion",slot:"E",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 피해량 +50% (실험 분류: 파괴력 칸)",te:"40% chance: damage +50% (tested: lethality slot)"},
      {n:"Melancholic Ballad",slot:"J",v:.20,unsure:1,t:"적 전 부대 피해량 −20%",te:"all enemy troops damage −20%"},
      {n:"Oonai Cadenza",slot:"B",v:.05,t:"궁병 3공격마다 공격력 +5% 누적 (Ton 버킷표: 공격력 칸 · 값은 1회분)",te:"marksmen, every 3rd attack: attack +5%, stacking (Ton bucket table: attack · value is one stack)"}],
 w:{side:"defender",stat:"Lethality",name:"Iranon's Determination"}},
// ── Gen 5 ──
{id:"hector",kr:"헥터",en:"Hector",cls:"infantry",gen:5,rar:"leg",
 exp:[{n:"Survival Instincts",slot:"D",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 받는 피해 −50%",te:"40% chance: damage taken −50%"},
      // Rampant 의 보병 몫(본체)은 보병 전용 딜 몫이라 배율 제외(off:1 · 머리말 off 항목 ①). 궁병 몫(also)은 그대로 계산한다 — off 는 물려받지 않는다.
      {n:"Rampant",slot:"X",k:"dmg",v:1.07,tgt:"infantry",bk:"A",off:1,also:{slot:"X",k:"dmg",v:.535,tgt:"marksman",bk:"A"},t:"보병 피해량 +200% · 궁병 +100% (10회 동안 매 공격 85%로 감쇠 → 평균 0.535 환산)",te:"infantry damage +200%, marksmen +100% (decays over 10 procs)"},
      {n:"Blitz",slot:"SKILL",v:.25,p:"25%",pe:"25% chance",t:"25% 확률 200% 피해",te:"25% chance: 200% damage"}],   // 필리 Dosage Boost 와 같은 문장·같은 정정(2026-09-14)
 w:{side:"defender",stat:"Attack",name:"Goliath"}},
{id:"norah",s:1,stack:1,kr:"노라",en:"Norah",cls:"lancer",gen:5,rar:"leg",
 exp:[{n:"Combined Arms",slot:"X",k:"dmg",v:.15,tgt:"inf+mar",bk:"A",also:{slot:"X",k:"sur",v:.15,tgt:"inf+mar",bk:"D",unsure:1},t:"보병·궁병 받피 −15% & 피해량 +15%",te:"infantry & marksmen: damage taken −15% and damage +15%"},
      {n:"Sneak Strike",slot:"SKILL",k:"dmg",v:.20,tgt:"lancer",t:"창병 20% 확률 추가피해 +100%",te:"lancers, 20% chance: +100% extra damage"},
      // 시간 평균 .25 × 2턴/5공격 = .10 (2026-12-25 소유자 결정 — 행크 Flying Sparks 와 같은 환산)
      {n:"Momentum",slot:"A",v:.10,p:"창병 5공격마다 2턴",pe:"2 turns per 5 lancer attacks",t:"창병 5공격마다 2턴 전 부대 피해량 +25% & 받피 −25% (시간 평균 각 10%로 계산)",te:"every 5 lancer attacks: all troops damage +25% & damage taken −25% for 2 turns (scored as a 10% time average each)",also:{slot:"D",v:.10}}],
 w:{side:"defender",stat:"Defense",name:"True Grit"}},
{id:"gwen",kr:"그웬",en:"Gwen",cls:"marksman",gen:5,rar:"leg",
 exp:[{n:"Eagle Vision",slot:"G",v:.25,partial:1,t:"적 받는 피해 +25% (일부 공격에만 → GWEN_EFF 감쇄)",te:"enemy damage taken +25% (only some attacks → scaled by GWEN_EFF)"},
      {n:"Air Dominance",slot:"SKILL",also:{slot:"G",v:null},v:.20,p:"5공격마다",pe:"every 5th attack",t:"5공격마다 추가피해 +100%",te:"every 5th attack: +100% extra damage"},
      {n:"Blastmaster",slot:"SKILL",k:"dmg",v:.125,tgt:"marksman",t:"궁병 4공격마다 추가피해 +50%",te:"marksmen, every 4th attack: +50% extra damage"}],
 w:{side:"rally",stat:"Lethality",name:"Marauder"}},
// ── Gen 6 ──
{id:"wuming",s:1,kr:"무명",en:"Wu Ming",cls:"infantry",gen:6,rar:"leg",
 exp:[{n:"Shadow's Evasion",slot:"D",v:null,unsure:1,tgt:"infantry",t:"보병 일반공격 받피 −25% / 스킬 받피 −30%",te:"infantry: normal-attack damage taken −25% / skill damage taken −30%"},
      {n:"Crescent Uplift",slot:"A",v:.20,t:"전 부대 피해량 +20%",te:"all troops damage +20%"},
      {n:"Elemental Resonance",slot:"SKILLUP",v:.25,t:"전 부대 스킬 피해 +25%",te:"all troops skill damage +25%"}],
 w:{side:"defender",stat:"Defense",name:"Steel Discipline"}},
{id:"renee",s:1,kr:"레니",en:"Renee",cls:"lancer",gen:6,rar:"leg",
 exp:[{n:"Nightmare Trace",slot:"EXTRA",k:"dmg",v:1.0,tgt:"lancer",t:"창병 2턴마다 추가딜 200%",te:"lancers, every 2 turns: +200% extra damage"},
      {n:"Dreamcatcher",slot:"TARGET",k:"dmg",v:1.5,tgt:"lancer",t:"표식 대상 창병 피해량 +150%",te:"vs marked targets: lancer damage +150%"},
      {n:"Dreamslice",slot:"TARGET",v:.35,t:"표식 대상 전 부대 피해량 +75%",te:"vs marked targets: all troops damage +75%"}],
 w:{side:"rally",stat:"Lethality",name:"Wistful Enchantment"}},
{id:"wayne",kr:"웨인",en:"Wayne",cls:"marksman",gen:6,rar:"leg",
 exp:[{n:"Thunder Strike",slot:"SKILL",v:.25,p:"4턴마다",pe:"every 4 turns",t:"4턴마다 전 부대 추가공격 100%",te:"every 4 turns: all troops deal a 100% extra attack"},
      // 2026-09-14 정정: "On every other attack" 주기형 단발 → .40÷2 = .20. 같은 문장인 블랑쉬 Crimson Sniper ·
      // 카라 Witch's Wrath 는 이미 .20 이었고 웨인만 원값이 들어가 있었다(웨인 리더 4행 과대).
      {n:"Roundabout Hit",slot:"SKILL",k:"dmg",v:.20,tgt:"marksman",p:"2공격마다",pe:"every 2nd attack",t:"궁병 격턴 적 창병 +40%/궁병 +20% 추가피해",te:"marksmen, every other turn: +40% extra vs enemy lancers, +20% vs marksmen"},
      {n:"Fleet",slot:"SKILL",v:.25,t:"전 부대 치명률 +25%",te:"all troops crit rate +25%"}],
 w:{side:"defender",stat:"Lethality",name:"Offensive Defense"}},
// ── Gen 7 ──
{id:"edith",kr:"에디스",en:"Edith",cls:"infantry",gen:7,rar:"leg",
 // 2026-09-14 정정: 한 스킬의 두 효과를 tgt:"mar+lan" 한 항목(k:"sur")으로 뭉쳐 창병까지 생존 효과를 받고
 // 창병 딜↑는 통째로 빠져 있었다. 원문 "reducing Damage Taken by 20% for Marksmen … increasing Damage Dealt
 // by 20% for Lancers" — 문자 그대로 두 스탯이라 노라 Combined Arms 와 같은 꼴(also + bk)이다.
 exp:[{n:"Strategic Balance",slot:"X",k:"sur",v:.20,tgt:"marksman",bk:"D",unsure:1,also:{slot:"X",k:"dmg",v:.20,tgt:"lancer",bk:"A"},t:"궁병 받피 −20% / 창병 피해량 +20%",te:"marksman damage taken −20% / lancer damage +20%"},
      {n:"Ironclad",slot:"X",k:"sur",v:.20,tgt:"infantry",bk:"D",unsure:1,t:"보병 받는 피해 −20%",te:"infantry damage taken −20%"},
      {n:"Steel Sentinel",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"}],
 w:{side:"defender",stat:"Health",name:"Fortworks"}},
{id:"gordon",kr:"고든",en:"Gordon",cls:"lancer",gen:7,rar:"leg",
 exp:[{n:"Venom Infusion",slot:"EXTRA",also:{slot:"D",v:null,unsure:1},k:"dmg",v:.50,tgt:"lancer",t:"창병 2공격마다 추가딜 100% + 독(적 딜 −20%)",te:"lancers, every 2nd attack: +100% extra damage + poison (enemy damage −20%)"},
      {n:"Chemical Terror",slot:"X",k:"dmg",v:.50,tgt:"lancer",bk:"A",also:{slot:"J",v:null,unsure:1},t:"창병 피해량 +150% & 적 피해량 −30% (3턴마다)",te:"lancer damage +150% & enemy damage −30% (every 3 turns)"},
      {n:"Toxic Release",slot:"G",v:.15,also:{slot:"J",v:null,unsure:1},p:"4턴마다 2턴",pe:"2 turns out of every 4",t:"적 보병 받피 +30% & 적 궁병 피해량 −30%",te:"enemy infantry damage taken +30% & enemy marksman damage −30%"}],
 w:{side:"rally",stat:"Lethality",name:"Bio Assault"}},
{id:"bradley",kr:"브레들리",en:"Bradley",cls:"marksman",gen:7,rar:"leg",
 exp:[{n:"Veteran's Might",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Power Shot",slot:"VSTROOP",v:.25,t:"적 창병에 +30% / 적 보병에 +25% 피해",te:"+30% damage vs enemy lancers / +25% vs enemy infantry"},
      {n:"Tactical Assistance",slot:"A",v:.15,p:"4턴중 2턴",pe:"2 turns out of 4",t:"4턴마다 2턴 피해량 +30%",te:"2 turns out of every 4: damage +30%"}],
 w:{side:"defender",stat:"Attack",name:"Siege Insight"}},
// ── Gen 8 ──
{id:"gatot",s:1,kr:"가토",en:"Gatot",cls:"infantry",gen:8,rar:"leg",
 exp:[{n:"Golden Guard",slot:"X",bk:"DEF",unsure:1,k:"sur",v:.30,tgt:"infantry",t:"보병 방어력 +30%",te:"infantry defense +30%"},
      {n:"King's Bestowal",slot:"SHIELD",k:"sur",v:.30,tgt:"infantry",t:"보병 공격 시 보호막(공격력 30%)",te:"infantry attacks grant a shield (30% of attack)"},
      {n:"Royal Legion",slot:"H",v:.25,unsure:1,t:"적 전 부대 공격력 −25%",te:"all enemy troops attack −25%"}],
 w:{side:"defender",stat:"Defense",name:"Indestructible City"}},
{id:"sonya",kr:"소냐",en:"Sonya",cls:"lancer",gen:8,rar:"leg",
 exp:[{n:"Treasure Hunter",slot:"A",v:.20,t:"전 부대 피해량 +20%",te:"all troops damage +20%"},
      // 전 부대 공격력 몫의 시간 평균 .25 × 1턴/2공격 = .125 (2026-12-25 소유자 결정). 창병 피해 +75% 몫은 전처럼 점수에 없다
      {n:"Bounty Temptation",slot:"B",v:.125,p:"창병 2공격마다 1턴",pe:"1 turn per 2 lancer attacks",t:"창병 2공격마다 창병 피해 +75% & 전 부대 공격력 +25%(1턴) (공격력 몫만 시간 평균 12.5%로 계산)",te:"every 2 lancer attacks: lancer damage +75% & all troops attack +25% for 1 turn (only the attack part is scored, as a 12.5% time average)"},
      {n:"Torrential Impact",slot:"SKILL",k:"dmg",v:.50,tgt:"lancer",t:"창병 5턴마다 250% 피해 + 기절",te:"lancers, every 5 turns: 250% damage + stun"}],
 w:{side:"defender",stat:"Lethality",name:"Vortex Turret"}},
{id:"hendrik",s:1,kr:"헨드릭",en:"Hendrik",cls:"marksman",gen:8,rar:"leg",
 exp:[{n:"Worm's Ravage",slot:"F",v:.25,t:"적 전 부대 방어력 −25%",te:"all enemy troops defense −25%"},
      {n:"Armor of Barnacles",slot:"DEF",v:.15,unsure:1,p:"4턴중 2턴",pe:"2 turns out of 4",t:"4턴마다 2턴 방어력 +30%",te:"2 turns out of every 4: defense +30%"},
      {n:"Dagon's Heir",slot:"SKILL",k:"dmg",v:.133,tgt:"marksman",t:"궁병과 3턴마다 합공 40%",te:"joint strike with marksmen every 3 turns, 40%"}],
 w:{side:"rally",stat:"Attack",name:"Abyssal Blessing"}},
// ── Gen 9 ──
{id:"magnus",kr:"마그누스",en:"Magnus",cls:"infantry",gen:9,rar:"leg",
 exp:[{n:"Rapacious",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Iron Phalanx",slot:"X",k:"sur",v:.20,tgt:"infantry",bk:"DEF",p:"40%",pe:"40% chance",t:"보병 40% 확률 방어력 +50%",te:"infantry, 40% chance: defense +50%"},
      {n:"Iceman",slot:"X",k:"sur",v:.10,tgt:"infantry",bk:"D",also:{slot:"X",k:"dmg",v:.10,tgt:"marksman",bk:"A"},t:"보병 받피 −10% / 궁병 피해 +10%",te:"infantry damage taken −10% / marksman damage +10%"}],
 w:{side:"defender",stat:"Health",name:"Valoric Inspiration"}},
{id:"fred",kr:"프레드",en:"Fred",cls:"lancer",gen:9,rar:"leg",
 exp:[{n:"Hydraulic Suppression",slot:"I",v:.20,t:"적 전 부대 파괴력 −20%",te:"all enemy troops lethality −20%"},
      {n:"Acidification",slot:"G",v:.20,unsure:1,t:"적 보병 받는 피해 +20%",te:"enemy infantry damage taken +20%"},
      {n:"Floodbringer",slot:"SKILL",unsure:1,also:{slot:"J",v:null,unsure:1},k:"dmg",v:.50,tgt:"lancer",t:"창병 4격마다 추가피해 +200% & 적 딜 −20%",te:"lancers, every 4th hit: +200% extra damage & enemy damage −20%"}],
 w:{side:"rally",stat:"Attack",name:"Call of the Firefighter"}},
{id:"xura",kr:"쇠라",en:"Xura",cls:"marksman",gen:9,rar:"leg",
 exp:[{n:"Fungal Fog",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"},
      {n:"Piercing Arrow",slot:"SKILL",also:{slot:"G",v:null},k:"dmg",v:.50,tgt:"marksman",t:"궁병 2격마다 추가피해 +100% & 대상 받피 +25%",te:"marksmen, every 2nd hit: +100% extra damage & target takes +25% damage"},
      {n:"Unorthodoxy",slot:"X",k:"dmg",v:.10,tgt:"marksman",bk:"A",also:{slot:"X",k:"sur",v:.15,tgt:"marksman",bk:"D",unsure:1},t:"궁병 피해량 +10% / 받피 −15%",te:"marksman damage +10% / damage taken −15%"}],
 w:{side:"defender",stat:"Attack",name:"Gaiac Hymn"}},
// ── Gen 10 ──
{id:"gregory",kr:"그레고리",en:"Gregory",cls:"infantry",gen:10,rar:"leg",
 exp:[{n:"Legion of the Sun",slot:"B",v:.15,t:"공격력 +15% / 방어력 +10%",te:"attack +15% / defense +10%",also:{slot:"DEF",v:.10}},
      {n:"Charged Assault",slot:"SKILL",v:.25,t:"전 부대 치명 확률 +25%",te:"all troops crit chance +25%"},
      {n:"Unbroken",slot:"X",k:"sur",v:.20,tgt:"infantry",bk:"D",t:"보병 받는 피해 −20%",te:"infantry damage taken −20%"}],
 w:{side:"defender",stat:"Lethality",name:"Day of the Guard"}},
{id:"freya",kr:"프레야",en:"Freya",cls:"lancer",gen:10,rar:"leg",
 exp:[{n:"Fog of War",slot:"H",v:.20,t:"적 전 부대 공격력 −20%",te:"all enemy troops attack −20%"},
      {n:"Blood Moon Scythe",slot:"SKILL",k:"dmg",v:.50,tgt:"lancer",p:"50%",pe:"50% chance",t:"창병 50% 확률 100% 추가피해",te:"lancers, 50% chance: +100% extra damage"},
      {n:"Night's Vengeance",slot:"X",k:"dmg",v:.15,tgt:"inf+mar",bk:"A",also:{slot:"X",k:"sur",v:.15,tgt:"inf+mar",bk:"D"},t:"보병·궁병 받피 −15% & 피해량 +15%",te:"infantry & marksmen: damage taken −15% and damage +15%"}],
 w:{side:"defender",stat:"Defense",name:"Defender of the Watch"}},
{id:"blanchette",kr:"블랑쉬",en:"Blanchette",cls:"marksman",gen:10,rar:"leg",
 exp:[{n:"Armed to the Teeth",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"},
      {n:"Blood Hunter",slot:"SKILL",k:"dmg",v:.25,tgt:"marksman",t:"궁병 3라운드마다 추가피해 +75%",te:"marksmen, every 3rd round: +75% extra damage"},
      {n:"Crimson Sniper",slot:"SKILL",k:"dmg",v:.20,tgt:"marksman",t:"궁병 2격마다 적 창병 +40%/궁병 +20%",te:"marksmen, every 2nd hit: +40% vs enemy lancers, +20% vs marksmen"}],
 w:{side:"rally",stat:"Lethality",name:"Lightning Strike"}},
// ── Gen 11 ──
{id:"eleonora",kr:"엘레오노라",en:"Eleonora",cls:"infantry",gen:11,rar:"leg",
 exp:[{n:"Scorching Sun",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"},
      {n:"Solaris Nexus",slot:"X",k:"sur",v:.10,tgt:"infantry",bk:"D",also:{slot:"X",k:"dmg",v:.10,tgt:"marksman",bk:"A"},t:"보병 받피 −10% / 궁병 피해량 +10%",te:"infantry damage taken −10% / marksman damage +10%"},
      // 노라 Momentum 과 같은 문구라 같은 환산(.10/.10)을 쓴다 — 이 스킬을 따로 재지는 않았다 (2026-12-25 소유자 결정)
      {n:"Soaring Flame",slot:"A",v:.10,p:"보병 5공격마다 2턴",pe:"2 turns per 5 infantry attacks",t:"보병 5공격마다 2턴 전 부대 피해량 +25% & 받피 −25% (시간 평균 각 10%로 계산)",te:"every 5 infantry attacks: all troops damage +25% & damage taken −25% for 2 turns (scored as a 10% time average each)",also:{slot:"D",v:.10}}],
 w:{side:"defender",stat:"Health",name:"Last Fortress"}},
{id:"lloyd",kr:"로이드",en:"Lloyd",cls:"lancer",gen:11,rar:"leg",
 exp:[{n:"Bird Invasion",slot:"I",v:.20,t:"적 전 부대 파괴력 −20%",te:"all enemy troops lethality −20%"},
      {n:"Iceflare Bomb",slot:"X",k:"dmg",v:.50,tgt:"lancer",t:"창병 3턴마다 공격력 +150% & 적 파괴력 −30%",te:"lancers, every 3 turns: attack +150% & enemy lethality −30%"},
      {n:"Ingenious Mastery",slot:"E",v:.20,p:"40%",pe:"40% chance",t:"40% 확률 파괴력 +50%",te:"40% chance: lethality +50%"}],
 w:{side:"defender",stat:"Attack",name:"Steel Maze"}},
{id:"rufus",kr:"루퍼스",en:"Rufus",cls:"marksman",gen:11,rar:"leg",
 exp:[{n:"Inferno Regiment",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Armor Crush",slot:"SKILL",also:{slot:"G",v:null},k:"dmg",v:.60,tgt:"marksman",t:"궁병 매 공격 추가피해 +60% & 대상 받피 +25%",te:"marksmen, every attack: +60% extra damage & target takes +25% damage"},
      {n:"Wrathful Quake",slot:"I",v:.10,p:"20%",pe:"20% chance",t:"20% 확률 적 파괴력 −50%(2턴)",te:"20% chance: enemy lethality −50% (2 turns)"}],
 w:{side:"rally",stat:"Attack",name:"Blazing Legion"}},
// ── Gen 12~13 ──
{id:"herbjorg",kr:"헤르보르",en:"Hervor",cls:"infantry",gen:12,rar:"leg",
 exp:[{n:"Call For Blood",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"},
      {n:"Undying",slot:"D",v:null,unsure:1,tgt:"infantry",t:"보병 일반 받피 −25% / 스킬 받피 −30%",te:"infantry: normal-attack damage taken −25% / skill damage taken −30%"},
      // Battlethirsty 의 피해량 몫(also)은 보병 전용 딜 몫이라 배율 제외(off:1 · 머리말 off 항목 ①). 받피 몫(본체)은 그대로 계산한다.
      {n:"Battlethirsty",slot:"X",k:"sur",v:.15,tgt:"infantry",bk:"D",also:{slot:"X",k:"dmg",v:.10,tgt:"infantry",bk:"A",off:1},t:"보병 받피 −15% / 피해량 +10%",te:"infantry damage taken −15% / damage +10%"}],
 w:{side:"defender",stat:"Defense",name:"Fort of Rock"}},
{id:"karol",kr:"가로얼",en:"Karol",cls:"lancer",gen:12,rar:"leg",
 exp:[{n:"In the Wings",slot:"D",v:.20,t:"전 부대 받는 피해 −20%",te:"all troops damage taken −20%"},
      {n:"Shieldbreaker",slot:"VSTROOP",v:.25,t:"적 창병에 +30% / 적 보병에 +25% 피해",te:"+30% damage vs enemy lancers / +25% vs enemy infantry"},
      {n:"Standard of Ages",slot:"B",v:.15,t:"공격력 +15% / 방어력 +10%",te:"attack +15% / defense +10%",also:{slot:"DEF",v:.10}}],
 w:{side:"rally",stat:"Attack",name:"Triumphant March"}},
{id:"ligeia",kr:"리지아",en:"Ligeia",cls:"marksman",gen:12,rar:"leg",
 exp:[{n:"Nerf Poison",slot:"F",v:.25,t:"적 전 부대 방어력 −25%",te:"all enemy troops defense −25%"},
      {n:"Corrosion",slot:"SKILL",also:{slot:"G",v:null},k:"dmg",v:.50,tgt:"marksman",t:"궁병 2격마다 추가피해 +100% & 대상 받피 +25%",te:"marksmen, every 2nd hit: +100% extra damage & target takes +25% damage"},
      {n:"Toxic Tip",slot:"SKILL",also:{slot:"J",v:null,unsure:1},k:"dmg",v:.50,tgt:"marksman",t:"궁병 2격마다 피해 +100% & 적 피해량 −20%",te:"marksmen, every 2nd hit: +100% damage & enemy damage −20%"}],
 w:{side:"defender",stat:"Lethality",name:"Trap Nest"}},
{id:"vulcanus",kr:"올카누스",en:"Vulcanus",cls:"marksman",gen:13,rar:"leg",
 exp:[{n:"Raging Storm",slot:"H",v:.20,t:"적 전 부대 공격력 −20%",te:"all enemy troops attack −20%"},
      {n:"Breaker Steel",slot:"SKILL",v:.20,p:"5공격마다",pe:"every 5th attack",t:"5공격마다 추가피해 +100%",te:"every 5th attack: +100% extra damage"},
      {n:"True Strike",slot:"X",k:"dmg",v:.20,tgt:"marksman",p:"3턴마다 1턴",pe:"1 turn every 3 turns",
       t:"3턴마다 1턴 적 보·창 방어력 −60% & 궁병 공격력 +60%",te:"every 3 turns, for 1 turn: enemy infantry & lancer defense −60% and marksman attack +60%"}],
 w:{side:"rally",stat:"Attack",name:"Born King"}},
{id:"flora",kr:"플로라",en:"Flora",cls:"lancer",gen:13,rar:"leg",
 exp:[{n:"Enmiring Vines",slot:"G",v:.25,p:"50%",pe:"50% chance",pc:.5,
       t:"병종마다 50% 확률 적 받는 피해 +50% (미아와 같은 판정 — 2026-11-10 사용자 결정)",te:"each troop type: 50% chance, enemy damage taken +50% (same roll as Mia — user decision 2026-11-10)"},
      {n:"Plantage",slot:"SKILL",k:"dmg",v:.25,tgt:"lancer",also:{slot:"X",k:"sur",v:.25,tgt:"infantry",bk:"D"},
       t:"창병 협공 피해 +25% · 보병 받는 피해 −25%",te:"lancers deal +25% joint-attack damage; infantry take −25% damage"},
      {n:"Confusion Pollen",slot:"G",v:.15,p:"4턴마다 2턴",pe:"2 turns every 4 turns",
       t:"4턴마다 2턴 적 보병 받는 피해 +30% · 적 궁병 피해량 −30%",te:"every 4 turns for 2 turns: enemy infantry take +30% damage, enemy marksmen deal −30%"}],
 w:{side:"defender",stat:"Health",name:"Fruit of Life"}},
{id:"gisela",kr:"기젤라",en:"Gisela",cls:"infantry",gen:13,rar:"leg",
 exp:[{n:"Alloyed Defense",slot:"X",bk:"DEF",k:"sur",v:.30,tgt:"infantry",
       t:"보병 방어력 +30%",te:"infantry defense +30%"},
      {n:"Scavengeworks",slot:"DEF",v:.20,p:"40%",pe:"40% chance",
       t:"보병 40% 확률로 전 부대 방어력 +50% 1턴",te:"infantry: 40% chance to give all troops +50% defense for 1 turn"},
      {n:"Trial Shield",slot:"D",v:.20,p:"40%",pe:"40% chance",
       t:"40% 확률 전 부대 받는 피해 −50%",te:"40% chance: all troops damage taken −50%"}],
 w:{side:"defender",stat:"Attack",name:"Auto-Target"}},
// ── Gen 14~17 ──
{id:"cara",kr:"카라",en:"Cara",cls:"marksman",gen:14,rar:"leg",
 exp:[{n:"Smoky Encounter",slot:"I",v:.20,t:"적 전 부대 파괴력 −20%",te:"all enemy troops lethality −20%"},
      {n:"Mech Pet",slot:"An",v:.30,t:"전 부대 일반공격 피해 +30%",te:"all troops normal-attack damage +30%"},
      {n:"Witch's Wrath",slot:"SKILL",k:"dmg",v:.20,tgt:"marksman",p:"2공격마다",pe:"every 2nd attack",
       t:"궁병 2공격마다 적 창병에 +40% · 적 궁병에 +20% 추가피해",te:"marksmen, every 2nd attack: +40% vs enemy lancers / +20% vs enemy marksmen"}],
 w:{side:"defender",stat:"Lethality",name:"Shrouded Haven"}},
{id:"dominic",kr:"도미니카",en:"Dominic",cls:"lancer",gen:14,rar:"leg",
 exp:[{n:"Mystic Mechanism",slot:"A",v:.20,t:"전 부대 피해량 +20%",te:"all troops damage +20%"},
      {n:"Spiky Assault",slot:"X",k:"dmg",v:.60,tgt:"lancer",
       t:"창병 공격당 피해 +60% · 중독 대상 받는 피해 +25%",te:"lancers: +60% damage per attack; poisoned targets take +25% damage"},
      {n:"Mirror Maze",slot:"X",k:"sur",v:.15,tgt:"inf+mar",bk:"D",also:{slot:"X",k:"dmg",v:.15,tgt:"inf+mar",bk:"A"},
       t:"보병·궁병 받는 피해 −15% · 피해량 +15%",te:"infantry & marksmen: damage taken −15%, damage dealt +15%"}],
 w:{side:"rally",stat:"Lethality",name:"Grand Fantasy"}},
{id:"elif",kr:"엘리프",en:"Elif",cls:"infantry",gen:14,rar:"leg",
 exp:[{n:"Shackling Veil",slot:"H",v:.25,t:"적 전 부대 공격력 −25%",te:"all enemy troops attack −25%"},
      {n:"Slash Formation",slot:"B",v:.15,t:"전 부대 공격력 +15% / 방어력 +10%",te:"all troops attack +15% / defense +10%",also:{slot:"DEF",v:.10}},
      {n:"Enchanting Tapestry",slot:"SHIELD",k:"sur",v:.30,tgt:"infantry",
       t:"보병 공격 시 공격력 30% 실드 1턴",te:"infantry gain a shield worth 30% of attack for 1 turn"}],
 w:{side:"defender",stat:"Defense",name:"Guardian's Grace"}},
{id:"estrella",kr:"에스텔라",en:"Estrella",cls:"lancer",gen:15,rar:"leg",
 exp:[{n:"Corrosive Color",slot:"F",v:.25,t:"적 전 부대 방어력 −25%",te:"all enemy troops defense −25%"},
      {n:"Dawn Canvas",slot:"B",v:.15,t:"전 부대 공격력 +15% / 방어력 +10%",te:"all troops attack +15% / defense +10%",also:{slot:"DEF",v:.10}},
      {n:"Splendid Scene",slot:"X",k:"dmg",v:.25,tgt:"lancer",bk:"A",also:{slot:"X",k:"sur",v:.25,tgt:"infantry",bk:"D"},
       t:"창병 피해량 +25% · 보병 받는 피해 −25%",te:"lancers deal +25% damage; infantry take −25% damage"}],
 w:{side:"defender",stat:"Attack",name:"Homeland Defense"}},
{id:"hank",kr:"행크",en:"Hank",cls:"infantry",gen:15,rar:"leg",
 exp:[{n:"Roaring Rage",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"},
      {n:"Flying Sparks",slot:"A",v:.10,p:"보병 5공격마다 2턴",pe:"2 turns per 5 infantry attacks",
       t:"보병 5공격마다 2턴 전 부대 피해량 +25% · 받는 피해 −25%",te:"every 5 infantry attacks: all troops damage +25% and damage taken −25% for 2 turns"},
      {n:"Raging Force",slot:"G",v:.15,p:"4턴마다 2턴",pe:"2 turns every 4 turns",
       t:"4턴마다 2턴 적 보병 받는 피해 +30% · 적 궁병 피해량 −30%",te:"every 4 turns for 2 turns: enemy infantry take +30% damage, enemy marksmen deal −30%"}],
 w:{side:"defender",stat:"Health",name:"Wall of Despair"}},
{id:"viveca",kr:"비비카",en:"Viveca",cls:"marksman",gen:15,rar:"leg",
 exp:[{n:"Nightfall Legion",slot:"B",v:.25,t:"전 부대 공격력 +25%",te:"all troops attack +25%"},
      {n:"Shadow World",slot:"SKILL",k:"dmg",v:.20,tgt:"marksman",p:"20%",pe:"20% chance",
       t:"궁병 공격 20% 확률로 추가피해 +100%",te:"marksmen: 20% chance of +100% extra damage"},
      {n:"Children of the Mist",slot:"X",k:"dmg",v:.10,tgt:"marksman",bk:"A",also:{slot:"X",k:"sur",v:.10,tgt:"infantry",bk:"D"},
       t:"궁병 피해량 +10% · 보병 받는 피해 −10%",te:"marksmen deal +10% damage; infantry take −10% damage"}],
 w:{side:"rally",stat:"Lethality",name:"Song of Dawn"}},
{id:"aisling",kr:"애슐린",en:"Aisling",cls:"marksman",gen:16,rar:"leg",
 exp:[{n:"Songs of the Ancestors",slot:"A",v:.20,t:"전 부대 피해량 +20%",te:"all troops damage +20%"},
      {n:"Rock Storm",slot:"SKILL",k:"dmg",v:.50,tgt:"marksman",p:"3턴마다",pe:"every 3 turns",
       t:"궁병 3턴마다 추가피해 +150% · 적 피해량 −30%",te:"marksmen every 3 turns: +150% extra damage, enemy damage −30%"},
      {n:"Forest Fury",slot:"SKILL",k:"dmg",v:.133,tgt:"marksman",p:"3턴마다",pe:"every 3 turns",
       t:"궁병 3턴마다 전 병종 상대 추가피해 +40%",te:"marksmen every 3 turns: +40% extra damage vs all troops"}],
 w:{side:"defender",stat:"Defense",name:"Forest Guardian"}},
{id:"seigel",kr:"시걸",en:"Seigel",cls:"infantry",gen:16,rar:"leg",
 exp:[{n:"Armor of Night",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"},
      {n:"Night's Defense",slot:"H",v:.35,
       t:"적 창병·궁병 공격력 −35% (내 보병 공격력 −20% 감수)",te:"enemy lancer & marksman attack −35% (own infantry attack −20%)"},
      {n:"Vanguard of Eternity",slot:"D",v:null,unsure:1,tgt:"infantry",
       t:"보병 일반공격 받피 −25% / 스킬 받피 −30%",te:"infantry: normal-attack damage taken −25% / skill damage taken −30%"}],
 w:{side:"defender",stat:"Lethality",name:"Hell's Vow"}},
{id:"ursar",kr:"우르사",en:"Ursar",cls:"lancer",gen:16,rar:"leg",
 exp:[{n:"Forest Spores",slot:"H",v:.25,t:"적 전 부대 공격력 −25%",te:"all enemy troops attack −25%"},
      {n:"Horn of the Ancients",slot:"X",k:"dmg",v:.30,tgt:"mar+lan",
       t:"창병·궁병 파괴력 +30% 2턴 · 적 방어력 −30%",te:"lancers & marksmen lethality +30% for 2 turns; enemy defense −30%"},
      {n:"Poison Tips",slot:"SKILL",also:{slot:"G",v:null},k:"dmg",v:.50,tgt:"lancer",p:"2공격마다",pe:"every 2nd attack",
       t:"창병 2공격마다 추가피해 +100% · 대상 받는 피해 +25%",te:"lancers every 2nd attack: +100% extra damage, target takes +25% damage"}],
 w:{side:"rally",stat:"Attack",name:"Typhoon Drums"}},
{id:"aiden",kr:"에이단",en:"Aiden",cls:"infantry",gen:17,rar:"leg",
 exp:[{n:"Starfire Wall",slot:"DEF",v:.20,p:"40%",pe:"40% chance",
       t:"보병 40% 확률로 전 부대 방어력 +50% 1턴",te:"infantry: 40% chance to give all troops +50% defense for 1 turn"},
      {n:"Scarlet Brigade",slot:"B",v:.15,t:"전 부대 공격력 +15% / 방어력 +10%",te:"all troops attack +15% / defense +10%",also:{slot:"DEF",v:.10}},
      {n:"Rush",slot:"B",v:.25,p:"2턴마다 1턴",pe:"1 turn every 2 turns",
       t:"2턴마다 1턴 전 부대 공격력 +50%",te:"every 2 turns: all troops attack +50% for 1 turn"}],
 w:{side:"defender",stat:"Attack",name:"Guardians of Iron"}},
{id:"bertha",kr:"베르타",en:"Bertha",cls:"lancer",gen:17,rar:"leg",
 exp:[{n:"Dissection",slot:"E",v:.25,t:"전 부대 파괴력 +25%",te:"all troops lethality +25%"},
      {n:"Vengeance",slot:"X",k:"dmg",v:.625,tgt:"lancer",also:{slot:"X",k:"dmg",v:.30,tgt:"marksman"},p:"2공격마다",pe:"every 2nd attack",
       t:"창병 2공격마다 피해 +125% · 궁병 공격력 +30% 1턴",te:"lancers every 2nd attack: +125% damage; marksmen +30% attack for 1 turn"},
      {n:"Lethal Precision",slot:"X",k:"dmg",v:.60,tgt:"lancer",
       t:"창병 공격당 추가피해 +60% · 약화 대상 받는 피해 +25%",te:"lancers: +60% bonus damage per attack; weakened targets take +25% damage"}],
 w:{side:"defender",stat:"Lethality",name:"Antibodies"}},
{id:"eleanor",kr:"엘리노어",en:"Eleanor",cls:"marksman",gen:17,rar:"leg",
 exp:[{n:"Theoretical Advantage",slot:"F",v:.25,t:"적 전 부대 방어력 −25%",te:"all enemy troops defense −25%"},
      {n:"Pierce Caliber",slot:"SKILL",k:"dmg",v:.50,tgt:"marksman",p:"50%",pe:"50% chance",
       t:"궁병 50% 확률 추가피해 +100% · 궁병 피해량 +40% 1턴",te:"marksmen: 50% chance of +100% extra damage; marksman damage +40% for 1 turn"},
      {n:"Trajectoids",slot:"VSTROOP",k:"dmg",v:.30,tgt:"marksman",p:"2공격마다",pe:"every 2 attacks",
       t:"궁병 2공격마다 적 궁병에 피해 +60%",te:"marksmen every 2 attacks: +60% damage vs enemy marksmen"}],
 w:{side:"rally",stat:"Lethality",name:"Doom Patrol"}},
// ── Gen 18 (2026-11-17) ──
// 스킬 원문의 출처는 이번에는 **위키 하나**다(whiteoutsurvival.wiki 영문·국문 영웅 페이지) — wosheroes 에 Gen 18 페이지가 아직 없다(404).
// 슬롯은 기존 규칙(원문 한 줄 · 같은 문장을 쓰는 선례)으로 정했다. 판단이 갈린 세 자리(⚠)는 CLAUDE.md 「Gen 18」 절에 적었다.
// ⚠ 요툰 Tsunami Strike — "2턴마다" 1턴 → 시간평균 ×1/2(.30 → .15). 병종 한정 파괴력을 bk:"E" 로 버킷에 넣을 선례가 없어(bk 는 A·D·DEF 뿐) bk 없이 둔다.
// ⚠ 니콜라 Static Tips — 도미니카 Spiky Assault · 베르타 Lethal Precision 과 같은 꼴(X 창병 .60 · bk 없음). 대상 방어↓(1턴) 몫은 지속 환산 자료가 없어 v:null.
// ⚠ 아이시아 Scorching Tides — 올카누스 True Strike 와 같은 문장이다. "3턴마다" 1턴이라 환산값 .20 을 넣었다.
//   (올카누스 쪽은 원값 .60 이 들어가 있었다 — 2026-11-18 같은 환산 .20 으로 맞췄다. 위키 영문 "for 1 turn" · 국문 「3턴마다 … 1턴간 지속」.
//    방어↓ 몫은 둘 다 값을 안 넣었다 — 올카누스는 also 도 없다. 점수 외 명단을 바꾸지 않으려고 그대로 둔다.)
{id:"jordan",kr:"요툰",en:"Jordan",cls:"infantry",gen:18,rar:"leg",
 exp:[{n:"Blessings of the Deep",slot:"C",v:.25,t:"전 부대 체력 +25%",te:"all troops health +25%"},
      {n:"Tsunami Strike",slot:"X",k:"dmg",v:.15,tgt:"mar+lan",also:{slot:"F",v:.15},p:"2턴마다 1턴",pe:"1 turn every 2 turns",
       t:"2턴마다 1턴 창병·궁병 파괴력 +30% · 적 방어력 −30%",te:"every 2 turns, for 1 turn: lancer & marksman lethality +30%, enemy defense −30%"},
      {n:"Unbreakable Dam",slot:"D",v:null,unsure:1,tgt:"infantry",
       t:"보병 일반공격 받피 −25% / 스킬 받피 −30%",te:"infantry: normal-attack damage taken −25% / skill damage taken −30%"}],
 w:{side:"defender",stat:"Defense",name:"Wavebreakers"}},
{id:"nikola",kr:"니콜라",en:"Nikola",cls:"lancer",gen:18,rar:"leg",
 exp:[{n:"Static Frailty",slot:"H",v:.25,t:"적 전 부대 공격력 −25%",te:"all enemy troops attack −25%"},
      {n:"Static Tips",slot:"X",k:"dmg",v:.60,tgt:"lancer",also:{slot:"F",v:null,unsure:1},
       t:"창병 공격당 피해 +60% · 대상 방어력 −25% 1턴",te:"lancers: +60% damage per attack; target defense −25% for 1 turn"},
      {n:"Resonance Upgrade",slot:"X",k:"sur",v:.15,tgt:"inf+mar",bk:"D",also:{slot:"X",k:"dmg",v:.15,tgt:"inf+mar",bk:"A"},
       t:"보병·궁병 받는 피해 −15% · 피해량 +15%",te:"infantry & marksmen: damage taken −15%, damage dealt +15%"}],
 w:{side:"rally",stat:"Defense",name:"Field Generator"}},
{id:"aisha",kr:"아이시아",en:"Aisha",cls:"marksman",gen:18,rar:"leg",
 exp:[{n:"Fire Armor",slot:"D",v:.25,t:"전 부대 받는 피해 −25%",te:"all troops damage taken −25%"},
      {n:"Scorching Tides",slot:"X",k:"dmg",v:.20,tgt:"marksman",also:{slot:"F",v:null,unsure:1},p:"3턴마다 1턴",pe:"1 turn every 3 turns",
       t:"3턴마다 1턴 적 보·창 방어력 −60% & 궁병 공격력 +60%",te:"every 3 turns, for 1 turn: enemy infantry & lancer defense −60% and marksman attack +60%"},
      {n:"Light Blast",slot:"SKILL",k:"dmg",v:.20,tgt:"marksman",p:"20%",pe:"20% chance",
       t:"궁병 20% 확률 적 전체 추가피해 +100%",te:"marksmen, 20% chance: +100% extra damage to all enemies"}],
 w:{side:"defender",stat:"Lethality",name:"Laser Garrison"}}
];

// ── 위키 원정 스탯 — 일반공격(솔로) 모드의 스탯 항 입력 (2026-11-17) ─────────────────────────
// 출처: whiteoutsurvival.wiki 영웅 개별 페이지의 Stats 「Expedition」(영웅 공격력 = 방어력 %)과 Exclusive Gear 「Expedition」(파괴력 = HP %).
// 값은 **다 키웠을 때** — 5성 · 전용무기 Lv.10. 위키 영웅 페이지는 성급·레벨별 값을 적지 않는다.
// 정답지는 test/fixtures-wiki.mjs(위키 수집본에서 자동 생성) — unit.mjs 가 이 표와 한 영웅씩 대조한다. 손으로 고치면 거기서 걸린다.
// 원정 스탯은 세대가 정한다(같은 세대의 보·창·궁이 같은 값). 세대 값과 다른 영웅은 셋뿐이라 WIKI_GEN_EX 에 따로 둔다.
const WIKI_AT="2026-11-17";
// 세대 → [영웅 원정 공격력·방어력 %, 전용무기 원정 파괴력·HP %]. 0 = 에픽(전용무기 없음).
const WIKI_GEN={0:[140.11,null],1:[200.16,50],2:[240.19,60],3:[290.23,70],4:[370.29,92.5],5:[444.35,111],
 6:[540.43,133.5],7:[650.52,160.5],8:[780.62,193],9:[940.75,232],10:[1110.88,277.5],11:[1281.02,320],
 12:[1451.16,362.5],13:[1621.29,405],14:[1791.43,447.5],15:[1961.56,490],16:[2131.7,532.5],17:[2301.84,575],18:[2471.97,617.5]};
const WIKI_GEN_EX={jeronimo:[260.2,62.5],natalia:[null,55.5],gina:[110.08,null]};   // 세대 값과 다른 자리만. null = 세대 값
// 세대 → 위키 「Server Timeline/Age」 의 서버 일차. **표시 전용**(#soloWiki 카드) — 계산에 안 쓴다. 없는 세대는 위키에 없다.
const WIKI_DAY={1:0,2:40,3:120,4:195,5:270,6:360,7:440,8:520,9:600,10:700,11:800,12:870,13:950};

// ── 병사 1명의 능력치 — 일반공격(솔로) 스탯 항의 병종 가중 (2026-11-18 · 사용자 요청) ─────────────────
// 출처: whiteoutsurvival.wiki 「Fire Crystal Troop Stats」 — 병영 불의 수정 창의 게임 화면 캡처(2024-04-12). T10 = 보병 Apex Infantry · 창병 Apex Lancer · 궁병 Supreme Marksman.
// 병종 → 레벨별 [공격, 방어, 체력, 파괴력]. 인덱스 0 = 불의 수정 없음(화면의 「1-30」 행) · 1..8 = 불의 수정 1..8.
// 2026-11-18 에 캡처 세 장(보·창·궁)을 직접 열어 27행을 한 칸씩 대조했다. 위키 표는 8 까지라 불의 수정 9~10 · T11 은 넣지 않는다(자료 없음).
// 랠리 화면의 병종 스탯 표(engine.js MECH.stat)도 이 표의 레벨 0 행을 읽는다(2026-11-20 · 그 전에는 궁병 행이 14/10/10/15 로 달랐다).
const TROOP_T10={
 infantry:[[10,13,15,10],[11,14,16,10],[12,16,17,11],[13,17,18,12],[13,18,19,13],[14,20,20,13],[14,21,21,13],[15,22,22,14],[15,23,23,15]],
 lancer:  [[13,11,11,14],[14,12,11,15],[16,13,12,16],[17,14,13,17],[18,14,13,18],[20,15,14,19],[21,15,14,20],[22,16,15,21],[23,17,15,22]],
 marksman:[[13,9,9,14],[14,10,10,15],[16,11,11,16],[17,12,12,17],[18,13,12,18],[20,13,13,19],[21,14,13,20],[22,14,14,21],[23,15,14,22]]};
const TROOP_AT="2024-04-12";   // 캡처 날짜(위키 표기)
// 불의 수정 병종 스킬 — [이름(게임 영문), 열리는 레벨]. **점수에 넣지 않는다**(「계산 방식과 한계」에 이름만 싣는다).
// 같은 캡처의 툴팁(2026-11-18 열어 봄): Crystal Shield 25% 확률 피해 36 상쇄(5 레벨 37.5%) · Body of Light 보병 방어 +4% · Shield 가 켜지면 받피 −10% 더 ·
// Crystal Lance 10% 확률 2배 피해(5 레벨 15%) · Incandescent Field 10% 확률 받피 절반 · Crystal Gunpowder 20% 확률 피해 +50%(5 레벨 30%) ·
// Flame Charge 궁병 기본 공격력(원문 "basic Attack") +4% · Gunpowder 가 켜지면 피해 +25% 더. 전부 확률 · 조건부이고 Shield 는 비율이 아니라 고정 피해라 점수에 안 넣는다(2026-11-18 작업 지시 — 기대값으로 넣어 본 측정은 CLAUDE.md 솔로 절 민감도 표).
const TROOP_FC_SKILL={infantry:[["Crystal Shield",3],["Body of Light",8]],lancer:[["Crystal Lance",3],["Incandescent Field",8]],marksman:[["Crystal Gunpowder",3],["Flame Charge",8]]};

// 솔로 발동 판정 전용 주석 — 위키 스킬 원문에서 옮겼다(2026-11-17 수집). 키 = "영웅 id|스킬 이름".
// k: by  = 원문이 그 병종의 공격을 발동 주체로 적었다(효과는 전 부대) → 그 병종이 정확히 0% 면 솔로 점수에서 뺀다
//    eff = 원문이 효과 대상을 그 병종으로 적었는데 HEROES 에는 tgt 가 없다 → 점수는 data 대로 · 화면에 「확인」만
//    free= HEROES 는 스킬 전체에 tgt 를 달았는데 원문에는 내 병종과 무관한 몫이 있다(t 는 그 tgt) → 표시만
// q: [위키 한국어판 구절, 영어판 구절] — 글자 그대로(둥근 따옴표만 곧은 따옴표로). unit.mjs 가 정답지 원문의 부분 문자열인지 본다.
// ⚠️ 문구가 비슷하다고 항목을 늘리지 말 것 — 원문 한 줄이 있을 때만. 랠리·수성 점수에는 닿지 않는다.
const SOLO_NOTE={
 "lynn|Oonai Cadenza":{k:"eff",t:"marksman",q:["궁병이 3번 공격할 때마다 자신의 공격력이 1%/2%/3%/4%/5% 향상된다.","increasing her Marksmen's attack by 1%/2%/3%/4%/5% for every 3 attacks."]},
 "norah|Momentum":{k:"by",t:"lancer",q:["창병이 5번 공격할 때마다","every 5 attack made by lancer"]},
 "sonya|Bounty Temptation":{k:"by",t:"lancer",q:["휘하의 창병이 2회 공격할 때마다","her Lancers deal 15%/30%/45%/60%/75% more damage every 2 attacks"]},
 "eleonora|Soaring Flame":{k:"by",t:"infantry",q:["엘레오노라가 이끄는 방패병이 5회 공격할 때마다","every 5 attacks made by Infantry"]},
 "gisela|Scavengeworks":{k:"by",t:"infantry",q:["기젤라 휘하의 방패병이 공격 시 40% 확률로","Infantry under Gisela's command have a 40% chance"]},
 "hank|Flying Sparks":{k:"by",t:"infantry",q:["행크 휘하의 방패병이 5회 공격할 때마다","For every 5 attacks Hank's Infantry perform"]},
 "aiden|Starfire Wall":{k:"by",t:"infantry",q:["에이단 휘하의 방패병이 공격 시 40% 확률로","Infantry under Aiden's command have a 40% chance"]},
 "vulcanus|True Strike":{k:"free",t:"marksman",q:["적군 방패병 및 창병의 방어력이 12%/24%/36%/48%/60% 감소하고, 아군 궁병의 공격력이 12%/24%/36%/48%/60% 증가한다.",
   "reduce enemy Infantry and Lancer Defense by 12%/24%/36%/48%/60% for 3 turns and increase our Marksmen's Attack by 12%/24%/36%/48%/60% for 1 turn."]}};
// 위키 가이드 「Lineup Guide For Expedition」 의 한 구절 — [영어 원문 글자 그대로, 우리 한국어 옮김]. #soloWiki 카드 전용.
const SOLO_WQ={
 best:["use heroes that provide the best stats. The game will automatically select the three strongest heroes for you, one of each type. This is usually the best lineup for you.",
   "스탯이 가장 좋은 영웅을 쓰세요. 게임이 병종마다 하나씩, 가장 강한 영웅 셋을 자동으로 골라 줍니다. 대개 그게 가장 좋은 편성입니다."]};
// 출처 링크 — Ton 은 영상 하나, 위키는 넷. [글자, 주소(, 한국어판 주소)]
const SOLO_SRC={
 ton:["Ton's video","https://youtu.be/08Ba4gf5MZw"],
 wikiH:["Heroes","https://www.whiteoutsurvival.wiki/heroes/","https://www.whiteoutsurvival.wiki/ko/heroes/"],
 wikiT:["Server Timeline/Age","https://www.whiteoutsurvival.wiki/server-timeline-age/"],
 wikiL:["Lineup Guide For Expedition","https://www.whiteoutsurvival.wiki/lineup-guide-for-expedition/"],
 wikiF:["Fire Crystal Troop Stats","https://www.whiteoutsurvival.wiki/fire-crystal-troop-stats/"]};

// ── Ton 시트의 편성 행 ───────────────────────────────────────────
// EN 툴 둘("Gen 1~9" · "Gen 10+")의 편성 행을 그대로 옮겼다 (2026-09-12, CSV 수집 · 2026-11-10 재수집:
//   Gen 5 헥터/로건·노라·진먼 행 제시*→서윤 · Gen 5 헥터·노라·린 50/20/30 신설 · Gen 7 궁병 리더에 웨인 추가 · Gen 13 5행 신설).
//   g  = 세대 · l = 리더 [보병[], 창병[], 궁병[]] (슬래시 대안을 배열로 다 담았다)
//   rs = 라벨에 적힌 병비 **전부** ("60/40 or 60/30/10" 이면 둘 다)
//   j  = 조이너 **칸 단위** [[칸1 후보], [칸2 후보], …]
//   meta:1 = 시트 라벨이 "META - …" 로 시작하는 행 (시트가 스스로 현재 주류라고 표시한 것)
//        시트가 "Jessie*" 라고 적은 건 **한 칸**이고 그 칸의 후보가 제시/제셀/제로니모 셀이다.
//        평평하게 펌치면 제시와 제셀을 둘 다 넣어도 "시트대로"가 돼버린다 — 그러면 이 기능이
//        해결하려던 문제(같은 칸을 중복으로 잡는 것)를 그대로 놓친다.
//
// ⚠️ **시트가 한 입력에 답을 둘 적어 둔 자리가 있다.** 리더도 병비도 같은데 조이너 칸이
//    다른 행이 둘 있는 경우다(2026-09-13 CSV 재파싱에서 발견):
//      · g8  60/40/0  가토·소냐·브레들리 — 시트 Defense 행과 Offense 행에 둘 다 걸린다
//      · g12 60/20/20 헤르보르·로이드·리지아 — 둘 다 Defense 인데 답이 다르다(하나가 META)
//    **공/수 라벨로는 못 가른다** — 전무 side 는 영웅에 붙어 있어서 같은 3인조는 같은 side 다.
//    게다가 전무(위젯)는 SkillMod 칸에 안 들어가므로 공/수는 조이너 순위를 바꾸지 않는다.
//    그래서 mode 를 싣지 않는다. 대신 `matchComps()` 가 걸리는 행을 **전부** 돌려주고
//    화면이 "시트가 답을 둘 적어 뒀다"고 그대로 드러낸다. 우리가 고르지 않는다.
//
// ⚠️ **이 배열은 시트 행 순서 그대로 유지한다.** 세대·병비·META 로도 안 갈리는 동률이 남으면
//    마지막 타이브레이크가 **배열 순서**이고(안정 정렬), 화면은 그걸 "시트에 먼저 적힌 행"이라고
//    설명한다. 순서를 흐트러뜨리면 그 설명이 거짓이 된다. 실제로 g12 META 행을 복원할 때
//    쌍둥이 바로 뒤에 끼워 넣었다가 시트 순서와 어긋나서 되돌렸다(2026-09-13).
//
// 쓰는 곳 (2026-11-11 개편 뒤): ① 화면의 「📋 Ton 시트 조합」 카드가 걸리는 행을 **원문 그대로** 싣는다(render.js `sheetBlock`).
// ② 동률 타이브레이크 `sheetUse` 가 근처 세대 행의 `j` 를 센다(이 입력에 걸리는 행은 빼고). 그게 전부다 —
// **계산 추천(#rec · #recAll)은 걸리는 행의 칸을 보지 않는다.** 예전의 "시트 칸을 따라 채운다"(SHEET_EDGE · fillCells)는 없어졌다.
//
// 필드 — 전부 data.xlsx 에서 기계적으로 옮긴 것이고 `test/fixtures-sheet.mjs`(TSV 원문 사본)와 unit.mjs 가 한 행씩 대조한다:
//   l   리더 3자리(칸마다 대안 포함)        rs  라벨에 적힌 병비 전부(보/창/궁)        lb  행 라벨 원문        c  Comments 열 원문
//   j   Joiner #1~#4 — **칸 단위**다. 한 칸에 이름이 여럿이면(제시* = 제시·제셀·제로니모) 배열에 다 들어간다
//   jx  {칸 인덱스: 시트 원문 표기} — 이름 하나가 여러 영웅으로 **펴진** 칸에만 단다. `Jessie*` · `Sergey**` 는 시트 범례대로 편 것이고,
//       별표 없는 `Jessie`(4칸) · `Jessie**`(1칸) · `Jessies`(1칸)도 같은 칸으로 읽었다 — **이건 우리 해석이라 화면이 원문 표기를 같이 싣는다.**
//       `Mia/Reina` · `Norah/Patrick` 처럼 시트가 이름을 직접 나열한 칸에는 안 단다(화면에 보이는 것이 곧 원문이다).
//   alt Alternative #1~#3 중 **영웅 이름이 적힌 칸**        ax  {alt 인덱스: 시트 원문 표기} — jx 와 같은 규칙
//   ao  Alternative 칸을 시트 순서 그대로 — 숫자는 alt 인덱스, 문자열은 `"or 25%"`(29칸) · `"20% ones"`(1칸) 같은 **자유 문구 원문**.
//       자유 문구는 영웅 이름이 아니라 스킬 계열을 가리키므로 **영웅 id 로 옮기지 않는다**(옮기면 시트에 없는 이름을 지어내는 셈이다).
//       자유 문구가 없는 행에는 ao 가 없다(alt 순서 그대로).
//   meta 라벨이 META 로 시작하는 행
// `alt` · `ao` · `c` 는 **판정에 일절 안 쓴다** — `matchComps` 도 계산 추천도 안 본다. 시트 카드가 보여 주기만 한다.
// 시트가 대안 칸 안에서 순서를 매기지 않았으므로 우리도 매기지 않는다.
// ⚠️ 규모를 기억으로 적지 말 것 — "대체 칸 2개만 뺐다"(실제 28) · "노라 하나뿐"(패트릭도) 같은 실수를 여러 번 했다. unit.mjs 가 센다.
const SHEET_COMPS = [
 {g:1,l:[["jeronimo"],["molly"],["zinman"]],rs:[[60,40,0],[60,10,30],[50,20,30]],j:[["lingxue"],["patrick"],["patrick"],["lumak"]],alt:[["jessie","jasser","jeronimo"],["seoyoon"]],ax:{0:"Jessie*"},lb:"Defense - 60/40/0 or 60/10/30 or 50/20/30",c:"Jeronimo is Jessie + Seyoon already so stacking happens"},
 {g:1,l:[["jeronimo"],["molly"],["zinman"]],rs:[[50,20,30],[30,20,50]],j:[["lingxue"],["patrick"],["patrick"],["lumak"]],alt:[["jessie","jasser","jeronimo"],["seoyoon"]],ax:{0:"Jessie*"},lb:"Offense - 50/20/30 or 30/20/50",c:"Jeronimo is Jessie + Seyoon already so stacking happens"},
 {g:2,l:[["flint"],["philly"],["zinman"]],rs:[[60,40,0],[60,10,30],[50,20,30]],j:[["patrick"],["jessie","jasser","jeronimo"],["seoyoon"],["sergey","bahiti","lumak"]],jx:{1:"Jessie*",3:"Sergey**"},alt:[["patrick"],["jessie","jasser","jeronimo"]],ax:{1:"Jessie*"},lb:"Defense - 60/40/0 or 60/10/30 or 50/20/30"},
 {g:2,l:[["jeronimo"],["philly"],["alonso"]],rs:[[50,20,30],[30,20,50]],j:[["patrick"],["jessie","jasser","jeronimo"],["seoyoon"],["zinman"]],jx:{1:"Jessie*"},alt:[["patrick"]],lb:"Offense - 50/20/30 or 30/20/50",ao:[0,"20% ones"],c:"Jeronimo is Jessie + Seyoon already so stacking happens"},
 {g:3,l:[["logan"],["philly"],["zinman"]],rs:[[60,40,0],[60,30,10]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["seoyoon"]],jx:{2:"Jessie*"},lb:"Defense - 60/40 or 60/30/10"},
 {g:3,l:[["jeronimo"],["mia"],["greg"]],rs:[[50,20,30],[30,20,50]],j:[["jessie","jasser","jeronimo"],["seoyoon"],["philly"],["patrick"]],jx:{0:"Jessie*"},alt:[["zinman"]],lb:"Offense - 50/20/30 or 30/20/50",c:"Jeronimo is Jessie + Seyoon already so stacking happens"},
 {g:3,l:[["jeronimo"],["mia"],["greg","alonso"]],rs:[[60,40,0],[40,60,0]],j:[["jessie","jasser","jeronimo"],["seoyoon"],["philly"],["patrick"]],jx:{0:"Jessie*"},alt:[["zinman"]],lb:"Offense - 60/40/0 or 40/60/0",c:"Jeronimo is Jessie + Seyoon already so stacking happens"},
 {g:3,l:[["logan"],["philly"],["greg"]],rs:[[50,20,30]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["seoyoon"]],jx:{2:"Jessie*"},alt:[["zinman"]],lb:"Defense - 50/20/30"},
 {g:4,l:[["ahmose","logan"],["reina"],["lynn"]],rs:[[60,40,0],[60,30,10],[50,20,30]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["seoyoon"]],jx:{2:"Jessie*"},alt:[["zinman"],["philly"]],lb:"Defense - 60/40/0 or 60/30/10 or 50/20/30"},
 {g:4,l:[["jeronimo"],["reina"],["greg"]],rs:[[50,20,30],[30,20,50]],j:[["mia"],["philly"],["patrick"],["zinman"]],alt:[["jessie","jasser","jeronimo"],["seoyoon"]],ax:{0:"Jessie*"},lb:"Offense - 50/20/30 or 30/20/50",c:"Jeronimo is Jessie + Seyoon already"},
 {g:4,l:[["jeronimo"],["mia"],["greg","alonso"]],rs:[[48,4,48],[40,10,50]],j:[["patrick"],["philly"],["zinman"],["reina"]],alt:[["jessie","jasser","jeronimo"],["seoyoon"]],ax:{0:"Jessie*"},lb:"Offense - 48/4/48 or 40/10/50",c:"Jeronimo is Jessie + Seyoon already"},
 {g:4,l:[["jeronimo"],["reina","mia"],["greg"]],rs:[[60,40,0],[40,60,0]],j:[["patrick"],["philly"],["zinman"],["mia","reina"]],alt:[["jessie","jasser","jeronimo"],["seoyoon"]],ax:{0:"Jessie*"},lb:"Offense - 60/40/0 or 40/60/0",c:"ONLY 1 Mia, do not stack here. Jeronimo is Jessie + Seyoon already"},
 {g:4,l:[["ahmose","logan"],["molly","philly"],["lynn"]],rs:[[50,2,48]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["seoyoon"]],jx:{2:"Jessie*"},alt:[["zinman"]],lb:"Defense - 50/2/48"},
 {g:5,l:[["hector","logan"],["norah"],["zinman"]],rs:[[60,40,0]],j:[["mia"],["patrick"],["seoyoon"],["philly"]],lb:"Defense - 60/40/0",ao:["or 25%"]},
 {g:5,l:[["jeronimo"],["reina"],["gwen"]],rs:[[50,20,30],[30,20,50]],j:[["mia"],["jessie","jasser","jeronimo"],["seoyoon"],["norah"]],jx:{1:"Jessie*"},alt:[["patrick"],["philly"]],lb:"Offense - 50/20/30 or 30/20/50"},
 {g:5,l:[["jeronimo"],["mia"],["gwen"]],rs:[[48,4,48],[40,10,50]],j:[["norah"],["norah"],["norah"],["patrick"]],alt:[["philly"]],lb:"Offense - 48/4/48 or 40/10/50",c:"Alternative joiners choice: Jessie, Seeyoon, 2xPatrick"},
 {g:5,l:[["jeronimo"],["norah"],["greg"]],rs:[[60,40,0],[40,60,0]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["philly"]],jx:{2:"Jessie*"},alt:[["zinman"]],lb:"Offense - 60/40/0 or 40/60/0"},
 {g:5,l:[["logan"],["norah"],["greg"]],rs:[[60,40,0]],j:[["mia"],["norah"],["jessie","jasser","jeronimo"],["philly"]],jx:{2:"Jessie*"},alt:[["norah"]],lb:"Defense - 60/40/0",ao:[0,"or 25%"],c:"Added 19h of July 2026, based on viewer's reports"},
 {g:5,l:[["hector"],["norah"],["lynn"]],rs:[[50,20,30]],j:[["mia"],["patrick"],["philly"],["jessie","jasser","jeronimo"]],jx:{3:"Jessie"},alt:[["norah"]],lb:"Defense - 50/20/30",ao:[0,"or 25%"]},
 {g:6,l:[["wuming"],["norah"],["zinman"]],rs:[[60,40,0]],j:[["renee"],["mia"],["patrick"],["jessie","jasser","jeronimo"]],jx:{3:"Jessie*"},alt:[["wuming"]],lb:"Defense - 60/40/0",c:"Wu Ming to counter his skills damages"},
 {g:6,l:[["jeronimo"],["renee"],["gwen"]],rs:[[50,20,30],[30,20,50]],j:[["jessie","jasser","jeronimo"],["seoyoon"],["mia"],["norah"]],jx:{0:"Jessie*"},alt:[["patrick"],["wuming"]],lb:"Offense - 50/20/30 or 30/20/50",c:"Jeronimo is Jessie + Seyoon already so stacking happens. Wu Ming to counter his skills damages"},
 {g:6,l:[["jeronimo","hector"],["mia"],["wayne","gwen"]],rs:[[48,4,48],[40,10,50]],j:[["norah"],["norah"],["norah"],["norah","patrick"]],lb:"Offense - 48/4/48 or 40/10/50",ao:["or 25%"],c:"Alternative joiners choice: Jessie, Seeyoon, 2xPatrick. Wu Ming to counter his skills damages"},
 {g:6,l:[["jeronimo"],["renee"],["greg"]],rs:[[60,40,0],[40,60,0]],j:[["mia"],["patrick"],["jessie","jasser","jeronimo"],["wuming"]],jx:{2:"Jessie**"},alt:[["wuming"]],lb:"Offense - 60/40/0 or 40/60/0",ao:["or 25%",0],c:"Jeronimo is Jessie + Seyoon already so stacking happens. Wu Ming to counter his skills damages"},
 {g:6,l:[["logan"],["philly"],["wayne"]],rs:[[45,5,50],[40,0,60]],j:[["norah"],["norah"],["norah"],["norah","patrick"]],meta:1,alt:[["wuming"]],lb:"META - Defense - 45/5/50 or 40/0/60",ao:["or 25%",0]},
 {g:6,l:[["hector"],["norah"],["wayne"]],rs:[[45,15,40]],j:[["mia"],["patrick"],["philly"],["lynn"]],alt:[["wuming"]],lb:"NEW - Defense 45/15/40",ao:["or 25%",0]},
 {g:6,l:[["hector"],["molly"],["wayne"]],rs:[[50,0,50]],j:[["mia"],["patrick"],["norah"],["norah"]],alt:[["norah"],["wuming"]],lb:"Defense - 50/0/50",ao:[0,"or 25%",1]},
 {g:7,l:[["edith"],["gordon"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["reina"],["jessie","jasser","jeronimo"]],jx:{3:"Jessie"},alt:[["wuming"]],lb:"Defense - 60/40/0",ao:["or 25%",0],c:"Little skills damage, Reina is okay"},
 {g:7,l:[["edith"],["molly","philly"],["bradley","wayne"]],rs:[[40,0,60],[48,4,48]],j:[["mia"],["norah"],["norah"],["lynn"]],lb:"Defense - 40/0/60 or 48/4/48",ao:["or 25%"]},
 {g:7,l:[["jeronimo","edith"],["mia"],["bradley"]],rs:[[48,4,48],[40,10,50]],j:[["norah"],["norah"],["norah"],["patrick"]],alt:[["philly"]],lb:"Offense - 48/4/48 or 40/10/50",ao:[0,"or 25%"]},
 {g:8,l:[["gatot"],["sonya"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["patrick"],["mia"],["hendrik"]],alt:[["wuming"]],lb:"Defense - 60/40/0",ao:["or 25%",0],c:"Seo type of skills (attack up) have overlap with Bradley. Wu Ming against high skill damage can be considered"},
 {g:8,l:[["gatot"],["molly","philly"],["bradley"]],rs:[[40,0,60],[48,4,48]],j:[["mia"],["patrick"],["norah"],["lynn"]],lb:"Defense - 40/0/60 or 48/4/48",ao:["or 25%"]},
 {g:8,l:[["edith","jeronimo"],["mia"],["hendrik"]],rs:[[48,4,48],[40,0,60]],j:[["norah"],["norah"],["jessie","jasser","jeronimo"],["seoyoon"]],jx:{2:"Jessie"},alt:[["norah"],["wuming"]],lb:"Offense - 48/4/48 or 40/0/60",ao:["or 25%",0,1],c:"Wu Ming against high skill damage can be considered"},
 {g:8,l:[["edith","gatot"],["sonya"],["bradley"]],rs:[[60,40,0],[40,60,0]],j:[["renee"],["mia"],["hendrik"],["jessie","jasser","jeronimo"]],jx:{3:"Jessie"},alt:[["wuming"]],lb:"Offense - 60/40/0 or 40/60/0",ao:["or 25%",0],c:"Wu Ming against high skill damage can be considered"},
 {g:8,l:[["jeronimo"],["gordon"],["bradley"]],rs:[[60,40,0],[40,60,0]],j:[["renee"],["mia"],["hendrik"],["patrick"]],alt:[["wuming"]],lb:"Offense - 60/40/0 or 40/60/0",ao:["or 25%",0],c:"Wu Ming against high skill damage can be considered"},
 {g:8,l:[["jeronimo"],["mia"],["bradley"]],rs:[[48,4,48]],j:[["norah"],["norah"],["norah"],["hendrik"]],lb:"Offense - 48/4/48",ao:["or 25%"],c:"For Dolphins on a budget built for 48/4/48."},
 {g:9,l:[["magnus"],["sonya"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["patrick"],["hendrik"]],alt:[["wuming"],["gatot"]],lb:"Defense - 60/40/0",ao:["or 25%",0,1],c:"Seo type of skills (attack up) have overlap with Magnus & Bradley"},
 {g:9,l:[["magnus"],["molly","philly"],["bradley","xura"]],rs:[[40,0,60],[48,4,48]],j:[["mia"],["patrick"],["norah"],["lynn"]],alt:[["gatot"]],lb:"Defense - 40/0/60 or 48/4/48",ao:["or 25%",0]},
 {g:9,l:[["magnus"],["mia"],["hendrik"]],rs:[[48,4,48],[40,10,50],[40,0,60]],j:[["norah"],["norah"],["norah"],["patrick"]],alt:[["norah"],["gatot"]],lb:"Offense - 48/4/48 or 40/10/50 or 40/0/60",ao:[0,"or 25%",1]},
 {g:9,l:[["magnus"],["fred"],["bradley"]],rs:[[60,40,0],[40,60,0]],j:[["renee"],["mia"],["patrick"],["hendrik"]],alt:[["wuming"],["gatot"]],lb:"Offense - 60/40/0 or 40/60/0",ao:["or 25%",0,1],c:"Wu Ming against high skill damage can be considered"},
 {g:10,l:[["gregory"],["freya"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["patrick"],["hendrik"]],alt:[["wuming"],["gatot"]],lb:"Defense - 60/40/0",ao:["or 25%",0,1],c:"Bradley, Gregory has Seeyoon kind of skills so to avoid Attack up skills"},
 {g:10,l:[["gregory"],["molly","philly"],["bradley","xura"]],rs:[[40,2,58],[48,4,48]],j:[["mia"],["norah"],["hendrik"],["patrick"]],alt:[["gatot"]],lb:"Defense - 40/2/58 or 48/4/48",ao:["or 25%",0]},
 {g:10,l:[["gregory"],["mia"],["blanchette"]],rs:[[48,4,48],[40,10,50]],j:[["norah"],["norah"],["hendrik"],["patrick"]],alt:[["norah"],["gatot"]],lb:"Offense - 48/4/48 or 40/10/50",ao:[0,"or 25%",1]},
 {g:10,l:[["gregory"],["fred"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["hendrik"],["patrick"]],alt:[["wuming"],["gatot"]],lb:"Offense - 60/40/0",ao:["or 25%",0,1],c:"Wu Ming against high skill damage can be considered"},
 {g:11,l:[["eleonora"],["lloyd"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["hendrik"],["reina"]],alt:[["gatot"],["wuming"]],lb:"Defense - 60/40/0",ao:[0,"or 25%",1],c:"No Patrick as Eleonora has Health already. Wu Ming decent against Rufus"},
 {g:11,l:[["eleonora"],["molly","philly"],["xura"]],rs:[[40,2,58],[48,4,48]],j:[["mia"],["norah"],["hendrik"],["reina"]],alt:[["gatot"],["wuming"]],lb:"Defense - 40/2/58 or 48/4/48",ao:[0,"or 25%",1],c:"No Patrick as Eleonora has Health already. *Reina is no Rufus but Xura"},
 {g:11,l:[["eleonora"],["mia"],["rufus"]],rs:[[48,4,48],[40,10,50]],j:[["norah"],["norah"],["hendrik"],["gatot"]],alt:[["wuming"]],lb:"Offense - 48/4/48 or 40/10/50",ao:[0,"or 25%"],c:"No Patrick as Eleonora has Health already. Wu Ming decent against Rufus"},
 {g:11,l:[["eleonora"],["lloyd","fred"],["bradley"]],rs:[[60,40,0]],j:[["renee"],["mia"],["hendrik"],["reina"]],alt:[["gatot"],["wuming"]],lb:"Offense & Defense - 60/40/0",ao:[0,"or 25%",1],c:"No Patrick as Eleonora has Health already. Wu Ming decent against Rufus"},
 {g:12,l:[["herbjorg"],["lloyd"],["bradley"]],rs:[[60,40,0]],j:[["mia"],["renee"],["patrick"],["hendrik"]],alt:[["gatot"]],lb:"Lancers Defense - 60/40/0",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["lloyd"],["ligeia"]],rs:[[60,20,20]],j:[["mia"],["patrick"],["norah"],["seoyoon"]],alt:[["gatot"],["norah"]],lb:"Mix Defense - 60/20/20",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["molly","philly"],["ligeia"]],rs:[[50,2,48]],j:[["mia"],["patrick"],["norah"],["gatot"]],alt:[["norah"]],lb:"Marksmen Defense - 50/2/48",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["lloyd"],["ligeia"]],rs:[[50,10,40]],j:[["mia"],["patrick"],["norah"],["gatot"]],alt:[["seoyoon"]],lb:"Mix Defense - 50/10/40",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["mia"],["rufus"]],rs:[[48,4,48]],j:[["patrick"],["hendrik"],["norah"],["gatot"]],alt:[["norah"]],lb:"Marksmen Offense - 48/4/48",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["karol"],["rufus"]],rs:[[50,10,40]],j:[["mia"],["patrick"],["hendrik"],["norah"]],meta:1,alt:[["norah"]],lb:"META - Mix Offense - 50/10/40",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 {g:12,l:[["herbjorg"],["karol"],["bradley","greg"]],rs:[[60,40,0]],j:[["mia"],["renee"],["gatot"],["hendrik"]],alt:[["patrick"]],lb:"Lancers Offense - 60/40/0",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 // 시트 Gen 12 의 **마지막 행** "META - Mix Defense - 60/20/20". 위 60/20/20 행과 리더·병비가
 // 같고 조이너만 다르다 — 2026-09-12 수집 때 중복으로 오분류해서 빠져 있었다(2026-09-13 발견).
 {g:12,l:[["herbjorg"],["lloyd"],["ligeia"]],rs:[[60,20,20]],j:[["mia"],["gatot"],["patrick"],["seoyoon"]],meta:1,alt:[["norah"]],lb:"META - Mix Defense - 60/20/20",c:"To test: Wu Ming (double effect with Hervor to counter Ligeia)"},
 // ── Gen 13 (2026-11-10 시트 신설 · Ton 작업 중이라 빈칸이 있다) ──
 // 시트가 비워 둔 조이너 칸은 **싣지 않는다**(칸이 넷보다 적다) — 시트 카드는 그 자리를 "시트 빈칸" 으로 보여 주고 지어내지 않는다.
 // "50/5-10/40-45" 는 양 끝을 둘 다 rs 에 넣었다(중간값 50/7.5/42.5 도 COMP_TOL 안이다).
 {g:13,l:[["gisela"],["flora"],["vulcanus"]],rs:[[60,40,0]],j:[["hendrik"],["patrick"],["renee"]],lb:"Defense - 60/40/0"},
 {g:13,l:[["gisela"],["karol"],["vulcanus"]],rs:[[50,10,40]],j:[["mia"],["hendrik"],["patrick"]],meta:1,alt:[["wuming"],["norah"]],lb:"META - Mix Offense - 50/10/40"},
 {g:13,l:[["gisela"],["mia"],["vulcanus"]],rs:[[48,4,48],[40,10,50]],j:[["hendrik"],["patrick"]],alt:[["wuming"],["norah"]],lb:"Offense - 48/4/48 or 40/10/50"},
 {g:13,l:[["gisela"],["karol"],["greg","bradley"]],rs:[[60,40,0]],j:[["mia"],["hendrik"],["patrick"],["renee"]],lb:"Offense - 60/40/0",c:"No Patrick if Greg"},
 {g:13,l:[["gisela"],["flora"],["ligeia"]],rs:[[50,5,45],[50,10,40]],j:[["patrick"],["seoyoon"],["jessie","jasser","jeronimo"]],jx:{2:"Jessies"},meta:1,alt:[["wuming"],["norah"]],lb:"META - Mix Defense - 50/5-10/40-45"},
];

// ── 시트 원문 필드 (2026-11-11) ──
// SHEET_COMPS 각 행의 lb(행 라벨) · ao(Alternative #1~#3 을 시트 순서 그대로 — 숫자는 alt 의 인덱스, 문자열은 "or 25%" 같은 자유 문구) ·
// c(Comments 열)는 data.xlsx 에서 기계적으로 옮긴 **원문 그대로**다. 판정에는 쓰지 않는다 — 화면의 「📋 Ton 시트」 카드가 보여 주기만 한다.
// 아래는 그 비고의 한국어 옮김이다. 키는 시트 원문 문자열 전체. 뜻이 갈릴 수 있는 문장이 있어 화면은 원문을 항상 같이 싣는다.
// ⚠️ 원문이 밝히지 않은 것을 옮김이 단정하지 않는다 — "his skills damages" 의 his 가 누구인지, "Little skills damage" 가 누구 쪽 얘기인지
//    시트는 적지 않았다. 옮김도 거기서 멈춘다(2026-11-11 리뷰).
const SHEET_NOTE_KO = {
 "Jeronimo is Jessie + Seyoon already so stacking happens":"제로니모가 이미 제시 + 서윤 효과를 갖고 있어 겹칩니다(스택 발생).",
 "Jeronimo is Jessie + Seyoon already":"제로니모가 이미 제시 + 서윤 효과를 갖고 있습니다.",
 "ONLY 1 Mia, do not stack here. Jeronimo is Jessie + Seyoon already":"미아는 1명만 — 여기서는 겹쳐 넣지 마세요. 제로니모가 이미 제시 + 서윤 효과를 갖고 있습니다.",
 "Alternative joiners choice: Jessie, Seeyoon, 2xPatrick":"대안 조이너 구성: 제시, 서윤, 패트릭 2명.",
 "Added 19h of July 2026, based on viewer's reports":"2026년 7월 19일 추가 — 시청자 제보 기반.",
 "Wu Ming to counter his skills damages":"무명은 스킬 데미지를 카운터하는 용도입니다.",
 "Jeronimo is Jessie + Seyoon already so stacking happens. Wu Ming to counter his skills damages":"제로니모가 이미 제시 + 서윤 효과를 갖고 있어 겹칩니다(스택 발생). 무명은 스킬 데미지를 카운터하는 용도입니다.",
 "Alternative joiners choice: Jessie, Seeyoon, 2xPatrick. Wu Ming to counter his skills damages":"대안 조이너 구성: 제시, 서윤, 패트릭 2명. 무명은 스킬 데미지를 카운터하는 용도입니다.",
 "Little skills damage, Reina is okay":"스킬 데미지 적음, 레이나도 괜찮음.",   // 원문이 쉼표로만 이었다 — "적어서" 로 이으면 인과를 지어낸다
 "Seo type of skills (attack up) have overlap with Bradley. Wu Ming against high skill damage can be considered":"서윤류 스킬(공격력↑)은 브레들리와 겹칩니다. 상대 스킬 데미지가 높으면 무명을 고려할 수 있습니다.",
 "Wu Ming against high skill damage can be considered":"상대 스킬 데미지가 높으면 무명을 고려할 수 있습니다.",
 "For Dolphins on a budget built for 48/4/48.":"48/4/48 로 맞춘 저예산 중과금(돌고래) 유저용.",
 "Seo type of skills (attack up) have overlap with Magnus & Bradley":"서윤류 스킬(공격력↑)은 마그누스·브레들리와 겹칩니다.",
 "Bradley, Gregory has Seeyoon kind of skills so to avoid Attack up skills":"브레들리·그레고리가 서윤류 스킬을 갖고 있으니 공격력↑ 스킬은 피하세요.",
 "No Patrick as Eleonora has Health already. Wu Ming decent against Rufus":"엘레오노라가 이미 체력을 갖고 있어 패트릭은 넣지 않습니다. 무명은 루퍼스 상대로 쓸 만합니다.",
 "No Patrick as Eleonora has Health already. *Reina is no Rufus but Xura":"엘레오노라가 이미 체력을 갖고 있어 패트릭은 넣지 않습니다. 별표(*)가 붙은 둘째 문장(레이나 · 루퍼스 · 쇠라)은 뜻이 분명하지 않아 옮기지 않았습니다 — 원문을 보세요.",   // "일 때" 같은 조건을 지어내지 않는다
 "To test: Wu Ming (double effect with Hervor to counter Ligeia)":"테스트 필요: 무명 (헤르보르와 이중 효과로 리지아 카운터).",
 "No Patrick if Greg":"그렉을 쓰면 패트릭은 넣지 않습니다."
};
// 시트 두 탭(Gen 1~9 · Gen 10+) 머리의 지침과 범례 — **원문 한 줄 = 항목 하나** + 한국어 옮김. 화면 「📜 시트 머리말」 접기에 싣는다.
// 원문은 test/fixtures-sheet.mjs 의 SHEET_HEAD 에 있는 줄 그대로여야 한다(unit.mjs 가 대조한다 — 오타 "This joiners" · "ENNEMIE'S" 도 그대로다).
const SHEET_TIPS = [
 ["This joiners are GENERIC suggestions.","이 조이너들은 일반적인 제안입니다."],
 ["Here are some pointers to pick the right joiners beyond these suggestions","이 제안을 넘어 알맞은 조이너를 고르는 지침은 다음과 같습니다."],
 ["1) The right joiners are adjusted based on your OWN rally (Heroes & Troop ratio)","1) 알맞은 조이너는 내 랠리(영웅·병비)에 따라 달라집니다."],
 ["2) The right joiners are adjusted based on your ENNEMIE'S rally (Heroes & Troop ratio, & their joiners)","2) 알맞은 조이너는 상대 랠리(영웅·병비·상대 조이너)에 따라서도 달라집니다."],
 ["3) Different joiners can be selected if you are WEAKER or STRONGER than your opponent (ie: % based joiners to try to get lucky if you are weaker)","3) 상대보다 약한지 강한지에 따라 다른 조이너를 고를 수 있습니다(예: 약할 때는 확률형 조이너로 운을 노린다)."],
 ["4) The intensity of the combat can also impact the joiners you choose (less variety, more stacking of the us if no time to properly swap)","4) 전투의 긴박함도 선택에 영향을 줍니다(제대로 바꿀 시간이 없으면 다양성이 줄고 같은 영웅을 더 겹치게 됩니다)."],
 ["5) Mixing 4 different joiners is often FAR better than stacking the same one 4 times","5) 서로 다른 조이너 4명을 섞는 것이 같은 영웅을 4번 겹치는 것보다 대개 훨씬 낫습니다."],
 ["6) 20% skill joiners, are often NOT the best choices, but can be still be effective against ennemies stacking 4 times the same heroes","6) 20% 스킬 조이너는 대개 최선이 아니지만, 같은 영웅을 4번 겹치는 상대에게는 여전히 효과적일 수 있습니다."],
 ["7) A LOT more variations are possible, let's use the YouTube comments to update these tables based on real working strategies","7) 훨씬 많은 변형이 가능합니다 — 실제로 통하는 전략을 유튜브 댓글로 모아 이 표를 갱신합니다."],
 ["8) In some alliances, for more casual players, 4 different joiners might be a lot. You can do 2 times the same ones, like 2xJessie and 2xSeeyoon to make it easier","8) 캐주얼한 연맹에서는 서로 다른 조이너 4명이 부담일 수 있습니다. 제시 2 + 서윤 2 처럼 같은 영웅을 두 번씩 써서 쉽게 할 수 있습니다."],
 ["9) This is for RALLIES (Offense) and GARRISON (Defense). It is NOT for BEAR!","9) 이 표는 랠리(공격)와 개리슨(수비)용입니다. 곰 사냥용이 아닙니다!"],
 ["T12 CHANGES for Gen 10 and Beyond: ALWAYS have at least 1 lancers on up to 8 players in your Marksmen ratios to trigger Lancers T12 skills","Gen 10 이상의 T12 변경: 궁병 위주 병비에서도 창병 T12 스킬이 발동하도록, 최대 8명의 참여자가 반드시 창병을 1 이상씩 넣게 하세요."],
 ["*Jessie = Jessie, Jasser or Jeronimo","범례 — *제시 = 제시, 제셀 또는 제로니모"],
 ["**Sergey = Bahiti, Lumak Bokan","범례 — **세르게이 = 바히티, 룸 보겐"]
];
