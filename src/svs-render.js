/* =============================================================================
   svs-render.js — SvS 탭의 DOM 계층. 계산은 svs-engine.js 가 한다.
   -----------------------------------------------------------------------------
   탭이 셋이다 — 🗺 배치(지도 · 선택 패널 · 리더 명단 · 카운터 가능 표) · ⚔ 전투 · ⚙ 설정.
   전투 탭: 트리거 줄(#svTrig) · 캐슬 도착 타임라인(#svLive) · 우리 리더(#svFree) · 다음 할 일(#svNx) · 전체화면(#svFs).
   조각들은 "상태가 바뀌었을 때만" 통째로 다시 그리고, 흐르는 시간(카운트다운 · 단계 · 지도의 점)은
   svsTick() 이 data-cd / data-cp / data-ph / data-mr 가 붙은 노드의 글자와 속성만 고친다.
   매 틱마다 통째로 갈아끼우면 누르려던 버튼이 사라져 클릭이 삼켜진다.
   탭 전환(편성 · 장비 · SvS)은 gear-render.js 의 gearShowTab() 이 하고, 이 탭이 열릴 때 svsShow() 를 부른다.
============================================================================= */

/* ── 화면 상태 ─────────────────────────────────────────────────────────
   SVS 만 저장한다. 나머지는 이 화면에서만 산다. */
var SVS = svsNewState();
var SVS_MODE = "edit";      // edit = 지도를 누르면 고른다 · live = 도시를 누르면 랠리가 시작된다
var SVS_SEL = null;         // {x,y} 빈 칸 | {id} 도시 | null
var SVS_MOVE = null;        // 옮기는 중인 도시 id
var SVS_FORM = {side:"us",name:"",tag:"",lead:true,march:""};   // 「도시 놓기」 입력 — 연달아 놓을 때 편·태그가 남는다
var SVS_ZOOM = 0;           // 0 = 아직 안 정함(처음 열 때 화면 폭을 보고 정한다)
var SVS_ZOOMS = [1,1.5,2,2.5,3,4];
var SVS_DOWN = false;       // 누르는 중 — 이때는 통째로 다시 그리는 일을 미룬다
var SVS_DIRTY = false;      // 미뤄 둔 다시 그리기가 있다
var SVS_ARMED = null;       // {k,t} 두 번 눌러야 하는 버튼의 첫 누름
var SVS_ARM_MS = 5000;
var SVS_TICK_MS = 100;
var SVS_STAIR_GAP = 6;      // 넓은 화면 타임라인 — 계단으로 붙인 묶음 사이 틈(px)
var SVS_TIMER = null;
var SVS_MSG = "";           // 선택 패널 아래 한 줄 안내
/* 지도 그림 치수(viewBox 단위). 모델과 무관하다. */
var SVS_HW = 30, SVS_HH = 17.5, SVS_PADX = 26, SVS_PADT = 34, SVS_PADB = 36;

var svEl = function(id){return document.getElementById(id);};
/* 속성값에도 쓰므로 따옴표까지 바꾼다(render.js 의 esc 는 & < > 만 바꾼다).
   정규식 안에 따옴표를 글자 그대로 적지 않는다 — unit.mjs 의 한글 스캔이 따옴표 짝을 세기 때문이다. */
