/* =============================================================================
   svs-data.js — SvS 캐슬 전투 지도 · 랠리 트래커 상수
   -----------------------------------------------------------------------------
   (i18n.js 가 앞이므로 이 파일에서 L() 사용 가능)

   ⚠️ 이 탭의 수치는 전부 여기에 있다. svs-engine.js 에는 모델 상수를 적지 않는다.

   근거가 서로 다른 값이 섞여 있으므로 값마다 출처를 적는다.
   · 사용자 결정(2026-11-14)   집결 5분 고정 · 행군 시간은 수기 보정 · 캐슬 도착을 추적
   · WoS Guru 맵 표시값        캐슬 한 변 = 도시 6칸 · 행군 추정식의 두 상수
   · 우리가 고른 값            카운터 간격 기본값 · 화면 문턱(곧/지금/카드 유지)
============================================================================= */

/* --- 랠리 ------------------------------------------------------------------
   랠리 = 집결 + 행군. 집결은 5분 고정으로 계산한다(사용자 결정).
   행군 시간은 버프·계정 상태에 따라 달라서 도시마다 수기로 보정한다. */
const SVS_GATHER = 300;      // 집결 시간(초)
const SVS_MS = 1000;         // 초 → ms

/* --- 지도 격자 --------------------------------------------------------------
   캐슬은 가운데 6×6칸, 그 둘레로 줄이 붙는다. 한 칸 = 도시 하나.
   캐슬 한 변이 도시 6칸이라는 비율은 WoS Guru 「SvS Castle Planner」 맵을 따랐다
   (게임에서 직접 잰 것이 아니다). 줄 수는 화면에 그릴 범위일 뿐이다. */
const SVS_CASTLE = 6;        // 캐슬 한 변(칸)
const SVS_ROWS = 6;          // 캐슬 둘레에 그리는 줄 수
const SVS_ROWS_MAIN = 4;     // 안쪽 줄 — 그 바깥은 흐리게 그린다(표시만 다르다)

/* --- 행군 시간 추정 ----------------------------------------------------------
   추정(초) = T0 + K × (칸 중심에서 캐슬 중심까지 거리, 칸) ÷ (1 + 속도 버프)

   ⚠️ 게임 공식이 아니다. WoS Guru 맵이 도시에 띄우는 「캐슬까지 행군」 값 10개 점
      (성벽 1~3줄의 44·47·52 / 55·57·61 / 65·67·71초, 모서리 59초)에 맞춘 근사다.
      버프 없음 10점은 전부 재현되고, 버프 10/25/55% 표시값은 ±1초 안이다
      (test/svs-unit.mjs 의 SVS_REF 가 그 점들이다).
      실제 행군 시간은 버프·계정 상태에 따라 다르다 → 화면은 "추정" 이라고 적고,
      도시마다 실측값을 넣으면 그 값이 추정을 덮는다. */
const SVS_T0 = 5;
const SVS_K = 10.94;

/* --- 카운터 -----------------------------------------------------------------
   카운터 = 상대 랠리가 캐슬에 도착한 직후에 우리 랠리가 도착하도록 맞추는 것.
   간격 기본값은 우리가 고른 값이다(근거 자료 없음 · 설정에서 바꾼다). */
const SVS_GAP = 2;           // 상대 도착 뒤 몇 초에 도착시킬지(초)
const SVS_GAP_MAX = 60;
const SVS_STAGGER_MAX = 60;  // 연집 간격(동시 도착의 도착 간격 · 둘째 카운터부터 밀리는 간격) 상한(초)

/* --- 화면 문턱 (우리가 고른 값) ----------------------------------------------- */
const SVS_SOON = 10;         // 집결 시작 이만큼 전부터 "곧" 으로 강조하고 0.1초 단위로 보인다(초)
const SVS_GO = 3;            // 집결 시작 시각이 지나고 이만큼은 "지금" 으로 둔다(초)
const SVS_KEEP = 30;         // 캐슬 도착 뒤 카드를 화면에 두는 시간(초). 지나면 기록으로 내려간다

/* --- 입력 범위 --------------------------------------------------------------- */
const SVS_MARCH_MAX = 900;   // 행군 시간 상한(초)
const SVS_BUFF_MAX = 300;    // 속도 버프 상한(%)
const SVS_CITY_MAX = 150;    // 지도에 놓을 수 있는 도시 수
const SVS_LOG_MAX = 40;      // 기록에 남기는 랠리 수
const SVS_NAME_MAX = 16;
const SVS_TAG_MAX = 6;
const SVS_TITLE_MAX = 40;

