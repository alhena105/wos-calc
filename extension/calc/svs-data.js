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

/* --- 캐슬 둘레 칸별 행군 표 (2026-12-08 · 오너 제공) ---------------------------
   오너가 준 그림 두 장(캐슬 597,597 둘레 · 「March Speed 25% - No Pets」 / 「March Speed 55% - Pets active」)을 옮긴 값이다.
   두 그림 모두 모든 행군 보너스가 최대, 펫 그림은 펫도 최대라는 가정이다.
   그림은 캐슬을 둘러싼 마름모 두 겹이고 한 칸 = 도시 하나(2×2) · 네 변이 대칭이다.
   이 지도의 격자와 같은 꼴이다 — 안쪽 고리 = 캐슬에 붙은 1줄(한 변 8칸), 바깥 고리 = 2줄(한 변 10칸).
     SVS_TBL[펫][줄−1][k]   k = 그 칸이 놓인 변의 가까운 끝(모서리 칸)에서 몇 칸째인가(0 = 모서리 칸)
   표가 덮는 칸은 이 값을 쓰고, 그 밖의 칸(3줄부터)은 아래 추정식을 쓴다. 실측을 넣으면 둘 다 덮는다.
   ⚠️ 그림의 눈금(590~608)으로는 캐슬 중심이 599 에 오고, 그림의 캐슬 이름표는 597,597 이다 — 2 어긋난다.
      그래서 게임 좌표로 옮기지 않고 줄 · 칸 자리로만 대응시켰다(테스트 svs-unit 「칸별 행군 표」). */
const SVS_TBL = {
  off: [[48, 43, 39, 36], [61, 55, 50, 47, 45]],   // 펫 없음 · 행군 속도 25%
  on:  [[40, 36, 32, 30], [50, 45, 41, 39, 37]]    // 펫 있음 · 행군 속도 55%
};
const SVS_TBL_BUFF = {off: 25, on: 55};              // 두 그림의 제목에 적힌 행군 속도(%)
const SVS_PET_BUFF = SVS_TBL_BUFF.on - SVS_TBL_BUFF.off;   // 펫 버프 = 두 그림의 차이(30%p). 표 밖 칸의 추정에 더한다
const SVS_BUFF_DEF = SVS_TBL_BUFF.off;               // 속도 버프 기본값 — 표가 가정한 「행군 보너스 최대 · 펫 없음」에 맞춘다

/* --- 카운터 -----------------------------------------------------------------
   카운터 = 상대 랠리가 캐슬에 도착한 직후에 우리 랠리가 도착하도록 맞추는 것.
   간격 기본값은 우리가 고른 값이다(근거 자료 없음 · 설정에서 바꾼다). */
const SVS_GAP = 2;           // 상대 도착 뒤 몇 초에 도착시킬지(초)
const SVS_GAP_MAX = 60;
const SVS_STAGGER_MAX = 60;  // 연집 간격(동시 도착의 도착 간격 · 둘째 카운터부터 밀리는 간격) 상한(초)
const SVS_STAGGER_DEF = 1;   // 연집 간격 기본값(초) — 2026-12-09 0 → 1. 우리가 고른 값이다.
                             // 같은 순간(0)이면 콜 안의 도착이 한 점에 겹쳐 타임라인 · 채팅에서 순서가 안 보이고, 카운터 체인 데모도 1초로 돌렸다.
                             // 새 상태와 필드가 없는 저장값에만 쓴다 — 예전에 저장된 0 은 그 값 그대로 읽는다(사용자가 본 값을 몰래 바꾸지 않는다)

/* --- 화면 문턱 (우리가 고른 값) ----------------------------------------------- */
const SVS_SOON = 10;         // 집결 시작 이만큼 전부터 "곧" 으로 강조하고 0.1초 단위로 보인다(초)
const SVS_GO = 3;            // 집결 시작 시각이 지나고 이만큼은 "지금" 으로 둔다(초)
const SVS_KEEP = 30;         // 캐슬 도착 뒤 카드를 화면에 두는 시간(초). 지나면 기록으로 내려간다