var svsEsc = function(s){return String(s).replace(/[&<>\x22\x27]/g,function(c){
 return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var svsNow = function(){return Date.now();};
/* 표시 시각 — 이 기기의 시계에 시계 보정(SVS.clock 초)을 더한 게임 시각(UTC). 저장하는 시각은 전부 기기 시계 그대로다 */
function svsGT(ms){return svsUtc(ms+(SVS.clock||0)*SVS_MS);}

/* ── 랠리 콜 화면 상태 ── 저장하지 않는다 */
var SVS_AT = "";            // 시각 지정 입력칸의 글자 — 트래커를 다시 그려도 남게 둔다
var SVS_CALLMSG = null;     // {r: 카운터 콜이면 상대 랠리 id · 아니면 "", html} 콜이 막혔을 때의 안내
var SVS_CHAT = null;        // {cid, text} 마지막으로 만든 채팅용 문장 — 그 콜 묶음 안에 보인다
var SVS_MUTE = false;       // 소리 끔 — 기기 설정이라 SVS_SOUND_LS 에 따로 둔다
var SVS_CUE_AT = 0;         // 소리 신호를 마지막으로 본 시각 — 이 사이에 지난 신호만 낸다(시계를 크게 밀었을 때 몰아서 울리지 않게)
var SVS_AC = null;          // AudioContext
var SVS_CUE_LOG = [];       // 낸 소리 신호 — 화면 검사용 기록(최근 것만)

/* ── 탭 · 전투 화면 상태 ── 저장하지 않는다 */
var SVS_TAB = "setup";      // setup 배치 · fight 전투 · set 설정
var SVS_FS = null;          // 전체화면 카운트다운 — null 닫힘 · "" 다음 할 일의 콜 · 콜 id
var SVS_OPEN = {};          // 펼친 타임라인 묶음(⋯) — 키는 svsGroup 의 key
var SVS_COMPOSE = false;    // 「＋ 새 콜」 을 펼쳤다
var SVS_NXK = "";           // 다음 할 일의 열쇠 — 틱이 이것이 바뀌면 다시 그린다
var SVS_FLASH = "";         // 타임라인 머리의 한 줄 안내(콜을 옮김 · 대기 콜이 섬 …)
var SVS_ADOPEN = false;     // 즉석 상대 랠리 폼을 펼쳤다
var SVS_NXC = "";           // 다음 할 일 바가 보여 줄 콜 — "" = 가장 먼저 열 콜(자동). 바의 콜 단추로 고른다
var SVS_NXMORE = false;     // 다음 할 일 바의 콜 조정 줄(−1 · +1 · 채팅 · 끝 · 콜 바꾸기)을 펼쳤다 — 좁은 화면 전용
var SVS_OPENMSG = null;     // {cid,id,t,html} 「열었음」을 일찍 · 늦게 누른 안내 — 그 콜 묶음 안에 남고, 다음 할 일 바에는 SVS_OPENMSG_MS 동안 뜬다
var SVS_AUTO = null;        // {cid,rid,gid,t} 상대 리더에 이어 둔 조가 방금 저절로 건 카운터 콜 — 다음 할 일 바에 SVS_AUTOMSG_MS 동안 뜬다
var SVS_ORDS = {};          // 콜 id → 마지막으로 복사한 오더 글 — 지금 글과 다르면 「바뀜 · 다시 복사」
var SVS_ORDFAIL = {};       // 콜 id → 자동 복사가 막혔다(글을 상자에 띄워 직접 고르게 한다)
var SVS_FREEOPEN = false;   // 「우리 리더」 접기를 펼쳤다

/* ── 이름 · 자리 표기 ──────────────────────────────────────────────────── */
function svsNm(c){return c.name||("#"+String(c.id||"").slice(1));}
function svsRallyNm(r){return r.name||L("이름 없는 랠리","Unnamed rally");}
function svsSideNm(s){return s==="en"?L("상대","Enemy"):L("우리","Ours");}
/* 지도 라벨은 칸 폭에 맞춰 자른다 — 한글은 두 칸으로 센다 */
function svsShort(s){
 var w=0,out="";
 for(var i=0;i<s.length;i++){
  w+=s.charCodeAt(i)>255?2:1.1;
  if(w>10)return out+"…";
  out+=s[i];
 }
 return out;
}
function svsPosNm(x,y){
 var w=svsWhere(x,y);
 if(w.kind==="wall")return L(SVS_DIRS[w.dir]+" 성벽 "+w.row+"줄 "+w.slot+"번",SVS_DIRS[w.dir]+" wall · row "+w.row+" · slot "+w.slot);
 return L(SVS_DIRS[w.dir]+" 모서리 "+w.row+"줄 ("+w.a+","+w.b+")",SVS_DIRS[w.dir]+" corner · row "+w.row+" ("+w.a+","+w.b+")");
}
function svsSec(n){return L(n+"초",n+"s");}
/* 표 밖 칸의 추정에 쓰는 버프 — 펫을 켜면 펫 버프가 더해진다 */
function svsBuffNm(pets){
 var p=pets===undefined?!!SVS.pets:!!pets, b=svsEstBuff(SVS,p);
 return b?L("속도 버프 "+b+"%"+(p?" · 펫 포함":""),"speed buff "+b+"%"+(p?" incl. pets":"")):L("버프 없음","no buff");
}
/* 칸별 표의 가정 — 그림 제목 그대로 */
function svsPetNm(pets){
 var p=pets===undefined?!!SVS.pets:!!pets, b=SVS_TBL_BUFF[p?"on":"off"];
 return p?L("펫 있음 · 속도 "+b+"%","pets on · speed "+b+"%"):L("펫 없음 · 속도 "+b+"%","no pets · speed "+b+"%");
}
/* 실측이 없을 때 이 칸에서 쓰는 값과 그 출처 — 「표 36초 (펫 없음 · 속도 25%)」 · 「추정 53초 (속도 버프 25%)」 */
/* pets 를 안 주면 전체 기본값(빈 칸 · 새 도시) */
function svsAutoNm(x,y,pets){
 var v=svsAuto(SVS,x,y,pets);
 return svsAutoSrc(x,y)==="tbl"?L("표 "+v+"초 ("+svsPetNm(pets)+")","table "+v+"s ("+svsPetNm(pets)+")")
  :L("추정 "+v+"초 ("+svsBuffNm(pets)+")","estimate "+v+"s ("+svsBuffNm(pets)+")");
}
/* 값 옆에 붙이는 짧은 출처 — 실측이면 빈 글자 */
function svsSrcNm(src){return src==="tbl"?L("표","table"):src==="est"?L("추정","est."):"";}
function svsMarchNm(c){
 if(c.march!=null)return L("캐슬까지 "+c.march+"초 (실측)","to castle "+c.march+"s (entered)");
 var p=svsCityPets(SVS,c), v=svsAuto(SVS,c.x,c.y,p);
 return svsAutoSrc(c.x,c.y)==="tbl"?L("캐슬까지 "+v+"초 (표 · "+svsPetNm(p)+")","to castle "+v+"s (table · "+svsPetNm(p)+")")
  :L("캐슬까지 "+v+"초 (추정 · "+svsBuffNm(p)+")","to castle "+v+"s (estimate · "+svsBuffNm(p)+")");
}
/* 리더 한 명의 펫 토글 — 명단 · 고른 도시. 전체 기본값과 다르면(따로 정함) own 표시 */
function svsCityPetBtn(c){
 var on=svsCityPets(SVS,c), own=typeof c.pets==="boolean";
 return '<button type="button" class="chip svcpet'+(on?" on":"")+(own?" own":"")+'" data-act="cpet" data-id="'+c.id+'" aria-pressed="'+on+'" aria-label="'+
  svsEsc(L(svsNm(c)+" 펫 버프 "+(on?"켬":"끔"),svsNm(c)+" pet buff "+(on?"on":"off")))+'" title="'+
  svsEsc(own?L("이 리더만 따로 정함 — 전체 토글을 누르면 전체 설정으로 돌아갑니다","Set for this lead only — the all-leads toggle resets it"):L("전체 설정을 따름","Follows the all-leads setting"))+'">🐾 '+
  (on?L("켬","on"):L("끔","off"))+(own?"*":"")+"</button>";
}
/* 칸 고르기 — 표가 덮는 칸(캐슬에 붙은 두 줄)을 줄마다 시계 방향으로. 다른 도시가 선 칸은 못 고른다.
   지금 자리가 표 밖이면 맨 앞에 그 자리를 둔다(고르면 표 칸으로 옮긴다). */
function svsCellSel(c,attr,label){
 var pt=svsCityPets(SVS,c), cur=c.x+","+c.y, h='<select class="svcellsel" '+attr+' aria-label="'+svsEsc(label)+'">';
 if(!svsTblAt(c.x,c.y))h+='<option value="'+cur+'" selected>'+svsEsc(L("지금: ","Now: ")+svsPosNm(c.x,c.y)+" · "+svsAutoNm(c.x,c.y,pt))+"</option>";
 for(var r=1;r<=SVS_TBL.off.length;r++){
  h+='<optgroup label="'+svsEsc(L(r+"줄 — 칸별 표 ("+svsPetNm(pt)+")","Row "+r+" — table ("+svsPetNm(pt)+")"))+'">';
  svsRingCells(r).forEach(function(p){
   var v=p[0]+","+p[1], o=svsCityAt(SVS,p[0],p[1]), mine=v===cur;
   h+='<option value="'+v+'"'+(mine?" selected":o?" disabled":"")+">"+svsEsc(svsPosNm(p[0],p[1])+" · "+svsSec(svsTbl(p[0],p[1],pt))+(o&&!mine?" · "+L("사용 중","taken"):""))+"</option>";
  });
  h+="</optgroup>";
 }
 return h+"</select>";
}
/* 칸을 골랐다 — 도시를 옮긴다. 실측이 있으면 그 값이 표를 덮는다고 알린다(지우지 않는다) */
function svsCellPick(id,v){
 var c=svsCity(SVS,id), m=/^(\d+),(\d+)$/.exec(String(v||""));
 if(!c||!m)return false;
 var x=+m[1], y=+m[2];
 if(x===c.x&&y===c.y)return false;
 if(!svsMoveCity(SVS,id,x,y)){svsSay(L("그 칸에는 다른 도시가 있습니다.","Another city is on that cell."));return false;}
 svsSay(c.march!=null
  ?L("옮겼습니다 — 실측 "+c.march+"초가 이 칸의 "+svsAutoNm(x,y,svsCityPets(SVS,c))+"을(를) 덮고 있습니다. 표 값을 쓰려면 실측을 비우세요.",
     "Moved — the entered "+c.march+"s overrides this cell’s "+svsAutoNm(x,y,svsCityPets(SVS,c))+". Clear the entered value to use the table.")
  :L("옮겼습니다 — 행군 "+svsAutoNm(x,y,svsCityPets(SVS,c))+".","Moved — march "+svsAutoNm(x,y,svsCityPets(SVS,c))+"."));
 return true;
}
/* 전체 펫 토글 — 랠리 리더가 모두 켬 / 모두 끔 / 섞임(켠 수 / 리더 수)을 보여 준다(「배치」 탭 명단 머리).
   누르면 모두 켬이면 모두 끄고, 아니면(모두 끔 · 섞임) 모두 켠다. 새로 놓는 도시는 마지막 전체 설정을 따른다.
   리더마다 따로 바꾸는 것은 명단 · 고른 도시의 🐾 버튼이고, 다음 전체 토글이 그것을 덮어쓴다. */
function svsPetAllHtml(){
 var mx=svsPetMix(SVS), p=mx.state==="on", mixed=mx.state==="mixed";
 var lb=mixed?L("펫 버프 섞임 ("+mx.on+"/"+mx.n+" 켬)","Pet buff mixed ("+mx.on+"/"+mx.n+" on)")
   :mx.n?(p?L("펫 버프 모두 켬","Pet buff on for all"):L("펫 버프 모두 끔","Pet buff off for all"))
   :(p?L("펫 버프 켬","Pet buff on"):L("펫 버프 끔","Pet buff off"));
 return '<button type="button" class="chip svpet'+(p?" on":mixed?" mix":"")+'" data-act="pets" aria-pressed="'+(mixed?"mixed":p?"true":"false")+'" title="'+
  svsEsc(p?L("누르면 모든 리더의 펫을 끕니다","Turns pets off for every lead"):L("누르면 모든 리더의 펫을 켭니다","Turns pets on for every lead"))+'">🐾 '+lb+"</button>";
}
/* 행군 기준 — 표 · 추정의 가정과 펫 규칙(「설정」 탭). 입력칸이 없어 언제든 다시 그린다 */
function svsBasisHtml(){
 var n=0, mx=svsPetMix(SVS), p=mx.state==="on", mixed=mx.state==="mixed";
 for(var r=1;r<=SVS_TBL.off.length;r++)n+=svsRingCells(r).length;
 var tb=mixed?L("모든 행군 보너스 최대 — 펫 켠 리더는 펫 최대(속도 "+SVS_TBL_BUFF.on+"%), 끈 리더는 속도 "+SVS_TBL_BUFF.off+"%",
      "every march bonus maxed — leads with pets on also have maxed pets (speed "+SVS_TBL_BUFF.on+"%), leads with pets off speed "+SVS_TBL_BUFF.off+"%")
   :L("모든 행군 보너스 최대"+(p?" + 펫 최대":"")+" (속도 "+SVS_TBL_BUFF[p?"on":"off"]+"%)","every march bonus maxed"+(p?" plus maxed pets":"")+" (speed "+SVS_TBL_BUFF[p?"on":"off"]+"%)");
 var eb=mixed?L("켠 리더 "+svsBuffNm(true)+" · 끈 리더 "+svsBuffNm(false),"pets on: "+svsBuffNm(true)+" · pets off: "+svsBuffNm(false)):svsBuffNm(p);
 return '<span class="note" data-k="basis">'+L("행군 기준 — 캐슬에 붙은 "+SVS_TBL.off.length+"줄("+n+"칸)은 <b>칸별 표</b>: "+tb+". 그 밖은 <b>추정</b>("+eb+"). 실측을 넣으면 둘 다 덮습니다.",
   "March basis — the "+SVS_TBL.off.length+" rows next to the castle ("+n+" cells) use the <b>cell table</b>: "+tb+". Other cells use the <b>estimate</b> ("+eb+"). An entered value overrides both.")+"</span>"+
  '<span class="note" data-k="petrule">'+L("🐾 전체 버튼(「배치」 탭 명단 머리)은 <b>모든 리더를 한 번에</b> 켜고 끕니다(섞임이면 모두 켬). 리더마다는 명단 · 고른 도시의 🐾 로 따로 바꾸고(<b>*</b> = 따로 정함), 다음 전체 버튼이 그것을 덮어씁니다. 새로 놓는 도시 · 지도 빈 칸의 숫자는 마지막 전체 설정(<b>"+(SVS.pets?"켬":"끔")+"</b>)을 따릅니다.",
   "The 🐾 all button (top of the Layout roster) turns pets on or off <b>for every lead at once</b> (mixed → all on). Change one lead with its 🐾 in the roster or the selected city (<b>*</b> = set for that lead); the next all-button press overrides it. New cities and the numbers on empty cells follow the last all setting (<b>"+(SVS.pets?"on":"off")+"</b>).")+"</span>";
}
function svsDrawBasis(){
 var e=svEl("svBasis"); if(e)e.innerHTML=svsBasisHtml();
 var a=svEl("svPetAll"); if(a)svsKeepFocus(a,function(){a.innerHTML=svsPetAllHtml();});
}
function svsCityTip(c){
 return svsNm(c)+(c.tag?" ["+c.tag+"]":"")+" · "+svsSideNm(c.side)+(c.lead?" · "+L("랠리 리더","rally lead"):"")+
  (SVS.hold===c.id?" · "+L("수성 중","garrison"):"")+" · "+svsPosNm(c.x,c.y)+" · "+svsMarchNm(c);
}

/* ── 저장 ──────────────────────────────────────────────────────────────
   저장이 막힌 브라우저에서도 화면은 그대로 돈다. 읽은 값은 전부 svsClean 을 거친다. */
function svsSave(){try{localStorage.setItem(SVS_LS,JSON.stringify(SVS));}catch(e){}}
function svsLoad(){
 var d=null;
 try{d=JSON.parse(localStorage.getItem(SVS_LS)||"null");}catch(e){}
 SVS=svsClean(d);
}

/* 두 번 눌러야 하는 버튼 — confirm() 을 쓰지 않는다(브라우저 대화상자가 화면을 멈춘다) */
function svsArm(k){
 var now=svsNow();
 if(SVS_ARMED&&SVS_ARMED.k===k&&now-SVS_ARMED.t<SVS_ARM_MS){SVS_ARMED=null;return true;}
 SVS_ARMED={k:k,t:now};
 return false;
}
function svsIsArmed(k){return !!(SVS_ARMED&&SVS_ARMED.k===k&&svsNow()-SVS_ARMED.t<SVS_ARM_MS);}

/* ── 정적 문구 ─────────────────────────────────────────────────────────── */
function svsStatic(){
 var set=function(id,html){var e=svEl(id); if(e)e.innerHTML=html;};
 ["svIoMsg","svAdMsg"].forEach(function(id){var im=svEl(id); if(im){im.textContent="";im.innerHTML="";}});   // 지나간 안내는 언어를 바꾸면 지운다
 SVS_MSG="";SVS_FLASH="";
 set("tabSvs",L("🏰 SvS","🏰 SvS"));
 set("svTabSu",L("🗺 배치","🗺 Layout"));
 set("svTabFt",L("⚔ 전투","⚔ Battle"));      // 옆의 #svTabN(진행 중 개수)은 svsDrawBar 가 채운다
 var tm=svEl("svTrigM");
 if(tm&&tm.setAttribute){tm.setAttribute("aria-label",L("상대 버튼 더 보기 →","More enemy buttons →"));tm.setAttribute("title",L("상대 버튼 더 보기","More enemy buttons"));}
 var st=svEl("svTabSt");
 if(st&&st.setAttribute){st.setAttribute("aria-label",L("설정","Settings"));st.setAttribute("title",L("설정 · 내보내기 · 한계","Settings · export · limits"));}
 set("svIntro",L("<b>SvS 캐슬 전투 지도 · 랠리 콜</b> — 「배치」에서 우리와 상대의 랠리 리더를 지도에 놓고, 「전투」에서 상대가 랠리를 걸면 그 리더의 빨간 버튼을 누릅니다. <b>집결 5분 + 행군 시간</b>으로 캐슬 도착을 세우고, 우리 리더마다 <b>집결을 여는 시각</b>을 콜로 정해 카운트다운합니다. 타임라인은 상대 · 우리 랠리를 캐슬 도착 순으로 세워 연집 · 카운터 · 역카운터를 보여 줍니다.",
   "<b>SvS castle map and rally calls</b> — place your and the enemy’s rally leads in Layout, then in Battle tap the enemy lead’s red button when they start a rally. It lands each rally from <b>5 minutes of gathering plus march time</b>, and a call sets <b>when each of your leads opens</b>, with a countdown. The timeline lines up enemy and our rallies by castle landing to show chains, counters and re-counters."));
 set("svLbMap",L("지도 — 캐슬과 둘레의 도시 자리","Map — the castle and the city cells around it"));
 set("svLbMapF",L("지도","Map"));
 set("svZf",L("맞춤","Fit"));
 set("svAdGo",L("＋ 즉석 상대 랠리","＋ Quick enemy rally"));
 set("svLbMx",L("카운터 가능 표 — 상대가 랠리를 건 뒤 몇 초에 집결해야 하는가","Counter table — how many seconds after the enemy starts we must start"));
 set("svLbRoster",L("리더 · 행군 시간 — 게임에서 본 값을 「실측」에 넣으면 표 · 추정을 덮습니다","Leads and march times — a value typed under “Entered” replaces the table or estimate"));
 set("svLbGrp",L("👥 랠리 조 — 착탄 순서대로 묶어 두고 전투에서 한 번에 콜","👥 Rally groups — set the landing order once, call in one tap in Battle"));
 set("svLbName",L("전투 이름 (선택)","Battle name (optional)"));
 set("svLbGap",L("카운터 간격 — 상대 도착 몇 초 뒤에 도착시킬지","Counter gap — seconds after the enemy lands"));
 set("svLbStag",L("연집 간격 — 한 콜 안에서 우리 랠리의 도착을 띄우는 간격, 같은 상대 랠리를 받는 둘째 카운터부터도 적용 (초 · 0 = 같은 순간 · 기본 "+SVS_STAGGER_DEF+")",
   "Chain interval — spacing between our landings inside one call, also for the second counter onward on one enemy rally (s · 0 = same instant · default "+SVS_STAGGER_DEF+")"));
 set("svLbBuff",L("행군 속도 버프 % — 칸별 표 밖 칸의 추정에만 쓰임(펫을 켜면 +"+SVS_PET_BUFF+"%)","March speed buff % — only for estimates outside the cell table (+"+SVS_PET_BUFF+"% with pets on)"));
 set("svLbClock",L("시계 보정 — 게임 서버 시각 − 이 기기 시각 (±초)","Clock offset — game server time minus this device’s time (±s)"));
 set("svLbLeadIn",L("「지금 콜」 준비 시간 — 첫 리더가 집결을 열기까지 (초)","“Call now” lead-in — until the first lead opens (s)"));
 set("svCavSum",L("📋 계산 방식과 한계","📋 How it is calculated, and its limits"));
 set("svTermsSum",L("📖 낱말 — 연집 · 카운터 · 콜","📖 Terms — chain · counter · call"));
 set("svBasisSum",L("🐾 행군 기준 · 펫 규칙","🐾 March basis · pet rules"));
 set("svExport",L("JSON 내보내기","Export JSON"));
 set("svImport",L("JSON 붙여넣기","Paste JSON"));
 set("svApply",L("적용","Apply"));
 set("svReset",L("전부 지우기","Clear everything"));
 var ph=function(id,t){var e=svEl(id); if(e)e.placeholder=t;};
 ph("svAdName",L("이름 (선택)","Name (optional)"));
 ph("svAdM",L("행군(초)","March (s)"));
 var lab=function(id,t){var e=svEl(id); if(e&&e.setAttribute)e.setAttribute("aria-label",t);};
 lab("svZo",L("지도 축소","Zoom out")); lab("svZi",L("지도 확대","Zoom in"));
 lab("svAdName",L("즉석 랠리 이름","Quick rally name")); lab("svAdM",L("즉석 랠리 행군 시간(초)","Quick rally march time (s)"));
 lab("svTabs",L("SvS 화면","SvS views"));
 lab("svFs",L("전체화면 카운트다운","Full-screen countdown"));
 set("svLegend",
  '<span class="mstag"><i class="svk us"></i>'+L("우리","Ours")+'</span>'+
  '<span class="mstag"><i class="svk en"></i>'+L("상대","Enemy")+'</span>'+
  '<span class="mstag">★ '+L("랠리 리더","Rally lead")+'</span>'+
  '<span class="mstag"><i class="svk ln"></i>'+L("점선 = 집결 중 · 실선 = 행군 중","dashed = gathering · solid = marching")+'</span>');
}
/* 탭 — 배치 · 전투 · 설정. 지도는 하나뿐이라 배치 탭과 전투 탭(넓은 화면의 왼쪽 열) 사이를 옮겨 다닌다.
   전투 탭에서는 지도의 리더를 누르면 그 리더의 랠리가 지금 시작된 것으로 적힌다(SVS_MODE = live). */
function svsSetTab(t){
 SVS_TAB=t==="fight"||t==="set"?t:"setup";
 SVS_MODE=SVS_TAB==="fight"?"live":"edit";
 if(SVS_MODE==="live"){SVS_SEL=null;SVS_MOVE=null;}
 var tb=svEl("svTabs");
 if(tb&&tb.querySelectorAll)[].forEach.call(tb.querySelectorAll("button"),function(b){
  var on=b.getAttribute("data-tab")===SVS_TAB;
  b.classList.toggle("on",on); b.setAttribute("aria-pressed",String(on));});
 [["svPSetup","setup"],["svPFight","fight"],["svPSet","set"]].forEach(function(p){var e=svEl(p[0]); if(e)e.hidden=SVS_TAB!==p[1];});
 var tabEl=svEl("tab-svs"); if(tabEl)tabEl.classList.toggle("svfight",SVS_TAB==="fight");
 var w=svEl("svWrap"), host=svEl(SVS_TAB==="fight"?"svMapF":"svMapS");
 if(w&&host&&host.appendChild&&w.parentNode!==host)host.appendChild(w);
 var mp=svEl("svMap");
 if(mp){mp.classList.toggle("live",SVS_MODE==="live"); if(mp.style)mp.style.width=SVS_MODE==="live"?"100%":((SVS_ZOOM||1)*100)+"%";}
}
function svsSetMode(m){svsSetTab(m==="live"?"fight":"setup");}   // 옛 이름 — 배치 = setup · 전투 = fight
/* 입력칸에 상태를 되쓴다 — 불러오기 · 붙여넣기 · 초기화 뒤 */
function svsFillInputs(){
 var put=function(id,v){var e=svEl(id); if(e)e.value=v;};
 put("svName",SVS.name); put("svGap",String(SVS.gap)); put("svStag",String(SVS.stagger)); put("svBuff",String(SVS.buff)); put("svClock",String(SVS.clock));
 put("svLeadIn",String(SVS.leadIn));
}

/* ── 지도 ──────────────────────────────────────────────────────────────
   마름모 투영: 격자 (i,j) → 화면. (0,0) 이 위쪽 꼭짓점이다. */
function svsPt(i,j){var n=svsN();return [SVS_PADX+(n+i-j)*SVS_HW,SVS_PADT+(i+j)*SVS_HH];}
function svsPts(a){return a.map(function(p){return p[0].toFixed(1)+","+p[1].toFixed(1);}).join(" ");}
function svsBox(x,y,w){return svsPts([svsPt(x,y),svsPt(x+w,y),svsPt(x+w,y+w),svsPt(x,y+w)]);}
function svsMid(x,y){return svsPt(x+0.5,y+0.5);}
function svsMapHtml(now){
 var n=svsN(), W=SVS_PADX*2+n*SVS_HW*2, H=SVS_PADT+n*SVS_HH*2+SVS_PADB;
 var h='<svg viewBox="0 0 '+W+" "+H+'" role="group" aria-label="'+svsEsc(L("SvS 캐슬 지도","SvS castle map"))+'">';
 var x,y,occ={};
 SVS.cities.forEach(function(c){occ[c.x+","+c.y]=true;});
 // 칸 — 도시가 선 칸은 바닥만 그리고 누를 수 없게 둔다(data-c 가 없다). 그 칸의 클릭은 도시가 받는다
 for(y=0;y<n;y++)for(x=0;x<n;x++){
  if(!svsFree(x,y))continue;
  var sel=SVS_SEL&&SVS_SEL.x===x&&SVS_SEL.y===y, out=svsRing(x,y)>SVS_ROWS_MAIN?" out":"";
  h+=occ[x+","+y]?'<polygon class="svcell occ'+out+'" points="'+svsBox(x,y,1)+'"/>'
   :'<polygon class="svcell'+out+(sel?" sel":"")+'" data-c="'+x+","+y+'" points="'+svsBox(x,y,1)+'"/>';
 }
 // 칸별 표가 덮는 빈 칸에는 그 칸의 표 값을 적는다(누르는 것은 칸이 받는다 — 글자는 포인터를 안 받는다)
 for(var r=1;r<=SVS_TBL.off.length;r++)svsRingCells(r).forEach(function(p){
  if(occ[p[0]+","+p[1]])return;
  var m=svsMid(p[0],p[1]);
  h+='<text class="svtt" data-tt="'+p[0]+","+p[1]+'" x="'+m[0].toFixed(1)+'" y="'+(m[1]+3.5).toFixed(1)+'">'+svsTbl(p[0],p[1],SVS.pets)+"</text>";
 });
 // 캐슬
 var cc=svsPt(n/2,n/2), a=svsC0();
 h+='<polygon class="svcastle" points="'+svsBox(a,a,SVS_CASTLE)+'"/>'+
    '<polygon class="svcastle2" points="'+svsBox(a+1,a+1,SVS_CASTLE-2)+'"/>';
 // 랠리 선 — 도시에서 캐슬 중심으로. 캐슬 바닥 위에 긋는다(아래에 깔면 캐슬에 붙은 도시의 선이 통째로 가려진다)
 SVS.rallies.forEach(function(r){
  var c=r.city?svsCity(SVS,r.city):null;
  if(!c)return;
  var p=svsMid(c.x,c.y);
  h+='<line class="svline '+r.side+'" data-ml="'+r.id+'" data-phase="'+svsPhase(r,now)+'" x1="'+p[0].toFixed(1)+'" y1="'+p[1].toFixed(1)+
     '" x2="'+cc[0].toFixed(1)+'" y2="'+cc[1].toFixed(1)+'"/>';
 });
 // 캐슬 이름 + 포탑
 h+='<text class="svctx" x="'+cc[0].toFixed(1)+'" y="'+(cc[1]+6).toFixed(1)+'">'+L("캐슬","Castle")+'</text>';
 ["N","E","S","W"].forEach(function(d){
  var t=svsTurret(d), m=svsMid(t[0],t[1]);
  h+='<polygon class="svtur" points="'+svsBox(t[0]+0.15,t[1]+0.15,0.7)+'"/>'+
     '<text class="svtx" x="'+m[0].toFixed(1)+'" y="'+(m[1]+4).toFixed(1)+'">'+SVS_DIRS[d]+'</text>';
 });
 // 방위 — 네 꼭짓점 밖
 var tip={N:svsPt(0,0),E:svsPt(n,0),S:svsPt(n,n),W:svsPt(0,n)};
 h+='<text class="svlab" x="'+tip.N[0]+'" y="'+(tip.N[1]-12)+'">'+SVS_DIRS.N+'</text>'+
    '<text class="svlab" x="'+tip.S[0]+'" y="'+(tip.S[1]+22)+'">'+SVS_DIRS.S+'</text>'+
    '<text class="svlab" x="'+(tip.E[0]+13)+'" y="'+(tip.E[1]+4)+'">'+SVS_DIRS.E+'</text>'+
    '<text class="svlab" x="'+(tip.W[0]-13)+'" y="'+(tip.W[1]+4)+'">'+SVS_DIRS.W+'</text>';
 // 도시 — 아래쪽(앞쪽) 칸이 나중에 그려져야 라벨이 안 가린다
 var cs=SVS.cities.slice().sort(function(p,q){return (p.x+p.y)-(q.x+q.y);});
 var act={};
 SVS.rallies.forEach(function(r){if(r.city&&svsPhase(r,now)!=="landed")act[r.city]=true;});
 cs.forEach(function(c){
  var p=svsMid(c.x,c.y), tip=svsEsc(svsCityTip(c));
  var cls="svcity "+c.side+(c.lead?" lead":"")+(SVS.hold===c.id?" hold":"")+(SVS_SEL&&SVS_SEL.id===c.id?" sel":"")+(SVS_MOVE===c.id?" mv":"")+(act[c.id]?" act":"");
  h+='<g class="'+cls+'" data-id="'+c.id+'" tabindex="0" role="button" aria-label="'+tip+'"><title>'+tip+'</title>'+
     '<ellipse class="svhit" cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" rx="'+(SVS_HW*0.8)+'" ry="'+(SVS_HH*0.85)+'"/>'+
     '<circle class="svpin" cx="'+p[0].toFixed(1)+'" cy="'+(p[1]-2).toFixed(1)+'" r="'+(c.lead?10:7)+'"/>'+
     (c.lead?'<text class="svmk" x="'+p[0].toFixed(1)+'" y="'+(p[1]+2).toFixed(1)+'">★</text>':"")+"</g>";
 });
 // 이름은 핀을 다 그린 뒤에 얹는다 — 붙어 있는 도시의 핀이 옆 도시의 이름을 가리지 않게
 cs.forEach(function(c){
  var p=svsMid(c.x,c.y);
  h+='<text class="svnm" x="'+p[0].toFixed(1)+'" y="'+(p[1]+20).toFixed(1)+'">'+svsEsc(svsShort(svsNm(c)))+"</text>";
 });
 // 진행 중인 랠리 — 움직이는 점과 남은 시간. 자리는 svsTick 이 고친다
 SVS.rallies.forEach(function(r){
  var c=r.city?svsCity(SVS,r.city):null;
  if(!c)return;
  var p=svsMid(c.x,c.y), q=svsDotAt(r,p,cc,now);
  h+='<circle class="svdot '+r.side+'" data-mr="'+r.id+'" data-ml="'+r.id+'" data-phase="'+svsPhase(r,now)+'" data-x1="'+p[0].toFixed(1)+'" data-y1="'+p[1].toFixed(1)+
     '" data-x2="'+cc[0].toFixed(1)+'" data-y2="'+cc[1].toFixed(1)+'" cx="'+q[0].toFixed(1)+'" cy="'+q[1].toFixed(1)+'" r="5"/>'+
     '<text class="svcd" data-cd="land:'+r.id+'" x="'+p[0].toFixed(1)+'" y="'+(p[1]-17).toFixed(1)+'">'+svsCdText("land",r.id,"",now)+'</text>';
 });
 return h+"</svg>";
}
/* 행군 중이면 도시와 캐슬 사이의 그만큼 간 자리, 집결 중이면 도시, 도착했으면 캐슬 */
function svsDotAt(r,p,q,now){
 var f=svsClamp((now-svsDepart(r))/(r.march*SVS_MS),0,1);
 return [p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];
}
/* 조각을 갈아끼우면 그 안에서 포커스를 쥐고 있던 버튼이 사라진다 — 같은 일을 하는 새 버튼으로 포커스를 옮긴다.
   id 는 c숫자 · r숫자 꼴이고(svsClean 이 지킨다) 나머지 값은 우리가 적은 것이라 선택자에 그대로 넣어도 된다. */
function svsKeepFocus(box,draw){
 var a=typeof document!=="undefined"?document.activeElement:null, sel="";
 if(a&&a!==box&&box.contains&&box.contains(a)&&a.getAttribute)
  ["data-act","data-id","data-r","data-v"].forEach(function(k){
   var v=a.getAttribute(k); if(v!=null&&/^[\w-]*$/.test(v))sel+="["+k+'="'+v+'"]';});
 draw();
 if(sel&&box.querySelector){var b=box.querySelector(sel); if(b&&b.focus)b.focus();}
}
function svsDrawMap(){
 var m=svEl("svMap"); if(!m)return;
 svsKeepFocus(m,function(){m.innerHTML=svsMapHtml(svsNow());});
}

/* ── 선택 패널 — 빈 칸에 도시 놓기 · 고른 도시 고치기 ───────────────────── */
function svsSideSeg(cur,attr){
 return '<span class="seg svside">'+["us","en"].map(function(s){
  return '<button type="button" '+attr+'="'+s+'"'+(cur===s?' class="on"':"")+">"+svsSideNm(s)+"</button>";}).join("")+"</span>";
}
function svsSelHtml(){
 var msg=SVS_MSG?'<p class="note svmsg">'+SVS_MSG+"</p>":"";
 if(SVS_MODE==="live")
  return '<p class="note">'+L("⚔️ 전투 모드 — <b>지도의 랠리 리더를 누르면 그 리더의 랠리가 지금 시작된 것으로 기록</b>됩니다. 도시를 놓거나 고치려면 「배치」로 바꾸세요.",
    "⚔️ Battle mode — <b>tapping a rally lead on the map records that lead’s rally as starting now</b>. Switch to Layout to place or edit cities.")+"</p>"+msg;
 if(SVS_MOVE){
  var mc=svsCity(SVS,SVS_MOVE);
  if(mc)return '<div class="svform"><p><b>'+svsEsc(svsNm(mc))+"</b> — "+L("옮길 빈 칸을 지도에서 누르세요.","tap an empty cell on the map to move it there.")+
   '</p><div class="gio"><button type="button" class="chip" data-act="unmove">'+L("취소","Cancel")+"</button></div></div>"+msg;
 }
 var c=SVS_SEL&&SVS_SEL.id?svsCity(SVS,SVS_SEL.id):null;
 if(c){
  var cp=svsCityPets(SVS,c);
  var useTbl=c.march!=null&&svsTblAt(c.x,c.y)?'<button type="button" class="chip" data-act="usetbl">'+L("표 값 쓰기 ("+svsSec(svsAuto(SVS,c.x,c.y,cp))+")","Use table ("+svsSec(svsAuto(SVS,c.x,c.y,cp))+")")+"</button>":"";
  return '<div class="svform"><p class="jlab">'+L("고른 도시","Selected city")+' <span>'+svsEsc(svsPosNm(c.x,c.y))+" · "+
   svsAutoNm(c.x,c.y,cp)+(c.march!=null?" · "+L("실측 "+c.march+"초가 덮음","entered "+c.march+"s overrides"):"")+"</span></p>"+
   '<div class="svfrow svcellrow"><span class="svcelllb">📍 '+L("칸 고르기","Pick cell")+"</span>"+svsCellSel(c,'data-f="cell"',L("캐슬 둘레 칸 고르기 — 행군 시간을 칸별 표에서 채운다","Pick a cell around the castle — fills the march time from the cell table"))+useTbl+"</div>"+
   '<div class="svfrow">'+svsSideSeg(c.side,"data-cside")+
   '<input type="text" data-f="name" maxlength="'+SVS_NAME_MAX+'" value="'+svsEsc(c.name)+'" placeholder="'+svsEsc(L("이름","Name"))+'" aria-label="'+svsEsc(L("이름","Name"))+'">'+
   '<input type="text" data-f="tag" class="svtag" maxlength="'+SVS_TAG_MAX+'" value="'+svsEsc(c.tag)+'" placeholder="'+svsEsc(L("태그","Tag"))+'" aria-label="'+svsEsc(L("연맹·팀 태그","Alliance or team tag"))+'">'+
   '<input type="number" data-f="march" class="svsec" min="1" max="'+SVS_MARCH_MAX+'" value="'+(c.march!=null?c.march:"")+'" placeholder="'+svsAuto(SVS,c.x,c.y,cp)+'" aria-label="'+svsEsc(L("캐슬까지 행군 시간(초) 실측","Entered march time to the castle (s)"))+'">'+
   '<label class="svchk"><input type="checkbox" data-f="lead"'+(c.lead?" checked":"")+"> "+L("랠리 리더","Rally lead")+"</label>"+svsCityPetBtn(c)+"</div>"+
   '<div class="gio"><button type="button" class="chip" data-act="move">'+L("↔ 옮기기","↔ Move")+
   '</button><button type="button" class="chip" data-act="del">'+L("✕ 지우기","✕ Remove")+
   '</button><button type="button" class="chip" data-act="desel">'+L("선택 해제","Deselect")+"</button></div></div>"+msg;
 }
 if(SVS_SEL&&SVS_SEL.x!==undefined){
  var x=SVS_SEL.x,y=SVS_SEL.y,f=SVS_FORM;
  return '<div class="svform"><p class="jlab">'+L("빈 칸","Empty cell")+' <span>'+svsEsc(svsPosNm(x,y))+" · "+
   L("캐슬까지 ","to the castle: ")+svsAutoNm(x,y)+"</span></p>"+
   '<div class="svfrow">'+svsSideSeg(f.side,"data-fside")+
   '<input type="text" data-n="name" maxlength="'+SVS_NAME_MAX+'" value="'+svsEsc(f.name)+'" placeholder="'+svsEsc(L("이름","Name"))+'" aria-label="'+svsEsc(L("이름","Name"))+'">'+
   '<input type="text" data-n="tag" class="svtag" maxlength="'+SVS_TAG_MAX+'" value="'+svsEsc(f.tag)+'" placeholder="'+svsEsc(L("태그","Tag"))+'" aria-label="'+svsEsc(L("연맹·팀 태그","Alliance or team tag"))+'">'+
   '<input type="number" data-n="march" class="svsec" min="1" max="'+SVS_MARCH_MAX+'" value="'+svsEsc(f.march)+'" placeholder="'+svsAuto(SVS,x,y)+'" aria-label="'+svsEsc(L("캐슬까지 행군 시간(초) 실측","Entered march time to the castle (s)"))+'">'+
   '<label class="svchk"><input type="checkbox" data-n="lead"'+(f.lead?" checked":"")+"> "+L("랠리 리더","Rally lead")+"</label>"+
   '<button type="button" class="chip svadd" data-act="add">'+L("＋ 여기에 놓기","＋ Place here")+"</button></div></div>"+msg;
 }
 return '<p class="note">'+L("<b>빈 칸</b>을 누르면 도시를 놓고, <b>도시</b>를 누르면 고치거나 옮깁니다. 칸마다 캐슬까지의 행군(표 또는 추정)이 나옵니다.",
   "Tap an <b>empty cell</b> to place a city, or a <b>city</b> to edit or move it. Each cell shows its march to the castle (table or estimate).")+"</p>"+msg;
}
function svsDrawSel(){var e=svEl("svSel"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsSelHtml();});}

/* ── 리더 명단 — 한 표에 칸 · 🐾 · 행군 · 🛡 수성 ──────────────────────────
   행군 칸은 실측 입력이다(비우면 표 · 추정 — placeholder 가 그 값). 오른쪽 글자가 지금 쓰는 값과 출처다. */
function svsRosterHtml(){
 if(!SVS.cities.length)return '<p class="note">'+L("아직 놓은 도시가 없습니다. 지도의 빈 칸을 눌러 랠리 리더부터 놓으세요.","No cities yet. Tap an empty cell on the map and start with the rally leads.")+"</p>";
 var ord=SVS.cities.slice().sort(function(p,q){
  return (p.side===q.side?0:p.side==="us"?-1:1)||((q.lead?1:0)-(p.lead?1:0))||(svsMarch(SVS,p)-svsMarch(SVS,q));});
 return '<div class="xscroll"><table class="svtb svldr"><thead><tr><th></th><th>'+L("이름","Name")+"</th><th>"+L("칸","Cell")+"</th><th>🐾</th><th>"+L("행군 (실측 · 쓰는 값)","March (entered · in use)")+
  "</th><th>"+L("🛡 수성 · 🔗 카렐 조","🛡 Garrison · 🔗 Counter group")+"</th></tr></thead><tbody>"+
  ord.map(function(c){
   var pt=svsCityPets(SVS,c), src=c.march!=null?L("실측","entered"):svsSrcNm(svsAutoSrc(c.x,c.y)), hold=SVS.hold===c.id;
   return '<tr'+(hold?' class="hold"':"")+'><td><span class="svside2 '+c.side+'" title="'+svsEsc(svsSideNm(c.side))+'">'+(c.side==="en"?L("상","E"):L("우","O"))+"</span></td>"+
    '<td><button type="button" class="svnmb" data-act="rsel" data-id="'+c.id+'" title="'+svsEsc(L("지도에서 고르기","Select on map"))+'"><b>'+(c.lead?"★ ":"")+svsEsc(svsNm(c))+"</b>"+(c.tag?' <span class="note">['+svsEsc(c.tag)+"]</span>":"")+"</button></td>"+
    "<td>"+svsCellSel(c,'data-cell="'+c.id+'"',L(svsNm(c)+" 칸 고르기",svsNm(c)+" cell"))+"</td>"+
    "<td>"+svsCityPetBtn(c)+"</td>"+
    '<td class="svmvc"><input type="number" class="svsec" data-m="'+c.id+'" min="1" max="'+SVS_MARCH_MAX+'" value="'+(c.march!=null?c.march:"")+
     '" placeholder="'+svsAuto(SVS,c.x,c.y,pt)+'" aria-label="'+svsEsc(L(svsNm(c)+" 행군 시간(초) 실측",svsNm(c)+" entered march time (s)"))+'">'+
     ' <b data-use="'+c.id+'">'+svsSec(svsMarch(SVS,c))+'</b> <span class="note" data-src="'+c.id+'">'+src+"</span></td>"+
    "<td>"+(c.side==="us"&&c.lead?'<button type="button" class="chip svhd'+(hold?" on":"")+'" data-act="hold" data-id="'+c.id+'" aria-pressed="'+hold+'" aria-label="'+
      svsEsc(L(svsNm(c)+" 수성 중 표시",svsNm(c)+" garrison mark"))+'">🛡'+(hold?" "+L("수성","garrison"):"")+"</button>":c.side==="en"&&c.lead?svsMapSel(c):"")+"</td></tr>";
  }).join("")+"</tbody></table></div>"+
  (SVS.hold?'<p class="note" data-k="holdnote">'+L("🛡 수성 중인 리더는 콜 · 카운터 표 · 랠리 걸기에서 빠집니다(이미 연 랠리는 그대로). 성에 들어가 있는 리더라고 보고 손으로 켜고 끕니다 — 한 명만.",
   "🛡 The garrison lead is left out of calls, the counter table and starting rallies (a rally already opened stays). Set by hand for the lead sitting in the castle — one lead only.")+"</p>":"");
}
function svsDrawRoster(){var e=svEl("svRoster"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsRosterHtml();});}
/* ── 상대 리더 → 카렐(카운터 랠리) 조 (2026-12-10 · 오너 요청) ──────────────────────
   「A 가 랠리를 걸면 카렐 1조, D 가 걸면 카렐 2조」 — 상대 랠리 리더마다 받을 조를 이어 둔다. 전투 탭에서 그 리더의 빨간 버튼을 누르면
   그 조의 카운터 콜이 바로 서고(svsAutoCall), 조에 내릴 오더 한 줄(svsOrderText)을 복사한다. */
function svsMapSel(c){
 var gid=svsEnemyGroup(SVS,c.id)||"";
 if(!SVS.groups.length)return '<span class="note" data-k="nomap" title="'+svsEsc(L("「👥 랠리 조」에서 조를 먼저 만드세요","Make a group in “👥 Rally groups” first"))+'">—</span>';
 return '<select class="svmap" data-emap="'+c.id+'" aria-label="'+svsEsc(L(svsNm(c)+"이(가) 걸면 받을 카렐 조",svsNm(c)+": counter group when it starts"))+'"><option value="">'+L("🔗 없음","🔗 none")+"</option>"+
  SVS.groups.map(function(g){return '<option value="'+g.id+'"'+(g.id===gid?" selected":"")+">🔗 "+svsEsc(svsGrpNm(g))+"</option>";}).join("")+"</select>";
}
/* 명단의 카렐 조 select — input · change 를 둘 다 듣는다(같은 값이면 건너뛴다) */
function svsMapPick(t){
 var id=t&&t.getAttribute?t.getAttribute("data-emap"):null;
 if(!id||(svsEnemyGroup(SVS,id)||"")===t.value)return false;
 if(!svsSetEnemyGroup(SVS,id,t.value||null))return false;
 svsCommit({roster:true});
 return true;
}

/* ── 랠리 조 (2026-12-09) — 우리 랠리 리더를 착탄 순서대로 묶어 이름을 붙인다 ──────────
   전투 탭 맨 끝 자리에서 조 한 줄의 버튼 한 번으로 콜 · 카운터 · 대기 콜을 건다. 콜이 끝나도 조는 남는다.
   버튼은 data-r = 조 id · data-id = 리더 id 로 적는다 — svsKeepFocus 가 그 둘로 다시 그린 뒤의 같은 버튼을 찾는다. */
function svsGrpNm(g){return g&&g.name?g.name:L("이름 없는 조","Unnamed group");}
function svsGrpNew(){var n=SVS.groups.length+1;return L(n+"조","Group "+n);}
function svsGrpsHtml(){
 var us=svsLeads(SVS,"us"), h='<p class="note" data-k="ghelp">'+L("조 = 우리 랠리 리더를 <b>착탄 순서대로</b> 묶은 것입니다. 「전투」 탭 맨 아래에서 조 옆의 버튼 한 번으로 콜 · 카운터 · 대기 콜을 겁니다. 콜이 끝나도 조는 남고, 한 리더가 여러 조에 들어도 됩니다.",
   "A group lines up your rally leads <b>in landing order</b>. At the bottom of Battle, one button next to a group starts a call, a counter or a waiting call. Groups stay after a call ends, and a lead may be in several groups.")+"</p>"+
  '<p class="note" data-k="maphelp">'+L("🔗 상대 랠리 리더마다 <b>카렐 조</b>를 이어 두면(위 「리더」 표의 상대 줄), 전투 탭에서 그 상대의 빨간 버튼을 누르는 순간 그 조의 카운터 콜이 서고 조에 내릴 오더가 복사됩니다. 대기 콜이 서 있으면 대기 콜이 먼저입니다.",
   "🔗 Link a <b>counter group</b> to each enemy rally lead (enemy rows of the leader table above): tapping that enemy’s red button in Battle starts the group’s counter call and copies the order for the group. A staged waiting call goes first.")+"</p>";
 if(!us.length)return h+'<p class="note">'+L("우리 랠리 리더를 먼저 지도에 놓으세요.","Place your rally leads on the map first.")+"</p>";
 SVS.groups.forEach(function(g){
  var armed=svsIsArmed("gdel:"+g.id), rest=us.filter(function(c){return g.ids.indexOf(c.id)<0;});
  h+='<div class="svgx" data-gid="'+g.id+'"><div class="gh">'+
   '<input type="text" data-act="gname" data-r="'+g.id+'" maxlength="'+SVS_NAME_MAX+'" value="'+svsEsc(g.name)+'" placeholder="'+svsEsc(L("조 이름","Group name"))+'" aria-label="'+svsEsc(L("조 이름","Group name"))+'">'+
   (rest.length?'<select data-act="gadd" data-r="'+g.id+'" aria-label="'+svsEsc(L(svsGrpNm(g)+"에 리더 넣기","Add a lead to "+svsGrpNm(g)))+'"><option value="">'+L("＋ 리더 넣기","＋ Add lead")+"</option>"+
    rest.map(function(c){return '<option value="'+c.id+'">'+svsEsc(svsNm(c))+" · "+svsSec(svsMarch(SVS,c))+"</option>";}).join("")+"</select>":"")+
   '<button type="button" class="chip" data-act="gdel" data-r="'+g.id+'">'+(armed?L("한 번 더 누르면 지웁니다","Tap again to delete"):"🗑 "+L("조 지우기","Delete group"))+"</button></div>";
  var foes=svsGroupFoes(SVS,g.id);
  h+='<p class="note" data-k="gfoes">🔗 '+(foes.length?L("자동 카운터: ","Auto counter for: ")+foes.map(function(c){return "<b>"+svsEsc(svsNm(c))+"</b>";}).join(" · ")+
   L(" — 이 상대가 걸면 이 조가 바로 카운터 콜을 겁니다."," — when one of these starts, this group calls a counter at once.")
   :L("이어 둔 상대 없음 — 「리더」 표의 상대 줄에서 고릅니다.","No enemy linked — pick it on an enemy row of the leader table."))+"</p>";
  if(!g.ids.length)h+='<p class="note">'+L("아직 리더가 없습니다 — 「＋ 리더 넣기」에서 도착할 순서대로 넣으세요.","No leads yet — add them with “＋ Add lead” in landing order.")+"</p>";
  else h+="<ol>"+g.ids.map(function(id,j){
   var c=svsCity(SVS,id), nm=svsEsc(svsNm(c));
   return '<li data-gm="'+id+'"><b>'+nm+'</b> <span class="note">'+L("행군 ","march ")+svsSec(svsMarch(SVS,c))+(SVS.hold===id?" · 🛡 "+L("수성","garrison"):"")+"</span>"+
    '<span class="svmv"><button type="button" class="chip" data-act="gup" data-r="'+g.id+'" data-id="'+id+'"'+(j?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(c)+" 먼저 도착",svsNm(c)+" land earlier"))+'">↑</button>'+
    '<button type="button" class="chip" data-act="gdn" data-r="'+g.id+'" data-id="'+id+'"'+(j<g.ids.length-1?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(c)+" 나중에 도착",svsNm(c)+" land later"))+'">↓</button>'+
    '<button type="button" class="chip" data-act="gout" data-r="'+g.id+'" data-id="'+id+'" aria-label="'+svsEsc(L(svsNm(c)+" 조에서 빼기","Remove "+svsNm(c)+" from the group"))+'">✕</button></span></li>';}).join("")+"</ol>";
  h+="</div>";
 });
 return h+'<div class="gio"><button type="button" class="btn sm" data-act="gnew"'+(SVS.groups.length>=SVS_GROUP_MAX?" disabled":"")+">"+L("＋ 새 조","＋ New group")+"</button>"+
  (SVS.groups.length>=SVS_GROUP_MAX?'<span class="note">'+L("조는 "+SVS_GROUP_MAX+"개까지입니다.","Up to "+SVS_GROUP_MAX+" groups.")+"</span>":"")+"</div>";
}
function svsDrawGrps(){var e=svEl("svGrps"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsGrpsHtml();});}
function svsGrpClick(b){
 var act=b.getAttribute("data-act"), gid=b.getAttribute("data-r"), id=b.getAttribute("data-id");
 if(act==="gnew"){if(svsGroupAdd(SVS,svsGrpNew())){svsCommit();var e=svEl("svGrps"), ins=e&&e.querySelectorAll?e.querySelectorAll('input[data-act="gname"]'):[];if(ins.length&&ins[ins.length-1].focus)ins[ins.length-1].focus();}return;}
 if(act==="gdel"){if(svsArm("gdel:"+gid)){if(svsGroupDel(SVS,gid)){SVS_FLASH="";svsCommit();}}else svsDrawGrps();return;}
 if(act==="gup"||act==="gdn"){if(svsGroupMove(SVS,gid,id,act==="gup"?-1:1))svsCommit();return;}
 if(act==="gout"){if(svsGroupOut(SVS,gid,id))svsCommit();}
}
/* 조 이름은 치는 동안 패널을 다시 그리지 않는다 · 리더 넣기 select 는 input 과 change 를 둘 다 듣는다(같은 리더를 두 번 넣지 않는다) */
function svsGrpInput(t){
 var act=t&&t.getAttribute?t.getAttribute("data-act"):null, gid=act?t.getAttribute("data-r"):null;
 if(act==="gname"){if(svsGroupName(SVS,gid,t.value))svsCommit({grps:true});return;}
 if(act==="gadd"&&t.value){if(svsGroupPut(SVS,gid,t.value))svsCommit();}
}
/* 조에서 뺀 리더 안내 — 「Bolt(콜 A 진행 중)」 */
function svsGrpWhy(o){return o.why==="hold"?"🛡 "+L("수성","garrison"):o.why==="call"?L("콜 "+o.cid+" 진행 중","in call "+o.cid):L("랠리 중","in a rally");}
function svsGrpOutHtml(out){
 if(!out||!out.length)return "";
 return " ⚠ "+L("뺀 리더: ","Left out: ")+out.map(function(o){var c=svsCity(SVS,o.id);return "<b>"+svsEsc(c?svsNm(c):o.id)+"</b>("+svsGrpWhy(o)+")";}).join(" · ")+".";
}
/* 조 줄 안의 짧은 사유 — 좁은 오른쪽 반에서도 한 줄에 들도록(긴 사유는 title) */
function svsGrpWhyS(o){return o.why==="hold"?"🛡":o.why==="call"?o.cid:L("랠리","rally");}
/* 전투 탭 맨 끝 자리의 조 한 줄 — 조 이름(눌러서 리더 고르기로 불러오기) · 착탄 순서 · 콜 버튼 */
function svsGrpRowHtml(g,tail,now){
 var f=svsGroupFree(SVS,g.id,now), out=Object.create(null);
 f.out.forEach(function(o){out[o.id]=o;});
 var mem=g.ids.map(function(id){
  var c=svsCity(SVS,id), nm=svsEsc(c?svsNm(c):id);
  return out[id]?'<span class="go" title="'+svsEsc(svsGrpWhy(out[id]))+'"><s>'+nm+'</s><span class="note">('+svsGrpWhyS(out[id])+")</span></span>":nm;}).join(" → ");
 var h='<div class="svgr" data-gr="'+g.id+'" data-hk="gr:'+g.id+'"><button type="button" class="chip" data-act="gload" data-r="'+g.id+'" title="'+
  svsEsc(L("리더 고르기에 불러오기 — 사람 · 순서를 바꿔 걸 때","Load into the lead picker — to change leads or order before calling"))+'"><b>'+svsEsc(svsGrpNm(g))+"</b></button>"+
  '<span class="gm" title="'+svsEsc(g.ids.map(function(id){var c=svsCity(SVS,id),o=out[id];return (c?svsNm(c):id)+(o?" ("+svsGrpWhy(o)+")":"");}).join(" → "))+'">'+mem+'</span><span class="r">';
 if(!f.ids.length)h+='<span class="note" data-k="gnone">'+L("쓸 리더 없음","none free")+"</span>";
 else if(tail)h+='<button type="button" class="btn sm en" data-act="gcall" data-k="counter" data-r="'+g.id+'" data-en="'+tail.id+'">'+L("📣 카운터 (+"+svsAimOff(SVS,tail)+"초)","📣 Counter (+"+svsAimOff(SVS,tail)+"s)")+"</button>";
 else h+='<button type="button" class="btn sm" data-act="gcall" data-k="now" data-r="'+g.id+'">'+L("⏱ 지금 콜","⏱ Call now")+"</button>"+
  (SVS.wait?"":'<button type="button" class="btn sm" data-act="gwait" data-r="'+g.id+'">'+L("⏸ 대기","⏸ Wait")+"</button>");
 return h+"</span></div>";
}
/* 조로 콜을 건다. 막히면 그 조를 리더 고르기에 불러와 막힌 이유와 「가장 이른 시각으로 콜」을 보인다 */
function svsGrpCall(gid,kind,enId,now){
 var g=svsGroup(SVS,gid);
 SVS_CALLMSG=null;SVS_CHAT=null;
 if(!g)return false;
 var res=svsGroupCall(SVS,gid,kind,now,enId||null), warn=svsGrpOutHtml(res.out);
 if(res.cl){
  SVS_COMPOSE=false;
  SVS_FLASH="📣 "+L("<b>"+svsEsc(svsGrpNm(g))+"</b> → 콜 "+res.cl.cid,"<b>"+svsEsc(svsGrpNm(g))+"</b> → call "+res.cl.cid)+" — "+svsCallTgt(res.cl)+"."+warn;
  svsAudio();svsCommit({map:false,sel:true,roster:true});
  return true;
 }
 if(!res.ids.length){SVS_FLASH="⛔ "+L("<b>"+svsEsc(svsGrpNm(g))+"</b> 에 지금 쓸 리더가 없습니다.","<b>"+svsEsc(svsGrpNm(g))+"</b> has no lead free now.")+warn;svsDrawLive();return false;}
 if(res.land==null){svsDrawLive();return false;}
 SVS.pick=res.ids.slice();SVS.order="manual";SVS_COMPOSE=true;
 SVS_CALLMSG={r:res.vs||"",html:svsBlockedHtml(res.vs||"",now,res.land)};
 SVS_FLASH=warn?"⚠ "+L("<b>"+svsEsc(svsGrpNm(g))+"</b> 콜이 막혀 리더 고르기에 불러왔습니다.","The <b>"+svsEsc(svsGrpNm(g))+"</b> call was blocked — loaded into the lead picker.")+warn:"";
 svsCommit({map:false,sel:true,roster:true});
 return false;
}

