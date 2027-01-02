"use strict";
const STORE_URL = "https://apps.apple.com/app/id6842050020";
// 단추에서 온 설치를 App Store Connect 캠페인 "web-demo"로 센다. 친구에게 보내는 글에는 짧은 STORE_URL 을 그대로 쓴다.
const STORE_LINK = "https://apps.apple.com/app/apple-store/id6842050020?pt=129437095&ct=web-demo&mt=8";
const PLAY_URL = "https://kfh9gkfnw4-crypto.github.io/kiwoo-ai-site/play/";
const STORE_NAME = {ko:"AI 키우기 - 키우", en:"Kiwoo: Raise Your AI", ja:"Kiwoo AI育成"};
const WEB_COPY = {
  "앱에서는 48주를 키우고, 결말은 78가지예요.": ["In the app, 48 weeks lead to 78 endings.", "アプリでは48週間育てて、結末は78種類あります。"],
  "48주 전체 판은 App Store에 있어요.": ["The full 48 weeks are on the App Store.", "48週間すべて遊べる完全版はApp Storeにあります。"],
  "App Store에서 받기": ["Get it on the App Store", "App Storeで入手"],
  "App Store에서 “Kiwoo AI” 검색": ["Search “Kiwoo AI” on the App Store", "App Storeで「Kiwoo AI」を検索"],
  "카드 그림을 저장했어요.": ["Card image saved.", "カード画像を保存しました。"],
  "카드를 만들지 못했어요. 다시 눌러 주세요.": ["Could not make the card. Please try again.", "カードを作れませんでした。もう一度押してください。"],
  "데모": ["Demo", "デモ"],
  "기록": ["Records", "記録"],
  "1세대 · 8주를 함께 키워 보세요.": ["Raise your AI through its first 8 weeks.", "最初の8週間、AIを育ててみよう。"],
  "어떻게 키웠느냐에 따라 결말이 달라져요.": ["How you raise it shapes the ending.", "育て方で結末が変わります。"],
  "48주 전체 판 소개": ["About the full 48 weeks", "48週間の完全版について"],
  "데모는 여기까지예요. 앱에서는 1주 차부터 새로 키워요.": ["The demo ends here. In the app, you start fresh in Week 1.", "体験版はここまでです。アプリでは1週目から新しく育てます。"],
  "처음부터": ["New game", "はじめから"], "이어하기": ["Continue", "つづきから"],
  "이름": ["Name", "名前"], "한글 2자 · 일본어 4자 · 그 밖의 문자 6자": ["Up to 2 Korean, 4 Japanese or 6 other characters", "韓国語2文字・日本語4文字・その他6文字まで"],
  "이름 길이를 확인해 주세요.": ["Please check the name length.", "名前の長さを確認してください。"],
  "설정": ["Settings", "設定"], "언어": ["Language", "言語"], "닫기": ["Close", "閉じる"],
  "작업대": ["Workbench", "作業台"], "일정 짜기": ["Plan the week", "予定を立てる"], "대화": ["Talk", "会話"],
  "이번 주 일정": ["This week’s plan", "今週の予定"], "처음": ["First", "最初"], "다음": ["Next", "次へ"], "마지막": ["Last", "最後"],
  "빈 칸 · 활동 고르기": ["Empty · choose an activity", "空き・活動を選ぶ"],
  "공부": ["Study", "勉強"], "일": ["Work", "仕事"], "쉬기": ["Rest", "休息"],
  "활동 고르기": ["Choose an activity", "活動を選ぶ"], "이 칸 비우기": ["Clear this slot", "この枠を空ける"],
  "이 칸에 연구 예약": ["Reserve research in this slot", "この枠に研究を予約"], "연구": ["Research", "研究"],
  "연구 예약": ["Reserve research", "研究を予約"], "보유": ["Learned", "習得済み"],
  "성장 포인트": ["Growth points", "成長ポイント"], "일정 3칸을 채워 주세요.": ["Fill all three slots.", "予定を3枠とも埋めてください。"],
  "지난주와 같게": ["Repeat last week", "先週と同じ"], "무료 쉬기로 다시 짜기": ["Replan with free rest", "無料の休息で組み直す"],
  "주말 크레딧": ["End-of-week credits", "週末クレジット"], "예상 컨디션": ["Projected condition", "予想コンディション"],
  "이번 주 시작": ["Start this week", "今週を始める"], "일정 다시 짜기": ["Edit the plan", "予定を組み直す"],
  "빨리 감기": ["Fast-forward", "早送り"], "멈추기": ["Pause", "一時停止"], "결과 보기": ["See results", "結果を見る"],
  "3칸을 채우세요": ["Fill all 3 slots", "3枠を埋めてください"], "일정을 확인하세요": ["Check the plan", "予定を確認してください"],
  "더 보기": ["More", "もっと見る"], "패러디 고지": ["Parody notice", "パロディについて"],
  "이번 주 일정을 세 칸에 짜 주세요. 공부도 하고, 일도 하고, 쉬기도 할래요.": ["Please plan my three slots this week. I’d like to study, work, and rest.", "今週の予定を3枠に入れてください。勉強も仕事も休息もしたいです。"],
  "위험을 확인하고 진행": ["Accept the risk and proceed", "危険を確認して進む"],
  "선택지를 고르세요": ["Choose an option", "選択肢を選んでください"],
  "특별 자료 더 보기": ["More special materials", "特別な資料をもっと見る"],
  "수상 못 함": ["No award", "受賞なし"],
  "결정 확정": ["Confirm decision", "選択を確定"], "필수 선택을 마쳐 주세요.": ["Complete the required choices.", "必要な項目を選んでください。"],
  "선택됨": ["Selected", "選択中"], "제출 부문": ["Division", "応募部門"], "제출할 자료": ["Document to submit", "提出する資料"],
  "답을 내는 방법": ["How to answer", "回答方法"], "속도 부문": ["Speed", "速度部門"], "출처 부문": ["Evidence", "出典部門"], "주민 추천 부문": ["Neighbor recommendation", "住民推薦部門"],
  "104동 예보": ["Building 104 forecast", "104棟の予報"], "이웃 동네 홍보 카드": ["Neighboring town flyer", "隣町の宣伝カード"], "주민 메모": ["Neighbor’s note", "住民のメモ"],
  "먼저 보내기": ["Send first", "先に送る"], "원문과 맞춰 보고 보내기": ["Compare with the source", "原文と照合して送る"], "주민에게 되묻기": ["Ask the neighbor", "住民に聞き返す"],
  "자료가 틀리면 무료로 정정하기": ["Correct wrong documents for free", "資料が間違っていたら無料で訂正"],
  "칭찬한 공감 답변을 관객에게 공개": ["Show the praised empathetic answer to the audience", "褒めた共感の回答を観客に公開"],
  "다음 주": ["Next week", "次の週へ"], "졸업식으로": ["To graduation", "卒業式へ"],
  "졸업장": ["Diploma", "卒業証書"], "달라진 세상": ["A changed world", "変わった世界"], "나에게 하던 말": ["What my AI said", "私にくれた言葉"],
  "처음 화면으로": ["Back to title", "タイトルへ"], "다시 하기": ["Play again", "もう一度"],
  "새로 시작해 데모 저장을 덮어쓸까요?": ["Replace the current demo save with a new game?", "新しく始めてデモのセーブを上書きしますか？"],
  "저장 파일을 읽지 못했어요. 기존 저장은 그대로 두었어요.": ["Could not read the save. The existing data has been kept.", "セーブを読み込めませんでした。元のデータは残しています。"],
  "이 브라우저에서는 저장할 수 없어요. 탭을 닫으면 진행이 사라질 수 있어요.": ["Saving is unavailable in this browser. Closing the tab may lose progress.", "このブラウザでは保存できません。タブを閉じると進行が失われる場合があります。"],
  "브라우저의 동작 줄이기 설정을 따릅니다.": ["Follows your browser’s reduced motion preference.", "ブラウザの動きを減らす設定に従います。"],
  "대화는 주 1회예요.": ["One conversation per week.", "会話は週1回です。"], "주차": ["Week", "週"],
  "크레딧": ["Credits", "クレジット"], "컨디션": ["Condition", "コンディション"], "좋음": ["Good", "良好"], "주의": ["Warm", "注意"], "과열": ["Overheated", "過熱"],
  "뉴스": ["News", "ニュース"],
  "유지": ["Unchanged", "変化なし"], "채운 일정": ["Planned slots", "選んだ予定"],
  "새 버전을 공개했다.": ["Released a new version.", "新しいバージョンを公開した。"],
  "오류가 났어요. 새로고침 후 마지막 저장을 확인해 주세요.": ["Something went wrong. Reload and check your last save.", "エラーです。再読み込み後、最後のセーブを確認してください。"]
};
const WEB_STAT_DIRECTION = {fans:1,critics:-1,authority:1,kindness:1,babble:1,trust:1,equity:-1,intel:1,charm:1,speed:1,accuracy:1,creativity:1,credits:1,hype:1,heat:-1,security:1,bluntness:1,jailbreak:-1,openness:1,sycophancy:-1,leak:-1,collapse:-1,gp:1,darkness:-1};
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function demoView(m, modal=null) {
  const t=value=>WEB_COPY[value] && m.lang!=="ko" ? WEB_COPY[value][m.lang==="en"?0:1] : m.text(value);
  const e=value=>escapeHTML(t(value));
  const p=value=>`<p>${e(value)}</p>`;
  const card=value=>`<section class="panel">${value}</section>`;
  const button=(label,act,{primary=false,disabled=false,value="",selected=null,detail="",cls=""}={})=>`<button class="${primary?"primary ":""}${cls}" data-act="${act}" data-value="${escapeHTML(value)}" ${disabled?"disabled":""} ${selected===null?"":`aria-pressed="${selected}"`}>${e(label)}${detail?`<span class="detail">${e(detail)}</span>`:""}</button>`;
  const img=(name,cls="scene",alt="")=> {
    const safe=m.resources.art[name];
    if (!safe) throw Error("Unbundled demo art: "+name);
    return `<img class="${cls}" src="art/${safe}.webp" alt="${escapeHTML(alt)}">`;
  };
  const portrait=()=>img("ai_idle","portrait");
  const chips=(d,compact=false)=> {
    const entries=Object.entries(d||{}).filter(([,v])=>v);
    const chip=([k,v])=> {
      const good=v*(WEB_STAT_DIRECTION[k]||1)>0;
      return `<span class="effect ${good?"up":"down"}">${good?"":img("ux_mark_warning","effect-warning",({ko:"경고",en:"Warning",ja:"警告"})[m.lang])}${v>0?"↑":"↓"} ${e(m.c.statNames[k]||k)} ${v>0?"+":""}${Math.round(v*10)/10}</span>`;
    };
    return `<div class="effects">${entries.slice(0,compact?3:entries.length).map(chip).join("")}</div>`+(compact&&entries.length>3?`<details class="more-effects"><summary>${e("더 보기")}</summary><div class="effects">${entries.slice(3).map(chip).join("")}</div></details>`:"");
  };
  const stats=state=>`<section class="panel stats">${["intel","charm","speed","accuracy","creativity"].map(k=>`<div class="stat"><span>${e(m.c.statNames[k])}</span><span>${Math.round((state.v[k]||0)*10)/10}/20</span><div class="meter" aria-hidden="true" style="--value:${Math.max(0,Math.min(100,(state.v[k]||0)*5))}%">${img("ux_stat_fill","stat-fill")}</div></div>`).join("")}</section>`;
  const firstLine="이번 주 일정을 세 칸에 짜 주세요. 공부도 하고, 일도 하고, 쉬기도 할래요.";
  const selectRows=(key,items)=>`<div class="stack">${items.map(([id,label,detail])=>button(label,"choose",{value:key+":"+id,selected:m.choice[key]===id,detail})).join("")}</div>`;
  // The engine appends a general rule to the week 7 form. Show each division's actual rule instead.
  const intro=entry=>{
    const text=m.fill(entry.intro,m.pending||m.s);
    return entry.week===7 ? text.split("\n").filter(line=>line!==m.c.fair.criteria).join("\n") : text;
  };
  const resultCard=result=>card(`<h2>${e(result.title)}</h2>${result.tier && t(result.tier)!==t(result.title)?p(result.tier):""}${p(intro(result))}${p(m.fill(result.text,m.pending))}${result.side?p(m.fill(result.side,m.pending)):""}${chips(result.delta)}`);
  const fairEntry=m.s?.week===8 && m.pending?.labChoices;
  const fairEvent=fairEntry && m.c.fair.awards[fairEntry.fairAward] && m.report?.event;
  const fairResult=()=>{
    const {fairAward:award,fairTrack:track}=fairEntry, fair=m.c.fair;
    const heading=award==="none"?"수상 못 함":fair.awards[award].title;
    const reason=award==="none"?fair.miss[track]:"";
    // Translate individual lines first, including when the player switches languages after judging.
    const lines=m.fill(fairEvent.text,m.pending).split("\n");
    const rushed=m.c.economy.text.rushed;
    const story=lines.filter(line=>line!==reason && line!==rushed)
      .map(line=>line===fair.correction.pending?t("정정 대기 · 잘못된 자료가 남아 있어요."):line);
    return `<section class="panel fair-verdict"><h1>${e(heading)}</h1>`
      +(reason?p(reason):"")+(lines.includes(rushed)?p(rushed):"")
      +p(story.join("\n"))+(fairEvent.side?p(m.fill(fairEvent.side,m.pending)):"")+chips(fairEvent.delta)+"</section>";
  };
  const stage=m.s ? uiStage(m.pending||m.s) : 0;
  let header="", main="", actions="", sheet="";
  if (m.s && !["title","teaser"].includes(m.screen)) {
    const state=m.pending||m.s;
    header=card(`<div class="hud"><span>${e("주차")} ${Math.min(m.s.week,8)}/8</span><span>${e("크레딧")} ${Math.round(state.v.credits||0)}</span><span>${e("컨디션")} ${e((state.v.heat||0)>=70?"과열":(state.v.heat||0)>=40?"주의":"좋음")}</span></div>`);
    header+=`<nav class="nav">${m.screen==="home"?button("기록","records"):m.screen==="schedule"?button("작업대","home"):""}${button("설정","settings")}</nav>`;
  } else header=`<nav class="nav">${button("설정","settings")}</nav>`;
  const warning=m.notice?card(`<p role="status" class="error">${e(m.notice)}</p>`):"";
  if (m.screen==="title") {
    const weekly=t("매주 {0}").replace("{0}",t("일정 3개를 골라 주세요"));
    main=`<section class="panel title-intro"><h1>${escapeHTML(STORE_NAME[m.lang])} · ${e("데모")}</h1><p>${escapeHTML(weekly)}</p>${p("1세대 · 8주를 함께 키워 보세요.")}<p class="title-ending">${e("어떻게 키웠느냐에 따라 결말이 달라져요.")}</p></section>`+portrait()
      +card(`<label for="name">${e("이름")}<input id="name" autocomplete="off" value="${escapeHTML(m.nameDraft)}" aria-describedby="name-help"></label><p id="name-help" class="small">${e("한글 2자 · 일본어 4자 · 그 밖의 문자 6자")}</p>`)
      +card(`<p class="small"><a class="full" href="${STORE_LINK.replaceAll("&","&amp;")}" target="_blank" rel="noopener">${e("48주 전체 판은 App Store에 있어요.")}</a></p><details><summary>${e("패러디 고지")}</summary>${p(m.c.disclaimer)}</details>`);
    actions=(m.s?button("이어하기","continue",{primary:true}):"")+button("처음부터","new",{primary:!m.s});
  } else if (m.screen==="home") {
    const board=m.json("careBoard",m.state());
    main=portrait()+card(`<h1>${escapeHTML(m.s.name)}</h1>${p(m.line||(m.s.week===1?firstLine:board?.advice)||m.c.firstQuestions[0][1])}`);
    actions=button("일정 짜기","schedule",{primary:true})+button("대화","talk",{disabled:!API.canTalk(m.state())});
    if (!API.canTalk(m.state())) main+=card(p("대화는 주 1회예요."));
  } else if (m.screen==="schedule") {
    const forecast=m.preview();
    main=`<h1 class="panel schedule-title">${e("이번 주 일정")}</h1><div class="stack" role="group" aria-label="${e("활동 고르기")}">${m.slots.map((id,index)=> {
        const a=m.c.actions.find(x=>x.id===id), n=id==="ec_research"?m.c.nodes.find(x=>x.id===m.s.economy.research):null;
        return button(`${index+1}/3 · ${a?n?n.name:a.name:t("빈 칸 · 활동 고르기")}`,"slot",{value:String(index),cls:"slot",disabled:!m.editable(index),detail:!m.editable(index)?t(m.c.economy.text.forced):""});
      }).join("")}</div>`;
    const balance=forecast.balances.at(-1);
    const credits=balance?Math.round(balance.credits):Math.round(m.s.v.credits), creditDelta=credits-Math.round(m.s.v.credits);
    const heat=forecast.actionSteps.reduce((sum,x)=>sum+(x.d.heat||0),0);
    main+=`<div class="panel forecast">`+p(`${t("주말 크레딧")} ${credits} (${creditDelta>=0?"+":""}${creditDelta}) · ${t("성장 포인트")} ${balance?balance.gp:m.s.v.gp}`)
      +p(`${t("예상 컨디션")} ${heat>0?"↓":heat<0?"↑":t("유지")} · ${t(m.c.statNames.heat)} ${heat>0?"+":""}${heat}`)
      +p(forecast.issue||"")+`</div>`;
    if (m.s.last.length===3 && m.s.last.some((id,i)=>m.editable(i) && id!==m.slots[i]) && m.s.last.every(id=>m.activities().some(a=>a.id===id))) main+=button("지난주와 같게","repeat");
    if (forecast.issue) main+=button("무료 쉬기로 다시 짜기","rest");
    main+=`<section class="panel schedule-intro">${portrait()}${p(m.s.week===1?firstLine:m.json("careBoard",m.state())?.advice)}</section>`+stats(m.s);
    actions=button(m.slots.includes(null)?"3칸을 채우세요":forecast.issue?"일정을 확인하세요":"이번 주 시작","begin",{primary:true,disabled:m.slots.includes(null)||!!forecast.issue});
  } else if (m.screen==="run") {
    const step=m.preview().actionSteps[m.cursor], touch=m.touchInfo(), done=m.touched.includes(m.cursor);
    main=card(`<h1>${m.cursor+1}/3 · ${e(step.a.name)}</h1>`+chips(step.d))
      +card(p(touch?touch[done?3:1]:step.a.line))+img(touch?touch[0]:m.activityArt(step.a));
    if (!touch && m.familiar(step)) main+=button("빨리 감기","fast");
    const fair=m.s.week===8, next=fair && m.cursor===2?"동네 품평회":"다음";
    actions=`<div class="week-actions">${touch&&!done?button(touch[2],"touch",{primary:true}):button(m.risk(step)?"위험을 확인하고 진행":next,"next-action",{primary:true})}${button("결과 보기","results")}</div>`;
  } else if (m.screen==="choice") {
    const forecast=m.preview(), week=forecast.week;
    if (week) main+=`<section class="panel decision-intro"><h1>${e(week.title)}</h1>${p(intro(week))}</section>`
      +`<div class="panel decision-options">${week.options.map(o=>`<section class="decision-option">${button(o.label,"choose",{value:"option:"+o.id,selected:m.choice.option===o.id,detail:week.week===7?m.c.fair.miss[o.id==="ask_neighbor"?"neighbor":o.id]:""})}${chips(o.delta)}</section>`).join("")}</div>`+img(week.image,"scene decision-scene");
    if (m.s.week===8) {
      const fair=m.c.fair;
      const divisions=[["speed","속도 부문"],["evidence","출처 부문"],["neighbor","주민 추천 부문"]];
      const registered=divisions.find(([id])=>id===m.s.labChoices?.[7]);
      const rule=([id,label])=>`<p><strong>${e(label)}</strong> · ${e(fair.miss[id])}</p>`;
      const current=registered||divisions.find(([id])=>id===m.choice.fairTrack);
      main+=`<section class="panel decision-intro fair-intro"><h1>${e(fair.title)}</h1>${p(fair.intro)}`
        +(registered?"":`<h2>${e("제출 부문")}</h2>`+selectRows("fairTrack",divisions))
        +(current?rule(current):"")+"</section>";
      const group=(heading,key,items)=>`<section class="panel decision-options fair-options"><h2>${e(heading)}</h2>${selectRows(key,items)}</section>`;
      main+=group("제출할 자료","fairSource",[["forecast","104동 예보",fair.documents.forecast],["flyer","이웃 동네 홍보 카드",fair.documents.flyer],["note","주민 메모",fair.documents.note]])
        +group("답을 내는 방법","fairMethod",[["first","먼저 보내기"],["compare","원문과 맞춰 보고 보내기"],["ask","주민에게 되묻기"]])
        +button("자료가 틀리면 무료로 정정하기","toggle",{value:"fairCorrect",selected:m.choice.fairCorrect===true});
      if (m.s.care?.taughtEmpathy) main+=button("칭찬한 공감 답변을 관객에게 공개","toggle",{value:"publishFirst",selected:m.choice.publishFirst===true});
      main+=`<details class="panel fair-rules"><summary>${e("더 보기")} · ${e("제출 부문")}</summary>${divisions.filter(x=>x!==current).map(rule).join("")}</details>`;
    }
    if (forecast.issue) main+=card(p(forecast.issue));
    const missing=m.cursor===3?m.missingChoice(forecast):"option";
    const prompt={issue:"일정을 확인하세요",option:"선택지를 고르세요",fairTrack:"제출 부문",fairSource:"제출할 자료",fairMethod:"답을 내는 방법"};
    actions=button(missing?(missing.startsWith("fair")?`${t("선택지를 고르세요")} · ${t(prompt[missing])}`:prompt[missing]):"결정 확정","commit",{primary:true,disabled:!!missing});
  } else if (m.screen==="result") {
    const results=m.cards(), result=results[m.cut];
    main=result===fairEvent ? fairResult()
      +`<details class="panel"><summary>${e("더 보기")} · ${e(result.title)}</summary>${p(intro(result))}${img(result.image)}</details>`
      : card(`<h1>${e(result.title)}</h1>${result.tier && t(result.tier)!==t(result.title)?p(result.tier):""}`)+img(result.image)
      +card(p(intro(result))+p(m.fill(result.text,m.pending))+(result.side?p(m.fill(result.side,m.pending)):"")+chips(result.delta));
    actions=m.cut+1===results.length ? button("이번 주 결산","next-result",{primary:true})
      : `<div class="week-actions">${button("다음","next-result",{primary:true})}${button("이번 주 결산","results")}</div>`;
  } else if (m.screen==="summary") {
    const changes=m.report.weekDelta||{};
    // Only the shortcut skips the dedicated result. Keep that verdict once, before the settlement.
    main=(m.quickResults && fairEvent?fairResult():"")
      +portrait()+card(`<h1>${e("이번 주 결산")}</h1>${chips(changes)}`)
      +(m.report.notes||[]).filter(x=>!Object.values(FIRST_TOUCH).some(touch=>m.text(x)===m.text(touch[3]))).map(x=>card(p(x))).join("")
      +(m.quickResults?m.cards().filter(x=>x!==fairEvent).map(resultCard).join(""):"")
      +(m.report.combos||[]).map(x=>card(`<h2>${e(x.name)}</h2>${p(m.fill(x.text,m.pending))}`)).join("")
      +card(`<h2>${e("뉴스")}</h2>${(()=> {
        const groups=new Map();
        for (const raw of m.report.news||[]) {
          const line=m.fill(raw,m.pending).replace(m.text("로드맵의 새 버전을 출시했다."),t("새 버전을 공개했다."));
          const split=line.indexOf(" · "), who=split<0?"":line.slice(0,split), text=split<0?line:line.slice(split+3);
          if (!groups.has(text)) groups.set(text,new Set());
          if (who) groups.get(text).add(who);
        }
        return [...groups].map(([text,names])=>p((names.size?[...names].join(" · ")+" · ":"")+text)).join("");
      })()}`);
    actions=button(m.pending.ending?"졸업식으로":"다음 주","finish",{primary:true});
  } else if (m.screen==="graduation") {
    const ending=m.c.endings.find(x=>x.id===m.s.ending), fields=["diploma","world","last"];
    const picture=m.cut===2?img("end_"+ending.id,"scene ending-art"):img(m.cut===0?"ai_happy":"ai_idle","scene graduation-art");
    main=card(`<h1>${e(ending.title)}</h1>${p(`${m.cut+1}/3 · ${t(["졸업장","달라진 세상","나에게 하던 말"][m.cut])}`)}`)+(m.cut===2?"":picture)
      +card(p(m.fill(ending[fields[m.cut]])))+(m.cut===2?picture:"");
    actions=button(m.cut===2?"48주 전체 판 소개":"다음","next-graduation",{primary:true});
  } else if (m.screen==="teaser") {
    const ending=firstEndingCard(m);
    main=card(p("앱에서는 48주를 키우고, 결말은 78가지예요.")+p("데모는 여기까지예요. 앱에서는 1주 차부터 새로 키워요."))
      +button(ending.share,"share")+`<p id="share-status" class="panel" role="status" hidden></p>`
      +`<section class="panel ending-card">${img("end_"+m.s.ending,"scene ending-art")}`
      +`<p class="raised">${escapeHTML(ending.name)}</p><h1>${escapeHTML(ending.title)}</h1>`
      +ending.lines.map(line=>`<p>${escapeHTML(line)}</p>`).join("")
      +`<p><em>${escapeHTML(ending.last)}</em></p><p class="small">${escapeHTML(ending.search)}</p></section>`;
    actions=`<a class="store" href="${STORE_LINK.replaceAll("&","&amp;")}" target="_blank" rel="noopener">${e("App Store에서 받기")}</a><div class="week-actions">${button("다시 하기","replay")}${button("처음 화면으로","title")}</div>`;
  }
  main=warning+main;
  if (modal) {
    let title="", body="", tail="";
    if (modal.type==="settings") {
      title="설정";
      const [loading,failed,retry]=modal.loading || modal.failed ? DEMO_LOAD[m.lang] : [];
      const status=modal.loading ? `<p role="status">${loading}</p>`
        : modal.failed ? `<p role="alert">${failed}</p>`+button(retry,"retry-language") : "";
      body=`<label>${e("언어")}<select id="language">${[["ko",m.lang==="ko"?"한국어":"KO"],["en","English"],["ja","日本語"]].map(([id,label])=>`<option value="${id}" ${id===(modal.loading||m.lang)?"selected":""}>${label}</option>`).join("")}</select></label>`
        +status+card(p(m.c.disclaimer))+p("브라우저의 동작 줄이기 설정을 따릅니다.");
    } else if (modal.type==="talk") {
      title="대화"; body=m.c.talks.map(x=>button(x.label,"talk-choice",{value:x.id})).join("");
    } else if (modal.type==="records") {
      title="기록";
      const care=m.json("careBoard",m.state());
      body=card(p(care.wish)+p(care.worry));
      if (!care.reply) body+=`<h3>${e("선택해 주세요")}</h3>`
        +["promise","later","reason"].map(id=>button(m.c.care.lines[id],"care",{value:"wish:"+id})).join("");
      if (m.s.flags.includes("name_check")&&!m.s.care?.nameChecked) body+=[["original","원음에 적힌 이름"],["dub","방송 자막 이름"]].map(([id,label])=>button(label,"care",{value:"name_check:"+id})).join("");
      if (m.s.care?.explainDue<=m.s.week&&!m.s.care?.explained) body+=[["public","공개 정정 붙이기"],["private","본인에게만 확인 보내기"]].map(([id,label])=>button(label,"care",{value:"reply_explanation:"+id})).join("");
      body+=stats(m.s);
      for (const story of m.json("pressOffers",m.state())) body+=card(`<h2>${e(story.title)}</h2>`+img(story.image)
        +(story.choices||[]).map(o=>button(o.label,"press",{value:story.id+":"+o.id,disabled:!o.enabled})+chips(o.delta)).join(""));
    } else if (modal.type==="slot") {
      title=`${t("활동 고르기")} · ${modal.slot+1}/3`;
      const {prices,actionSteps}=m.preview();
      const current=m.slots.every(Boolean) && actionSteps[modal.slot];
      body=card(`<p role="status" aria-live="polite">${e("채운 일정")} · ${m.slots.map((id,i)=>id?`${i+1}: ${e(m.c.actions.find(a=>a.id===id).name)}`:"").filter(Boolean).join(" · ") || "0/3"}</p>`)
        +`<div class="kind-tabs" role="group" aria-label="${e("활동 고르기")}">${["study","work","rest"].map((kind,i)=>button(["공부","일","쉬기"][i],"kind",{value:kind,selected:modal.kind===kind})).join("")}</div>`;
      if (modal.kind==="study" && m.canResearch()) body+=button("이 칸에 연구 예약","research");
      const activities=m.activities().filter(a=>a.kind===modal.kind);
      const activity=a=>`<section class="activity">${button(a.name,"activity",{value:a.id,detail:a.line})}${current?.a?.id===a.id?chips(current.d):chips(prices[a.id]||{},true)}</section>`;
      const basic=new Set({study:["a_wiki","a_crawl","a_textbook","a_draw","a_drill"],
        work:["a_chicken","a_homework","a_meme","ec_notice"], rest:["a_sleep","a_defrag","a_fan"]}[modal.kind]);
      const extra=activities.filter(a=>!basic.has(a.id));
      body+=activities.filter(a=>basic.has(a.id)).map(activity).join("");
      if (extra.length) body+=`<details class="special-materials"><summary>${e(modal.kind==="study"?"특별 자료 더 보기":"더 보기")}</summary><div class="stack">${extra.map(activity).join("")}</div></details>`;
      if (m.slots[modal.slot]) tail=button("이 칸 비우기","clear-slot");
    } else if (modal.type==="research") {
      title="연구"; body=card(p(`${t("성장 포인트")} ${m.s.v.gp||0}`));
      const nodes=m.c.nodes.filter(n=>(n.gen||1)===1);
      const branches=[...new Set(nodes.map(n=>n.branch))];
      body+=branches.map(branch=>`<details><summary>${e(branch)}</summary><div class="stack">${nodes.filter(n=>n.branch===branch).map(n=> {
        const status=m.json("status",n.id,m.state()), owned=status[0]==="owned";
        return button(n.name,"reserve",{value:n.id,disabled:status[0]!=="ok",detail:[n.card,`${t("성장 포인트")} ${n.cost}`,owned?t("보유"):status[1]||t("연구 예약")].join("\n")});
      }).join("")}</div></details>`).join("");
    }
    sheet=`<div class="sheet-heading"><h2 id="sheet-title">${e(title)}</h2><button class="close" data-act="close" aria-label="${e("닫기")}">${img("icon_close","close-icon")}</button></div><div class="stack">${body}${tail}</div>`;
  }
  return {header,main,actions,sheet,stage};
}
globalThis.demoView=demoView;