/* --- 랠리 콜 (2026-12-08) ----------------------------------------------------
   고른 우리 리더 여럿이 정한 착탄 순서 · 간격으로 캐슬에 도착하도록, 리더마다 집결을 여는 시각을 미리 정해 부르는 기능.
   시점은 셋이다 — 지금(준비 시간 뒤) · 시각 지정(게임 시각 UTC) · 카운터(상대 도착 + 간격).
     첫 도착(지금) = ceil( max_i( 지금 + 준비 + 집결 + 행군_i − i × 간격 ) )   (정수 초로 올림)
     i 번째 도착 = 첫 도착 + i × 간격 · 출발 = 도착 − 행군 · 집결 시작 = 출발 − 집결
   아이디어는 공개된 랠리 호출 도구를 분석한 보고서에서 왔다(코드 · 데이터 · 문구는 가져오지 않았다).
   아래 값은 전부 우리가 고른 값이다 — 게임에서 잰 것이 아니다. */
const SVS_LEADIN = 15;       // 「지금」 콜의 준비 시간 기본값(초) — 지금부터 이 시간 안에는 아무도 집결을 열지 않는다
const SVS_LEADIN_MAX = 120;
const SVS_MIN_OPEN = 3;      // 집결을 열 때까지 적어도 이만큼은 남아야 한다(초). 모자라면 콜을 막고 가장 이른 시각을 제안한다 · 준비 시간의 하한
const SVS_OPEN_GRACE = 8;    // 「지금 열기」 유예(초) — 열었음을 누르지 않았으면 이만큼 깜빡인다
const SVS_OPEN_TOL = 1;      // 「열었음」을 정한 시각보다 이만큼(초) 넘게 일찍 · 늦게 누르면 알린다(2026-12-10 · 우리가 고른 값 — 손가락 반응 정도)
const SVS_AUTOMSG_MS = 8000; // 상대 리더에 이어 둔 조가 저절로 건 카운터 콜 안내가 다음 할 일 바에 떠 있는 시간(ms · 우리가 고른 값 — 묶음 안의 안내는 남는다)
const SVS_OPENMSG_MS = 8000; // 그 안내가 다음 할 일 바에 떠 있는 시간(ms) — 묶음 안의 안내 · 줄의 ±초 표시는 남는다(우리가 고른 값)
const SVS_CALL_WAIT = 60;    // 집결 시작까지 이보다 많이 남으면 「대기」 (SVS_SOON 아래는 「준비」)
const SVS_CUES = [30, 10, 5, 4, 3, 2, 1, 0];   // 소리 신호 — 집결 시작 몇 초 전(0 = 지금 열기)
const SVS_CLOCK_MAX = 600;   // 시계 보정 상한(±초) — 이 기기의 시계를 게임 서버 시각에 맞춘다
const SVS_AT_PAST = 30;      // 시각 지정 — 이만큼 넘게 지난 시각이면 다음 날로 본다(초)
const SVS_DAY = 86400;       // 하루(초)
const SVS_SOUND_LS = "wos-calc:svs:sound";   // 소리 켬/끔 — 기기 설정이라 SVS 와 따로 둔다
const SVS_CIDS = "ABCDEFGH";  // 동시에 서 있는 콜의 이름표(2026-12-09 · 여러 콜). 길이가 곧 동시에 세울 수 있는 콜 수다
const SVS_GROUP_MAX = 8;      // 랠리 조 — 저장해 두는 조의 수 상한(2026-12-09 · 우리가 고른 값). 한 조의 리더 수는 우리 랠리 리더 수가 상한이다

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
  L("캐슬에 붙은 <b>"+SVS_TBL.off.length+"줄은 칸별 표</b>를 씁니다 — 오너가 준 그림 두 장(캐슬 597,597 둘레)을 옮긴 값이고, <b>모든 행군 보너스 최대</b>(펫 끔 = 속도 "+SVS_TBL_BUFF.off+"%) · <b>펫도 최대</b>(펫 켬 = 속도 "+SVS_TBL_BUFF.on+"%)라는 가정입니다. 계정의 버프가 이보다 낮으면 게임에서 본 값을 넣으세요. 같은 버프의 추정식과는 그 칸들(펫 끔·켬 128칸) 중 24칸에서 1초 다르고(추정이 짧다), 표가 덮는 칸에서는 표를 씁니다. 펫 버프(+"+SVS_PET_BUFF+"%)는 두 그림의 속도 차이로, 표 밖 칸의 추정에도 더합니다.",
    "The <b>"+SVS_TBL.off.length+" rows next to the castle use a cell table</b> — copied from the owner’s two pictures (around the castle at 597,597), assuming <b>every march bonus is maxed</b> (pets off = speed "+SVS_TBL_BUFF.off+"%) and <b>pets are maxed too</b> (pets on = speed "+SVS_TBL_BUFF.on+"%). If an account’s buffs are lower, enter what the game shows. Against the estimate at the same buff, 24 of those cells (128 with pets off and on) differ by 1s (the estimate is shorter); where the table covers a cell, the table wins. The pet buff (+"+SVS_PET_BUFF+"%) is the speed difference between the two pictures and is also added to estimates outside the table."),
  L("캐슬 한 변을 도시 "+SVS_CASTLE+"칸으로 그린 것도 같은 맵을 따른 것입니다. 게임 좌표가 아니라 <b>상대 위치를 보는 그림</b>입니다.",
    "Drawing the castle as "+SVS_CASTLE+" cities per side follows the same map. It is a <b>picture of relative positions</b>, not game coordinates."),
  L("시각은 <b>이 기기의 시계</b>이고 랠리는 <b>누른 순간</b>부터 셉니다. 늦게 눌렀으면 카드의 「시작 보정」으로, 출발한 뒤 게임에 보이는 행군 시간이 다르면 「행군 보정」으로 맞추세요.",
    "Times come from <b>this device’s clock</b>, and a rally counts from <b>the moment you tap</b>. If you tapped late, fix it with “Start” on the card; if the march time the game shows after departure differs, fix it with “March”."),
  L("카운터 간격 기본값 "+SVS_GAP+"초는 <b>우리가 고른 값</b>입니다. 연맹이 쓰는 간격으로 바꾸세요.",
    "The default counter gap of "+SVS_GAP+"s is <b>our own choice</b>. Change it to whatever your alliance runs."),
  L("「캐슬 도착 순서」와 연집 · 카운터 · 역카운터 표시는 <b>도착 시각만</b> 본 것입니다. 어느 랠리가 이기는지, 지금 성을 누가 쥐고 있는지는 계산하지 않습니다. 「수성 중」 표시도 손으로 켜고 끕니다 — 성이 넘어가도 저절로 바뀌지 않습니다. 둘째 카운터부터의 자리는 <b>상대 도착 기준</b>입니다(간격 + 연집 간격 × 이미 건 카운터 수) — 앞 카운터를 늦게 눌렀어도 그 도착을 따라가지 않습니다.",
    "The “castle landing order” and the chain / counter / re-counter labels look at <b>landing times only</b>. Nothing here works out which rally wins or who holds the castle right now. The “garrison” mark is also switched by hand — it does not change by itself when the castle changes hands. From the second counter on, a slot is measured <b>from the enemy landing</b> (gap + chain interval × counters already started) — it does not follow an earlier counter that was tapped late."),
  L("<b>랠리 콜</b>의 준비 시간 기본값 "+SVS_LEADIN+"초 · 최소 개설 여유 "+SVS_MIN_OPEN+"초 · 「지금 열기」 유예 "+SVS_OPEN_GRACE+"초 · 소리 신호(−30 · −10 · −5~−1 · 0초)는 <b>우리가 고른 값</b>입니다. 표시 시각은 <b>이 기기의 시계 + 시계 보정</b>이라, 게임 화면의 서버 시각과 다르면 설정의 「시계 보정」으로 맞추세요. 콜은 리더가 실제로 열었는지 모릅니다 — 「열었음」을 누르면 그 순간부터 그 리더의 랠리를 셉니다.",
    "The <b>rally call</b> defaults — "+SVS_LEADIN+"s lead-in, "+SVS_MIN_OPEN+"s minimum time to open, "+SVS_OPEN_GRACE+"s “open now” grace, sound cues at −30 · −10 · −5…−1 · 0s — are <b>our own choices</b>. Displayed times are <b>this device’s clock plus the clock offset</b>; if they differ from the server time in the game, fix it with “Clock offset” in Settings. A call cannot see whether a lead really opened — tapping “Opened” starts counting that lead’s rally from that moment."),
  L("배치와 기록은 <b>이 브라우저에만</b> 저장됩니다. 다른 사람의 화면과 맞춰지지 않으므로, 트래커는 콜을 하는 한 사람의 화면에서 돌립니다.",
    "The layout and the log are stored <b>in this browser only</b>. Nothing syncs to anyone else, so the tracker runs on the caller’s own screen.")
];});
