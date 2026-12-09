/* =============================================================================
   svs-engine.js — SvS 캐슬 지도 · 랠리 트래커 계산. 순수 함수만.
   -----------------------------------------------------------------------------
   DOM 을 만지지 않고, 모델 상수도 적지 않는다(전부 svs-data.js).
   시각은 전부 epoch ms 로 받고, 길이는 초로 다룬다.

   산수는 하나뿐이다:
     출발 = 집결 시작 + 집결(5분)        도착 = 출발 + 행군
   카운터도 동시 도착도 "도착 시각을 정해 놓고 집결 시작을 거꾸로 센다" 로 같다.
============================================================================= */

/* ── 격자 ──────────────────────────────────────────────────────────────
   한 변 N 칸. 가운데 CASTLE×CASTLE 은 캐슬이라 도시를 못 놓는다. */
function svsN(){return SVS_CASTLE+SVS_ROWS*2;}
function svsC0(){return SVS_ROWS;}                    // 캐슬 첫 칸
function svsC1(){return SVS_ROWS+SVS_CASTLE-1;}       // 캐슬 끝 칸
function svsInGrid(x,y){
 var n=svsN();
 return typeof x==="number"&&typeof y==="number"&&x===Math.floor(x)&&y===Math.floor(y)&&x>=0&&y>=0&&x<n&&y<n;
}
function svsInCastle(x,y){return x>=svsC0()&&x<=svsC1()&&y>=svsC0()&&y<=svsC1();}
function svsFree(x,y){return svsInGrid(x,y)&&!svsInCastle(x,y);}

/* 칸 중심에서 캐슬 중심까지의 거리(칸) */
function svsDist(x,y){
 var m=(svsN()-1)/2;
 return Math.sqrt((x-m)*(x-m)+(y-m)*(y-m));
}
/* 캐슬까지 행군 추정(초). 근사식이다 — svs-data.js 의 SVS_T0·SVS_K 주석 참고 */
function svsEst(x,y,buff){
 return Math.round(SVS_T0+SVS_K*svsDist(x,y)/(1+(buff||0)/100));
}
/* 캐슬에서 몇 줄째인가 (1 = 붙어 있는 줄) */
function svsRing(x,y){return Math.max(svsC0()-x,x-svsC1(),svsC0()-y,y-svsC1());}
/* 칸별 행군 표가 덮는 칸인가 — {ring, k} 또는 null. k = 그 칸이 놓인 변의 가까운 모서리 칸에서 몇 칸째(0 = 모서리 칸).
   그 줄의 변 끝 좌표가 lo · hi 이고, x 가 끝에 있으면 그 변은 y 를 따라 놓인다(모서리 칸은 둘 다 끝이라 k = 0). */
function svsTblAt(x,y){
 if(!svsFree(x,y))return null;
 var r=svsRing(x,y);
 if(r<1||r>SVS_TBL.off.length)return null;
 var lo=svsC0()-r, hi=svsC1()+r, t=(x===lo||x===hi)?y:x;
 return {ring:r,k:Math.min(t-lo,hi-t)};
}
/* 표의 행군 시간(초) — 표가 안 덮는 칸이면 null */
function svsTbl(x,y,pets){
 var a=svsTblAt(x,y);
 return a?SVS_TBL[pets?"on":"off"][a.ring-1][a.k]:null;
}
/* 표 밖 칸의 추정에 쓰는 속도 버프(%) — 입력한 버프 + 펫 버프. pets 를 안 주면 전체 기본값(st.pets) */
function svsEstBuff(st,pets){return (st.buff||0)+((pets===undefined?st.pets:pets)?SVS_PET_BUFF:0);}
/* 실측이 없을 때 이 칸에서 쓰는 값 — 표가 덮으면 표, 아니면 추정. pets 를 안 주면 전체 기본값(빈 칸 · 새 도시) */
function svsAuto(st,x,y,pets){
 var p=pets===undefined?!!st.pets:!!pets, t=svsTbl(x,y,p);
 return t!=null?t:svsEst(x,y,svsEstBuff(st,p));
}
/* 그 값의 출처 — "tbl" 표 · "est" 추정 */
function svsAutoSrc(x,y){return svsTblAt(x,y)?"tbl":"est";}
/* 표가 덮는 r 줄의 칸 — 북쪽 모서리 칸에서 시계 방향(북동 → 동 → 남동 → 남 → 남서 → 서 → 북서) */
function svsRingCells(r){
 var lo=svsC0()-r, hi=svsC1()+r, out=[], i;
 for(i=lo;i<hi;i++)out.push([i,lo]);
 for(i=lo;i<hi;i++)out.push([hi,i]);
 for(i=hi;i>lo;i--)out.push([i,hi]);
 for(i=hi;i>lo;i--)out.push([lo,i]);
 return out;
}

/* 칸의 자리 이름 — 성벽(북동·남동·남서·북서)이면 줄·번호, 모서리(북·동·남·서)면 줄과 두 방향 거리.
   번호는 시계 방향으로 센다. (0,0) 이 북쪽 꼭짓점이다. */
function svsWhere(x,y){
 var a=svsC0(),b=svsC1();
 var dx=x<a?a-x:x>b?x-b:0, dy=y<a?a-y:y>b?y-b:0;
 if(dx&&dy)return {kind:"corner",dir:x<a?(y<a?"N":"W"):(y<a?"E":"S"),row:Math.max(dx,dy),a:dx,b:dy};
 if(dy)return y<a?{kind:"wall",dir:"NE",row:dy,slot:x-a+1}:{kind:"wall",dir:"SW",row:dy,slot:b-x+1};
 return x>b?{kind:"wall",dir:"SE",row:dx,slot:y-a+1}:{kind:"wall",dir:"NW",row:dx,slot:b-y+1};
}
/* 포탑이 서는 캐슬 모서리 칸 */
function svsTurret(dir){
 var a=svsC0(),b=svsC1();
 return {N:[a,a],E:[b,a],S:[b,b],W:[a,b]}[dir];
}

/* ── 상태 ──────────────────────────────────────────────────────────────
   cities   [{id,side:"us"|"en",name,tag,x,y,lead,march,pets}]   march = 실측(초) 또는 null(추정을 쓴다)
            pets  = 이 리더의 펫 버프 true/false, 또는 null(전체 기본값 st.pets 를 따른다)
   rallies  [{id,side,city,name,tag,t0,march,vs,vsLand,goal}]
            vs     = 이 랠리가 카운터로 겨눈 상대 랠리 id (우리 랠리만)
            vsLand = 그 상대 랠리의 도착 시각 — 상대 카드가 먼저 기록으로 내려가도 차이를 잴 수 있게 들고 있는다
            goal   = 동시 도착에서 이 랠리가 맞추려던 도착 시각
   calls    [{cid,land,stagger,kind,vs,items:[{id,goal,delta}]}]   진행 중인 콜(동시 도착)들 — 2026-12-09 부터 여럿이 같이 선다
            cid   = 콜 이름표(SVS_CIDS 의 한 글자 — A · B …). 서 있는 콜 중 가장 앞 글자를 받는다
            land  = 첫 도착 목표 시각
            goal  = 그 리더가 맞출 도착 시각. 시작할 때 못 박는다 — 뒤에 누가 빠져도 남은 리더의 목표는 그대로다
            delta = 그 리더의 랠리가 기록으로 내려갈 때 남기는 차이(초). 랠리가 살아 있는 동안은 null 이고 랠리에서 잰다
   pick     [도시 id]                    동시 도착 계산에 고른 우리 리더
   hold     도시 id | null               수성 중이라고 표시한 우리 리더 — 랠리를 열지 않는 것으로 보고 후보에서 뺀다(손으로 켜고 끈다)
   stagger  연집 간격(초)                 동시 도착의 도착 간격이자, 같은 상대 랠리를 받는 둘째 카운터부터 밀리는 간격
   order    "march" | "manual"           착탄 순서 — march 면 행군이 긴 리더가 먼저(기본), manual 이면 pick 의 순서 그대로
   leadIn   준비 시간(초)                  「지금」 콜에서 지금부터 아무도 집결을 열지 않는 시간
   clock    시계 보정(초)                  이 기기의 시계 + clock = 게임 서버 시각. 표시와 시각 지정 입력에만 쓴다
   calls[].kind "first" | "now" | "at" | "counter"   첫 리더가 지금 연 동시 도착 · 지금 콜 · 시각 지정 콜 · 카운터 콜
   calls[].vs   카운터 콜이 받는 상대 랠리 id — 그 상대 연집의 **마지막 도착**이다(svsWaveLast)
   wait     {ids,order} | null           대기 콜 — 우리 리더와 착탄 순서를 미리 세워 두고, 상대가 랠리를 걸면 그 연집의 마지막 도착 뒤로 바로 카운터 콜을 건다
            (옛 저장값의 sync 는 svsClean 이 calls[0](A) 로 옮긴다)
   buff     속도 버프(%)                  표 밖 칸의 추정에만 쓴다. 기본값은 표의 가정(펫 없음 25%)
   pets     펫 버프 전체 기본값             칸별 행군 표를 펫 있음 표로 바꾸고, 표 밖 추정에 펫 버프를 더한다.
            도시마다 cities[].pets 가 true/false 면 그 리더만 덮어쓰고, null 이면 이 값을 따른다(새 도시 · 옛 저장값).
            전체 토글(svsSetPets)은 이 값을 바꾸고 덮어쓴 것을 전부 지운다 — 「모두 켬/끔」 이다
   groups   [{id,name,ids}]               랠리 조(2026-12-09) — 우리 랠리 리더를 착탄 순서대로 묶어 이름을 붙인 것.
            콜이 끝나도 남고 저장 · 내보내기(JSON)에 실린다. 한 리더가 여러 조에 들 수 있다.
   calls[].grp · wait.grp   그 콜(대기 콜)을 세운 조의 id — 화면이 조 이름을 붙이는 데만 쓴다
   cities[].grp  상대 랠리 리더에 이어 둔 카운터 조(2026-12-10) — 그 리더가 걸면 그 조의 카운터 콜을 저절로 건다. 우리 도시는 언제나 null
   calls[].auto  그렇게 저절로 선 콜이면 그 상대 랠리 id(화면이 「자동」 · 되돌리기를 붙인다) */