/* ── 카운터 가능 표 ────────────────────────────────────────────────────
   전투 전에 "누가 누구를 받을 수 있나" 를 미리 본다. 전투 중에는 카드가 같은 값을 줄마다 세지만,
   상대 여섯이 한꺼번에 걸면 그 자리에서 배정을 짤 시간이 없다. 시각이 안 드는 표라 틱이 건드리지 않는다. */
function svsMxNum(v){return String(Math.round(v*10)/10);}
function svsMxHtml(){
 var mx=svsMatrix(SVS), hc=SVS.hold?svsCity(SVS,SVS.hold):null;
 if(hc&&!mx.us.length&&mx.en.length)return '<p class="note" data-k="hold">'+L("🛡 수성 중인 <b>"+svsEsc(svsNm(hc))+"</b> 을(를) 빼면 우리 랠리 리더가 없어 표를 낼 수 없습니다.",
   "🛡 Apart from <b>"+svsEsc(svsNm(hc))+"</b> (garrison) there is no rally lead of ours, so there is no table.")+"</p>";
 if(!mx.us.length||!mx.en.length)return '<p class="note">'+L("우리와 상대의 랠리 리더가 지도에 하나씩은 있어야 표가 나옵니다.","The table needs at least one rally lead on each side of the map.")+"</p>";
 var head=function(c){
  return svsEsc(svsNm(c))+"<span>"+svsSec(c.march)+(c.est?" "+svsSrcNm(c.src):"")+"</span>";
 };
 var can=function(c){return c.state==="wait"||c.state==="soon";};
 var cell=function(c){
  var late=L("도착 +"+svsMxNum(c.best)+"초","lands +"+svsMxNum(c.best)+"s");
  if(c.state==="late")return '<td data-k="no">✕ <span>'+late+"</span></td>";
  if(c.state==="go")return '<td data-k="edge">'+L("즉시","at once")+" <span>"+late+"</span></td>";
  return '<td data-k="ok"><b>'+L(svsMxNum(c.wait)+"초 뒤","in "+svsMxNum(c.wait)+"s")+"</b></td>";
 };
 var h='<div class="xscroll"><table class="svmx"><thead><tr><th>'+L("우리 ↓ · 상대 →","Ours ↓ · Enemy →")+"</th>"+
  mx.en.map(function(e){return "<th>"+head(e)+"</th>";}).join("")+"</tr></thead><tbody>"+
  mx.us.map(function(u,i){
   return "<tr><th>"+head(u)+"</th>"+mx.cells[i].map(cell).join("")+"</tr>";}).join("")+"</tbody></table></div>";
 h+='<p class="cap">'+L("<b>N초 뒤</b> = 상대가 랠리를 건 순간부터 N초 뒤에 집결을 시작하면 상대 도착 "+SVS.gap+"초 뒤에 도착합니다. "+
   "<b>즉시</b> = 상대가 건 그 순간에 같이 집결해야 합니다 — 그러면 적힌 만큼 뒤에 도착합니다. <b>✕</b> = 같이 걸어도 적힌 만큼 뒤에 도착합니다 — 간격을 못 맞춥니다.",
   "<b>in Ns</b> = start gathering N seconds after the enemy starts and you land "+SVS.gap+"s after they do. "+
   "<b>at once</b> = you must start the instant they do — then you land that much later. <b>✕</b> = even starting together you land that much later — the gap cannot be made.")+"</p>";
 var names=function(a){return a.map(function(c){return "<b>"+svsEsc(svsNm(c))+"</b>";}).join(" · ");};
 var bare=mx.en.filter(function(e,j){return !mx.us.some(function(u,i){return can(mx.cells[i][j]);});});
 var idle=mx.us.filter(function(u,i){return !mx.cells[i].some(can);});
 // 「즉시」 칸은 세지 않는다 — 건 순간에 같이 눌러야 하는 자리라, "상대가 건 뒤에 집결해서" 맞추는 길이 아니다
 if(bare.length)h+='<p class="note" data-k="bare">⚠️ '+L("상대가 건 뒤에 집결해서는 간격 "+SVS.gap+"초를 맞출 우리 리더가 없는 상대: ","No lead of ours can make the "+SVS.gap+"s gap by starting after they do — against: ")+names(bare)+"</p>";
 if(idle.length)h+='<p class="note" data-k="idle">⚠️ '+L("어느 상대에게도, 상대가 건 뒤에 집결해서는 간격 "+SVS.gap+"초를 못 맞추는 우리 리더: ","Leads of ours that cannot make the "+SVS.gap+"s gap against anyone by starting after they do: ")+names(idle)+"</p>";
 if(hc)h+='<p class="note" data-k="hold">'+L("🛡 수성 중으로 표시한 <b>"+svsEsc(svsNm(hc))+"</b> 은(는) 표에서 뺐습니다.","🛡 <b>"+svsEsc(svsNm(hc))+"</b> is marked as garrison and is left out of the table.")+"</p>";
 h+='<p class="cap">'+L("행군 시간만으로 낸 표입니다 — 행군이 실제와 1초 다르면 집결 시각도 1초 달라집니다. 「추정」이라고 적힌 행군은 그 리더의 첫 랠리가 출발할 때 게임에서 보고 고치세요. "+
   "한 리더는 한 번에 랠리 하나만 엽니다. <b>누가 누구를 받을지는 이 표가 정해 주지 않습니다.</b>",
   "This table comes from march times alone — if a march is off by one second, the start time is off by one second. Fix a march marked “est.” from what the game shows when that lead’s first rally departs. "+
   "A lead runs one rally at a time. <b>The table does not decide who takes whom.</b>")+"</p>";
 return h;
}
function svsDrawMx(){var e=svEl("svMx"); if(e)e.innerHTML=svsMxHtml();}

/* ── 전투 화면 (2026-12-09 개편) ─────────────────────────────────────────
   전투 탭은 네 덩어리다 — 상대 트리거 한 줄(#svTrig) · 캐슬 도착 타임라인(#svLive) · 우리 리더 상태(#svFree) · 다음 할 일(#svNx).
   전체화면 카운트다운(#svFs)은 그 위에 덮는다. 구조만 그리고, 숫자는 data-cd 노드에 한 번 채워 두면 svsTick 이 고친다.
   타임라인은 랠리 · 콜 줄을 캐슬 도착 시각 순으로 세우고, 같은 편이 이어지는 것을 한 묶음으로 접는다.
   묶음의 이름(카운터 · 역카운터 · 역역카운터)은 도착 순서로만 붙인다(svsChain 과 같은 잣대). */
function svsCdText(kind,a,b,now){
 var r;
 if(kind==="clock")return svsGT(now);
 if(kind==="nowl"){var nl=svsCallNowLand(SVS,now);return nl==null?"":svsGT(nl);}
 if(kind==="cc")return svsCcText(svsCallPh(a,b,now));
 if(kind==="nextl"){var t=svsNextLand(now);return t==null?"":svsCd((t-now)/SVS_MS);}
 if(kind==="dep"||kind==="land"||kind==="ph"){
  r=svsRally(SVS,a);
  if(!r)return "";
  if(kind==="ph"){
   var p=svsPhase(r,now);
   return p==="gather"?L("출발 ","departs ")+svsCd((svsDepart(r)-now)/SVS_MS):p==="march"?L("도착 ","lands ")+svsCd((svsLand(r)-now)/SVS_MS):L("도착함","landed");
  }
  var tt=((kind==="dep"?svsDepart(r):svsLand(r))-now)/SVS_MS;
  return tt>0?svsCd(tt):kind==="dep"?L("출발함","Departed"):L("도착","Landed");
 }
 return "";
}
function svsCdNode(kind,a,b,now,cls){
 return '<b'+(cls?' class="'+cls+'"':"")+' data-cd="'+kind+":"+a+(b?":"+b:"")+'">'+svsCdText(kind,a,b,now)+"</b>";
}
function svsPhaseNm(ph){return {gather:L("집결 중","Gathering"),march:L("행군 중","Marching"),landed:L("도착함","Landed")}[ph];}
function svsKindNm(k){
 return {now:L("지금 콜","Now call"),at:L("시각 지정 콜","Timed call"),counter:L("카운터 콜","Counter call")}[k]||L("동시 도착","Sync landing");
}
function svsCallPhNm(ph){
 return {wait:L("대기 · 집결 시작까지","Wait · opens in"),soon:L("곧 · 집결 시작까지","Soon · opens in"),ready:L("준비 · 집결 시작까지","Ready · opens in"),
  open:L("지금 집결을 여세요","Open your rally now"),fill:L("집결 중 · 출발까지","Filling · departs in"),
  march:L("행군 중 · 도착까지","Marching · lands in"),landed:L("도착","Landed")}[ph]||"";
}
/* 콜 cid 의 리더 id 의 지금 단계 — 콜의 줄과 그 리더가 실제로 연 랠리로 낸다 */
function svsCallPh(cid,id,now){
 var rows=svsSyncRows(SVS,now,cid);
 for(var i=0;i<rows.length;i++)if(rows[i].id===id)return svsCallPhase(rows[i],rows[i].done?svsRally(SVS,rows[i].done):null,now);
 return {ph:"landed",t:0};
}
/* 남은 시간은 올림한다 — 0:00 이 되는 순간이 집결을 여는 순간이다 */
function svsCcText(p){return p.ph==="landed"?L("도착","Landed"):p.ph==="open"?L("지금!","NOW"):svsMs(p.t);}
/* 아직 안 연 줄 — 모든 콜에서 집결 시작이 이른 순. 다음 할 일 · 전체화면 · 소리 · 「지금 열 콜」이 이것을 읽는다.
   「지금!」 유예가 지나도 안 누른 줄은 연 것으로 본다(집결 중으로 넘어간다 · 「열었음」 버튼은 묶음에 남는다). */