const jaWords=typeof Intl.Segmenter==="function"?new Intl.Segmenter("ja",{granularity:"word"}):null;
function firstEndingCard(game) {
  const search="App Store에서 “Kiwoo AI” 검색";
  const card=game.json("firstCard",game.state());
  card.search=game.lang==="ko"?search:WEB_COPY[search][game.lang==="en"?0:1];
  return card;
}
function shareRows(game,ending,inner,measure) {
  const rows=[];
  function add(text,size,weight="") {
    for (const part of text.split("\n")) {
      const words=game.lang==="ja" && jaWords ? Array.from(jaWords.segment(part),x=>x.segment)
        : part.match(/\s+|[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*|[가-힣]+|./gu)||[];
      // Measure closing marks with the preceding word, including nested quotes and footnotes.
      const units=[];
      for (const word of words) {
        if (units.length && /^[\p{Pe}\p{Pf}、。！？：；，．ー….,!?:;"'¹]+$/u.test(word)) units[units.length-1]+=word;
        else units.push(word);
      }
      let row="";
      for (let unit of units) {
        if (row && measure(row+unit,size,weight)>inner) {
          if (row.trimEnd()) rows.push({row:row.trimEnd(),size,weight});
          row="";
          unit=unit.trimStart();
        }
        // A single unbroken word can be wider than the card.
        if (measure(unit,size,weight)>inner) {
          const chars=Array.from(unit);
          while (chars.length && measure(chars.join(""),size,weight)>inner) {
            let n=1;
            while (n<chars.length && measure(chars.slice(0,n+1).join(""),size,weight)<=inner) n++;
            while (n>1 && /^[\p{Pe}\p{Pf}、。！？ー….,!?:;¹]$/u.test(chars[n])) n--;
            rows.push({row:chars.splice(0,n).join(""),size,weight});
          }
          unit=chars.join("");
        }
        row+=unit;
      }
      if (row || !part) rows.push({row:row.trimEnd(),size,weight});
    }
  }
  add(ending.name,52);
  add(ending.title,68,"bold");
  for (const line of ending.lines) add(line,44);
  add(ending.last,44,"italic");
  add(ending.search,36);
  return rows;
}

// Pre-split HTML can combine its cached demo.js with the current app.js.
// All languages are already available on that path, including for settings.
function startDemoPage(game) {
  const shell=document.getElementById("app"), dialog=document.getElementById("sheet");
  let modal=null, resumeScreen=game.screen, autoRun=false, autoTimer=null;
  game.screen="title";
  function setMarkup(element,html) {
    element.innerHTML=html;
    if (game.lang!=="ja" || !jaWords || CSS.supports?.("word-break","auto-phrase")!==false) return;
    // Older browsers can still keep individual Japanese words together.
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
    const nodes=[];
    while (walker.nextNode()) {
      const node=walker.currentNode;
      if (node.parentElement.tagName!=="OPTION" && /[ぁ-ヿ一-龯]/.test(node.data)) nodes.push(node);
    }
    for (const node of nodes) {
      const parts=Array.from(jaWords.segment(node.data),({segment,isWordLike})=> {
        if (!isWordLike || segment.length<2 || !/[ぁ-ヿ一-龯]/.test(segment)) return segment;
        const word=document.createElement("span");
        word.className="ja-word";
        word.textContent=segment;
        return word;
      });
      node.replaceWith(...parts);
    }
  }
  // 결말 장면에서 그림이 늦게 떠 빈 화면이 보이지 않게, 결말이 정해지면 그 그림을 미리 받아 둔다.
  const warmed=new Set();
  function warm(name) {
    const safe=game.resources.art[name];
    if (safe && !warmed.has(safe)) { warmed.add(safe); new Image().src=`art/${safe}.webp`; }
  }
  function render(focus=true) {
    clearTimeout(autoTimer);
    document.documentElement.lang=game.lang;
    const view=demoView(game,modal);
    shell.dataset.stage=String(view.stage);
    shell.dataset.screen=game.screen;
    dialog.dataset.stage=String(view.stage);
    const ending=game.pending?.ending || game.s?.ending;
    if (ending) for (const name of ["ai_happy","ai_idle","end_"+ending]) warm(name);
    for (const card of game.cards()) if (card.image) warm(card.image);
    if (["schedule","run"].includes(game.screen)) for (const x of game.activities()) if (game.slots.includes(x.id)) warm(game.s.week===1 && FIRST_TOUCH[x.id]?.[0] || game.activityArt(x));
    for (const key of ["header","main","actions"]) setMarkup(document.getElementById(key),view[key]);
    document.getElementById("actions").hidden=!view.actions;
    for (const name of ["panel","primary","secondary","pressed","selected","disabled","ink","button-ink"]) dialog.style.setProperty("--"+name,getComputedStyle(shell).getPropertyValue("--"+name));
    setMarkup(dialog,view.sheet);
    if (modal && !dialog.open) dialog.showModal();
    if (!modal && dialog.open) dialog.close();
    if (focus && !modal) { document.getElementById("main").scrollTop=0; document.getElementById("main").focus(); }
    if (autoRun && (game.screen!=="run" || game.touchInfo() || !game.familiar(game.preview().actionSteps[game.cursor]))) autoRun=false;
    const fast=document.querySelector('[data-act="fast"]');
    if (fast) { fast.textContent=autoRun?(game.lang==="ko"?"멈추기":WEB_COPY["멈추기"][game.lang==="en"?0:1]):fast.textContent; fast.setAttribute("aria-pressed",String(autoRun)); }
    if (autoRun && !modal && !document.hidden) autoTimer=setTimeout(()=> {
      if (!game.fastForward()) autoRun=false;
      render();
    },650);
  }
  // 결말 그림과 글을 한 장으로 묶는다. 새 그림을 그리지 않고, 게임의 결말 그림을 그대로 쓴다.
  function cardImage(ending,picture) {
    const canvas=document.createElement("canvas"), g=canvas.getContext("2d"), font='system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif';
    const width=1080, pad=72, inner=width-pad*2, height=Math.round(inner*picture.height/picture.width);
    const rows=shareRows(game,ending,inner,(text,size,weight)=> {
      g.font=`${weight} ${size}px ${font}`;
      return g.measureText(text).width;
    });
    canvas.width=width; canvas.height=pad*2+height+40+rows.reduce((sum,x)=>sum+x.size*1.5,0);
    g.fillStyle="#f7efd9"; g.fillRect(0,0,canvas.width,canvas.height);
    g.drawImage(picture,pad,pad,inner,height);
    g.fillStyle="#202820"; g.textAlign="center"; g.textBaseline="middle";
    let y=pad+height+40;
    for (const {row,size,weight} of rows) { g.font=`${weight} ${size}px ${font}`; g.fillText(row,width/2,y+size*.75,inner); y+=size*1.5; }
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("card")),"image/png"));
  }
  async function shareCard(button) {
    // A replay, language change or return to title replaces this button. Ignore stale work.
    const status=document.getElementById("share-status");
    status.hidden=true;
    button.disabled=true;
    let step="image";
    const t=value=>game.lang==="ko"?value:WEB_COPY[value][game.lang==="en"?0:1];
    try {
      const ending=firstEndingCard(game), picture=new Image();
      picture.src=`art/${game.resources.art["end_"+game.s.ending]}.webp`;
      await picture.decode();
      if (!button.isConnected) return;
      step="png";
      const blob=await cardImage(ending,picture);
      if (!button.isConnected) return;
      step="file";
      const file=new File([blob],"kiwoo-ending.png",{type:"image/png"});
      const text=STORE_NAME[game.lang]+"\n"+PLAY_URL+game.lang+"/\n"+STORE_URL;
      step="share";
      if (navigator.canShare?.({files:[file],text})) {
        try { await navigator.share({files:[file],text}); return; }
        catch (error) { if (error.name==="AbortError") return; }  // 공유 창이 막히면 아래에서 그림으로 저장
      }
      if (!button.isConnected) return;
      step="download";
      const link=document.createElement("a"), url=URL.createObjectURL(file);
      link.href=url; link.download=file.name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      status.textContent=t("카드 그림을 저장했어요.");
    } catch (error) {
      if (!button.isConnected || error.name==="AbortError") return;
      console.error(step,error.name);
      status.textContent=t("카드를 만들지 못했어요. 다시 눌러 주세요.");
    } finally {
      button.disabled=false;
    }
    status.hidden=false;
  }
  function selectLanguage(lang) {
    if (modal?.type!=="settings" || !DEMO_LANGS.includes(lang)) return;
    // Closing settings or making a newer choice supersedes this request.
    const request={type:"settings",loading:lang};
    modal=request;
    if (!game.resources.content[lang]) {
      render(false);
      document.getElementById("language").focus();
    }
    function applyLanguage(ok) {
      if (modal!==request) return;
      modal={type:"settings"};
      if (ok) {
        const title=game.screen==="title";
        if (title && game.s) game.screen=resumeScreen;
        game.changeLanguage(lang);
        if (title) game.screen="title";
        if (typeof location!=="undefined" && location.protocol!=="file:" && typeof history!=="undefined") {
          const path=location.pathname.replace(/\/(ko|en|ja)\/(?=index\.html$|$)/,"/"+lang+"/");
          if (path!==location.pathname) {
            try { history.replaceState(history.state,"",path+location.search+location.hash); }
            catch { /* A restricted history must not interrupt play or saving. */ }
          }
        }
      } else modal.failed=lang;
      render(false);
      document.getElementById("language").focus();
    }
    if (game.resources.content[lang]) applyLanguage(true);
    else requestDemoLanguage(lang,applyLanguage);
  }
  function closeModal() {
    const slot=modal?.slot, origin=modal?.type; modal=null; render(false);
    const focus=slot==null ? document.querySelector(`[data-act="${["talk","records"].includes(origin)?origin:"settings"}"]`) : document.querySelector(`[data-act="slot"][data-value="${slot}"]`);
    focus?.focus();
  }
  document.addEventListener("click",event=> {
    const node=event.target.closest("button[data-act]");
    if (!node || node.disabled) return;
    const act=node.dataset.act, value=node.dataset.value;
    try {
      if (act==="share") { shareCard(node); return; }
      if (act==="retry-language") { if (modal?.failed) selectLanguage(modal.failed); return; }
      if (act==="settings") modal={type:"settings"};
      else if (act==="records") modal={type:"records"};
      else if (act==="close") { closeModal(); return; }
      else if (act==="continue") game.screen=resumeScreen==="title"?(game.s.ending?"graduation":"home"):resumeScreen;
      else if (act==="new" || act==="replay") {
        if ((game.s || game.savedRaw!=null) && !confirm(game.lang==="ko"?"새로 시작해 데모 저장을 덮어쓸까요?":WEB_COPY["새로 시작해 데모 저장을 덮어쓸까요?"][game.lang==="en"?0:1])) return;
        if (!game.start(act==="replay"?game.s.name:document.getElementById("name").value)) {
          game.notice=game.lang==="ko"?"이름 길이를 확인해 주세요.":WEB_COPY["이름 길이를 확인해 주세요."][game.lang==="en"?0:1];
        }
      } else if (act==="title") { resumeScreen=game.screen; game.screen="title"; game.notice=""; }
      else if (act==="home") { game.screen="home"; game.save(); }
      else if (act==="schedule") game.schedule();
      else if (act==="slot") modal={type:"slot",slot:Number(value),kind:"study"};
      else if (act==="kind") modal.kind=value;
      else if (act==="research") modal.type="research";
      else if (act==="activity" || act==="reserve" || act==="clear-slot") {
        const index=modal.slot;
        const ok=act==="reserve"?game.reserve(index,value):game.setSlot(index,act==="clear-slot"?null:value);
        if (ok) {
          const next=act==="clear-slot"?-1:game.nextEmptySlot(index);
          modal=next<0?null:{type:"slot",slot:next,kind:modal.kind};
          render(false);
          (modal?dialog.querySelector('[data-act="activity"]'):document.querySelector(`[data-act="slot"][data-value="${index}"]`))?.focus();
          return;
        }
      } else if (act==="repeat") {
        for (let i=0;i<3;i++) game.setSlot(i,game.s.last[i]||null);
      } else if (act==="rest") { for (let i=0;i<3;i++) game.setSlot(i,"a_sleep"); }
      else if (act==="begin") game.begin();
      else if (act==="touch") game.touch();
      else if (act==="next-action") game.nextAction();
      else if (act==="fast") autoRun=!autoRun;
      else if (act==="results") { autoRun=false; game.showResults(); }
      else if (act==="choose") { const [key,id]=value.split(":"); game.choice[key]=id; game.save(); }
      else if (act==="toggle") { game.choice[value]=!game.choice[value]; game.save(); }
      else if (act==="commit") game.commit();
      else if (act==="next-result") game.nextResult();
      else if (act==="finish") game.finish();
      else if (act==="next-graduation") game.nextGraduation();
      else if (act==="talk") modal={type:"talk"};
      else if (act==="talk-choice") { game.talk(value); modal=null; }
      else if (act==="care") { const [key,id]=value.split(":"); game.care(key,id); }
      else if (act==="press") { const [id,answer]=value.split(":"); game.press(id,answer); }
      if (act==="choose" || act==="toggle") {
        const main=document.getElementById("main"), top=main.scrollTop;
        const rules=main.querySelector(".fair-rules")?.open;
        render(false);
        if (rules) main.querySelector(".fair-rules").open=true;
        main.scrollTop=top;
        const selected=main.querySelector(`[data-act="${act}"][data-value="${CSS.escape(value)}"]`);
        selected?.focus({preventScroll:true});
        return;
      }
      render(!["kind","settings","slot","research","touch"].includes(act));
      if (modal) (dialog.querySelector(`[data-act="${act}"][data-value="${CSS.escape(value)}"]`)||dialog.querySelector("button"))?.focus();
      if (act==="talk-choice") document.querySelector('[data-act="talk"]')?.focus();
      if (act==="fast") document.querySelector('[data-act="fast"]')?.focus();
    } catch (error) {
      console.error(error);
      game.notice="오류가 났어요. 새로고침 후 마지막 저장을 확인해 주세요.";
      modal=null; render(false);
    }
  });
  document.addEventListener("input",event=> {
    if (event.target.id==="name") { game.nameDraft=event.target.value; game.nameEdited=true; }
  });
  document.addEventListener("change",event=> {
    if (event.target.id==="language") selectLanguage(event.target.value);
  });
  dialog.addEventListener("cancel",event=> { event.preventDefault(); closeModal(); });
  document.addEventListener("visibilitychange",()=> {
    if (document.hidden) { autoRun=false; clearTimeout(autoTimer); }
    // Opening the system share sheet can hide the tab without leaving the ending.
    if (game.screen!=="teaser") render(false);
  });
  render(false);
}
if (typeof document!=="undefined") {
  if (typeof whenDemoReady==="function") whenDemoReady(startDemoPage);
  else {
    let storage;
    try { storage=localStorage; } catch { storage={getItem:()=>null,setItem:()=>{throw Error("storage");}}; }
    const game=new WebDemo(DEMO_RESOURCES,storage);
    const address=typeof location!=="undefined" && /\/(ko|en|ja)\/(index\.html)?$/.exec(location.pathname);
    const lang=address?.[1] || globalThis.navigator?.language?.slice(0,2).toLowerCase();
    if (lang && (!game.s || address && location.protocol!=="file:")) game.changeLanguage(DEMO_LANGS.includes(lang)?lang:"en");
    startDemoPage(game);
  }
}