function svsNewState(){
 return {v:1,name:"",buff:SVS_BUFF_DEF,pets:false,gap:SVS_GAP,stagger:SVS_STAGGER_DEF,cities:[],rallies:[],calls:[],wait:null,pick:[],hold:null,log:[],seq:0,groups:[],
         order:"march",leadIn:SVS_LEADIN,clock:0};
}
function svsId(st,p){st.seq=(st.seq||0)+1;return p+st.seq;}
function svsCity(st,id){
 for(var i=0;i<st.cities.length;i++)if(st.cities[i].id===id)return st.cities[i];
 return null;
}
function svsCityAt(st,x,y){
 for(var i=0;i<st.cities.length;i++)if(st.cities[i].x===x&&st.cities[i].y===y)return st.cities[i];
 return null;
}
function svsRally(st,id){
 for(var i=0;i<st.rallies.length;i++)if(st.rallies[i].id===id)return st.rallies[i];
 return null;
}
/* 이 도시의 펫 버프 — 따로 정했으면 그 값, 아니면 전체 기본값 */
function svsCityPets(st,c){return typeof c.pets==="boolean"?c.pets:!!st.pets;}
/* 이 도시의 행군 시간 — 실측값이 있으면 그것(펫과 무관), 없으면 자리와 그 리더의 펫으로 낸 값(칸별 표 → 추정) */
function svsMarch(st,c){return c.march!=null?c.march:svsAuto(st,c.x,c.y,svsCityPets(st,c));}
/* 전체 펫 토글 — 기본값을 바꾸고 리더마다 덮어쓴 것을 지운다(모든 도시가 on 을 따른다) */
function svsSetPets(st,on){
 st.pets=!!on;
 st.cities.forEach(function(c){c.pets=null;});
}
/* 한 리더의 펫 — 전체 기본값과 같으면 덮어쓰기를 지운다(그래야 「섞임」 이 정확하다) */
function svsSetCityPets(st,id,on){
 var c=svsCity(st,id);
 if(!c)return false;
 c.pets=!!on===!!st.pets?null:!!on;
 return true;
}
/* 랠리 리더들의 펫 상태 — 전체 토글이 보여 줄 값.
   state = "on" 모두 켬 · "off" 모두 끔 · "mixed" 섞임 (리더가 없으면 기본값으로 on/off) · on/n = 켠 리더 수 / 리더 수 */
function svsPetMix(st){
 var ls=st.cities.filter(function(c){return c.lead;}), on=ls.filter(function(c){return svsCityPets(st,c);}).length;
 return {on:on,n:ls.length,state:!ls.length?(st.pets?"on":"off"):on===ls.length?"on":on?"mixed":"off"};
}
function svsLeads(st,side){return st.cities.filter(function(c){return c.side===side&&c.lead;});}
/* 랠리를 열 수 있는 우리 리더 — 수성 중으로 표시한 리더는 뺀다(카운터 줄 · 카운터 가능 표 · 동시 도착이 이것을 읽는다) */
function svsCallable(st){return svsLeads(st,"us").filter(function(c){return c.id!==st.hold;});}

function svsClamp(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function svsText(v,n){
 return typeof v==="string"?v.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n):"";
}
/* 행군 입력값 → 초(정수) 또는 null(비움 = 추정을 쓴다) */
function svsMarchIn(v){
 if(v===null||v===undefined||v==="")return null;
 var n=+v;
 return isFinite(n)&&n>=1?Math.min(SVS_MARCH_MAX,Math.round(n)):null;
}

/* 도시 놓기 · 옮기기 · 지우기. 못 하면 null/false 를 돌려주고 상태는 그대로 둔다. */
function svsAddCity(st,o){
 if(st.cities.length>=SVS_CITY_MAX||!svsFree(o.x,o.y)||svsCityAt(st,o.x,o.y))return null;
 var c={id:svsId(st,"c"),side:o.side==="en"?"en":"us",name:svsText(o.name,SVS_NAME_MAX),tag:svsText(o.tag,SVS_TAG_MAX),
        x:o.x,y:o.y,lead:o.lead!==false,march:svsMarchIn(o.march),pets:null,grp:null};
 st.cities.push(c);
 if(typeof o.pets==="boolean")svsSetCityPets(st,c.id,o.pets);
 return c;
}
function svsMoveCity(st,id,x,y){
 var c=svsCity(st,id);
 if(!c||!svsFree(x,y)||svsCityAt(st,x,y))return false;
 c.x=x;c.y=y;
 return true;
}
/* 동시 도착에서 한 리더를 뺀다 — 도시를 지웠거나 · 편을 바꿨거나 · 리더 표시를 껐을 때.
   남은 리더의 목표 시각은 건드리지 않는다. 남은 리더가 없으면 동시 도착도 끝난다. 수성 표시도 같이 지운다. */
function svsDrop(st,id){
 st.pick=st.pick.filter(function(p){return p!==id;});
 st.calls=st.calls.filter(function(cl){
  cl.items=cl.items.filter(function(it){return it.id!==id;});
  return cl.items.length>0;
 });
 if(st.wait){
  st.wait.ids=st.wait.ids.filter(function(p){return p!==id;});
  if(!st.wait.ids.length)st.wait=null;
 }
 if(st.hold===id)st.hold=null;
}
/* 수성 중인 우리 리더를 정한다(id 가 없으면 푼다). 지도에 있는 우리 랠리 리더만 받는다.
   수성 중인 리더는 고른 목록 · 콜 · 대기 콜에서도 빠진다 — 그 리더의 살아 있는 랠리는 그대로 둔다. */
function svsSetHold(st,id){
 var c=id?svsCity(st,id):null;
 if(id&&!(c&&c.side==="us"&&c.lead))return false;
 if(id)svsDrop(st,id);   // svsDrop 이 hold 도 지우므로 그 뒤에 적는다
 st.hold=id||null;
 return true;
}
function svsDelCity(st,id){
 var n=st.cities.length;
 st.cities=st.cities.filter(function(c){return c.id!==id;});
 svsDrop(st,id);
 svsUngroup(st,id);
 return st.cities.length<n;   // 진행 중인 랠리는 이름을 들고 있으므로 그대로 둔다
}

/* ── 랠리 ──────────────────────────────────────────────────────────────── */
function svsDepart(r){return r.t0+SVS_GATHER*SVS_MS;}
function svsLand(r){return r.t0+(SVS_GATHER+r.march)*SVS_MS;}
function svsPhase(r,now){return now<svsDepart(r)?"gather":now<svsLand(r)?"march":"landed";}
/* 이 시각에 도착하려면 집결을 언제 시작해야 하는가 */
function svsStartFor(land,march){return land-(SVS_GATHER+march)*SVS_MS;}
/* 그 도시가 아직 도착하지 않은 랠리를 들고 있는가 — 한 리더는 랠리를 한 번에 하나만 연다 */
function svsBusy(st,cityId,now){
 return st.rallies.some(function(r){return r.city===cityId&&svsPhase(r,now)!=="landed";});
}

/* 랠리 시작. o = {city} 또는 {side,name,march}(지도에 없는 즉석 랠리).
   vs = 카운터로 겨눈 상대 랠리 id, goal = 맞추려던 도착 시각(동시 도착). */