function svsQueue(now){
 var q=[];
 SVS.calls.forEach(function(cl){
  svsSyncRows(SVS,now,cl.cid).forEach(function(w,i){
   if(w.state==="done"||w.state==="busy")return;
   var p=svsCallPhase(w,null,now);
   if(p.ph==="wait"||p.ph==="soon"||p.ph==="ready"||p.ph==="open")q.push({cid:cl.cid,w:w,ph:p,pos:i+1,of:cl.items.length});
  });
 });
 return q.sort(function(p,q2){return p.w.start-q2.w.start;});
}
/* 다음 캐슬 도착(살아 있는 랠리 · 아직 안 연 콜 줄) */
function svsNextLand(now){
 var t=null, f=function(v){if(v>now&&(t==null||v<t))t=v;};
 SVS.rallies.forEach(function(r){f(svsLand(r));});
 SVS.calls.forEach(function(cl){cl.items.forEach(function(it){if(it.delta==null)f(it.goal);});});
 return t;
}
/* 콜이 겨눈 상대 — 「→ 렉스」. 카운터 콜이 아니면 콜의 종류 */
function svsCallTgt(cl){
 var en=cl&&cl.vs?svsRally(SVS,cl.vs):null;
 if(!cl)return "";
 var g=cl.grp?svsGroup(SVS,cl.grp):null;
 if(g)return svsEsc(svsGrpNm(g))+" · "+svsCallTgt({kind:cl.kind,vs:cl.vs,land:cl.land});
 if(cl.kind==="counter")return en?"→ "+svsEsc(svsRallyNm(en))+" "+svsSigned((cl.land-svsLand(en))/SVS_MS)+L("초","s"):"→ "+L("(기록으로 내려간 상대)","(enemy rally in the log)");
 return svsKindNm(cl.kind);
}
function svsOpened(cl,now){
 var rows=svsSyncRows(SVS,now,cl.cid);
 return {n:rows.filter(function(w){return w.state==="done";}).length,of:rows.length};
}
/* 묶음 이름 — d = 편이 바뀐 횟수(맨 앞 묶음이 0). 1 = 카운터 · 2 = 역카운터 · 3 = 역역카운터 … */
function svsRoleNm(d){
 if(d<1)return "";
 var pre=L("역","re-"), k="";
 for(var i=1;i<d;i++)k+=pre;
 return k+L("카운터","counter");
}
/* 타임라인의 줄 — 살아 있는 랠리(콜에 든 것은 그 콜의 줄로) + 콜의 줄. 도착 순 · 같은 순간이면 상대가 먼저 */
function svsTimeline(now){
 var inCall=Object.create(null), ev=[];
 SVS.calls.forEach(function(cl){
  cl.items.forEach(function(it){
   var live=SVS.rallies.filter(function(r){return r.city===it.id&&r.goal===it.goal;})[0]||null;
   if(live)inCall[live.id]=cl.cid;
   ev.push({k:"c:"+cl.cid,side:"us",cl:cl,it:it,r:live,land:live?svsLand(live):it.delta!=null?it.goal+it.delta*SVS_MS:it.goal});
  });
 });
 SVS.rallies.forEach(function(r){
  if(!inCall[r.id])ev.push({k:r.side==="en"?"en":"us",side:r.side,r:r,land:svsLand(r)});
 });
 ev.sort(function(p,q){return (p.land-q.land)||((p.side==="en"?0:1)-(q.side==="en"?0:1));});
 var gs=[];
 ev.forEach(function(x){
  var g=gs.length?gs[gs.length-1]:null;
  if(!g||g.k!==x.k){g={k:x.k,side:x.side,cl:x.cl||null,ev:[]};gs.push(g);}
  g.ev.push(x);
 });
 var prev={en:null,us:null};   // 편마다 마지막 묶음 — 반대편 묶음을 받는지 볼 때 쓴다
 gs.forEach(function(g){
  g.t=g.ev[0].land; g.end=g.ev[g.ev.length-1].land;
  g.key=g.cl?"c:"+g.cl.cid:(g.side==="en"?"e:":"u:")+g.ev[0].r.id;
  var p=prev[g.side==="en"?"us":"en"];
  g.ans=!!(p&&p.t<g.t&&svsAnswers(g,p));
  g.d=g.ans?p.d+1:0;
  prev[g.side]=g;
 });
 return gs;
}
/* 이 묶음이 바로 앞 반대편 묶음 p 를 받는가 — 그때만 카운터 · 역카운터 … 이름을 붙인다(2026-12-10 · QA).
   콜 = p 의 랠리를 겨눈 카운터 콜(cl.vs) · 콜 밖 우리 랠리 = p 를 겨눈 랠리(r.vs)가 있거나 p 가 도착하기 전에 건 랠리 ·
   상대 = p 가 도착하기 전에 건 랠리가 있다. 「지금 콜」 · 시각 지정 콜처럼 아무것도 안 겨눈 콜은 앞 묶음과 붙어 있어도 받는 것이 아니다. */
function svsAnswers(g,p){
 var ids=p.ev.map(function(x){return x.r?x.r.id:"";});
 if(g.cl)return g.cl.kind==="counter"&&!!g.cl.vs&&ids.indexOf(g.cl.vs)>=0;
 return g.ev.some(function(x){return x.r&&((x.r.vs&&ids.indexOf(x.r.vs)>=0)||x.r.t0<=p.end);});
}
/* 상대 묶음을 받는 것 — 그 묶음의 랠리를 겨눈 콜 · 없으면 다음 묶음(우리 편이면) */
function svsCoverHtml(gs,i,now){
 var g=gs[i], ids=g.ev.map(function(x){return x.r.id;}), out=[];
 SVS.calls.forEach(function(cl){
  if(cl.vs&&ids.indexOf(cl.vs)>=0){
   var en=svsRally(SVS,cl.vs);
   out.push('<span class="pill us" data-k="cover">'+L("콜 "+cl.cid+" 가 받음 · "+svsEsc(svsRallyNm(en))+" "+svsSigned((cl.land-svsLand(en))/SVS_MS)+"초",
    "Call "+cl.cid+" takes it · "+svsEsc(svsRallyNm(en))+" "+svsSigned((cl.land-svsLand(en))/SVS_MS)+"s")+"</span>");
  }
 });
 if(!out.length){
  var nx=gs[i+1];
  if(nx&&nx.side==="us")out.push('<span class="pill ok" data-k="cover">'+L("받는 우리 랠리 · ","Covered by ours · ")+
   (nx.cl?L("콜 "+nx.cl.cid,"call "+nx.cl.cid):svsEsc(svsRallyNm(nx.ev[0].r)))+" "+svsSigned((nx.t-g.end)/SVS_MS)+L("초","s")+"</span>");
  else out.push('<span class="pill bad" data-k="nocover">'+L("받는 우리 랠리 없음","No rally of ours behind it")+"</span>");
 }
 return '<div class="gf">'+out.join("")+"</div>";
}
function svsHm(ms){return svsGT(ms).slice(3);}   // 「36:38」 — 분:초만(시는 머리 시계에 있다)
/* 묶음 안의 한 줄 */
function svsMemHtml(g,x,now,act){
 var c=x.it?svsCity(SVS,x.it.id):x.r&&x.r.city?svsCity(SVS,x.r.city):null;
 var nm=x.it?(c?svsNm(c):"?"):svsRallyNm(x.r), march=x.r?x.r.march:c?svsMarch(SVS,c):0;
 var pet=c&&c.side==="us"&&svsCityPets(SVS,c)?'<span class="pet" title="'+svsEsc(L("펫 버프 켬","pet buff on"))+'">🐾</span>':"";
 var st="", hk="m:"+(x.it?g.cl.cid+":"+x.it.id:x.r.id), attr="";
 if(x.it){
  var w=null;
  svsSyncRows(SVS,now,g.cl.cid).forEach(function(q){if(q.id===x.it.id)w=q;});
  if(w){
   var p=svsCallPhase(w,w.done?svsRally(SVS,w.done):null,now);
   attr=' data-cc="'+g.cl.cid+":"+w.id+'" data-cp="'+p.ph+'"';
   if(w.state==="done")st=(w.delta!=null&&Math.abs(w.delta)>SVS_OPEN_TOL?'<span class="dv" data-k="dv" title="'+svsEsc(L("정한 시각보다 "+svsSigned(w.delta)+"초에 열어 그만큼 다르게 도착","opened "+svsSigned(w.delta)+"s off the set time, so it lands that much off"))+'">'+
     svsSigned(w.delta)+L("초","s")+"</span>":"")+'<span class="ok">✓</span>'+(x.r?svsCdNode("ph",x.r.id,"",now,"cd"):L("도착","landed"));
   else if(w.state==="busy")st='<span class="note">'+L("다른 랠리 중","in another rally")+"</span>";
   else if(act||p.ph==="open"||p.ph==="fill")st=svsCdNode("cc",g.cl.cid,w.id,now,"cd")+
    '<button type="button" class="btn sm go svdo" data-act="sdone" data-cid="'+g.cl.cid+'" data-id="'+w.id+'">'+L("열었음","Opened")+"</button>";
   else st='<span class="note">'+L("열기 ","opens ")+svsGT(w.start)+"</span>";
  }
 }else{
  st=svsCdNode("ph",x.r.id,"",now,"cd");
  attr=' data-ph="'+x.r.id+'" data-phase="'+svsPhase(x.r,now)+'"';
 }
 return '<div class="svm" data-hk="'+hk+'"'+attr+'><span class="t">'+svsHm(x.land)+'</span><span class="nm"><span class="dot '+g.side+'"></span><b>'+svsEsc(nm)+"</b>"+pet+
  '<span class="note">'+svsSec(march)+"</span></span><span class=\"st\">"+st+"</span></div>";
}
/* ⋯ 로 펼친 조정 — 랠리마다 시작 · 행군 보정 · 취소, 콜이면 밀기 · 채팅 · 끝, 상대 묶음이면 이 연집 카운터 콜 */
function svsAdjHtml(g){
 var h="";
 g.ev.forEach(function(x){
  if(!x.r)return;
  var r=x.r;
  h+='<div class="svadj" data-hk="a:'+r.id+'"><b>'+svsEsc(svsRallyNm(r))+"</b><span>"+L("시작","Start")+"</span>"+
   [-5,-1,1,5].map(function(v){return '<button type="button" class="chip" data-act="t0" data-r="'+r.id+'" data-v="'+v+'">'+(v>0?"+":"−")+Math.abs(v)+"</button>";}).join("")+
   "<span>"+L("행군","March")+'</span><button type="button" class="chip" data-act="mm" data-r="'+r.id+'" data-v="-1">−1</button><b>'+svsSec(r.march)+
   '</b><button type="button" class="chip" data-act="mm" data-r="'+r.id+'" data-v="1">+1</button>'+
   '<button type="button" class="chip" data-act="cancel" data-r="'+r.id+'">'+L("✕ 취소","✕ Cancel")+"</button></div>";
 });
 if(g.cl){
  var cid=g.cl.cid;
  h+='<div class="svadj"><span>'+L("콜 "+cid+" 밀기","Shift call "+cid)+"</span>"+
   [-5,-1,1,5].map(function(v){return '<button type="button" class="chip" data-act="cnudge" data-cid="'+cid+'" data-v="'+v+'">'+(v>0?"+":"−")+Math.abs(v)+L("초","s")+"</button>";}).join("")+
   '<button type="button" class="chip" data-act="chat" data-cid="'+cid+'">'+L("💬 채팅용 복사","💬 Copy for chat")+"</button>"+
   '<button type="button" class="chip" data-act="callend" data-cid="'+cid+'">'+L("콜 끝내기","End call")+"</button></div>";
 }
 if(g.side==="en"){
  var last=g.ev[g.ev.length-1].r;
  h+='<div class="svadj"><button type="button" class="chip svadd" data-act="ccall" data-r="'+last.id+'">'+
   L("📣 이 묶음 맨 뒤("+svsEsc(svsRallyNm(last))+") 카운터 콜","📣 Counter call after this group’s last ("+svsEsc(svsRallyNm(last))+")")+"</button>"+
   '<span class="note">'+L("리더는 맨 아래 「＋ 새 콜」에서 고릅니다","pick leads under “＋ New call” at the bottom")+"</span></div>";
 }
 return '<div class="svadjs">'+h+"</div>";
}
function svsChatBox(cid){
 if(!SVS_CHAT||SVS_CHAT.cid!==cid)return "";
 return '<p class="note" data-k="chatmsg">'+L("복사했습니다 — 아래 글자를 그대로 붙여 넣어도 됩니다.","Copied — you can also paste the text below as is.")+"</p>"+
  '<textarea class="svchat" readonly rows="'+(SVS_CHAT.text.split("\n").length)+'" aria-label="'+svsEsc(L("채팅용 문장","Text for chat"))+'">'+svsEsc(SVS_CHAT.text)+"</textarea>";
}
function svsGroupHtml(gs,i,now,activeCid,lk){
 var g=gs[i], n=g.ev.length, open=!!SVS_OPEN[g.key], act=!!(g.cl&&g.cl.cid===activeCid), title, note="";
 if(g.side==="en"){
  title=g.d?L("상대 "+svsRoleNm(g.d),"Enemy "+svsRoleNm(g.d)):n>1?L("상대 연집","Enemy chain"):L("상대 랠리","Enemy rally");
  if(n>1)title+=" "+n;
  note=svsCdNode("ph",g.ev[0].r.id,"",now,"cd");
 }else if(g.cl){
  var o=svsOpened(g.cl,now);
  var cg=g.cl.grp?svsGroup(SVS,g.cl.grp):null;   // 앞 묶음을 안 받는 콜은 조 이름(없으면 콜 종류)으로 — 「역역카운터」 같은 이름을 자리로 붙이지 않는다
  title=g.d?svsRoleNm(g.d):cg?svsEsc(svsGrpNm(cg)):svsKindNm(g.cl.kind);
  note=!g.d&&cg?svsCallTgt({kind:g.cl.kind,vs:g.cl.vs,land:g.cl.land}):svsCallTgt(g.cl);
  var badge='<span class="pill '+(o.n===o.of?"ok":"")+'" data-k="opened">'+L(o.n+"/"+o.of+" 열었음",o.n+"/"+o.of+" opened")+"</span>";
 }else{
  title=g.d?L("우리 "+svsRoleNm(g.d),"Our "+svsRoleNm(g.d)):L("우리 랠리","Our rally");
  if(n>1)title+=" "+n;
  note=svsCdNode("ph",g.ev[0].r.id,"",now,"cd");
 }
 var h='<div class="grp '+g.side+(act?" live":"")+'" data-g="'+g.key+'" data-hk="g:'+g.key+'"><div class="gh"><span class="n">'+(i+1)+"</span>"+
  (g.cl?'<span class="cid">'+g.cl.cid+"</span>":"")+"<b>"+title+'</b><span class="note">'+note+'</span><span class="r">'+(badge||"")+
  '<button type="button" class="chip" data-act="gx" data-g="'+g.key+'" aria-expanded="'+open+'" aria-label="'+svsEsc(L("보정 · 취소 · 콜 조정","Adjust · cancel · call controls"))+'">⋯</button></span></div>'+(lk?'<div class="lk">'+lk+"</div>":"");
 g.ev.forEach(function(x){h+=svsMemHtml(g,x,now,act);});
 var om=g.cl?svsOpenMsgFor(g.cl.cid):null;
 if(om)h+='<p class="note svoff" data-k="openoff">'+om.html+"</p>";
 if(g.cl&&g.cl.auto)h+=svsAutoLine(g.cl,now);
 if(g.side==="en")h+=svsCoverHtml(gs,i,now);
 if(open)h+=svsAdjHtml(g);
 if(g.cl)h+=svsChatBox(g.cl.cid);
 return h+"</div>";
}
/* 묶음 사이 — 「↓ 카운터 +2초 · 콜 A」 */
function svsLinkText(a,b){
 var dt=svsSigned((b.t-a.end)/SVS_MS)+L("초","s"), nm=a.side!==b.side?svsRoleNm(b.d):"";
 return "↓ <b>"+(nm?nm+" ":"")+dt+(b.cl?L(" · 콜 "+b.cl.cid," · call "+b.cl.cid):"")+"</b>";
}
/* 좁은 화면은 묶음 사이 한 줄(.lnk) · 넓은 화면은 두 열이 엇갈려 겹치므로 같은 글을 묶음 머리 아래(.lk)에 싣는다 */
function svsLinkLine(a,b){return '<div class="lnk">'+svsLinkText(a,b)+"</div>";}
/* 맨 끝 자리 — 마지막 도착 다음에 받을 새 콜을 만든다. 고른 리더 · 착탄 순서 · 콜 버튼 · 대기 콜 */
function svsSlotHtml(gs,now){
 var last=gs.length?gs[gs.length-1]:null, tail=last&&last.side==="en"?last.ev[last.ev.length-1].r:null;
 var lastNm=last?(last.cl?L("콜 "+last.cl.cid,"call "+last.cl.cid):svsEsc(svsRallyNm(last.ev[last.ev.length-1].r)))+" "+svsHm(last.end):"";
 var h='<div class="svslot" data-hk="slot"><b class="slh">'+(last?L("＋ 맨 뒤("+lastNm+") 다음 카운터 · 새 콜","＋ After the last landing ("+lastNm+") · new call"):L("＋ 새 콜","＋ New call"))+"</b>";
 if(SVS.wait){
  var wg=SVS.wait.grp?svsGroup(SVS,SVS.wait.grp):null;
  h+='<p class="note" data-k="wait">⏸ '+L("대기 콜: ","Waiting call: ")+(wg?"<b>"+svsEsc(svsGrpNm(wg))+"</b> — ":"")+SVS.wait.ids.map(function(id){var c=svsCity(SVS,id);return "<b>"+svsEsc(c?svsNm(c):id)+"</b>";}).join(" · ")+
   L(" — 상대가 랠리를 걸면 그 묶음 맨 뒤 +"+SVS.gap+"초에 바로 콜을 겁니다."," — when the enemy starts a rally, it calls right away for "+SVS.gap+"s after that group’s last landing.")+
   ' <button type="button" class="chip" data-act="waitclear">'+L("대기 콜 취소","Cancel waiting call")+"</button></p>";
 }
 var us=svsCallable(SVS), openC=SVS_COMPOSE||SVS.pick.length>0;
 var grs=SVS.groups.filter(function(g){return g.ids.length;});
 if(us.length&&grs.length)h+='<div class="svgrs" data-k="groups">'+grs.map(function(g){return svsGrpRowHtml(g,tail,now);}).join("")+"</div>";
 if(!us.length)return h+'<p class="note">'+(SVS.hold?L("수성 중인 리더를 빼면 우리 랠리 리더가 없습니다.","Apart from the garrison lead, there is no rally lead of ours."):
  L("우리 랠리 리더가 없습니다 — 「배치」 탭에서 놓으세요.","No rally lead of ours — place them in the Layout tab."))+"</p></div>";
 if(!openC)return h+'<div class="gio"><button type="button" class="btn sm pri" data-act="compose">'+L("＋ 리더 고르기","＋ Pick leads")+"</button>"+
  (tail?'<span class="note">'+L("맨 뒤 상대("+svsEsc(svsRallyNm(tail))+")를 받는 콜","a call that takes the last enemy ("+svsEsc(svsRallyNm(tail))+")")+"</span>":"")+"</div>"+
  (SVS_CALLMSG?SVS_CALLMSG.html:"")+"</div>";
 h+='<div class="svtrig">'+us.map(function(c){
  var on=SVS.pick.indexOf(c.id)>=0, ic=svsInCall(SVS,c.id,now), bz=svsBusy(SVS,c.id,now), wt=SVS.wait&&SVS.wait.ids.indexOf(c.id)>=0;
  var why=ic?L(" · 콜 "+ic," · call "+ic):wt?L(" · 대기 콜"," · waiting"):bz?L(" · 랠리 중"," · in a rally"):"";
  return '<button type="button" class="chip svpk'+(on?" on":"")+'" data-act="pick" data-id="'+c.id+'" aria-pressed="'+on+'"'+(ic&&!on?" disabled":"")+">"+
   (on?"✓ ":"")+svsEsc(svsNm(c))+" · "+svsSec(svsMarch(SVS,c))+(svsCityPets(SVS,c)?" 🐾":"")+why+"</button>";}).join("")+"</div>";
 var plan=svsSyncPlan(SVS,SVS.pick,SVS.stagger);
 if(plan.length){
  var first=svsSyncFirst(plan), lastI=plan.length-1;
  h+='<ol class="svpo">'+plan.map(function(p,j){
   return '<li data-po="'+p.id+'"><b>'+svsEsc(svsNm(p))+"</b> <span class=\"note\">"+L("행군 "+p.march+"초","march "+p.march+"s")+" · "+
    (p.landOff?L("+"+p.landOff+"초 도착","lands +"+p.landOff+"s"):L("첫 도착","first landing"))+" · "+
    L("집결 ","opens ")+(p.off===0&&p.id===first.id?L("먼저","first"):"+"+p.off+L("초","s"))+"</span>"+
    '<span class="svmv"><button type="button" class="chip" data-act="pup" data-id="'+p.id+'"'+(j?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(p)+" 먼저 도착",svsNm(p)+" land earlier"))+'">↑</button>'+
    '<button type="button" class="chip" data-act="pdn" data-id="'+p.id+'"'+(j<lastI?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(p)+" 나중에 도착",svsNm(p)+" land later"))+'">↓</button></span></li>';}).join("")+"</ol>"+
   '<p class="cap">'+(SVS.order==="manual"?L("착탄 순서: <b>직접 정한 순서</b>","Landing order: <b>set by hand</b>")+' <button type="button" class="chip" data-act="pauto">'+L("행군 순으로","Back to march order")+"</button>"
    :L("착탄 순서: 행군이 긴 리더 먼저(기본) · ↑↓ 로 바꿈 · 연집 간격 "+(SVS.stagger||0)+"초","Landing order: longest march first (default) · change with ↑↓ · chain interval "+(SVS.stagger||0)+"s"))+"</p>";
  h+='<div class="gio">'+
   (tail?'<button type="button" class="btn sm en" data-act="ccall" data-r="'+tail.id+'">'+L("📣 "+svsEsc(svsRallyNm(tail))+" 다음 카운터 콜 (+"+svsAimOff(SVS,tail)+"초)","📣 Counter call after "+svsEsc(svsRallyNm(tail))+" (+"+svsAimOff(SVS,tail)+"s)")+"</button>":"")+
   '<button type="button" class="btn sm" data-act="callnow">'+L("⏱ 지금 콜","⏱ Call now")+' <span class="note">'+L("첫 도착 ","first ")+svsCdNode("nowl","","",now)+"</span></button>"+
   '<span class="svat"><input type="text" id="svAt" class="svsec" data-act="attxt" inputmode="numeric" placeholder="HH:MM:SS" value="'+svsEsc(SVS_AT)+'" aria-label="'+svsEsc(L("첫 도착 시각 (게임 시각 UTC)","First landing time (game time, UTC)"))+'">'+
   '<button type="button" class="btn sm" data-act="callat">'+L("🕐 이 시각에 콜","🕐 Call for this time")+"</button></span>"+
   (plan.length>1?'<button type="button" class="btn sm" data-act="syncgo"'+(plan.some(function(p){return svsBusy(SVS,p.id,now);})?" disabled":"")+">"+
    L("▶ "+svsEsc(svsNm(first))+" 지금 열기 (동시 도착)","▶ "+svsEsc(svsNm(first))+" opens now (sync)")+"</button>":"")+
   (SVS.wait?"":'<button type="button" class="btn sm" data-act="waitset">'+L("⏸ 대기 콜 세우기 (상대가 걸면 바로 시작)","⏸ Stage a waiting call (starts when the enemy triggers)")+"</button>")+
   "</div>";
 }else h+='<p class="note">'+L("받을 리더를 고르세요 — 한 명부터 콜이 됩니다.","Pick the leads — a call works from one lead.")+"</p>";
 h+=(SVS_CALLMSG?SVS_CALLMSG.html:"");
 if(!SVS.pick.length)h+='<div class="gio"><button type="button" class="chip" data-act="compose">'+L("접기","Collapse")+"</button></div>";
 return h+"</div>";
}
/* 콜이 막혔을 때의 안내 — 누가 몇 초 안에 열어야 했는지 · 가장 이른 첫 도착 · 그 시각으로 거는 버튼 */
function svsBlockedHtml(rid,now,land0){
 var plan=svsSyncPlan(SVS,SVS.pick,SVS.stagger), ms=plan.map(function(p){return p.march;});
 var tied=plan.filter(function(p){return svsInCall(SVS,p.id,now);})[0];
 if(!svsNextCid(SVS))return '<p class="note svblock" data-k="blocked">⛔ '+L("콜은 동시에 "+SVS_CIDS.length+"개까지 세울 수 있습니다 — 끝난 콜을 끝내세요.","At most "+SVS_CIDS.length+" calls can run at once — end a finished call.")+"</p>";
 if(tied)return '<p class="note svblock" data-k="blocked">⛔ '+L("<b>"+svsEsc(svsNm(tied))+"</b> 은(는) 콜 "+svsInCall(SVS,tied.id,now)+" 에 들어 있습니다 — 한 리더는 한 번에 한 콜에만 듭니다.",
  "<b>"+svsEsc(svsNm(tied))+"</b> is already in call "+svsInCall(SVS,tied.id,now)+" — a lead is in one call at a time.")+"</p>";
 var slots=svsCallSlots(land0,ms,SVS.stagger||0), worst=0;
 slots.forEach(function(x,i){if(x.open<slots[worst].open)worst=i;});
 var e=svsEarliest(now,ms,SVS.stagger||0), en=rid?svsRally(SVS,rid):null;
 var left=(slots[worst].open-now)/SVS_MS;
 return '<p class="note svblock" data-k="blocked">⛔ '+L("<b>"+svsEsc(svsNm(plan[worst]))+"</b> 이(가) "+(left<0?"이미 "+svsMs(-left)+" 전에":svsMs(left)+" 안에")+" 집결을 열어야 해서 콜을 막았습니다(최소 "+SVS_MIN_OPEN+"초). 가장 이른 첫 도착은 <b>"+svsGT(e)+" UTC</b>"+(en?" — 상대 도착 "+svsSigned((e-svsLand(en))/SVS_MS)+"초":"")+"입니다.",
   "<b>"+svsEsc(svsNm(plan[worst]))+"</b> would have to open "+(left<0?svsMs(-left)+" ago":"within "+svsMs(left))+", so the call is blocked (minimum "+SVS_MIN_OPEN+"s). The earliest first landing is <b>"+svsGT(e)+" UTC</b>"+(en?" — enemy landing "+svsSigned((e-svsLand(en))/SVS_MS)+"s":"")+".")+
  ' <button type="button" class="chip svadd" data-act="callearly" data-r="'+(rid||"")+'">'+L("가장 이른 시각으로 콜","Call for the earliest time")+"</button></p>";
}
function svsLogHtml(){
 if(!SVS.log.length)return "";
 return '<details class="fold" id="svLog"><summary>'+L("🕘 지난 랠리 "+SVS.log.length+"건","🕘 "+SVS.log.length+" past rallies")+
  '</summary><div class="xscroll"><table class="svct"><thead><tr><th>'+L("편","Side")+"</th><th>"+L("리더","Lead")+"</th><th>"+
  L("집결 시작 (UTC)","Started (UTC)")+"</th><th>"+L("행군","March")+"</th><th>"+L("도착 (UTC)","Landed (UTC)")+"</th><th>"+L("비고","Note")+"</th></tr></thead><tbody>"+
  SVS.log.map(function(g){
   return '<tr><td><span class="tag '+(g.side==="en"?"t-bad":"t-ok")+'">'+svsSideNm(g.side)+"</span></td><td><b>"+svsEsc(svsRallyNm(g))+"</b></td><td>"+
    svsGT(g.t0)+"</td><td>"+svsSec(g.march)+"</td><td>"+svsGT(g.land)+"</td><td>"+
    (g.delta!=null?(g.kind==="counter"?L("카운터 · 상대 도착 ","counter · enemy landing "):L("콜 · 목표 ","call · target "))+svsSigned(g.delta)+L("초","s"):"")+"</td></tr>";
  }).join("")+"</tbody></table></div></details>";
}
function svsOrdNum(v){return (Math.round(v*10)/10).toFixed(1);}
/* 타임라인 — 지금 줄 · 묶음 · 묶음 사이 · 맨 끝 자리 · 합계 · 기록 */
function svsLiveHtml(now){
 var gs=svsTimeline(now), q=svsQueue(now), act=q.length?q[0].cid:"", ch=svsChain(SVS);
 var h=(SVS_FLASH?'<p class="note svflash" data-k="flash">'+SVS_FLASH+"</p>":"")+
  '<div class="tlh"><b>'+L("⏱ 캐슬 도착 타임라인","⏱ Castle landing timeline")+'</b><span class="r">'+L("위가 먼저 · 빨강 상대 · 파랑 우리","earliest on top · red enemy · blue ours")+"</span></div>"+
  '<div class="tl"><div class="nowl">'+L("지금","Now")+" "+svsCdNode("clock","","",now)+
  (svsNextLand(now)!=null?" · "+L("다음 도착까지 ","next landing in ")+svsCdNode("nextl","","",now,"cd"):"")+"</div>";
 if(!gs.length)h+='<p class="note" data-k="empty">'+L("진행 중인 랠리가 없습니다 — 상대가 랠리를 걸면 위의 빨간 버튼을 누르세요.","No rally in progress — tap the red button above when the enemy starts a rally.")+"</p>";
 gs.forEach(function(g,i){
  if(i)h+=svsLinkLine(gs[i-1],g);
  h+=svsGroupHtml(gs,i,now,act,i?svsLinkText(gs[i-1],g):"");
 });
 h+=svsSlotHtml(gs,now)+"</div>";
 if(ch.covered)h+='<p class="cap" data-k="gaps">'+L("상대 도착 뒤 우리 랠리가 도착하기까지 — 합계 <b>"+svsOrdNum(ch.sumLast)+"초</b>","From an enemy landing to our next landing — <b>"+svsOrdNum(ch.sumLast)+"s</b> in total")+
  (ch.multi?L(" (연집은 마지막 도착부터 · 첫 도착부터 세면 <b>"+svsOrdNum(ch.sumFirst)+"초</b>)"," (from a chain’s last landing · <b>"+svsOrdNum(ch.sumFirst)+"s</b> from its first)"):"")+
  L(" · 랠리로 걸린 것만 셉니다 · 어느 랠리가 이기는지는 계산하지 않습니다."," · counts started rallies only · it does not work out which rally wins.")+"</p>";
 h+=svsLogHtml();
 if(SVS.rallies.length||SVS.log.length||SVS.calls.length)
  h+='<div class="gio"><button type="button" class="chip" data-act="wipe">'+
   (svsIsArmed("wipe")?L("한 번 더 누르면 지웁니다","Tap again to clear"):L("🧹 랠리 · 콜 · 기록 비우기","🧹 Clear rallies, calls and log"))+"</button></div>";
 return h;
}
function svsDrawLive(){
 var e=svEl("svLive"); if(!e)return;
 var lg=e.querySelector?e.querySelector("#svLog"):null, open=!!(lg&&lg.open);
 svsKeepFocus(e,function(){e.innerHTML=svsLiveHtml(svsNow());});
 if(open&&e.querySelector){var l2=e.querySelector("#svLog"); if(l2)l2.open=true;}
 svsStair();
}
/* 넓은 화면(≥900px)의 타임라인은 상대가 왼쪽 반 · 우리가 오른쪽 반이다 — 묶음을 계단처럼 붙인다(2026-12-10 · QA: 1280×800 에서 942px).
   다음 묶음은 앞 묶음의 머리(이름 · 묶음 사이 글) 바로 아래에서 시작하고, 같은 편 앞 묶음과는 겹치지 않는다. 맨 끝 자리(새 콜)는 우리 편이다.
   높이가 정해진 뒤에만 잴 수 있어서 그린 뒤 margin-top 으로 옮긴다 — 좁은 화면 · 숨은 탭 · 스텁에서는 아무것도 안 한다(CSS 의 한 줄 쌓기 그대로). */
