/* =============================================================================
   svs-render.js — SvS 탭의 DOM 계층. 계산은 svs-engine.js 가 한다.
   -----------------------------------------------------------------------------
   그리는 곳은 다섯이다 — 지도(#svMap) · 선택 패널(#svSel) · 트래커(#svLive) · 카운터 가능 표(#svMx) · 명단(#svRoster).
   다섯 다 "상태가 바뀌었을 때만" 통째로 다시 그리고, 흐르는 시간(카운트다운 · 지도의 점)은
   svsTick() 이 data-cd / data-st / data-mr 가 붙은 노드의 글자와 속성만 고친다.
   매 틱마다 통째로 갈아끼우면 누르려던 버튼이 사라져 클릭이 삼켜진다.
   탭 전환은 gear-render.js 의 gearShowTab() 이 하고, 이 탭이 열릴 때 svsShow() 를 부른다.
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
var SVS_CHAT = "";          // 마지막으로 만든 채팅용 문장
var SVS_MUTE = false;       // 소리 끔 — 기기 설정이라 SVS_SOUND_LS 에 따로 둔다
var SVS_CUE_AT = 0;         // 소리 신호를 마지막으로 본 시각 — 이 사이에 지난 신호만 낸다(시계를 크게 밀었을 때 몰아서 울리지 않게)
var SVS_AC = null;          // AudioContext
var SVS_CUE_LOG = [];       // 낸 소리 신호 — 화면 검사용 기록(최근 것만)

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
/* 행군 기준 — 펫 버프 토글과 표 · 추정의 가정. 입력칸이 없어 언제든 다시 그린다 */
/* 전체 펫 토글 — 랠리 리더가 모두 켬 / 모두 끔 / 섞임(켠 수 / 리더 수)을 보여 준다.
   누르면 모두 켬이면 모두 끄고, 아니면(모두 끔 · 섞임) 모두 켠다. 새로 놓는 도시는 마지막 전체 설정을 따른다.
   리더마다 따로 바꾸는 것은 명단 · 고른 도시의 🐾 버튼이고, 다음 전체 토글이 그것을 덮어쓴다. */