function svsTrigger(st,o,now){
 var c=o.city?svsCity(st,o.city):null;
 if(o.city&&(!c||c.id===st.hold||svsBusy(st,c.id,now)))return null;   // 수성 중으로 표시한 리더는 랠리를 못 건다(표시를 풀어야 한다)
 var march=c?svsMarch(st,c):svsMarchIn(o.march);
 if(march==null)return null;
 var en=o.vs?svsRally(st,o.vs):null;
 var r={id:svsId(st,"r"),side:c?c.side:(o.side==="us"?"us":"en"),city:c?c.id:null,
        name:c?c.name:svsText(o.name,SVS_NAME_MAX),tag:c?c.tag:"",t0:now,march:march,
        vs:en?en.id:null,vsLand:en?svsLand(en):null,goal:typeof o.goal==="number"?o.goal:null};
 st.rallies.push(r);
 return r;
}
/* 수기 보정 — dt0 = 시작 시각을 몇 초 옮길지(늦게 눌렀으면 음수), dm = 행군 시간을 몇 초 고칠지.
   행군을 고치면 그 도시의 실측값으로도 적는다(다음 랠리부터 그 값을 쓴다).
   이 랠리를 겨눈 우리 카운터가 들고 있는 도착 시각도 같이 옮긴다. */
function svsNudge(st,id,dt0,dm){
 var r=svsRally(st,id);
 if(!r)return null;
 var was=svsLand(r);
 if(dt0)r.t0+=dt0*SVS_MS;
 if(dm){
  r.march=svsClamp(r.march+dm,1,SVS_MARCH_MAX);
  var c=r.city?svsCity(st,r.city):null;
  if(c)c.march=r.march;
 }
 st.rallies.forEach(function(q){if(q.vs===r.id)q.vsLand=svsLand(r);});
 // 이 랠리를 받는 카운터 콜도 같이 민다 — 콜의 첫 도착은 「상대 도착 + 간격」 이다
 if(svsLand(r)!==was)st.calls.forEach(function(cl){if(cl.vs===r.id)svsCallNudge(st,(svsLand(r)-was)/SVS_MS,cl);});
 return r;
}
function svsCancel(st,id){
 var n=st.rallies.length;
 st.rallies=st.rallies.filter(function(r){return r.id!==id;});
 st.rallies.forEach(function(q){if(q.vs===id){q.vs=null;q.vsLand=null;}});
 return st.rallies.length<n;
}
/* 우리 랠리가 목표보다 얼마나 늦게(+)/빨리(−) 도착하는가(초). 목표가 없으면 null.
   카운터면 상대 도착 기준, 동시 도착이면 그때 맞추려던 시각 기준이다. */
function svsDelta(r){
 if(r.vsLand!=null)return (svsLand(r)-r.vsLand)/SVS_MS;
 if(r.goal!=null)return (svsLand(r)-r.goal)/SVS_MS;
 return null;
}
/* 도착하고 KEEP 초가 지난 랠리를 기록으로 내린다. 바뀐 것이 있으면 true */
function svsExpire(st,now){
 var keep=[],ch=false;
 st.rallies.forEach(function(r){
  if(now<svsLand(r)+SVS_KEEP*SVS_MS){keep.push(r);return;}
  // city · vs 는 카운터 줄이 읽는다 — 랠리가 기록으로 내려간 뒤에도 "그 리더가 그때 어디에 묶여 있었나" 를 알아야 접힘이 안 흔들린다
  st.log.unshift({side:r.side,name:r.name,tag:r.tag,city:r.city,vs:r.vs,t0:r.t0,march:r.march,land:svsLand(r),
                  kind:r.vsLand!=null?"counter":r.goal!=null?"sync":"",delta:svsDelta(r)});
  // 콜은 마지막 도착 뒤까지 남는다 — 먼저 도착한 리더의 줄이 「집결함」으로 남도록 차이를 옮겨 적는다
  if(r.goal!=null)st.calls.forEach(function(cl){cl.items.forEach(function(it){
   if(it.id===r.city&&it.goal===r.goal)it.delta=(svsLand(r)-r.goal)/SVS_MS;});});
  ch=true;
 });
 if(ch){
  st.rallies=keep;
  if(st.log.length>SVS_LOG_MAX)st.log.length=SVS_LOG_MAX;
  st.rallies.forEach(function(q){if(q.vs&&!svsRally(st,q.vs))q.vs=null;});   // vsLand 는 남긴다
 }
 var n=st.calls.length;
 st.calls=st.calls.filter(function(cl){return now<svsSyncEnd(st,cl)+SVS_KEEP*SVS_MS;});
 if(st.calls.length<n)ch=true;
 return ch;
}

/* 집결 시작까지 남은 초 → 상태. wait 대기 · soon 곧 · go 지금 · late 지남 */
function svsState(wait){return wait>SVS_SOON?"wait":wait>0?"soon":wait>-SVS_GO?"go":"late";}

/* ── 카운터 ────────────────────────────────────────────────────────────
   상대 랠리 en 이 캐슬에 도착하고 gap 초 뒤에 우리 랠리가 도착하려면, 우리 리더마다 집결을 언제 시작해야 하는가.
     start  집결 시작 시각          wait  지금부터 남은 초(음수면 지남)
     ifNow  지금 집결하면 상대 도착보다 몇 초 뒤에 도착하는가
     done   이미 집결했으면 그 랠리 id(기록으로 내려갔으면 null), delta = 그 랠리의 실제 차이(초)
     busy   다른 랠리를 들고 있어 못 여는 리더
     fold   접는 줄 — 이 랠리에는 간격을 맞출 길이 없는 리더. 둘 중 하나다:
              ① 상대가 건 순간에 이미 늦었다(같이 걸어도 「지금」 구간을 넘긴다)
              ② 그 리더의 다른 랠리(이 랠리를 겨눈 것 말고)가 이 랠리의 집결 시각(+「지금」 구간)을 지나서 도착한다 — 그때 다른 데 묶여 있(었)다
            ⚠️ fold 는 now 를 보지 않는다. 시작 시각 · 랠리 · 기록만 본다 — 전부 누군가 눌러야 바뀌는 값이다.
               시간이 흘러서 줄이 접히거나 펴지면 누르려는 찰나에 버튼이 밀린다. 그래서 제때 못 누른 줄(「지남」)은 접지 않고 그대로 둔다.
            ⚠️ fold 는 done 도 보지 않는다. 접힌 리더가 늦게라도 집결하면 접는 줄 안에서 「집결함」이 된다 —
               펴는 줄로 올라오면 그 카드의 줄이 한 칸씩 밀려서, 이어 누른 손가락이 다른 리더의 버튼에 닿는다.
   순서: 펴는 줄(집결 시각 순) → 접는 줄(덜 늦는 순). 둘 다 시간이 흘러도, 집결해도 안 바뀐다.

   연집 카운터 — 이 랠리를 겨눈 우리 랠리가 이미 k 개 걸려 있으면, 아직 안 건 리더의 목표는 「간격 + k × 연집 간격」 뒤다
   (k+1 번째 자리). 연집 간격이 0 이면 전원이 같은 순간을 겨눈다.
            ⚠️ 자리는 언제나 상대 도착 기준이다 — 앞 카운터의 실제 도착을 따라가지 않는다. 앞 카운터를 늦게 눌렀으면
               (자기 자리보다 늦게 도착하면) 뒤 자리의 랠리가 그보다 먼저 도착할 수 있다. 그래서 화면은 「연집 N번째」가 아니라 「N번째 자리」라고 적는다.
            ⚠️ 밀리는 것은 집결 시각(start · wait · state)뿐이다. 접힘은 첫 카운터 자리(간격만)로 정한다 —
               카운터를 하나 걸 때마다 접힘이 다시 계산되면 그 카드의 줄이 움직인다. 밀리는 폭은 줄마다 같아서 순서도 그대로다.

   수성 중인 리더는 부를 수 없으니 줄에서 뺀다 — 다만 이 랠리를 겨눠 이미 집결한 줄은 남긴다.
   빼면 줄은 없는데 「N번째 자리」는 그 랠리를 세는 꼴이 된다(카운터를 건 리더를 그 뒤에 수성으로 표시한 경우다). */