function svsStair(){
 var e=svEl("svLive"), tl=e&&e.querySelector?e.querySelector(".tl"):null;
 if(!tl||!tl.children||!tl.getBoundingClientRect)return;
 var items=[].filter.call(tl.children,function(n){return n.classList&&(n.classList.contains("grp")||n.classList.contains("svslot"));});
 items.forEach(function(n){n.style.marginTop="";});
 tl.style.paddingBottom="";
 var wide=typeof window!=="undefined"&&window.matchMedia&&window.matchMedia("(min-width:900px)").matches;
 if(!wide||!tl.getClientRects().length)return;
 var prev=null, bot={en:null,us:null}, maxB=0, lastB=0;
 items.forEach(function(n){
  var side=n.classList.contains("en")?"en":"us", r=n.getBoundingClientRect();
  if(prev){
   var pr=prev.getBoundingClientRect(), hd=prev.querySelector(".lk")||prev.querySelector(".gh"), hr=hd&&hd.getClientRects().length?hd.getBoundingClientRect():null;
   var want=(hr?hr.bottom:pr.top)+SVS_STAIR_GAP;
   if(bot[side]!=null)want=Math.max(want,bot[side]+SVS_STAIR_GAP);
   var cur=parseFloat(getComputedStyle(n).marginTop)||0;
   n.style.marginTop=(cur+want-r.top)+"px";
   r=n.getBoundingClientRect();
  }
  bot[side]=r.bottom; prev=n; lastB=r.bottom; if(r.bottom>maxB)maxB=r.bottom;
 });
 if(maxB>lastB+0.5)tl.style.paddingBottom=Math.ceil(maxB-lastB)+"px";   // 앞 묶음(반대편)이 맨 끝 자리보다 길면 아래 글과 겹치지 않게
}
/* 상대 트리거 한 줄 — 상대가 랠리를 걸면 누른다. 랠리 중인 리더는 잠긴다(data-bz · 도착하면 틱이 연다) */
function svsTrigHtml(now){
 var ls=svsLeads(SVS,"en");
 var h='<span class="lbl">'+L("상대가 걸면 →","Enemy starts →")+"</span>"+ls.map(function(c){
  var busy=svsBusy(SVS,c.id,now), r=busy?SVS.rallies.filter(function(q){return q.city===c.id&&svsPhase(q,now)!=="landed";})[0]:null;
  return '<button type="button" class="t'+(busy?" busy":"")+'" data-act="trig" data-id="'+c.id+'" data-bz="'+c.id+'" data-busy="'+(busy?1:0)+'"'+(busy?" disabled":"")+">"+
   svsEsc(svsNm(c))+"<span>"+(busy?svsPhaseNm(svsPhase(r,now)):svsSec(svsMarch(SVS,c))+(c.march!=null?"":" "+svsSrcNm(svsAutoSrc(c.x,c.y))))+
   (svsEnemyGroup(SVS,c.id)?' <i data-k="tmap">→'+svsEsc(svsGrpNm(svsGroup(SVS,svsEnemyGroup(SVS,c.id))))+"</i>":"")+"</span></button>";}).join("")+
  '<button type="button" class="t add" data-act="adhoc" aria-expanded="'+SVS_ADOPEN+'">'+L("＋ 즉석","＋ Quick")+"<span>"+L("지도 밖","off map")+"</span></button>";
 if(!ls.length)h+='<span class="note">'+L("지도에 상대 랠리 리더가 없습니다 — 「배치」에서 놓거나 즉석으로 넣으세요.","No enemy rally lead on the map — place one in Layout or use Quick.")+"</span>";
 return h;
}
/* 상대 트리거 줄이 넘치면(상대 리더 6명 이상 · 좁은 화면) — 오른쪽에 더 있다는 흐림과 › 단추를 띄운다(누르면 한 화면 넘김).
   「상대가 걸면 →」 은 왼쪽에 붙박이(sticky)라 굴려도 남는다. 넘치지 않으면 아무것도 안 띄운다(2026-12-10 · QA) */
function svsTrigOv(){
 var e=svEl("svTrig"), w=svEl("svTrigW"), m=svEl("svTrigM");
 if(!e||!w||!w.classList||typeof e.scrollWidth!=="number"||typeof e.clientWidth!=="number")return;
 var more=e.scrollWidth-e.clientWidth>2, right=more&&e.scrollLeft+e.clientWidth<e.scrollWidth-2;
 w.classList.toggle("ovr",right); w.classList.toggle("ovl",more&&e.scrollLeft>2);
 if(m)m.hidden=!right;
}
function svsDrawTrig(){
 var e=svEl("svTrig"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsTrigHtml(svsNow());});
 svsTrigOv();
 var ad=svEl("svAdBox"); if(ad)ad.hidden=!SVS_ADOPEN;
}
/* 우리 리더 — 누가 비었나. 빈 리더는 ▶ 로 우리 랠리를 바로 적는다(콜 없이 연 랠리) */
function svsFreeHtml(now){
 var ls=svsLeads(SVS,"us");
 if(!ls.length)return '<p class="note">'+L("우리 랠리 리더가 없습니다.","No rally lead of ours.")+"</p>";
 var free=0;
 var rows=ls.map(function(c){
  var ic=svsInCall(SVS,c.id,now), bz=svsBusy(SVS,c.id,now), wt=SVS.wait&&SVS.wait.ids.indexOf(c.id)>=0, st;
  if(SVS.hold===c.id)st='<span class="r">🛡 '+L("수성","garrison")+"</span>";
  else if(ic)st='<span class="r">'+L("콜 "+ic,"call "+ic)+" · "+svsCallPhNm(svsCallPh(ic,c.id,now).ph).split(" · ")[0]+"</span>";
  else if(bz){var r=SVS.rallies.filter(function(q){return q.city===c.id&&svsPhase(q,now)!=="landed";})[0];st='<span class="r" data-bz="'+c.id+'" data-busy="1">'+svsCdNode("ph",r.id,"",now)+"</span>";}
  else if(wt)st='<span class="r">⏸ '+L("대기 콜","waiting call")+"</span>";
  else{free++;st='<span class="r">'+L("비어 있음","free")+' <button type="button" class="chip" data-act="trig" data-id="'+c.id+'" data-bz="'+c.id+'" data-busy="0" title="'+
   svsEsc(L("지금 연 우리 랠리로 적기","Record our rally as started now"))+'">▶</button></span>';}
  return '<li data-hk="f:'+c.id+'"><span class="dot us"></span><b>'+svsEsc(svsNm(c))+"</b>"+(svsCityPets(SVS,c)?" 🐾":"")+' <span class="note">'+svsSec(svsMarch(SVS,c))+"</span>"+st+"</li>";
 });
 return '<details class="svfreed"'+(SVS_FREEOPEN?" open":"")+'><summary>'+L("🔵 우리 리더 — 비어 있음 "+free+"/"+ls.length,"🔵 Our leads — "+free+"/"+ls.length+" free")+'</summary><ul class="lst">'+rows.join("")+"</ul></details>";
}
function svsDrawFree(){
 var e=svEl("svFree"); if(!e)return;
 var d=e.querySelector?e.querySelector("details"):null; if(d)SVS_FREEOPEN=!!d.open;
 svsKeepFocus(e,function(){e.innerHTML=svsFreeHtml(svsNow());});
}
/* 다음 할 일 바가 보여 줄 콜 — 바의 콜 단추로 고른 콜(SVS_NXC), 없으면 가장 먼저 열 콜.
   x = 그 콜에서 다음에 열 줄(없으면 null — 그 콜은 모두 열었다) · ctl = 조정 줄(−1 · +1 · 채팅 · 끝)이 다룰 콜 */
function svsNxPick(now){
 var q=svsQueue(now), cid=SVS_NXC&&svsCallOf(SVS,SVS_NXC)?SVS_NXC:"";
 if(!cid)return {q:q,cid:q.length?q[0].cid:"",x:q[0]||null,mine:q,auto:true,ctl:q.length?q[0].cid:SVS.calls.length?SVS.calls[0].cid:""};
 var mine=q.filter(function(y){return y.cid===cid;});
 return {q:q,cid:cid,x:mine[0]||null,mine:mine,auto:false,ctl:cid};
}
/* 다음 할 일의 열쇠 — 틱이 이것이 바뀌면 다시 그린다(보여 줄 줄 · 줄 수 · 「열었음」 안내가 떠 있는가) */
function svsNxKey(now){
 var p=svsNxPick(now), om=SVS_OPENMSG&&now-SVS_OPENMSG.t<SVS_OPENMSG_MS?"o":"";
 var au=SVS_AUTO&&now-SVS_AUTO.t<SVS_AUTOMSG_MS?"a":"";
 return (p.x?p.cid+":"+p.x.w.id:p.cid?p.cid+":-":"")+":"+p.q.length+om+au+(p.cid?svsOrdState(p.cid,now):"");
}
/* 콜 단추 — 좁은 화면에서 조정 줄을 펼친다(넓은 화면에서는 아래 「진행 중인 콜」 목록이 그 자리라 감춘다) */
function svsNxMoreBtn(cid){
 return '<button type="button" class="nxm" data-act="nxmore" aria-expanded="'+SVS_NXMORE+'" aria-label="'+
  svsEsc(L("콜 조정 · 콜 바꾸기 (−1초 · +1초 · 채팅 · 끝)","Call controls · switch call (−1s · +1s · chat · end)"))+'">'+(cid||L("콜","Call"))+(SVS.calls.length>1?" ⇄":"")+" "+(SVS_NXMORE?"▴":"▾")+"</button>";
}
/* 좁은 화면의 조정 줄 — 보이는 콜의 −1 · +1 · 채팅 · 끝, 콜이 둘 이상이면 콜 바꾸기(자동 = 가장 먼저 열 콜) */
function svsNxCtlHtml(p,now){
 if(!SVS_NXMORE||!p.ctl)return "";
 var cid=p.ctl, h='<div class="mx" data-k="nxctl">';
 if(SVS.calls.length>1)h+='<span class="tabs">'+'<button type="button" class="chip'+(p.auto?" on":"")+'" data-act="nxcall" data-cid="" aria-pressed="'+p.auto+'">'+L("자동","Auto")+"</button>"+
  SVS.calls.map(function(c){var o=svsOpened(c,now), on=!p.auto&&c.cid===cid;
   return '<button type="button" class="chip'+(on?" on":"")+'" data-act="nxcall" data-cid="'+c.cid+'" aria-pressed="'+on+'">'+c.cid+" "+o.n+"/"+o.of+(o.n===o.of?" ✓":"")+"</button>";}).join("")+"</span>";
 h+='<span class="r"><span class="cid">'+cid+"</span>"+
  '<button type="button" class="chip" data-act="cnudge" data-cid="'+cid+'" data-v="-1">'+L("−1초","−1s")+"</button>"+
  '<button type="button" class="chip" data-act="cnudge" data-cid="'+cid+'" data-v="1">'+L("+1초","+1s")+"</button>"+
  '<button type="button" class="chip" data-act="chat" data-cid="'+cid+'" aria-label="'+svsEsc(L("채팅용 복사","Copy for chat"))+'">'+(SVS_CHAT&&SVS_CHAT.cid===cid?L("💬 ✓ 복사함","💬 ✓ copied"):"💬")+"</button>"+
  svsOrdBtn(cid,now,true)+
  '<button type="button" class="chip" data-act="callend" data-cid="'+cid+'">'+L("끝","End")+"</button></span>";
 return h+"</div>";
}
/* 다음 할 일 — 화면에 하나뿐인 늘 보이는 요소. 좁은 화면이면 아래 고정 바, 넓으면 오른쪽 열 카드(CSS 가 정한다) */
function svsNxHtml(now){
 var p=svsNxPick(now), q=p.q, h='<div class="in">';
 var om=SVS_OPENMSG&&now-SVS_OPENMSG.t<SVS_OPENMSG_MS?SVS_OPENMSG:null;
 SVS_NXK=svsNxKey(now);
 if(p.x){
  var x=p.x, w=x.w, cl=svsCallOf(SVS,x.cid), more=(p.auto?q:p.mine).slice(1,4);
  h+='<div class="w"><div class="k">'+svsNxMoreBtn(x.cid)+'<span class="cid dk">'+x.cid+"</span>"+svsCallTgt(cl)+" · "+x.pos+"/"+x.of+" · "+L("도착 ","lands ")+svsGT(w.goal)+"</div>"+
   '<div class="who">'+svsEsc(svsNm(w))+(w.pets?" 🐾":"")+' <span class="note">'+L("행군 "+w.march+"초 · 집결 열기 "+svsGT(w.start),"march "+w.march+"s · opens "+svsGT(w.start))+"</span></div>"+
   (om?'<div class="q off" data-k="nxoff">'+om.short+"</div>":svsNxOrdLine(x.cid,now)||
   '<div class="q">'+(more.length?L("다음 ","next ")+more.map(function(y){return svsEsc(svsNm(y.w))+(y.cid!==x.cid?"("+y.cid+")":"")+" "+svsCdNode("cc",y.cid,y.w.id,now,"cd");}).join(" · "):L("이 다음은 없음","nothing after this"))+"</div>")+"</div>"+
   '<b class="cd big" data-cc="'+x.cid+":"+w.id+'" data-cp="'+x.ph.ph+'" data-cd="cc:'+x.cid+":"+w.id+'">'+svsCcText(x.ph)+"</b>"+
   '<button type="button" class="btn go svdo" data-act="sdone" data-cid="'+x.cid+'" data-id="'+w.id+'">'+L("열었음","Opened")+"</button>"+
   '<button type="button" class="btn sm ghost" data-act="fs" data-cid="'+x.cid+'" aria-label="'+svsEsc(L("전체화면 카운트다운","Full-screen countdown"))+'">⛶</button>';
 }else if(p.cid){
  var c1=svsCallOf(SVS,p.cid);
  h+='<div class="w"><div class="k">'+svsNxMoreBtn(p.cid)+'<span class="cid dk">'+p.cid+"</span>"+svsCallTgt(c1)+'</div><div class="who sm">'+
   L("콜 "+p.cid+" — 모두 열었습니다 ✓ · 첫 도착 "+svsGT(c1.land),"Call "+p.cid+" — all opened ✓ · first landing "+svsGT(c1.land))+"</div>"+
   (om?'<div class="q off" data-k="nxoff">'+om.short+"</div>":svsNxOrdLine(p.cid,now))+"</div>"+
   '<button type="button" class="btn sm ghost" data-act="fs" data-cid="'+p.cid+'" aria-label="'+svsEsc(L("전체화면 카운트다운","Full-screen countdown"))+'">⛶</button>';
 }else{
  h+='<div class="w"><div class="k">'+(SVS.calls.length?svsNxMoreBtn(p.ctl):"")+L("다음 할 일","Next")+'</div><div class="who sm">'+(SVS.calls.length?L("열 리더 없음 — 콜이 도착을 기다립니다","Nothing to open — calls are on their way")
    :SVS.wait?L("⏸ 대기 콜 준비 — 상대가 걸면 바로 시작","⏸ Waiting call staged — starts when the enemy triggers")
    :L("상대가 랠리를 걸면 위의 빨간 버튼","When the enemy starts a rally, tap its red button above"))+"</div>"+
   (om?'<div class="q off" data-k="nxoff">'+om.short+"</div>":"")+"</div>";
  if(SVS.calls.length)h+='<button type="button" class="btn sm ghost" data-act="fs" data-cid="" aria-label="'+svsEsc(L("전체화면 카운트다운","Full-screen countdown"))+'">⛶</button>';
 }
 h+=svsNxCtlHtml(p,now);
 if(SVS.calls.length){
  h+='<div class="calls"><div class="note">'+L("진행 중인 콜 · "+SVS.calls.length,"Running calls · "+SVS.calls.length)+"</div>"+SVS.calls.map(function(cl){
   var o=svsOpened(cl,now);
   return '<div class="c" data-call="'+cl.cid+'"><span class="cid">'+cl.cid+"</span><b>"+svsCallTgt(cl)+'</b><span class="note">'+L(o.n+"/"+o.of+" 열었음",o.n+"/"+o.of+" opened")+(o.n===o.of?" ✓":"")+'</span><span class="r">'+
    '<button type="button" class="chip" data-act="cnudge" data-cid="'+cl.cid+'" data-v="-1">'+L("−1초","−1s")+"</button>"+
    '<button type="button" class="chip" data-act="cnudge" data-cid="'+cl.cid+'" data-v="1">'+L("+1초","+1s")+"</button>"+
    '<button type="button" class="chip" data-act="chat" data-cid="'+cl.cid+'" aria-label="'+svsEsc(L("채팅용 복사","Copy for chat"))+'">💬</button>'+
    svsOrdBtn(cl.cid,now,true)+
    '<button type="button" class="chip" data-act="callend" data-cid="'+cl.cid+'">'+L("끝","End")+"</button></span>"+svsOrdBox(cl.cid,now)+"</div>";}).join("")+"</div>";
 }
 return h+"</div>";
}
function svsNxPad(){var t=svEl("tab-svs"); if(t&&t.classList)t.classList.toggle("svnxx",!!SVS_NXMORE);}
function svsDrawNx(){var e=svEl("svNx"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsNxHtml(svsNow());});}
/* 전체화면 카운트다운 — 큰 숫자 · 큰 열었음 · 콜 바꾸기 */
function svsFsHtml(now){
 if(SVS_FS==null)return "";
 var q=svsQueue(now), cid=SVS_FS&&svsCallOf(SVS,SVS_FS)?SVS_FS:q.length?q[0].cid:SVS.calls.length?SVS.calls[0].cid:"";
 var cl=cid?svsCallOf(SVS,cid):null, mine=q.filter(function(y){return y.cid===cid;}), x=mine[0];
 var h='<div class="top"><span class="svclock">UTC '+svsCdNode("clock","","",now)+'</span><span class="sp"></span>'+svsMuteBtn()+
  '<button type="button" class="chip" data-act="fsx">'+L("✕ 닫기","✕ Close")+"</button></div>";
 if(SVS.calls.length)h+='<div class="ctabs">'+SVS.calls.map(function(c){
  var o=svsOpened(c,now);
  return '<button type="button" data-act="fscall" data-cid="'+c.cid+'"'+(c.cid===cid?' class="on"':"")+">"+c.cid+" "+svsCallTgt(c)+" · "+o.n+"/"+o.of+(o.n===o.of?" ✓":"")+"</button>";}).join("")+"</div>";
 if(!cl)return h+'<div class="hero"><div class="who">'+L("진행 중인 콜이 없습니다","No call is running")+"</div></div>";
 if(!x)return h+'<div class="hero"><div class="who">'+L("콜 "+cid+" — 모두 열었습니다 ✓","Call "+cid+" — all opened ✓")+"</div></div>";
 var w=x.w;
 h+='<div class="hero"><div class="note">'+L("콜 ","Call ")+cid+" · "+svsCallTgt(cl)+" · "+x.pos+"/"+x.of+" · "+L("행군 "+w.march+"초","march "+w.march+"s")+" · "+L("도착 ","lands ")+svsGT(w.goal)+"</div>"+
  '<div class="who">'+svsEsc(svsNm(w))+(w.pets?" 🐾":"")+"</div>"+
  '<div class="cd" data-cc="'+cid+":"+w.id+'" data-cp="'+x.ph.ph+'" data-cd="cc:'+cid+":"+w.id+'">'+svsCcText(x.ph)+"</div>"+
  '<div class="note">'+L("0:00 이 되는 순간 집결을 엽니다","Open the rally the moment it reads 0:00")+"</div>"+
  '<button type="button" class="btn go svdo" data-act="sdone" data-cid="'+cid+'" data-id="'+w.id+'">'+L("열었음","Opened")+"</button></div>";
 if(mine.length>1)h+='<div class="q2">'+mine.slice(1,5).map(function(y){
  return '<div><span class="note">'+svsEsc(svsNm(y.w))+(y.w.pets?" 🐾":"")+" · "+L("도착 ","lands ")+svsHm(y.w.goal)+"</span>"+svsCdNode("cc",cid,y.w.id,now,"cd")+"</div>";}).join("")+"</div>";
 return h+'<div class="ft"><button type="button" class="chip" data-act="cnudge" data-cid="'+cid+'" data-v="-1">'+L("−1초","−1s")+"</button>"+
  '<button type="button" class="chip" data-act="cnudge" data-cid="'+cid+'" data-v="1">'+L("+1초","+1s")+"</button>"+
  '<button type="button" class="chip" data-act="chat" data-cid="'+cid+'">'+L("💬 채팅","💬 Chat")+"</button>"+svsOrdBtn(cid,now,false)+"</div>"+svsOrdBox(cid,now);
}
function svsDrawFs(){
 var e=svEl("svFs"); if(!e)return;
 e.hidden=SVS_FS==null;
 svsKeepFocus(e,function(){e.innerHTML=svsFsHtml(svsNow());});
}
function svsMuteBtn(){
 return '<button type="button" class="chip svmute" data-act="mute" aria-pressed="'+(!SVS_MUTE)+'" aria-label="'+svsEsc(SVS_MUTE?L("소리 끔 — 누르면 켬","Sound off — tap to turn on"):L("소리 켬 — 누르면 끔","Sound on — tap to turn off"))+'">'+(SVS_MUTE?"🔇":"🔊")+"</button>";
}
function svsDrawBar(){
 var m=svEl("svMuteBox"); if(m)m.innerHTML=svsMuteBtn();
 var n=svEl("svTabN"), live=SVS.rallies.filter(function(r){return svsPhase(r,svsNow())!=="landed";}).length+SVS.calls.length;
 if(n){n.textContent=live?String(live):"";n.hidden=!live;}
}
/* 채팅에 붙여 넣을 문장 — 콜 하나. 받는 상대 랠리 · 착탄 순서 · 리더마다 집결 시각 · 행군. 시각은 게임 시각(UTC) */
function svsChatText(now,cid){
 var cl=svsCallOf(SVS,cid); if(!cl)return "";
 var rows=svsSyncRows(SVS,now,cl.cid), en=cl.vs?svsRally(SVS,cl.vs):null;
 var cg=cl.grp?svsGroup(SVS,cl.grp):null;
 var head="📣 "+L("콜 ","Call ")+cl.cid+(cg?" · "+svsGrpNm(cg):"")+" · "+svsKindNm(cl.kind)+
  (en?" → "+svsRallyNm(en)+L(" (상대 도착 "," (enemy lands ")+svsGT(svsLand(en))+" UTC · "+svsSigned((cl.land-svsLand(en))/SVS_MS)+L("초)","s)"):"")+
  " — "+L("첫 도착 ","first landing ")+svsGT(cl.land)+" UTC"+(cl.stagger?" · "+L("간격 "+cl.stagger+"초","gap "+cl.stagger+"s"):"");
 return [head].concat(rows.map(function(w,i){
   return (i+1)+". "+svsNm(w)+(w.tag?" ["+w.tag+"]":"")+(w.pets?" 🐾":"")+" — "+L("집결 ","open ")+svsGT(w.start)+" · "+L("행군 "+w.march+"초","march "+w.march+"s")+" → "+L("도착 ","land ")+svsGT(w.goal);}))
  .concat([L("(게임 시각 UTC · 집결 "+(SVS_GATHER/60)+"분"+(rows.some(function(w){return w.pets;})?" · 🐾 = 펫 버프 켬":"")+")",
    "(game time UTC · "+(SVS_GATHER/60)+" min gather"+(rows.some(function(w){return w.pets;})?" · 🐾 = pet buff on":"")+")")]).join("\n");
}
function svsCaveatHtml(){
 return '<div class="callout co-tip"><h3>'+L("📋 계산 방식과 한계","📋 How it is calculated, and its limits")+"</h3>"+
  "<p>"+L("<b>도착 = 집결 시작 + 집결 "+(SVS_GATHER/60)+"분 + 행군 시간.</b> 카운터의 집결 시각은 「상대 도착 + 간격 − 우리 행군 − 집결 "+(SVS_GATHER/60)+"분」입니다. 양쪽 집결이 같은 "+(SVS_GATHER/60)+"분이라, 결국 <b>상대가 랠리를 건 뒤 (상대 행군 − 우리 행군 + 간격)초</b>에 집결을 시작하면 됩니다. 이 값이 음수면 상대와 동시에 걸어도 그만큼 늦습니다.",
    "<b>Landing = gather start + "+(SVS_GATHER/60)+" min gather + march time.</b> A counter’s start time is “enemy landing + gap − our march − "+(SVS_GATHER/60)+" min gather”. Both gathers are the same "+(SVS_GATHER/60)+" minutes, so it comes down to starting <b>(enemy march − our march + gap) seconds after the enemy starts</b>. If that is negative, you land that much late even if you start at the same instant.")+"</p><ul>"+
  SVS_CAVEATS.map(function(w){return "<li>"+w+"</li>";}).join("")+"</ul></div>";
}
function svsTermsHtml(){
 return '<p class="cap" data-k="terms">'+L("<b>연집</b> = 같은 편 도착이 사이에 반대편 도착 없이 이어지는 묶음 · <b>카운터</b> = 상대 도착 바로 다음의 우리 도착 · <b>역카운터</b> = 우리 도착 바로 다음의 상대 도착 · <b>역역카운터</b> = 그다음 우리 도착(편이 바뀔 때마다 「역」이 하나씩 붙습니다). 이 이름은 그 묶음이 바로 앞 반대편 묶음을 <b>받을 때만</b> 붙습니다 — 「지금 콜」 · 시각 지정 콜처럼 아무것도 겨누지 않은 콜은 조 이름이나 콜 종류로 적습니다. 도착 시각만 본 순서입니다 — 어느 랠리가 이기는지는 계산하지 않습니다.",
   "<b>chain</b> = landings of one side with none of the other side in between · <b>counter</b> = our landing right after an enemy one · <b>re-counter</b> = an enemy landing right after ours · <b>re-re-counter</b> = our next one (one more “re-” each time the side changes). These names are only given when a group <b>answers</b> the opposite group right before it — a call that aims at nothing (a now call, a timed call) shows its group name or call type instead. This is landing times only — it does not work out which rally wins.")+"</p>"+
  '<p class="cap">'+L("<b>콜</b> = 리더마다 집결을 여는 시각을 정해 두고 카운트다운하는 것. 콜은 동시에 여럿(A · B · …) 설 수 있고, 한 리더는 한 번에 한 콜에만 듭니다. <b>카운터 콜</b>은 상대 묶음의 <b>맨 뒤 도착</b> + 간격을 겨눕니다 — 아직 아무도 열지 않았으면 상대가 그 묶음에 랠리를 더 걸 때 새 맨 뒤로 옮깁니다. <b>대기 콜</b>은 리더와 순서만 세워 두었다가 상대가 랠리를 거는 순간 그 묶음의 카운터 콜로 섭니다.",
   "<b>Call</b> = each lead’s opening time set in advance, with a countdown. Several calls (A · B · …) can run at once, and a lead is in one call at a time. A <b>counter call</b> aims at the <b>last landing</b> of an enemy group plus the gap — while nobody has opened yet, it moves to the new last landing if the enemy adds to that group. A <b>waiting call</b> holds the leads and order and becomes that group’s counter call the moment the enemy starts a rally.")+"</p>";
}