const SVS_LS = "wos-calc:svs:v1";

/* --- 방위 -------------------------------------------------------------------
   지도는 마름모로 그린다. 격자 (0,0) 이 위쪽 꼭짓점(북)이다.
   성벽 넷은 북동·남동·남서·북서를 보고, 모서리 넷(북·동·남·서)에 포탑이 선다. */
const SVS_DIRS = i18nFill({}, function(){return {
  N: L("북","N"), E: L("동","E"), S: L("남","S"), W: L("서","W"),
  NE: L("북동","NE"), SE: L("남동","SE"), SW: L("남서","SW"), NW: L("북서","NW")
};});

/* --- 이 계산의 한계 — 접지 않고 항상 보인다 ----------------------------------- */
const SVS_CAVEATS = i18nFill([], function(){return [
  L("집결 시간은 <b>5분 고정</b>으로 계산합니다. 다른 집결 시간으로 건 랠리는 다루지 않습니다.",
    "Gather time is <b>fixed at 5 minutes</b>. Rallies started with any other gather time are not handled."),
  L("지도의 <b>행군 추정</b>은 게임 공식이 아닙니다 — 「"+SVS_T0+"초 + "+SVS_K+" × 캐슬 중심까지 거리(칸) ÷ (1 + 속도 버프)」 는 WoS Guru 맵이 표시하는 값 10개 점에 맞춘 근사입니다(버프 없음 10점 일치 · 버프 구간은 ±1초). 실제 행군 시간은 <b>버프와 계정 상태에 따라 다르므로</b> 게임에서 본 값을 도시마다 넣으세요. 넣은 값이 추정을 덮습니다.",
    "The map’s <b>march estimate</b> is not a game formula — “"+SVS_T0+"s + "+SVS_K+" × distance to the castle centre (cells) ÷ (1 + speed buff)” is a fit to ten values shown on the WoS Guru map (all ten no-buff points match; buffed values are within ±1s). Real march time <b>varies with buffs and the account</b>, so enter the value the game shows for each city. An entered value replaces the estimate."),
  L("캐슬 한 변을 도시 "+SVS_CASTLE+"칸으로 그린 것도 같은 맵을 따른 것입니다. 게임 좌표가 아니라 <b>상대 위치를 보는 그림</b>입니다.",
    "Drawing the castle as "+SVS_CASTLE+" cities per side follows the same map. It is a <b>picture of relative positions</b>, not game coordinates."),
  L("시각은 <b>이 기기의 시계</b>이고 랠리는 <b>누른 순간</b>부터 셉니다. 늦게 눌렀으면 카드의 「시작 보정」으로, 출발한 뒤 게임에 보이는 행군 시간이 다르면 「행군 보정」으로 맞추세요.",
    "Times come from <b>this device’s clock</b>, and a rally counts from <b>the moment you tap</b>. If you tapped late, fix it with “Start” on the card; if the march time the game shows after departure differs, fix it with “March”."),
  L("카운터 간격 기본값 "+SVS_GAP+"초는 <b>우리가 고른 값</b>입니다. 연맹이 쓰는 간격으로 바꾸세요.",
    "The default counter gap of "+SVS_GAP+"s is <b>our own choice</b>. Change it to whatever your alliance runs."),
  L("「캐슬 도착 순서」와 연집 · 카운터 · 역카운터 표시는 <b>도착 시각만</b> 본 것입니다. 어느 랠리가 이기는지, 지금 성을 누가 쥐고 있는지는 계산하지 않습니다. 「수성 중」 표시도 손으로 켜고 끕니다 — 성이 넘어가도 저절로 바뀌지 않습니다. 둘째 카운터부터의 자리는 <b>상대 도착 기준</b>입니다(간격 + 연집 간격 × 이미 건 카운터 수) — 앞 카운터를 늦게 눌렀어도 그 도착을 따라가지 않습니다.",
    "The “castle landing order” and the chain / counter / re-counter labels look at <b>landing times only</b>. Nothing here works out which rally wins or who holds the castle right now. The “garrison” mark is also switched by hand — it does not change by itself when the castle changes hands. From the second counter on, a slot is measured <b>from the enemy landing</b> (gap + chain interval × counters already started) — it does not follow an earlier counter that was tapped late."),
  L("배치와 기록은 <b>이 브라우저에만</b> 저장됩니다. 다른 사람의 화면과 맞춰지지 않으므로, 트래커는 콜을 하는 한 사람의 화면에서 돌립니다.",
    "The layout and the log are stored <b>in this browser only</b>. Nothing syncs to anyone else, so the tracker runs on the caller’s own screen.")
];});