function svsAimed(st,en){
 var at=function(x){return x.vs===en.id;};
 return st.rallies.filter(at).length+st.log.filter(at).length;
}
/* 다음 카운터가 상대 도착 몇 초 뒤를 겨누는가 */
function svsAimOff(st,en){return Math.round((st.gap+svsAimed(st,en)*st.stagger)*10)/10;}
function svsCounter(st,en,now){
 var land=svsLand(en), shift=svsAimed(st,en)*st.stagger*SVS_MS, target=land+st.gap*SVS_MS+shift;
 var mineOf=function(c){return function(x){return x.vs===en.id&&x.city===c.id;};};   // 이 랠리를 겨눈 그 리더의 카운터
 var rows=svsLeads(st,"us").filter(function(c){
  return c.id!==st.hold||st.rallies.some(mineOf(c))||st.log.some(mineOf(c));
 }).map(function(c){
  var m=svsMarch(st,c), start=svsStartFor(target,m), first=start-shift, wait=(start-now)/SVS_MS, end=first+SVS_GO*SVS_MS;
  var mine=mineOf(c);
  var tied=function(x,at){return x.city===c.id&&x.vs!==en.id&&at>=end;};           // 그 리더를 그때 묶어 둔 다른 랠리
  var live=st.rallies.filter(mine)[0]||null;
  var past=live?null:st.log.filter(mine)[0]||null;   // 상대보다 먼저 도착해 먼저 기록으로 내려간 카운터
  var done=!!(live||past);
  var busy=!done&&svsBusy(st,c.id,now);
  var fold=svsState((first-en.t0)/SVS_MS)==="late"||
   st.rallies.some(function(r){return tied(r,svsLand(r));})||
   st.log.some(function(g){return tied(g,g.land);});
  return {id:c.id,name:c.name,tag:c.tag,march:m,start:start,wait:wait,
          state:done?"done":busy?"busy":svsState(wait),fold:fold,
          ifNow:(now+(SVS_GATHER+m)*SVS_MS-land)/SVS_MS,
          done:live?live.id:null,delta:live?(svsLand(live)-land)/SVS_MS:past?(past.land-land)/SVS_MS:null};
 });
 return rows.filter(function(w){return !w.fold;}).sort(function(p,q){return p.start-q.start;})
  .concat(rows.filter(function(w){return w.fold;}).sort(function(p,q){return q.start-p.start;}));
}

/* ── 카운터 가능 표 ────────────────────────────────────────────────────
   전투 전에 보는 표. 상대 리더가 랠리를 건 순간을 0 으로 놓고, 우리 리더가 몇 초 뒤에 집결해야 간격을 맞추는가.
   양쪽 집결이 같은 5분이라 행군 차이만 남는다 — 지도와 행군 시간만으로 정해진다(시각이 안 든다).
     wait   상대 행군 − 우리 행군 + 간격. 0 이하면 같이 걸어도 늦는다
     state  상대가 건 그 순간의 줄 상태(svsState) — late 면 그 랠리 카드에서 처음부터 접히는 리더다
     best   가장 빨라도 상대 도착 몇 초 뒤에 도착하는가
   행은 우리 리더, 열은 상대 리더. 둘 다 행군이 짧은 순. */
function svsMatrix(st){
 var side=function(ls){
  return ls.map(function(c){return {id:c.id,name:c.name,tag:c.tag,march:svsMarch(st,c),est:c.march==null,src:c.march!=null?"set":svsAutoSrc(c.x,c.y)};})
   .sort(function(p,q){return p.march-q.march;});
 };
 var us=side(svsCallable(st)), en=side(svsLeads(st,"en"));   // 수성 중인 리더는 행에서 뺀다
 return {us:us,en:en,cells:us.map(function(u){return en.map(function(e){
  var w=e.march-u.march+st.gap;
  return {wait:w,state:svsState(w),best:Math.max(st.gap,u.march-e.march)};});})};
}

/* ── 동시 도착 ─────────────────────────────────────────────────────────
   고른 우리 리더들이 같은 순간(또는 stagger 초 간격)에 도착하려면 누가 몇 초 뒤에 집결해야 하는가.
   행군이 가장 긴 리더가 먼저 집결하고 먼저 도착한다. j 번째 도착 = 첫 도착 + j × 간격.
     off      첫 집결로부터 몇 초 뒤에 집결을 시작하는가
     landOff  첫 도착으로부터 몇 초 뒤에 도착하는가 */
function svsSyncPlan(st,ids,stagger){
 var cs=[];
 ids.forEach(function(id){
  var c=svsCity(st,id);
  if(c&&c.side==="us"&&c.id!==st.hold)cs.push({id:c.id,name:c.name,tag:c.tag,march:svsMarch(st,c),pets:svsCityPets(st,c)});
 });
 // 착탄 순서 — 기본은 행군이 긴 리더가 먼저. 사용자가 순서를 바꿨으면(order="manual") 고른 순서 그대로다
 if(st.order!=="manual")cs.sort(function(p,q){return q.march-p.march;});
 var s=stagger||0, k=svsLag(cs.map(function(c){return c.march;}),s);
 // off = 가장 먼저 여는 리더로부터 몇 초 뒤에 집결을 여는가. 행군 순이면 (첫 행군 − 내 행군) + j × 간격 과 같다
 return cs.map(function(c,j){c.off=k-(c.march-j*s);c.landOff=j*s;return c;});
}
/* max_j(행군_j − j × 간격) — 첫 도착이 첫 집결보다 (집결 + 이 값)초 뒤다 */
function svsLag(marches,s){
 return marches.reduce(function(k,m,j){return Math.max(k,m-j*s);},marches.length?marches[0]:0);
}
/* 동시 도착을 시작한다 — 첫 리더의 집결을 지금 연 것으로 치고, 첫 도착 목표 시각을 못 박는다.
   그 뒤로는 행군을 보정해도 목표 시각은 그대로이고 각자의 집결 시각이 다시 계산된다. */
function svsSyncStart(st,now){
 var plan=svsSyncPlan(st,st.pick,st.stagger);
 if(plan.length<2||!svsCallFree(st,plan,now)||plan.some(function(p){return svsBusy(st,p.id,now);}))return null;
 var first=svsSyncFirst(plan);
 var land=now+(SVS_GATHER+first.march+first.off-first.landOff)*SVS_MS;   // = 지금 + 집결 + max_j(행군_j − j × 간격)
 var cl=svsCallPush(st,{land:land,stagger:st.stagger||0,kind:"first",vs:null,
          items:plan.map(function(p){return {id:p.id,goal:land+p.landOff*SVS_MS,delta:null};})});
 svsTrigger(st,{city:first.id,goal:land+first.landOff*SVS_MS},now);
 return cl;
}
/* ── 여러 콜 (2026-12-09) ────────────────────────────────────────────────
   콜은 동시에 여럿 설 수 있다(A · B · …). 한 리더는 한 번에 한 콜에만 든다 — 아직 도착하지 않은 그 리더의 줄이 있으면 다른 콜에 못 넣는다. */
function svsCallOf(st,cid){
 var cs=st.calls||[];
 if(cid&&typeof cid==="object")return cs.indexOf(cid)>=0?cid:null;
 if(cid==null||cid==="")return cs.length?cs[0]:null;
 for(var i=0;i<cs.length;i++)if(cs[i].cid===cid)return cs[i];
 return null;
}
/* 다음 콜 이름표 — 서 있는 콜이 안 쓰는 가장 앞 글자. 다 찼으면 null */
function svsNextCid(st){
 for(var i=0;i<SVS_CIDS.length;i++)if(!svsCallOf(st,SVS_CIDS.charAt(i)))return SVS_CIDS.charAt(i);
 return null;
}
/* 그 리더가 지금 어느 콜에 묶여 있는가(콜 이름표 · 없으면 null) — 그 콜의 줄이 아직 끝나지 않았다(랠리가 도착하지 않았다) */
function svsInCall(st,id,now){
 for(var i=0;i<st.calls.length;i++){
  var cl=st.calls[i];
  for(var j=0;j<cl.items.length;j++){
   var it=cl.items[j];
   if(it.id!==id||it.delta!=null)continue;
   var live=st.rallies.filter(function(r){return r.city===id&&r.goal===it.goal;})[0];
   if(!live||svsPhase(live,now)!=="landed")return cl.cid;
  }
 }
 return null;
}
/* 이 계획으로 새 콜을 세울 수 있는가 — 콜 자리가 남았고, 계획의 리더가 다른 콜에 묶여 있지 않다 */
function svsCallFree(st,plan,now){
 return !!svsNextCid(st)&&!plan.some(function(p){return svsInCall(st,p.id,now);});
}
/* 콜을 세운다 — 이름표를 붙이고, 고른 목록 · 착탄 순서를 비운다(다음 콜은 처음부터 고른다) */
function svsCallPush(st,cl){
 cl.cid=svsNextCid(st);
 st.calls.push(cl);
 st.pick=[];st.order="march";
 return cl;
}
/* 콜을 끝낸다(이미 건 랠리는 그대로 둔다) */
function svsCallDrop(st,cid){
 var cl=svsCallOf(st,cid);
 if(!cl)return false;
 st.calls=st.calls.filter(function(c){return c!==cl;});
 return true;
}
/* 상대 랠리 rid 가 든 연집의 마지막 도착(상대 랠리 id). 상대 랠리가 아니면 그대로 돌려준다 */
function svsWaveLast(st,rid){
 var ch=svsChain(st), x=ch.by[rid];
 if(!x||x.side!=="en")return rid;
 var w=ch.waves[x.wave];
 return w.items[w.items.length-1].id;
}
/* 카운터 콜을 그 상대 연집의 지금 마지막 도착 뒤로 옮긴다 — 상대가 연집에 랠리를 더 걸었을 때.
   옮기는 것은 **우리 콜의 첫 도착보다 먼저(같은 순간 포함) 닿는** 상대뿐이다 — 그보다 늦게 닿는 상대는
   이 콜이 받은 뒤에 오는 것이라(역카운터) 이 콜의 일이 아니다(2026-12-10 · 상대 리더 → 카렐 조).
   아직 아무도 열지 않은 콜만 옮긴다(이미 연 랠리는 못 옮긴다 — 그때는 false). 옮겼으면 true */