/* 전부 다시 그린다 — 탭을 열 때 · 언어를 바꿀 때 · 붙여넣기/초기화 뒤 */
function svsDraw(){
 SVS_DIRTY=false;
 svsDrawBar(); svsDrawBasis(); svsDrawMap(); svsDrawSel(); svsDrawTrig(); svsDrawLive(); svsDrawFree(); svsDrawNx(); svsDrawFs(); svsDrawMx(); svsDrawRoster(); svsDrawGrps();
 var o=svEl("svOut"); if(o)o.innerHTML=svsCaveatHtml();
 var tm=svEl("svTerms"); if(tm)tm.innerHTML=svsTermsHtml();
}
/* 시간이 흘러서 바뀐 것(도착한 랠리가 기록으로 내려감 · 리더가 다시 비었음 · 다음 할 일이 넘어감)은 전투 화면에만 비친다.
   선택 패널과 명단은 건드리지 않는다 — 거기에는 타이핑 중인 입력칸이 있다. */
function svsDrawTimed(){
 SVS_DIRTY=false;
 svsDrawBar(); svsDrawMap(); svsDrawTrig(); svsDrawLive(); svsDrawFree(); svsDrawNx(); svsDrawFs();
}
/* 상태를 바꾼 뒤 — 저장하고 다시 그린다. keep 에 적은 조각은 그대로 둔다(타이핑 중인 칸의 포커스를 지킨다) */
function svsCommit(keep){
 svsSave();
 keep=keep||{};
 if(!keep.map)svsDrawMap();
 if(!keep.sel)svsDrawSel();
 if(!keep.live){svsDrawTrig();svsDrawLive();svsDrawFree();svsDrawNx();svsDrawFs();}
 svsDrawBar();
 svsDrawMx();                       // 입력칸이 없는 조각이라 언제나 다시 그린다(행군 · 간격 · 리더가 바뀌면 표가 바뀐다)
 svsDrawBasis();                    // 행군 기준 줄도 입력칸이 없다(버프 · 펫이 바뀌면 문구가 바뀐다)
 if(!keep.roster)svsDrawRoster();
 if(!keep.grps)svsDrawGrps();
}
/* 누른 줄(묶음 · 리더 줄 · 맨 끝 자리)을 다시 그린 뒤에도 화면의 같은 자리에 둔다.
   묶음이 하나 서면 그 아래가 밀린다 — 그대로 두면 이어 누른 손가락이 엉뚱한 버튼을 누른다. 돌려주는 함수를 다시 그린 뒤에 부른다.
   다음 할 일(#svNx)은 좁은 화면에서 고정 바라 움직이지 않는다 — data-hk 가 없다. */
function svsHold(b){
 var a=b&&b.closest?b.closest("[data-hk]"):null;
 if(!a||!a.getBoundingClientRect)return function(){};
 var key=a.getAttribute("data-hk"), y=a.getBoundingClientRect().top;
 return function(){
  var box=svEl("tab-svs"), n=null;
  if(!box||!box.querySelectorAll)return;
  [].forEach.call(box.querySelectorAll("[data-hk]"),function(e){if(!n&&e.getAttribute("data-hk")===key&&e.getClientRects&&e.getClientRects().length)n=e;});
  svsShift(n?n.getBoundingClientRect().top-y:0);
 };
}
function svsShift(dy){if(dy&&typeof window!=="undefined"&&window.scrollBy)window.scrollBy(0,dy);}
/* 즉석 랠리 폼 — 상대 트리거 줄 아래에 있다. 누른 뒤에도 폼을 화면의 같은 자리에 둔다 */
function svsAdhocTap(){
 var g=svEl("svAdGo"), y=g&&g.getBoundingClientRect?g.getBoundingClientRect().top:null;
 svsAdhoc();
 if(y!=null)svsShift(g.getBoundingClientRect().top-y);
}
/* 키보드로 누른 버튼이 다시 그리기로 사라지면 포커스가 body 로 빠진다 — 같은 덩어리(다음 할 일 · 전체화면 · 타임라인)의
   같은 동작 버튼(「열었음」이면 다음 리더의 「열었음」), 없으면 그 덩어리로 옮긴다. 돌려주는 함수를 다시 그린 뒤에 부른다. */
function svsRefocus(b){
 var box=b&&b.closest?b.closest("#svNx,#svFs,#svLive,#svFree,#svTrig"):null, act=b.getAttribute("data-act");
 if(!box||!/^\w+$/.test(act||""))return function(){};
 var id=box.id;
 return function(){
  var a=typeof document!=="undefined"?document.activeElement:null, bx=svEl(id);
  if(!bx||!bx.querySelector||(a&&a!==document.body&&bx.contains(a)))return;
  var n=bx.querySelector('[data-act="'+act+'"]:not([disabled])');
  if(!n){n=bx;n.setAttribute("tabindex","-1");}
  if(n.focus)n.focus({preventScroll:true});
 };
}

/* ── 흐르는 시간 ───────────────────────────────────────────────────────
   글자와 속성만 고친다. 모양이 바뀌는 변화(랠리가 기록으로 내려감 · 리더가 비었음 · 다음 할 일이 넘어감)만 통째로 다시 그린다. */
function svsTick(){
 if(typeof GEAR_TAB!=="undefined"&&GEAR_TAB!=="svs")return;
 var now=svsNow();
 svsCueTick(now);   // 다시 그리기를 미루는 중에도 소리는 낸다
 if(svsExpire(SVS,now)){svsSave();SVS_DIRTY=true;}
 if(SVS_ARMED&&now-SVS_ARMED.t>=SVS_ARM_MS){SVS_ARMED=null;SVS_DIRTY=true;}
 if(svsNxKey(now)!==SVS_NXK)SVS_DIRTY=true;
 if(SVS_DIRTY&&!SVS_DOWN){svsDrawTimed();return;}   // 누르는 중이면 손을 뗄 때까지 미룬다(클릭이 삼켜지지 않게)
 var root=svEl("tab-svs");
 if(!root||!root.querySelectorAll)return;
 [].forEach.call(root.querySelectorAll("[data-cd]"),function(e){
  var k=e.getAttribute("data-cd").split(":"), t=svsCdText(k[0],k[1]||"",k[2]||"",now);
  if(e.textContent!==t)e.textContent=t;});
 // 상대 · 우리 랠리 줄과 지도의 선 · 점의 단계
 [].forEach.call(root.querySelectorAll("[data-ph],[data-ml]"),function(e){
  var r=svsRally(SVS,e.getAttribute("data-ph")||e.getAttribute("data-ml"));
  if(!r)return;
  var ph=svsPhase(r,now);
  if(e.getAttribute("data-phase")!==ph)e.setAttribute("data-phase",ph);});
 // 콜 줄 · 다음 할 일 · 전체화면 숫자의 단계 — 속성만 고친다(모양은 그대로다)
 [].forEach.call(root.querySelectorAll("[data-cc]"),function(e){
  var k=e.getAttribute("data-cc").split(":"), ph=svsCallPh(k[0],k[1],now).ph;
  if(e.getAttribute("data-cp")!==ph)e.setAttribute("data-cp",ph);});
 [].forEach.call(root.querySelectorAll("[data-mr]"),function(e){
  var r=svsRally(SVS,e.getAttribute("data-mr")); if(!r)return;
  var p=svsDotAt(r,[+e.getAttribute("data-x1"),+e.getAttribute("data-y1")],[+e.getAttribute("data-x2"),+e.getAttribute("data-y2")],now);
  e.setAttribute("cx",p[0].toFixed(1)); e.setAttribute("cy",p[1].toFixed(1));});
 // 랠리가 끝난 리더를 다시 연다 · 새로 바빠진 리더를 잠근다
 [].forEach.call(root.querySelectorAll("[data-bz]"),function(e){
  var bz=svsBusy(SVS,e.getAttribute("data-bz"),now);
  if((e.getAttribute("data-busy")==="1")!==bz)SVS_DIRTY=true;});
}

/* ── 지도 줌 ───────────────────────────────────────────────────────────
   지도는 자기 상자 안에서만 굴러간다. 본문은 안 넘친다. */
function svsSetZoom(z,center){
 var wrap=svEl("svWrap"), m=svEl("svMap");
 if(!m)return;
 var fx=0.5,fy=0.5;
 if(wrap&&wrap.scrollWidth&&!center){
  fx=(wrap.scrollLeft+wrap.clientWidth/2)/wrap.scrollWidth;
  fy=(wrap.scrollTop+wrap.clientHeight/2)/wrap.scrollHeight;
 }
 SVS_ZOOM=z;
 if(m.style)m.style.width=(z*100)+"%";
 var zv=svEl("svZv"); if(zv)zv.textContent=Math.round(z*100)+"%";
 if(wrap&&wrap.scrollWidth){
  wrap.scrollLeft=fx*wrap.scrollWidth-wrap.clientWidth/2;
  wrap.scrollTop=fy*wrap.scrollHeight-wrap.clientHeight/2;
 }
}
function svsZoomStep(d){
 var i=SVS_ZOOMS.indexOf(SVS_ZOOM);
 if(i<0)i=0;
 svsSetZoom(SVS_ZOOMS[svsClamp(i+d,0,SVS_ZOOMS.length-1)]);
}
/* 좁은 화면에서는 칸이 손가락보다 작아진다 — 처음 열 때 키워서 가운데(캐슬)를 보여 준다 */
function svsFitZoom(){
 var wrap=svEl("svWrap"), w=wrap&&wrap.clientWidth?wrap.clientWidth:0;
 return !w||w>=900?1:w>=600?1.5:w>=420?2.5:3;
}

/* 이 탭이 열릴 때 gearShowTab 이 부른다 */
function svsShow(){
 if(svsExpire(SVS,svsNow()))svsSave();
 svsSetTab(SVS_TAB);
 svsDraw();
 if(!SVS_ZOOM&&SVS_TAB!=="fight")svsSetZoom(svsFitZoom(),true);
 if(!SVS_TIMER&&typeof setInterval!=="undefined")SVS_TIMER=setInterval(svsTick,SVS_TICK_MS);
 svsTick();
}

/* ── 동작 ──────────────────────────────────────────────────────────────── */
function svsSay(t){SVS_MSG=t;}
/* 상대가 랠리를 걸었다 — 아직 아무도 안 연 카운터 콜을 그 연집의 새 맨 뒤로 옮기고, 대기 콜이 있으면 바로 건다.
   지도 탭 · 트리거 줄 · 즉석 랠리가 다 이걸 부른다. 무엇이 일어났는지를 타임라인 머리의 한 줄(SVS_FLASH)로 남긴다. */
function svsAfterEnemy(r,now){
 SVS_FLASH="";
 if(!r||r.side!=="en")return;
 var msg=[], moved=svsRekeyAll(SVS);
 if(moved.length)msg.push(L("콜 "+moved.join(" · ")+" 을(를) 이 연집의 새 맨 뒤(<b>"+svsEsc(svsRallyNm(svsRally(SVS,svsWaveLast(SVS,r.id))))+"</b>) 다음으로 옮겼습니다 — 아직 아무도 열지 않은 카운터 콜이라서입니다.",
  "Moved call "+moved.join(" · ")+" after this chain’s new last landing (<b>"+svsEsc(svsRallyNm(svsRally(SVS,svsWaveLast(SVS,r.id))))+"</b>) — nobody had opened yet."));
 var cl=null;
 if(SVS.wait){
  cl=svsWaitFire(SVS,r.id,now);
  if(cl)msg.push(L("⏸ 대기 콜이 <b>콜 "+cl.cid+"</b> 로 섰습니다 — "+svsCallTgt(cl)+".","⏸ The waiting call started as <b>call "+cl.cid+"</b> — "+svsCallTgt(cl)+"."));
  else msg.push(L("⏸ 대기 콜을 걸지 못했습니다 — 누가 "+SVS_MIN_OPEN+"초 안에 집결을 열어야 하거나, 리더가 이미 다른 콜 · 랠리에 있습니다. 대기 콜은 그대로 둡니다.",
   "⏸ The waiting call could not start — a lead would have to open within "+SVS_MIN_OPEN+"s, or is already in another call or rally. The waiting call stays."));
 }
 var am=svsAutoCall(r,now,cl||null);
 if(am)msg.push(am);
 SVS_FLASH=msg.join(" ");
 if(msg.length)SVS_CHAT=null;
}
/* 지도에서 칸이나 도시를 눌렀다 */
function svsMapTap(id,cell){
 var now=svsNow();
 SVS_MSG="";
 if(SVS_MODE==="live"){
  if(!id)return;
  var c=svsCity(SVS,id);
  if(!c)return;
  if(!c.lead){svsSay(L("랠리 리더로 표시한 도시만 랠리를 겁니다.","Only cities marked as rally leads start rallies."));SVS_FLASH=SVS_MSG;svsDrawSel();svsDrawLive();return;}
  if(SVS.hold===c.id){svsSay(L(svsEsc(svsNm(c))+" — 수성 중으로 표시한 리더입니다. 랠리를 걸려면 「배치」 명단의 🛡 를 푸세요.",svsEsc(svsNm(c))+" is marked as garrison. Clear its 🛡 in the Layout roster to start a rally."));SVS_FLASH=SVS_MSG;svsDrawSel();svsDrawLive();return;}
  var r=svsTrigger(SVS,{city:id},now);
  if(!r){svsSay(L(svsEsc(svsNm(c))+" — 이미 진행 중인 랠리가 있습니다.",svsEsc(svsNm(c))+" already has a rally in progress."));SVS_FLASH=SVS_MSG;svsDrawSel();svsDrawLive();return;}
  svsAfterEnemy(r,now);
  svsCommit();
  return;
 }
 if(id){SVS_MOVE=null;SVS_SEL={id:id};svsDrawMap();svsDrawSel();return;}
 if(!cell)return;
 if(SVS_MOVE){
  if(svsMoveCity(SVS,SVS_MOVE,cell[0],cell[1])){
   var mc=svsCity(SVS,SVS_MOVE);
   SVS_SEL={id:SVS_MOVE};SVS_MOVE=null;
   if(mc&&mc.march!=null)svsSay(L("옮겼습니다 — 실측 행군 "+mc.march+"초는 옛 자리에서 잰 값입니다. 다시 확인하세요.","Moved — the entered march of "+mc.march+"s was measured at the old cell. Check it again."));
   svsCommit();
  }
  return;
 }
 SVS_SEL={x:cell[0],y:cell[1]};
 svsDrawMap();svsDrawSel();
}
function svsAddHere(){
 if(!SVS_SEL||SVS_SEL.x===undefined)return;
 var c=svsAddCity(SVS,{x:SVS_SEL.x,y:SVS_SEL.y,side:SVS_FORM.side,name:SVS_FORM.name,tag:SVS_FORM.tag,lead:SVS_FORM.lead,march:SVS_FORM.march});
 if(!c){svsSay(L("여기에는 놓을 수 없습니다.","Cannot place a city here."));svsDrawSel();return;}
 SVS_FORM.name="";SVS_FORM.march="";
 SVS_SEL=null;
 svsSay(L("<b>"+svsEsc(svsNm(c))+"</b> 을(를) 놓았습니다 — 다음 빈 칸을 누르세요.","Placed <b>"+svsEsc(svsNm(c))+"</b> — tap the next empty cell."));
 svsCommit();
}
/* 선택 패널의 입력 — 고른 도시는 바로 상태에 쓰고, 「놓기」 입력은 SVS_FORM 에 둔다.
   패널 자신은 다시 그리지 않는다(타이핑 중인 칸이 사라진다). */