function svsBasisHtml(){
 var n=0, mx=svsPetMix(SVS), p=mx.state==="on", mixed=mx.state==="mixed";
 for(var r=1;r<=SVS_TBL.off.length;r++)n+=svsRingCells(r).length;
 var lb=mixed?L("펫 버프 섞임 ("+mx.on+"/"+mx.n+" 켬)","Pet buff mixed ("+mx.on+"/"+mx.n+" on)")
   :mx.n?(p?L("펫 버프 모두 켬","Pet buff on for all"):L("펫 버프 모두 끔","Pet buff off for all"))
   :(p?L("펫 버프 켬","Pet buff on"):L("펫 버프 끔","Pet buff off"));
 var tb=mixed?L("모든 행군 보너스 최대 — 펫 켠 리더는 펫 최대(속도 "+SVS_TBL_BUFF.on+"%), 끈 리더는 속도 "+SVS_TBL_BUFF.off+"%",
      "every march bonus maxed — leads with pets on also have maxed pets (speed "+SVS_TBL_BUFF.on+"%), leads with pets off speed "+SVS_TBL_BUFF.off+"%")
   :L("모든 행군 보너스 최대"+(p?" + 펫 최대":"")+" (속도 "+SVS_TBL_BUFF[p?"on":"off"]+"%)","every march bonus maxed"+(p?" plus maxed pets":"")+" (speed "+SVS_TBL_BUFF[p?"on":"off"]+"%)");
 var eb=mixed?L("켠 리더 "+svsBuffNm(true)+" · 끈 리더 "+svsBuffNm(false),"pets on: "+svsBuffNm(true)+" · pets off: "+svsBuffNm(false)):svsBuffNm(p);
 return '<button type="button" class="chip svpet'+(p?" on":mixed?" mix":"")+'" data-act="pets" aria-pressed="'+(mixed?"mixed":p?"true":"false")+'" title="'+
  svsEsc(p?L("누르면 모든 리더의 펫을 끕니다","Turns pets off for every lead"):L("누르면 모든 리더의 펫을 켭니다","Turns pets on for every lead"))+'">🐾 '+lb+"</button>"+
  '<span class="note" data-k="basis">'+L("행군 기준 — 캐슬에 붙은 "+SVS_TBL.off.length+"줄("+n+"칸)은 <b>칸별 표</b>: "+tb+". 그 밖은 <b>추정</b>("+eb+"). 실측을 넣으면 둘 다 덮습니다.",
   "March basis — the "+SVS_TBL.off.length+" rows next to the castle ("+n+" cells) use the <b>cell table</b>: "+tb+". Other cells use the <b>estimate</b> ("+eb+"). An entered value overrides both.")+"</span>"+
  '<span class="note" data-k="petrule">'+L("🐾 전체 버튼은 <b>모든 리더를 한 번에</b> 켜고 끕니다(섞임이면 모두 켬). 리더마다는 명단 · 고른 도시의 🐾 로 따로 바꾸고(<b>*</b> = 따로 정함), 다음 전체 버튼이 그것을 덮어씁니다. 새로 놓는 도시 · 지도 빈 칸의 숫자는 마지막 전체 설정(<b>"+(SVS.pets?"켬":"끔")+"</b>)을 따릅니다.",
   "The 🐾 all button turns pets on or off <b>for every lead at once</b> (mixed → all on). Change one lead with its 🐾 in the roster or the selected city (<b>*</b> = set for that lead); the next all-button press overrides it. New cities and the numbers on empty cells follow the last all setting (<b>"+(SVS.pets?"on":"off")+"</b>).")+"</span>";
}
function svsDrawBasis(){var e=svEl("svBasis"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsBasisHtml();});}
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
 SVS_MSG="";
 set("tabSvs",L("🏰 SvS","🏰 SvS"));
 set("svIntro",L("<b>SvS 캐슬 전투 지도 · 랠리 트래커</b> — 지도에 우리와 상대의 랠리 리더를 놓아 두고, 전투 중에 상대가 랠리를 걸면 그 리더를 누릅니다. <b>집결 5분 + 행군 시간</b>으로 캐슬 도착까지 남은 시간을 세고, 우리 리더마다 <b>카운터가 맞으려면 집결을 언제 시작해야 하는지</b>를 보여 줍니다. 랠리가 이어질 때는 <b>캐슬 도착 순서</b>가 연집 · 카운터 · 역카운터를 도착 순으로 세워, 상대 도착 뒤에 우리 랠리가 없는 자리를 짚어 줍니다.",
   "<b>SvS castle map and rally tracker</b> — place your and the enemy’s rally leads on the map, then tap a lead when the enemy starts a rally. It counts down to castle arrival from <b>5 minutes of gathering plus march time</b>, and shows <b>when each of your leads must start gathering for the counter to land</b>. When rallies stack up, the <b>castle landing order</b> lines up chains, counters and re-counters by landing time and flags an enemy landing with no rally of ours behind it."));
 set("svLbMap",L("지도 — 캐슬과 둘레의 도시 자리","Map — the castle and the city cells around it"));
 set("svZf",L("맞춤","Fit"));
 set("svLbLive",L("랠리 트래커","Rally tracker"));
 set("svAdGo",L("＋ 즉석 상대 랠리","＋ Quick enemy rally"));
 set("svLbMx",L("카운터 가능 표 — 상대가 랠리를 건 뒤 몇 초에 집결해야 하는가","Counter table — how many seconds after the enemy starts we must start"));
 set("svLbRoster",L("도시 명단 · 행군 시간 — 게임에서 본 값을 「실측」에 넣으면 추정을 덮습니다","Cities and march times — a value typed under “Entered” replaces the estimate"));
 set("svLbName",L("전투 이름 (선택)","Battle name (optional)"));
 set("svLbGap",L("카운터 간격 — 상대 도착 몇 초 뒤에 도착시킬지","Counter gap — seconds after the enemy lands"));
 set("svLbStag",L("연집 간격 — 우리 랠리의 도착 목표를 띄우는 간격. 동시 도착과, 같은 상대 랠리를 받는 둘째 카운터부터 적용 (초 · 0 = 같은 순간)",
   "Chain interval — spacing between the landing targets of our rallies. Applies to sync landings and to the second counter onward on one enemy rally (s · 0 = same instant)"));
 set("svLbBuff",L("행군 속도 버프 % — 칸별 표 밖 칸의 추정에만 쓰임(펫을 켜면 +"+SVS_PET_BUFF+"%)","March speed buff % — only for estimates outside the cell table (+"+SVS_PET_BUFF+"% with pets on)"));
 set("svLbClock",L("시계 보정 — 게임 서버 시각 − 이 기기 시각 (±초)","Clock offset — game server time minus this device’s time (±s)"));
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
 var md=svEl("svMode");
 if(md&&md.querySelectorAll)[].forEach.call(md.querySelectorAll("button"),function(b){
  b.innerHTML={edit:L("✏️ 배치","✏️ Layout"),live:L("⚔️ 전투","⚔️ Battle")}[b.dataset.v]||"";});
 set("svLegend",
  '<span class="mstag"><i class="svk us"></i>'+L("우리","Ours")+'</span>'+
  '<span class="mstag"><i class="svk en"></i>'+L("상대","Enemy")+'</span>'+
  '<span class="mstag">★ '+L("랠리 리더","Rally lead")+'</span>'+
  '<span class="mstag"><i class="svk ln"></i>'+L("점선 = 집결 중 · 실선 = 행군 중","dashed = gathering · solid = marching")+'</span>');
}
function svsSetMode(m){
 SVS_MODE=m==="live"?"live":"edit";
 if(SVS_MODE==="live"){SVS_SEL=null;SVS_MOVE=null;}
 var md=svEl("svMode");
 if(md&&md.querySelectorAll)[].forEach.call(md.querySelectorAll("button"),function(b){
  b.classList.toggle("on",b.dataset.v===SVS_MODE);});
 var mp=svEl("svMap"); if(mp)mp.classList.toggle("live",SVS_MODE==="live");
}
/* 입력칸에 상태를 되쓴다 — 불러오기 · 붙여넣기 · 초기화 뒤 */
function svsFillInputs(){
 var put=function(id,v){var e=svEl(id); if(e)e.value=v;};
 put("svName",SVS.name); put("svGap",String(SVS.gap)); put("svStag",String(SVS.stagger)); put("svBuff",String(SVS.buff)); put("svClock",String(SVS.clock));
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

/* ── 명단 ──────────────────────────────────────────────────────────────── */
function svsRosterHtml(){
 if(!SVS.cities.length)return '<p class="note">'+L("아직 놓은 도시가 없습니다. 지도의 빈 칸을 눌러 랠리 리더부터 놓으세요.","No cities yet. Tap an empty cell on the map and start with the rally leads.")+"</p>";
 var ord=SVS.cities.slice().sort(function(p,q){
  return (p.side===q.side?0:p.side==="us"?-1:1)||((q.lead?1:0)-(p.lead?1:0))||(svsMarch(SVS,p)-svsMarch(SVS,q));});
 return '<div class="xscroll"><table class="svtb"><thead><tr><th>'+L("이름","Name")+"</th><th>"+L("🐾 펫","🐾 Pets")+"</th><th>"+L("실측(초)","Entered (s)")+"</th><th>"+L("쓰는 값","In use")+
  "</th><th>"+L("표 · 추정","Table · est.")+"</th><th>"+L("자리 (칸 고르기)","Cell (pick)")+"</th><th></th></tr></thead><tbody>"+
  ord.map(function(c){
   return '<tr><td><span class="tag '+(c.side==="en"?"t-bad":"t-ok")+'">'+svsSideNm(c.side)+"</span> "+
    "<b>"+(c.lead?"★ ":"")+svsEsc(svsNm(c))+"</b>"+(c.tag?' <span class="note">['+svsEsc(c.tag)+"]</span>":"")+"</td>"+
    "<td>"+svsCityPetBtn(c)+"</td>"+
    '<td><input type="number" class="svsec" data-m="'+c.id+'" min="1" max="'+SVS_MARCH_MAX+'" value="'+(c.march!=null?c.march:"")+
     '" placeholder="'+svsAuto(SVS,c.x,c.y,svsCityPets(SVS,c))+'" aria-label="'+svsEsc(L(svsNm(c)+" 행군 시간(초) 실측",svsNm(c)+" entered march time (s)"))+'"></td>'+
    '<td><b data-use="'+c.id+'">'+svsSec(svsMarch(SVS,c))+"</b></td>"+
    '<td data-auto="'+c.id+'">'+svsSec(svsAuto(SVS,c.x,c.y,svsCityPets(SVS,c)))+" "+svsSrcNm(svsAutoSrc(c.x,c.y))+"</td><td>"+
     svsCellSel(c,'data-cell="'+c.id+'"',L(svsNm(c)+" 칸 고르기",svsNm(c)+" cell"))+"</td>"+
    '<td><button type="button" class="chip" data-act="rsel" data-id="'+c.id+'">'+L("지도에서 고르기","Select on map")+"</button></td></tr>";
  }).join("")+"</tbody></table></div>";
}
function svsDrawRoster(){var e=svEl("svRoster"); if(e)svsKeepFocus(e,function(){e.innerHTML=svsRosterHtml();});}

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

/* ── 트래커 ────────────────────────────────────────────────────────────
   구조만 그린다. 숫자는 data-cd 노드에 한 번 채워 두고 그 뒤로는 svsTick 이 고친다. */
function svsCdText(kind,rid,cid,now){
 var r,rows,i;
 if(kind==="clock")return svsGT(now);
 if(kind==="nowl"){var nl=svsCallNowLand(SVS,now);return nl==null?"":svsGT(nl);}
 if(kind==="cc")return svsCcText(svsCallPh(cid,now));
 if(kind==="dep"||kind==="land"){
  r=svsRally(SVS,rid);
  if(!r)return "";
  var t=((kind==="dep"?svsDepart(r):svsLand(r))-now)/SVS_MS;
  return t>0?svsCd(t):kind==="dep"?L("출발함","Departed"):L("도착","Landed");
 }
 if(kind==="cw"||kind==="ci"||kind==="cf"){
  r=svsRally(SVS,rid);
  rows=r?svsCounter(SVS,r,now):[];
 }else rows=svsSyncRows(SVS,now);
 for(i=0;i<rows.length;i++)if(rows[i].id===cid){
  var w=rows[i];
  if(kind==="cw"||kind==="sw")return w.state==="go"?L("지금!","NOW"):w.state==="late"?L("지남","Passed"):svsCd(w.wait);
  if(kind==="cf"){   // 접힌 리더의 칩 — 1초 단위로만 움직인다(칩 여럿이 0.1초마다 깜빡이면 줄이 시끄럽다)
   if(w.state==="busy")return L("랠리 중","in a rally");
   var v=Math.round(w.ifNow);
   return (v<0?"−":"+")+Math.abs(v)+L("초","s");
  }
  return svsSigned(w.ifNow)+L("초","s");
 }
 return "";
}
function svsCdNode(kind,rid,cid,now,cls){
 return '<b'+(cls?' class="'+cls+'"':"")+' data-cd="'+kind+":"+rid+(cid?":"+cid:"")+'">'+svsCdText(kind,rid,cid,now)+"</b>";
}
/* 카운터 · 동시 도착의 한 줄. k = "c"(카운터) | "s"(동시 도착).
   표가 아니라 줄 목록이다 — 좁은 화면에서 표는 옆으로 굴러가서 정작 「집결 시작까지」가 화면 밖으로 나간다. */
function svsPlanRow(k,rid,w,now,ref){
 var wk=k==="c"?"cw":"sw", ik=k==="c"?"ci":"si", open=w.state!=="done"&&w.state!=="busy";
 var sub=L("행군 "+w.march+"초","march "+w.march+"s");
 if(open)sub+=" · "+L("지금 집결하면 ","start now → ")+ref+" "+svsCdNode(ik,rid,w.id,now);
 var mid=open?'<div class="svwhen"><span>'+L("집결 시작까지","Start in")+"</span>"+svsCdNode(wk,rid,w.id,now,"svw")+"</div>"
  :w.state==="done"?'<div class="svwhen"><span>'+ref+'</span><b class="svw">'+svsSigned(w.delta)+L("초","s")+"</b></div>":"";
 var last=w.state==="done"?'<span class="tag t-ok">'+L("집결함","Started")+"</span>"
  :w.state==="busy"?'<span class="tag t-off">'+L("다른 랠리 중","In another rally")+"</span>"
  :'<button type="button" class="chip svdo" data-act="'+(k==="c"?"cdone":"sdone")+'" data-r="'+rid+'" data-id="'+w.id+'">'+L("집결함","Started")+"</button>";
 return '<li class="svrow" data-st="'+w.state+'" data-cs="'+k+":"+rid+":"+w.id+'"><div class="svwho"><b>'+svsEsc(svsNm(w))+"</b><span>"+sub+'</span></div><div class="svact">'+mid+last+"</div></li>";   // 숫자와 버튼은 한 덩어리로 줄을 바꾼다 — 버튼만 혼자 아랫줄로 떨어지지 않게
}
/* 접는 줄 — 이 랠리에 간격을 맞출 길이 없는 리더를 한 줄에 모은다(svsCounter 의 fold).
   줄마다 한 칸씩 차지하면 카드 여섯 장에 「다른 랠리 중」만 스물 몇 줄이 깔려서, 정작 눌러야 할 줄이 묻힌다.
   칩을 누르면 그 리더가 지금 집결한 것으로 적는다(늦게라도 보낼 때). 랠리 중인 리더의 칩은 잠겨 있고,
   그 랠리가 도착하면 열린다 — 위의 리더 버튼(data-bz)이 열릴 때 트래커를 다시 그리므로 여기서 따로 할 일은 없다.
   집결한 리더는 그 자리에서 ✓ 표시(버튼이 아니다)로 바뀐다 — 이어 누른 손가락이 닿아도 아무 일도 없다. */
function svsFoldHtml(rid,rows,now,all){
 var n=rows.length;
 if(!n)return "";
 return '<li class="svfold"><span class="svfl">'+
  (!all?L("그 밖 <b>"+n+"명</b>","<b>"+n+" more</b>")
   :n>1?L("우리 리더 <b>"+n+"명 모두</b>","<b>All "+n+"</b> of our leads"):L("우리 리더 <b>1명</b>","Our <b>one</b> lead"))+
  L(" — 간격을 못 맞춥니다. 이름을 누르면 지금 집결한 것으로 적습니다(숫자 = 그때 상대 도착 몇 초 뒤에 도착하는가 · 「랠리 중」 = 그 랠리가 도착할 때까지 잠김).",
    " — cannot make the gap. Tap a name to record a start now (number = how many seconds after the enemy lands it would land · “in a rally” = locked until that rally lands).")+"</span>"+
  rows.map(function(w){
   if(w.state==="done")return '<span class="chip svlate ok" data-fd="'+w.id+'">✓ '+svsEsc(svsNm(w))+" <b>"+svsSigned(w.delta)+L("초","s")+"</b></span>";
   return '<button type="button" class="chip svlate" data-act="cdone" data-r="'+rid+'" data-id="'+w.id+'"'+
    (w.state==="busy"?" disabled":"")+">"+svsEsc(svsNm(w))+" "+svsCdNode("cf",rid,w.id,now)+"</button>";}).join("")+"</li>";
}
/* 랠리 카드의 연쇄 표시 — 도착 순서에서 이 랠리가 어디에 서 있는가(svsChain 의 한 칸).
   상대 카드: 연집 몇 번째 · 역카운터인가 · 이 도착을 받는 우리 랠리가 있는가(없으면 빨간 표시 — 받을 랠리를 열어야 하는 자리다)
   우리 카드: 연집 몇 번째 · 카운터인가 · 이 도착을 받는 상대 랠리(역카운터)가 들어와 있는가
   랠리를 걸거나 · 취소하거나 · 보정한 순간과, 랠리가 기록으로 내려가는 순간에만 바뀐다(틱은 건드리지 않는다). */
function svsLinkHtml(x){
 if(!x)return "";
 var en=x.side==="en", t=[], tag=function(cls,k,s){t.push('<span class="tag '+cls+'" data-k="'+k+'">'+s+"</span>");};
 var nm=function(q){return svsEsc(svsRallyNm(q));}, sec=function(v){return svsSigned(v)+L("초","s");};
 if(x.of>1)tag("t-off","wave",L("연집 "+x.pos+"/"+x.of,"chain "+x.pos+"/"+x.of));
 if(x.role==="recounter")tag("t-off","role",L("역카운터 · 우리 도착 "+sec(x.since),"re-counter · "+sec(x.since)+" after ours"));
 if(x.role==="counter")tag("t-off","role",L("카운터 · 상대 도착 "+sec(x.since),"counter · "+sec(x.since)+" after theirs"));
 if(en)x.next?tag("t-ok","cover",L("받는 우리 랠리 · "+nm(x.next)+" "+sec(x.nextGap),"covered · "+nm(x.next)+" "+sec(x.nextGap)))
  :tag("t-bad","nocover",L("받는 우리 랠리 없음","no rally of ours behind it"));
 else if(x.next)tag("t-bad","hit",L("역카운터 들어옴 · "+nm(x.next)+" "+sec(x.nextGap),"re-countered · "+nm(x.next)+" "+sec(x.nextGap)));
 return t.length?'<div class="svlk">'+t.join("")+"</div>":"";
}
function svsRallyCard(r,now,x){
 var ph=svsPhase(r,now), en=r.side==="en";
 var h='<div class="svr '+r.side+'" data-ph="'+r.id+'" data-phase="'+ph+'"><header><b>'+(en?"🔴 ":"🔵 ")+svsEsc(svsRallyNm(r))+"</b>"+
  (r.tag?'<span class="tag t-off">'+svsEsc(r.tag)+"</span>":"")+
  '<span class="tag '+(en?"t-bad":"t-ok")+'">'+svsSideNm(r.side)+"</span>"+
  '<span class="note" data-pl="'+r.id+'">'+svsPhaseNm(ph)+"</span>"+
  '<button type="button" class="chip" data-act="cancel" data-r="'+r.id+'">'+L("✕ 취소","✕ Cancel")+"</button></header>"+
  svsLinkHtml(x)+
  '<div class="svnum"><div><span>'+L("출발까지 (집결)","Departs in (gathering)")+"</span>"+svsCdNode("dep",r.id,"",now)+"</div>"+
  "<div><span>"+L("캐슬 도착까지","Reaches the castle in")+"</span>"+svsCdNode("land",r.id,"",now)+"</div>"+
  "<div><span>"+L("도착 시각 (UTC)","Lands at (UTC)")+'</span><b class="sm">'+svsGT(svsLand(r))+"</b></div>";
 var d=svsDelta(r);
 if(d!=null)h+="<div><span>"+(r.vsLand!=null?L("상대 도착 대비","vs enemy landing"):L("목표 도착 대비","vs target landing"))+
  '</span><b class="sm">'+svsSigned(d)+L("초","s")+"</b></div>";
 h+="</div>"+
  '<div class="svadj"><span>'+L("시작 보정","Start")+"</span>"+
  [-5,-1,1,5].map(function(v){return '<button type="button" class="chip" data-act="t0" data-r="'+r.id+'" data-v="'+v+'">'+(v>0?"+":"−")+Math.abs(v)+"</button>";}).join("")+
  '<span class="svgap"></span><span>'+L("행군 보정","March")+"</span>"+
  '<button type="button" class="chip" data-act="mm" data-r="'+r.id+'" data-v="-1">−1</button><b>'+svsSec(r.march)+
  '</b><button type="button" class="chip" data-act="mm" data-r="'+r.id+'" data-v="1">+1</button>'+
  '<span class="note">'+L("늦게 눌렀으면 시작을 −로","tapped late → move Start back")+" · "+
   (r.city&&svsCity(SVS,r.city)?L("행군 보정은 이 리더의 다음 랠리에도 남습니다","a March fix stays for this lead’s next rally")
    :L("행군 보정은 이 랠리에만 적용됩니다(지도에 없는 리더)","a March fix applies to this rally only (lead not on the map)"))+"</span></div>";
 if(en){
  var rows=svsCounter(SVS,r,now), open=rows.filter(function(w){return !w.fold;}), rest=rows.filter(function(w){return w.fold;});
  // 이 랠리를 겨눈 우리 랠리가 이미 있으면, 남은 줄은 다음 자리(간격 + 연집 간격 × 이미 건 수)를 겨눈다 — 연집 간격이 0 이면 같은 순간이라 문구가 그대로다.
  // 「연집 N번째」라고 적지 않는다: 자리는 상대 도착 기준이라, 앞 카운터를 늦게 눌렀으면 이 자리의 랠리가 먼저 도착할 수 있다(독립 검증 F1)
  var aimed=svsAimed(SVS,r), nth=aimed&&SVS.stagger?aimed+1:0, off=svsAimOff(SVS,r);
  h+='<p class="jlab">'+L("카운터","Counter")+(nth?" · "+L(nth+"번째 자리","slot #"+nth):"")+
   " <span>"+L("상대 도착 "+off+"초 뒤에 우리 랠리가 도착하려면","for our rally to land "+off+"s after theirs")+
   (nth?L(" (간격 "+SVS.gap+"초 + 연집 간격 "+SVS.stagger+"초 × "+aimed+")"," (gap "+SVS.gap+"s + chain interval "+SVS.stagger+"s × "+aimed+")"):"")+"</span></p>";
  h+=svsCounterCallHtml(r,now);
  h+=rows.length
   ?'<ul class="svplan">'+open.map(function(w){return svsPlanRow("c",r.id,w,now,L("상대 도착","enemy landing"));}).join("")+
     svsFoldHtml(r.id,rest,now,!open.length)+"</ul>"
   :'<p class="note">'+(svsLeads(SVS,"us").length
     ?L("수성 중으로 표시한 리더를 빼면 받을 우리 랠리 리더가 없습니다.","Apart from the lead marked as garrison, no rally lead of ours can take this.")
     :L("지도에 우리 랠리 리더가 없습니다. 「배치」에서 놓으면 여기에 집결 시각이 나옵니다.","No rally lead of ours is on the map. Place one in Layout and its start time appears here."))+"</p>";
 }
 return h+"</div>";
}
function svsPhaseNm(ph){return {gather:L("집결 중","Gathering"),march:L("행군 중","Marching"),landed:L("도착함","Landed")}[ph];}
function svsTrigRow(side,now){
 var ls=svsLeads(SVS,side);
 if(!ls.length)return '<p class="note">'+(side==="en"
  ?L("지도에 상대 랠리 리더가 없습니다. 「배치」에서 놓거나 아래 즉석 랠리를 쓰세요.","No enemy rally lead on the map. Place one in Layout, or use the quick rally below.")
  :L("지도에 우리 랠리 리더가 없습니다.","No rally lead of ours on the map."))+"</p>";
 return '<div class="svtrig">'+ls.map(function(c){
  var busy=svsBusy(SVS,c.id,now);
  // 수성 중인 리더의 버튼은 잠겨 있고 data-bz 가 없다 — 틱이 "랠리가 끝났으니 열어라" 로 읽지 않게(표시는 손으로만 푼다)
  if(SVS.hold===c.id)return '<button type="button" class="svgo '+side+'" data-act="trig" data-id="'+c.id+'" disabled>🛡 '+svsEsc(svsNm(c))+"<i>"+L("수성 중","garrison")+"</i></button>";
  return '<button type="button" class="svgo '+side+'" data-act="trig" data-id="'+c.id+'" data-bz="'+c.id+'"'+(busy?" disabled":"")+">"+
   (side==="en"?"🔴 ":"🔵 ")+svsEsc(svsNm(c))+"<i>"+svsSec(svsMarch(SVS,c))+(c.march!=null?"":" "+svsSrcNm(svsAutoSrc(c.x,c.y))+(svsCityPets(SVS,c)?" 🐾":""))+"</i></button>";}).join("")+"</div>";
}
/* 수성 중인 우리 리더 — 한 명만 고른다(다시 누르면 푼다). 그 리더는 랠리를 열지 않는 것으로 보고 후보에서 뺀다.
   성이 넘어가도 저절로 바뀌지 않는다 — 누가 성에 들어가 있는지는 콜하는 사람만 안다. */
function svsHoldHtml(){
 var ls=svsLeads(SVS,"us");
 if(!ls.length)return "";
 return '<div class="svhold"><span>'+L("🛡 수성 중인 우리 리더","🛡 Our garrison lead")+"</span>"+ls.map(function(c){
   var on=SVS.hold===c.id;
   return '<button type="button" class="chip svhd'+(on?" on":"")+'" data-act="hold" data-id="'+c.id+'" aria-pressed="'+on+'">'+(on?"🛡 ":"")+svsEsc(svsNm(c))+"</button>";}).join("")+
  '<span class="note">'+L("표시한 리더는 랠리를 열지 않는 것으로 보고 카운터 줄 · 동시 도착(진행 중이면 그 줄도) · 카운터 가능 표에서 뺍니다. 이미 「집결함」인 카운터 줄과 진행 중인 랠리는 그대로 둡니다. 다시 누르면 풉니다.",
    "A marked lead is treated as not starting rallies and is left out of the counter rows, the sync landing (its row too, if one is running) and the counter table. Counter rows already marked Started and rallies in progress stay. Tap again to clear.")+"</span></div>";
}
/* 캐슬 도착 순서 — 랠리가 둘 이상일 때 도착이 이른 순으로 한 줄씩. 연집 · 카운터 · 역카운터는 이 순서로 붙인 이름이다(svsChain).
   남은 시간은 틱이 고치고(data-cd), 나머지 글자는 랠리가 바뀔 때만 다시 그린다.
   맨 뒤 도착이 상대면 그 뒤를 받는 우리 랠리가 없다는 뜻이다 — 이 전략에서 가장 먼저 봐야 하는 자리라 따로 적는다. */
function svsOrdNum(v){return (Math.round(v*10)/10).toFixed(1);}
function svsOrderHtml(ch,now){
 if(ch.items.length<2)return "";
 var nm=function(q){return "<b>"+svsEsc(svsRallyNm(q))+"</b>";};
 var h='<p class="jlab">'+L("⏱ 캐슬 도착 순서","⏱ Castle landing order")+" <span>"+
  L("이른 순 · +N초 = 바로 앞 도착과의 차이","earliest first · +Ns = gap from the landing just before")+'</span></p><ol class="svord">';
 ch.items.forEach(function(x){
  var r=svsRally(SVS,x.id), bits=[];
  if(x.since!=null)bits.push("<b>"+svsSigned(x.since)+L("초","s")+"</b>");
  if(x.role==="counter")bits.push(L("카운터","counter"));
  if(x.role==="recounter")bits.push(L("역카운터","re-counter"));
  if(x.of>1)bits.push(L("연집 "+x.pos+"/"+x.of,"chain "+x.pos+"/"+x.of));
  h+='<li class="svo '+x.side+'" data-od="'+x.id+'" data-phase="'+(r?svsPhase(r,now):"landed")+'">'+svsCdNode("land",x.id,"",now,"svot")+
   '<span class="svon">'+(x.side==="en"?"🔴 ":"🔵 ")+nm(x)+'</span><span class="svoi">'+bits.join(" · ")+"</span></li>";
 });
 h+="</ol>";
 if(ch.bare){
  var n=ch.bare.items.length, who=ch.bare.items.map(nm).join(" · ");
  h+='<p class="note svtail" data-k="tail">⚠️ '+(n>1
   ?L("맨 뒤 도착 <b>"+n+"건</b>이 상대("+who+")입니다 — 그 뒤에 도착하는 우리 랠리가 없습니다.","The last <b>"+n+"</b> landings are the enemy’s ("+who+") — no rally of ours lands after them.")
   :L("맨 뒤 도착이 상대("+who+")입니다 — 그 뒤에 도착하는 우리 랠리가 없습니다.","The last landing is the enemy’s ("+who+") — no rally of ours lands after it."))+"</p>";
 }
 if(ch.covered)h+='<p class="cap" data-k="gaps">'+L("상대 도착 뒤 우리 랠리가 도착하기까지 — 합계 <b>"+svsOrdNum(ch.sumLast)+"초</b>","From an enemy landing to our next landing — <b>"+svsOrdNum(ch.sumLast)+"s</b> in total")+
  (ch.multi?L(" (연집은 마지막 도착부터 센 값 · 첫 도착부터 세면 <b>"+svsOrdNum(ch.sumFirst)+"초</b>)"," (counted from the last landing of a chain · <b>"+svsOrdNum(ch.sumFirst)+"s</b> from its first)"):"")+
  (ch.bare?L(" · 맨 뒤 상대 도착은 받는 랠리가 없어 뺐습니다."," · the trailing enemy landings have no cover and are not counted."):".")+"</p>";
 return h+'<p class="cap" data-k="terms">'+L("<b>연집</b> = 같은 편 도착이 사이에 반대편 도착 없이 이어지는 묶음 · <b>카운터</b> = 상대 도착 바로 다음의 우리 도착 · <b>역카운터</b> = 우리 도착 바로 다음의 상대 도착. 도착 시각만 본 순서입니다 — 어느 랠리가 이기는지는 계산하지 않습니다.",
   "<b>chain</b> = landings of one side with none of the other side in between · <b>counter</b> = our landing right after an enemy one · <b>re-counter</b> = an enemy landing right after ours. This is landing times only — it does not work out which rally wins.")+"</p>";
}
/* 카운터 콜 — 상대 카드에서 고른 리더로 콜을 건다. 첫 도착 = 상대 도착 + 다음 카운터 자리(간격 + 연집 간격 × 이미 건 카운터 수).
   누가 SVS_MIN_OPEN 초 안에 열어야 하면 막고, 그 카드 안에 가장 이른 시각을 제안한다. */
function svsCounterCallHtml(r,now){
 var plan=svsSyncPlan(SVS,SVS.pick,SVS.stagger), m=SVS_CALLMSG&&SVS_CALLMSG.r===r.id?SVS_CALLMSG.html:"";
 if(SVS.sync||!plan.length)return m;
 return '<div class="gio svccall"><button type="button" class="chip svadd" data-act="ccall" data-r="'+r.id+'">'+
  L("📣 고른 리더 "+plan.length+"명으로 카운터 콜","📣 Counter call with the "+plan.length+" picked")+"</button>"+
  '<span class="note">'+L("첫 도착 = 상대 도착 +"+svsAimOff(SVS,r)+"초 · 착탄 순서는 아래 「동시 도착 · 랠리 콜」의 순서","first landing = enemy landing +"+svsAimOff(SVS,r)+"s · landing order as set under “Sync landing · rally call” below")+"</span></div>"+m;
}
function svsKindNm(k){
 return {now:L("지금 콜","Now call"),at:L("시각 지정 콜","Timed call"),counter:L("카운터 콜","Counter call")}[k]||L("동시 도착","Sync landing");
}
function svsCallPhNm(ph){
 return {wait:L("대기 · 집결 시작까지","Wait · opens in"),soon:L("곧 · 집결 시작까지","Soon · opens in"),ready:L("준비 · 집결 시작까지","Ready · opens in"),
  open:L("지금 집결을 여세요","Open your rally now"),fill:L("집결 중 · 출발까지","Filling · departs in"),
  march:L("행군 중 · 도착까지","Marching · lands in"),landed:L("도착","Landed")}[ph]||"";
}
/* 리더 하나의 지금 단계 — 콜의 줄과 그 리더가 실제로 연 랠리로 낸다 */
function svsCallPh(id,now){
 var rows=svsSyncRows(SVS,now);
 for(var i=0;i<rows.length;i++)if(rows[i].id===id)return svsCallPhase(rows[i],rows[i].done?svsRally(SVS,rows[i].done):null,now);
 return {ph:"landed",t:0};
}
/* 남은 시간은 올림한다 — 0:00 이 되는 순간이 집결을 여는 순간이다 */
function svsCcText(p){return p.ph==="landed"?L("도착","Landed"):p.ph==="open"?L("지금!","NOW"):svsMs(p.t);}
/* 진행 중인 콜의 리더 카운트다운 — 착탄 순서대로 리더마다 한 칸. 단계와 숫자는 틱이 고친다(data-cp · data-cpl · data-cd) */
function svsCallBoard(run,rows,now){
 var h='<div class="svcall"><div class="svchd"><b>📣 '+svsKindNm(run.kind)+"</b><span>"+L("게임 시각","Game time")+" "+svsCdNode("clock","","",now,"svclk")+" UTC"+
  (SVS.clock?" · "+L("시계 보정 ","clock offset ")+svsSigned(SVS.clock)+L("초","s"):"")+"</span>"+
  '<button type="button" class="chip svmute" data-act="mute" aria-pressed="'+(!SVS_MUTE)+'">'+(SVS_MUTE?L("🔇 소리 끔","🔇 Sound off"):L("🔊 소리 켬","🔊 Sound on"))+"</button></div>";
 if(run.kind==="counter"){
  var en=run.vs?svsRally(SVS,run.vs):null;
  h+='<p class="note" data-k="vs">'+(en?L("받는 상대 랠리 <b>"+svsEsc(svsRallyNm(en))+"</b> · 도착 "+svsGT(svsLand(en))+" UTC","Countering <b>"+svsEsc(svsRallyNm(en))+"</b> · lands "+svsGT(svsLand(en))+" UTC")
   :L("받는 상대 랠리는 기록으로 내려갔습니다.","The enemy rally being countered has moved to the log."))+"</p>";
 }
 h+='<div class="svccs">'+rows.map(function(w,i){
  var r=w.done?svsRally(SVS,w.done):null, p=svsCallPhase(w,r,now);
  return '<div class="svcc" data-cc="'+w.id+'" data-cp="'+p.ph+'"><div class="svcct"><span class="svcci">'+(i+1)+"</span><b>"+svsEsc(svsNm(w))+"</b></div>"+
   '<span class="svcpl" data-cpl="'+w.id+'">'+svsCallPhNm(p.ph)+"</span>"+
   '<b class="svccd" data-cd="cc::'+w.id+'">'+svsCcText(p)+"</b>"+
   '<span class="svccx">'+L("집결 ","open ")+"<b>"+svsGT(w.start)+"</b> · "+L("행군 ","march ")+w.march+L("초","s")+(w.pets?" 🐾":"")+" · "+L("도착 ","lands ")+svsGT(w.goal)+"</span>"+
   (w.state==="done"?'<span class="tag t-ok">'+L("열었음 ✓","Opened ✓")+"</span>"
    :'<button type="button" class="chip svdo" data-act="sdone" data-id="'+w.id+'"'+(w.state==="busy"?" disabled":"")+">"+
     (w.state==="busy"?L("다른 랠리 중","In another rally"):L("열었음","Opened"))+"</button>")+"</div>";}).join("")+"</div>";
 return h+'<p class="cap">'+L("숫자는 남은 시간을 <b>올림</b>한 값입니다 — <b>0:00 이 되는 순간 집결을 엽니다.</b> 연 리더는 「열었음」을 누르세요(누르지 않으면 "+SVS_OPEN_GRACE+"초 동안 깜빡입니다). 소리: 30초 전 · 10초 전 · 5~1초 틱 · 0초 · 도착.",
   "Times are rounded <b>up</b> — <b>open the rally the moment it reads 0:00.</b> Tap “Opened” once a lead has opened (otherwise it blinks for "+SVS_OPEN_GRACE+"s). Sounds: 30s · 10s · a tick each second from 5 to 1 · 0 · landing.")+"</p></div>";
}
/* 채팅에 붙여 넣을 문장 — 착탄 순서 · 리더마다 집결 시각 · 행군. 시각은 게임 시각(UTC) */
function svsChatText(now){
 var run=SVS.sync; if(!run)return "";
 var rows=svsSyncRows(SVS,now);
 return ["📣 "+svsKindNm(run.kind)+" — "+L("첫 도착 ","first landing ")+svsGT(run.land)+" UTC"+(run.stagger?" · "+L("간격 "+run.stagger+"초","gap "+run.stagger+"s"):"")]
  .concat(rows.map(function(w,i){
   return (i+1)+". "+(svsNm(w))+(w.tag?" ["+w.tag+"]":"")+(w.pets?" 🐾":"")+" — "+L("집결 ","open ")+svsGT(w.start)+" · "+L("행군 "+w.march+"초","march "+w.march+"s")+" → "+L("도착 ","land ")+svsGT(w.goal);}))
  .concat([L("(게임 시각 UTC · 집결 "+(SVS_GATHER/60)+"분"+(rows.some(function(w){return w.pets;})?" · 🐾 = 펫 버프 켬":"")+")",
    "(game time UTC · "+(SVS_GATHER/60)+" min gather"+(rows.some(function(w){return w.pets;})?" · 🐾 = pet buff on":"")+")")]).join("\n");
}
function svsSyncHtml(now){
 var us=svsCallable(SVS), run=SVS.sync, stg=run?run.stagger:SVS.stagger;   // 진행 중이면 그때 박은 간격을 읽는다 · 수성 중인 리더는 후보가 아니다
 var h='<p class="jlab">'+L("🎯 동시 도착 · 랠리 콜","🎯 Sync landing · rally call")+" <span>"+
  L("고른 우리 리더가 "+(stg?stg+"초 간격으로":"같은 순간에")+" 도착하도록 집결 순서를 계산","works out the gathering order so the picked leads land "+(stg?stg+"s apart":"at the same instant"))+"</span></p>";
 if(run){   // 진행 중인 것이 먼저다 — 리더가 줄어도 남은 줄과 [끝내기] 는 보여야 한다
  var rows=svsSyncRows(SVS,now);
  return h+svsCallBoard(run,rows,now)+'<ul class="svplan">'+rows.map(function(w){return svsPlanRow("s","",w,now,L("목표","target"));}).join("")+"</ul>"+
   '<p class="cap">'+L("첫 도착 목표 "+svsGT(run.land)+" UTC — 행군을 보정하면 목표는 그대로이고 집결 시각이 다시 계산됩니다.",
     "First landing target "+svsGT(run.land)+" UTC — fixing a march keeps the target and recomputes the start times.")+
   (SVS.stagger!==run.stagger?" "+L("설정의 연집 간격("+SVS.stagger+"초)은 다음 동시 도착부터 적용됩니다 — 지금 것은 "+run.stagger+"초 그대로입니다.",
     "The chain interval in Settings ("+SVS.stagger+"s) applies from the next sync landing — this one keeps "+run.stagger+"s."):"")+"</p>"+
   '<div class="svadj svcn"><span>'+L("콜 전체 밀기","Shift the whole call")+"</span>"+
   [-5,-1,1,5].map(function(v){return '<button type="button" class="chip" data-act="cnudge" data-v="'+v+'">'+(v>0?"+":"−")+Math.abs(v)+L("초","s")+"</button>";}).join("")+
   '<span class="note">'+L("모든 리더의 목표 도착이 같이 움직입니다. 이미 연 리더의 랠리는 그대로라 「목표 대비」 차이만 바뀝니다.","Every lead’s target landing moves together. Rallies already opened stay put, so only their difference from the target changes.")+"</span></div>"+
   '<div class="gio"><button type="button" class="chip" data-act="chat">'+L("💬 채팅용 복사","💬 Copy for chat")+"</button>"+
   '<button type="button" class="chip" data-act="syncend">'+L("동시 도착 끝내기","End sync landing")+"</button>"+
   (SVS_CHAT?'<span class="note" data-k="chatmsg">'+L("복사했습니다 — 아래 글자를 그대로 붙여 넣어도 됩니다.","Copied — you can also paste the text below as is.")+"</span>":"")+"</div>"+
   (SVS_CHAT?'<textarea class="svchat" readonly rows="'+(SVS_CHAT.split("\n").length)+'" aria-label="'+svsEsc(L("채팅용 문장","Text for chat"))+'">'+svsEsc(SVS_CHAT)+"</textarea>":"");
 }
 if(us.length<2)return h+'<p class="note">'+L("우리 랠리 리더가 둘 이상 있어야 합니다.","Needs at least two rally leads of ours.")+
  (SVS.hold?" "+L("(수성 중으로 표시한 리더는 세지 않습니다)","(the lead marked as garrison does not count)"):"")+"</p>";
 h+='<div class="svtrig">'+us.map(function(c){
  var on=SVS.pick.indexOf(c.id)>=0;
  return '<button type="button" class="chip svpk'+(on?" on":"")+'" data-act="pick" data-id="'+c.id+'" aria-pressed="'+on+'">'+
   (on?"✓ ":"")+svsEsc(svsNm(c))+" · "+svsSec(svsMarch(SVS,c))+(svsCityPets(SVS,c)?" 🐾":"")+"</button>";}).join("")+"</div>";
 var plan=svsSyncPlan(SVS,SVS.pick,SVS.stagger);
 if(!plan.length)return h+'<p class="note">'+L("같이 도착시킬 리더를 둘 이상 고르세요.","Pick two or more leads to land together.")+
  " "+L("(랠리 콜은 한 명부터 됩니다.)","(A rally call works from one lead.)")+"</p>";
 var busy=plan.some(function(p){return svsBusy(SVS,p.id,now);});
 var first=svsSyncFirst(plan), last=plan.length-1;
 h+='<p class="note svord2">'+(SVS.order==="manual"
   ?L("착탄 순서: <b>직접 정한 순서</b>","Landing order: <b>set by hand</b>")+' <button type="button" class="chip" data-act="pauto">'+L("행군 순으로 되돌리기","Back to march order")+"</button>"
   :L("착탄 순서: <b>행군이 긴 리더 먼저</b>(기본) — ↑ ↓ 로 바꿀 수 있습니다. 집결을 여는 순서는 식이 정합니다.","Landing order: <b>longest march first</b> (default) — change it with ↑ ↓. The opening order follows from the formula."))+"</p>";
 h+='<ul class="svplan">'+plan.map(function(p,j){
   return '<li class="svrow" data-po="'+p.id+'"><div class="svwho"><b>'+(j+1)+". "+svsEsc(svsNm(p))+"</b><span>"+L("행군 "+p.march+"초","march "+p.march+"s")+" · "+
    (p.landOff?L("첫 도착 +"+p.landOff+"초에 도착","lands "+p.landOff+"s after the first"):SVS.stagger?L("가장 먼저 도착","lands first"):L("같이 도착","lands together"))+"</span></div>"+
    '<div class="svact"><div class="svwhen"><span>'+L("집결 시작","Start gathering")+'</span><b class="svw">'+(p.off===0&&p.id===first.id?L("먼저","first"):L("+"+p.off+"초","+"+p.off+"s"))+"</b></div>"+
    '<span class="svmv"><button type="button" class="chip" data-act="pup" data-id="'+p.id+'"'+(j?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(p)+" 먼저 도착",svsNm(p)+" land earlier"))+'">↑</button>'+
    '<button type="button" class="chip" data-act="pdn" data-id="'+p.id+'"'+(j<last?"":" disabled")+' aria-label="'+svsEsc(L(svsNm(p)+" 나중에 도착",svsNm(p)+" land later"))+'">↓</button></span></div></li>';}).join("")+"</ul>"+
  '<p class="cap">'+L("「+N초」는 가장 먼저 여는 리더가 집결을 시작한 순간부터 센 시간입니다.","“+Ns” counts from the moment the first lead to open starts gathering.")+"</p>";
 // 랠리 콜 — 지금(준비 시간 뒤) · 시각 지정. 카운터 콜은 상대 랠리 카드에 있다
 h+='<div class="svcallbox"><p class="jlab">'+L("📣 랠리 콜","📣 Rally call")+" <span>"+L("리더마다 집결을 여는 시각을 정해 두고 카운트다운합니다 · 시각은 게임 시각(UTC)","sets each lead’s opening time and counts down · times are game time (UTC)")+"</span></p>"+
  '<div class="svfrow"><label class="svchk" for="svLeadIn">'+L("준비 시간(초)","Lead-in (s)")+'</label><input type="number" id="svLeadIn" class="svsec" data-act="leadin" min="'+SVS_MIN_OPEN+'" max="'+SVS_LEADIN_MAX+'" value="'+SVS.leadIn+'">'+
  '<button type="button" class="chip svadd" data-act="callnow">'+L("⏱ 지금 콜","⏱ Call now")+"</button>"+
  '<span class="note">'+L("첫 도착 ","first landing ")+svsCdNode("nowl","","",now)+" UTC</span></div>"+
  '<div class="svfrow"><label class="svchk" for="svAt">'+L("첫 도착 시각","First landing at")+'</label><input type="text" id="svAt" class="svsec" data-act="attxt" inputmode="numeric" placeholder="HH:MM:SS" value="'+svsEsc(SVS_AT)+'">'+
  '<button type="button" class="chip svadd" data-act="callat">'+L("🕐 이 시각에 콜","🕐 Call for this time")+"</button></div>"+
  (SVS_CALLMSG&&!SVS_CALLMSG.r?SVS_CALLMSG.html:"")+"</div>";
 if(plan.length<2)return h+'<p class="note">'+L("「▶ 지금 시작」 동시 도착은 리더를 둘 이상 고르면 나옵니다.","The “▶ start now” sync landing appears once two or more leads are picked.")+"</p>";
 return h+'<div class="gio"><button type="button" class="chip svadd" data-act="syncgo"'+(busy?" disabled":"")+">"+
  L("▶ "+svsEsc(svsNm(first))+" 집결을 지금 시작","▶ Start "+svsEsc(svsNm(first))+"’s rally now")+"</button>"+
  (busy?'<span class="note">'+L("고른 리더 중 랠리 중인 리더가 있습니다.","One of the picked leads is already in a rally.")+"</span>":"")+"</div>";
}
/* 콜이 막혔을 때의 안내 — 누가 몇 초 안에 열어야 했는지 · 가장 이른 첫 도착 · 그 시각으로 거는 버튼 */
function svsBlockedHtml(rid,now,land0){
 var plan=svsSyncPlan(SVS,SVS.pick,SVS.stagger), ms=plan.map(function(p){return p.march;});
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
    (g.delta!=null?(g.kind==="counter"?L("카운터 · 상대 도착 ","counter · enemy landing "):L("동시 도착 · 목표 ","sync · target "))+svsSigned(g.delta)+L("초","s"):"")+"</td></tr>";
  }).join("")+"</tbody></table></div></details>";
}
function svsLiveHtml(now){
 var en=SVS.rallies.filter(function(r){return r.side==="en";}), us=SVS.rallies.filter(function(r){return r.side==="us";});
 var byLand=function(p,q){return svsLand(p)-svsLand(q);};
 var ch=svsChain(SVS);
 var h='<p class="jlab">'+L("상대 랠리 리더","Enemy rally leads")+" <span>"+L("랠리를 걸면 누르세요 — 집결 5:00 이 지금 시작된 것으로 셉니다","tap when they start a rally — the 5:00 gather counts from now")+"</span></p>"+
  svsTrigRow("en",now)+
  '<p class="jlab">'+L("우리 랠리 리더","Our rally leads")+" <span>"+L("우리 랠리의 도착 시각을 볼 때","to track when our own rally lands")+"</span></p>"+
  svsTrigRow("us",now)+svsHoldHtml()+svsOrderHtml(ch,now);
 h+='<div id="svCards">'+
  (SVS.rallies.length?en.sort(byLand).concat(us.sort(byLand)).map(function(r){return svsRallyCard(r,now,ch.by[r.id]);}).join("")
   :'<p class="note">'+L("진행 중인 랠리가 없습니다.","No rally in progress.")+"</p>")+"</div>";
 h+=svsSyncHtml(now)+svsLogHtml();
 if(SVS.rallies.length||SVS.log.length)
  h+='<div class="gio"><button type="button" class="chip" data-act="wipe">'+
   (svsIsArmed("wipe")?L("한 번 더 누르면 지웁니다","Tap again to clear"):L("🧹 랠리 · 기록 비우기","🧹 Clear rallies and log"))+"</button></div>";
 return h;
}
function svsDrawLive(){
 var e=svEl("svLive"); if(!e)return;
 var lg=e.querySelector?e.querySelector("#svLog"):null, open=!!(lg&&lg.open);
 svsKeepFocus(e,function(){e.innerHTML=svsLiveHtml(svsNow());});
 if(open&&e.querySelector){var l2=e.querySelector("#svLog"); if(l2)l2.open=true;}
}
function svsCaveatHtml(){
 return '<div class="callout co-tip"><h3>'+L("📋 계산 방식과 한계","📋 How it is calculated, and its limits")+"</h3>"+
  "<p>"+L("<b>도착 = 집결 시작 + 집결 "+(SVS_GATHER/60)+"분 + 행군 시간.</b> 카운터의 집결 시각은 「상대 도착 + 간격 − 우리 행군 − 집결 "+(SVS_GATHER/60)+"분」입니다. 양쪽 집결이 같은 "+(SVS_GATHER/60)+"분이라, 결국 <b>상대가 랠리를 건 뒤 (상대 행군 − 우리 행군 + 간격)초</b>에 집결을 시작하면 됩니다. 이 값이 음수면 상대와 동시에 걸어도 그만큼 늦습니다.",
    "<b>Landing = gather start + "+(SVS_GATHER/60)+" min gather + march time.</b> A counter’s start time is “enemy landing + gap − our march − "+(SVS_GATHER/60)+" min gather”. Both gathers are the same "+(SVS_GATHER/60)+" minutes, so it comes down to starting <b>(enemy march − our march + gap) seconds after the enemy starts</b>. If that is negative, you land that much late even if you start at the same instant.")+"</p><ul>"+
  SVS_CAVEATS.map(function(w){return "<li>"+w+"</li>";}).join("")+"</ul></div>";
}