function svsCallRekey(st,cid){
 var cl=svsCallOf(st,cid);
 if(!cl||cl.kind!=="counter"||!cl.vs||!svsRally(st,cl.vs))return false;
 var ch=svsChain(st), x=ch.by[cl.vs];
 if(!x||x.side!=="en")return false;
 var ids=ch.waves[x.wave].items.map(function(i){return i.id;}), last=cl.vs, land=cl.land;
 for(var i=ids.indexOf(cl.vs)+1;i<ids.length;i++){
  var nx=svsRally(st,ids[i]);
  if(svsLand(nx)>land)break;
  last=ids[i];land=svsCounterLand(st,nx);
 }
 if(last===cl.vs)return false;
 var opened=cl.items.some(function(it){
  return it.delta!=null||st.rallies.some(function(r){return r.city===it.id&&r.goal===it.goal;});});
 if(opened)return false;
 var en=svsRally(st,last), target=svsCounterLand(st,en);
 svsCallNudge(st,(target-cl.land)/SVS_MS,cl);
 cl.vs=last;
 return true;
}
/* 아직 아무도 열지 않은 카운터 콜을 전부 다시 맞춘다 — 상대가 랠리를 건 직후에 부른다. 옮긴 콜의 이름표 목록 */
function svsRekeyAll(st){
 return st.calls.filter(function(cl){return svsCallRekey(st,cl);}).map(function(cl){return cl.cid;});
}
/* 대기 콜 — 고른 리더와 착탄 순서를 세워 둔다. 고른 목록은 비운다(대기 콜이 그 리더들을 들고 있다) */
function svsWaitSet(st){
 var plan=svsSyncPlan(st,st.pick,st.stagger);
 if(!plan.length)return null;
 st.wait={ids:plan.map(function(p){return p.id;}),order:st.order==="manual"?"manual":"march"};
 st.pick=[];st.order="march";
 return st.wait;
}
function svsWaitClear(st){var had=!!st.wait;st.wait=null;return had;}
/* 상대 랠리 rid 가 걸리면 대기 콜을 카운터 콜로 바꾼다 — 그 연집의 마지막 도착 뒤를 겨눈다.
   못 걸면(누가 3초 안에 열어야 하거나 · 다른 콜에 묶였으면) null 이고 대기 콜은 그대로 남는다. 고른 목록은 건드리지 않는다 */
function svsWaitFire(st,rid,now){
 var en=st.wait?svsRally(st,rid):null;
 if(!en||en.side!=="en")return null;
 var last=svsRally(st,svsWaveLast(st,rid)), pick=st.pick, order=st.order;
 st.pick=st.wait.ids.slice(); st.order=st.wait.order;
 var cl=svsCallStart(st,svsCounterLand(st,last),now,{kind:"counter",vs:last.id});
 st.pick=pick; st.order=order;
 if(cl){if(st.wait.grp)cl.grp=st.wait.grp;st.wait=null;}
 return cl;
}
/* ── 랠리 조 (2026-12-09) ────────────────────────────────────────────────
   우리 랠리 리더를 착탄 순서대로 묶어 둔 것. 조의 순서가 곧 착탄 순서다(콜을 걸 때 order = "manual").
   콜을 걸 때 고른 목록(pick)을 빌려 쓰고 돌려준다 — 리더 고르기에 만들던 목록은 그대로 남는다.
   조 안에서 지금 못 쓰는 리더(수성 · 다른 콜에 묶임 · 다른 랠리 중)는 빼고 걸고, 뺀 리더를 out 으로 돌려준다(화면이 경고한다). */
function svsGroup(st,gid){
 for(var i=0;i<st.groups.length;i++)if(st.groups[i].id===gid)return st.groups[i];
 return null;
}
function svsGroupAdd(st,name){
 if(st.groups.length>=SVS_GROUP_MAX)return null;
 var g={id:svsId(st,"g"),name:svsText(name,SVS_NAME_MAX),ids:[]};
 st.groups.push(g);
 return g;
}
function svsGroupDel(st,gid){
 var n=st.groups.length;
 st.groups=st.groups.filter(function(g){return g.id!==gid;});
 st.cities.forEach(function(c){if(c.grp===gid)c.grp=null;});   // 그 조로 이어 둔 상대 리더는 「없음」 으로
 return st.groups.length<n;
}
function svsGroupName(st,gid,name){
 var g=svsGroup(st,gid);
 if(!g)return false;
 g.name=svsText(name,SVS_NAME_MAX);
 return true;
}
/* 조에 리더를 넣는다(맨 뒤에) — 지도에 있는 우리 랠리 리더만 · 이미 들었으면 그대로 */
function svsGroupPut(st,gid,id){
 var g=svsGroup(st,gid), c=svsCity(st,id);
 if(!g||!c||c.side!=="us"||!c.lead||g.ids.indexOf(id)>=0)return false;
 g.ids.push(id);
 return true;
}
function svsGroupOut(st,gid,id){
 var g=svsGroup(st,gid), i=g?g.ids.indexOf(id):-1;
 if(i<0)return false;
 g.ids.splice(i,1);
 return true;
}
/* 조 안에서 순서 바꾸기 — d = −1 앞으로 · +1 뒤로 */
function svsGroupMove(st,gid,id,d){
 var g=svsGroup(st,gid), i=g?g.ids.indexOf(id):-1, j=i+d;
 if(i<0||j<0||j>=g.ids.length)return false;
 g.ids[i]=g.ids[j];g.ids[j]=id;
 return true;
}
/* 리더를 모든 조에서 뺀다 — 도시를 지웠거나 · 상대 편으로 바꿨거나 · 리더 표시를 껐을 때 */
function svsUngroup(st,id){
 st.groups.forEach(function(g){g.ids=g.ids.filter(function(p){return p!==id;});});
}
/* 조에서 지금 쓸 수 있는 리더와 못 쓰는 리더. out[].why = "hold" 수성 · "call" 다른 콜에 묶임(cid) · "busy" 다른 랠리 중 */
function svsGroupFree(st,gid,now){
 var g=svsGroup(st,gid), ids=[], out=[];
 (g?g.ids:[]).forEach(function(id){
  var c=svsCity(st,id);
  if(!c||c.side!=="us"||!c.lead)return;
  var cid=svsInCall(st,id,now);
  if(id===st.hold)out.push({id:id,why:"hold"});
  else if(cid)out.push({id:id,why:"call",cid:cid});
  else if(svsBusy(st,id,now))out.push({id:id,why:"busy"});
  else ids.push(id);
 });
 return {ids:ids,out:out};
}
/* 조로 콜을 건다 — kind = "counter"(rid 상대 랠리 · 그 연집의 맨 뒤 + 다음 카운터 자리) · "now"(준비 시간 뒤) · "at"(land0).
   돌려주는 값 {cl, ids, out, land} — cl 이 null 이면 못 건 것이다(쓸 리더 없음 · 3초 안에 열어야 함 · 콜 자리 없음).
   착탄 순서는 조의 순서 그대로다. 고른 목록(pick · order)은 건드리지 않는다. */
function svsGroupCall(st,gid,kind,now,rid,land0){
 var f=svsGroupFree(st,gid,now), res={cl:null,ids:f.ids,out:f.out,land:null,vs:null};
 if(!svsGroup(st,gid)||!f.ids.length)return res;
 var pick=st.pick, order=st.order;
 st.pick=f.ids.slice(); st.order="manual";
 if(kind==="counter"){
  var en=rid?svsRally(st,rid):null;
  if(en&&en.side==="en"){var last=svsRally(st,svsWaveLast(st,en.id));res.vs=last.id;res.land=svsCounterLand(st,last);}
 }else if(kind==="now")res.land=svsCallNowLand(st,now);
 else res.land=typeof land0==="number"?land0:null;
 if(res.land!=null)res.cl=svsCallStart(st,res.land,now,{kind:kind,vs:res.vs});
 st.pick=pick; st.order=order;
 if(res.cl)res.cl.grp=gid;
 return res;
}
/* 조를 대기 콜로 세운다 — 상대가 랠리를 걸면 그 연집 맨 뒤의 카운터 콜로 선다(svsWaitFire). 지금 쓸 수 있는 리더만 싣는다 */
function svsGroupWait(st,gid,now){
 var f=svsGroupFree(st,gid,now);
 if(!svsGroup(st,gid)||!f.ids.length)return {wait:null,ids:f.ids,out:f.out};
 st.wait={ids:f.ids.slice(),order:"manual",grp:gid};
 return {wait:st.wait,ids:f.ids,out:f.out};
}
/* ── 상대 리더 → 카운터 조 (2026-12-10) ──────────────────────────────────
   상대 랠리 리더마다 「이 리더가 걸면 받을 우리 조」를 이어 둔다(cities[].grp — 상대 랠리 리더에만).
   그 리더의 트리거를 누르면 화면이 그 조의 카운터 콜을 바로 건다(svsGroupCall kind "counter"). 한 조를 여러 상대에 이어도 된다. */