function svsSelInput(t){
 if(!t||!t.getAttribute)return;
 var f=t.getAttribute("data-f"), n=t.getAttribute("data-n");
 if(n){SVS_FORM[n]=n==="lead"?!!t.checked:t.value;return;}
 if(!f||!SVS_SEL||!SVS_SEL.id)return;
 var c=svsCity(SVS,SVS_SEL.id);
 if(!c)return;
 if(f==="name")c.name=svsText(t.value,SVS_NAME_MAX);
 else if(f==="tag")c.tag=svsText(t.value,SVS_TAG_MAX);
 else if(f==="march")c.march=svsMarchIn(t.value);
 else if(f==="lead"){c.lead=!!t.checked;if(!c.lead){svsDrop(SVS,c.id);svsUngroup(SVS,c.id);c.grp=null;}}
 else if(f==="cell"){if(svsCellPick(c.id,t.value))svsCommit();else svsDrawSel();return;}
 svsCommit({sel:true});
}
function svsSelClick(b){
 var act=b.getAttribute("data-act"), c=SVS_SEL&&SVS_SEL.id?svsCity(SVS,SVS_SEL.id):null;
 var fs=b.getAttribute("data-fside"), cs=b.getAttribute("data-cside");
 SVS_MSG="";
 if(fs){SVS_FORM.side=fs==="en"?"en":"us";svsDrawSel();return;}
 if(cs&&c){
  c.side=cs==="en"?"en":"us";
  svsDrop(SVS,c.id);
  if(c.side!=="us")svsUngroup(SVS,c.id);
  if(c.side!=="en")c.grp=null;
  svsCommit();return;
 }
 if(act==="add"){svsAddHere();return;}
 if(act==="unmove"){SVS_MOVE=null;svsDrawMap();svsDrawSel();return;}
 if(act==="desel"){SVS_SEL=null;svsDrawMap();svsDrawSel();return;}
 if(!c)return;
 if(act==="move"){SVS_MOVE=c.id;svsDrawMap();svsDrawSel();return;}
 if(act==="usetbl"){c.march=null;svsCommit();return;}
 if(act==="cpet"){svsPetTap(c.id);return;}
 if(act==="del"){svsDelCity(SVS,c.id);SVS_SEL=null;svsCommit();}
}
/* 펫 토글 — 한 리더(명단 · 고른 도시의 🐾) · 전체(🐾 전체 버튼). 묵은 채팅 문장은 지운다(행군이 바뀐다) */
function svsPetTap(id){
 var c=svsCity(SVS,id);
 if(!c)return false;
 svsSetCityPets(SVS,id,!svsCityPets(SVS,c));
 SVS_CHAT=null;svsCommit();
 return true;
}
function svsPetAllTap(){
 svsSetPets(SVS,svsPetMix(SVS).state!=="on");   // 모두 켬이면 모두 끄고, 모두 끔 · 섞임이면 모두 켠다
 SVS_CHAT=null;svsCommit();
}
/* 전투 화면의 버튼 — 트리거 줄 · 타임라인 · 우리 리더 · 다음 할 일 · 전체화면이 다 이걸 부른다 */
function svsLiveClick(b){
 var act=b.getAttribute("data-act"), rid=b.getAttribute("data-r"), id=b.getAttribute("data-id"), cid=b.getAttribute("data-cid"), now=svsNow();
 var keep={map:false,sel:true,roster:true};
 if(act!=="wipe"&&act!=="gx"&&act!=="nxmore"&&act!=="nxcall")SVS_FLASH="";
 if(act==="nxmore"){SVS_NXMORE=!SVS_NXMORE;svsNxPad();svsDrawNx();return;}
 if(act==="nxcall"){SVS_NXC=cid&&svsCallOf(SVS,cid)?cid:"";svsDrawNx();return;}
 if(act==="trig"){
  var r=svsTrigger(SVS,{city:id},now);
  if(r){svsAfterEnemy(r,now);svsCommit(keep);}
  return;
 }
 if(act==="adhoc"){SVS_ADOPEN=!SVS_ADOPEN;svsDrawTrig();if(SVS_ADOPEN){var f=svEl("svAdM"); if(f&&f.focus)f.focus();}return;}
 if(act==="cancel"){if(svsCancel(SVS,rid))svsCommit(keep);return;}
 if(act==="t0"){if(svsNudge(SVS,rid,+b.getAttribute("data-v"),0)){SVS_CHAT=null;svsCommit(keep);}return;}
 if(act==="mm"){if(svsNudge(SVS,rid,0,+b.getAttribute("data-v"))){SVS_CHAT=null;svsCommit({map:false,sel:true,roster:false});}return;}
 if(act==="sdone"){
  var cl=svsCallOf(SVS,cid), row=cl?svsSyncRows(SVS,now,cl.cid).filter(function(w){return w.id===id;})[0]:null;
  var vs=cl&&cl.vs&&svsRally(SVS,cl.vs)?cl.vs:null;   // 카운터 콜이면 그 상대 랠리를 겨눈 카운터로도 센다
  var nr=row&&row.state!=="done"?svsTrigger(SVS,{city:id,goal:row.goal,vs:vs},now):null;
  if(nr){svsOpenNote(cl,row,nr,now);svsCommit(keep);}
  return;
 }
 if(act==="gcall"){svsGrpCall(rid,b.getAttribute("data-k"),b.getAttribute("data-en"),now);return;}
 if(act==="ord"){if(svsCallOf(SVS,cid)){svsOrdCopy(cid,now);svsDrawLive();svsDrawNx();svsDrawFs();}return;}
 if(act==="undo"){svsAutoUndo(cid,now);return;}
 if(act==="gwait"){
  var gw=svsGroup(SVS,rid), wr=gw?svsGroupWait(SVS,rid,now):null;
  if(wr&&wr.wait){SVS_CALLMSG=null;SVS_FLASH="⏸ "+L("<b>"+svsEsc(svsGrpNm(gw))+"</b> 를 대기 콜로 세웠습니다 — 상대가 걸면 바로 그 묶음 맨 뒤 카운터로 섭니다.","<b>"+svsEsc(svsGrpNm(gw))+"</b> is staged as the waiting call — it becomes a counter on the enemy’s next rally.")+svsGrpOutHtml(wr.out);svsCommit(keep);}
  return;
 }
 if(act==="gload"){
  var gl=svsGroup(SVS,rid), fr=gl?svsGroupFree(SVS,rid,now):null;
  if(!fr)return;
  SVS.pick=fr.ids.slice();SVS.order="manual";SVS_COMPOSE=true;SVS_CALLMSG=null;
  SVS_FLASH=fr.out.length?svsGrpOutHtml(fr.out).replace(/^ /,""):"";
  svsCommit(keep);return;
 }
 if(act==="callnow"){svsCallTry("now",svsCallNowLand(SVS,now),"",now);return;}
 if(act==="callat"){
  var sod=svsParseClock(SVS_AT);
  if(sod==null){SVS_CALLMSG={r:"",html:'<p class="note svblock" data-k="badtime">'+L("시각을 읽지 못했습니다 — 「15:30」 「15:30:45」 「153045」 처럼 넣으세요(게임 시각 UTC).","Could not read that time — enter it like “15:30”, “15:30:45” or “153045” (game time, UTC).")+"</p>"};svsDrawLive();return;}
  svsCallTry("at",svsAtLand(now,sod,SVS.clock),"",now);return;
 }
 if(act==="ccall"){
  var en=svsRally(SVS,rid);
  if(!en)return;
  if(!SVS.pick.length){SVS_COMPOSE=true;SVS_CALLMSG={r:rid,html:'<p class="note svblock" data-k="nopick">'+L("받을 리더를 먼저 고르세요 — 맨 아래 「＋ 새 콜」.","Pick the leads first — “＋ New call” at the bottom.")+"</p>"};svsDrawLive();return;}
  var last=svsRally(SVS,svsWaveLast(SVS,rid))||en;   // 연집이면 그 맨 뒤 도착을 받는다
  svsCallTry("counter",svsCounterLand(SVS,last),last.id,now);return;
 }
 if(act==="callearly"){
  var ms=svsSyncPlan(SVS,SVS.pick,SVS.stagger).map(function(p){return p.march;});
  if(ms.length)svsCallTry(rid?"counter":"at",svsEarliest(now,ms,SVS.stagger||0),rid||"",now);
  return;
 }
 if(act==="cnudge"){if(svsCallNudge(SVS,+b.getAttribute("data-v"),cid)){SVS_CHAT=null;if(SVS_OPENMSG&&SVS_OPENMSG.cid===cid)SVS_OPENMSG=null;svsCommit(keep);}return;}
 if(act==="pup"||act==="pdn"){if(svsPickMove(SVS,id,act==="pup"?-1:1))svsCommit(keep);return;}
 if(act==="pauto"){SVS.order="march";svsCommit(keep);return;}
 if(act==="mute"){SVS_MUTE=!SVS_MUTE;try{localStorage.setItem(SVS_SOUND_LS,SVS_MUTE?"off":"on");}catch(e){}if(!SVS_MUTE){svsAudio();svsCue("ready");}svsDrawBar();svsDrawFs();return;}
 if(act==="chat"){
  var c0=svsCallOf(SVS,cid);
  if(!c0)return;
  SVS_CHAT={cid:c0.cid,text:svsChatText(now,c0.cid)};
  try{if(typeof navigator!=="undefined"&&navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(SVS_CHAT.text).catch(function(){});}catch(e){}
  SVS_OPEN["c:"+c0.cid]=true;   // 채팅 문장은 그 콜 묶음 안에 나온다
  svsDrawLive();svsDrawNx();
  var lv=svEl("svLive"), ta=lv&&lv.querySelector?lv.querySelector(".svchat"):null;
  if(ta&&ta.select)ta.select();
  return;
 }
 if(act==="pick"){
  var i=SVS.pick.indexOf(id);
  if(i>=0)SVS.pick.splice(i,1); else SVS.pick.push(id);
  SVS_CALLMSG=null;SVS_COMPOSE=true;
  svsCommit(keep);return;
 }
 if(act==="compose"){SVS_COMPOSE=!SVS_COMPOSE;if(!SVS_COMPOSE){SVS.pick=[];SVS.order="march";SVS_CALLMSG=null;svsSave();}svsDrawLive();return;}
 if(act==="hold"){if(svsSetHold(SVS,SVS.hold===id?null:id))svsCommit({sel:true});return;}
 if(act==="syncgo"){if(svsSyncStart(SVS,now)){SVS_COMPOSE=false;SVS_CALLMSG=null;svsAudio();svsCommit(keep);}return;}
 if(act==="callend"||act==="syncend"){if(svsCallDrop(SVS,cid||"")){svsOrdForget(cid);if(SVS_CHAT&&SVS_CHAT.cid===cid)SVS_CHAT=null;if(SVS_OPENMSG&&SVS_OPENMSG.cid===cid)SVS_OPENMSG=null;if(SVS_NXC===cid)SVS_NXC="";if(SVS_FS&&SVS_FS===cid)SVS_FS="";svsCommit(keep);}return;}
 if(act==="waitset"){if(svsWaitSet(SVS)){SVS_COMPOSE=false;SVS_CALLMSG=null;svsCommit(keep);}return;}
 if(act==="waitclear"){svsWaitClear(SVS);svsCommit(keep);return;}
 if(act==="gx"){var g=b.getAttribute("data-g"); SVS_OPEN[g]=!SVS_OPEN[g]; svsDrawLive();return;}
 if(act==="fs"){SVS_FS=cid||"";svsAudio();svsDrawFs();var fb=svEl("svFs"), x=fb&&fb.querySelector?fb.querySelector('[data-act="sdone"],[data-act="fsx"]'):null; if(x&&x.focus)x.focus();return;}
 if(act==="fsx"){SVS_FS=null;svsDrawFs();var nb=svEl("svNx"), y=nb&&nb.querySelector?nb.querySelector('[data-act="fs"]'):null; if(y&&y.focus)y.focus();return;}
 if(act==="fscall"){SVS_FS=cid||"";svsDrawFs();return;}
 if(act==="wipe"){
  if(svsArm("wipe")){SVS.rallies=[];SVS.log=[];SVS.calls=[];SVS.wait=null;SVS_CHAT=null;SVS_FLASH="";SVS_FS=null;SVS_OPENMSG=null;SVS_NXC="";SVS_AUTO=null;SVS_ORDS={};SVS_ORDFAIL={};svsCommit();}
  else svsDrawLive();
 }
}
/* 상대 랠리 r 이 막 걸렸다 — 그 리더에 이어 둔 카렐 조가 있으면 그 조의 카운터 콜을 건다. 돌려주는 값은 타임라인 머리의 안내(없으면 "").
   먼저인 것: ① 대기 콜이 이번 트리거로 섰으면(waitCl) 이어 둔 조는 걸지 않는다(같은 조면 그 콜이 곧 자동 카운터다)
   ② 그 조가 이미 이 연집 맨 뒤를 받는 카운터 콜을 갖고 있으면(아직 안 열어 svsRekeyAll 이 새 맨 뒤로 옮긴 콜) 새로 걸지 않는다.
   못 쓰는 리더는 빼고 걸고(⚠ 뺀 리더), 쓸 리더가 없거나 3초 안에 열어야 하면 그렇게 적는다(3초면 리더 고르기에 불러와 「가장 이른 시각으로 콜」).
   서면 오더를 바로 복사한다 — 이 함수는 빨간 버튼을 누른 그 클릭 안에서 불린다(클립보드는 누른 순간에만 열린다). */
function svsAutoCall(r,now,waitCl){
 var gid=r&&r.side==="en"&&r.city?svsEnemyGroup(SVS,r.city):null, g=gid?svsGroup(SVS,gid):null;
 if(!g)return "";
 var gn="<b>"+svsEsc(svsGrpNm(g))+"</b>", en="<b>"+svsEsc(svsRallyNm(r))+"</b>";
 if(waitCl){
  if(waitCl.grp===gid){waitCl.auto=r.id;SVS_AUTO={cid:waitCl.cid,rid:r.id,gid:gid,t:now};svsOrdCopy(waitCl.cid,now);return "";}
  return L("🔗 "+en+" 에 이어 둔 "+gn+" 은(는) 대기 콜(콜 "+waitCl.cid+")이 먼저라 걸지 않았습니다 — 필요하면 맨 아래 조 줄의 📣 카운터.",
   "🔗 "+gn+" (linked to "+en+") was not called — the waiting call (call "+waitCl.cid+") went first. Use 📣 Counter on the group row below if needed.");
 }
 var has=svsGroupAims(SVS,gid,r.id);
 if(has)return L("🔗 "+gn+" 은(는) 이미 콜 "+has.cid+" 로 이 연집 맨 뒤를 받고 있습니다.","🔗 "+gn+" already takes this chain’s last landing as call "+has.cid+".");
 var res=svsGroupCall(SVS,gid,"counter",now,r.id), warn=svsGrpOutHtml(res.out);
 if(res.cl){
  res.cl.auto=r.id;
  SVS_AUTO={cid:res.cl.cid,rid:r.id,gid:gid,t:now};
  SVS_COMPOSE=false;svsAudio();
  svsOrdCopy(res.cl.cid,now);
  return L("🔗 "+en+" → "+gn+" 자동 카운터 = <b>콜 "+res.cl.cid+"</b> — "+svsCallTgt(res.cl)+".","🔗 "+en+" → "+gn+" auto counter = <b>call "+res.cl.cid+"</b> — "+svsCallTgt(res.cl)+".")+warn+svsClashHtml(res.cl);
 }
 if(!res.ids.length)return "⛔ "+L("🔗 "+en+" → "+gn+" 자동 카운터를 걸지 못했습니다 — 지금 쓸 리더가 없습니다.","🔗 Could not start the "+en+" → "+gn+" auto counter — no lead is free now.")+warn;
 if(res.land==null)return "";
 SVS.pick=res.ids.slice();SVS.order="manual";SVS_COMPOSE=true;
 SVS_CALLMSG={r:res.vs||"",html:svsBlockedHtml(res.vs||"",now,res.land)};
 return "⛔ "+L("🔗 "+en+" → "+gn+" 자동 카운터가 막혀 리더 고르기에 불러왔습니다(아래).","🔗 The "+en+" → "+gn+" auto counter was blocked — loaded into the lead picker below.")+warn;
}
/* 콜이 다른 콜과 도착 구간이 겹치거나, 받는 상대보다 다른 상대가 먼저 닿으면 경고 */
function svsClashHtml(cl){
 var c=svsCallClash(SVS,cl), out=[];
 if(c.overlap.length)out.push(L("⚠ 콜 "+c.overlap.join(" · ")+" 와(과) 도착 구간이 겹칩니다.","⚠ Its landings overlap call "+c.overlap.join(" · ")+"."));
 if(c.order.length)out.push(L("⚠ "+c.order.map(function(id){return "<b>"+svsEsc(svsRallyNm(svsRally(SVS,id)))+"</b>";}).join(" · ")+" 이(가) 이 카운터보다 먼저 닿습니다 — 순서가 바뀝니다.",
  "⚠ "+c.order.map(function(id){return "<b>"+svsEsc(svsRallyNm(svsRally(SVS,id)))+"</b>";}).join(" · ")+" lands before this counter — the order changes."));
 return out.length?" "+out.join(" "):"";
}
/* 자동 카운터 되돌리기 — 아직 아무도 안 열었을 때만(연 랠리는 못 되돌린다) */
function svsAutoUndo(cid,now){
 var cl=svsCallOf(SVS,cid);
 if(!cl||!cl.auto||svsOpened(cl,now).n)return false;
 var g=cl.grp?svsGroup(SVS,cl.grp):null, r=svsRally(SVS,cl.auto);
 svsCallDrop(SVS,cl.cid);svsOrdForget(cl.cid);
 if(SVS_CHAT&&SVS_CHAT.cid===cid)SVS_CHAT=null;
 if(SVS_NXC===cid)SVS_NXC="";
 if(SVS_FS&&SVS_FS===cid)SVS_FS="";
 SVS_FLASH="↶ "+L("자동 카운터(콜 "+cid+(g?" · "+svsEsc(svsGrpNm(g)):"")+")를 되돌렸습니다"+(r?" — "+svsEsc(svsRallyNm(r))+" 랠리는 그대로입니다":"")+". 다시 걸려면 맨 아래 조 줄의 📣 카운터.",
  "Undid the auto counter (call "+cid+(g?" · "+svsEsc(svsGrpNm(g)):"")+")"+(r?" — the "+svsEsc(svsRallyNm(r))+" rally stays":"")+". To call it again, use 📣 Counter on the group row below.");
 svsCommit({map:false,sel:true,roster:true});
 return true;
}
function svsOrdForget(cid){delete SVS_ORDS[cid];delete SVS_ORDFAIL[cid];if(SVS_AUTO&&SVS_AUTO.cid===cid)SVS_AUTO=null;}
function svsSgn(sec){var v=Math.round(sec*10)/10;return (v<0?"−":"+")+String(Math.abs(v));}
/* 조에 내릴 오더 한 줄 — 「[1조 카렐 → Rex] Ace 15:31:05 열기 · Bolt 15:31:07 · Cyan 15:31:09 · 도착 Rex+2초」.
   시각은 집결을 여는 시각(게임 시각 · 시계 보정 반영)이고 착탄 순서다. 이미 연 리더는 실제로 연 시각이고, 정한 시각과 SVS_OPEN_TOL 넘게 다르면 몇 초 일찍 · 늦게인지 붙인다.
   조에 있는데 이 콜에 안 든 리더는 끝에 「제외」로 적는다. 오더 글은 이 함수 하나에서만 만든다. */
function svsOrderText(now,cid){
 var cl=svsCallOf(SVS,cid); if(!cl)return "";
 var rows=svsSyncRows(SVS,now,cl.cid), en=cl.vs?svsRally(SVS,cl.vs):null, g=cl.grp?svsGroup(SVS,cl.grp):null;
 var who=g?svsGrpNm(g):L("콜 "+cl.cid,"Call "+cl.cid);
 var head="["+who+" "+(cl.kind==="counter"?L("카렐","counter"):svsKindNm(cl.kind))+(en?" → "+svsRallyNm(en):"")+"]";
 var parts=rows.map(function(w,i){
  var r=w.done?svsRally(SVS,w.done):null, t=r?r.t0:w.start, dv=r?(r.t0-w.start)/SVS_MS:0;
  var off=r&&Math.abs(dv)>SVS_OPEN_TOL?L(" ("+svsSgn(dv)+"초)"," ("+svsSgn(dv)+"s)"):"";
  return svsNm(w)+" "+(r?L(svsGT(t)+" 열었음"+off,"opened "+svsGT(t)+off):i?svsGT(t):L(svsGT(t)+" 열기","open "+svsGT(t)));
 });
 var land=en?L("도착 "+svsRallyNm(en)+svsSgn((cl.land-svsLand(en))/SVS_MS)+"초","land "+svsRallyNm(en)+svsSgn((cl.land-svsLand(en))/SVS_MS)+"s"):L("도착 "+svsGT(cl.land),"land "+svsGT(cl.land));
 var ids=cl.items.map(function(it){return it.id;}), left=g?g.ids.filter(function(id){return ids.indexOf(id)<0;}).map(function(id){var c=svsCity(SVS,id);return c?svsNm(c):id;}):[];
 return head+" "+parts.concat([land]).join(" · ")+(left.length?L(" · 제외 "," · left out ")+left.join(", "):"");
}
/* 오더 상태 — "" 아직 복사 안 함 · ok 복사한 그대로 · ch 복사한 뒤 바뀜 · fail 자동 복사가 막힘 */
function svsOrdState(cid,now){
 var t=SVS_ORDS[cid];
 if(t==null)return "";
 if(t!==svsOrderText(now,cid))return "ch";
 return SVS_ORDFAIL[cid]?"fail":"ok";
}
/* 오더를 복사한다 — 클립보드가 막히면(권한 · 오래된 브라우저) 글을 상자에 띄운다(svsOrdBox) */
function svsOrdCopy(cid,now){
 var t=svsOrderText(now,cid);
 if(!t)return false;
 SVS_ORDS[cid]=t;delete SVS_ORDFAIL[cid];
 var fail=function(){if(SVS_ORDS[cid]===t){SVS_ORDFAIL[cid]=true;svsDrawLive();svsDrawNx();svsDrawFs();}};
 try{
  if(typeof navigator!=="undefined"&&navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).catch(fail);
  else SVS_ORDFAIL[cid]=true;
 }catch(e){SVS_ORDFAIL[cid]=true;}
 return true;
}
/* 📣 오더 버튼 — 조로 건 콜에만. 상태를 글자로 싣는다(복사됨 ✓ · 바뀜 → 다시 복사) */
function svsOrdBtn(cid,now,chip){
 var cl=svsCallOf(SVS,cid);
 if(!cl||!cl.grp)return "";
 var st=svsOrdState(cid,now);
 var lb=st==="ch"?L("⚠ 📣 다시 복사","⚠ 📣 Copy again"):st==="ok"?L("📣 복사됨 ✓","📣 Copied ✓"):L("📣 오더 복사","📣 Copy order");
 return '<button type="button" class="chip'+(st==="ch"?" svordch":"")+'" data-act="ord" data-cid="'+cid+'" data-os="'+(st||"none")+'" title="'+svsEsc(L("조에 내릴 오더 한 줄을 복사합니다","Copy the one-line order for the group"))+'">'+lb+"</button>";
}
/* 자동 복사가 막혔거나 오더가 바뀌었을 때 — 지금 오더 글을 상자에 띄운다(골라서 직접 복사) */
function svsOrdBox(cid,now){
 if(!SVS_ORDFAIL[cid]||svsOrdState(cid,now)!=="fail")return "";
 var t=svsOrderText(now,cid);
 return '<p class="note" data-k="ordfail">'+L("자동 복사가 막혔습니다 — 아래 글을 골라 직접 복사하세요.","Automatic copy was blocked — select the text below and copy it yourself.")+"</p>"+
  '<textarea class="svchat svord" readonly rows="2" aria-label="'+svsEsc(L("조에 내릴 오더","Order for the group"))+'">'+svsEsc(t)+"</textarea>";
}
/* 타임라인 묶음 안 — 「🔗 Rex → 1조 자동 카운터 · 📣 오더 · ↶ 되돌리기」 + 겹침 경고 + 오더 글 */
function svsAutoLine(cl,now){
 var g=cl.grp?svsGroup(SVS,cl.grp):null, r=svsRally(SVS,cl.auto), o=svsOpened(cl,now);
 var who=r?svsRallyNm(r):L("상대","enemy");
 var h='<p class="note svauto" data-k="auto">🔗 <b>'+svsEsc(who)+"</b> → <b>"+svsEsc(g?svsGrpNm(g):L("조","group"))+"</b> "+L("자동 카운터","auto counter")+" "+svsOrdBtn(cl.cid,now,true)+
  (o.n?"":' <button type="button" class="chip" data-act="undo" data-cid="'+cl.cid+'" aria-label="'+svsEsc(L("자동 카운터 되돌리기 (콜 "+cl.cid+")","Undo the auto counter (call "+cl.cid+")"))+'">'+L("↶ 되돌리기","↶ Undo")+"</button>")+
  (svsOrdState(cl.cid,now)==="ch"?' <span class="svordch" data-k="ordch">'+L("오더가 바뀌었습니다","The order changed")+"</span>":"")+svsClashHtml(cl)+"</p>";
 return h+svsOrdBox(cl.cid,now);
}
/* 다음 할 일 바의 한 줄 — 방금 선 자동 카운터(SVS_AUTOMSG_MS) · 복사한 뒤 바뀐 오더. 아니면 "" */
function svsNxOrdLine(cid,now){
 var cl=svsCallOf(SVS,cid);
 if(!cl||!cl.grp)return "";
 var st=svsOrdState(cid,now), au=SVS_AUTO&&SVS_AUTO.cid===cid&&now-SVS_AUTO.t<SVS_AUTOMSG_MS?SVS_AUTO:null;
 if(!au&&st!=="ch"&&st!=="fail")return "";
 var g=svsGroup(SVS,cl.grp), r=au?svsRally(SVS,au.rid):null;
 return '<div class="q au" data-k="nxord">'+(au?"🔗 "+svsEsc(r?svsRallyNm(r):"")+" → "+svsEsc(svsGrpNm(g))+" ":st==="ch"?L("오더 바뀜 ","Order changed "):"")+svsOrdBtn(cid,now,true)+
  (au&&!svsOpened(cl,now).n?' <button type="button" class="chip" data-act="undo" data-cid="'+cid+'">↶</button>':"")+"</div>";
}
/* 「열었음」을 정한 시각과 다르게 눌렀다(2026-12-10 · QA) — 막지 않는다. 누른 순간이 그 리더의 집결 시작이다(svsTrigger 의 t0 = 지금) —
   그래서 타임라인 · 다음 묶음 · 합계는 실제 도착으로 선다. 여기서는 몇 초 일찍 · 늦게 열어 몇 초 일찍 · 늦게 도착하는지만 알린다.
   같은 콜의 나머지 리더 목표는 옮기지 않는다 — 옮기면 곧 열 리더의 카운트다운이 갑자기 뛰고, 카운터 콜이면 상대 도착과의 간격도 바뀐다.
   맞추고 싶으면 「콜 밀기」(⋯ · 다음 할 일 바의 −1 · +1)가 아직 안 연 리더를 같이 민다. */
function svsOpenNote(cl,row,r,now){
 var dv=(now-row.start)/SVS_MS;
 if(!cl||Math.abs(dv)<=SVS_OPEN_TOL)return false;
 var s=String(Math.round(Math.abs(dv)*10)/10), early=dv<0, land=svsLand(r), nm=svsEsc(svsNm(row));
 var en=cl.vs?svsRally(SVS,cl.vs):null, before=!!(en&&land<=svsLand(en));
 var rest=svsSyncRows(SVS,now,cl.cid).filter(function(w){return w.id!==row.id&&w.state!=="done";}).length;
 var head=early?L("<b>"+nm+"</b> "+s+"초 일찍 열었음 → "+s+"초 일찍 도착","<b>"+nm+"</b> opened "+s+"s early → lands "+s+"s early")
  :L("<b>"+nm+"</b> "+s+"초 늦게 열었음 → "+s+"초 늦게 도착","<b>"+nm+"</b> opened "+s+"s late → lands "+s+"s late");
 var warn=before?L("⚠ 상대("+svsEsc(svsRallyNm(en))+") 도착보다 "+svsOrdNum((svsLand(en)-land)/SVS_MS)+"초 먼저 닿습니다 — 카운터가 되지 않습니다.",
  "⚠ It lands "+svsOrdNum((svsLand(en)-land)/SVS_MS)+"s before the enemy ("+svsEsc(svsRallyNm(en))+") — that is not a counter."):"";
 SVS_OPENMSG={cid:cl.cid,id:row.id,rid:r.id,t:now,
  short:(early?"⏩ ":"⏪ ")+head+(before?L(" · ⚠ 상대보다 먼저"," · ⚠ before the enemy"):""),
  html:(early?"⏩ ":"⏪ ")+head+" ("+svsGT(land)+")."+(warn?" "+warn:"")+
   (rest?" "+L("콜 "+cl.cid+"의 나머지 "+rest+"명은 목표 그대로입니다 — 함께 맞추려면 「콜 밀기」.","The other "+rest+" lead(s) of call "+cl.cid+" keep their targets — use “Shift call” to move them together."):"")};
 return true;
}
/* 그 안내가 아직 그 콜의 살아 있는 랠리를 가리키는가 — 콜이 끝나 같은 이름(A)이 다시 쓰여도 묵은 안내가 뜨지 않게 */
function svsOpenMsgFor(cid){
 var m=SVS_OPENMSG;
 if(!m||m.cid!==cid||!svsRally(SVS,m.rid))return null;
 var cl=svsCallOf(SVS,cid);
 return cl&&cl.items.some(function(it){return it.id===m.id;})?m:null;
}
/* 콜을 건다 — 막히면(누가 SVS_MIN_OPEN 초 안에 열어야 하면 · 리더가 이미 다른 콜에 있으면 · 콜 자리가 없으면) 안내를 남긴다.
   rid = 카운터 콜이 받는 상대 랠리 */
function svsCallTry(kind,land0,rid,now){
 SVS_CALLMSG=null;SVS_CHAT=null;
 if(land0==null)return false;
 if(!SVS.pick.length){SVS_COMPOSE=true;SVS_CALLMSG={r:rid||"",html:'<p class="note svblock" data-k="nopick">'+L("받을 리더를 먼저 고르세요.","Pick the leads first.")+"</p>"};svsDrawLive();return false;}
 var cl=svsCallStart(SVS,land0,now,{kind:kind,vs:rid||null});
 if(cl){SVS_COMPOSE=false;svsAudio();svsCommit({map:false,sel:true,roster:true});return true;}
 if(svsSyncPlan(SVS,SVS.pick,SVS.stagger).length)SVS_CALLMSG={r:rid||"",html:svsBlockedHtml(rid,now,land0)};
 svsDrawLive();
 return false;
}

/* ── 소리 신호 ── WebAudio 로 짧은 음을 만든다(소리 파일이 없다). 브라우저는 누른 뒤에야 소리를 허락하므로 누를 때 깨운다 */
function svsAudio(){
 if(SVS_AC){if(SVS_AC.state==="suspended"&&SVS_AC.resume)SVS_AC.resume();return SVS_AC;}
 var C=typeof window!=="undefined"?(window.AudioContext||window.webkitAudioContext):null;
 if(!C)return null;
 try{SVS_AC=new C();}catch(e){SVS_AC=null;}
 return SVS_AC;
}
function svsTone(f,at,dur,vol){
 var ac=SVS_AC; if(!ac)return;
 try{
  var o=ac.createOscillator(), g=ac.createGain(), t=ac.currentTime+at;
  o.type="sine"; o.frequency.value=f;
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+dur+0.02);
 }catch(e){}
}
/* kind: warn(−30초) · ready(−10초) · tick(−5~−4) · tick2(−3~−1, 높은 음) · go(0초) · end(도착) */
function svsCue(kind){
 SVS_CUE_LOG.push(kind); if(SVS_CUE_LOG.length>50)SVS_CUE_LOG.shift();
 if(SVS_MUTE||!SVS_AC||SVS_AC.state!=="running")return;
 if(kind==="warn"){svsTone(660,0,0.18,0.25);svsTone(660,0.25,0.18,0.25);}
 else if(kind==="ready"){svsTone(880,0,0.25,0.3);}
 else if(kind==="tick"){svsTone(1000,0,0.08,0.25);}
 else if(kind==="tick2"){svsTone(1400,0,0.08,0.3);}
 else if(kind==="go"){svsTone(1320,0,0.12,0.4);svsTone(1760,0.13,0.45,0.4);}
 else if(kind==="end"){svsTone(988,0,0.15,0.3);svsTone(740,0.17,0.15,0.3);svsTone(494,0.34,0.4,0.3);}
}
/* 지난 검사와 지금 사이에 지난 신호만 낸다 — 모든 콜. 3초 넘게 건너뛰었으면(탭을 숨겼다 왔거나 · 시계를 밀었거나) 울리지 않고 넘긴다 */
function svsCueTick(now){
 var prev=SVS_CUE_AT; SVS_CUE_AT=now;
 if(!SVS.calls.length||!prev||now<=prev||now-prev>3000)return;
 var passed=function(t){return prev<t&&t<=now;};
 SVS.calls.forEach(function(cl){
  svsSyncRows(SVS,now,cl.cid).forEach(function(w){
   if(w.state!=="done"&&w.state!=="busy")SVS_CUES.forEach(function(c){
    if(passed(w.start-c*SVS_MS))svsCue(c===0?"go":c===SVS_CUES[0]?"warn":c===SVS_SOON?"ready":c>SVS_MIN_OPEN?"tick":"tick2");});
   var r=w.done?svsRally(SVS,w.done):null;
   if(passed(r?svsLand(r):w.goal))svsCue("end");
  });
 });
}