/* 전부 다시 그린다 — 탭을 열 때 · 언어를 바꿀 때 · 붙여넣기/초기화 뒤 */
function svsDraw(){
 SVS_DIRTY=false;
 svsDrawBasis(); svsDrawMap(); svsDrawSel(); svsDrawLive(); svsDrawMx(); svsDrawRoster();
 var o=svEl("svOut"); if(o)o.innerHTML=svsCaveatHtml();
}
/* 시간이 흘러서 바뀐 것(도착한 랠리가 기록으로 내려감 · 리더가 다시 비었음)은 지도와 트래커에만 비친다.
   선택 패널과 명단은 건드리지 않는다 — 거기에는 타이핑 중인 입력칸이 있다. */
function svsDrawTimed(){
 SVS_DIRTY=false;
 svsDrawMap(); svsDrawLive();
}
/* 상태를 바꾼 뒤 — 저장하고 다시 그린다. keep 에 적은 조각은 그대로 둔다(타이핑 중인 칸의 포커스를 지킨다) */
function svsCommit(keep){
 svsSave();
 keep=keep||{};
 if(!keep.map)svsDrawMap();
 if(!keep.sel)svsDrawSel();
 if(!keep.live)svsDrawLive();
 svsDrawMx();                       // 입력칸이 없는 조각이라 언제나 다시 그린다(행군 · 간격 · 리더가 바뀌면 표가 바뀐다)
 svsDrawBasis();                    // 행군 기준 줄도 입력칸이 없다(버프 · 펫이 바뀌면 문구가 바뀐다)
 if(!keep.roster)svsDrawRoster();
}
/* 누른 줄(없으면 그 카드)을 다시 그린 뒤에도 화면의 같은 자리에 둔다.
   한 리더가 집결하면 다른 카드에서 그 리더가 접히고, 행군을 고치면 카드 순서가 바뀐다 — 그대로 두면
   방금 누른 자리 밑으로 다른 줄의 버튼이 밀려와서, 이어 누른 손가락이 엉뚱한 리더의 [집결함] 을 누른다.
   돌려주는 함수를 다시 그린 뒤에 부른다. */