function svsEnemyGroup(st,id){
 var c=id?svsCity(st,id):null;
 return c&&c.side==="en"&&c.lead&&c.grp&&svsGroup(st,c.grp)?c.grp:null;
}
/* 이어 두기 — gid 가 없거나 빈 값이면 푼다. 상대 랠리 리더 · 있는 조만 받는다 */
function svsSetEnemyGroup(st,id,gid){
 var c=svsCity(st,id);
 if(!c||c.side!=="en"||!c.lead)return false;
 if(gid&&!svsGroup(st,gid))return false;
 c.grp=gid||null;
 return true;
}
/* 이 조로 이어 둔 상대 리더들 */
function svsGroupFoes(st,gid){
 return st.cities.filter(function(c){return svsEnemyGroup(st,c.id)===gid;});
}
/* 그 상대 연집의 맨 뒤를 이미 받고 있는 그 조의 카운터 콜(아직 아무도 안 열었으면 svsRekeyAll 이 새 맨 뒤로 옮겨 둔 콜) — 없으면 null */
function svsGroupAims(st,gid,rid){
 var last=svsWaveLast(st,rid);
 for(var i=0;i<st.calls.length;i++){var cl=st.calls[i];if(cl.grp===gid&&cl.kind==="counter"&&cl.vs===last)return cl;}
 return null;
}
/* 콜이 다른 것과 부딪히는가 — overlap = 도착 구간(첫 도착 ~ 마지막 도착)이 겹치는 다른 콜 · order = 카운터 콜이 받는 상대 도착과
   우리 첫 도착 사이에 닿는 다른 상대 랠리(그 랠리가 먼저 성에 닿아 순서가 바뀐다) */
function svsCallClash(st,cl){
 var span=function(c){var g=c.items.map(function(it){return it.delta!=null?it.goal+it.delta*SVS_MS:it.goal;});
  return [Math.min.apply(null,g),Math.max.apply(null,g)];};
 var me=span(cl), en=cl.vs?svsRally(st,cl.vs):null, out={overlap:[],order:[]};
 st.calls.forEach(function(o){if(o===cl)return;var b=span(o);if(b[0]<=me[1]&&me[0]<=b[1])out.overlap.push(o.cid);});
 if(en)st.rallies.forEach(function(r){
  if(r.side!=="en"||r.id===en.id)return;
  var t=svsLand(r);
  if(t>svsLand(en)&&t<me[0])out.order.push(r.id);
 });
 return out;
}
/* 계획에서 가장 먼저 집결을 여는 리더(off 가 0 인 첫 리더) — 행군 순이면 맨 앞 리더다 */
function svsSyncFirst(plan){
 for(var j=0;j<plan.length;j++)if(plan[j].off===0)return plan[j];
 return plan[0];
}
/* ── 랠리 콜 ───────────────────────────────────────────────────────────
   시각 산수만 하는 순수 함수다. marches = 착탄 순서대로의 행군(초), gap = 착탄 간격(초), gather = 집결(초 · 기본 5분).
   앱은 집결을 5분으로 고정하지만(사용자 결정), 함수는 집결을 인자로 받아 다른 집결 시간으로도 검산할 수 있게 둔다. */
function svsFirstLand(now,marches,leadIn,gap,gather){
 var R=gather==null?SVS_GATHER:gather, t=now;
 marches.forEach(function(m,i){t=Math.max(t,now+(leadIn+R+m-i*gap)*SVS_MS);});
 return Math.ceil(t/SVS_MS)*SVS_MS;
}
/* 첫 도착이 정해지면 리더마다 — 도착 = 첫 도착 + i × 간격 · 출발 = 도착 − 행군 · 집결 시작 = 출발 − 집결 */
function svsCallSlots(land0,marches,gap,gather){
 var R=gather==null?SVS_GATHER:gather;
 return marches.map(function(m,i){
  var land=land0+i*gap*SVS_MS, dep=land-m*SVS_MS;
  return {land:land,depart:dep,open:dep-R*SVS_MS};
 });
}
/* 누군가 SVS_MIN_OPEN 초 안에 열어야 하는가 — 그런 콜은 막는다 */
function svsTooSoon(slots,now){
 return slots.some(function(s){return s.open<now+SVS_MIN_OPEN*SVS_MS;});
}
/* 막혔을 때 제안하는 가장 이른 첫 도착 — 준비 시간을 최소 개설 여유로 둔 「지금」 콜과 같다 */
function svsEarliest(now,marches,gap,gather){return svsFirstLand(now,marches,SVS_MIN_OPEN,gap,gather);}

/* 고른 리더(st.pick)로 콜을 건다 — 첫 도착 land0 은 정해서 넘긴다(지금 · 시각 지정 · 카운터).
   o = {kind, vs}. 콜 자리가 없거나 · 고른 리더가 다른 콜에 묶였거나 · 고른 리더가 없거나 · 누가 SVS_MIN_OPEN 초 안에 열어야 하면 null.
   첫 리더를 지금 여는 동시 도착(svsSyncStart)과 달리 아무 랠리도 시작하지 않는다 — 리더가 열면 「열었음」을 누른다. */
function svsCallStart(st,land0,now,o){
 o=o||{};
 var plan=svsSyncPlan(st,st.pick,st.stagger);
 if(!plan.length||typeof land0!=="number"||!isFinite(land0)||!svsCallFree(st,plan,now))return null;
 var slots=svsCallSlots(land0,plan.map(function(p){return p.march;}),st.stagger||0);
 if(svsTooSoon(slots,now))return null;
 var en=o.vs?svsRally(st,o.vs):null;
 return svsCallPush(st,{land:land0,stagger:st.stagger||0,kind:o.kind==="now"||o.kind==="counter"?o.kind:"at",vs:en?en.id:null,
          items:plan.map(function(p,j){return {id:p.id,goal:slots[j].land,delta:null};})});
}
/* 고른 리더로 지금 콜을 걸면 첫 도착이 언제인가 */
function svsCallNowLand(st,now){
 var plan=svsSyncPlan(st,st.pick,st.stagger);
 return plan.length?svsFirstLand(now,plan.map(function(p){return p.march;}),st.leadIn,st.stagger||0):null;
}
/* 카운터 콜의 첫 도착 — 상대 도착 + 다음 카운터 자리(간격 + 연집 간격 × 이미 건 카운터 수) */
function svsCounterLand(st,en){return svsLand(en)+svsAimOff(st,en)*SVS_MS;}
/* 콜 하나(cid · 없으면 첫 콜)를 dt 초 민다 — 목표 도착이 전부 같이 움직인다. 이미 연 리더의 랠리는 그대로라 차이만 바뀐다 */
function svsCallNudge(st,dt,cid){
 var cl=svsCallOf(st,cid);
 if(!cl||!dt)return false;
 var d=dt*SVS_MS;
 cl.items.forEach(function(it){
  st.rallies.forEach(function(r){if(r.city===it.id&&r.goal===it.goal)r.goal+=d;});
  it.goal+=d;
  if(it.delta!=null)it.delta-=dt;
 });
 cl.land+=d;
 return true;
}
/* 착탄 순서 바꾸기 — id 를 d 칸(−1 위 · +1 아래) 옮긴다. 처음 바꾸면 지금 보이는 순서(행군 순)를 그대로 받아 manual 로 바뀐다 */
function svsPickMove(st,id,d){
 var ids=svsSyncPlan(st,st.pick,st.stagger).map(function(p){return p.id;}), i=ids.indexOf(id), j=i+d;
 if(i<0||j<0||j>=ids.length)return false;
 ids[i]=ids[j];ids[j]=id;
 st.pick=ids.concat(st.pick.filter(function(p){return ids.indexOf(p)<0;}));
 st.order="manual";
 return true;
}
/* 리더 카운트다운의 단계 — w = svsSyncRows 의 한 줄, r = 그 리더가 실제로 연 랠리(없으면 null).
   wait 대기(SVS_CALL_WAIT 초 넘게) · soon 곧 · ready 준비(SVS_SOON 초 안) · open 지금 열기(SVS_OPEN_GRACE 초 유예)
   fill 집결 중 · march 행군 중 · landed 도착. t = 그 단계에서 보여 줄 남은 초(다음 순간까지). */