function svsAdhoc(){
 var m=svEl("svAdM"), nm=svEl("svAdName"), msg=svEl("svAdMsg"), now=svsNow();
 var march=svsMarchIn(m?m.value:"");
 if(march==null){if(msg)msg.textContent=L("행군 시간(초)을 넣으세요.","Enter the march time in seconds.");return;}
 if(msg)msg.textContent="";
 var r=svsTrigger(SVS,{side:"en",name:nm?nm.value:"",march:march},now);
 if(nm)nm.value="";
 svsAfterEnemy(r,now);
 svsCommit({map:false,sel:true,roster:true});
}
/* 내보내기 · 붙여넣기 */
function svsReadJson(text){
 var d=null;
 try{d=JSON.parse(text);}catch(e){return null;}
 if(!d||typeof d!=="object"||!Array.isArray(d.cities))return null;
 var st=svsClean(d);
 st.rallies=[];st.calls=[];st.wait=null;st.log=[];st.hold=null;   // 배치만 받는다(수성 표시 · 콜 · 대기 콜도 전투 중의 상태다)
 return st;
}
/* 적용하면 화면의 상태가 통째로 갈린다 — 진행 중인 랠리 · 콜 · 기록도 같이 사라진다 */
function svsApplyJson(text){
 var st=svsReadJson(text);
 if(!st)return false;
 SVS=st;SVS_SEL=null;SVS_MOVE=null;SVS_CHAT=null;SVS_FS=null;SVS_FLASH="";SVS_OPEN={};
 return true;
}
/* [적용] — 전투 중이면 두 번 눌러야 한다. 돌려주는 값: "bad" 못 읽음 · "arm" 한 번 더 · "ok" 적용함 */
function svsApplyTap(text){
 if(!svsReadJson(text))return "bad";
 if((SVS.rallies.length||SVS.calls.length||SVS.wait)&&!svsArm("apply"))return "arm";
 svsApplyJson(text);
 return "ok";
}

/* ── init ──────────────────────────────────────────────────────────────── */
(function(){
 if(typeof I18N_TABLES!=="undefined")I18N_TABLES.push(function(){svsStatic();svsSetTab(SVS_TAB);svsDraw();});
 svsLoad();
 svsStatic();
 // 전투 중에 새로 고쳤으면 전투 탭 그대로 — 다시 눌러야 하면 그사이 랠리를 놓친다
 svsSetTab(SVS.rallies.length||SVS.calls.length||SVS.wait?"fight":"setup");
 svsFillInputs();
 // 입력 범위는 상수에서 온다 — 마크업에 숫자를 따로 적으면 둘이 어긋난다
 [["svAdName","maxlength",SVS_NAME_MAX],["svAdM","max",SVS_MARCH_MAX],["svName","maxlength",SVS_TITLE_MAX],
  ["svGap","max",SVS_GAP_MAX],["svStag","max",SVS_STAGGER_MAX],["svBuff","max",SVS_BUFF_MAX],
  ["svClock","max",SVS_CLOCK_MAX],["svClock","min",-SVS_CLOCK_MAX],["svLeadIn","min",SVS_MIN_OPEN],["svLeadIn","max",SVS_LEADIN_MAX]].forEach(function(k){
  var e=svEl(k[0]); if(e&&e.setAttribute)e.setAttribute(k[1],String(k[2]));});

 var on=function(id,ev,fn){var e=svEl(id); if(e)e.addEventListener(ev,fn);};
 var hit=function(e,sel){return e.target&&e.target.closest?e.target.closest(sel):null;};

 // 누르는 동안에는 통째로 다시 그리지 않는다 — 그 사이에 버튼이 갈리면 클릭이 사라진다
 var root=svEl("tab-svs");
 if(root){
  root.addEventListener("pointerdown",function(){SVS_DOWN=true;if(SVS_AC)svsAudio();});   // 소리는 누른 뒤에야 허락된다 — 멈춰 있으면 깨운다
  ["pointerup","pointercancel","pointerleave"].forEach(function(ev){root.addEventListener(ev,function(){SVS_DOWN=false;});});
 }

 on("svTrig","scroll",function(){svsTrigOv();});
 on("svTrigM","click",function(){var t=svEl("svTrig"); if(t&&t.scrollBy)t.scrollBy({left:Math.max(80,t.clientWidth*0.7),behavior:"smooth"});});
 if(typeof window!=="undefined"&&window.addEventListener)window.addEventListener("resize",function(){if(SVS_TAB==="fight"){svsTrigOv();svsStair();}});
 try{if(typeof document!=="undefined"&&document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){svsTrigOv();svsStair();});}catch(e){}
 on("svTabs","click",function(e){
  var b=hit(e,"button[data-tab]");
  if(!b)return;
  SVS_MSG="";
  svsSetTab(b.getAttribute("data-tab"));
  svsDraw();
  if(SVS_TAB==="setup"&&!SVS_ZOOM)svsSetZoom(svsFitZoom(),true);
 });
 on("svMap","click",function(e){
  var g=hit(e,"[data-id]"), c=hit(e,"[data-c]");
  if(g)svsMapTap(g.getAttribute("data-id"),null);
  else if(c){var p=c.getAttribute("data-c").split(",");svsMapTap(null,[+p[0],+p[1]]);}
 });
 on("svMap","keydown",function(e){
  if(e.key!=="Enter"&&e.key!==" ")return;
  var g=hit(e,"[data-id]");
  if(g){e.preventDefault();svsMapTap(g.getAttribute("data-id"),null);}
 });
 on("svSel","input",function(e){svsSelInput(e.target);});
 // 칸 고르기 select 는 change 만 쏘는 환경도 있다 — input 으로 이미 옮겼으면(값 = 지금 자리) 건너뛴다
 on("svSel","change",function(e){
  var t=e.target; if(!t||!t.getAttribute||t.getAttribute("data-f")!=="cell")return;
  var c=SVS_SEL&&SVS_SEL.id?svsCity(SVS,SVS_SEL.id):null;
  if(c&&t.value!==c.x+","+c.y)svsSelInput(t);
 });
 on("svSel","click",function(e){var b=hit(e,"button"); if(b)svsSelClick(b);});
 on("svSel","keydown",function(e){
  if(e.key==="Enter"&&e.target&&e.target.getAttribute&&e.target.getAttribute("data-n")){e.preventDefault();svsAddHere();}
 });
 // 전투 화면 — 트리거 줄 · 타임라인 · 우리 리더 · 다음 할 일 · 전체화면 · 소리 버튼이 한 핸들러를 쓴다
 ["svTrig","svLive","svFree","svNx","svFs","svMuteBox"].forEach(function(id){
  on(id,"click",function(e){
   var b=hit(e,"button[data-act]");
   if(!b||b.disabled)return;
   var back=svsHold(b);   // 누른 줄은 화면에서 제자리에
   var focus=e.detail===0?svsRefocus(b):null;   // 키보드로 눌렀을 때만(마우스로 누른 줄에 포커스 링을 띄우지 않는다)
   svsLiveClick(b);
   back();
   if(focus)focus();
  });
 });
 on("svFree","toggle",function(e){var d=e.target; if(d&&d.tagName==="DETAILS")SVS_FREEOPEN=!!d.open;});
 on("svFs","keydown",function(e){
  if(e.key!=="Escape")return;
  e.preventDefault();SVS_FS=null;svsDrawFs();
  var nb=svEl("svNx"), y=nb&&nb.querySelector?nb.querySelector('[data-act="fs"]'):null; if(y&&y.focus)y.focus();
 });
 on("svRoster","input",function(e){
  if(svsMapPick(e.target))return;
  var t=e.target, id=t&&t.getAttribute?t.getAttribute("data-m"):null;
  var c=id?svsCity(SVS,id):null;
  if(!c)return;
  c.march=svsMarchIn(t.value);
  var box=svEl("svRoster"), u=box.querySelector('[data-use="'+id+'"]'), s=box.querySelector('[data-src="'+id+'"]');   // 쓰는 값 · 출처만 고친다
  if(u)u.textContent=svsSec(svsMarch(SVS,c));
  if(s)s.textContent=c.march!=null?L("실측","entered"):svsSrcNm(svsAutoSrc(c.x,c.y));
  svsCommit({roster:true});
 });
 on("svRoster","change",function(e){
  if(svsMapPick(e.target))return;
  var t=e.target, id=t&&t.getAttribute?t.getAttribute("data-cell"):null;
  if(!id)return;
  if(svsCellPick(id,t.value)){SVS_SEL={id:id};SVS_MOVE=null;svsCommit();}
  else svsDrawRoster();
  var m=svEl("svRoster"), b=m&&m.querySelector?m.querySelector('[data-cell="'+id+'"]'):null;
  if(b&&b.focus)b.focus();
 });
 on("svGrps","click",function(e){var b=hit(e,"button[data-act]"); if(b&&!b.disabled)svsGrpClick(b);});
 on("svGrps","input",function(e){svsGrpInput(e.target);});
 on("svGrps","change",function(e){var t=e.target; if(t&&t.getAttribute&&t.getAttribute("data-act")==="gadd")svsGrpInput(t);});
 on("svPetAll","click",function(e){if(hit(e,'button[data-act="pets"]'))svsPetAllTap();});
 on("svRoster","click",function(e){
  var pb=hit(e,'button[data-act="cpet"]');
  if(pb){svsPetTap(pb.getAttribute("data-id"));return;}
  var hb=hit(e,'button[data-act="hold"]');
  if(hb){var hid=hb.getAttribute("data-id");if(svsSetHold(SVS,SVS.hold===hid?null:hid))svsCommit();return;}
  var b=hit(e,'button[data-act="rsel"]');
  if(!b)return;
  svsSetTab("setup");
  SVS_SEL={id:b.getAttribute("data-id")};SVS_MOVE=null;SVS_MSG="";
  svsDrawMap();svsDrawSel();
  var s=svEl("svSel"); if(s&&s.scrollIntoView)s.scrollIntoView({block:"center",behavior:"smooth"});
 });
 on("svAdGo","click",svsAdhocTap);
 on("svAdM","keydown",function(e){if(e.key==="Enter"){e.preventDefault();svsAdhocTap();}});
 on("svZo","click",function(){svsZoomStep(-1);});
 on("svZi","click",function(){svsZoomStep(1);});
 on("svZf","click",function(){svsSetZoom(1,true);});

 // 설정 — 입력칸은 input 만 듣는다(change 까지 들으면 포커스가 빠질 때 한 번 더 그린다)
 on("svName","input",function(e){SVS.name=svsText(e.target.value,SVS_TITLE_MAX);svsSave();});
 var numIn=function(id,key,lo,max,round){
  on(id,"input",function(e){
   var v=+e.target.value;
   if(e.target.value===""||!isFinite(v))return;
   v=svsClamp(v,lo,max);
   SVS[key]=round?Math.round(v):Math.round(v*10)/10;
   svsCommit();
  });
 };
 numIn("svGap","gap",0,SVS_GAP_MAX,false);
 numIn("svStag","stagger",0,SVS_STAGGER_MAX,false);
 numIn("svBuff","buff",0,SVS_BUFF_MAX,true);
 numIn("svLeadIn","leadIn",SVS_MIN_OPEN,SVS_LEADIN_MAX,true);
 on("svClock","input",function(e){
  var v=+e.target.value;
  if(e.target.value===""||!isFinite(v))return;
  SVS.clock=Math.round(svsClamp(v,-SVS_CLOCK_MAX,SVS_CLOCK_MAX)*10)/10;
  svsCommit();
 });
 // 타임라인 안의 입력칸(첫 도착 시각) — 타임라인은 다시 그리지 않는다(치는 중인 칸이 사라진다)
 on("svLive","input",function(e){
  var t=e.target, k=t&&t.getAttribute?t.getAttribute("data-act"):null;
  if(k==="attxt")SVS_AT=String(t.value).slice(0,12);
 });
 on("svLive","keydown",function(e){
  var k=e.target&&e.target.getAttribute?e.target.getAttribute("data-act"):null;
  if(e.key!=="Enter"||k!=="attxt")return;
  e.preventDefault();
  var b=svEl("svLive").querySelector('[data-act="callat"]');
  if(b)b.click();
 });
 try{SVS_MUTE=localStorage.getItem(SVS_SOUND_LS)==="off";}catch(e){}

 var msg=function(s){var m=svEl("svIoMsg"); if(m)m.textContent=s;};
 on("svExport","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  ta.hidden=false; ta.value=JSON.stringify(svsPlanOf(SVS),null,1);
  if(ta.select)ta.select();
  msg(L("복사해서 연맹원에게 보내세요. 배치와 설정만 들어갑니다(진행 중인 랠리 · 콜 · 기록 제외).","Copy this and send it to your alliance. Only the layout and settings are included (no running rallies, calls or log)."));
 });
 on("svImport","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  ta.hidden=false; ta.value="";
  if(ta.focus)ta.focus();
  msg(L("여기에 붙여넣고 [적용] 을 누르세요. 지금 배치를 덮어쓰고, 진행 중인 랠리 · 콜 · 대기 콜 · 기록도 지웁니다.",
        "Paste it here, then hit Apply. This replaces the current layout and also clears running rallies, calls, the waiting call and the log."));
 });
 on("svApply","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  var had=SVS.rallies.length||SVS.calls.length||SVS.wait||SVS.log.length, res=svsApplyTap(ta.value);
  if(res==="bad"){msg(L("JSON 을 읽지 못했습니다.","Could not parse that JSON."));return;}
  if(res==="arm"){msg(L("진행 중인 랠리 · 콜이 있습니다. 한 번 더 누르면 랠리 · 콜 · 기록을 지우고 적용합니다.",
    "A rally or call is running. Tap again to clear the rallies, calls and log, and apply."));return;}
  ta.hidden=true; svsFillInputs(); svsSave(); svsDraw();
  msg(L("적용했습니다 — 도시 "+SVS.cities.length+"곳."+(had?" 진행 중이던 랠리 · 콜 · 기록은 지웠습니다.":""),
        "Applied — "+SVS.cities.length+" cities."+(had?" Running rallies, calls and the log were cleared.":"")));
 });
 on("svReset","click",function(){
  if(svsArm("reset")){
   SVS=svsNewState();SVS_SEL=null;SVS_MOVE=null;SVS_CHAT=null;SVS_FS=null;SVS_FLASH="";SVS_OPEN={};
   svsFillInputs();svsSave();svsDraw();
   msg(L("전부 지웠습니다.","Everything cleared."));
  }else msg(L("한 번 더 누르면 지도 · 랠리 · 콜 · 기록을 전부 지웁니다.","Tap again to clear the map, rallies, calls and log."));
 });

 svsDraw();   // 숨겨져 있어도 미리 그려 둔다
})();