function svsHold(b){
 var a=b&&b.closest?b.closest("[data-cs],[data-ph],[data-cc],[data-po]"):null;
 if(!a||!a.getBoundingClientRect)return function(){};
 var at=["data-cs","data-cc","data-po","data-ph"].filter(function(k){return a.getAttribute(k)!=null;})[0], key=a.getAttribute(at), y=a.getBoundingClientRect().top;
 return function(){
  var live=svEl("svLive"), n=null;
  if(!live||!live.querySelectorAll)return;
  [].forEach.call(live.querySelectorAll("["+at+"]"),function(e){if(!n&&e.getAttribute(at)===key)n=e;});
  svsShift(n?n.getBoundingClientRect().top-y:0);
 };
}
function svsShift(dy){if(dy&&typeof window!=="undefined"&&window.scrollBy)window.scrollBy(0,dy);}
/* 즉석 랠리 폼은 트래커 아래에 있다 — 카드가 하나 서면 폼이 그 높이만큼 밀려 내려간다.
   지도에 없는 상대가 연달아 걸 때 매번 폼을 찾아 내려가지 않게, 폼을 화면의 같은 자리에 둔다. */
function svsAdhocTap(){
 var g=svEl("svAdGo"), y=g&&g.getBoundingClientRect?g.getBoundingClientRect().top:null;
 svsAdhoc();
 if(y!=null)svsShift(g.getBoundingClientRect().top-y);
}
/* 키보드로 [집결함](줄 · 칩)을 누르면 그 버튼이 표시(「집결함」 · ✓)로 바뀌어 포커스가 body 로 빠진다 —
   다음 Tab 이 트래커 맨 앞에서 다시 시작한다. 바뀐 그 줄(칩이면 ✓ 표시)로 포커스를 옮겨 거기서 이어 가게 한다.
   돌려주는 함수를 다시 그린 뒤에 부른다. */