function svsCallPhase(w,r,now){
 var dep=r?svsDepart(r):w.start+SVS_GATHER*SVS_MS, land=r?svsLand(r):w.goal;
 if(w.state==="done"&&!r)return {ph:"landed",t:0};   // 연 랠리가 이미 기록으로 내려갔다
 if(now>=land)return {ph:"landed",t:0};
 if(now>=dep)return {ph:"march",t:(land-now)/SVS_MS};
 if(w.state==="done")return {ph:"fill",t:(dep-now)/SVS_MS};
 var d=(w.start-now)/SVS_MS;
 if(d>SVS_CALL_WAIT)return {ph:"wait",t:d};
 if(d>SVS_SOON)return {ph:"soon",t:d};
 if(d>0)return {ph:"ready",t:d};
 if(d>=-SVS_OPEN_GRACE)return {ph:"open",t:0};
 return {ph:"fill",t:(dep-now)/SVS_MS};
}
/* 시각 입력 → 하루 중 초. 「15:30」 「15:30:45」 「1530」 「153045」 「9:05」 를 받는다. 못 읽으면 null */
function svsParseClock(text){
 var s=String(text==null?"":text).trim();
 var m=/^(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?$/.exec(s)||/^(\d{1,2})(\d{2})(\d{2})?$/.exec(s);
 if(!m)return null;
 var g=m.slice(1), h=+g[0], mi=+g[1], se=g[2]?+g[2]:0, t=(h*60+mi)*60+se;
 return mi<60&&se<60&&t<SVS_DAY?t:null;
}
/* 하루 중 초(게임 시각 UTC) → 이 기기 시계의 ms. 이미 SVS_AT_PAST 초 넘게 지났으면 다음 날이다. clock = 시계 보정(초) */
function svsAtLand(now,sod,clock){
 var day=SVS_DAY*SVS_MS, g=now+(clock||0)*SVS_MS, t=Math.floor(g/day)*day+sod*SVS_MS;
 if(t<g-SVS_AT_PAST*SVS_MS)t+=day;
 return t-(clock||0)*SVS_MS;
}

/* 그 콜(cid · 없으면 첫 콜)의 마지막 도착 목표 시각. 콜이 없으면 null */
function svsSyncEnd(st,cid){
 var cl=svsCallOf(st,cid);
 return cl?cl.items.reduce(function(t,it){return Math.max(t,it.goal);},cl.land):null;
}
/* 진행 중인 콜(cid · 없으면 첫 콜)의 줄 — 카운터 줄과 같은 모양이다 */
function svsSyncRows(st,now,cid){
 var cl=svsCallOf(st,cid);
 if(!cl)return [];
 var rows=[];
 cl.items.forEach(function(it){
  var c=svsCity(st,it.id);
  if(!c)return;
  var goal=it.goal, m=svsMarch(st,c);
  var live=st.rallies.filter(function(r){return r.city===it.id&&r.goal===goal;})[0]||null;
  var done=!!live||it.delta!=null;   // 랠리가 기록으로 내려간 뒤에도 「집결함」이다
  var start=svsStartFor(goal,m), wait=(start-now)/SVS_MS;
  var busy=!done&&svsBusy(st,it.id,now);
  rows.push({id:it.id,name:c.name,tag:c.tag,march:m,pets:svsCityPets(st,c),set:c.march!=null,goal:goal,start:start,wait:wait,
             state:done?"done":busy?"busy":svsState(wait),
             ifNow:(now+(SVS_GATHER+m)*SVS_MS-goal)/SVS_MS,
             done:live?live.id:null,delta:live?(svsLand(live)-goal)/SVS_MS:it.delta});
 });
 return rows;
}

/* ── 캐슬 도착 순서 ────────────────────────────────────────────────────
   트래커에 있는 랠리(도착하고 KEEP 초 안의 것까지)를 도착이 이른 순으로 세운다. 같은 순간이면 상대가 먼저다.
   이름은 전부 도착 순서로만 붙인다 — 어느 랠리가 이기는지, 지금 성을 누가 쥐고 있는지는 보지 않는다.
     연집       같은 편 도착이 사이에 반대편 도착 없이 이어지는 묶음(wave). pos/of = 그 안의 몇 번째 / 몇 개
     role      open 맨 앞 묶음의 첫 도착 · chain 연집의 둘째부터 · counter 상대 도착 바로 다음의 우리 도착 · recounter 우리 도착 바로 다음의 상대 도착
     since     바로 앞 도착보다 몇 초 뒤인가(맨 앞은 null)
     next      이 도착 뒤에 처음 오는 반대편 도착(없으면 null), nextGap = 그때까지 몇 초
               상대 도착의 next = 그것을 받는 우리 랠리 · 우리 도착의 next = 그것을 받는 상대 랠리(역카운터)
     bare      맨 뒤 묶음이 상대면 그 묶음 — 그 뒤에 도착하는 우리 랠리가 없다
     sumLast   상대 묶음마다 「마지막 도착 → 우리 다음 도착」 을 더한 초 · sumFirst 는 첫 도착부터 센 것 · multi = 둘이 다를 수 있다(연집이 있다) */
function svsChain(st){
 var rs=st.rallies.map(function(r){return {id:r.id,side:r.side,name:r.name,tag:r.tag,land:svsLand(r)};});
 rs.sort(function(p,q){return (p.land-q.land)||((p.side==="en"?0:1)-(q.side==="en"?0:1));});
 var waves=[],by=Object.create(null),sumLast=0,sumFirst=0,multi=false,covered=0;
 rs.forEach(function(x){
  var w=waves.length?waves[waves.length-1]:null;
  if(!w||w.side!==x.side){w={side:x.side,items:[]};waves.push(w);}
  w.items.push(x);
 });
 waves.forEach(function(w,k){
  var nx=k+1<waves.length?waves[k+1].items[0]:null, pv=k?waves[k-1]:null, n=w.items.length;
  w.next=nx;
  w.gapLast=nx?(nx.land-w.items[n-1].land)/SVS_MS:null;
  w.gapFirst=nx?(nx.land-w.items[0].land)/SVS_MS:null;
  w.items.forEach(function(x,j){
   var before=j?w.items[j-1]:pv?pv.items[pv.items.length-1]:null;
   x.wave=k; x.pos=j+1; x.of=n;
   x.role=j?"chain":!pv?"open":x.side==="us"?"counter":"recounter";
   x.since=before?(x.land-before.land)/SVS_MS:null;
   x.next=nx; x.nextGap=nx?(nx.land-x.land)/SVS_MS:null;
   by[x.id]=x;
  });
  if(w.side==="en"&&nx){sumLast+=w.gapLast;sumFirst+=w.gapFirst;covered++;if(n>1)multi=true;}
 });
 var tail=waves.length?waves[waves.length-1]:null;
 return {items:rs,waves:waves,by:by,bare:tail&&tail.side==="en"?tail:null,covered:covered,sumLast:sumLast,sumFirst:sumFirst,multi:multi};
}

/* ── 표기 ──────────────────────────────────────────────────────────────── */
function svsPad(n){return (n<10?"0":"")+n;}
/* 남은 시간 m:ss — 올림이라 0:00 은 정말 지났을 때만 나온다 */
function svsMs(sec){
 var s=Math.max(0,Math.ceil(sec));
 return Math.floor(s/60)+":"+svsPad(s%60);
}
/* 카운트다운 — SOON 초 아래로는 0.1초 단위 */
function svsCd(sec){
 if(sec<=0)return "0:00";
 return sec<SVS_SOON?(Math.ceil(sec*10)/10).toFixed(1):svsMs(sec);
}
/* 부호 붙은 초 (+2.0 / −1.5) */
function svsSigned(sec){
 var v=Math.round(sec*10)/10;
 return (v<0?"−":"+")+Math.abs(v).toFixed(1);
}
function svsUtc(ms){
 var d=new Date(ms);
 return svsPad(d.getUTCHours())+":"+svsPad(d.getUTCMinutes())+":"+svsPad(d.getUTCSeconds());
}

/* ── 저장값 정리 ───────────────────────────────────────────────────────
   저장소·붙여넣기에서 읽은 값은 전부 여기를 거친다. 모르는 값은 버리고, 범위는 자르고,
   한 칸에 도시 둘이 겹치면 뒤의 것을 버린다. 통째로 못 읽으면 빈 상태를 돌려준다. */
function svsClean(d){
 var st=svsNewState();
 if(!d||typeof d!=="object")return st;
 var num=function(v,lo,hi,def){var n=+v;return v!==null&&v!==""&&isFinite(n)?svsClamp(n,lo,hi):def;};
 var tenth=function(v){return Math.round(v*10)/10;};
 var maxSeq=function(id){var n=+String(id).slice(1);if(n>st.seq)st.seq=n;};
 st.name=svsText(d.name,SVS_TITLE_MAX);
 st.buff=Math.round(num(d.buff,0,SVS_BUFF_MAX,SVS_BUFF_DEF));
 st.pets=d.pets===true;
 st.gap=tenth(num(d.gap,0,SVS_GAP_MAX,SVS_GAP));
 st.stagger=tenth(num(d.stagger,0,SVS_STAGGER_MAX,SVS_STAGGER_DEF));   // 필드가 없는 옛 저장값만 기본값 — 저장된 0 은 0 그대로다
 st.order=d.order==="manual"?"manual":"march";
 st.leadIn=Math.round(num(d.leadIn,SVS_MIN_OPEN,SVS_LEADIN_MAX,SVS_LEADIN));
 st.clock=tenth(num(d.clock,-SVS_CLOCK_MAX,SVS_CLOCK_MAX,0));

 var ids=Object.create(null),cells=Object.create(null),fresh=[];   // 원형 없는 표 — "constructor" 같은 이름이 있는 것으로 읽히지 않게
 (Array.isArray(d.cities)?d.cities:[]).forEach(function(c){
  if(!c||typeof c!=="object"||st.cities.length>=SVS_CITY_MAX)return;
  var x=c.x,y=c.y;   // 숫자만 받는다 — +null 은 0 이라 좌표 없는 도시가 (0,0) 에 선다
  if(!svsFree(x,y)||cells[x+","+y])return;
  cells[x+","+y]=true;
  var city={id:null,side:c.side==="en"?"en":"us",name:svsText(c.name,SVS_NAME_MAX),tag:svsText(c.tag,SVS_TAG_MAX),
            x:x,y:y,lead:c.lead!==false,march:svsMarchIn(c.march),
            pets:typeof c.pets==="boolean"&&c.pets!==st.pets?c.pets:null,   // 옛 저장값(필드 없음)은 전체 기본값을 따른다
            grp:typeof c.grp==="string"?c.grp:null};                    // 상대 리더 → 카운터 조 — 조를 읽은 뒤에 거른다
  if(typeof c.id==="string"&&/^c\d{1,9}$/.test(c.id)&&!ids[c.id]){city.id=c.id;ids[c.id]=true;maxSeq(c.id);}
  else fresh.push(city);
  st.cities.push(city);
 });
 fresh.forEach(function(c){c.id=svsId(st,"c");ids[c.id]=true;});

 var rids=Object.create(null);
 (Array.isArray(d.rallies)?d.rallies:[]).forEach(function(r){
  if(!r||typeof r!=="object")return;
  var march=svsMarchIn(r.march);
  if(typeof r.id!=="string"||!/^r\d{1,9}$/.test(r.id)||rids[r.id]||typeof r.t0!=="number"||!isFinite(r.t0)||march==null)return;
  rids[r.id]=true;maxSeq(r.id);
  st.rallies.push({id:r.id,side:r.side==="us"?"us":"en",city:typeof r.city==="string"&&ids[r.city]?r.city:null,
   name:svsText(r.name,SVS_NAME_MAX),tag:svsText(r.tag,SVS_TAG_MAX),t0:r.t0,march:march,
   vs:typeof r.vs==="string"?r.vs:null,
   vsLand:typeof r.vsLand==="number"&&isFinite(r.vsLand)?r.vsLand:null,
   goal:typeof r.goal==="number"&&isFinite(r.goal)?r.goal:null});
 });
 st.rallies.forEach(function(r){if(r.vs&&!rids[r.vs])r.vs=null;});

 var ours=function(id){   // 지도에 있는 우리 랠리 리더인가
  var c=typeof id==="string"&&ids[id]?svsCity(st,id):null;
  return !!c&&c.side==="us"&&c.lead;
 };
 st.hold=ours(d.hold)?d.hold:null;
 var free=function(id){return ours(id)&&id!==st.hold;};   // 수성 중인 리더는 고른 목록 · 동시 도착에 못 든다
 st.pick=(Array.isArray(d.pick)?d.pick:[]).filter(function(id,i,a){return free(id)&&a.indexOf(id)===i;});
 // 랠리 조 — 옛 저장값(필드 없음)은 빈 목록. 조원은 지도에 있는 우리 랠리 리더만(수성 중이어도 조에는 남는다)
 var gids=Object.create(null);
 (Array.isArray(d.groups)?d.groups:[]).forEach(function(g){
  if(!g||typeof g!=="object"||st.groups.length>=SVS_GROUP_MAX)return;
  var grp={id:null,name:svsText(g.name,SVS_NAME_MAX),
   ids:(Array.isArray(g.ids)?g.ids:[]).filter(function(id,i,a){return ours(id)&&a.indexOf(id)===i;})};
  if(typeof g.id==="string"&&/^g\d{1,9}$/.test(g.id)&&!gids[g.id]){grp.id=g.id;gids[g.id]=true;maxSeq(g.id);}
  st.groups.push(grp);
 });
 st.groups.forEach(function(g){if(!g.id){g.id=svsId(st,"g");gids[g.id]=true;}});
 var grpOf=function(v){return typeof v==="string"&&gids[v]?v:null;};
 st.cities.forEach(function(c){c.grp=c.side==="en"&&c.lead?grpOf(c.grp):null;});   // 옛 저장값(필드 없음) · 없는 조 · 우리 도시는 「없음」
 // 콜 — 옛 저장값(2026-12-08 까지)은 콜 하나를 sync 에 들고 있었다. 그것을 A 콜로 옮긴다
 var seen=Object.create(null), cids=Object.create(null), late=[];
 (Array.isArray(d.calls)?d.calls:d.sync?[d.sync]:[]).forEach(function(cs){
  if(!cs||typeof cs!=="object"||typeof cs.land!=="number"||!isFinite(cs.land)||!Array.isArray(cs.items)||st.calls.length>=SVS_CIDS.length)return;
  var items=[];
  cs.items.forEach(function(it){   // 한 리더는 한 콜에만 — 앞 콜이 먼저 가져간다
   if(!it||typeof it!=="object"||!free(it.id)||seen[it.id]||typeof it.goal!=="number"||!isFinite(it.goal))return;
   seen[it.id]=true;
   items.push({id:it.id,goal:it.goal,delta:typeof it.delta==="number"&&isFinite(it.delta)?it.delta:null});
  });
  if(!items.length)return;
  var kind=["now","at","counter"].indexOf(cs.kind)>=0?cs.kind:"first";
  var cl={cid:null,land:cs.land,stagger:tenth(num(cs.stagger,0,SVS_STAGGER_MAX,0)),
   kind:kind,vs:typeof cs.vs==="string"&&rids[cs.vs]?cs.vs:null,items:items};
  if(grpOf(cs.grp))cl.grp=cs.grp;
  if(typeof cs.auto==="string"&&/^r\d{1,9}$/.test(cs.auto))cl.auto=cs.auto;   // 상대 리더에 이어 둔 조가 저절로 건 콜 — 그 상대 랠리 id
  if(typeof cs.cid==="string"&&cs.cid.length===1&&SVS_CIDS.indexOf(cs.cid)>=0&&!cids[cs.cid]){cl.cid=cs.cid;cids[cl.cid]=true;}
  else late.push(cl);
  st.calls.push(cl);
 });
 late.forEach(function(cl){cl.cid=svsNextCid(st);});   // 이름표가 없거나 겹친 콜(옛 sync 포함)은 남는 앞 글자를 받는다
 if(d.wait&&typeof d.wait==="object"&&Array.isArray(d.wait.ids)){
  var wids=d.wait.ids.filter(function(id,i,a){return free(id)&&a.indexOf(id)===i;});
  if(wids.length){st.wait={ids:wids,order:d.wait.order==="manual"?"manual":"march"};if(grpOf(d.wait.grp))st.wait.grp=d.wait.grp;}
 }
 (Array.isArray(d.log)?d.log:[]).slice(0,SVS_LOG_MAX).forEach(function(g){
  if(!g||typeof g!=="object"||typeof g.land!=="number"||!isFinite(g.land))return;
  var march=svsMarchIn(g.march);
  if(march==null)return;
  var vs=typeof g.vs==="string"&&/^r\d{1,9}$/.test(g.vs)?g.vs:null;
  if(vs)maxSeq(vs);   // 기록이 가리키는 랠리 id 를 새 랠리가 다시 받으면 남의 카운터가 「집결함」으로 붙는다
  st.log.push({side:g.side==="us"?"us":"en",name:svsText(g.name,SVS_NAME_MAX),tag:svsText(g.tag,SVS_TAG_MAX),
   city:typeof g.city==="string"&&ids[g.city]?g.city:null,vs:vs,
   t0:typeof g.t0==="number"&&isFinite(g.t0)?g.t0:g.land-(SVS_GATHER+march)*SVS_MS,march:march,land:g.land,
   kind:g.kind==="counter"||g.kind==="sync"?g.kind:"",
   delta:typeof g.delta==="number"&&isFinite(g.delta)?g.delta:null});
 });
 return st;
}
/* 내보내기용 — 배치 · 설정 · 랠리 조. 진행 중인 랠리와 기록은 싣지 않는다(남의 화면에서는 뜻이 없다) */
function svsPlanOf(st){
 return {v:1,name:st.name,buff:st.buff,pets:st.pets,gap:st.gap,stagger:st.stagger,
         cities:st.cities.map(function(c){return {id:c.id,side:c.side,name:c.name,tag:c.tag,x:c.x,y:c.y,lead:c.lead,march:c.march,pets:c.pets,grp:c.grp||null};}),
         groups:st.groups.map(function(g){return {id:g.id,name:g.name,ids:g.ids.slice()};})};
}