function svsRefocus(b){
 var act=b.getAttribute("data-act"), rid=b.getAttribute("data-r")||"", id=b.getAttribute("data-id")||"", ok=/^\w+$/;
 if((act!=="cdone"&&act!=="sdone")||!ok.test(id)||(act==="cdone"&&!ok.test(rid)))return function(){};
 return function(){
  var live=svEl("svLive"), a=typeof document!=="undefined"?document.activeElement:null;
  if(!live||!live.querySelector||(a&&a!==live&&live.contains(a)))return;   // 포커스가 살아 있으면 그대로 둔다
  var n=act==="sdone"?live.querySelector('[data-cs="s::'+id+'"]')
   :live.querySelector('[data-ph="'+rid+'"] [data-fd="'+id+'"]')||live.querySelector('[data-cs="c:'+rid+":"+id+'"]');
  if(n&&n.focus){n.setAttribute("tabindex","-1");n.focus({preventScroll:true});}
 };
}

/* ── 흐르는 시간 ───────────────────────────────────────────────────────
   글자와 속성만 고친다. 도착한 랠리가 기록으로 내려갈 때만 통째로 다시 그린다. */
function svsTick(){
 if(typeof GEAR_TAB!=="undefined"&&GEAR_TAB!=="svs")return;
 var now=svsNow();
 svsCueTick(now);   // 다시 그리기를 미루는 중에도 소리는 낸다
 if(svsExpire(SVS,now)){svsSave();SVS_DIRTY=true;}
 if(SVS_ARMED&&now-SVS_ARMED.t>=SVS_ARM_MS){SVS_ARMED=null;SVS_DIRTY=true;}
 if(SVS_DIRTY&&!SVS_DOWN){svsDrawTimed();return;}   // 누르는 중이면 손을 뗄 때까지 미룬다(클릭이 삼켜지지 않게)
 var root=svEl("tab-svs");
 if(!root||!root.querySelectorAll)return;
 [].forEach.call(root.querySelectorAll("[data-cd]"),function(e){
  var k=e.getAttribute("data-cd").split(":"), t=svsCdText(k[0],k[1]||"",k[2]||"",now);
  if(e.textContent!==t)e.textContent=t;});
 // 카운터 · 동시 도착 줄의 상태
 var plans={};
 [].forEach.call(root.querySelectorAll("[data-cs]"),function(e){
  var k=e.getAttribute("data-cs").split(":"), key=k[0]+":"+k[1], st="";   // "c:랠리:도시" | "s::도시"
  if(!plans[key]){var r=k[0]==="c"?svsRally(SVS,k[1]):null; plans[key]=k[0]==="c"?(r?svsCounter(SVS,r,now):[]):svsSyncRows(SVS,now);}
  plans[key].forEach(function(w){if(w.id===k[2])st=w.state;});
  if(st&&e.getAttribute("data-st")!==st){
   // done · busy 는 줄의 모양이 달라진다 — 글자만으로는 못 고친다
   if(st==="done"||st==="busy"||e.getAttribute("data-st")==="busy")SVS_DIRTY=true;
   else e.setAttribute("data-st",st);
  }});
 // 랠리 카드 · 도착 순서의 줄 · 지도의 선과 점
 [].forEach.call(root.querySelectorAll("[data-ph],[data-ml],[data-od]"),function(e){
  var r=svsRally(SVS,e.getAttribute("data-ph")||e.getAttribute("data-ml")||e.getAttribute("data-od"));
  if(!r)return;
  var ph=svsPhase(r,now);
  if(e.getAttribute("data-phase")!==ph)e.setAttribute("data-phase",ph);});
 // 리더 카운트다운 칸의 단계 — 속성과 글자만 고친다(모양은 그대로다)
 [].forEach.call(root.querySelectorAll("[data-cc]"),function(e){
  var ph=svsCallPh(e.getAttribute("data-cc"),now).ph;
  if(e.getAttribute("data-cp")!==ph){
   e.setAttribute("data-cp",ph);
   var l=e.querySelector?e.querySelector("[data-cpl]"):null; if(l)l.textContent=svsCallPhNm(ph);
  }});
 [].forEach.call(root.querySelectorAll("[data-pl]"),function(e){
  var r=svsRally(SVS,e.getAttribute("data-pl")); if(!r)return;
  var t=svsPhaseNm(svsPhase(r,now)); if(e.textContent!==t)e.textContent=t;});
 [].forEach.call(root.querySelectorAll("[data-mr]"),function(e){
  var r=svsRally(SVS,e.getAttribute("data-mr")); if(!r)return;
  var p=svsDotAt(r,[+e.getAttribute("data-x1"),+e.getAttribute("data-y1")],[+e.getAttribute("data-x2"),+e.getAttribute("data-y2")],now);
  e.setAttribute("cx",p[0].toFixed(1)); e.setAttribute("cy",p[1].toFixed(1));});
 // 랠리가 끝난 리더의 버튼을 다시 연다
 [].forEach.call(root.querySelectorAll("[data-bz]"),function(e){
  var bz=svsBusy(SVS,e.getAttribute("data-bz"),now);
  if(!!e.disabled!==bz)SVS_DIRTY=true;});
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
 svsDraw();
 if(!SVS_ZOOM)svsSetZoom(svsFitZoom(),true);
 if(!SVS_TIMER&&typeof setInterval!=="undefined")SVS_TIMER=setInterval(svsTick,SVS_TICK_MS);
 svsTick();
}

/* ── 동작 ──────────────────────────────────────────────────────────────── */
function svsSay(t){SVS_MSG=t;}
/* 지도에서 칸이나 도시를 눌렀다 */
function svsMapTap(id,cell){
 var now=svsNow();
 SVS_MSG="";
 if(SVS_MODE==="live"){
  if(!id)return;
  var c=svsCity(SVS,id);
  if(!c)return;
  if(!c.lead){svsSay(L("랠리 리더로 표시한 도시만 랠리를 겁니다.","Only cities marked as rally leads start rallies."));svsDrawSel();return;}
  if(SVS.hold===c.id){svsSay(L(svsEsc(svsNm(c))+" — 수성 중으로 표시한 리더입니다. 랠리를 걸려면 트래커의 수성 표시를 푸세요.",svsEsc(svsNm(c))+" is marked as garrison. Clear the mark in the tracker to start a rally."));svsDrawSel();return;}
  if(!svsTrigger(SVS,{city:id},now)){svsSay(L(svsEsc(svsNm(c))+" — 이미 진행 중인 랠리가 있습니다.",svsEsc(svsNm(c))+" already has a rally in progress."));svsDrawSel();return;}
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
 else if(f==="lead"){c.lead=!!t.checked;if(!c.lead)svsDrop(SVS,c.id);}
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
 SVS_CHAT="";svsCommit();
 return true;
}
function svsPetAllTap(){
 svsSetPets(SVS,svsPetMix(SVS).state!=="on");   // 모두 켬이면 모두 끄고, 모두 끔 · 섞임이면 모두 켠다
 SVS_CHAT="";svsCommit();
}
function svsLiveClick(b){
 var act=b.getAttribute("data-act"), rid=b.getAttribute("data-r"), id=b.getAttribute("data-id"), now=svsNow();
 if(act==="trig"){if(svsTrigger(SVS,{city:id},now))svsCommit();return;}
 if(act==="cancel"){if(svsCancel(SVS,rid))svsCommit();return;}
 if(act==="t0"){if(svsNudge(SVS,rid,+b.getAttribute("data-v"),0))svsCommit();return;}
 if(act==="mm"){if(svsNudge(SVS,rid,0,+b.getAttribute("data-v")))svsCommit();return;}
 if(act==="cdone"){if(svsTrigger(SVS,{city:id,vs:rid},now))svsCommit();return;}
 if(act==="sdone"){
  var row=svsSyncRows(SVS,now).filter(function(w){return w.id===id;})[0];
  var vs=SVS.sync&&SVS.sync.vs&&svsRally(SVS,SVS.sync.vs)?SVS.sync.vs:null;   // 카운터 콜이면 그 상대 랠리를 겨눈 카운터로도 센다
  if(row&&svsTrigger(SVS,{city:id,goal:row.goal,vs:vs},now))svsCommit();
  return;
 }
 if(act==="callnow"){svsCallTry("now",svsCallNowLand(SVS,now),"",now);return;}
 if(act==="callat"){
  var sod=svsParseClock(SVS_AT);
  if(sod==null){SVS_CALLMSG={r:"",html:'<p class="note svblock" data-k="badtime">'+L("시각을 읽지 못했습니다 — 「15:30」 「15:30:45」 「153045」 처럼 넣으세요(게임 시각 UTC).","Could not read that time — enter it like “15:30”, “15:30:45” or “153045” (game time, UTC).")+"</p>"};svsDrawLive();return;}
  svsCallTry("at",svsAtLand(now,sod,SVS.clock),"",now);return;
 }
 if(act==="ccall"){var en=svsRally(SVS,rid); if(en)svsCallTry("counter",svsCounterLand(SVS,en),rid,now);return;}
 if(act==="callearly"){
  var ms=svsSyncPlan(SVS,SVS.pick,SVS.stagger).map(function(p){return p.march;});
  if(ms.length)svsCallTry(rid?"counter":"at",svsEarliest(now,ms,SVS.stagger||0),rid||"",now);
  return;
 }
 if(act==="cnudge"){if(svsCallNudge(SVS,+b.getAttribute("data-v"))){SVS_CHAT="";svsCommit({map:true,sel:true,roster:true});}return;}
 if(act==="pup"||act==="pdn"){if(svsPickMove(SVS,id,act==="pup"?-1:1))svsCommit({map:true,sel:true,roster:true});return;}
 if(act==="pauto"){SVS.order="march";svsCommit({map:true,sel:true,roster:true});return;}
 if(act==="mute"){SVS_MUTE=!SVS_MUTE;try{localStorage.setItem(SVS_SOUND_LS,SVS_MUTE?"off":"on");}catch(e){}if(!SVS_MUTE)svsCue("ready");svsDrawLive();return;}
 if(act==="chat"){
  SVS_CHAT=svsChatText(now);
  try{if(typeof navigator!=="undefined"&&navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(SVS_CHAT).catch(function(){});}catch(e){}
  svsDrawLive();
  var ta=svEl("svLive")&&svEl("svLive").querySelector?svEl("svLive").querySelector(".svchat"):null;
  if(ta&&ta.select)ta.select();
  return;
 }
 if(act==="pick"){
  var i=SVS.pick.indexOf(id);
  if(i>=0)SVS.pick.splice(i,1); else SVS.pick.push(id);
  svsCommit({map:true,sel:true,roster:true});return;
 }
 if(act==="hold"){if(svsSetHold(SVS,SVS.hold===id?null:id))svsCommit({sel:true,roster:true});return;}   // 선택 패널 · 명단은 그대로(타이핑 중일 수 있다)
 if(act==="syncgo"){if(svsSyncStart(SVS,now))svsCommit();return;}
 if(act==="syncend"){SVS.sync=null;SVS_CHAT="";svsCommit({map:true,sel:true,roster:true});return;}
 if(act==="wipe"){
  if(svsArm("wipe")){SVS.rallies=[];SVS.log=[];SVS.sync=null;svsCommit();}
  else svsDrawLive();
 }
}
/* 콜을 건다 — 막히면(누가 SVS_MIN_OPEN 초 안에 열어야 하면) 안내와 가장 이른 시각을 남긴다. rid = 카운터 콜이 받는 상대 랠리 */
function svsCallTry(kind,land0,rid,now){
 SVS_CALLMSG=null;SVS_CHAT="";
 if(land0==null)return false;
 if(svsCallStart(SVS,land0,now,{kind:kind,vs:rid||null})){svsAudio();svsCommit({map:true,sel:true,roster:true});return true;}
 if(!SVS.sync&&svsSyncPlan(SVS,SVS.pick,SVS.stagger).length)SVS_CALLMSG={r:rid||"",html:svsBlockedHtml(rid,now,land0)};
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
/* 지난 검사와 지금 사이에 지난 신호만 낸다. 3초 넘게 건너뛰었으면(탭을 숨겼다 왔거나 · 시계를 밀었거나) 울리지 않고 넘긴다 */
function svsCueTick(now){
 var prev=SVS_CUE_AT; SVS_CUE_AT=now;
 if(!SVS.sync||!prev||now<=prev||now-prev>3000)return;
 var passed=function(t){return prev<t&&t<=now;};
 svsSyncRows(SVS,now).forEach(function(w){
  if(w.state!=="done"&&w.state!=="busy")SVS_CUES.forEach(function(c){
   if(passed(w.start-c*SVS_MS))svsCue(c===0?"go":c===SVS_CUES[0]?"warn":c===SVS_SOON?"ready":c>SVS_MIN_OPEN?"tick":"tick2");});
  var r=w.done?svsRally(SVS,w.done):null;
  if(passed(r?svsLand(r):w.goal))svsCue("end");
 });
}

function svsAdhoc(){
 var m=svEl("svAdM"), nm=svEl("svAdName"), msg=svEl("svAdMsg");
 var march=svsMarchIn(m?m.value:"");
 if(march==null){if(msg)msg.textContent=L("행군 시간(초)을 넣으세요.","Enter the march time in seconds.");return;}
 if(msg)msg.textContent="";
 svsTrigger(SVS,{side:"en",name:nm?nm.value:"",march:march},svsNow());
 if(nm)nm.value="";
 svsCommit();
}
/* 내보내기 · 붙여넣기 */
function svsReadJson(text){
 var d=null;
 try{d=JSON.parse(text);}catch(e){return null;}
 if(!d||typeof d!=="object"||!Array.isArray(d.cities))return null;
 var st=svsClean(d);
 st.rallies=[];st.sync=null;st.log=[];st.hold=null;   // 배치만 받는다(수성 표시도 전투 중의 상태다)
 return st;
}
/* 적용하면 화면의 상태가 통째로 갈린다 — 진행 중인 랠리 · 동시 도착 · 기록도 같이 사라진다 */
function svsApplyJson(text){
 var st=svsReadJson(text);
 if(!st)return false;
 SVS=st;SVS_SEL=null;SVS_MOVE=null;
 return true;
}
/* [적용] — 전투 중이면 두 번 눌러야 한다. 돌려주는 값: "bad" 못 읽음 · "arm" 한 번 더 · "ok" 적용함 */
function svsApplyTap(text){
 if(!svsReadJson(text))return "bad";
 if((SVS.rallies.length||SVS.sync)&&!svsArm("apply"))return "arm";
 svsApplyJson(text);
 return "ok";
}

/* ── init ──────────────────────────────────────────────────────────────── */
(function(){
 if(typeof I18N_TABLES!=="undefined")I18N_TABLES.push(function(){svsStatic();svsDraw();});
 svsLoad();
 svsStatic();
 svsSetMode(SVS.rallies.length?"live":"edit");   // 전투 중에 새로 고쳤으면 전투 모드 그대로 — 다시 눌러야 하면 그사이 랠리를 놓친다
 svsFillInputs();
 // 입력 범위는 상수에서 온다 — 마크업에 숫자를 따로 적으면 둘이 어긋난다
 [["svAdName","maxlength",SVS_NAME_MAX],["svAdM","max",SVS_MARCH_MAX],["svName","maxlength",SVS_TITLE_MAX],
  ["svGap","max",SVS_GAP_MAX],["svStag","max",SVS_STAGGER_MAX],["svBuff","max",SVS_BUFF_MAX],
  ["svClock","max",SVS_CLOCK_MAX],["svClock","min",-SVS_CLOCK_MAX]].forEach(function(k){
  var e=svEl(k[0]); if(e&&e.setAttribute)e.setAttribute(k[1],String(k[2]));});

 var on=function(id,ev,fn){var e=svEl(id); if(e)e.addEventListener(ev,fn);};
 var hit=function(e,sel){return e.target&&e.target.closest?e.target.closest(sel):null;};

 // 누르는 동안에는 통째로 다시 그리지 않는다 — 그 사이에 버튼이 갈리면 클릭이 사라진다
 var root=svEl("tab-svs");
 if(root){
  root.addEventListener("pointerdown",function(){SVS_DOWN=true;if(SVS_AC)svsAudio();});   // 소리는 누른 뒤에야 허락된다 — 멈춰 있으면 깨운다
  ["pointerup","pointercancel","pointerleave"].forEach(function(ev){root.addEventListener(ev,function(){SVS_DOWN=false;});});
 }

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
 on("svLive","click",function(e){
  var b=hit(e,"button[data-act]");
  if(!b||b.disabled)return;
  var back=svsHold(b);   // 누른 줄은 화면에서 제자리에
  var focus=e.detail===0?svsRefocus(b):null;   // 키보드로 눌렀을 때만(마우스로 누른 줄에 포커스 링을 띄우지 않는다)
  svsLiveClick(b);
  back();
  if(focus)focus();
 });
 on("svRoster","input",function(e){
  var t=e.target, id=t&&t.getAttribute?t.getAttribute("data-m"):null;
  var c=id?svsCity(SVS,id):null;
  if(!c)return;
  c.march=svsMarchIn(t.value);
  var u=svEl("svRoster").querySelector('[data-use="'+id+'"]');   // 쓰는 값만 고친다(표 · 추정 칸과 칸 고르기는 실측과 무관하다)
  if(u)u.textContent=svsSec(svsMarch(SVS,c));
  svsCommit({roster:true});
 });
 on("svRoster","change",function(e){
  var t=e.target, id=t&&t.getAttribute?t.getAttribute("data-cell"):null;
  if(!id)return;
  if(svsCellPick(id,t.value)){SVS_SEL={id:id};SVS_MOVE=null;svsCommit();}
  else svsDrawRoster();
  var m=svEl("svRoster"), b=m&&m.querySelector?m.querySelector('[data-cell="'+id+'"]'):null;
  if(b&&b.focus)b.focus();
 });
 on("svBasis","click",function(e){
  var b=hit(e,'button[data-act="pets"]');
  if(!b)return;
  svsPetAllTap();
 });
 on("svRoster","click",function(e){
  var pb=hit(e,'button[data-act="cpet"]');
  if(pb){
   svsPetTap(pb.getAttribute("data-id"));
   return;
  }
  var b=hit(e,'button[data-act="rsel"]');
  if(!b)return;
  svsSetMode("edit");
  SVS_SEL={id:b.getAttribute("data-id")};SVS_MOVE=null;SVS_MSG="";
  svsDrawMap();svsDrawSel();
  var s=svEl("svSel"); if(s&&s.scrollIntoView)s.scrollIntoView({block:"center",behavior:"smooth"});
 });
 on("svMode","click",function(e){
  var b=hit(e,"button");
  if(!b||!b.dataset.v)return;
  svsSetMode(b.dataset.v);SVS_MSG="";svsDrawMap();svsDrawSel();
 });
 on("svAdGo","click",svsAdhocTap);
 on("svAdM","keydown",function(e){if(e.key==="Enter"){e.preventDefault();svsAdhocTap();}});
 on("svZo","click",function(){svsZoomStep(-1);});
 on("svZi","click",function(){svsZoomStep(1);});
 on("svZf","click",function(){svsSetZoom(1,true);});

 // 설정 — 입력칸은 input 만 듣는다(change 까지 들으면 포커스가 빠질 때 한 번 더 그린다)
 on("svName","input",function(e){SVS.name=svsText(e.target.value,SVS_TITLE_MAX);svsSave();});
 var numIn=function(id,key,max,round){
  on(id,"input",function(e){
   var v=+e.target.value;
   if(e.target.value===""||!isFinite(v))return;
   v=svsClamp(v,0,max);
   SVS[key]=round?Math.round(v):Math.round(v*10)/10;
   svsCommit();
  });
 };
 numIn("svGap","gap",SVS_GAP_MAX,false);
 numIn("svStag","stagger",SVS_STAGGER_MAX,false);
 numIn("svBuff","buff",SVS_BUFF_MAX,true);
 on("svClock","input",function(e){
  var v=+e.target.value;
  if(e.target.value===""||!isFinite(v))return;
  SVS.clock=Math.round(svsClamp(v,-SVS_CLOCK_MAX,SVS_CLOCK_MAX)*10)/10;
  svsCommit();
 });
 // 트래커 안의 입력칸(준비 시간 · 첫 도착 시각) — 트래커는 다시 그리지 않는다(치는 중인 칸이 사라진다). 「지금 콜」의 첫 도착은 틱이 고친다
 on("svLive","input",function(e){
  var t=e.target, k=t&&t.getAttribute?t.getAttribute("data-act"):null;
  if(k==="attxt"){SVS_AT=String(t.value).slice(0,12);return;}
  if(k==="leadin"){
   var v=+t.value;
   if(t.value===""||!isFinite(v))return;
   SVS.leadIn=Math.round(svsClamp(v,SVS_MIN_OPEN,SVS_LEADIN_MAX));
   svsSave();
  }
 });
 on("svLive","keydown",function(e){
  var k=e.target&&e.target.getAttribute?e.target.getAttribute("data-act"):null;
  if(e.key!=="Enter"||(k!=="attxt"&&k!=="leadin"))return;
  e.preventDefault();
  var b=svEl("svLive").querySelector('[data-act="'+(k==="attxt"?"callat":"callnow")+'"]');
  if(b)b.click();
 });
 try{SVS_MUTE=localStorage.getItem(SVS_SOUND_LS)==="off";}catch(e){}

 var msg=function(s){var m=svEl("svIoMsg"); if(m)m.textContent=s;};
 on("svExport","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  ta.hidden=false; ta.value=JSON.stringify(svsPlanOf(SVS),null,1);
  if(ta.select)ta.select();
  msg(L("복사해서 연맹원에게 보내세요. 배치와 설정만 들어갑니다(진행 중인 랠리 · 기록 제외).","Copy this and send it to your alliance. Only the layout and settings are included (no running rallies or log)."));
 });
 on("svImport","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  ta.hidden=false; ta.value="";
  if(ta.focus)ta.focus();
  msg(L("여기에 붙여넣고 [적용] 을 누르세요. 지금 배치를 덮어쓰고, 진행 중인 랠리 · 동시 도착 · 기록도 지웁니다.",
        "Paste it here, then hit Apply. This replaces the current layout and also clears running rallies, the sync landing and the log."));
 });
 on("svApply","click",function(){
  var ta=svEl("svJson"); if(!ta)return;
  var had=SVS.rallies.length||SVS.sync||SVS.log.length, res=svsApplyTap(ta.value);
  if(res==="bad"){msg(L("JSON 을 읽지 못했습니다.","Could not parse that JSON."));return;}
  if(res==="arm"){msg(L("진행 중인 랠리가 있습니다. 한 번 더 누르면 랠리 · 동시 도착 · 기록을 지우고 적용합니다.",
    "A rally is running. Tap again to clear the rallies, sync landing and log, and apply."));return;}
  ta.hidden=true; svsFillInputs(); svsSave(); svsDraw();
  msg(L("적용했습니다 — 도시 "+SVS.cities.length+"곳."+(had?" 진행 중이던 랠리 · 동시 도착 · 기록은 지웠습니다.":""),
        "Applied — "+SVS.cities.length+" cities."+(had?" Running rallies, the sync landing and the log were cleared.":"")));
 });
 on("svReset","click",function(){
  if(svsArm("reset")){
   SVS=svsNewState();SVS_SEL=null;SVS_MOVE=null;
   svsFillInputs();svsSave();svsDraw();
   msg(L("전부 지웠습니다.","Everything cleared."));
  }else msg(L("한 번 더 누르면 지도 · 랠리 · 기록을 전부 지웁니다.","Tap again to clear the map, rallies and log."));
 });

 svsDraw();   // 숨겨져 있어도 미리 그려 둔다
})();
