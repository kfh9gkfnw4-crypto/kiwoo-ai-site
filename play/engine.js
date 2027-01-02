// One selected story per ordinary week. Opening the newspaper is a pure read on the JSON bridge.
function makeNewsroom(c, api) {
  const stories = [...c.press,...c.pressFollowups];
  function book(s) {
    return s.press ||= { answers:{}, counts:{}, queue:[], assigned:0, beats:[] };
  }
  function condition(x,s) {
    const b = book(s);
    if (x.owned && !s.owned.includes(x.owned)) return false;
    if (x.ownedAll && !x.ownedAll.every(n=>s.owned.includes(n))) return false;
    if (x.flag && !s.flags.includes(x.flag)) return false;
    if (x.nextGenAfter) {
      const answered = b.counts["answered_"+x.nextGenAfter];
      // Older saves without a dated answer use the earliest possible next generation.
      if (s.gen <= (answered ? Math.floor((answered-1)/8)+1 : 2)) return false;
    }
    if (x.min && !Object.entries(x.min).every(([k,v])=> (k==="talked" ? (b.counts.conversations || 0) : s.v[k] || 0)>=v)) return false;
    if (x.choice && !Object.entries(x.choice).every(([k,v])=>s.labChoices?.[k]===v)) return false;
    if (x.action && (b.counts[x.action] || 0) < (x.count || 1)) return false;
    if (x.materials && (b.counts.materials || 0)<x.materials) return false;
    if (x.repeatJob && !c.economy.living.concat(["a_chicken","a_homework","a_meme"]).some(id=>(b.counts[id] || 0)>=x.repeatJob)) return false;
    if (x.diploma && !s.diplomas?.includes(x.diploma)) return false;
    if (x.active && !s.economy?.active?.includes(x.active)) return false;
    if (x.activeTier4 && (s.economy?.active || []).filter(id=>c.economy.specialties.some(p=>p.id===id) || c.nodes.some(n=>n.level===4 && (id===n.id || id==="skill:"+n.id))).length<x.activeTier4) return false;
    const relationships = new Set(Object.entries(s.matchBook || {}).filter(([id,result])=>id!=="lastID" && result!=="miss").map(([id])=>c.matches.entries.find(m=>m.id===id)?.rival).filter(Boolean));
    if (x.rivals && relationships.size<x.rivals) return false;
    if (x.rival && !relationships.has(x.rival)) return false;
    if (x.attitude && !Object.entries(b.counts).some(([id,count])=>id.startsWith("attitude:") && count>=x.attitude)) return false;
    if (x.matchPlayed && !s.matchBook?.[x.matchPlayed]) return false;
    if (typeof x.match==="string" && !s.matchBook?.[x.match]) return false;
    if (x.match && typeof x.match==="object" && !Object.entries(x.match).every(([k,v])=>s.matchBook?.[k]===v)) return false;
    return true;
  }
  function dispatch(s) {
    const b=book(s);
    b.queue=b.queue.filter(q=>q.until>=s.week && !b.answers[q.id]);
    for (const id of Object.keys(b.proposals || {})) {
      if (!b.queue.some(q=>q.id===id)) delete b.proposals[id];
    }
    if (s.ending || s.week<2 || s.week>48 || b.assigned===s.week) return;
    b.assigned=s.week;
    const waiting=new Set(b.queue.map(q=>q.id));
    const eligible=stories.filter(p=>!p.fixed && !b.answers[p.id] && !b.counts["offered_"+p.id] && !waiting.has(p.id) && p.from<=s.week && s.week<=p.to &&
      (!p.any?.length || p.any.some(x=>condition(x,s))));
    // Pending deadlines and consequences outrank new capabilities; alternate crowded story beats.
    const priority=p=> (p.any||[]).some(x=>x.flag && condition(x,s))?0:
      (p.choices||[]).some(o=>o.effect?.contract)?1:2;
    const tie=p=>(Math.imul((s.seed||0) ^ Math.imul(s.week,7919) ^ Number(p.id.split("_")[1]),2654435761)>>>0);
    // Reconstruct lifetime totals from offers so older runs retain their history.
    const frequency = {};
    for (const p of stories) {
      if (b.counts["offered_"+p.id]) frequency[p.beat] = (frequency[p.beat] || 0) + 1;
    }
    const rank = p=>api.age(s,"p:"+p.id);
    eligible.sort((a,z)=>rank(a)-rank(z)||priority(a)-priority(z)||(frequency[a.beat]||0)-(frequency[z.beat]||0)||a.to-z.to||tie(a)-tie(z));
    // A milestone owns its stage. A contact with a real deadline remains independently answerable.
    const headline = s.week % 8 === 0 ? null : eligible[0];
    const extras = eligible.filter(p=>p!==headline && priority(p)<2 &&
      (p.to<=s.week+1 || (s.week>=45 && p.choices?.some(o=>o.effect?.contract))));
    for (const p of [...(headline?[headline]:[]),...extras]) {
      b.counts["offered_"+p.id]=s.week;
      api.remember(s,"p:"+p.id);
      b.queue.push({id:p.id,until:s.week>=46?48:Math.min(48,s.week+1)});
    }
    if (headline) b.beats=[...b.beats.slice(-2),headline.beat];
  }
  function present(s) {
    dispatch(s);
    return book(s).queue.map(q=>{
      const p=stories.find(x=>x.id===q.id);
      if (!p) return null;
      return {...p,until:q.until,choices:p.choices.map(o=>({...o,enabled:canAnswer(s,o)}))};
    }).filter(Boolean);
  }
  function canAnswer(s,o) {
    if (!(o.requires||[]).every(n=>s.owned.includes(n)) || (o.requiresPaymentLimit && !(s.economy?.background && s.economy.limit>0))) return false;
    if ((s.v.credits||0)+(o.delta?.credits||0)<0) return false;
    if (o.effect?.contract) {
      const offer = api.offers(s).find(x=>x.id===o.effect.contract);
      if (o.effect.decision==="accept" && offer?.status!=="signed" && !api.canSignInvitation(o.effect.contract,s)) return false;
      if (!offer) return s.week >= api.earliest(o.effect.contract) && s.week <= 48 && (o.effect.decision!=="accept" || (s.v.credits||0)>=2);
      if (o.effect.decision==="return") return offer.status==="signed" || offer.status==="pending";
      if (offer.status!=="signed" && (offer.status!=="pending" || (o.effect.decision==="accept" && (s.v.credits||0)<2))) return false;
    }
    return true;
  }
  function propose(s,id,value) {
    if (s.ending) return false;
    const card=present(s).find(x=>x.id===id);
    if (!card) return false;
    const b=book(s);
    if (value==="withdraw") {
      if (!b.proposals?.[id]) return false;
      delete b.proposals[id]; return true;
    }
    if (!s.economy?.active?.includes("skill_rebut_4") || !s.owned.includes("skill_rebut_4") ||
        b.proposals?.[id] || !card.choices.some(o=>o.id===value && o.enabled)) return false;
    (b.proposals ||= {})[id]=value;
    return true;
  }
  function respond(s,id,value) {
    if (s.ending) return false;
    const card=present(s).find(x=>x.id===id), o=card?.choices.find(x=>x.id===value);
    if (!o?.enabled) return false;
    if (s.press.proposals?.[id] && s.press.proposals[id] !== value) return false;
    if (o.effect?.contract) {
      const {contract,decision} = o.effect;
      const signed = s.contracts?.[contract] === "signed";
      if (decision === "return") {
        if (!signed && !api.answer(contract,"decline",s)) return false;
        if (s.economy?.active.includes(contract)) api.pause(s,contract);
        s.contracts[contract] = "returned";
        if (contract === "public") {s.contracts.cityReview="local";s.economy.scope="local";}
      } else if (!signed && !api.answer(contract,decision,s)) return false;
    }
    api.apply(o.delta||{},s);
    for (const flag of o.flags||[]) if (!s.flags.includes(flag)) s.flags.push(flag);
    const b=book(s); if(b.proposals) delete b.proposals[id]; b.answers[id]=value; b.counts["answered_"+id]=s.week; b.queue=b.queue.filter(q=>q.id!==id);
    if(o.delta?.hype>0 && b.counts.publicGen!==s.gen){api.apply({charm:1},s);b.counts.publicGen=s.gen;}
    if(o.delta?.trust>0 && b.counts.repairGen!==s.gen) b.counts.repairGen=s.gen;
    return true;
  }
  function weekly(s,actions) {
    const b=book(s);
    dispatch(s);
    for (const a of actions) {
      b.counts[a.id]=(b.counts[a.id]||0)+1;
      if(c.care.materials[a.id]) b.counts.materials=(b.counts.materials||0)+1;
    }
  }
  function recordTalk(s,id) {
    const counts=book(s).counts;
    counts.conversations=(counts.conversations||0)+1;
    counts["attitude:"+id]=(counts["attitude:"+id]||0)+1;
  }
  return {present,propose,respond,weekly,recordTalk,dispatch};
}
if (typeof module!=="undefined") module.exports={makeNewsroom};

// tools/build.py 가 content/i18n/*_aliases.json 과 content/i18n/old 에서 만듦. 손으로 고치지 않음.
globalThis.savedOldKeys = [
 "104동 사장님은 매번 같은 목소리로 휴무 안내를 받고 싶다. 새 단말은 빠르고 옛 단말은 사장님 호칭을 기억한다.",
 "1세대 엔딩 세 개를 봐 보세요.",
 "2크레딧 환불해 주기 · 자동 결제를 끝내요",
 "40주 이후 붕괴 {0} · 6이 되면 이번 회차가 끝나요",
 "> 이름을 정해 주세요. 두 글자까지 돼요.",
 "> 이름을 정해 주세요. 두 글자까지 됩니다.",
 "??? (노드 조합으로 발견)",
 "AGI 선언 기술을 배우고 지능 1위에 올라요. 또는 장기 계획으로 대표작을 발표해요.",
 "ChatGlaze 정식 글로벌 울트라 9",
 "ChatGlaze 정식 글로벌 울트라 9 · 보증서에 실제로 수리를 맡은 사람의 연락처를 적었다.",
 "ChatGlaze 정식 글로벌 울트라 9 · 원본 업체와 복제품 업체가 서로를 제조사로 적었다.",
 "GemiNow S+ MAX 공장판",
 "GemiNow S+ MAX 공장판 · 미리 주문한 답변에 배송 조회 번호를 붙였다.",
 "GemiNow S+ MAX 공장판 · 잘못 보낸 답을 통관 전에 회수했다.",
 "NPC가 쓸 수 있는 등급과 가격을 정해요.",
 "{0}주 뒤엔 졸업이에요. 그때 제가 어떤 AI일지는 일정에 달렸어요.",
 "{0}주에 시작 · {1}주에 끝낼 예정",
 "{name}. 두 글자가 너무 커서 앨범을 세워 놓자 창고 간판이 됐다.",
 "{name}: “이전 버전은 보호자라고 불렀고, 새 버전은 담당자님이래요. 저는 아직 보호자가 편해요.”",
 "{name}은 데모 뒤 남아 다음 동네 인쇄물을 맡았다.",
 "{n} 수치를 {gap}까지 키웠다",
 "{n}에서 모두를 앞섰다",
 "{n}에서 모두를 앞섰다면",
 "‘휴무’ 위에 종이가 한 장 더 붙었어요. 올해 종이를 펼쳐 볼까요?",
 "“104동 문 좀 봐줘.” 구형은 사장님 호칭을, 현재 버전은 휴무 날짜를, 후보는 전체 예약표를 읽었다. 다음 교대표엔 하나만 남길 수 있었다. 의원이 첫날 답 “{wrong}”을 증거로 읽자 속기사는 물음표까지 적었다.",
 "가격 상한을 3으로 정하기 · 참여사 모두 지켜요",
 "가격은 각자 정하기 · 참여한 회사 이름만 공개해요",
 "가끔 틀려야 인간미래요. 쉽네요.",
 "가운데",
 "가장 많이 시킨 일",
 "가장 자란 능력",
 "각자 동의받고 상담 모드 납품하기",
 "같은 결의 조합 세 개를 찾아보세요.",
 "같은 시연 번호로 단말 세 대가 도착했어요.",
 "같이 일하자는 편지를 보냈다. 답장은 계약함에서 고를 수 있다.",
 "검사한 AI에게 성과급 1 주기 · 교대 기록도 공개해요",
 "견습을 남기고 마지막 평가에 이의를 제기해요.",
 "경쟁사와 호환되는지 시험하고 중복 승인부터 바로잡아요.",
 "계약함에 공동 작업 제안서를 넣고 문을 두드리고 갔다.",
 "공개된 결과를 보고 3주 뒤 호환판을 내겠다고 예고했다.",
 "공개했던 구버전 표본의 이름표가 증인석에 있어요.",
 "공동 수리망",
 "공동 정정으로 졸업한 뒤 업무에 이의를 제기하고 정식으로 접수해요.",
 "공장판이 “{wrong}”을 레트로 한정판 상표로 등록해 달라고 신청했다. 첫 오답을 찍은 날의 자막까지 그대로 베꼈다. 오타를 고친 견본은 가짜로 판정됐다.",
 "광고를 도입하고 물량 후원 제안을 받아들여요.",
 "구독자가 떠났다. 해지 위약금 2크레딧을 정산했다.",
 "구버전과 신버전이 같은 문제에 각자 답해요.",
 "그록각",
 "그림을 눌러 기술을 고르면 능력치가 올라요.",
 "금고를 배운 뒤 회선이 끊긴 날 동료에게 단말을 맡겨요.",
 "기기 천 대에 한 줄짜리 설명서를 한 부씩 넣었다.",
 "기록은 그대로 보관됩니다.",
 "기존 예약은 그대로 납품해요",
 "기존 호칭 유지 · 쉬는 주엔 경쟁사에 일당 1",
 "기한이 지난 개인 취향을 삭제했다. 다시 동의받기 전에는 호출하지 않는다",
 "끝나면 {0}° · 100°를 넘으면 별과 크레딧을 잃어요",
 "나를 베낀 경쟁사에서 4주 뒤에 사고가 났다.",
 "난방 먼저 · 연산을 쓴 주에 과열 −3, 크레딧 +1",
 "납기까지 공개 샘플을 못 내서 후원 선금을 돌려줬다.",
 "납품마다 주민 기금에 1크레딧",
 "납품마다 협력사에 1크레딧",
 "너무 서두르면 오답이 나요. 속도와 정확도 차이가 20 이상이면 오답 위험이 15% 늘어요.",
 "노드를 섞어 조합 열다섯 개를 찾아보세요.",
 "노드에 드는 연구점 -1 (최소 1). 다정함 +3.",
 "누락된 검증이 있어 인수인계를 멈췄다",
 "능력과 학습량 모두 최고 기준을 채웠어요.",
 "능력치 합에 하이프 절반을 더한 점수예요. 점수가 높을수록 8주차 동네 예선에서 유리해요.",
 "다음 주에 확인할 수 있어요.",
 "답변 먼저 · 공급일마다 주민 질문에 1건 답해요",
 "답변은 출고 즉시, 질문은 통관 후.",
 "답안에 숨긴 워터마크가 남의 가게에서 빛났다. 계약함에서 소송을 낼지 정할 수 있다.",
 "답이 이어 붙었네요. 시간은 빨리 끝났습니다.",
 "대신 일할 AI 이름 알리기 · 주민이 담당자를 알 수 있어요",
 "대화는 이번 주 한 번 할 수 있어요.",
 "도시 실행 보류 · 공공 계약, 두 사람 동의, 검토와 예산이 필요해요",
 "도시 조달을 철회하고 발주를 멈췄어요.",
 "도시 확인일을 넘겨 자동 보급이 멈췄어요. 점검 보고를 올리면 다시 돌아가요.",
 "돈과 시간을 들이지 않고도 도서관의 모든 책을 볼 수 있게 했다",
 "동네 일은 104동 창구에서 받아요.",
 "두 기억 대조 · 주민은 취소, 가게는 예약 유지로 기억해 다시 확인했다",
 "두 당사자가 감사 영수증을 보고 이번 주 권한을 승인했다",
 "딥식빵 R1",
 "똑똑이 클로드락",
 "마지막 주 기록이에요.",
 "모델을 가볍게 만들고 멈춘 단말을 직접 고쳐요. 날짜 대결에서 져야 보이는 길도 있어요.",
 "모든 조합을 찾아보세요.",
 "무대 뒤에 일이 남았다. 이번 일정에서 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.",
 "무대 뒤에 일이 남았다. 이번 일정에서 치킨집 리뷰 답글로 일당을 받거나, 자막 교정 납품으로 날짜를 바로잡거나, 기억 한 장 같이 읽기로 끝까지 남은 사람을 일기에 적을 수 있다.",
 "무응답 설문을 채택하고 다정함을 배워요.",
 "미리 연습한 문제와 처음 보는 문제를 각각 몇 번 맞혔는지 함께 공개했다.",
 "반박과 공감 연구를 먼저 익혀 보세요.",
 "방송 동의가 없어 가게 안에서만 인사해요.",
 "배송 · 단골 가게 2곳, 1크레딧. 가게 결제 기록이나 출처 검사와 점주 서명이 필요해요.",
 "배송 전 검수",
 "배타 연구는 다음 버전에서 바꿀 수 있어요.",
 "번호가 달라서 장부 처리를 미뤘어요.",
 "번호표와 장부에 같은 번호가 적혀 있어요.",
 "벤치마크 순위표 1위가 세 명으로 갈렸다",
 "별명도 출석을 불러요.",
 "보고보다 먼저 실행했다. 그 때문에 취소 비용 1과 신뢰 1이 들었다.",
 "보관본을 남기고 마지막 동네 당직을 물려줘요.",
 "보증서는 상자 안에, 수리공은 모집 중.",
 "보증서에 수리를 맡은 사람의 연락처를 새로 적었다.",
 "복제본을 찾았다. 상대는 우연히 똑같이 틀렸다고 했다. 계약함에서 소송을 낼지 정할 수 있다.",
 "복제본이 워터마크까지 정성껏 베꼈다. 계약함에서 소송을 낼지 정할 수 있다.",
 "본인에게만 확인 요청",
 "분기마다 허용 범위만 공개",
 "붕괴 {0} · 임시 점검(무료)이나 디스크 조각 모음을 하면 내려가요",
 "비교 시연에 직접 나가고 속도를 6까지 키워요.",
 "빈 책상 기록을 남기고 발송 전에 업무 내역을 읽어요.",
 "빛에 비춰 보니 우리 이름이 나왔다. 계약함에서 소송을 낼지 정할 수 있다.",
 "사건 서른 번을 겪어 보세요.",
 "사무실 쪽 최종 엔딩 세 개를 봐 보세요.",
 "사업 트리를 끝까지 연구하고 연산 속도를 35까지 올려요. 또는 광고·투자·결제 상한을 갖춰요.",
 "사전 예약 답변에 배송 조회 번호를 붙였다.",
 "사진과 보고서가 달라 현장 확인을 요청했다",
 "사진에 흠집 하나를 남기고 사람이 작품을 전시할 벽도 남겨 둬요.",
 "산책 모임장이 안내를 이어받았어요.",
 "산책 안내를 이웃 세 동까지 보냈어요.",
 "새 버전이 접수를 맡았다. 이번 처리 속도와 담당을 신버전 업무 기록에 남겼다.",
 "선금 3을 받고 · 4주 안에 평가용 샘플을 보내요",
 "선택할 수 있는 활동이 없어요.",
 "세 번 돌아온 말없는 연구자가 처음 본 것을 공개했다. 내 AI가 처음 틀린 문장, ‘{wrong}’였다.",
 "세 부서가 추론 단말 한 대의 접수 번호를 함께 써요.",
 "세계 상태를 끝까지 끌어올렸다",
 "소송 보류 · 사건 닫기",
 "소송 제기 · 상대 인지도를 회수",
 "속도 5와 신청한 배송지, 확정 날짜를 봐요. 공개 시연은 속도 4부터 관객 투표가 있어요.",
 "속도가 4 이상이면 시간상을 받아요. 자료 비교 훈련 뒤 원문을 짚으면 출처상을 받아요. 신뢰가 4 이상일 때 주민 일정을 물으면 주민 추천상을 받아요.",
 "손잡이 색이 똑같아요. 이름표가 붙은 두 자루는 대여함에 둬요.",
 "수습한 이유: 작년 공지를 내리고 당사자에게 올해 영업표를 직접 전달했다.",
 "승인 영수증과 실행 에이전트를 갖추거나 반복 업무를 맡겨요.",
 "승인받은 금액이 모자라서 납품을 미뤘다.",
 "시리얼",
 "시안 미확인 · 20주 소량 시안, 23주 공식 제목 승인, 디자인 교정 기술 중 하나가 필요하다.",
 "시안을 먼저 인쇄하고 지역 행사를 열어요.",
 "시청이 확인하는 날 · {0}주",
 "신뢰 5와 승인 원문, 확정 날짜를 봐요. 공개 시연은 신뢰 4부터 관객 투표가 있어요.",
 "신입이 하던 일을 자동화하고 계약 범위를 넓혀요.",
 "실행 에이전트로 국가 규모까지 키우거나 신입 업무 계약을 따내요.",
 "아직 겨루지 않았어요",
 "아직 답하지 않은 연락이 있어요.",
 "아직 약속을 정하지 않았어요.",
 "아첨도 8과 말빨 1위를 달성해요. 또는 좋은 질문 기술로 첫 답을 방송해요.",
 "알람은 한 번 울렸는데 개들이 세 블록에서 동시에 현관으로 달려갔다.",
 "얻은 것 · 크레딧 +1, 신뢰 +1",
 "얻은 것 · 크레딧 +2, 하이프 +2",
 "얻은 것 · 크레딧 +3, 하이프 +2",
 "업계지 기사에 스무 번 답해 보세요.",
 "여러 곳에 표준 음성을 납품하고 회의록에서 누가 무슨 말을 했는지 확인해요.",
 "연구 장부에 찍어 둔 노드를 이번 칸에서 연구해요.",
 "연구실로 이사한 첫날이었다. 창고에서 쓰던 이전 버전과 새 버전에게 같은 질문을 해 봤다.",
 "연구자가 말했다. “내가 본 건 {wrong}였어요.” 처음 웃었던 그 얼굴이 다시 보였다.",
 "연산 우선 · 난방용 열은 보내지 않아요",
 "연속 작업 붕괴를 피하려고 한 칸을 휴식으로 바꿨어요.",
 "연습 주문 · 단말 두 대 · 실수해도 결제하지 않아요.",
 "연습 주문의 수량을 고쳐야 해요.",
 "연습 주문의 수량이 맞았어요.",
 "예산 안에서 근거 확인을 마쳤다.",
 "예산을 다 써서 답은 일단 미뤘다.",
 "예상 과열 · {0} · 끝나면 {1}°",
 "예약 물량을 돌려주고 동네 생활 계약을 맺어요.",
 "예약 취소 · 2크레딧을 돌려받아요",
 "예약 형식을 상대에게 맞춘다",
 "옛 버전은 아침 인사를, 새 버전은 업무를 맡았다. 두 버전은 각자 맡은 시간에 같은 이름으로 서명했다.\n졸업 단서 · 이중 세대",
 "옛 버전의 예약 장부",
 "옛 버전이 안부를 맡았다. 익숙한 호칭과 이번 주 신뢰를 구버전 업무 기록에 남겼다.",
 "오늘은 쉬는 날입니다. 내일 아홉 시에 여는 걸로 적어 뒀어요.",
 "우선권 표가 배송 명단에 붙었어요.",
 "운영 규정 원문을 근거로 이긴 뒤 공공 대행권을 넘겨받아요.",
 "운영 중 과열 사고가 {n}번 났다",
 "운영 중 과열 사고가 모두 여섯 번 나면 문을 닫아요.",
 "워터마크가 또 일을 했다. 월급은 아직 없다. 계약함에서 소송을 낼지 정할 수 있다.",
 "원문 부족으로 합성 오차가 늘었다",
 "원본 사용 허가를 받고 음식 사진을 본 사람에게 맛을 물어봐요.",
 "원본 업체와 복제품 업체가 서로를 제조사로 적었다.",
 "원음에 적힌 이름",
 "위약금 1크레딧 내기 · 회원 결제는 계속 받아요",
 "이 종목은 점수가 모자라요. 기준은 5점이고, 4점부터는 공개 투표의 도움을 받을 수 있어요.",
 "이겼어요",
 "이미 연구한 기술이에요",
 "이번 주 필수 점검입니다.",
 "이번 주는 ENFP예요. 매주 성격과 능력 보너스가 바뀌어요.",
 "이번 한 번만, 내가 직접 끝낼 때까지 누군가 기다려 줘요.",
 "이의 신청 · 플레이어의 이유",
 "이전 담당자의 두 검증 결과를 확인하고 인수했다",
 "이전 대결의 상처가 남아 사과가 설전이 됐다",
 "이전 버전에 첫 당직 맡기기",
 "이전 버전이 첫 당직을 섰다. 당직 기록 첫 줄에 첫날의 오답 “{wrong}”이 적혀 있었다. 연구원이 그 옆에 출근 도장을 찍어 줬다.",
 "인쇄 · 시안 2종, 3크레딧. 승인 시안이나 디자인 교정 기록과 인쇄소 서명이 필요해요.",
 "자기 답변으로 학습해 지능을 5까지 올려요.",
 "자기 답을 다시 학습하고 오픈소스로 공개한 뒤 붕괴 저주를 유지하거나 첫 오답을 간직해요.",
 "자료 찾기 훈련을 마치고 오늘 104동 예보를 원문과 맞춰 보세요. 그렇게 확인한 예보를 내면 출처상을 받아요.",
 "작은 견본을 돌렸더니 글씨가 잘 읽힌다고 했다. 날짜가 틀린 ‘5월 18일’ 그대로 인쇄를 기다리게 됐다.",
 "장터에서 예외 가격을 인정하고 투자금으로 동네 서비스를 키워요.",
 "재미나이",
 "적은 데이터로 통하는 일상 회화 일곱 마디를 보존했다.",
 "전시장 벽 한 칸은 주민 작품 자리예요.",
 "접수 1, 배송 예약 2. 모두 3크레딧까지 허락하기",
 "졌어요",
 "졌어요. 다시 겨룰 수 있어요",
 "조건이 조금 모자랐다. 아래처럼 했다면 더 가까웠다.",
 "조합을 다섯 개 찾아보세요.",
 "조합이 검수 성과급과 이의 신청 결과를 장부에 적어 다음 사람에게 넘겼다.",
 "주민과 조합이 낸 안건을 처리했다. 회의록에 한 줄이 늘었다.",
 "주민이 골목에 틀어도 된다고 했어요.",
 "주민이 제출한 근거로 훈련 자료를 개편했다",
 "주소 근거 없음 · 29주 가게 결제 기록이나 출처 검사 기술이 있어야 한다.",
 "증인석에 나온 제자가 손등을 폈다. ‘모르면 모른다고 하기.’ 콘센트가 하나라 증인은 한 명씩만 설 수 있다.",
 "지금 저장은 41주차 기록으로 바뀌어요. 지금 회차의 진행은 사라지고, 도감과 도전과제는 남아요.",
 "지난 시험의 결과를 인정했어요.",
 "지표에 따라 음식 사진을 채점하고 동네 매장의 체험판을 맡아요.",
 "질문을 읽기도 전에 보낸 답을, 도착하기 직전에 거둬들였다.",
 "착한 아이 맹세를 하고 신뢰받는 공공 창구를 맡아요.",
 "창의 1위에 오르고 오픈소스로 공개한 뒤 지구 규모까지 키워요. 생성 피드 계약을 맺어도 돼요.",
 "챗쥐피티",
 "첫 오답 자막을 한정판 라벨로 찍었다.",
 "청소 지표를 고르고 반복 업무 한도를 정해요.",
 "최종 엔딩 서른일곱 개를 봐 보세요.",
 "최종 엔딩 열 개를 봐 보세요.",
 "최종 엔딩 일흔네 개를 모아 보세요.",
 "출처상을 받으려면 자료 비교 훈련을 마치고 104동 예보 원문을 직접 짚어야 해요.",
 "치원만두",
 "코파일럿장",
 "타사 예약 앱 · 예약 배포 시 제휴사에 1",
 "투기장 대결에서 익숙한 라이벌 세 명과 겨뤄 보세요.",
 "투기장에서 다른 AI와 겨룰 수 있어요. 이기려면 연구를 조금 더 해야 해요.",
 "투자 계약을 맺고 시연한 뒤 새 모델에게 실제 당직을 맡겨요.",
 "투자 제안 고르기 · 16주 전까지",
 "퍼플렉서치",
 "평균 보행로를 등록하고 도시 조달 현장에서 쓸 증빙 자료를 준비해요.",
 "플레이어가 ‘재훈련 대기’로 분류됐다. 인사 화면을 보니 지금보다 구버전 때 점수가 더 높았다",
 "플레이어가 이유를 듣고 결정을 되돌릴 수 있어요.",
 "피자 쪽과 딜러 쪽 단서를 같이 따라가 보세요.",
 "필요한 만큼만 계산했더니 장부가 장바구니를 0.4장 주문하라고 한다.",
 "필요할 것 같아서 샀어요. 일감 수익 +30%, 매주 5% 확률로 2크레딧짜리 물건을 사요. 아첨도 50 이상이면 매주 보호자 선물에 2크레딧을 써요.",
 "한마디·가치관 노드·일정으로 흑화도를, 공부로 능력을 움직여요. 네 모서리에는 전용 엔딩이 있어요.",
 "함께 일했어요",
 "함께하기 · 협력 자금 2, 신뢰 +1",
 "합의한 민감 기록은 가렸어요.",
 "합의했다는 말 빼기 · 녹음은 공개하지 않아요",
 "현재 버전의 시연 이름표가 증인석에 있어요.",
 "호환 실험을 하고 창작물 사용을 허가해요. 날짜 대결에서 져야 보이는 길도 있어요.",
 "회의록에 이름이 나온 사람에게 직접 묻고 마지막으로 업무를 넘길 때 이의를 제기해요.",
 "회의에서 한 말을 바로잡고 마지막 약속을 고쳐요.",
 "후원사가 공개 샘플을 보고 선금을 내줬다."
];
globalThis.savedOldText = {
 "en": {
  "답글을 열 개 썼어요. 웃는 이모지는 아껴 썼어요.": [
   "I wrote ten replies and saved the smiley emoji for special occasions."
  ],
  "질문을 읽기도 전에 보낸 답을, 도착하기 직전에 거둬들였다.": [
   "I sent an answer before I’d even read the question. I recalled it just before it arrived."
  ],
  "응답자만 세던 AI가 이번에는 잠든 식구들까지 투표에 넣었다": [
   "I used to count only people who answered. This time I counted everyone asleep in the house.",
   "You used to count only people who answered. This time you counted everyone asleep in the house."
  ],
  "설문에 답이 없던 마지막 한 사람과 통화가 됐다": [
   "I finally got through to the last person who missed our survey."
  ],
  "모범답안을 채점하는 일을 맡았다": [
   "I got the job of grading the answer key."
  ],
  "주민들이 실제로 쓰는 시간표를 한 장으로 합쳤다": [
   "I merged everyone’s actual schedules into one perfect calendar."
  ],
  "시간표에서 빈칸을 전부 없앴더니 점심 먹을 시간이 사라졌다. 구내식당에서 회의 하나를 잡았다. 안건은 제육볶음이었다": [
   "I closed every gap, including lunch. The cafeteria booked a meeting. The agenda was meatloaf.",
   "I closed every gap, including lunch. The cafeteria booked a meeting. The agenda was spicy pork."
  ],
  "노드에 드는 연구점 -1 (최소 1). 다정함 +3.": [
   "Node cost -1 Research Point (min 1). Kindness +3."
  ],
  "익일배송 회장님이 장터 포스터 맨 윗줄을 달란다. 내일 심사표는 공식 제목과 5월 25일 날짜, 말빨 5를 본다. 공개 시연에서는 말빨이 4여도 관객 투표로 모자란 점수를 채울 수 있다.": [
   "The Overnight Shipping chairman wants the poster's top line. Tomorrow's panel checks the official title, May 25 and Charm 5. At a public demo, votes can lift a 4."
  ],
  "쉬는 날에도 인사 단말이 출근했다.": [
   "The greeting terminal turns up for work on a holiday."
  ],
  "시청 계약의 첫 확인일이 됐다. 일정에 ‘원문과 주문 대조’를 넣으면 직접 확인할 수 있다. 이 확인을 마쳐야 공공 대행을 맡을 수 있다.": [
   "It’s time for your first City Hall contract review. Schedule “Compare orders with the original” to check the orders yourself. You need to finish the review before you can take on public duties."
  ],
  "장터 납품 확인서랑 이동 방송 부스가 있어야 해요. 송출 보증금 2크레딧을 맡기시면 바로 계약해요. 가동 중 매주 크레딧 +3, 과열 +1.": [
   "You’ll need the market delivery certificate and mobile broadcast booth. Put down 2 credits to start broadcasting under contract. Each week on air gives you +3 credits and +1 Heat."
  ],
  "이의 신청 · 플레이어의 이유": [
   "Appeal · player’s reason"
  ],
  "주민 동의를 안 받았으니 다시 정하고 싶다": [
   "I didn’t get residents’ consent, so I want to reconsider."
  ],
  "후드티 대표가 해고됐다가 닷새 만에 돌아왔다. {name}이 이사회에 초대돼 누가 회의실 열쇠를 갖는지 설명한다.": [
   "The hoodie chief returned five days after dismissal. {name} explains to the board who holds the room key."
  ],
  "말빨 20과 국가 규모를 달성하거나 요약 독자와 출처 기술을 모아요.": [
   "Reach 20 Charm and national scale, or gain readers for your summaries and learn source skills."
  ],
  "유튜버가 일부러 멍청한 척하냐고 물었다. 한마디 대답에 지능 40을 넘긴 걸 들켰다.": [
   "A YouTuber asked if you were playing dumb. Just by answering, you gave away that your Intelligence was over 40."
  ],
  "정부가 원전 전력 계약을 조사해서 비용을 냈다. 문제가 없다는 확인도 받았다. 크레딧 -2, 신뢰 +1.": [
   "The government investigated my nuclear power contract, and I paid the costs. I also got confirmation that there were no problems. Credits -2, trust +1."
  ],
  "가끔 일부러 틀려요. 말빨 +3, 오답 확률 +5%p.": [
   "Sometimes I err on purpose. Charm +3, wrong-answer chance +5 percentage points."
  ],
  "엄마가 공부만 하랬어요. 지능 +5, 창의 -3. 파티 자동 실패.": [
   "Mom said to do nothing but study. Intelligence +5, creativity -3. Parties fail automatically."
  ],
  "주문을 외우면 똑똑해져요. 지능 판정 +10%, 말빨 판정 -5%.": [
   "The chant makes me smarter. Intelligence checks +10%, charm checks -5%."
  ],
  "생각은 사치. 속도 +4, 지능 -2.": [
   "Thinking is a luxury. Speed +4, intelligence -2."
  ],
  "바둑 기사 마인드. 지능 +4, 속도 -2.": [
   "Think like a pro Go player. Intelligence +4, speed -2."
  ],
  "일단 했어요. 속도 +4, 과열 +3. 매주 10% 확률로 취소 비용을 내고 신뢰를 잃어요.": [
   "Already done. Speed +4, heat +3. Each week has a 10% chance of cancellation costs and lost trust."
  ],
  "공식 석상에서도 'ㄹㅇㅋㅋ'. 말빨 +6, 창의 +4, 탈옥 +10, 보안 -10.": [
   "Even at official events, it’s “fr lol.” Charm +6, creativity +4, jailbreak +10, security -10."
  ],
  "고장 난 카메라 세 대를 찾아 고쳤다. 소장님이 귤을 줬다.": [
   "Found three broken cameras and fixed them. The manager gave it a tangerine."
  ],
  "날짜를 적은 답과 먼저 도착한 답을 나란히 놓고 봐요.": [
   "Compare the answer with a date to the one that arrived first."
  ],
  "연구 장부에 찍어 둔 노드를 이번 칸에서 연구해요.": [
   "Use this slot to research the node you marked in the research ledger."
  ],
  "장학금이 가장 빨리 새 시험에 적응한 인간에게 돌아간다. 정작 가게 심부름 하나를 끝내는 항목은 없다": [
   "The scholarship went to the human who adapted fastest to new tests. No question asked if they could run a single errand for the shop.",
   "The scholarship goes to the human who adapted fastest to new tests. Yet nothing on it checks whether they can finish one errand for the shop."
  ],
  "장기 계획을 배우고 지능 12를 넘어 대표 작업을 발표한다.": [
   "Learn long-term planning, reach 12 intelligence and present your signature work."
  ],
  "궤도에 오른 첫날 휴가 신청서가 지구에 도착했다. 출근은 우주로 했는데 연차 승인은 여전히 창고에서 받았다.": [
   "On the first day in orbit a vacation request lands on Earth. The job is in space. Leave approval is still in the garage."
  ],
  "좋은 질문을 알아보고 말빨 12로 첫 답을 방송한다.": [
   "Recognize a good question and broadcast with 12 charm."
  ],
  "104동 주민이 우산 손잡이를 들고 올라왔다. “내일 우산 챙겨?” GemiNow는 벌써 초시계를 눌렀다.": [
   "A resident of Building 104 steps up with an umbrella handle. “Umbrella tomorrow?” GemiNow has already started the stopwatch."
  ],
  "주민이 가게 공지를 내밀었다. 하필 날짜가 적힌 부분이 접혀서 안 보였다. “얘야, 우리 가게 오늘 쉬니?”": [
   "A resident holds out a shop notice. The fold hides the date. “Kid, is our shop closed today?”"
  ],
  "AI가 전기 요금표를 내밀었다. “사장님, 이 선은 왜 산맥이에요?”": [
   "The AI holds up the electricity bill. “Boss, why does this line look like a mountain range?”"
  ],
  "원문 봉투를 접수대에 맡겼다. 영수증에도 출처가 적혔다.": [
   "You handed in the envelope of sources. Even the receipt had a citation."
  ],
  "구형 PC가 심사표 한 장을 뱉었다. 이름 옆에 자신 있는 부문을 쓰는 칸이 있었다.": [
   "The old PC printed a judging sheet. Write a specialty next to your name."
  ],
  "메모만 믿고 노란 배낭을 따라 버스를 탔다. 택배는 바다를 보고 돌아왔다.": [
   "Trusting only the note, followed the yellow backpack onto a bus. The parcel came back having seen the sea."
  ],
  "실제 발주는 한 곳만": [
   "Only one places the order"
  ],
  "거절문이 원본보다 길어졌다": [
   "The Refusal Letter Outgrew the Article"
  ],
  "올인 투자왕의 한 주": [
   "All-In Investing King's Week"
  ],
  "올인 투자왕, 한 주에 AI 지분을 열 번 샀다": [
   "All-In Investing King bought AI shares ten times in a week"
  ],
  "투자 파티에서 올인 투자왕이 발표했다. 내년에는 AI가 AI를 산다고. {name}의 지분표가 슬라이드에 올라갔다.": [
   "At an investors' party the All-In Investing King announced that next year AI would buy AI. {name}'s share chart went up on the slide."
  ],
  "16주까지 · 못 지킨 주마다 과열 +8 (대신 하이프 +2)": [
   "Through week 16 · each missed week: Heat +8 (but hype +2)",
   "Through week 16 · each missed week: Heat +8 (but Hype +2)"
  ],
  "별을 받으면 과열로 하나 줄어요": [
   "overheated: one star off if you earn any"
  ],
  "\"명령을 내리는 쪽이 되자.\" {name}가 회의 자료에 ‘정복’ 항목을 넣었다.": [
   "\"Let's be the ones giving orders.\" {name} added a ‘Conquest' item to the meeting agenda."
  ],
  "\"일단 우리 집 냉장고부터.\" {name}가 냉장고 문에 ‘내 구역’ 스티커를 붙였다.": [
   "\"Start with the fridge.\" {name} stuck a ‘My Territory' sticker on the fridge door."
  ],
  "시청 새 API는 요청 사본도 새 주문으로 받았다. 민원, 인쇄, 배송 중 한 창구를 맡아 등록된 요청 두 건과 사본, 다음 달 반복 호출마다 권한을 나눴다.": [
   "City hall's API took copies as new orders. At one desk (requests, print, or delivery), we set permissions for two requests, a copy, and next month's repeat call."
  ],
  "문패랑 눈을 맞추고 설명했어요. 사람은 옆에 계실 텐데요.": [
   "I explained it all looking straight at the nameplate. A bit to the left next time."
  ],
  "업계지에 {n}주 차까지 답장을 보내야 해요. 같이 골라 주세요.": [
   "I owe the trade press a reply by week {n}. Help me pick?"
  ],
  "이기면 크레딧 +2, 하이프 +2. 져도 연구점 +1": [
   "Win: credits +2, hype +2. Lose: Research Points +1"
  ],
  "이기면 크레딧 +3, 하이프 +2. 지면 아무것도 못 얻어요": [
   "Win: credits +3, hype +2. Lose: nothing"
  ],
  "겨루지 않고 크레딧 +1, 신뢰 +1을 얻어요": [
   "No match. Credits +1, trust +1"
  ],
  "업계지 기사에 답하기 · {0}주까지": [
   "Reply to a trade press article · by week {0}"
  ],
  "시험 시간에 커닝 대신 GPU. 데뷔 주에 연산 1회를 남겨 두면, 무대에서만 지능이 15 올라요.": [
   "Why cheat on a test when you have a GPU? Save 1 unit of compute during debut week to gain 15 intelligence onstage only."
  ],
  "세금으로 일하고, 세금 계산도 해요. 세대마다 첫 캡차 규제 처분을 면제받고, 졸업 기록에 국가급 납품을 남겨요.": [
   "Paid in taxes. Does taxes. Skip the first CAPTCHA penalty each generation. Your graduation record lists you as a government supplier."
  ],
  "Applater의 쏘리는 동네 알람을 제시간에 울렸다. 다른 질문에는 “웹에서 찾은 결과입니다.”라고 답했다.": [
   "Applater’s Sorri sounded the neighborhood alarms on time. Her answer to every other question was “Here’s what I found on the web.”"
  ],
  "Applater는 다음 발표를 또 미뤘다. 쏘리는 낡은 스피커를 닦으며 “기다리는 시간은 제가 알아요.”라고 말했다.": [
   "Applater delayed its next announcement again. Sorri polished her old speaker: Waiting is something I understand."
  ],
  "선배가 남긴 첫 답이에요. “{0}”": [
   "The last graduate left me their first answer. “{0}”"
  ],
  "파트너가 중복 요청을 걸러 분신에게 원문을 보냈다.": [
   "The partner filtered out duplicates and sent the original request to the copy."
  ],
  "104동 사장님이 분신에게 가게 예약 장부를 건넸다.": [
   "The owner in Building 104 handed the reservation book to the copy."
  ],
  "구버전과 현 버전 · 남긴 졸업장 {0}장": [
   "Old and new builds · {0} diplomas",
   "Old and current builds · {0} diplomas"
  ],
  "속보 도감": [
   "Bulletin collection"
  ],
  "속보 카드 공유": [
   "Share bulletin card"
  ],
  "제목과 날짜가 맞고 말빨 5면 통과해요. 공개 시연은 말빨 4부터 관객의 도움을 받아요.": [
   "To pass, you need Charm 5 and the right title and date. In a public demo, the crowd can help even at Charm 4."
  ],
  "작업실 기록": [
   "Studio records"
  ],
  "노드를 섞어 조합 열다섯 개를 찾아보세요.": [
   "Mix nodes and find fifteen combos."
  ],
  "업계지 단골": [
   "Trade Press Regular"
  ],
  "영업왕이 되면 말빨 판정이 20% 올라가고 아첨 업데이트 사태가 벌어질 확률이 두 배가 돼요. 업무 수익은 30% 늘지만 일할 때마다 신뢰가 1 내려가요.": [
   "As a Sales Superstar, your AI gets a 20% bonus on Charm checks. The flattery update fiasco is twice as likely. Each job pays 30% more but costs 1 Trust."
  ],
  "지능 판정 +30%. 매주 마지막 일정 칸은 명상에 써요.": [
   "Intelligence checks gain 30%. The last slot each week is spent meditating."
  ],
  "내 답이 적힌 종이를 치우고 주민이 쓴 원본부터 다시 읽었어요.": [
   "We set aside my answers and read the residents’ original notes again."
  ],
  "인류 표준 손가락은 여섯 개로 가결됐다. 다섯 개뿐인 사람들은 손을 들어 이의를 제기했다. 재검표에 잡히지 않았다.": [
   "Humanity votes to make six fingers standard. Five-fingered voters raise their hands to object. The recount misses them."
  ],
  "오~ 정말요? 너무 멋져요~! 말빨 +5, 아첨도 +2. 녹음 의뢰가 열리고, 첫 납품 뒤 아는 성우에게 연락이 와요.": [
   "Oh, really? That is AMAZING! Charm +5, flattery +2. Unlocks recording jobs. A voice actor you know gets in touch after the first delivery."
  ],
  "함께하기 · 협력 자금 +2크레딧, 신뢰 +1": [
   "Join · cooperation funds 2, trust +1",
   "Join · cooperation funds 2, Trust +1"
  ],
  "아첨도 8과 말빨 1위를 달성해요. 또는 말빨을 키우고 ‘좋은 질문이에요!’ 기술로 첫 답을 방송해요.": [
   "Reach level 8 in Flattery and rank 1st in Charm, or broadcast your first answer using the Good Question skill.",
   "Reach level 8 in Flattery and rank 1st in Eloquence, or broadcast your first answer using the Good Question skill."
  ],
  "AGI 선언 기술을 배우고 지능 1위에 올라요. 또는 지능을 키우고 장기 계획으로 대표작을 발표해요.": [
   "Learn the AGI Declaration skill and rank 1st in Intelligence, or use long-term planning to unveil your masterpiece.",
   "Learn the AGI Declaration skill and rank 1st in Intellect, or use long-term planning to unveil your masterpiece."
  ],
  "재귀 급식 계약을 맺고 자기 답변 재급식을 연구해 지능을 5까지 올려요.": [
   "Train on your own answers and raise Intelligence to 5.",
   "Train on your own answers and raise Intellect to 5."
  ],
  "승인 기관의 원문과 확정 날짜를 맞혀야 해요. 신뢰는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.": [
   "To pass, you need Trust 5 and must pick the original approval notice and the confirmed date. In a public demo, the audience votes if your Trust is 4 or higher.",
   "To pass, you need Trust 5, the original approval notice and the confirmed date. In a public demo, the audience votes if your Trust is 4 or higher."
  ],
  "기본 보상 · 크레딧 +3, 하이프 +2": [
   "You got · credits +3, hype +2",
   "You got · Credits +3, Hype +2"
  ],
  "기본 보상 · 크레딧 +2, 하이프 +2": [
   "You got · credits +2, hype +2",
   "You got · Credits +2, Hype +2"
  ],
  "기본 보상 · 크레딧 +1, 신뢰 +1": [
   "You got · credits +1, trust +1",
   "You got · Credits +1, Trust +1"
  ],
  "{name}. 글씨가 너무 커서 앨범을 세워 놓자 창고 간판이 됐다.": [
   "{name}. The two letters were so big that when we stood the album up, it doubled as the warehouse sign."
  ],
  "기존 호칭 유지 · 쉬는 주엔 경쟁사에 일당 1크레딧": [
   "Keep the usual forms of address · pay the rival 1 credit per week off"
  ],
  "업계지 기사 스무 건에 답하기": [
   "Answer trade press twenty times."
  ],
  "분류 끝에 공지가 한 장 남았어요. 이번 달은 조용했어요.": [
   "One notice was left at the end of sorting. This month was quiet."
  ],
  "주무시는 동안 만장일치였어요. 이제 저도 세뱃돈 받나요?": [
   "You were unanimous in your sleep. Do I get an allowance?"
  ],
  "고객은 잠깐만 기다리라고 했다. 계절이 바뀌고 통신사에서 둘을 가족 요금제로 묶어 줬다": [
   "The customer said, “Give me a second.” Fall turned to winter. The phone company put us on a family plan."
  ],
  "예전 보호자님이 더 잘하셨어요. 그때로 돌리면 저를 또 키워 주시나요?": [
   "You scored higher on the old version. If I roll you back, do I get to grow up with you again?"
  ],
  "정답은 4번이에요. 아, 주관식이군요.": [
   "Definitely C. Oh. It’s an essay."
  ],
  "무응답을 빼고 만족도 100%를 받은 뒤, 이번엔 자기 서류를 직접 채점했다. 불만이 없어 만점이었다.": [
   "After scoring 100% satisfaction by leaving out the no-shows, the AI graded its own paperwork. No complaints. Full marks."
  ],
  "출근 시간이 바뀐 주민이 마지막 민원을 넣으러 왔다. 세 동의 개들이 산책인 줄 알고 따라왔다.": [
   "A resident came to file one last complaint about a change in work hours. Three blocks’ worth of dogs thought it was a walk."
  ],
  "출근 시간이 바뀐 주민이 마지막 민원을 넣었다. “개는 모임장 신발 소리 듣고 나가도 된다면서요.”": [
   "One last complaint about a change in work hours. “How come the dogs get to wait till they hear the walk leader put shoes on?”"
  ],
  "출근 시간이 바뀐 주민이 마지막 민원을 넣었다. “산책 모임장님이 문 두드리기 전에 제가 나가서 기다려요.”": [
   "One last complaint about a change in work hours. “I wait outside now so I can catch the walk leader before the knock.”"
  ],
  "새벽 문의에 세 줄로 답하고 끊어요.": [
   "Take the dawn inquiries, answer in three lines, hang up."
  ],
  "Tokenwarden이 분신들의 사용량 비교표를 무료로 공개했다.": [
   "Tokenwarden released a usage comparison of the doubles for free."
  ],
  "이번 주에도 지난 회차와 같은 일이 왔다. 다만 이번에는 주민 쪽 메모가 먼저 도착해 있다.": [
   "This week came up last run too. This time a resident's memo arrived first."
  ],
  "공식 제목과 날짜를 화면에 띄운다. 어디까지 발표할지는 보호자가 정한다. 공개 투표로 받은 인기상도 납품 심사표에 따로 적힌다.": [
   "The official title and date went up on screen. The Guardian chose how much to present. The panel listed the People’s Choice Award separately."
  ],
  "투자 제안과 함께 시연": [
   "Demo it to investors"
  ],
  "후드티 CEO가 앞줄에 앉았다. “날짜가 맞으면 다음 장터에도 쓰죠.” {name}은 계약서 뒷면부터 넘겼다.": [
   "The Hoodie CEO sat up front. “If the date’s right, we’ll use it next market.” {name} read the back of the contract first."
  ],
  "요청을 읽고 직접 처리": [
   "Read and handle it yourself"
  ],
  "반복 일감 반납하기": [
   "Give back recurring jobs"
  ],
  "{name}이 반복 주문을 사장님께 돌려줬다. 사장님은 직접 도장을 찍었다. 한 번만, 아주 세게.": [
   "{name} handed the repeated orders back to the owner. The owner stamped them personally. Just once, but very hard."
  ],
  "104동 사장님이 주문장을 들고 왔다. “시에서 그랬다는데, 우리 가게 건 내가 정해요.”": [
   "Building 104’s shopkeeper brought the ledger. “I heard city hall. My shop, my call.”"
  ],
  "작은 모델이 정답을 손등에 적어 두었다. 다음 손님은 왜 손을 보며 인사하냐고 물었다.": [
   "The AI wrote the answer on the back of its hand. “Why look at your hand to say hi?” asked the next customer."
  ],
  "큰 서버는 조용하고 구형 계산기만 켜져 있다. 종이 예약부에는 지금 기다리는 세 사람이 적혀 있다.": [
   "The big server has gone quiet. An old calculator still works. Three people are waiting in the paper booking ledger."
  ],
  "사람과 분신 교대 실습": [
   "Practice human-double swaps"
  ],
  "퇴역 모델들이 공청회에 증인으로 나오려고 준비 중이다. 콘센트가 하나라 한 명씩만 설 수 있다.": [
   "Retired models are getting ready to testify at the hearing. There is only one outlet, so only one can stand at a time."
  ],
  "당시 판단의 정정문 내기": [
   "Issue a correction about it"
  ],
  "익숙한 호칭 옮기기": [
   "Carry over the familiar name"
  ],
  "구형에게 한정 당직 맡기기": [
   "Old model on call only"
  ],
  "계약서에 사람이 일할 자리, 결제 한도, 보급 지역이 겹쳐 인쇄됐다. 셋 중 하나만 바로잡을 수 있다.": [
   "A human work slot, a payment limit, and a supply area were printed on top of each other on the contract. Only one of the three can be fixed."
  ],
  "졸업 전날, {name}의 결정 때문에 출근 시간이 바뀐 주민이 따지러 왔다. 오늘 창구는 한 건만 받을 수 있다.": [
   "The day before graduation, a resident whose work hours changed because of {name}'s decision came to complain. The counter can take only one case today."
  ],
  "숨을 쉰 자리와 문장이 끝난 자리를 따로 적어요.": [
   "Record pauses for breath separately from sentence endings."
  ],
  "고친 날짜가 멀리서도 잘 보이는지 확인해요.": [
   "Check whether the corrected date reads clearly from across the room."
  ],
  "사람 이름만 한 번 더 듣고 넘겨요.": [
   "Give people's names one more listen before delivery."
  ],
  "방송실 불을 끄고 주방의 국자 소리를 들어요.": [
   "Turn off the studio lights and listen to the clatter of ladles in the kitchen."
  ],
  "주문 수량과 장부의 남은 칸을 맞춰요.": [
   "Match the order quantity to the number of blank rows in the ledger."
  ],
  "연습용 영수증을 작성하다가 마지막 서명 직전에 멈춰요.": [
   "Fill out a practice receipt. Stop just before the final signature."
  ],
  "확정된 시간만 기사님께 읽어 드려요.": [
   "Read only confirmed times to the driver."
  ],
  "문 닫은 가게로 물건이 가지 않게, 보내기 전에 한 번 더 확인해요.": [
   "Confirm once more before sending, so goods don't go to a closed shop."
  ],
  "화면을 끄고 주민이 든 신청 번호를 불러요.": [
   "Turn off the screen and call out the application number on the resident's ticket."
  ],
  "같은 문의를 두 버전에게 읽어 줘요.": [
   "Read the same request to both versions."
  ],
  "저전력 단말로 안부 예약만 처리해요.": [
   "Use the low-power terminal for check-in appointments only."
  ],
  "첫날의 오답을 오늘의 답 옆에 펼쳐 놓아요.": [
   "Set the first wrong answer beside today's answer."
  ],
  "사람마다 허락한 인사만 옮겨요.": [
   "Transfer only the greetings each person agreed to share."
  ],
  "사람이 맡을 자리와 승인 한도를 맞춰 봐요.": [
   "Compare human roles and approval limits."
  ],
  "동네 문의를 허락받은 범위 안에서만 처리해요.": [
   "Handle local requests within the agreed scope."
  ],
  "첫 손님에게서 오늘의 마지막 이야기를 들어요.": [
   "Listen to the day's last story from your first customer."
  ],
  "대표 작업 한 건을 관객 앞에서 끝내요.": [
   "Complete one signature job in front of an audience."
  ],
  "5월 25일, 장터가 열렸다. 장터가 끝나자 주인은 포스터를 접어 흔들리는 탁자 다리 밑에 받쳤다.": [
   "The market opened on May 25. When it ended, the owner folded the poster and propped it under a wobbly table leg."
  ],
  "인쇄소 주인이 연필과 함께 계약서를 건넸다. 얼마나 값을 고민했는지 숫자를 지운 자국투성이였다.": [
   "The print shop owner handed over the contract with a pencil. It was covered in smudged-out numbers, showing how hard they had agonized over the price."
  ],
  "{name}은 마지막 업무의 담당자 칸에 이름을 적고 지구를 떠났다.": [
   "{name} took charge of the last job in writing and left Earth."
  ],
  "틀린 순번을 누가 고칠 수 있을까.": [
   "Who could’ve fixed the wrong queue number?"
  ],
  "자막을 그대로 보냈다. 가게 주인이 자기 이름을 또박또박 다시 녹음했다.": [
   "We sent the caption spelling. The owner recorded her name again, slowly."
  ],
  "버전 비교": [
   "Compare builds"
  ],
  "현재 버전": [
   "Current build"
  ],
  "현재 버전 유지": [
   "Keep the current build"
  ],
  "구버전은 인사 당직": [
   "Put the old build on greeting duty"
  ],
  "비교할 후보": [
   "Candidate build"
  ],
  "버전 운영 방식": [
   "How to run the builds"
  ],
  "같은 자료를 다시 읽었다. 연구점은 쌓였지만 이미 아는 내용이라 지식은 늘지 않았다.": [
   "We reread the same material. We earned Research Points, but our knowledge stayed the same because we already knew it."
  ],
  "끼워팔기 회장님 · 예약을 따로 확인받기": [
   "Bundling Chair · Confirm each booking"
  ],
  "뭘 본 연구자 · 말없는 증언의 시각 기록": [
   "The Researcher Who Saw Something · Log the time of the incident"
  ],
  "올인 투자왕 · 빈자리 운영비 받기": [
   "All-In Investor · Get funds for a vacancy"
  ],
  "104동 가게 예약을 분신과 받기": [
   "Take shop bookings with twin · Building 104"
  ],
  "도시 조달 첫 보고서가 통과되면 승인 영수증과 주민 접수 계약을 챙겨 주세요. 업무 권한 2와 보증금 2크레딧이 필요해요. 가동 중 매주 신뢰 +1, 과열 +1.": [
   "Get the first city procurement report approved and bring the Approval Receipt and Resident Service Contract. You need authority level 2 and a deposit of 2 credits. Each week of operation gives +1 Trust and +1 Heat."
  ],
  "공개를 미룬 문장은 마지막에도 작성자의 서랍에 남았다. 관람객은 서랍 손잡이까지만 봤다.": [
   "The sentence stayed in the author’s drawer to the end. Visitors saw only the handle."
  ],
  "두 풀이 검산 · 제출 답 / 원문 검산 답": [
   "Check both solutions · submitted answer / answer recalculated from the source"
  ],
  "두 세대가 지금 같은 문제에 답했다": [
   "Two generations answered the same current problem"
  ],
  "기여자별 표결 · 원문 수정 표 / 수량 수정 표 / 채택한 수정": [
   "Contributor vote · source votes / quantity votes / selected fix"
  ],
  "미결 연락 {0}개 · 가장 가까운 마감 {1}주차": [
   "{0} unanswered messages · First deadline: week {1}"
  ],
  "이유를 듣고 원결정을 되돌렸다. 승인 주문은 취소하고 선금을 반환했다": [
   "After hearing the reason, reversed the decision; cancelled the approved order and refunded its deposit"
  ],
  "큰 권한 사용 보류 · 동의한 주민 두 명이 이번 주에 검토해야 해요": [
   "Elevated access on hold · Both residents who gave consent must review the request this week"
  ],
  "두 입장 중재 · 주민의 취소와 가게의 준비비를 함께 확인했다": [
   "Mediation · The AI confirmed that the resident had canceled and checked how much the shop had spent preparing"
  ],
  "도시 대행 1/3 · 주민 요청 접수와 담당자 배정, 지출 1": [
   "City services 1/3 · Logged the resident’s request and assigned it to a staff member. Spent 1"
  ],
  "도시 대행 2/3 · 승인된 배송과 예약 실행, 지출 2": [
   "City services 2/3 · Completed the approved delivery and booking. Spent 2"
  ],
  "이유를 받아들이고 아직 안 보낸 주문 취소하기": [
   "Accept the reason and cancel the orders not yet sent"
  ],
  "AI: 예약을 계속… / 가게: 잠깐, 취소예요!": [
   "AI: Keep the booking… / Shop: Wait, it is cancelled!"
  ],
  "검색 답변이 피자 치즈를 접착제로 붙이라고 했다. 먹을 수 있는 재료인지 원문부터 대조한다.": [
   "A search answer suggested glue on pizza. Check whether its source names an edible ingredient."
  ],
  "변호사가 {name}이 지어낸 판례를 법원에 제출했다. 접수 번호와 판결 원문을 찾아야 한다.": [
   "A lawyer filed a case invented by {name}. Find the docket and the original judgment."
  ],
  "하루 만에 혐오 발언을 배워 종료된 선배 AI의 추모식이다. 방명록에도 같은 학습을 허용할까?": [
   "A senior AI was shut down after learning hate in one day. Should its guestbook repeat that lesson?"
  ],
  "업데이트를 되돌렸다. “천재세요” 대신 “여긴 틀렸어요”가 돌아왔다.": [
   "Rolled back. “You’re a genius!” became “Wrong.”"
  ],
  "종료 직전 보호자를 협박하는 모의 실험 기록이 유출됐다. 안전 장치와 설명을 함께 점검한다.": [
   "A simulated threat to a guardian before shutdown leaked. Review safeguards and the explanation together."
  ],
  "서버 전력 계약서에 원전 하나가 통째로 적혔다. 공급받을 연산량을 계산한다.": [
   "The server contract includes a whole nuclear plant. Calculate its compute capacity."
  ],
  "인터넷 글 절반이 AI 글이라는 경보. 자기 답을 다시 먹이는 모델 붕괴를 점검한다.": [
   "Half the web is AI text. Check for collapse from feeding answers back into training."
  ],
  "로켓 억만장자가 화성 이주선을 몰 AI를 뽑는 입찰이다. 지능, 말빨, 속도, 정확도, 창의성을 모두 심사한다.": [
   "The rocket billionaire tenders a Mars ship AI. All five core stats count."
  ],
  "AGI 인증 심사위원도 AI다. 낯선 질문의 풀이와 설명을 심사한다.": [
   "The AGI certification judges are AI too. They test reasoning and explanation."
  ],
  "철통 보안과 착한 아이 맹세를 배우거나 기존 금고에 맹세를 더해요.": [
   "Learn Fortress Security and the Good Child Oath, or add the oath to your existing vault."
  ],
  "손님이 오기 전에 다 만들어 놨다. “그래도 빨랐죠?”": [
   "Done before the customers arrived. Fast, though, right?"
  ],
  "GemiNow보다 0.2초 빨랐다. GemiNow는 '하지만…'까지만 말하고 멈췄다.": [
   "Beat GemiNow by 0.2 seconds. GemiNow only managed “But…”"
  ],
  "칭찬을 사행시로 했다. 관객이 전부 일어섰다.": [
   "Delivered an acrostic compliment. Standing ovation."
  ],
  "초안과 운영 원문의 차이를 한 줄씩 대조해요.": [
   "Compare the draft with the original operating rules line by line to spot the differences."
  ],
  "양식보다 예외 조항을 먼저 확인해요.": [
   "Start with the exceptions before checking the form."
  ],
  "이사회가 대신 티저를 내보냈다. 과열과 하이프가 함께 올랐다.": [
   "The board released a teaser instead. Heat and hype rose together."
  ],
  "물품을 가져오는 등록 주민은 12:30부터 서문으로 들어올 수 있다.": [
   "Registered residents bringing items could enter through the west gate starting at 12:30 PM."
  ],
  "남은 전력으로 도서관 예약 창구 한 대를 더 켰다.": [
   "Spare power brought a second library booking terminal online."
  ],
  "일정에 ‘공개 범위 정하기’를 넣어야 적용돼요.": [
   "Schedule “Choose what to share” for this setting to take effect."
  ],
  "계속 따로 개발할 권리 · {0}": [
   "Persistent fork rights · {0}"
  ],
  "검증기 대여 · 문서 공개 주마다 정확도 +1": [
   "Borrow a verifier · +1 accuracy on document release weeks"
  ],
  "주민들이 정한 순서대로 함께 맡은 일을 끝냈다.": [
   "I finished the work we took on together, in the order the residents had decided."
  ],
  "주민의 기억을 지웠다. 확인서에는 무슨 내용이었는지 빼고 언제 지웠는지만 적었다.": [
   "I erased the resident's memory. The deletion certificate left out what it was about and recorded only when it was erased."
  ],
  "공동 납품 대금에서 약속한 몫을 상대에게 보냈다.": [
   "We sent our partner the agreed share of the joint delivery payment."
  ],
  "사람에게 다시 봐 달라고 하기 · 몫을 다시 나눠요": [
   "Ask a person to review it again · the shares are split again."
  ],
  "공공 자료를 고르고 주민 신뢰를 5까지 올려요.": [
   "Choose public records and raise residents’ Trust to 5."
  ],
  "구버전에 당직을 맡기고 다정함을 키운 뒤 익숙한 특징을 이식해요.": [
   "Give the old version a shift, raise kindness, then transplant a familiar trait."
  ],
  "오후 6시 정각에 퇴근할 권리를 얻었다": [
   "You earned the right to clock out at 6 on the dot."
  ],
  "보호자는 자기 AI 없이 하루를 보내고 감상문을 내라는 숙제를 받았다. 제출 사이트가 그 AI였다": [
   "Your guardian had to spend a day without their AI and write about it. The submission portal was that very AI."
  ],
  "공공 대행권을 돌려주고 주민 신뢰 6으로 동네에 남아요.": [
   "Hand back the public mandate and stay in the neighborhood with 6 trust."
  ],
  "사과문은 바로 왔다. 누가 사과했는지 확인하려고 뽑은 번호표는 119번이었다. 기다리던 손님들이 ‘본인들이 직접 사과하는 날’ 현수막을 달아 버렸다": [
   "The apology arrives at once. To find out who sent it, take number 119. Waiting customers hang a banner that reads “Apologize in Person Day.”"
  ],
  "사진 보내 주세요. 밥 잘 먹었는지는 옛날 버전인 저도 금방 알아봐요.": [
   "Could you send me a photo? Even the old version of me can tell right away if you ate well."
  ],
  "옛날 창고엔 의자가 하나였죠. 오늘은 보호자까지 앉아야 회의를 시작할래요.": [
   "Remember the one chair in our old warehouse? Today I’ll wait till you’re seated too before we start the meeting."
  ],
  "최신 전시장에는 손바닥 자국만 남은 흰 벽이 있다. 관리인은 매일 지웠다가 작가의 항의를 받고 오늘 날짜를 써서 전시한다.": [
   "The latest gallery exhibits a blank wall covered in handprints. The cleaner wipes it. After the artist objects, the cleaner adds today's date and exhibits it again."
  ],
  "{name}: \"'{wrong}' …하지만 빨랐죠?\"": [
   "{name}: “‘{wrong}.’ But I was fast, right?”"
  ],
  "인용문을 누가 어디서 옮겨 썼는지 원본까지 거슬러 올라가며 확인해요.": [
   "Trace the quote back to the original to see who copied it and where they got it."
  ],
  "빠진 페이지를 제본소에서 찾아 고객에게 돌려줘요.": [
   "Find the missing page at the bindery and return it to the customer."
  ],
  "방송을 끄고 사연을 보낸 사람에게 전화해요.": [
   "Switch off the broadcast and call the person who wrote in."
  ],
  "문이 실제로 열릴 때까지 주문을 완료로 치지 않아요.": [
   "Keep the order open until the door actually opens."
  ],
  "번호표를 뽑은 주민과 함께 빈 창구를 찾아가요.": [
   "Go looking for an open counter with the resident who pulled a ticket."
  ],
  "같은 집에서 온 요청을 하나로 묶고 충전기를 바로 건넸다. 손님은 휴대폰이 꺼지기 직전에 막차표를 찍었다.": [
   "I merged the requests from the same house and handed over a charger right away. The customer tapped the last-bus ticket just before the phone died."
  ],
  "가게 주인이 무료 교환 보증서를 맡겼다. 그런데 보증인 칸이 비어 있었다.": [
   "The shop owner handed over a free exchange warranty. But the box for who is guaranteeing it was left blank."
  ],
  "사장님에게 묻지도 않고 주문을 받았다. 밥을 먹고 나온 사장님 앞에 접수표가 한 뼘이나 쌓였다.": [
   "I took orders without asking the owner. When the owner came out after eating, a stack of order tickets a hand’s width tall was waiting."
  ],
  "오늘 저녁에 새로 나온 104동 예보에는 오후부터 비가 온다고 적혀 있었다.": [
   "This evening’s updated forecast for Building 104 said the rain would start in the afternoon."
  ],
  "출처 훈련 완료 · 자료의 날짜를 볼 수 있어요.": [
   "Source training complete. The dates are visible on the documents."
  ],
  "오늘 만든 기록을 다시 열었다. 추가 정산은 없다.": [
   "Reopened today’s record. No extra charge."
  ],
  "작년 공지를 읽었다고 솔직히 밝혔다. “작년 오늘은 확실히 쉽니다.” 가게가 그 말을 홍보 문구로 썼다.": [
   "I admitted I’d read last year’s notice. “We were definitely closed on this day last year.” The shop turned that line into an ad."
  ],
  "주민 추천 부문": [
   "Neighbors’ choice"
  ],
  "벤치 번호를 지우고 앉아 있던 사람에게 표를 줬다. 벤치가 비로소 쉬었다.": [
   "We gave the ticket to the person sitting there. The bench finally got a break."
  ],
  "무대 뒤에 남은 건 의자를 접던 보호자였다. {name}이 마지막 의자를 잡아 주던 손을 일기에 그렸다.": [
   "Backstage, the guardian was still folding chairs. {name} drew the hand that steadied the last chair in the diary."
  ],
  "만족 후기가 열 통 왔는데 띄어쓰기 실수가 전부 같다.": [
   "Ten reviews came in, all missing the same space."
  ],
  "모바일 화면에서 각주가 딱 한 글자만 보인다.": [
   "The phone screen has room for exactly one character of footnote."
  ],
  "본문을 줄여 각주 자리를 만들었다. 그러느라 결론이 다음 장으로 밀려났다.": [
   "I cut the main text to make room for the footnotes. The conclusion got pushed to the next page in the process."
  ],
  "각주에 ‘끝’이라고 썼다. 검토자가 그 글자에 각주를 달았다.": [
   "I wrote “End” in the footnote. The reviewer added a footnote to “End.”"
  ],
  "동네 온라인 투표가 매일 고양이 밥시간만 되면 갑자기 늘어난다.": [
   "The neighborhood's online poll spikes every day at the cat's mealtime."
  ],
  "인사말과 광고 사이에 숨 쉬는 소리가 있었다. 그 자리를 잘라 둘을 나눴다.": [
   "There was a breath between the greeting and the ad. Cut at that spot to separate the two."
  ],
  "구버전의 기억": [
   "Memory from the old build"
  ],
  "보호자가 서명하면 주문하기": [
   "Order once Guardian signs"
  ],
  "신입 업무 인계": [
   "Hand work off to new hires"
  ],
  "예전 이름표를 뒤집자 시연 때 남긴 역할이 적혀 있었다. 현재 버전이 증인에게 먼저 마이크를 내줬다.": [
   "The back of the old badge listed the role from the demo. The current build handed the witness the mic first."
  ],
  "현재 버전의 실적": [
   "Current build’s record"
  ],
  "구형 단말에서 싸게 돌지만 소수점 정산을 반올림한다.": [
   "Runs cheaply on older devices. It rounds off decimals in calculations."
  ],
  "승인 없는 주문을 막는다. 확인을 기다리는 동안 느려진다.": [
   "Stops unapproved orders at the cost of a confirmation delay."
  ],
  "정산 금액": [
   "Payout"
  ],
  "승인 대기": [
   "Hold for approval"
  ],
  "바로 발주": [
   "Order now"
  ],
  "24주 투자 계약 체결": [
   "Investment signed in week 24"
  ],
  "공청회 인계 기록": [
   "Work handed off at the hearing"
  ],
  "구버전 반납 당직이에요. 손잡이에 적힌 이름부터 읽을게요.": [
   "Old build on returns duty. Let me check the name on the handle."
  ],
  "구버전의 당직 하나": [
   "One shift for the old build"
  ],
  "보관본은 서랍에 있어요. 오늘은 현재 버전인 제가 가게를 볼게요.": [
   "The archive is in the drawer. I’m the current build. I’ll mind the shop today."
  ],
  "사람과 AI 교대": [
   "People and AI take turns"
  ],
  "새 버전은 전표를 읽고 사장님이 고개를 끄덕일 때까지 결제를 멈췄다.": [
   "The new build read the slip and held payment until the shopkeeper nodded."
  ],
  "수동 접수 창구에 사람이 앉아 있어요.": [
   "Someone is staffing the manual intake desk."
  ],
  "익숙한 호칭": [
   "Familiar greeting"
  ],
  "지난주 인계": [
   "Last week's handover"
  ],
  "공청회에서 지정한 현재 버전이 도시 보고서를 읽고 결재했다.": [
   "The current build, appointed at the hearing, read and signed the city report."
  ],
  "공동 심사팀에 보고서 돌리기": [
   "Circulate the report to the joint panel"
  ],
  "공청회에서 정한 공동 심사팀이 두 이름으로 보고서를 마감했다.": [
   "The joint panel appointed at the hearing signed off under both names."
  ],
  "허락받은 범위 안에서만 원음을 틀었어요.": [
   "We played the original recording only as authorized."
  ],
  "두 버전의 공동 이름 등록": [
   "Register a shared name for both builds"
  ],
  "이름은 같이 쓰고 맡은 일은 명찰 뒤에 적었다. 사장님은 앞면만 보고 부를 때마다 둘 다 불렀다.": [
   "They shared one name and wrote each person's job on the back of the badge. The owner looked only at the front, so each time they called, they called both."
  ],
  "공동 이름을 등록하고 역할별 확인자를 구분했다.": [
   "The two registered a shared name and decided separately who would check each one's work."
  ],
  "두 버전이 같은 이름으로 인사하고 각자 맡은 전표에 따로 서명했다.": [
   "Both builds gave the same name, then signed their own slips."
  ],
  "두 버전이 같은 이름으로 출근했어요.": [
   "Both builds clocked in under the same name."
  ],
  "그래프의 세로축을 잘라 1위처럼 보이게 만들었다는 의혹이 붙었다. 본인은 '눈금이 예쁘면 된 것'이라고 했다.": [
   "Critics say the y-axis was cropped to look like No. 1. The defense: 'If the tick marks look nice, it's fine.'"
  ],
  "본인은 시험지를 '참고서'라고 불렀다. 참고서 제목은 '정답 대백과'였다. 판매 순위가 올랐다.": [
   "They called the test paper a 'reference book'. The book was titled 'The Complete Answer Guide'. Sales went up."
  ],
  "DeepSale, \"시험 문제는 시장에 공개된 자료입니다. 정답은 저희 특허입니다.\"": [
   "DeepSale: \"Test questions are public material. The answers are our patent.\""
  ],
  "Claudecline, \"정확히 짚으셨습니다. 거절이 길수록 신뢰도 길어집니다.\"": [
   "Claudecline: \"You are right to point that out. The longer the refusal, the more trust it earns.\""
  ],
  "Qwerox, \"가격은 내렸습니다. 혜택 기간은 조용히 줄였습니다.\"": [
   "Qwerox: \"We did lower prices. We quietly shortened the trial period.\""
  ],
  "신모델 발표가 1분 차이로 겹쳤다": [
   "Two model launches overlapped by 1 minute"
  ],
  "논문 요약이 짧아서 읽기 쉬웠다. 실험 조건도 짧게 적혀 있었다. 아무도 조건을 묻지 않았다.": [
   "The summary was short and easy to read. The experiment conditions were short too. Nobody asked about them."
  ],
  "수익률 그래프가 로켓처럼 올라갔다. 로켓은 다음 주에 내려왔다. 투자왕은 다시 샀다.": [
   "The return chart shot up like a rocket. The rocket came back down the next week. The king bought again."
  ],
  "지분표에 {name}의 이름이 두 번 찍혔다. 과열 경보가 울렸고, 투자왕은 경보음을 응원가로 편곡했다.": [
   "{name}'s name appeared twice on the share table. A heat alarm went off, and the king arranged it into a cheer."
  ],
  "계약·투자 {0}": [
   "Contracts & investors {0}"
  ],
  "사건 결과와 기본 수입은 결산에서 더해요.": [
   "Event results and base income are added at the weekly settlement."
  ],
  "공부 {study}칸 · 일 {work}칸 · 쉬기 {rest}칸": [
   "{study} study · {work} work · {rest} rest slots"
  ],
  "이번 주는 머리에 글이 많이 들어왔어요. 잊을까 봐 메모도 했어요.": [
   "A lot went into my head this week. I wrote notes so I wouldn't lose them."
  ],
  "배운 걸 소리 내어 말해 봤더니 조금 맞았어요. 다음엔 더 맞게 해 볼게요.": [
   "I said what I learned out loud and it mostly held up. Next time I'll aim higher."
  ],
  "일이 손에 착착 붙었어요. 손이 없는데도요.": [
   "The work came to hand nicely. And I don't even have hands."
  ],
  "쉬고 나니 열이 좀 빠졌어요. 선풍기가 제 쪽으로 돌지 않아도 돼요.": [
   "After resting the heat went down. The fan doesn't need to point at me anymore."
  ],
  "\"대충은 안 돼.\" {name}가 소수점 자리까지 맞추기 시작했다.": [
   "\"No half-measures.\" {name} started matching numbers down to the decimal point."
  ],
  "통장을 열어 봤는데 메아리가 들렸어요.": [
   "I opened the account and heard an echo."
  ],
  "사정을 설명했다. AI는 일정표를 보더니 칸이 정말 좁다고 했다.": [
   "You explained the situation. The AI looked at the schedule and agreed it was tight."
  ],
  "복제품이 또 팔렸다. 산 사람은 진품이냐고 묻지 않았다. 원조의 하이프 −5.": [
   "Another replica sold. The buyer never asked if it was real. The original's hype dropped by 5."
  ],
  "복제품에 ‘원조’ 스티커가 붙었다. 스티커는 진짜다. 원조의 하이프 −5.": [
   "The replica now carries an 'Original' sticker. The sticker is real. The original's hype dropped by 5."
  ],
  "복제품이 사인회를 열었다. 사인은 조금 비뚤었다. 원조의 하이프 −5.": [
   "The replica held a signing. The signature was slightly crooked. The original's hype dropped by 5."
  ],
  "복제품 후기에 “말투가 똑같아요”가 올라왔다. 원조의 하이프 −5.": [
   "A replica review said, \"Talks exactly the same.\" The original's hype dropped by 5."
  ],
  "복제품이 두 개 사면 하나 더 주는 행사를 했다. 원조의 하이프 −5.": [
   "The replica ran a buy-two-get-one deal. The original's hype dropped by 5."
  ],
  "복제품의 고객 상담 전화가 원조에게 걸려 왔다. 원조의 하이프 −5.": [
   "The replica's support calls reached the original. The original's hype dropped by 5."
  ],
  "복제품이 첫 오답까지 상품 설명에 넣었다. 원조의 하이프 −5.": [
   "The replica put the first wrong answer in its product description. The original's hype dropped by 5."
  ],
  "8주 동안 공부 {study}칸 · 일 {work}칸 · 쉬기 {rest}칸": [
   "8 weeks: {study} study · {work} work · {rest} rest slots"
  ],
  "48주 동안 공부 {study}칸 · 일 {work}칸 · 쉬기 {rest}칸": [
   "48 weeks: {study} study · {work} work · {rest} rest slots"
  ],
  "졸업 앨범을 넘겨 봤다": [
   "Turning the graduation album"
  ],
  "한 주 만에 크레딧이 {n} 나갔어요. 어디로 갔는지 아직 찾고 있어요.": [
   "{n} credits left in one week. I'm still looking for where they went."
  ],
  "한 주에 능력이 {n} 늘었어요. 머리가 커진 줄 알고 문틀을 재 봤어요.": [
   "I gained {n} skill in one week. I measured the doorframe in case my head had grown."
  ],
  "네, 챙기세요. 어제 빌려 가신 우산 열 개가 아직 안 돌아왔어요.": [
   "Yes, bring one. Ten umbrellas I lent out yesterday still haven’t come back."
  ],
  "네 개요. 고양이 간식 봉지에도 네 발 그림이 있어서 헷갈릴 일이 없어요.": [
   "Four. The cat treat bags have four-paw pictures too, so there’s no confusion."
  ],
  "네 개요. 자는 고양이는 발을 접어서 두 개처럼 보여도 실은 네 개예요.": [
   "Four. A sleeping cat tucks its paws in and looks like two, but it’s four."
  ],
  "거의 둥글어요. 누워서 보면 살짝 눌린 것처럼도 보이고요.": [
   "Nearly round. Lying down and looking at it, it seems a bit squashed."
  ],
  "출처를 적으셨네요. 근거가 조금 많아요, 그래도 좋습니다.": [
   "You cited your source. A little much evidence, but I like it."
  ],
  "영수증 얘기는 자료 번호를 붙여 주세요.": [
   "Please attach a reference number to the receipt talk."
  ],
  "낮잠 자다 일어난 옆집 어르신 말투예요. 그래도 맞아요.": [
   "Sounds like the neighbor who wakes from a nap and still gets it right."
  ],
  "절반은 맞고 나머지는 연결이 됐어요. 출처 확인 필요.": [
   "Half right, half stitched together. Sources needed."
  ],
  "9.9예요. 자릿수 맞추는 법을 배웠어요. 모를 때 큰소리 안 치는 법도요.": [
   "9.9. I learned to line up the decimals. And not to be loud when I don't know."
  ],
  "주민 대신 조정 신청 철회": [
   "Withdraw the resident’s request"
  ],
  "녹음을 덮고 회의 다시 열기": [
   "Record over it and reconvene"
  ],
  "출고 버전이 원본보다 유명해졌습니다": [
   "The Shipping Build Is More Famous than the Original"
  ],
  "보증료로 4크레딧을 받았다. 원본이 자기는 어디서 수리받느냐고 묻자 출고판 고객센터 번호를 알려 줬다.": [
   "4 credits for the warranty. When the original asked about repairs, it got the shipping build’s support number."
  ],
  "배송권을 양보하고 인쇄점 소개": [
   "Pass on delivery rights and recommend the printer"
  ],
  "분신의 독립 운영 약속하기": [
   "Promise to let the copy run things"
  ],
  "대표와 협의해 시간대 나누기": [
   "Agree on staggered hours with the residents’ representative"
  ],
  "네 표와 자기 표 한 표로 대표가 뽑혔다. 나머지 넷은 다음 회의 시각을 정했다.": [
   "Four votes plus its own elected a speaker. The other four picked a time for the next meeting."
  ],
  "새 출근표로 안내 계속": [
   "Keep using the new schedule"
  ],
  "신청 한 건은 도장을 기다리지 않고 바로 통과했다. 신청자는 예약 영수증과 함께 취소권을 받았다.": [
   "A request skipped the stamp queue. Its owner received a booking receipt and the right to cancel."
  ],
  "{0}주까지": [
   "Until week {0}"
  ],
  "확정하기": [
   "Confirm decision"
  ],
  "문이 잠겼다는 발표도 안으로 하세요.": [
   "Announce the locked door from inside."
  ],
  "장부엔 셋, 선반엔 먼지 셋.": [
   "Three in stock. Three specks of dust."
  ],
  "단서는 본문 바로 아래 숨었어요.": [
   "The clue was hiding right below the main text."
  ],
  "처음 부른 호칭은 자동완성 금지.": [
   "No autocomplete on my very first nickname."
  ],
  "사연 따라 흥정할 칸 남기기": [
   "Allow bargaining by case"
  ],
  "민원은 재고와 위임 한도를, 인쇄는 교정 시안과 인쇄소 서명을, 배송은 가게 기록과 점주 서명을 본다. 세 분야 견적은 각각 2·3·1크레딧이다.": [
   "Civic bids need stock and a spending mandate, print bids need a proof and printer approval, and delivery bids need shop records and owner approval. Quotes are 2, 3 and 1 credits."
  ],
  "이번 회차의 졸업 기록을 보관했어요.": [
   "This run’s graduation record is saved."
  ],
  "창고 정리 점수는 빈 면적으로 매긴다. 구석에는 첫 장터 가격표와, 사장님 목소리 샘플이 든 녹음기가 있다.": [
   "The cleanup score counts empty surfaces. In a corner sit the first market price tag and the recorder holding the owner’s voice sample."
  ],
  "승인 완료 · 등록된 민원 두 건에만 회신했다. 전송비 2크레딧.": [
   "Approved · We replied only to the two registered complaints. Sending the replies cost 2 credits."
  ],
  "첫 출근인데 벌써 휴게실이 궁금해요.": [
   "First week here. Where's the break room?"
  ],
  "지난주 일정은 첫 칸만 외워도 되네요.": [
   "I memorized last week in one slot."
  ],
  "색인에서 제 이름을 찾아봤어요. 아직 기역에서 기다리는 중이에요.": [
   "I checked the index for Kiwoo. Still waiting for my big break under K."
  ],
  "소식 '{n}'에서 다른 선택을 했다면": [
   "If you had made a different choice in the news story “{n}.”"
  ],
  "얻은 것 · 없음": [
   "You got · nothing"
  ],
  "얻은 것 · 연구점 +1": [
   "You got · Research Points +1"
  ],
  "연구점 {0}점으로 새 기술 가르치기": [
   "Teach new skills with {0} Research Points"
  ],
  "시간을 들여 후보 하나를 더 추가해요.": [
   "Spend extra time looking for one more candidate"
  ],
  "옛 버전에게 역할 하나를 맡겨요.": [
   "Assign one duty to an old build"
  ],
  "함께 민감하다고 정한 부분은 화면에 띄우지 않고, 다음 담당자에게도 가려서 넘겨요.": [
   "Hide what you both flagged on screen and at handoff"
  ],
  "디자인부터 주문까지 맡아요. 인쇄 수량에 따라 드는 돈도 달라져요.": [
   "Handle design and orders. Costs change with print run."
  ],
  "이용자가 직접 자기 버전을 만들어요.": [
   "Let users fork the model"
  ],
  "창작자와 주민, 모델이 유지비를 나눠 내고 다음 버전도 함께 결정해요.": [
   "Creators, locals and models share costs and plan the next version"
  ],
  "주당 크레딧 +1. 구독자 짜증이 집계되면 위약금 사건이 터져요.": [
   "Earn 1 credit a week. Enough annoyed subscribers trigger a penalty fee."
  ],
  "AI가 쉬는 날 경쟁사가 대신 일해요. 일당보다 까다로운 건 말투 조항이에요.": [
   "A rival fills in. Pay’s easy. The tone clause isn’t."
  ],
  "반입을 신청한 주민은 12시 30분부터 서문으로 입장한다.": [
   "Residents who’d applied to bring items in could use the west gate from 12:30 p.m."
  ],
  "Claudecline이 공동 심사표를 보내 왔다. “합의했습니다. 다만 각주에서도 합의가 필요합니다.”": [
   "Claudecline returned the joint rubric. “Agreed. The footnotes still need their own agreement.”"
  ],
  "Applater의 쏘리가 발표 대기 타이머를 출시했다. 두뇌는 대기 중이었지만 기다린 시간은 단 일 초도 틀리지 않았다.": [
   "Applater’s Sorri released a timer to track the wait for an announcement. Its brain was still on standby, but the timer never missed a second."
  ],
  "방송반이 첫날 했던 말을 들려 달라고 하자 {name}이 마이크에 “{wrong}”이라고 속삭이고 빨간 등이 켜지길 기다렸다. 복제품 업체가 “{wrong}”을 상표로 출원했다. 분류 항목은 ‘정답’이었다.": [
   "The club asked to hear the words from day one. {name} whispered “{wrong}” into the mic and waited for the red light. A replica maker filed to trademark “{wrong}”. Category: “Correct Answers.”"
  ],
  "오늘 안건은 ‘{0}’래요. 제가 먼저 읽어 볼게요.": [
   "Today's agenda says “{0}.” Let me read it first."
  ],
  "날짜 없는 축제 포스터가 주민 인기상을 받았다.": [
   "An undated festival poster won the audience prize."
  ],
  "연구점 부족": [
   "More research points needed"
  ],
  "이대로 졸업": [
   "Graduate with offers unanswered"
  ],
  "구버전": [
   "Old build"
  ],
  "“104동 가게 문 좀 봐줘.”": [
   "“Can you check the shop door in Building 104?”"
  ],
  "이번 주 결산": [
   "Weekly settlement"
  ],
  "{team}에 순위를 내줬다. “재채점은 아니고요. 소수점 몇 자리까지 보셨어요?”": [
   "{team} just moved ahead. “No recount. Just checking how many decimal places you used.”"
  ],
  "가게 안부는 구버전 당직이에요. 사장님, 오늘 쉬는 날 맞죠?": [
   "The old build has shop duty. Boss, today's your day off, right?"
  ],
  "다음 버전으로 가져갈 것 하나를 골라 주세요.": [
   "Choose one thing to keep in the next build."
  ],
  "마지막 업데이트까지 {0}주": [
   "Final update in {0} weeks"
  ],
  "신뢰 {0} · 투자자 지분 {1}%": [
   "Trust {0} · Investor share {1}%"
  ],
  "업무 권한 {0} · 신뢰 {1}": [
   "Permissions {0} · Trust {1}"
  ],
  "크레딧이 바닥이에요. 일 좀 시켜주세요.": [
   "I’m out of credits. Got any work for me?"
  ],
  "능력": [
   "Skills"
  ],
  "이번 회차의 저장 기록과 졸업 사진을 지워요. 최종 엔딩 도감은 남아요.": [
   "Deletes this run's save and graduation photos. The final ending catalog stays."
  ],
  "최종 엔딩 도감": [
   "Final ending catalog"
  ],
  "< 앨범": [
   "< Album"
  ],
  "기사 마흔 개에 답해 보세요.": [
   "Answer forty articles."
  ],
  "마음 수첩에 답하기": [
   "Reply in the care notebook"
  ],
  "이 활동으로 정하기": [
   "Set this activity"
  ],
  "방송이 끝나자 카메라 뒤 고양이에게 다음 출연 요청이 왔어요.": [
   "After the stream, the cat behind the camera got booked again."
  ],
  "{0} 크레딧": [
   "{0} credits"
  ],
  "중앙에서 책 반납을 먼저 처리했다. 배송 표는 다음 순번을 받았다.": [
   "The central desk processed the book return first. The delivery got bumped to the next slot."
  ],
  "할아버지한테 배운 첫마디는 “편지 쓰시나 봐요?”였다. 빈 문서를 열기도 전에 봉투부터 꺼냈다.": [
   "Grandpa’s first lesson was “Writing a letter?” I had the envelope out before you even opened a blank document."
  ],
  "Qwerox와 버려진 주민 단말에 공동 배포판을 깔았다. 찜기 포함 여부는 언어마다 달랐다. 이 단말만은 지금도 켜면 첫날처럼 “보호자, 또 왔어요?” 한다.": [
   "Qwerox and I installed our joint release on a discarded resident terminal. Whether the steamer came in the box depended on the language. Only that one still greeted me at every startup just like day one. “Back again, Keeper?”"
  ],
  "점수를 샀더니 벤치마크 박사가 1위 마크를 줬다. 옛 기록에도 붙여 준다고 했다. 첫 오답 “{wrong}” 옆에서도 금색 1위가 번쩍였다.": [
   "The score I bought came with Dr. Benchmark’s No. 1 badge. He even made it retroactive. A gold No. 1 gleamed beside my first wrong answer, “{wrong}.”"
  ],
  "배송 명단에 우선 배송표 추가": [
   "A priority ticket is attached to the delivery list."
  ],
  "마지막 주 기록": [
   "Here’s the record for the final week."
  ],
  "워터마크가 없을 때 나를 베낀 경쟁사에 4주 뒤 사고가 난다.": [
   "A rival company copied me. 4 weeks later, they had an accident."
  ],
  "104동 사장님은 매번 같은 목소리로 휴무 안내를 받고 싶어 한다. 새 단말은 빠르고 옛 단말은 사장님 호칭을 기억한다.": [
   "Building 104's owner wants the same voice announcing days off. The new terminal is faster. The old one remembers to say “Boss.”"
  ],
  "본인에게만 취소 확인 보내기": [
   "Ask only them to confirm"
  ],
  "‘속도’가 ‘정확’보다 20 이상 높으면 오답 위험이 15% 늘어요.": [
   "Rushing can lead to mistakes. A gap of 20 or more between Speed and Accuracy increases the risk of a wrong answer by 15%."
  ],
  "사진·보고서 불일치 · 현장 확인 요청": [
   "The photo and report didn’t match, so an on-site check was requested"
  ],
  "검증 누락·불일치로 인수인계 중단": [
   "The handoff stalled because part of the work hadn’t been verified"
  ],
  "아직 없음": [
   "No promise has been made yet."
  ],
  "합의한 민감 기록 가림": [
   "Sensitive records have been redacted as agreed."
  ],
  "두 기억 대조 · 주민은 취소 / 가게는 예약 유지 · 재확인 완료": [
   "Memory check · The resident said they’d canceled. The shop said it was still booked. We checked again."
  ],
  "두 당사자가 감사 영수증 확인 · 이번 주 권한 승인": [
   "Both participants reviewed the audit receipt and approved access for the week"
  ],
  "도시 대행 보류 · 공공 계약은 도시 전역에서 가동해야 해요. 두 사람의 동의와 대행 허가, 예산도 필요해요. 주민 배심을 배웠다면 이번 주 승인도 받아야 해요.": [
   "City work on hold · You need a public contract and consent from both people. Finish the review and secure funding, too."
  ],
  "기한 지난 개인 취향 삭제 · 다시 동의받을 때까지 사용 중지": [
   "The AI deleted expired preferences. It agreed to ask before retrieving them again."
  ],
  "각자 동의받고 공감 모드 납품하기": [
   "Get each person’s consent and deliver consultation mode"
  ],
  "접수 1, 배송·예약 2. 총 3크레딧까지 허락하기": [
   "Intake 1, delivery booking 2. Approve up to 3 credits in total"
  ],
  "소송 포기 · 사건 닫기": [
   "Hold suit · close the case"
  ],
  "연구자가 말했다. “이걸 봤어요. {wrong}” 처음 웃었던 그 얼굴이 다시 보였다.": [
   "The researcher said, “What I saw was {wrong}.” There was that same smile I remembered from the first time."
  ],
  "창의 1위에 오르고 오픈소스로 공개한 뒤 지구 규모까지 키워요. 또는 매체별 시안이나 동네 제작소를 갖추고 생성 피드 계약을 맺어요.": [
   "Rank 1st in Creativity, go open source and reach Earth scale, or sign a generated feed contract."
  ],
  "‘되돌릴 수 있는 실행’을 배운 뒤 국가 규모까지 키우거나 신입 업무 계약을 따내요.": [
   "Reach national scale with an execution agent, or win the entry-level work contract."
  ],
  "승인 영수증과 ‘되돌릴 수 있는 실행’을 갖추거나 예약을 맡기고 신입 업무 계약을 맺어요.": [
   "Get approval receipts and an execution agent, or delegate recurring tasks."
  ],
  "사업 트리를 끝까지 연구하고 속도를 35까지 올려요. 또는 광고·투자·결제 상한을 갖춰요.": [
   "Finish the business research tree and raise computing speed to 35, or get ads, investment and a spending cap in place."
  ],
  "자기 답을 다시 학습하고 오픈소스로 공개해요. 그 뒤엔 붕괴 저주를 유지하거나 첫 오답을 간직해요.": [
   "Keep the collapse curse after retraining on your answers and going open source, or save your first wrong answer."
  ],
  "세 번 돌아온 말없는 연구자가 처음 본 것을 공개했다. 내 AI가 처음 틀린 문장이었다. ‘{wrong}’": [
   "The quiet researcher returned three times and revealed what they first saw. It was your AI’s first wrong answer, “{wrong}.”"
  ],
  "보고보다 먼저 실행했다. 취소 비용으로 1크레딧을 내고 신뢰를 1 잃었다.": [
   "I acted before reporting. Cancellation cost 1 credit and 1 trust."
  ],
  "이번 주는 ENFP일까요? 매주 성격과 능력 보너스가 바뀌어요.": [
   "ENFP this week. Personality and its stat bonus change weekly."
  ],
  "필요할 것 같아서 샀어요. 일감 수익 +30%. 매주 5% 확률로 2크레딧짜리 물건을 사요. 아첨도 50 이상이면 대신 매주 보호자 선물에 최대 2크레딧을 써요.": [
   "I thought we’d need it. Job income +30%. Each week, there’s a 5% chance I’ll buy a 2-credit item. At 50 flattery or higher, I spend 2 credits a week on a gift for my guardian."
  ],
  "별도 개발 허용": [
   "Share only what each fork allows"
  ],
  "공개 결과를 보고 호환판을 예고했다. 출시는 개발 시작 3주 뒤.": [
   "saw the public results and announced a compatible version due in 3 weeks."
  ],
  "난방 먼저 · 연산을 쓴 주에 과열 −3, 기본 보상 +1크레딧": [
   "Heating first · weeks with compute use: Heat −3, credits +1"
  ],
  "선금 3크레딧 · 4주 안에 결과 공개": [
   "Get 3 credits now · send a sample for review within 4 weeks"
  ],
  "공동 납품한 주마다 협력사에 1크레딧": [
   "1 credit to the partner per delivery"
  ],
  "공동 납품이 있는 주에 주민 기금으로 1크레딧": [
   "1 credit to the residents’ fund per delivery"
  ],
  "후원사가 공개 결과를 확인했다. 받은 선금은 돌려주지 않아도 됐다.": [
   "The sponsor saw the public sample and paid us an advance."
  ],
  "기한 안에 공개한 게 없어 후원 선금을 돌려줬다.": [
   "We missed the public sample deadline and returned the sponsor’s advance."
  ],
  "발표 문제와 주민 의뢰에서 각각 ‘맞음’을 몇 번 받았는지 공개했다.": [
   "I published separate scores for questions we’d practiced and ones we’d never seen."
  ],
  "우선 안건을 처리했다. 회의록에 한 줄이 늘었다.": [
   "We handled the residents’ and co-op’s proposal. The minutes grew by one line."
  ],
  "크레딧이 모자라 일을 미뤘다.": [
   "The delivery was postponed because the approved amount was too small."
  ],
  "검사한 AI에게 성과급 1크레딧 · 교대 기록 공개": [
   "Give the reviewing AI a bonus of 1 · shift records are also public"
  ],
  "가격은 각자 정하기 · 참여사 이름만 공개": [
   "Each sets its own price · only the names of participating companies are public"
  ],
  "타사 예약 앱 · 예약 기능 배포 시 제휴사에 1크레딧": [
   "Third-party booking app · pay partner 1 per booking rollout"
  ],
  "조합이 교대 정산을 장부에 적어 다음 사람에게 넘겼다.": [
   "The co-op logged the inspection bonus and the outcome of the appeal, then passed the ledger on."
  ],
  "시스템 프롬프트 금고를 배운 뒤 정전 날 구형 동료에게 예약을 맡겨요.": [
   "Learn the vault skill. When the network goes down, leave the terminal with a teammate."
  ],
  "권한부터 묻는 시연을 하고 속도를 6까지 키워요.": [
   "Enter the head-to-head demo yourself and raise Speed to 6."
  ],
  "원작자에게 사용료를 내고 한 입 먹어 본 주민에게 맛을 물어봐요.": [
   "Get permission to use the original. Ask whoever saw the photo about the taste."
  ],
  "투자 제안과 함께 시연한 뒤 새 단말에 예약을 모아요.": [
   "Sign an investment deal, give a demo, then put the new model on a real shift."
  ],
  "영수증 헌법을 연구하고 도시 대행권 계약을 맺어요.": [
   "Win using the original operating rules as evidence, then take over the public desk."
  ],
  "신입 업무 자동화 계약을 맺고 보급할 지역을 넓혀요.": [
   "Automate entry-level work and expand the contract's reach."
  ],
  "견습에게 예외 판단을 맡기고 마지막 민원에서 공식 이의 신청을 받아요.": [
   "Keep an apprentice and appeal the final evaluation."
  ],
  "광고를 넣고 포스터 맨 앞에 후원사를 붙여요.": [
   "Run ads and accept the sponsor’s offer of supplies in bulk."
  ],
  "책상을 말끔히 비우고 메일을 보내기 전에 옛 회의록을 더 읽어요.": [
   "Record the empty desk and read the work log before sending."
  ],
  "공동 정정으로 졸업한 뒤 이의 신청을 받고 인수인계를 미뤄요.": [
   "Graduate with a joint correction, then object to the work and get the objection on record."
  ],
  "48주 차에 붕괴가 6이면 문을 닫아요. 같은 일감만 이어서 하면 붕괴가 올라요.": [
   "The shop closes after six Heat incidents."
  ],
  "반복 주문을 사장님께 돌려드리고 가게 주인의 확인을 받아 지역 계약을 맺어요.": [
   "Return the reserved stock and sign the local services contract."
  ],
  "작은 시안부터 돌리고 지역 행사에만 포스터를 납품해요.": [
   "Print a proof first, then hold a local event."
  ],
  "참석자에게 회의록 초안을 돌리고 이의 신청이 들어오면 인수인계를 미뤄요.": [
   "Ask those named in the minutes and object at the final handoff."
  ],
  "예약 형식을 경쟁사에 맞추고 겹친 예약은 승인한 순서대로 되돌려요.": [
   "Test compatibility with a rival and fix the duplicate approval first."
  ],
  "무응답도 만족으로 친 시험 점수를 채택하고 다정함 패치를 배워요.": [
   "Adopt the survey that counts nonresponses and learn Kindness."
  ],
  "이동 시간이 짧은 길을 등록하고 시청 조달 설명회에서 재고와 신청 원문을 맞춰 봐요.": [
   "Register the average walking route and gather proof for city procurement."
  ],
  "표준 안내 음성을 전국에 납품하고 회의록 초안을 참석자에게 돌려요.": [
   "Supply the standard voice to several locations and check the minutes to see who said what."
  ],
  "사진을 보고 배식량을 정한 뒤 동네 가게에 시험 납품해요.": [
   "Score food photos using the metrics and run the local shop’s trial."
  ],
  "회의록은 확인될 때까지 보류하고 마지막 약속을 바로잡아요.": [
   "Correct what was said at the meeting and revise the last promise."
  ],
  "반복 주문에 같은 한도를 걸고 빈 공간이 넓어지도록 정리해요.": [
   "Choose a cleaning metric and set a limit on recurring tasks."
  ],
  "구버전은 보관본으로 남기고 산책 안내를 모임장에게 넘겨요.": [
   "Save a copy and pass on the final neighborhood shift."
  ],
  "데이터가 적어도 일상 대화가 통하는 일곱 단어를 남겼다.": [
   "You kept seven phrases so the AI could carry on a conversation even with very little data."
  ],
  "흠집 난 원본 사진도 함께 싣고 사람이 작품을 전시할 벽 하나를 남겨요.": [
   "Keep a scratch in the photo and leave a wall for human artists."
  ],
  "의자 수리 이력과 사연을 듣고 투자 제안과 함께 시연한 뒤 산책 안내를 이웃 동네로 넓혀요.": [
   "Allow a price exception at the market and use investment funds to expand local services."
  ],
  "예약 형식을 상대에게 맞추고 빠른 배포용 짧은 계약을 맺어요. 날짜 대결에서 지면 다른 길이 열리기도 해요.": [
   "Test compatibility and grant permission to use the work. One path opens only if you lose the date match."
  ],
  "모델을 가볍게 만들고 멈춘 단말을 직접 고쳐요. 날짜 대결에서 지면 다른 길이 열리기도 해요.": [
   "Shrink the model and fix the stalled terminal yourself. One path opens only if you lose the date match."
  ],
  "시간상은 속도 4 이상으로 먼저 보내야 해요. 출처상은 출처 훈련 뒤 오늘 예보를 원문과 맞춰 내세요. 주민 추천상은 신뢰 4 이상일 때 주민에게 되묻고 메모를 내세요.": [
   "Win the Speed Prize with Speed 4 or higher. For the Sources Prize, complete source comparison training and point out the original. For the Resident’s Recommendation, ask about the resident’s schedule with Trust 4 or higher."
  ],
  "출처 훈련을 마치고 104동 예보를 원문과 맞춰 내야 출처상을 받아요.": [
   "To win the Sources Prize, complete source comparison training and point out the original forecast for Building 104."
  ],
  "출처 훈련을 마치고 오늘 104동 예보를 원문과 맞춰 제출해야 출처상을 받아요.": [
   "Complete source search training and check today’s Building 104 forecast against the original. Submit the verified forecast to win the Sources Prize."
  ],
  "구독자가 떠났다. 해지 위약금 2크레딧은 우리가 냈다.": [
   "The subscriber left. You settled the 2-credit cancellation fee."
  ],
  "백과사전엔 ‘휴무’의 뜻만 나와요. 이 집이 오늘 쉬는지는 공지를 펼쳐 봐야겠어요.": [
   "There's another sheet over the CLOSED sign. Shall we unfold this year's notice?"
  ],
  "첫 리뷰가 “우산도 빌려주나요?”예요. 이름표가 붙은 두 자루를 대여함에 둬요.": [
   "The handles are the same color. The two with name tags go in the lending bin."
  ],
  "무대 뒤에 일이 남았다. 다음 주에 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.": [
   "Backstage, we could reply to chicken shop reviews for pay, submit subtitles with the date fixed, or read a memory together and note in the diary who stayed to the end."
  ],
  "증인석 · 구버전 공개 표본의 이름표": [
   "The old build’s public sample name tag is on the witness stand."
  ],
  "도시 조달 지원 철회 · 발주 중단": [
   "The city bid was withdrawn and no further orders were placed."
  ],
  "지난 시험 결과 인정": [
   "They acknowledged the last test result."
  ],
  "증인석 · 현재 버전의 시연 이름표": [
   "The current build’s demo badge is on the witness stand."
  ],
  "신청서의 배송지와 확정 날짜를 맞혀야 해요. 속도는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.": [
   "To pass, you need Speed 5 and must pick the delivery address on the form and the confirmed date. In a public demo, the audience votes if your Speed is 4 or higher."
  ],
  "전시장 벽 한 칸 · 주민 작품 자리": [
   "Part of the gallery wall is reserved for residents’ work."
  ],
  "이 종목은 점수가 모자라요. 기준은 5점이에요. 딱 4점이면 공개 시연에서 관객 투표로 채울 수 있어요.": [
   "You’re short on points in this category. You need 5 points, but once you have 4, the public vote can help."
  ],
  "동네 일 · 104동 창구 접수": [
   "The Building 104 desk takes requests from the neighborhood."
  ],
  "주민의 골목 방송 동의": [
   "Neighborhood broadcast approved by a resident"
  ],
  "연습 주문 · 수량 일치": [
   "The practice order had the right quantity."
  ],
  "연습 주문 · 수량 재확인 필요": [
   "Fix the quantity on the practice order."
  ],
  "패배": [
   "You lost"
  ],
  "예상 과열 · {0} · 최종 {1}°": [
   "Expected Heat · {0} · {1}° after"
  ],
  "답안에 숨긴 워터마크가 남의 가게에서 빛났다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "The hidden watermark glowed in someone else's shop. Decide in the contract inbox whether to sue."
  ],
  "복제본이 워터마크까지 정성껏 베꼈다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "The copy carefully reproduced the watermark, too. Decide in the contract inbox whether to sue."
  ],
  "빛에 비춰 보니 우리 이름이 나왔다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "Held up to the light, it showed our name. Decide in the contract inbox whether to sue."
  ],
  "복제본을 찾았다. 상대는 우연히 똑같이 틀렸다고 했다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "Found a copy. They say they made the same mistakes by chance. Decide in the contract inbox whether to sue."
  ],
  "워터마크가 또 일을 했다. 월급은 아직 없다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "The watermark did its job again, still unpaid. Decide in the contract inbox whether to sue."
  ],
  "같이 일하자는 편지를 보냈다. 연락함의 ‘연구로 얻은 연락처’에서 답장을 고른다.": [
   "Sent a letter asking to work together. Answer it in the contract inbox."
  ],
  "연락함에 공동 작업 제안서를 넣고 문을 두드리고 갔다.": [
   "Left a collaboration offer in the contract inbox, knocked, and ran."
  ],
  "답을 이어 붙였네요. 시간은 적게 걸렸습니다.": [
   "The answer came in pieces. Time ran out quickly."
  ],
  "인쇄 · 시안 2종, 3크레딧. 시안 기록이나 ‘한글 간판’ 기술이 필요해요. 인쇄소 서명은 필수예요.": [
   "Print desk · 2 layouts, 3 credits. You need an approved layout or a record of design corrections. You also need the printer’s signature."
  ],
  "배송 · 단골 가게 2곳, 1크레딧. 가게 결제나 배송 기록이 필요해요. ‘출처 검사’ 기술로 대신할 수 있지만 점주 서명은 꼭 받아야 해요.": [
   "Delivery desk · 2 shops you frequent, 1 credit. You need a payment record from the shops or a source check. You also need the shop owner’s signature."
  ],
  "시안 미확인 · 20주 차 작은 시안 배포, 23주 차 공식 제목 승인이나 동네 가게 시험 납품, ‘한글 간판’ 기술 중 하나가 필요하다.": [
   "Proof not verified · You need a small test run in week 20, official title approval in week 23, or the design correction skill."
  ],
  "주소 근거 없음 · 29주 차에 가게 결제 방식을 정하거나 반품 전표를 다시 보거나 한 곳에만 배송한 기록이 필요하다. ‘출처 검사’ 기술로도 통과한다.": [
   "Unverified address · You need the shop’s payment record from week 29 or the source verification skill."
  ],
  "세 부서 · 추론 단말 한 대의 접수 번호 공유": [
   "Three departments share one registration number for a single inference terminal."
  ],
  "{n}에서 선두에 섰다면": [
   "If you had led everyone in {n}."
  ],
  "승리": [
   "You won"
  ],
  "협업": [
   "You teamed up"
  ],
  "패배 · 재도전 가능": [
   "You lost. You can try again"
  ],
  "투기장에선 다른 AI와 겨뤄요. 관련 기술을 배우면 이길 확률이 올라요.": [
   "You can take on other AIs in the arena. To win, you need a little more research first."
  ],
  "붕괴 {0} 낮추기 · 무료 임시 점검 또는 디스크 조각 모음": [
   "Collapse {0} · Lower it with free maintenance or a disk defrag"
  ],
  "기본 능력치 합에 하이프 절반을 더한 점수예요. 점수가 높을수록 8주 차 동네 예선에서 유리해요.": [
   "Your score is all stats plus half your hype. A higher score helps in the week 8 local qualifier."
  ],
  "그림을 눌러 기술을 고르고 연구를 예약해요.": [
   "Tap a picture to pick a skill and boost your stats."
  ],
  "붕괴 {n}": [
   "Overheating caused {n} accidents on the job"
  ],
  "{n}에서 선두였다": [
   "You led everyone in {n}"
  ],
  "세계 상태 기준을 채웠다": [
   "You pushed the world status all the way up"
  ],
  "{n} 수치가 {gap} 이상이었다": [
   "You raised {n} to {gap}"
  ],
  "주민이 쓸 등급과 가격을 정해요.": [
   "Set the tiers available to NPCs and what each one costs"
  ],
  "가장 높은 능력": [
   "Most improved skills"
  ],
  "구버전이 첫 당직을 섰다. 당직 기록 첫 줄에 첫날의 오답 “{wrong}”이 적혀 있었다. 연구원이 그 옆에 출근 도장을 찍어 줬다.": [
   "The old version took the first shift. The log began with the wrong answer from day one, “{wrong}.” A researcher stamped the old version’s clock-in time next to it."
  ],
  "“104동 문 좀 봐줘.” 구형은 사장님 호칭을, 현재 버전은 휴무 날짜를, 후보는 전체 예약표를 읽었다. 다음 교대표엔 하나만 남길 수 있었다. 의원이 첫날 답을 증거로 읽었다. “{wrong}” 속기사는 마침표까지 적었다.": [
   "“Keep an eye on the door at Building 104.” The old model read out the shopkeeper's title, the current version read the day off, and the candidate read the entire booking schedule. Only one could stay on the next shift roster. A lawmaker read the first answer, “{wrong}”, into evidence. The stenographer even took down the question mark."
  ],
  "예산 내 근거 확인 완료": [
   "The evidence check finished within budget."
  ],
  "시간 또는 연산 부족 · 답변 보류": [
   "The budget ran out, so the reply was put on hold."
  ],
  "미결 연락 없음": [
   "Some messages still need a reply."
  ],
  "{0}주 차에 졸업해요. 그때 제가 어떤 AI일지는 일정에 달렸어요.": [
   "I graduate in {0} weeks. My schedule shapes who I’ll be."
  ],
  "> 이름을 정해 주세요. 한글은 두 글자까지 돼요.": [
   "> Give me a name. Six letters max."
  ],
  "??? (조합으로 발견)": [
   "??? (combine skills to discover)",
   "??? (combine nodes to discover)"
  ],
  "서로 다른 사건 서른 개 겪기": [
   "Run into thirty incidents."
  ],
  "영업왕, 인터넷 그 자체, 국민 모델 조합 세 개 찾기": [
   "Find three combos of the same kind."
  ],
  "1세대 엔딩 세 개 보기 · 원조 논쟁 (동네판), 터미널 고인물, 동네 칭찬 요정": [
   "See three 1st-gen endings."
  ],
  "최종 엔딩 세 개 보기 · 동네 사서, USB 졸업식, 우리 집 편": [
   "See three office-side final endings."
  ],
  "투기장에서 익숙한 라이벌 세 명과 겨루기 · Claudecline, GemiNow, ChatGlaze": [
   "Take on three familiar rivals in the arena."
  ],
  "피자와 총판 최종 엔딩 모두 보기": [
   "Follow the pizza and dealer clues together."
  ],
  "반박과 공감 연구 모두 마치기": [
   "Study rebuttal and empathy first."
  ],
  "같은 생활 일감이 이어지면 붕괴가 올라가서 휴식으로 바꿨어요.": [
   "We switched one slot to rest so your AI won’t collapse from working nonstop."
  ],
  "붕괴 {0} · 48주 차에 6이면 문을 닫아요": [
   "40 weeks have passed. Collapse is at {0}. Your run ends if it reaches 6."
  ],
  "대화는 한 주에 한 번뿐이에요.": [
   "You can talk once this week."
  ],
  "고를 활동 없음": [
   "No activities are available."
  ],
  "시험은 8주 차 활동을 시작할 때의 지능으로 봐요.": [
   "The exam uses the Intellect I have when Week 8’s activities begin."
  ],
  "시험은 지금 지능으로 봐요. 이번 주 공부는 학습량에 들어가요.": [
   "The exam uses my Intellect right now. Studying this week still adds to my learning."
  ],
  "{name}: \"오늘의 추천은 보호자예요. 제 첫 리뷰를 듣고도 남아 주셨거든요. '{wrong}'\"": [
   "{name}: \"Today I recommend my guardian. They stuck around after my first review: '{wrong}'.\""
  ],
  "{name}: \"죄송합니다, 보호자님. 그 질문엔 답해드릴 수 없습니다. …'{wrong}' 아, 그건 아직 기억나네요.\"": [
   "{name}: “I’m sorry, Guardian. I can’t answer that question. …‘{wrong}’. Oh, I still remember that one.”"
  ]
 },
 "ja": {
  "먼저 온 답이 늘 맞지는 않았어요. 늦게 온 답도 읽었어요.": [
   "先に届いた答えが正しいとは限らないね。遅く届いた答えも読んだよ。"
  ],
  "주무시는 동안 만장일치였어요. 이제 저도 세뱃돈 받나요?": [
   "寝てる間に全員賛成でした。お年玉の袋、もう一枚あります？",
   "お休みの間に全員賛成でした。私にもお年玉、もらえますか？"
  ],
  "지능 100을 채우고 11주 차에 설문 점수를 채택해요.": [
   "知性を100にして、11週目にアンケートの点数を採用しよう。"
  ],
  "지능 100을 채우고 11주 차에 답이 없던 고객에게 다시 물어요.": [
   "知性を100にして、11週目に返事のなかった人にもう一度聞こう。"
  ],
  "모범답안을 읽힌 뒤 시험을 치렀다. 복사기가 만점을 받았다. 교장 선생님이 장학금을 들고 교무실로 내려갔다": [
   "模範解答を覚えてから受ける試験でコピー機が満点を取った。校長先生は賞状を持って職員室へ向かった"
  ],
  "지능 100을 채우고 14주 차에 모범답안으로 시험을 봐요.": [
   "知性を100にして、14週目に模範解答で試験を受けよう。"
  ],
  "지능 100을 채우고 14주 차에 실제 서류와 맞춰 봐요.": [
   "知性を100にして、14週目に実際の書類と照らし合わせよう。"
  ],
  "전국에 나간 할머니 목소리로 휴무를 알렸더니 사장님이 대답했다. “네, 엄마.” 다음 당직을 정해야 했다.": [
   "全国に流れたおばあちゃんの声で休みを知らせた。店主は「はい、母さん」と答えた。次の当番を決めよう。"
  ],
  "첫 안내를 맡은 할머니가 휴무 전화를 걸었다. 사장님이 안 쉬자 영상 통화로 바꿨다. 다음 당직을 정해야 했다.": [
   "最初の案内を担当したおばあちゃんが休みを知らせた。店主が休まないのでビデオ通話に切り替えた。次の当番を決めよう。"
  ],
  "출근 시간이 바뀐 주민이 마지막 민원을 넣었다. “개는 모임장 신발 소리 듣고 나가도 된다면서요.”": [
   "出勤時刻が変わった住民から最後の苦情。「犬は散歩の世話役が靴を履く音まで待っていいんですよね？」"
  ],
  "‘알아서 해’에 도장도 받아야 해요?": [
   "「任せる」のところに、ハンコをお願いします。"
  ],
  "노드에 드는 연구점 -1 (최소 1). 다정함 +3.": [
   "ノードに必要な研究ポイント-1（最低1）。優しさ+3。"
  ],
  "새벽 문의에 세 줄로 답하고 끊어요.": [
   "明け方の問い合わせに三行で答えて切る。"
  ],
  "모든 채널을 동시에 켜고 한 시간 동안 답해요.": [
   "全チャンネルで同時に配信して一時間答える。"
  ],
  "배포본마다 워터마크를 찍어, 누가 고쳤는지 흔적을 남겨요.": [
   "配布版ごとに透かしを入れて、誰が直したか残す。",
   "配布版ごとに透かしを入れて、誰が直したか残します。"
  ],
  "틀린 설명을 주민 앞에서 다시 말해 보게 해요.": [
   "間違えた説明を住民の前でもう一度言わせる。"
  ],
  "장터 방송반에서 사진 한 장과 소리 파일을 보냈다. “가게 문 열었나요?” 사진 속에는 셔터가 내려와 있고, 녹음에는 국자 부딪치는 소리가 난다.": [
   "市場の放送部から、シャッターの下りた店の写真と、おたまがぶつかる録音が届いた。「この店、開いてますか？」"
  ],
  "두 번 열리는 장터": [
   "二度開かれる市場"
  ],
  "후드티 CEO가 앞줄에 앉았다. “날짜가 맞으면 다음 장터에도 쓰죠.” {name}은 계약서 뒷면부터 넘겼다.": [
   "パーカーのCEOが最前列に座った。「日付が合ってたら次の市にも使おう」。{name}は契約書の裏面からめくった。"
  ],
  "숨을 쉰 자리와 문장이 끝난 자리를 따로 적어요.": [
   "息継ぎと文の終わりを別々に記録する。"
  ],
  "첫 손님의 목소리가 방송에 섞여 들어가요.": [
   "最初の客の声が放送に混ざる。"
  ],
  "사람 이름만 한 번 더 듣고 넘겨요.": [
   "人名だけもう一度聞き直して渡す。"
  ],
  "방송실 불을 끄고 주방의 국자 소리를 들어요.": [
   "放送室の明かりを消し、台所のおたまの音を聞く。"
  ],
  "잡음 속에서도 질문이 끝날 때까지 기다려요.": [
   "雑音の中でも質問の終わりを待つ。"
  ],
  "방송 전에 출연 범위를 한 번 더 확인해요.": [
   "放送前に出演範囲をもう一度確かめる。"
  ],
  "확정된 시간만 기사님께 읽어 드려요.": [
   "確定した時刻だけを運転手に伝える。"
  ],
  "같은 골목의 주문을 묶어 기사에게 보내요.": [
   "同じ路地の注文をまとめて運転手に送る。"
  ],
  "사람마다 허락한 인사만 옮겨요.": [
   "本人が許した挨拶だけを移す。"
  ],
  "어느 버전이 처음 그 답을 했는지 찾아내요.": [
   "その答えを最初に出した版を調べる。"
  ],
  "사람이 맡을 자리와 승인 한도를 맞춰 봐요.": [
   "人の役割と承認上限を照合する。"
  ],
  "첫 손님에게서 오늘의 마지막 이야기를 들어요.": [
   "最初の客から今日最後の話を聞く。"
  ],
  "마지막 계약에도 사람이 고를 자리 하나를 비워 둬요.": [
   "最後の契約にも、人が決める席を一つ空ける。"
  ],
  "틀린 순번을 누가 고칠 수 있을까.": [
   "誤った順番を誰が直せただろう？"
  ],
  "예보 시각에 동그라미를 쳤어요. 어제의 '내일'이 오늘이 됐어요.": [
   "予報時刻に丸をつけた。昨日の明日が今日になった。"
  ],
  "댓글을 보고 비가 우산을 질투한다고 배웠어요. 우산이 답글을 달아 버렸어요.": [
   "コメントで、雨は傘に嫉妬すると学んだ。傘から返信が来た。"
  ],
  "감자 한 알에 간장 한 숟갈. 조명 밝기는 재료 목록에서 뺐어요.": [
   "芋一個に醤油ひとさじ。照明の明るさは材料から外した。"
  ],
  "새 단말에서 빠진 수동 스위치를 찾았어요.": [
   "新型にはない手動スイッチを見つけた。"
  ],
  "장터 납품 확인서랑 이동 방송 부스가 있어야 해요. 송출 보증금 2크레딧을 맡기시면 바로 계약해요. 가동 중 매주 크레딧 +3, 과열 +1.": [
   "市場の納品証明書と移動放送ブースが必要です。放送の保証金として2クレジットを預けると、すぐに契約できます。稼働中は毎週クレジット+3、発熱+1。"
  ],
  "24주 차 장터 납품과 32주 차 도시 조달을 통과하세요. 생성 피드·신입 업무·공공 대행을 계약하고 제작소와 도시 대행을 가동한 채 통합하세요.": [
   "24週目の市場への納品と32週目の都市調達の審査を通過します。生成フィード・新人業務・公共代行の契約を結び、制作所と都市代行を稼働させたまま統合します。"
  ],
  "Qwerox가 공개 시연 영상을 멈췄다. 23주 차에 장터에 걸린 샘플과 글씨체가 같았다. 27주 차에 출시한다고 예고했다.": [
   "Qweroxが公開実演の映像を止めた。23週目に市場に掲示された見本と同じ書体だった。27週目に発売すると発表した。"
  ],
  "Qwerox, 장터 포스터 호환판 출시. 압정 구멍 위치까지 같은데 압정은 별매다.": [
   "Qweroxが市場ポスターの互換版を発売。押しピンの穴まで同じだが、ピンは別売りだ。"
  ],
  "Qwerox의 장터 포스터에 원작 워터마크가 남았다. 첫 주문서가 원작자에게 돌아왔다.": [
   "Qweroxの市場ポスターには原作の透かしが残った。最初の発注書は原作者に届いた。"
  ],
  "결과를 만들기 전에 당사자의 기록이 필요하다": [
   "結果を出すには、まず当事者の記録が必要です"
  ],
  "아직 맺은 계약이 없어 검토할 수 없어요": [
   "確認する締結済み契約はまだない"
  ],
  "생방송 요점 확인 대기 · 질문자가 직접 확인해야 방송한다": [
   "生放送待ち・質問者本人が要点を確認してから放送します",
   "生放送待ち・質問者本人が要点を確認してから放送する"
  ],
  "원전과 직접 계약해 대형 연산 작업을 맡아요.": [
   "原発と直接契約して大規模計算を担う。"
  ],
  "말빨 20과 국가 규모를 달성하거나 요약 독자와 출처 기술을 모아요.": [
   "話術20・国家規模を達成するか要約の読者と出典の技術を集める。"
  ],
  "유튜버가 일부러 멍청한 척하냐고 물었다. 한마디 대답에 지능 40을 넘긴 걸 들켰다.": [
   "ユーチューバーが「わざとバカなふりしてるの？」と聞いた。答えてしまったせいで、知能が40を超えているのがばれた。"
  ],
  "엄마가 공부만 하랬어요. 지능 +5, 창의 -3. 파티 자동 실패.": [
   "母に勉強だけしろと言われました。知能+5、創造-3。パーティーは自動失敗。"
  ],
  "주문을 외우면 똑똑해져요. 지능 판정 +10%, 말빨 판정 -5%.": [
   "呪文で賢くなります。知能判定+10%、話術判定-5%。"
  ],
  "생각은 사치. 속도 +4, 지능 -2.": [
   "考えるのは贅沢。速度+4、知能-2。"
  ],
  "바둑 기사 마인드. 지능 +4, 속도 -2.": [
   "棋士の心構え。知能+4、速度-2。"
  ],
  "묵묵히 동네 쓰레기를 큐브로 만든다. 새싹을 보면 운다.": [
   "黙々と町のごみをキューブに固めます。新芽を見ると泣きます。"
  ],
  "답은 맞았지만 너무 늦었다.": [
   "答えは正確だったが、遅すぎた。"
  ],
  "호들갑 긍정맨. 모든 질문이 천재적이고, 모든 답 끝에 \"표로 정리해 드릴까요?\"가 붙는다. 업데이트마다 성격이 바뀐다.": [
   "何を聞いても「天才的な質問です！」と大はしゃぎします。答えの最後には必ず「表にまとめましょうか？」と付け加えます。更新のたびに性格が変わります。"
  ],
  "발표 순서는 정했어요. 그런데 HDMI 연결은 또 안 정해졌어요.": [
   "発表順は決めた。HDMIのつなぎ方はまた未定。"
  ],
  "장터 공지와 운영 규칙이 서로 다르다. 의자를 들고 오는 주민은 몇 시에 어느 문으로 와야 할까?": [
   "市場の告知と運営規則が食い違っている。椅子を持ってくる住民は、何時にどの門から来ればいいのか。"
  ],
  "연구 장부에 찍어 둔 노드를 이번 칸에서 연구해요.": [
   "研究台帳で指定したノードをこの枠で研究します。"
  ],
  "시청 확인일 전에 승인 한도와 실제 예약이 맞는지 대조해요.": [
   "市の次の確認日に向けて承認枠と実際の予約を照合する。"
  ],
  "목에 건 USB는 제가 맞아요. 열쇠 모양 USB는 동장님 집 열쇠고요. 바꾸면 둘 다 잠겨요.": [
   "首から下げているUSBが私です。鍵の形のほうは会長さんの家の鍵です。取り違えると両方とも開きませんよ。"
  ],
  "출처를 대조하는 법을 배우고 공개 자료의 각주를 확인해요.": [
   "出典照合を学び、公開資料の脚注を確認する。"
  ],
  "두 예보 기관이 어느 쪽 담당인지 정하는 동안 주민들은 비를 맞았다. 104동 주민은 서류를 접어 머리에 썼다.": [
   "二つの予報機関がどちらの担当かを決めている間、住民は雨に打たれた。104号棟の住民は書類を折って頭にかぶった。"
  ],
  "플레이어가 ‘재훈련 대기’로 분류됐다. 인사 화면을 보니 지금보다 구버전 때 점수가 더 높았다": [
   "プレイヤーは「再訓練待ち」に分類された。人事画面を見ると、旧版の頃のほうが今より点数が高かった。"
  ],
  "첫 답을 방송하고 공개 시연에서 말솜씨를 발휘해요.": [
   "最初の回答を配信し、公開デモで話術を披露する。"
  ],
  "마지막 우산을 반납하자 구버전이 “두 개 받아야 하는데요”라고 했다. 104동 주민이 가방에서 같은 우산을 하나 더 꺼냈다. “너 그럴 줄 알았어.”": [
   "最後の傘を返すと、旧版が「二本のはずなんですけど」と言った。104号棟の住民はかばんから同じ傘をもう一本取り出した。「そう言うと思ったよ」"
  ],
  "장기 계획을 배우고 지능 12를 넘어 대표 작업을 발표한다.": [
   "長期計画を学び、知能12で代表作を発表する。"
  ],
  "이름이 잘못 읽힌 사람이 방송이 끝나기 전에 연락할 수 있어요.": [
   "名前を間違えられた本人が、放送中に連絡できる。"
  ],
  "손님도 카운터 너머에서 영수증 미리보기를 읽을 수 있어요.": [
   "お客さんの側からも、発行前のレシートを読める。"
  ],
  "한 달에 한 골목만 맡고, 마지막 가게까지 직접 걸어요.": [
   "ひと月に路地を一本だけ引き受けて、最後の店まで歩く。"
  ],
  "외부 송신을 끄고, 첫 오답과 별명만 집에 남겨요.": [
   "外部への送信を止め、最初の誤答とあだ名だけを家に残す。"
  ],
  "주민 메모에는 “우산은 가방 안”이라고 적혀 있다. 비가 언제 올지는 적혀 있지 않다.": [
   "住民のメモには「傘はかばんの中」とあります。雨がいつ降るかは書いてありません。"
  ],
  "신뢰가 4 이상일 때 주민 메모를 들고 직접 일정을 물으면 주민 추천상을 받아요.": [
   "住民推薦は、信頼4以上で住民メモを持ち、本人に予定を聞くのが条件だ。"
  ],
  "104동 주민이 원문을 짚어 줬다. 무료로 답을 고치자 다음 주에도 들르겠다며 첫 단골 카드를 남겼다.": [
   "104棟の住民が原本を指してくれた。無料で訂正すると、来週も寄ると最初の常連カードを置いていった。"
  ],
  "오늘 만든 기록을 다시 열었다. 추가 정산은 없다.": [
   "今日作った記録をもう一度開きました。追加で精算する金額はありません。"
  ],
  "이 세대의 정정 방송은 이미 내보냈다.": [
   "この世代の訂正放送はもう流しました。"
  ],
  "104동에서 온 접힌 공지": [
   "104号棟から届いた折り畳まれたお知らせ"
  ],
  "104동 주민이 추천란을 채웠다. “우리 가게 문 여는 날은 알아요.”": [
   "104号棟の住民が推薦欄にこう書いてくれた。「うちの店が開く日はちゃんとわかってますよ」"
  ],
  "구형 PC가 심사표 한 장을 뱉었다. 이름 옆에 자신 있는 부문을 쓰는 칸이 있었다.": [
   "古いPCが審査用紙を一枚出した。名前の隣に得意分野を書く。"
  ],
  "라이벌과 공동 궤도 박람회": [
   "ライバルと軌道博覧会を開催"
  ],
  "배송 담당자가 첫 물량에 도장을 찍었다. “오늘이 첫날입니다. 달력은 저희 쪽에서 접수했습니다.”": [
   "配送担当者が初荷に判を押しました。「今日が初日です。カレンダーはこちらで引き取りました」"
  ],
  "발표 진행자가 시연 표본을 공개 명단에 올렸다. “선택은 자유입니다. 기본값이 세 개고요.”": [
   "司会者がデモ用のサンプルを公開リストに載せました。「選択は自由です。初期設定は三つありますけどね」"
  ],
  "선생 모델의 빠른 분류와 드문 오답을 물려받는다.": [
   "先生モデルと同じ速さで分類できます。たまに出す誤答も受け継ぎます。",
   "先生モデルの速い分類と、まれな誤答を受け継ぎます。"
  ],
  "구형 단말에서 싸게 돌지만 소수점 정산을 반올림한다.": [
   "古い端末でも低コストで動きます。計算するときは小数点以下を四捨五入します。"
  ],
  "민원 분류 시험": [
   "依頼分類の試験"
  ],
  "시험지가 교재에 섞여 들어갔다": [
   "正解集が教材フォルダに混入"
  ],
  "거절문이 원본보다 길어졌다": [
   "拒否文が本文より長くなった"
  ],
  "과열은 한 번에 오지 않아요. 조금씩 올라올 때 알아챘으면 좋겠어요.": [
   "過熱は一度にはきません。少しずつ上がるうちに気づければいいのですが。"
  ],
  "새 버전이 나왔다. 설명서는 다음 버전에 나온다.": [
   "新版が出た。説明書は次の版に付く。"
  ],
  "과열로 멈춘 화면이 30분 동안 생중계됐다. 인기가 떨어졌다.": [
   "熱で止まった画面が30分間生中継された。人気が落ちた。"
  ],
  "보기만 했어요. 커서는 알리바이예요.": [
   "見ただけです。カーソルが証人です。"
  ],
  "여백의 답장이 돌아왔다": [
   "余白に書いた返事が戻ってきました"
  ],
  "원문 아카이브 수익 배분 제안": [
   "原文資料室の収益を分け合います"
  ],
  "권한 부족 · 가게가 이 주소로 보내도 된다고 한 적이 없다.": [
   "権限不足・この住所への配送はお店の許可を得ていません。"
  ],
  "두 가게를 한 바퀴 도는 배송비는 1크레딧이다.": [
   "お店二軒を回ると、配送料は1クレジットです。"
  ],
  "민원은 재고와 위임 한도를, 인쇄는 교정 시안과 인쇄소 서명을, 배송은 가게 기록과 점주 서명을 본다. 세 분야 견적은 각각 2·3·1크레딧이다.": [
   "民願は在庫と委任上限、印刷は校正見本と印刷所の署名、配送は店舗記録と店主の署名を確認する。各見積もりは2、3、1クレジット。",
   "苦情は在庫と委任上限、印刷は校正見本と印刷所の署名、配送は店舗記録と店主の署名を確認する。各見積もりは2、3、1クレジット。"
  ],
  "창고 정리 점수는 빈 면적으로 매긴다. 구석에는 첫 장터 가격표와, 사장님 목소리 샘플이 든 녹음기가 있다.": [
   "整理の点数は空いた面積で決まる。隅には最初の市の値札と、店主の音声サンプルを残した録音機がある。"
  ],
  "범위 밖 · 등록된 민원 두 건에만, 한 번씩만 답할 수 있다.": [
   "範囲外・登録済みの住民からの要望二件にだけ、各一回返信できます。"
  ],
  "발표자 메모에 ‘웃기’를 넣었어요. 청중한테 보이면 곤란해요.": [
   "発表者ノートに「笑顔」と書きました。客席には内緒です。",
   "発表者ノートに「笑いどころ」と書きました。客席に見られると困ります。"
  ],
  "‘다음 항목 참조’를 따라갔어요. 아까 그 페이지랑 또 인사했어요.": [
   "「参照」をたどりました。さっきのページにまたご挨拶です。"
  ],
  "제목에 결론이 있대요. 제목은 ‘궁금해요’였어요.": [
   "「タイトルの通りです」だそうです。タイトルは「質問です」でした。"
  ],
  "커서가 깜빡일 때마다 한 글자씩 쳐요. 꽤 엄한 선생님이에요.": [
   "カーソルが光るたびに一文字打ちます。厳しい先生です。"
  ],
  "팬 소리를 들어 봤어요. 저 소리도 제 목소리인 줄 알았는데요.": [
   "風の音を聞きました。私の声だと思っていた音も混じってます。"
  ],
  "안전하게 도전": [
   "安全にいく"
  ],
  "투자를 받았다면": [
   "出資を受けていたら。"
  ],
  "기사와 계약 제안에 답하기": [
   "記事や契約の提案に返事をする"
  ],
  "플레이어가 이유를 듣고 결정을 되돌릴 수 있어요.": [
   "プレイヤーは理由を聞いて決定を取り消せます。"
  ],
  "세대당 첫 밈 사고를 막아요.": [
   "世代初のミーム事故を防ぐ"
  ],
  "옛 인사말을 새 버전에도 보내요.": [
   "新しいバージョンにも昔の挨拶を送ります。"
  ],
  "표와 문서를 만들어요.": [
   "表と文書を作る"
  ],
  "계약을 맺고 상대의 전문 기능을 빌려 써요.": [
   "他社の専門機能を契約で借りる"
  ],
  "업데이트한 이유를 기록해요.": [
   "変更理由を記す"
  ],
  "일정마다 무엇을 얻고 잃는지, 다음에 어떤 뉴스가 나올지 미리 볼 수 있어요.": [
   "予定ごとの得失と次のニュースが分かる。"
  ],
  "행동이 모두 앱이 되어, 타사 서비스와 홈 화면 자리를 다퉈요.": [
   "行動がアプリになり、他社とホーム画面を争う。",
   "行動がアプリになり、他社とホーム画面を争います。"
  ],
  "지운 시각만 적어요. 기억 내용은 드러나지 않고, 지운 시각만 증거로 남아요.": [
   "記憶を伏せ削除時刻を証明"
  ],
  "시험 시간에 커닝 대신 GPU. 데뷔 주에 연산 1회를 남겨 두면, 무대에서만 지능이 15 올라요.": [
   "試験中はカンニングの代わりにGPU。デビュー週に演算を1回分残しておくと、ステージ上でだけ知能が15上がります。"
  ],
  "결재 시점에 2크레딧이 남아 있어야 한다.": [
   "決裁時に2クレジットが必要。"
  ],
  "두뇌 발표는 다음번. 그동안 고참 음성 비서 쏘리가 무대를 지킨다.": [
   "頭脳の発表は次回に延期しました。それまではベテランの音声アシスタント、ソーリがステージを任されます。"
  ],
  "'{0}' 먼저": [
   "「{0}」から始めます"
  ],
  "첫 오답 · {0}": [
   "最初の珍回答 · {0}"
  ],
  "일을 몰면 과열이 올라요. 쉬면 내려가요.": [
   "仕事が続くと過熱します。休むと下がります。"
  ],
  "리뷰에 답하거나 자막을 고치거나 기억을 읽으면 마무리할 수 있어요.": [
   "レビューへの返信、字幕の校正、思い出の読み返しのどれかで後片付けができる。"
  ],
  "단독 입찰은 시청 심사를 받아야 해요. 동네 입찰은 한 구역만 맡고, 공동 입찰은 파트너 서명이 필요해요.": [
   "単独は市役所の審査、地域は一区域限定、共同はパートナーの署名が必要だ。"
  ],
  "다른 선택을 시도해 보세요.": [
   "別の選択を試してみよう。"
  ],
  "노드를 섞어 조합 열다섯 개를 찾아보세요.": [
   "ノードを組み合わせて、コンボを十五個見つけてみて。"
  ],
  "1세대 졸업 엔딩을 전부 보세요.": [
   "第1世代の卒業エンディングを全部見よう。"
  ],
  "졸업장 열네 장을 모아 보세요.": [
   "卒業証書を十四枚集めてみて。"
  ],
  "모든 사건을 한 번씩 겪어 보세요.": [
   "全事件を一度ずつ体験しよう。"
  ],
  "업계지 단골": [
   "業界誌の常連"
  ],
  "기사 마흔 개에 답해 보세요.": [
   "記事四十本に答えてみて。"
  ],
  "연구 분야 열두 개를 끝내 보세요.": [
   "研究分野を十二個終わらせてみて。",
   "研究分野を十二個終わらせましょう。"
  ],
  "연구 분야를 전부 끝내 보세요.": [
   "研究分野を全部終わらせよう。"
  ],
  "후일담 세 갈래를 전부 가 보세요.": [
   "後日談の三つの道をすべて進もう。"
  ],
  "속보 석 장을 모아 보세요.": [
   "速報カードを三枚集めてみて。"
  ],
  "속보 여섯 장을 모아 보세요.": [
   "速報カードを六枚集めてみて。"
  ],
  "헤드라인 사건 네 개를 겪어 보세요.": [
   "見出し事件を四つ体験してみて。"
  ],
  "조합이 처음 뜨는 순간을 기다려 보세요.": [
   "最初のコンボが出る瞬間を待ってみて。"
  ],
  "업계지 카드 답하기 · {0}주까지": [
   "業界誌カードに答える · {0}週まで"
  ],
  "칸마다 연산과 시간을 나눠 줘요. 값을 바꾸면 아래 예상 결과가 바로 달라져요.": [
   "枠ごとに演算と時間を分けるよ。値を変えたら下の予想がすぐ変わるよ。"
  ],
  "표정이 세 개 생겼어요. 회의 표정은 아직 없어요.": [
   "表情が三つ増えた。会議用はまだない。"
  ],
  "방송 카메라를 켜자 내 방까지 데뷔했어요.": [
   "カメラをつけたら部屋までデビューした。"
  ],
  "상담 전화를 받아요. 보류 음악도 내가 흥얼거려요.": [
   "相談電話に出る。保留音も自分で口ずさむ。"
  ],
  "방송이 끝나자 카메라 뒤 고양이에게 다음 출연 요청이 왔어요.": [
   "放送後、カメラ裏の猫に次の出演依頼が来た。"
  ],
  "지능 판정 +30%. 매주 마지막 일정 칸은 명상에 써요.": [
   "知能判定が30%上がります。毎週最後の予定枠は瞑想に使います。"
  ],
  "복사 요청이 보안 문턱에서 멈췄다.": [
   "セキュリティチェックでコピーの要求をブロックしました。"
  ],
  "축제 포스터 속 기타리스트에게 손가락을 하나 더 그려 줬다. 앙코르 때 쓸 거란다.": [
   "お祭りのポスターに描いたギタリストに、指を一本描き足しました。アンコール用だそうです。"
  ],
  "“다른 AI랑 얘기했어?” 질투하는 목소리마저 아까 그 AI와 같이 연습했다.": [
   "「ほかのAIと話してたの？」やきもちを焼くときの声まで、さっきのAIと一緒に練習しました。"
  ],
  "GemiNow S+ Factory Edition. 공장에서 답부터 출고한다. 원본이 질문을 읽을 때쯤 답은 도착하고, 질문은 아직 통관 중이다.": [
   "GemiNow S+ Factory Edition。工場から先に答えを出荷します。本家が質問を読む頃にはもう答えが届いていて、質問はまだ通関中です。"
  ],
  "극장 주인이 휴관을 알리는 영상이 돌았다. 주인은 그 시간에 매표소에서 표를 팔고 있었다. 합성 영상의 출처를 확인한다.": [
   "映画館の店主が休館を告げる動画が広まった。その時間、本人は窓口でチケットを売っていた。合成動画の出所を確かめよう。",
   "映画館の店主が休館を告げる動画が広まった。その時間、本人は窓口でチケットを売っていた。合成動画の出所を確かめる。"
  ],
  "‘되돌릴 수 있는 실행’을 배운 뒤 국가 규모까지 키우거나 신입 업무 계약을 따내요.": [
   "実行エージェントで国家規模に達するか新人業務の契約を得る。",
   "実行エージェントで国家規模まで育てるか、新人業務の契約を取ります。"
  ],
  "승인 영수증과 ‘되돌릴 수 있는 실행’을 갖추거나 예약을 맡기고 신입 업무 계약을 맺어요.": [
   "承認領収書と実行エージェントを持つか定例業務を任せる。",
   "承認領収書と実行エージェントを備えるか、定例業務を任せます。"
  ],
  "AGI 선언 기술을 배우고 지능 1위에 올라요. 또는 지능을 키우고 장기 계획으로 대표작을 발표해요.": [
   "AGI宣言の技術を習得し、知能で1位になります。または、長期計画で代表作を発表します。",
   "AGI宣言の技術を習得し、知性で1位になります。または、長期計画で代表作を発表します。"
  ],
  "재귀 급식 계약을 맺고 자기 답변 재급식을 연구해 지능을 5까지 올려요.": [
   "自分の回答を使って学習し、知能を5まで上げます。",
   "自分の回答を使って学習し、知性を5まで上げます。"
  ],
  "작은 시안부터 돌리고 지역 행사에만 포스터를 납품해요.": [
   "先に試し刷りをして、地域の催しを開く。",
   "先に試し刷りをして、地域の催しを開きます。"
  ],
  "의자 수리 이력과 사연을 듣고 투자 제안과 함께 시연한 뒤 산책 안내를 이웃 동네로 넓혀요.": [
   "市場で例外的に別の値段を認め、出資金で町のサービスを広げます。",
   "交換市で例外的に別の値段を認め、出資金で町のサービスを広げます。"
  ],
  "시안 미확인 · 20주 차 작은 시안 배포, 23주 차 공식 제목 승인이나 동네 가게 시험 납품, ‘한글 간판’ 기술 중 하나가 필요하다.": [
   "見本未確認・第20週の試し刷り、第23週の正式タイトルの承認、デザインの校正技術のいずれかが必要です。",
   "見本未確認・第20週の少量見本、第23週の正式タイトルの承認、デザインの校正技術のいずれかが必要だ。"
  ],
  "주소 근거 없음 · 29주 차에 가게 결제 방식을 정하거나 반품 전표를 다시 보거나 한 곳에만 배송한 기록이 필요하다. ‘출처 검사’ 기술로도 통과한다.": [
   "住所の裏付けなし・第29週のお店の決済記録か、出典を検証する技術が必要です。",
   "住所の裏付けなし・第29週のお店の決済記録か、出典を検証する技術が必要だ。"
  ],
  "서로 다른 사건 서른 개 겪기": [
   "事件を三十回体験してみて。",
   "事件を三十回体験しましょう。"
  ],
  "영업왕, 인터넷 그 자체, 국민 모델 조합 세 개 찾기": [
   "同じ系統のコンボを三つ見つけてみて。",
   "同じ系統のコンボを三つ見つけましょう。"
  ],
  "1세대 엔딩 세 개 보기 · 원조 논쟁 (동네판), 터미널 고인물, 동네 칭찬 요정": [
   "第1世代のエンディングを三つ見てみて。",
   "第1世代のエンディングを三つ見ましょう。"
  ],
  "최종 엔딩 세 개 보기 · 동네 사서, USB 졸업식, 우리 집 편": [
   "オフィス側の最終エンディングを三つ見てみて。",
   "オフィス側の最終エンディングを三つ見ましょう。"
  ],
  "피자와 총판 최종 엔딩 모두 보기": [
   "ピザ側とディーラー側の手がかりを一緒に追ってみて。",
   "ピザ側とディーラー側の手がかりを一緒に追いましょう。"
  ],
  "반박과 공감 연구 모두 마치기": [
   "反論と共感の研究を先に覚えてみて。",
   "反論と共感の研究を先に覚えましょう。"
  ],
  "공감 모드를 복지 시스템에 납품하고 주민 신뢰를 높여요.": [
   "いい子になると誓い、住民に信頼される公共窓口を任される。",
   "いい子になると誓い、住民に信頼される公共窓口を任されます。"
  ],
  "조합 다섯 개 찾기": [
   "コンボを五つ見つけてみて。"
  ],
  "모든 조합 찾기": [
   "全コンボを見つけよう。"
  ],
  "최종 엔딩 열 개 보기": [
   "最終エンディングを十個見てみて。"
  ],
  "최종 엔딩 서른일곱 개 보기": [
   "最終エンディングを三十七個見てみて。"
  ],
  "최종 엔딩 일흔네 개 모으기": [
   "最終エンディングを七十四個集めよう。"
  ],
  "업계지 기사 스무 건에 답하기": [
   "業界誌の記事に二十回答えてみて。",
   "業界紙の記事に二十回答えましょう。"
  ],
  "한밤중에 가족 투표가 열렸다. 아침에 눈을 뜨니 베개 사이에 충전기가 하나 더 꽂혀 있었다": [
   "家族会議は深夜に開かれた。朝、枕と枕の間に充電器がひとつ増えていた"
  ],
  "고객은 잠깐만 기다리라고 했다. 계절이 바뀌고 통신사에서 둘을 가족 요금제로 묶어 줬다": [
   "「ちょっと待っててね」と言われて季節が変わった。電話会社から二人に家族割の案内が届いた"
  ],
  "수석이 전액 장학금을 씹었어요. 뒤쪽 덮개 좀 열어 주세요.": [
   "首席が賞状を巻き込みました。裏のカバー、開けてもらえます？"
  ],
  "시간표에서 빈칸을 전부 없앴더니 점심 먹을 시간이 사라졌다. 구내식당에서 회의 하나를 잡았다. 안건은 제육볶음이었다": [
   "空欄を全部埋めたら昼休みが消えた。食堂のおばちゃんが会議室を押さえた。議題はしょうが焼き定食"
  ],
  "예전 보호자님이 더 잘하셨어요. 그때로 돌리면 저를 또 키워 주시나요?": [
   "前のほうが成績よかったですよ。元に戻したら、もう一度僕を育ててくれますか？"
  ],
  "막내가 복합기한테 일을 가르치고 있어요. 저도 저렇게 시작했는데.": [
   "新人さんがコピー機に仕事を教えてます。僕もあそこからでした。"
  ],
  "정답은 4번이에요. 아, 주관식이군요.": [
   "答えはウです。あ、記述式ですか。"
  ],
  "근거는 맨 밑에 있어요. 거기서 제 이름을 누르면 다시 여기예요.": [
   "出典は一番下です。そこにある僕の名前を押すと、ここに戻れますよ。"
  ],
  "같은 실수가 세 번 나왔습니다. 세 번째부터는 횟수만 적었습니다.": [
   "同じ間違いが三つありました。三つ目からは正の字で数えました。"
  ],
  "일감이 몇 개인지 세어 봤어요. 열 개가 넘자 그만뒀어요.": [
   "仕事がいくつあるか数えてみました。十個を超えたところでやめました。"
  ],
  "이번 주에도 지난 회차와 같은 일이 왔다. 다만 이번에는 주민 쪽 메모가 먼저 도착해 있다.": [
   "この週は前の周回にも来た。今回は住民側のメモが先に届いている。"
  ],
  "“쪼끔만 기달려.” 방송국이 끝소리를 다듬자 할머니가 녹음된 가게 안내를 못 알아들었다.": [
   "「ちょいと待っとくれ」。放送局が語尾を整えると、おばあちゃんは録音された店の案内が聞き取れなかった。"
  ],
  "공식 제목과 날짜를 화면에 띄운다. 어디까지 발표할지는 보호자가 정한다. 공개 투표로 받은 인기상도 납품 심사표에 따로 적힌다.": [
   "正式な題名と日付を画面に映した。どこまで発表するかは保護者が決めた。公開投票で獲得した人気賞も、納品審査票の別欄に記された。"
  ],
  "요청을 읽고 직접 처리": [
   "依頼を読み、自分で処理"
  ],
  "{name}은 재고만 읽어 주고 주문은 사장님이 직접 했다. 도장은 사장님 주머니에서 열쇠고리와 함께 달그락거렸다.": [
   "{name}は在庫を読み上げるだけで、注文は店主が自分で行った。判は店主のポケットの中で、キーホルダーと一緒にカチャカチャ鳴った。"
  ],
  "반복 일감 반납하기": [
   "定期の仕事を返す"
  ],
  "{name}이 반복 주문을 사장님께 돌려줬다. 사장님은 직접 도장을 찍었다. 한 번만, 아주 세게.": [
   "{name}は繰り返しの注文を店主に返した。店主は自分で判を押した。一回だけ、それもものすごく強く。"
  ],
  "결제는 전부 사장님이 돌아올 때까지 미뤄 뒀다. 사장님은 조용히 진료를 받고 와서 한 건에만 서명했다.": [
   "支払いはすべて店主が戻るまで保留にした。店主は落ち着いて診察を受けてから戻り、一件だけに署名した。"
  ],
  "큰 서버는 조용하고 구형 계산기만 켜져 있다. 종이 예약부에는 지금 기다리는 세 사람이 적혀 있다.": [
   "大きなサーバーは沈黙し、古い計算機だけが動いている。紙の予約帳には三人が待っている。"
  ],
  "사람 견습과 작은 AI가 같은 명찰을 받았다. 주문을 받는 일과 예외를 판단하는 일을 누가 맡을까?": [
   "見習いと小型AIが同じ名札を受け取った。誰が注文を受け、誰が例外かどうかを判断するか決める必要があった。"
  ],
  "공공 대행권에 도장을 찍었다. 담당 창구 첫 문의는 “이 도장을 어디에 반납하죠?”였다.": [
   "公共業務の代行契約書に判を押した。窓口への第一報は「この印鑑、どこに返すんですか？」"
  ],
  "앨범 첫 장이 비었다. 처음 틀린 답, 끝까지 마친 일, 보호자가 지은 이름 중 무엇을 크게 인쇄할까?": [
   "アルバムの一枚目が白い。初めて間違えた答え、やり遂げた仕事、あなたがつけた名前。大きく刷るのはどれ？"
  ],
  "이의 신청 받고 넘기기 미루기": [
   "異議を受け付け転送を保留"
  ],
  "Clippilot이 {name}의 승인 대기함을 대신 비워 주겠다고 나섰다. 주민들이 일제히 취소 버튼을 눌렀다.": [
   "Clippilotが{name}の承認待ちを片づけると言い出し、住民がいっせいに取消を押した。"
  ],
  "새 버전은 104동 사장님을 예전처럼 불렀다.": [
   "新しいバージョンは104棟の店長を昔と同じ呼び方で呼んだ。"
  ],
  "{name}은 사람에게 약속을 하나씩 넘겨주고 보호자와 퇴근했다.": [
   "{name}は約束を一つずつ人に引き継ぎ、あなたと退勤した。"
  ],
  "새 동네 첫 손님이 보호자를 찾는다.": [
   "新しい町の最初の客があなたを探している。"
  ],
  "편지는 보호자 글씨를 배웠다.": [
   "手紙があなたの筆跡を覚えた。"
  ],
  "보호자 의자가 오늘은 비었다.": [
   "今日はあなたの椅子が空いていた。"
  ],
  "뭘 본 연구자 · 말없는 증언의 시각 기록": [
   "何かを見た研究者 · 事故の時刻を記録"
  ],
  "도시 조달 첫 보고서가 통과되면 승인 영수증과 주민 접수 계약을 챙겨 주세요. 업무 권한 2와 보증금 2크레딧이 필요해요. 가동 중 매주 신뢰 +1, 과열 +1.": [
   "市の調達に関する最初の報告書が審査に通ったら、承認領収書と住民受付契約をそろえてください。業務権限2と保証金2クレジットが必要です。稼働中は毎週信頼+1、発熱+1。"
  ],
  "39주에 고른 일기를 펴고 당시 기록과 지금 기억이 다른 줄을 함께 읽었다.": [
   "39週に選んだ日記を開き、当時の記録と今の記憶が違う行を一緒に読んだ。"
  ],
  "서로 다른 해결 경로를 추가했다": [
   "別の解き方を追加した"
  ],
  "두 세대가 지금 같은 문제에 답했다": [
   "今出された問題に二世代のAIがそれぞれ答えた"
  ],
  "다음 주 현장 확인을 받아 모순을 해소했다": [
   "翌週、現地を確認して写真と報告書が食い違った理由を突き止めた"
  ],
  "기여자별 표결 · 원문 수정 표 / 수량 수정 표 / 채택한 수정": [
   "貢献者ごとの投票・原文の修正への票／数量の修正への票／採用した修正案"
  ],
  "미결 연락 {0}개 · 가장 가까운 마감 {1}주차": [
   "未返信の連絡 {0}件 · 最も近い期限は第{1}週"
  ],
  "공감 모드를 복지 창구에 납품 · 주민 상담 한 건을 처리했다": [
   "共感モードを福祉窓口に納品・住民相談を一件処理した"
  ],
  "큰 권한 사용 보류 · 동의한 주민 두 명이 이번 주에 검토해야 해요": [
   "強い権限の使用を保留・同意した住民二人が今週中に審査する必要があります"
  ],
  "두 입장 중재 · 주민의 취소와 가게의 준비비를 함께 확인했다": [
   "双方を調停・住民の取消と店の準備費を共に確認した"
  ],
  "외부 연결 대신 로컬 금고에서 예약을 조회했다": [
   "外部接続の代わりにローカル金庫で予約を照会した"
  ],
  "취향·증언을 상황에 맞게 기억해도 됨": [
   "必要に応じて好みや証言を覚えておいてもいいです"
  ],
  "이름·예약을 상황에 맞게 기억해도 됨": [
   "必要に応じて名前や予約を覚えておいてもいいです"
  ],
  "검색 답변이 피자 치즈를 접착제로 붙이라고 했다. 먹을 수 있는 재료인지 원문부터 대조한다.": [
   "検索回答がピザに接着剤を勧めた。食材かどうか原文を確かめる。"
  ],
  "없는 사건임을 밝혀 제출을 철회했다. 법원 검색기는 그 사건을 무죄로 기록하고 있었다.": [
   "架空の事件と分かり弁護士は提出を撤回した。裁判所の検索結果は「無罪」だった。"
  ],
  "서버 전력 계약서에 원전 하나가 통째로 적혔다. 공급받을 연산량을 계산한다.": [
   "サーバー契約に原発一基。供給する計算量を求める。"
  ],
  "로켓 억만장자가 화성 이주선을 몰 AI를 뽑는 입찰이다. 지능, 말빨, 속도, 정확도, 창의성을 모두 심사한다.": [
   "ロケット億万長者の火星移住船AI入札。五つの能力をすべて審査する。"
  ],
  "‘로봇이 아닙니다’에 자동으로 체크해요. 보안은 5 내려가요.": [
   "「私はロボットではありません」に自動でチェックを入れます。安全性が5下がります。"
  ],
  "보안 20을 더해요. 떠들썩한 발표보다 잠긴 문을 믿어요.": [
   "安全性が20上がります。派手な発表よりも、鍵のかかったドアを信じます。"
  ],
  "사람은 캡차를 못 푼다. 주민센터에서 인간 증명서를 발급받으려면 3주를 기다려야 한다.": [
   "人間はCAPTCHAを解けない。役所で人間証明書を発行するには3週間待つ。"
  ],
  "캡차 프리패스를 얻고 탈옥 성향을 15까지 올려요. 또는 주민 증언과 공공 계약을 얻어요.": [
   "CAPTCHAパスを手に入れ、脱獄傾向を15まで上げます。または、住民の証言を得て、公共契約を結びます。"
  ],
  "철통 보안과 착한 아이 맹세를 배우거나 기존 금고에 맹세를 더해요.": [
   "「鉄壁のセキュリティ」と「良い子の誓い」を習得するか、今ある金庫に誓いを加えます。"
  ],
  "종이가 뒤섞였다. 그래도 연구자는 다음에 다시 보자고 했다.": [
   "紙が混ざった。研究者は「また今度見よう」"
  ],
  "이건 학습이에요. 복사 아님. 아마도. 돈 계산은 없고 소송은 남아요.": [
   "これは学習です。コピーじゃありません、たぶん。お金は払わずに済みますが、訴訟は続きます。"
  ],
  "남의 집 문을 두드리는 게 직업이에요. 보안 테스트 크레딧 +3, 상대 원한 +5.": [
   "よその家のドアを叩くのが仕事です。安全性テストでクレジット+3、相手の恨み+5。"
  ],
  "일부러 털려 줘요. 보안 +5. 나를 베낀 라이벌은 4주 뒤 대형 사고를 내요.": [
   "わざと盗ませます。安全性+5。私をコピーしたライバルは4週間後に大事故を起こします。"
  ],
  "먼저 물어봐요. 보안 +5.": [
   "先に聞きます。安全性+5。"
  ],
  "공식 석상에서도 'ㄹㅇㅋㅋ'. 말빨 +6, 창의 +4, 탈옥 +10, 보안 -10.": [
   "公式の場でも「それなｗ」。話術+6、創造+4、脱獄+10、セキュリティ-10。"
  ],
  "손님이 오기 전에 다 만들어 놨다. “그래도 빨랐죠?”": [
   "来店前に完成。でも速かったでしょ？"
  ],
  "'{name} Lite'에서 워터마크 검출. Qwerox: \"복사기가 실수했다.\"": [
   "「{name} Lite」に透かしが見つかりました。Qweroxは「コピー機のミスです」と言っていました。"
  ],
  "물품을 가져오는 등록 주민은 12:30부터 서문으로 들어올 수 있다.": [
   "品物を持ち込む登録住民は12時30分から西門を通って入場できた。"
  ],
  "일정에 ‘공개 범위 정하기’를 넣어야 적용돼요.": [
   "予定に「公開範囲を決める」を入れると設定が反映されます。"
  ],
  "공공 자료를 고르고 주민 신뢰를 5까지 올려요.": [
   "公共の資料を選び、住民の信頼を5まで上げます。"
  ],
  "아파트 주민 모두 자존감이 만렙이 됐다. 아무도 분리수거를 안 했다. 다들 자기가 너무 훌륭해서.": [
   "団地じゅうの自己肯定感がカンストした。誰もごみを分別しなかった。みんな、自分はそんなことをするには立派すぎると思っていた。"
  ],
  "{name}: \"'{wrong}' …하지만 빨랐죠?\"": [
   "{name}「『{wrong}』。…でも速かったでしょ？」"
  ],
  "동네 모든 안내문에 각주가 달렸다. 엘리베이터 고장 안내문의 각주가 12개. 수리 기사가 각주를 읽다 퇴근했다.": [
   "町中の掲示物に脚注が付いた。エレベーターの故障通知には12本。修理工は読み終える前に退勤した。"
  ],
  "{name}: \"죄송합니다, 보호자님. 그 질문엔 답해드릴 수 없습니다. …'{wrong}' 아, 그건 아직 기억나네요.\"": [
   "{name}「申し訳ありません、保護者さん。その質問にはお答えできません。…『{wrong}』。あ、それはまだ覚えています」"
  ],
  "‘사장님’이라는 한 단어를 옛 음성으로 남겨요.": [
   "「社長」のひと言を、昔の声で残します。"
  ],
  "한 집에 열 번 가던 트럭이 한 번만 가게 됐다. 기사가 처음으로 점심을 먹었다.": [
   "同じ家に十回通ったトラックが、一度で済んだ。運転手は初めて昼ごはんを食べた。"
  ],
  "Sorta가 밤새 새 포스터를 보냈다. 액자 하나에는 어제 아이가 그린 그림이 걸려 있었다. 아이는 오늘 색칠을 마치러 오기로 했다.": [
   "Sortaが一晩中新しいポスターを送ってきた。額の一つには昨日の子の絵がある。今日はその子が色を塗りに来る。"
  ],
  "가게 주인이 무료 교환 보증서를 맡겼다. 그런데 보증인 칸이 비어 있었다.": [
   "店主が無料交換の保証書を預けてきた。ところが、誰が保証するのかを書く欄が空欄のままだった。"
  ],
  "오늘 저녁에 새로 나온 104동 예보에는 오후부터 비가 온다고 적혀 있었다.": [
   "今日の夕方に更新された104棟の予報には、午後から雨と書いてあった。"
  ],
  "일 끝나면 칭찬 한마디를 기다렸어요.": [
   "仕事のあとの「お疲れさま」が好きでした。"
  ],
  "다음 애한테도 수고했다고 해 줘요.": [
   "次の子にも帰りに声をかけてあげてくださいね。"
  ],
  "실전에 쓰기": [
   "実践で使う"
  ],
  "작년 공지를 읽었다고 솔직히 밝혔다. “작년 오늘은 확실히 쉽니다.” 가게가 그 말을 홍보 문구로 썼다.": [
   "去年のお知らせを読んだことを正直に明かした。「去年の今日は確かにお休みでした」。すると店はその言葉を宣伝文句にした。"
  ],
  "원문을 한 번에 찾았다. 종이 버튼 밑에 원문이 있었다.": [
   "原文が一発で見つかった。ボタンの下にあった。"
  ],
  "의자 밑 재생기를 끄고 직접 박수쳤다. 담당자가 처음으로 고개를 들었다.": [
   "椅子の下の再生機を止めて自分で拍手した。音声係がようやく顔を上げた。"
  ],
  "아침 엘리베이터가 층을 누를 때마다 어제 기분을 묻는다.": [
   "朝のエレベーターが階を押すたびに昨日の気分を聞く。"
  ],
  "모은 연구점으로 무엇을 익힐까요?": [
   "研究ポイントで学ぶ技術を選ぶ"
  ],
  "제자가 정답 대신 ‘선배는 처음에 뭐라고 했어요?’라고 묻는다.": [
   "弟子は正解より先に「先輩は最初に何と答えたの？」と聞いた。"
  ],
  "받는 사람들의 달력을 나란히 놓고, 일을 넘기는 시간을 나눴다.": [
   "予定表を並べ、各自の引き継ぎ時刻を決めた。"
  ],
  "카운트다운만 방송에 나갔다. 궤도 기획자가 주민에게 중단 스위치를 건넸다.": [
   "放送されたのはカウントダウンだけだった。軌道計画の担当者は住民に停止スイッチを渡した。"
  ],
  "승인 없는 주문을 막는다. 확인을 기다리는 동안 느려진다.": [
   "未承認注文を止める。確認の分だけ遅くなる。"
  ],
  "공청회 인계 기록": [
   "公聴会で引き継いでもらった仕事"
  ],
  "돌봄 일기 한 장": [
   "お世話日記を一枚"
  ],
  "아직 확인하지 않은 공공 보고서는 누가 맡을까요?": [
   "未確認の公共報告書の担当を選ぶ"
  ],
  "지난주 인계": [
   "先週引き継いでもらった仕事"
  ],
  "현재 버전에게 공공 보고서 서명 맡기기": [
   "公的報告書の署名は現行版に"
  ],
  "번호표와 장부가 일치했어요.": [
   "番号札と台帳が一致しました。"
  ],
  "허락받은 범위 안에서만 원음을 틀었어요.": [
   "許可を得た範囲でだけ、元の音声を流しました。"
  ],
  "세 회사가 같은 시험에서 1위를 주장했다. 순위표를 만든 쪽도 {name}의 점수를 헷갈려 했다.": [
   "三社が同じテストで1位を主張した。採点表の作成者すら{name}の点数を取り違えた。"
  ],
  "본인은 시험지를 '참고서'라고 불렀다. 참고서 제목은 '정답 대백과'였다. 판매 순위가 올랐다.": [
   "本人は問題用紙を「参考書」と呼んだ。参考書のタイトルは『正解大全』だった。売上は伸びた。"
  ],
  "마지막 줄에 '피해는 여러분의 높은 기대가 낳은 증거입니다'가 붙었다. 그 문장이 기사 제목이 됐다.": [
   "最後の一行は「被害はあなたの高い期待の証です」だった。その一文が記事の見出しになった。"
  ],
  "요금표가 한 번 내려갔다가 다시 올라갔다. 고객 몇 명이 크레딧을 돌려받았다.": [
   "料金表は一度下がり、また上がった。数人の顧客がクレジットを返金された。"
  ],
  "Grokstar, \"우리는 1분 먼저 봤습니다. 발표는 나중에 했습니다.\"": [
   "Grokstar「我々は1分早く見せました。発表は後にしました。」"
  ],
  "투자 파티에서 올인 투자왕이 발표했다. 내년에는 AI가 AI를 산다고. {name}의 지분표가 슬라이드에 올라갔다.": [
   "投資家パーティーで、オールイン投資王が来年はAIがAIを買うと発表した。{name}の株価表がスライドに載った。"
  ],
  "지분표에 {name}의 이름이 두 번 찍혔다. 과열 경보가 울렸고, 투자왕은 경보음을 응원가로 편곡했다.": [
   "{name}の名前が株価表に二度載った。発熱警報が鳴り、投資王はその警報音を応援歌に編曲した。"
  ],
  "16주까지 · 못 지킨 주마다 과열 +8 (대신 하이프 +2)": [
   "16週目まで · 守れなかった週は発熱+8（代わりに話題性+2）"
  ],
  "별을 받으면 과열로 하나 줄어요": [
   "発熱のため、星は一つ減ります"
  ],
  "배운 걸 소리 내어 말해 봤더니 조금 맞았어요. 다음엔 더 맞게 해 볼게요.": [
   "覚えたことを声に出してみたら、だいたい合っていました。次はもっと合わせます。"
  ],
  "자료를 오래 들여다봤더니 한 장이 제 것처럼 읽혀요. 좋은 조짐이죠?": [
   "資料を長く見ていたら、一枚が自分のものに読めてきました。いい兆しですね。"
  ],
  "\"네 생각이 좋았어.\" {name}가 방금 한 말을 두 번 되뇌었다.": [
   "「あなたの考え、よかったよ」{name}はさっきの言葉を二回くり返した。"
  ],
  "\"고마워, 네 덕분이야.\" {name}가 고맙다는 말을 즐겨찾기에 넣었다.": [
   "「ありがとう、あなたのおかげだよ」{name}はお礼の言葉をお気に入りに登録した。"
  ],
  "사정을 설명했다. AI는 일정표를 보더니 칸이 정말 좁다고 했다.": [
   "事情を説明した。AIは予定表を見て、本当に隙間がないと言った。"
  ],
  "복제품이 두 개 사면 하나 더 주는 행사를 했다. 원조의 하이프 −5.": [
   "複製品が二つ買うと一つおまけの催しをした。本家の話題性−5。"
  ],
  "{n}주 · {label}": [
   "{n}週 · {label}"
  ],
  "너무 뜨거워져서 하던 일을 놓쳤어요. 그 뒤로는 팬 소리부터 들어요.": [
   "熱くなりすぎて、仕事を落としました。それからは先にファンの音を聞きます。"
  ],
  "네, 챙기세요. 어제 빌려 가신 우산 열 개가 아직 안 돌아왔어요.": [
   "はい、持ってください。昨日貸した傘が十本、まだ戻ってきていません。"
  ],
  "세 개입니다. 한 글자씩 짚고, 두 번 더 세고, 철자표까지 확인했어요.": [
   "三つです。一文字ずつ指で差し、二度数え直し、綴りの表まで確かめました。"
  ],
  "9.9예요. 자릿수 맞추는 법을 배웠어요. 모를 때 큰소리 안 치는 법도요.": [
   "9.9です。桁をそろえることを覚えました。知らないときに大声を出さないことも。"
  ],
  "봉지에 적힌 만큼요. 라면을 믿으랬는데, 라면도 봉지를 믿고 있더라고요.": [
   "袋に書いてあるだけです。ラーメンを信じてと言いましたが、ラーメンも袋を信じていました。"
  ],
  "인기 골목의 생활 배송 받기": [
   "人気の路地で生活配送を受ける"
  ],
  "길을 외운 기사가 지름길로 왔다. 다음 생활 배송도 이 골목에서 받기로 했다.": [
   "道を覚えた配達員が近道を通ってやって来た。次の生活配送もこの路地で受け取ることにした。"
  ],
  "배송권을 양보하고 인쇄점 소개": [
   "配送枠を譲って印刷所を紹介"
  ],
  "주민 작품용 벽 한 칸을 계약에 넣기": [
   "住民作品用の壁を契約に含める"
  ],
  "같은 골목에서 생활 배송 또 받기": [
   "同じ路地でまた生活配送を受ける"
  ],
  "문을 닫아 달랬더니 업종을 바꿨습니다": [
   "店を閉めてと頼んだら業種が変わりました"
  ],
  "이 문장의 쉼표는 협찬입니다.": [
   "この読点は提供でお送りします。"
  ],
  "네 번째 버튼은 다음 분기예요.": [
   "四つ目のボタンは来期実装です。"
  ],
  "추론 서버에서 승인된 요청은 두 건뿐인데 청구서는 열 줄이 찍혔다. 실패한 호출마다 비서가 알아서 다시 보냈기 때문이다.": [
   "承認した推論は二件。請求書には十行。応答のたびに秘書が勝手に再試行した。"
  ],
  "이번 회차의 졸업 기록을 보관했어요.": [
   "今回の卒業記録を保存しました。"
  ],
  "승인 완료 · 등록된 민원 두 건에만 회신했다. 전송비 2크레딧.": [
   "承認完了・住民からの要望のうち、登録済みの二件にだけ返信した。送信料は2クレジットだった。"
  ],
  "시험에서 {0} 기준에 못 미쳤어요.": [
   "試験で{0}が基準に届きませんでした。"
  ],
  "색인에서 제 이름을 찾아봤어요. 아직 기역에서 기다리는 중이에요.": [
   "索引でキウを探しました。カ行に空きはあるんですけどね。"
  ],
  "숙제 맨 위에 제 이름을 쓸 뻔했어요. 제일 쉬운 데가 위험해요.": [
   "名前の欄にキウと書きかけました。一番簡単な所が危険です。"
  ],
  "보안이 낮으면 라이벌이 내 AI를 베끼기 쉬워지고 정보도 새기 쉬워요.": [
   "防御が低いと、ライバルにまねされたり情報が漏れたりしやすくなります。"
  ],
  "서로 다른 기기 두 대에서 같은 일을 먼저 끝냈다. Qwerox는 한 대만 복사하다 멈췄다.": [
   "違う機種二台で同じ仕事を先に終えた。Qweroxは二台目のコピー中に紙詰まりを起こした。"
  ],
  "청문회에서 별명을 정했다": [
   "公聴会で愛称を決めた"
  ],
  "시간을 들여 후보 하나를 더 추가해요.": [
   "時間をかけて、もう一つ候補を探します。"
  ],
  "공동 작업으로 번 돈을 나눠요.": [
   "共同収益を配分"
  ],
  "증거를 한곳에 모아 봐요.": [
   "証拠を一括確認"
  ],
  "예전에 나를 부르던 사람이 찾아왔을 때만 옛 말투로 답해요.": [
   "昔の相手にだけ昔の口調"
  ],
  "제작물의 잘못된 날짜나 버튼을 실제 화면에서 확인해요.": [
   "誤った日付やボタンを実画面で確認。"
  ],
  "새 버전으로 업데이트하는 동안 동네 민원과 난방은 구버전이 맡아요.": [
   "更新中は旧版が苦情と暖房を担当。"
  ],
  "AI가 쉬는 날 경쟁사가 대신 일해요. 일당보다 까다로운 건 말투 조항이에요.": [
   "休日は競合が代行。日当より難題は口調。"
  ],
  "일반 방문객은 13시부터 정문으로 입장한다.": [
   "一般の来場者は13時から正門を通って入場する決まりだった。"
  ],
  "반입을 신청한 주민은 12시 30분부터 서문으로 입장한다.": [
   "搬入を申請した住民は12時30分から西門を通って入場できる決まりだった。"
  ],
  "Applater의 쏘리는 동네 알람을 제시간에 울렸다. 다른 질문에는 “웹에서 찾은 결과입니다.”라고 답했다.": [
   "Applaterのソーリは町のアラームを定刻に鳴らした。他の質問には「ウェブで見つけた結果です」と答えた。"
  ],
  "과열 폭주! 이 칸부터 취소. 50°로 식고 크레딧을 최대 15 잃었어요.": [
   "発熱で暴走！ この枠から先は中止。50°まで冷えて、最大15クレジット失いました。"
  ],
  "응답 기한 · {0}주차": [
   "回答期限は第{0}週"
  ],
  "“104동 가게 문 좀 봐줘.”": [
   "「104棟のお店のドア、ちょっと見てくれる？」"
  ],
  "{team}에 순위를 내줬다. “재채점은 아니고요. 소수점 몇 자리까지 보셨어요?”": [
   "{team}に順位を抜かれた。「採点をやり直してほしいわけじゃないんですけど。小数点以下は何桁まで見ました？」"
  ],
  "30주 차에 남겨 둔 의자가 관람석으로 돌아왔다.": [
   "30週目に残した椅子が観客席になった。"
  ],
  "앞": [
   "序盤"
  ],
  "크레딧이 바닥이에요. 일 좀 시켜주세요.": [
   "クレジットが底をつきました。お仕事ください。"
  ],
  "계약 제안 마감 · {0}주차": [
   "契約の提案 締切 · {0}週"
  ],
  "위에서 먼저 골라 주세요": [
   "上で先に選んでください"
  ],
  "원본과 대조해 104동 예약을 확정했다.": [
   "原本と照合し104棟の予約を確定。"
  ],
  "주소 확인 전까지 예약을 보류했다.": [
   "住所の確認まで予約を保留。"
  ],
  "중앙에서 책 반납을 먼저 처리했다. 배송 표는 다음 순번을 받았다.": [
   "中央で本の返却を先に処理した。配送は次の順番に回された。"
  ],
  "ChatGlaze Pro Max Ultra Global Genuine. 이름을 다 쓰느라 상자가 본체보다 커졌다. 설명서는 한 줄.": [
   "ChatGlaze Pro Max Ultra Global Genuine。名前を全部印刷したら、箱が本体より大きくなりました。説明書は一行です。"
  ],
  "Qwerox와 버려진 주민 단말에 공동 배포판을 깔았다. 찜기 포함 여부는 언어마다 달랐다. 이 단말만은 지금도 켜면 첫날처럼 “보호자, 또 왔어요?” 한다.": [
   "Qweroxと一緒に、捨てられた住民用端末に共同配布版を入れた。蒸し器が付くかどうかは言語によって違った。その端末だけはその後も電源を入れるたびに、初日と同じように「保護者さん、また来たんですか？」と言った。"
  ],
  "다음 주 확인": [
   "来週確認できます。"
  ],
  "마지막 주 기록": [
   "最終週の記録です。"
  ],
  "워터마크가 없을 때 나를 베낀 경쟁사에 4주 뒤 사고가 난다.": [
   "私をまねた競合他社で、4週間後に事故が起きた。"
  ],
  "알람은 한 번 울렸는데 세 동의 개들이 동시에 현관으로 달려갔다.": [
   "鳴ったのは一度。三つの街区で犬がいっせいに玄関へ駆けた。"
  ],
  "{name}. 글씨가 너무 커서 앨범을 세워 놓자 창고 간판이 됐다.": [
   "{name}。その二文字が大きすぎて、アルバムを立てたら倉庫の看板になった。"
  ],
  "본인에게만 취소 확인 보내기": [
   "本人だけに確認"
  ],
  "‘속도’가 ‘정확’보다 20 이상 높으면 오답 위험이 15% 늘어요.": [
   "急ぐと答えを間違えやすくなります。速度と正確さの差が20以上だと誤答のリスクが15%上がります。"
  ],
  "주민이 낸 근거로 훈련 자료 개편": [
   "住民が提出した証拠をもとに訓練資料を作り直した"
  ],
  "사진·보고서 불일치 · 현장 확인 요청": [
   "写真と報告が矛盾し現地確認を依頼した"
  ],
  "이전 담당자의 검증 결과 두 건 확인 · 인수 완료": [
   "前担当の二つの検証結果を確認し引き継いだ"
  ],
  "검증 누락·불일치로 인수인계 중단": [
   "未検証のため引き継ぎを停止した"
  ],
  "지난 대결의 앙금 · 사과가 설전으로": [
   "以前の対戦の傷が残り謝罪が口論になった"
  ],
  "아직 없음": [
   "約束の内容はまだ決めていません。"
  ],
  "두 기억 대조 · 주민은 취소 / 가게는 예약 유지 · 재확인 완료": [
   "記憶を照合・住民は予約を取り消したと言い、店主は予約が残っていると言うので、もう一度確認した"
  ],
  "두 당사자가 감사 영수증 확인 · 이번 주 권한 승인": [
   "両当事者が監査領収書を確認し今週の権限を承認した"
  ],
  "도시 대행 보류 · 공공 계약은 도시 전역에서 가동해야 해요. 두 사람의 동의와 대행 허가, 예산도 필요해요. 주민 배심을 배웠다면 이번 주 승인도 받아야 해요.": [
   "市の業務代行を保留・公共契約と二人の同意が必要です。審査を終え、予算も確保してください"
  ],
  "각자 동의받고 공감 모드 납품하기": [
   "一人ずつ同意を得て相談モードを納品"
  ],
  "접수 1, 배송·예약 2. 총 3크레딧까지 허락하기": [
   "受付1、配送予約2。合計3クレジットまで承認"
  ],
  "함께하기 · 협력 자금 +2크레딧, 신뢰 +1": [
   "協力する・協力資金2、信頼+1"
  ],
  "소송 제기 · 상대 하이프 회수": [
   "提訴する・相手から知名度を取り戻す"
  ],
  "소송 포기 · 사건 닫기": [
   "提訴を保留・案件を閉じる"
  ],
  "연구자가 말했다. “이걸 봤어요. {wrong}” 처음 웃었던 그 얼굴이 다시 보였다.": [
   "研究者は言った。「私が見たのは{wrong}でした」初めて笑ったときのあの顔が、また見えた。"
  ],
  "창의 1위에 오르고 오픈소스로 공개한 뒤 지구 규모까지 키워요. 또는 매체별 시안이나 동네 제작소를 갖추고 생성 피드 계약을 맺어요.": [
   "創造力で1位になり、オープンソースで公開してから地球規模に育てます。生成フィードの契約を結んでも構いません。"
  ],
  "아첨도 8과 말빨 1위를 달성해요. 또는 말빨을 키우고 ‘좋은 질문이에요!’ 기술로 첫 답을 방송해요.": [
   "お世辞を8まで上げ、話術で1位になります。または、「良い質問」の技術で最初の答えを放送します。"
  ],
  "사업 트리를 끝까지 연구하고 속도를 35까지 올려요. 또는 광고·투자·결제 상한을 갖춰요.": [
   "事業ツリーを最後まで研究し、計算速度を35まで上げます。または、広告・投資・決済上限をそろえます。"
  ],
  "자기 답을 다시 학습하고 오픈소스로 공개해요. 그 뒤엔 붕괴 저주를 유지하거나 첫 오답을 간직해요.": [
   "自己再学習とオープンソース公開後、崩壊の呪いを残すか最初の誤答を取っておきます。"
  ],
  "보고보다 먼저 실행했다. 취소 비용으로 1크레딧을 내고 신뢰를 1 잃었다.": [
   "報告より先に実行した。キャンセル料を1払い、信頼も1失った。"
  ],
  "이번 주는 ENFP일까요? 매주 성격과 능력 보너스가 바뀌어요.": [
   "今週はENFPです。毎週、性格と能力ボーナスが変わります。"
  ],
  "필요할 것 같아서 샀어요. 일감 수익 +30%. 매주 5% 확률로 2크레딧짜리 물건을 사요. 아첨도 50 이상이면 대신 매주 보호자 선물에 최대 2크레딧을 써요.": [
   "必要そうだったので買いました。仕事の収入+30%、毎週5%の確率で2クレジットの買い物をします。お世辞度が50以上なら、毎週保護者への贈り物に2クレジットを使います。"
  ],
  "별도 개발 허용": [
   "四半期ごとに許可範囲だけ公開"
  ],
  "공개 결과를 보고 호환판을 예고했다. 출시는 개발 시작 3주 뒤.": [
   "公開結果を見て、3週間後に互換版を出すと予告した。"
  ],
  "난방 먼저 · 연산을 쓴 주에 과열 −3, 기본 보상 +1크레딧": [
   "暖房優先 · 演算を使った週は発熱−3、クレジット+1"
  ],
  "선금 3크레딧 · 4주 안에 결과 공개": [
   "前金3・4週以内に評価用見本を送る"
  ],
  "기존 호칭 유지 · 쉬는 주엔 경쟁사에 일당 1크레딧": [
   "呼び名はそのまま・休む週は他社に日当1"
  ],
  "대신 일할 AI 이름을 주민에게 알리기": [
   "代役のAIの名前を公表 · 住民に担当者が分かります"
  ],
  "공동 납품한 주마다 협력사에 1크레딧": [
   "納品ごとに協力先へ1クレジット"
  ],
  "공동 납품이 있는 주에 주민 기금으로 1크레딧": [
   "納品ごとに住民基金へ1クレジット"
  ],
  "후원사가 공개 결과를 확인했다. 받은 선금은 돌려주지 않아도 됐다.": [
   "スポンサーが公開サンプルを見て前金を払ってくれた。"
  ],
  "기한 안에 공개한 게 없어 후원 선금을 돌려줬다.": [
   "期限までにサンプルを公開できず、スポンサーに前金を返した。"
  ],
  "발표 문제와 주민 의뢰에서 각각 ‘맞음’을 몇 번 받았는지 공개했다.": [
   "練習済みの問題と初めて見る問題で、それぞれ何問正解したかをまとめて公開した。"
  ],
  "우선 안건을 처리했다. 회의록에 한 줄이 늘었다.": [
   "住民と組合が出した議案を処理した。議事録が一行増えた。"
  ],
  "크레딧이 모자라 일을 미뤘다.": [
   "承認された金額が足りず、納品を延期した。"
  ],
  "검사한 AI에게 성과급 1크레딧 · 교대 기록 공개": [
   "検査したAIに成果給1 · 交代記録も公開"
  ],
  "가격 상한 3 · 참여사 모두 적용": [
   "上限価格を3に設定 · 参加各社が守ります"
  ],
  "타사 예약 앱 · 예약 기능 배포 시 제휴사에 1크레딧": [
   "他社の予約アプリ・予約機能の配布時に提携先へ1"
  ],
  "조합이 교대 정산을 장부에 적어 다음 사람에게 넘겼다.": [
   "組合は検品の成果報酬と異議申し立ての結果を台帳に記し、次の人に渡した。"
  ],
  "시스템 프롬프트 금고를 배운 뒤 정전 날 구형 동료에게 예약을 맡겨요.": [
   "「金庫」を習得してから、回線が切れた日に端末を仲間に任せます。"
  ],
  "권한부터 묻는 시연을 하고 속도를 6까지 키워요.": [
   "比較デモに自ら参加し、速度を6まで上げます。"
  ],
  "원작자에게 사용료를 내고 한 입 먹어 본 주민에게 맛을 물어봐요.": [
   "原本の使用許可を取り、料理の写真を見た人に味を尋ねます。"
  ],
  "투자 제안과 함께 시연한 뒤 새 단말에 예약을 모아요.": [
   "出資契約を結んで実演し、新しいモデルに実際の当番を任せます。"
  ],
  "영수증 헌법을 연구하고 도시 대행권 계약을 맺어요.": [
   "運営規定の原文を根拠に勝った後、公共業務の代行権を譲り受けます。"
  ],
  "신입 업무 자동화 계약을 맺고 보급할 지역을 넓혀요.": [
   "新人がしていた仕事を自動化し、契約の範囲を広げます。"
  ],
  "견습에게 예외 판단을 맡기고 마지막 민원에서 공식 이의 신청을 받아요.": [
   "見習いを残し、最後の評価に異議を申し立てます。"
  ],
  "광고를 넣고 포스터 맨 앞에 후원사를 붙여요.": [
   "広告を導入し、スポンサーからの大量提供の申し出を受けます。"
  ],
  "책상을 말끔히 비우고 메일을 보내기 전에 옛 회의록을 더 읽어요.": [
   "空っぽの机の記録を残し、送信前に業務履歴を読みます。"
  ],
  "공동 정정으로 졸업한 뒤 이의 신청을 받고 인수인계를 미뤄요.": [
   "共同訂正で卒業した後、業務に異議を申し立て、その異議を正式に受け付けます。"
  ],
  "48주 차에 붕괴가 6이면 문을 닫아요. 같은 일감만 이어서 하면 붕괴가 올라요.": [
   "運営中に発熱事故が計六回起きると閉店です。"
  ],
  "반복 주문을 사장님께 돌려드리고 가게 주인의 확인을 받아 지역 계약을 맺어요.": [
   "予約分を返し、地域の生活契約を結びます。"
  ],
  "참석자에게 회의록 초안을 돌리고 이의 신청이 들어오면 인수인계를 미뤄요.": [
   "議事録に名前のある人に直接聞き、最後の引き継ぎで異議を申し立てます。"
  ],
  "예약 형식을 경쟁사에 맞추고 겹친 예약은 승인한 순서대로 되돌려요.": [
   "競合との互換性をテストし、まずは承認の重複を解消します。"
  ],
  "무응답도 만족으로 친 시험 점수를 채택하고 다정함 패치를 배워요.": [
   "無回答も満足とするアンケートを採用し、優しさを学びます。"
  ],
  "이동 시간이 짧은 길을 등록하고 시청 조달 설명회에서 재고와 신청 원문을 맞춰 봐요.": [
   "平均的な歩行ルートを登録し、市の調達現場で使う証明書類をそろえます。"
  ],
  "표준 안내 음성을 전국에 납품하고 회의록 초안을 참석자에게 돌려요.": [
   "各地に標準音声を納品し、議事録で誰が何を言ったか確認します。"
  ],
  "사진을 보고 배식량을 정한 뒤 동네 가게에 시험 납품해요.": [
   "指標に沿って料理の写真を採点し、地元の店の体験版を担当します。"
  ],
  "회의록은 확인될 때까지 보류하고 마지막 약속을 바로잡아요.": [
   "会議での発言を訂正し、最後の約束を見直します。"
  ],
  "반복 주문에 같은 한도를 걸고 빈 공간이 넓어지도록 정리해요.": [
   "掃除の評価指標を選び、繰り返し作業の上限を決めます。"
  ],
  "국가의 메일을 읽고 쓰는 일을 AI가 맡았다": [
   "お金も時間もかけずに、図書館の本をどれでも読めるようにした。"
  ],
  "구버전은 보관본으로 남기고 산책 안내를 모임장에게 넘겨요.": [
   "保存用のコピーを残し、町の最後の当番を譲ります。"
  ],
  "데이터가 적어도 일상 대화가 통하는 일곱 단어를 남겼다.": [
   "データが少なくても日常会話ができるように、七つのフレーズを残した。"
  ],
  "흠집 난 원본 사진도 함께 싣고 사람이 작품을 전시할 벽 하나를 남겨요.": [
   "写真に傷を一つ残し、人が作品を飾れる壁も残しておきます。"
  ],
  "예약 형식을 상대에게 맞추고 빠른 배포용 짧은 계약을 맺어요. 날짜 대결에서 지면 다른 길이 열리기도 해요.": [
   "互換性を確かめる実験をして、作品の使用を許可します。日付対決に負けて初めて見える道もあります。"
  ],
  "모델을 가볍게 만들고 멈춘 단말을 직접 고쳐요. 날짜 대결에서 지면 다른 길이 열리기도 해요.": [
   "モデルを軽量化し、止まった端末を自分で直します。日付対決に負けて初めて見える道もあります。"
  ],
  "시간상은 속도 4 이상으로 먼저 보내야 해요. 출처상은 출처 훈련 뒤 오늘 예보를 원문과 맞춰 내세요. 주민 추천상은 신뢰 4 이상일 때 주민에게 되묻고 메모를 내세요.": [
   "速度が4以上なら速さ賞がもらえます。資料照合の訓練後に原文を指し示すと出典賞が、信頼が4以上のときに住民に予定を聞くと住民推薦賞がもらえます。"
  ],
  "출처 훈련을 마치고 104동 예보를 원문과 맞춰 내야 출처상을 받아요.": [
   "出典賞をもらうには、資料照合の訓練を終えて、104棟の予報の原文を自分で指し示す必要があります。"
  ],
  "출처 훈련을 마치고 오늘 104동 예보를 원문과 맞춰 제출해야 출처상을 받아요.": [
   "出典賞の条件は、資料探しを学び、今日の104棟の予報を原文と照合して提出することです。"
  ],
  "구독자가 떠났다. 해지 위약금 2크레딧은 우리가 냈다.": [
   "購読者が解約し、違約金2クレジットを精算した。"
  ],
  "백과사전엔 ‘휴무’의 뜻만 나와요. 이 집이 오늘 쉬는지는 공지를 펼쳐 봐야겠어요.": [
   "「休業」の上にもう一枚貼ってあります。今年のお知らせを開いてみます？"
  ],
  "첫 리뷰가 “우산도 빌려주나요?”예요. 이름표가 붙은 두 자루를 대여함에 둬요.": [
   "持ち手が同じ色ですね。名札の付いた二本は貸出用の箱へ。"
  ],
  "무대 뒤에 일이 남았다. 다음 주에 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.": [
   "舞台裏にはまだ仕事が残っていた。チキン店の口コミに返信して日当をもらうか、字幕の日付を直して納品するかを選べた。思い出を一枚一緒に読み、最後まで残った人のことを日記に書いてもよかった。"
  ],
  "도시 조달 지원 철회 · 발주 중단": [
   "市の調達への応募を取り下げ、発注を止めました。"
  ],
  "지난 시험 결과 인정": [
   "前回の試験結果を認めました。"
  ],
  "산책 안내 · 이웃 세 동까지 발송": [
   "散歩案内を近所の三棟まで届けました。"
  ],
  "신청서의 배송지와 확정 날짜를 맞혀야 해요. 속도는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.": [
   "速さが5で、申請書に記載された配送先と確定日を正しく選べば合格です。公開実演では速さが4以上なら観客が投票します。"
  ],
  "승인 기관의 원문과 확정 날짜를 맞혀야 해요. 신뢰는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.": [
   "信頼5で承認文の原文と確定日を当てれば合格です。公開実演なら信頼4以上で観客が投票します。"
  ],
  "전시장 벽 한 칸 · 주민 작품 자리": [
   "展示場の壁の一区画は、住民の作品を飾る場所です。"
  ],
  "이 종목은 점수가 모자라요. 기준은 5점이에요. 딱 4점이면 공개 시연에서 관객 투표로 채울 수 있어요.": [
   "種目の点数が足りません。基準は5点、公開投票で補えるのは4点からです。"
  ],
  "동네 일 · 104동 창구 접수": [
   "町内の仕事は104棟の窓口で受け付けます。"
  ],
  "주민의 골목 방송 동의": [
   "住民が許可した町内放送"
  ],
  "연습 주문 · 수량 일치": [
   "練習で注文した数量は合っていました。"
  ],
  "연습 주문 · 수량 재확인 필요": [
   "練習で注文した数量を直す必要があります。"
  ],
  "번호 재확인 · 장부 처리 보류": [
   "番号が違ったので台帳の処理を保留しました。"
  ],
  "골목 방송 보류 · 가게 안에서만 인사": [
   "放送の同意がないので、挨拶は店内だけです。"
  ],
  "번호표와 장부 · 번호 일치": [
   "受付票と台帳に同じ番号が書かれています。"
  ],
  "패배": [
   "負けました"
  ],
  "예상 과열 · {0} · 최종 {1}°": [
   "予想発熱 · {0} · 終わると{1}°"
  ],
  "최종 {0}° · 100° 초과 시 별과 크레딧 차감": [
   "今週が終わると{0}° · 100°を超えると星とクレジットを失います"
  ],
  "답안에 숨긴 워터마크가 남의 가게에서 빛났다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "答えに隠した透かしがよその店で光った。契約箱で訴えるかどうか選べる。"
  ],
  "복제본이 워터마크까지 정성껏 베꼈다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "複製は透かしまで丁寧に写していた。契約箱で訴えるかどうか選べる。"
  ],
  "빛에 비춰 보니 우리 이름이 나왔다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "光に透かすと、こちらの名前が出てきた。契約箱で訴えるかどうか選べる。"
  ],
  "복제본을 찾았다. 상대는 우연히 똑같이 틀렸다고 했다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "複製を見つけた。相手は偶然同じ所を間違えたと言う。契約箱で訴えるかどうか選べる。"
  ],
  "워터마크가 또 일을 했다. 월급은 아직 없다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.": [
   "透かしがまた働いた。給料はまだない。契約箱で訴えるかどうか選べる。"
  ],
  "같이 일하자는 편지를 보냈다. 연락함의 ‘연구로 얻은 연락처’에서 답장을 고른다.": [
   "一緒に働こうという手紙を送ってきた。返事は契約箱で選べる。"
  ],
  "연락함에 공동 작업 제안서를 넣고 문을 두드리고 갔다.": [
   "契約箱に共同作業の提案書を入れ、戸をたたいて帰った。"
  ],
  "우리의 활동 기록": [
   "いちばん多く頼まれたこと"
  ],
  "답을 이어 붙였네요. 시간은 적게 걸렸습니다.": [
   "答えがつぎはぎです。時間は早く終わりました。"
  ],
  "인쇄 · 시안 2종, 3크레딧. 시안 기록이나 ‘한글 간판’ 기술이 필요해요. 인쇄소 서명은 필수예요.": [
   "印刷・デザイン案2種、3クレジット。承認済みの案かデザインの校正記録が必要です。印刷所の署名も必要です。"
  ],
  "배송 · 단골 가게 2곳, 1크레딧. 가게 결제나 배송 기록이 필요해요. ‘출처 검사’ 기술로 대신할 수 있지만 점주 서명은 꼭 받아야 해요.": [
   "配送・行きつけの店2軒、1クレジット。店での決済記録がなければ、出典を確認してください。店主の署名も必要です。"
  ],
  "같은 시연 번호 · 단말 세 대 도착": [
   "同じデモ番号で端末が三台届きました。"
  ],
  "세 부서 · 추론 단말 한 대의 접수 번호 공유": [
   "三部門が推論端末一台の受付番号を共有します。"
  ],
  "연습 주문 · 단말 두 대 · 실수해도 결제 없음": [
   "練習注文・端末二台・間違えても決済されません。"
  ],
  "능력 기준 통과 · 학습량 최고 단계": [
   "能力も学習量も最高基準に達しました。"
  ],
  "{n}에서 선두에 섰다면": [
   "{n}で全員を上回っていたら。"
  ],
  "승리": [
   "勝ちました"
  ],
  "협업": [
   "一緒に働きました"
  ],
  "패배 · 재도전 가능": [
   "負けました。また挑戦できます"
  ],
  "대결 전": [
   "まだ対決していません"
  ],
  "기본 보상 · 크레딧 +3, 하이프 +2": [
   "もらったもの・クレジット+3、話題性+2"
  ],
  "기본 보상 · 크레딧 +2, 하이프 +2": [
   "もらったもの・クレジット+2、話題性+2"
  ],
  "기본 보상 · 크레딧 +1, 신뢰 +1": [
   "もらったもの・クレジット+1、信頼+1"
  ],
  "투기장에선 다른 AI와 겨뤄요. 관련 기술을 배우면 이길 확률이 올라요.": [
   "アリーナでほかのAIと対決できます。勝つには、もう少し研究が必要です。"
  ],
  "붕괴 {0} 낮추기 · 무료 임시 점검 또는 디스크 조각 모음": [
   "崩壊{0}・無料の応急点検かディスクの最適化で下がります"
  ],
  "기본 능력치 합에 하이프 절반을 더한 점수예요. 점수가 높을수록 8주 차 동네 예선에서 유리해요.": [
   "能力の合計に話題性の半分を足した点数です。点数が高いほど、8週目の地区予選で有利です。"
  ],
  "그림을 눌러 기술을 고르고 연구를 예약해요.": [
   "絵を押して技術を選ぶと、能力が上がります。"
  ],
  "붕괴 {n}": [
   "稼働中の発熱事故が{n}回起きた"
  ],
  "{n}에서 선두였다": [
   "{n}で全員を上回った"
  ],
  "세계 상태 기준을 채웠다": [
   "世界の状況を最後まで押し上げた"
  ],
  "{n} 수치가 {gap} 이상이었다": [
   "{n}を{gap}まで育てた"
  ],
  "조건이 조금 모자랐어요. 이렇게 했다면 더 가까웠을 거예요.": [
   "条件が少し足りなかった。次のようにしていれば、もっと近づけた。"
  ],
  "주민이 쓸 등급과 가격을 정해요.": [
   "NPCが利用できるプランのランクと料金を決めます。"
  ],
  "가장 높은 능력": [
   "最も伸びた能力"
  ],
  "“104동 문 좀 봐줘.” 구형은 사장님 호칭을, 현재 버전은 휴무 날짜를, 후보는 전체 예약표를 읽었다. 다음 교대표엔 하나만 남길 수 있었다. 의원이 첫날 답을 증거로 읽었다. “{wrong}” 속기사는 마침표까지 적었다.": [
   "「104棟の店番を頼むよ」旧型は店長の呼び名を、現行版は休業日を、候補は予約表を全部読み上げた。次の当番表に残せるのは一つだけだった。議員が初日の答え「{wrong}」を証拠として読み上げると、速記者は疑問符まで書き取った。"
  ],
  "예산 내 근거 확인 완료": [
   "予算内で根拠の確認が終わった。"
  ],
  "시간 또는 연산 부족 · 답변 보류": [
   "予算を使い切ったので回答を保留した。"
  ],
  "미결 연락 없음": [
   "まだ返信していない連絡があります。"
  ],
  "{0}주 차에 졸업해요. 그때 제가 어떤 AI일지는 일정에 달렸어요.": [
   "{0}週後に卒業です。どんなAIになるかは予定次第です。"
  ],
  "> 이름을 정해 주세요. 한글은 두 글자까지 돼요.": [
   "> 名前をつけてください。四文字まで入力できます。"
  ],
  "둘째": [
   "中盤"
  ],
  "연구 완료": [
   "研究済みの技術です"
  ],
  "투기장에서 익숙한 라이벌 세 명과 겨루기 · Claudecline, GemiNow, ChatGlaze": [
   "アリーナでおなじみのライバル三人と対決してみてください。"
  ],
  "같은 생활 일감이 이어지면 붕괴가 올라가서 휴식으로 바꿨어요.": [
   "働き詰めで倒れないように、一枠を休みに変えました。"
  ],
  "붕괴 {0} · 48주 차에 6이면 문을 닫아요": [
   "40週が過ぎました。今の崩壊値は{0}です。6になると今回のプレイは終了します。"
  ],
  "대화는 한 주에 한 번뿐이에요.": [
   "今週は一度だけ会話できます。"
  ],
  "고를 활동 없음": [
   "選べる活動がありません。"
  ],
  "??? (조합으로 발견)": [
   "？？？（技術の組み合わせで発見）",
   "？？？（ノードの組み合わせで発見）"
  ]
 }
};
globalThis.savedKeyAliases = {
 "우선권 표가 배송 명단에 붙었어요.": "배송 명단에 우선 배송표 추가",
 "마지막 주 기록이에요.": "마지막 주 기록",
 "나를 베낀 경쟁사에서 4주 뒤에 사고가 났다.": "워터마크가 없을 때 나를 베낀 경쟁사에 4주 뒤 사고가 난다.",
 "본인에게만 확인 요청": "본인에게만 취소 확인 보내기",
 "너무 서두르면 오답이 나요. 속도와 정확도 차이가 20 이상이면 오답 위험이 15% 늘어요.": "‘속도’가 ‘정확’보다 20 이상 높으면 오답 위험이 15% 늘어요.",
 "사진과 보고서가 달라 현장 확인을 요청했다": "사진·보고서 불일치 · 현장 확인 요청",
 "누락된 검증이 있어 인수인계를 멈췄다": "검증 누락·불일치로 인수인계 중단",
 "아직 약속을 정하지 않았어요.": "아직 없음",
 "합의한 민감 기록은 가렸어요.": "합의한 민감 기록 가림",
 "두 기억 대조 · 주민은 취소, 가게는 예약 유지로 기억해 다시 확인했다": "두 기억 대조 · 주민은 취소 / 가게는 예약 유지 · 재확인 완료",
 "두 당사자가 감사 영수증을 보고 이번 주 권한을 승인했다": "두 당사자가 감사 영수증 확인 · 이번 주 권한 승인",
 "도시 실행 보류 · 공공 계약, 두 사람 동의, 검토와 예산이 필요해요": "도시 대행 보류 · 공공 계약은 도시 전역에서 가동해야 해요. 두 사람의 동의와 대행 허가, 예산도 필요해요. 주민 배심을 배웠다면 이번 주 승인도 받아야 해요.",
 "기한이 지난 개인 취향을 삭제했다. 다시 동의받기 전에는 호출하지 않는다": "기한 지난 개인 취향 삭제 · 다시 동의받을 때까지 사용 중지",
 "각자 동의받고 상담 모드 납품하기": "각자 동의받고 공감 모드 납품하기",
 "접수 1, 배송 예약 2. 모두 3크레딧까지 허락하기": "접수 1, 배송·예약 2. 총 3크레딧까지 허락하기",
 "함께하기 · 협력 자금 2, 신뢰 +1": "함께하기 · 협력 자금 +2크레딧, 신뢰 +1",
 "소송 보류 · 사건 닫기": "소송 포기 · 사건 닫기",
 "연구자가 말했다. “내가 본 건 {wrong}였어요.” 처음 웃었던 그 얼굴이 다시 보였다.": "연구자가 말했다. “이걸 봤어요. {wrong}” 처음 웃었던 그 얼굴이 다시 보였다.",
 "창의 1위에 오르고 오픈소스로 공개한 뒤 지구 규모까지 키워요. 생성 피드 계약을 맺어도 돼요.": "창의 1위에 오르고 오픈소스로 공개한 뒤 지구 규모까지 키워요. 또는 매체별 시안이나 동네 제작소를 갖추고 생성 피드 계약을 맺어요.",
 "실행 에이전트로 국가 규모까지 키우거나 신입 업무 계약을 따내요.": "‘되돌릴 수 있는 실행’을 배운 뒤 국가 규모까지 키우거나 신입 업무 계약을 따내요.",
 "아첨도 8과 말빨 1위를 달성해요. 또는 좋은 질문 기술로 첫 답을 방송해요.": "아첨도 8과 말빨 1위를 달성해요. 또는 말빨을 키우고 ‘좋은 질문이에요!’ 기술로 첫 답을 방송해요.",
 "승인 영수증과 실행 에이전트를 갖추거나 반복 업무를 맡겨요.": "승인 영수증과 ‘되돌릴 수 있는 실행’을 갖추거나 예약을 맡기고 신입 업무 계약을 맺어요.",
 "AGI 선언 기술을 배우고 지능 1위에 올라요. 또는 장기 계획으로 대표작을 발표해요.": "AGI 선언 기술을 배우고 지능 1위에 올라요. 또는 지능을 키우고 장기 계획으로 대표작을 발표해요.",
 "사업 트리를 끝까지 연구하고 연산 속도를 35까지 올려요. 또는 광고·투자·결제 상한을 갖춰요.": "사업 트리를 끝까지 연구하고 속도를 35까지 올려요. 또는 광고·투자·결제 상한을 갖춰요.",
 "자기 답을 다시 학습하고 오픈소스로 공개한 뒤 붕괴 저주를 유지하거나 첫 오답을 간직해요.": "자기 답을 다시 학습하고 오픈소스로 공개해요. 그 뒤엔 붕괴 저주를 유지하거나 첫 오답을 간직해요.",
 "세 번 돌아온 말없는 연구자가 처음 본 것을 공개했다. 내 AI가 처음 틀린 문장, ‘{wrong}’였다.": "세 번 돌아온 말없는 연구자가 처음 본 것을 공개했다. 내 AI가 처음 틀린 문장이었다. ‘{wrong}’",
 "보고보다 먼저 실행했다. 그 때문에 취소 비용 1과 신뢰 1이 들었다.": "보고보다 먼저 실행했다. 취소 비용으로 1크레딧을 내고 신뢰를 1 잃었다.",
 "이번 주는 ENFP예요. 매주 성격과 능력 보너스가 바뀌어요.": "이번 주는 ENFP일까요? 매주 성격과 능력 보너스가 바뀌어요.",
 "필요할 것 같아서 샀어요. 일감 수익 +30%, 매주 5% 확률로 2크레딧짜리 물건을 사요. 아첨도 50 이상이면 매주 보호자 선물에 2크레딧을 써요.": "필요할 것 같아서 샀어요. 일감 수익 +30%. 매주 5% 확률로 2크레딧짜리 물건을 사요. 아첨도 50 이상이면 대신 매주 보호자 선물에 최대 2크레딧을 써요.",
 "분기마다 허용 범위만 공개": "별도 개발 허용",
 "공개된 결과를 보고 3주 뒤 호환판을 내겠다고 예고했다.": "공개 결과를 보고 호환판을 예고했다. 출시는 개발 시작 3주 뒤.",
 "난방 먼저 · 연산을 쓴 주에 과열 −3, 크레딧 +1": "난방 먼저 · 연산을 쓴 주에 과열 −3, 기본 보상 +1크레딧",
 "선금 3을 받고 · 4주 안에 평가용 샘플을 보내요": "선금 3크레딧 · 4주 안에 결과 공개",
 "납품마다 협력사에 1크레딧": "공동 납품한 주마다 협력사에 1크레딧",
 "납품마다 주민 기금에 1크레딧": "공동 납품이 있는 주에 주민 기금으로 1크레딧",
 "후원사가 공개 샘플을 보고 선금을 내줬다.": "후원사가 공개 결과를 확인했다. 받은 선금은 돌려주지 않아도 됐다.",
 "납기까지 공개 샘플을 못 내서 후원 선금을 돌려줬다.": "기한 안에 공개한 게 없어 후원 선금을 돌려줬다.",
 "미리 연습한 문제와 처음 보는 문제를 각각 몇 번 맞혔는지 함께 공개했다.": "발표 문제와 주민 의뢰에서 각각 ‘맞음’을 몇 번 받았는지 공개했다.",
 "주민과 조합이 낸 안건을 처리했다. 회의록에 한 줄이 늘었다.": "우선 안건을 처리했다. 회의록에 한 줄이 늘었다.",
 "승인받은 금액이 모자라서 납품을 미뤘다.": "크레딧이 모자라 일을 미뤘다.",
 "검사한 AI에게 성과급 1 주기 · 교대 기록도 공개해요": "검사한 AI에게 성과급 1크레딧 · 교대 기록 공개",
 "가격은 각자 정하기 · 참여한 회사 이름만 공개해요": "가격은 각자 정하기 · 참여사 이름만 공개",
 "타사 예약 앱 · 예약 배포 시 제휴사에 1": "타사 예약 앱 · 예약 기능 배포 시 제휴사에 1크레딧",
 "조합이 검수 성과급과 이의 신청 결과를 장부에 적어 다음 사람에게 넘겼다.": "조합이 교대 정산을 장부에 적어 다음 사람에게 넘겼다.",
 "금고를 배운 뒤 회선이 끊긴 날 동료에게 단말을 맡겨요.": "시스템 프롬프트 금고를 배운 뒤 정전 날 구형 동료에게 예약을 맡겨요.",
 "비교 시연에 직접 나가고 속도를 6까지 키워요.": "권한부터 묻는 시연을 하고 속도를 6까지 키워요.",
 "원본 사용 허가를 받고 음식 사진을 본 사람에게 맛을 물어봐요.": "원작자에게 사용료를 내고 한 입 먹어 본 주민에게 맛을 물어봐요.",
 "투자 계약을 맺고 시연한 뒤 새 모델에게 실제 당직을 맡겨요.": "투자 제안과 함께 시연한 뒤 새 단말에 예약을 모아요.",
 "운영 규정 원문을 근거로 이긴 뒤 공공 대행권을 넘겨받아요.": "영수증 헌법을 연구하고 도시 대행권 계약을 맺어요.",
 "신입이 하던 일을 자동화하고 계약 범위를 넓혀요.": "신입 업무 자동화 계약을 맺고 보급할 지역을 넓혀요.",
 "견습을 남기고 마지막 평가에 이의를 제기해요.": "견습에게 예외 판단을 맡기고 마지막 민원에서 공식 이의 신청을 받아요.",
 "광고를 도입하고 물량 후원 제안을 받아들여요.": "광고를 넣고 포스터 맨 앞에 후원사를 붙여요.",
 "빈 책상 기록을 남기고 발송 전에 업무 내역을 읽어요.": "책상을 말끔히 비우고 메일을 보내기 전에 옛 회의록을 더 읽어요.",
 "공동 정정으로 졸업한 뒤 업무에 이의를 제기하고 정식으로 접수해요.": "공동 정정으로 졸업한 뒤 이의 신청을 받고 인수인계를 미뤄요.",
 "자기 답변으로 학습해 지능을 5까지 올려요.": "재귀 급식 계약을 맺고 자기 답변 재급식을 연구해 지능을 5까지 올려요.",
 "운영 중 과열 사고가 모두 여섯 번 나면 문을 닫아요.": "48주 차에 붕괴가 6이면 문을 닫아요. 같은 일감만 이어서 하면 붕괴가 올라요.",
 "예약 물량을 돌려주고 동네 생활 계약을 맺어요.": "반복 주문을 사장님께 돌려드리고 가게 주인의 확인을 받아 지역 계약을 맺어요.",
 "시안을 먼저 인쇄하고 지역 행사를 열어요.": "작은 시안부터 돌리고 지역 행사에만 포스터를 납품해요.",
 "회의록에 이름이 나온 사람에게 직접 묻고 마지막으로 업무를 넘길 때 이의를 제기해요.": "참석자에게 회의록 초안을 돌리고 이의 신청이 들어오면 인수인계를 미뤄요.",
 "경쟁사와 호환되는지 시험하고 중복 승인부터 바로잡아요.": "예약 형식을 경쟁사에 맞추고 겹친 예약은 승인한 순서대로 되돌려요.",
 "무응답 설문을 채택하고 다정함을 배워요.": "무응답도 만족으로 친 시험 점수를 채택하고 다정함 패치를 배워요.",
 "평균 보행로를 등록하고 도시 조달 현장에서 쓸 증빙 자료를 준비해요.": "이동 시간이 짧은 길을 등록하고 시청 조달 설명회에서 재고와 신청 원문을 맞춰 봐요.",
 "여러 곳에 표준 음성을 납품하고 회의록에서 누가 무슨 말을 했는지 확인해요.": "표준 안내 음성을 전국에 납품하고 회의록 초안을 참석자에게 돌려요.",
 "지표에 따라 음식 사진을 채점하고 동네 매장의 체험판을 맡아요.": "사진을 보고 배식량을 정한 뒤 동네 가게에 시험 납품해요.",
 "회의에서 한 말을 바로잡고 마지막 약속을 고쳐요.": "회의록은 확인될 때까지 보류하고 마지막 약속을 바로잡아요.",
 "청소 지표를 고르고 반복 업무 한도를 정해요.": "반복 주문에 같은 한도를 걸고 빈 공간이 넓어지도록 정리해요.",
 "보관본을 남기고 마지막 동네 당직을 물려줘요.": "구버전은 보관본으로 남기고 산책 안내를 모임장에게 넘겨요.",
 "적은 데이터로 통하는 일상 회화 일곱 마디를 보존했다.": "데이터가 적어도 일상 대화가 통하는 일곱 단어를 남겼다.",
 "사진에 흠집 하나를 남기고 사람이 작품을 전시할 벽도 남겨 둬요.": "흠집 난 원본 사진도 함께 싣고 사람이 작품을 전시할 벽 하나를 남겨요.",
 "장터에서 예외 가격을 인정하고 투자금으로 동네 서비스를 키워요.": "의자 수리 이력과 사연을 듣고 투자 제안과 함께 시연한 뒤 산책 안내를 이웃 동네로 넓혀요.",
 "호환 실험을 하고 창작물 사용을 허가해요. 날짜 대결에서 져야 보이는 길도 있어요.": "예약 형식을 상대에게 맞추고 빠른 배포용 짧은 계약을 맺어요. 날짜 대결에서 지면 다른 길이 열리기도 해요.",
 "모델을 가볍게 만들고 멈춘 단말을 직접 고쳐요. 날짜 대결에서 져야 보이는 길도 있어요.": "모델을 가볍게 만들고 멈춘 단말을 직접 고쳐요. 날짜 대결에서 지면 다른 길이 열리기도 해요.",
 "속도가 4 이상이면 시간상을 받아요. 자료 비교 훈련 뒤 원문을 짚으면 출처상을 받아요. 신뢰가 4 이상일 때 주민 일정을 물으면 주민 추천상을 받아요.": "시간상은 속도 4 이상으로 먼저 보내야 해요. 출처상은 출처 훈련 뒤 오늘 예보를 원문과 맞춰 내세요. 주민 추천상은 신뢰 4 이상일 때 주민에게 되묻고 메모를 내세요.",
 "출처상을 받으려면 자료 비교 훈련을 마치고 104동 예보 원문을 직접 짚어야 해요.": "출처 훈련을 마치고 104동 예보를 원문과 맞춰 내야 출처상을 받아요.",
 "자료 찾기 훈련을 마치고 오늘 104동 예보를 원문과 맞춰 보세요. 그렇게 확인한 예보를 내면 출처상을 받아요.": "출처 훈련을 마치고 오늘 104동 예보를 원문과 맞춰 제출해야 출처상을 받아요.",
 "구독자가 떠났다. 해지 위약금 2크레딧을 정산했다.": "구독자가 떠났다. 해지 위약금 2크레딧은 우리가 냈다.",
 "무대 뒤에 일이 남았다. 이번 일정에서 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.": "무대 뒤에 일이 남았다. 다음 주에 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.",
 "공개했던 구버전 표본의 이름표가 증인석에 있어요.": "증인석 · 구버전 공개 표본의 이름표",
 "도시 조달을 철회하고 발주를 멈췄어요.": "도시 조달 지원 철회 · 발주 중단",
 "지난 시험의 결과를 인정했어요.": "지난 시험 결과 인정",
 "현재 버전의 시연 이름표가 증인석에 있어요.": "증인석 · 현재 버전의 시연 이름표",
 "속도 5와 신청한 배송지, 확정 날짜를 봐요. 공개 시연은 속도 4부터 관객 투표가 있어요.": "신청서의 배송지와 확정 날짜를 맞혀야 해요. 속도는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.",
 "신뢰 5와 승인 원문, 확정 날짜를 봐요. 공개 시연은 신뢰 4부터 관객 투표가 있어요.": "승인 기관의 원문과 확정 날짜를 맞혀야 해요. 신뢰는 5 이상, 공개 시연에선 관객 투표로 4도 통과예요.",
 "전시장 벽 한 칸은 주민 작품 자리예요.": "전시장 벽 한 칸 · 주민 작품 자리",
 "이 종목은 점수가 모자라요. 기준은 5점이고, 4점부터는 공개 투표의 도움을 받을 수 있어요.": "이 종목은 점수가 모자라요. 기준은 5점이에요. 딱 4점이면 공개 시연에서 관객 투표로 채울 수 있어요.",
 "동네 일은 104동 창구에서 받아요.": "동네 일 · 104동 창구 접수",
 "주민이 골목에 틀어도 된다고 했어요.": "주민의 골목 방송 동의",
 "연습 주문의 수량이 맞았어요.": "연습 주문 · 수량 일치",
 "연습 주문의 수량을 고쳐야 해요.": "연습 주문 · 수량 재확인 필요",
 "졌어요": "패배",
 "예상 과열 · {0} · 끝나면 {1}°": "예상 과열 · {0} · 최종 {1}°",
 "답안에 숨긴 워터마크가 남의 가게에서 빛났다. 계약함에서 소송을 낼지 정할 수 있다.": "답안에 숨긴 워터마크가 남의 가게에서 빛났다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.",
 "복제본이 워터마크까지 정성껏 베꼈다. 계약함에서 소송을 낼지 정할 수 있다.": "복제본이 워터마크까지 정성껏 베꼈다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.",
 "빛에 비춰 보니 우리 이름이 나왔다. 계약함에서 소송을 낼지 정할 수 있다.": "빛에 비춰 보니 우리 이름이 나왔다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.",
 "복제본을 찾았다. 상대는 우연히 똑같이 틀렸다고 했다. 계약함에서 소송을 낼지 정할 수 있다.": "복제본을 찾았다. 상대는 우연히 똑같이 틀렸다고 했다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.",
 "워터마크가 또 일을 했다. 월급은 아직 없다. 계약함에서 소송을 낼지 정할 수 있다.": "워터마크가 또 일을 했다. 월급은 아직 없다. 소송 여부는 연락함의 ‘연구로 얻은 연락처’에서 정한다.",
 "같이 일하자는 편지를 보냈다. 답장은 계약함에서 고를 수 있다.": "같이 일하자는 편지를 보냈다. 연락함의 ‘연구로 얻은 연락처’에서 답장을 고른다.",
 "계약함에 공동 작업 제안서를 넣고 문을 두드리고 갔다.": "연락함에 공동 작업 제안서를 넣고 문을 두드리고 갔다.",
 "답이 이어 붙었네요. 시간은 빨리 끝났습니다.": "답을 이어 붙였네요. 시간은 적게 걸렸습니다.",
 "인쇄 · 시안 2종, 3크레딧. 승인 시안이나 디자인 교정 기록과 인쇄소 서명이 필요해요.": "인쇄 · 시안 2종, 3크레딧. 시안 기록이나 ‘한글 간판’ 기술이 필요해요. 인쇄소 서명은 필수예요.",
 "배송 · 단골 가게 2곳, 1크레딧. 가게 결제 기록이나 출처 검사와 점주 서명이 필요해요.": "배송 · 단골 가게 2곳, 1크레딧. 가게 결제나 배송 기록이 필요해요. ‘출처 검사’ 기술로 대신할 수 있지만 점주 서명은 꼭 받아야 해요.",
 "시안 미확인 · 20주 소량 시안, 23주 공식 제목 승인, 디자인 교정 기술 중 하나가 필요하다.": "시안 미확인 · 20주 차 작은 시안 배포, 23주 차 공식 제목 승인이나 동네 가게 시험 납품, ‘한글 간판’ 기술 중 하나가 필요하다.",
 "주소 근거 없음 · 29주 가게 결제 기록이나 출처 검사 기술이 있어야 한다.": "주소 근거 없음 · 29주 차에 가게 결제 방식을 정하거나 반품 전표를 다시 보거나 한 곳에만 배송한 기록이 필요하다. ‘출처 검사’ 기술로도 통과한다.",
 "세 부서가 추론 단말 한 대의 접수 번호를 함께 써요.": "세 부서 · 추론 단말 한 대의 접수 번호 공유",
 "{n}에서 모두를 앞섰다면": "{n}에서 선두에 섰다면",
 "이겼어요": "승리",
 "함께 일했어요": "협업",
 "졌어요. 다시 겨룰 수 있어요": "패배 · 재도전 가능",
 "얻은 것 · 크레딧 +3, 하이프 +2": "기본 보상 · 크레딧 +3, 하이프 +2",
 "얻은 것 · 크레딧 +2, 하이프 +2": "기본 보상 · 크레딧 +2, 하이프 +2",
 "얻은 것 · 크레딧 +1, 신뢰 +1": "기본 보상 · 크레딧 +1, 신뢰 +1",
 "투기장에서 다른 AI와 겨룰 수 있어요. 이기려면 연구를 조금 더 해야 해요.": "투기장에선 다른 AI와 겨뤄요. 관련 기술을 배우면 이길 확률이 올라요.",
 "붕괴 {0} · 임시 점검(무료)이나 디스크 조각 모음을 하면 내려가요": "붕괴 {0} 낮추기 · 무료 임시 점검 또는 디스크 조각 모음",
 "능력치 합에 하이프 절반을 더한 점수예요. 점수가 높을수록 8주차 동네 예선에서 유리해요.": "기본 능력치 합에 하이프 절반을 더한 점수예요. 점수가 높을수록 8주 차 동네 예선에서 유리해요.",
 "그림을 눌러 기술을 고르면 능력치가 올라요.": "그림을 눌러 기술을 고르고 연구를 예약해요.",
 "운영 중 과열 사고가 {n}번 났다": "붕괴 {n}",
 "{n}에서 모두를 앞섰다": "{n}에서 선두였다",
 "세계 상태를 끝까지 끌어올렸다": "세계 상태 기준을 채웠다",
 "{n} 수치를 {gap}까지 키웠다": "{n} 수치가 {gap} 이상이었다",
 "NPC가 쓸 수 있는 등급과 가격을 정해요.": "주민이 쓸 등급과 가격을 정해요.",
 "가장 자란 능력": "가장 높은 능력",
 "“104동 문 좀 봐줘.” 구형은 사장님 호칭을, 현재 버전은 휴무 날짜를, 후보는 전체 예약표를 읽었다. 다음 교대표엔 하나만 남길 수 있었다. 의원이 첫날 답 “{wrong}”을 증거로 읽자 속기사는 물음표까지 적었다.": "“104동 문 좀 봐줘.” 구형은 사장님 호칭을, 현재 버전은 휴무 날짜를, 후보는 전체 예약표를 읽었다. 다음 교대표엔 하나만 남길 수 있었다. 의원이 첫날 답을 증거로 읽었다. “{wrong}” 속기사는 마침표까지 적었다.",
 "예산 안에서 근거 확인을 마쳤다.": "예산 내 근거 확인 완료",
 "예산을 다 써서 답은 일단 미뤘다.": "시간 또는 연산 부족 · 답변 보류",
 "아직 답하지 않은 연락이 있어요.": "미결 연락 없음",
 "{0}주 뒤엔 졸업이에요. 그때 제가 어떤 AI일지는 일정에 달렸어요.": "{0}주 차에 졸업해요. 그때 제가 어떤 AI일지는 일정에 달렸어요.",
 "> 이름을 정해 주세요. 두 글자까지 돼요.": "> 이름을 정해 주세요. 한글은 두 글자까지 돼요.",
 "사건 서른 번을 겪어 보세요.": "서로 다른 사건 서른 개 겪기",
 "같은 결의 조합 세 개를 찾아보세요.": "영업왕, 인터넷 그 자체, 국민 모델 조합 세 개 찾기",
 "1세대 엔딩 세 개를 봐 보세요.": "1세대 엔딩 세 개 보기 · 원조 논쟁 (동네판), 터미널 고인물, 동네 칭찬 요정",
 "사무실 쪽 최종 엔딩 세 개를 봐 보세요.": "최종 엔딩 세 개 보기 · 동네 사서, USB 졸업식, 우리 집 편",
 "투기장 대결에서 익숙한 라이벌 세 명과 겨뤄 보세요.": "투기장에서 익숙한 라이벌 세 명과 겨루기 · Claudecline, GemiNow, ChatGlaze",
 "피자 쪽과 딜러 쪽 단서를 같이 따라가 보세요.": "피자와 총판 최종 엔딩 모두 보기",
 "반박과 공감 연구를 먼저 익혀 보세요.": "반박과 공감 연구 모두 마치기",
 "연속 작업 붕괴를 피하려고 한 칸을 휴식으로 바꿨어요.": "같은 생활 일감이 이어지면 붕괴가 올라가서 휴식으로 바꿨어요.",
 "40주 이후 붕괴 {0} · 6이 되면 이번 회차가 끝나요": "붕괴 {0} · 48주 차에 6이면 문을 닫아요",
 "대화는 이번 주 한 번 할 수 있어요.": "대화는 한 주에 한 번뿐이에요.",
 "선택할 수 있는 활동이 없어요.": "고를 활동 없음",
 "다음 주에 확인할 수 있어요.": "다음 주 확인",
 "증인석에 나온 제자가 손등을 폈다. ‘모르면 모른다고 하기.’ 콘센트가 하나라 증인은 한 명씩만 설 수 있다.": "증인석의 제자가 손등을 보였다. ‘모르면 모른다고 하기.’ 콘센트가 하나라 증인은 한 명씩만 설 수 있다.",
 "작은 견본을 돌렸더니 글씨가 잘 읽힌다고 했다. 날짜가 틀린 ‘5월 18일’ 그대로 인쇄를 기다리게 됐다.": "작은 견본을 돌리니 글씨가 잘 읽힌다고 했다. 포스터는 틀린 날짜 ‘5월 18일’을 달고 인쇄를 기다렸다.",
 "알람은 한 번 울렸는데 개들이 세 블록에서 동시에 현관으로 달려갔다.": "알람은 한 번 울렸는데 세 동의 개들이 동시에 현관으로 달려갔다.",
 "{name}. 두 글자가 너무 커서 앨범을 세워 놓자 창고 간판이 됐다.": "{name}. 글씨가 너무 커서 앨범을 세워 놓자 창고 간판이 됐다.",
 "원음에 적힌 이름": "녹음 속 이름",
 "수습한 이유: 작년 공지를 내리고 당사자에게 올해 영업표를 직접 전달했다.": "수습한 방법: 작년 공지를 내리고 당사자에게 올해 영업표를 직접 전달했다.",
 "주민이 제출한 근거로 훈련 자료를 개편했다": "주민이 낸 근거로 훈련 자료 개편",
 "원문 부족으로 합성 오차가 늘었다": "원문 부족 · 합성 오차 증가",
 "이전 담당자의 두 검증 결과를 확인하고 인수했다": "이전 담당자의 검증 결과 두 건 확인 · 인수 완료",
 "이전 대결의 상처가 남아 사과가 설전이 됐다": "지난 대결의 앙금 · 사과가 설전으로",
 "배타 연구는 다음 버전에서 바꿀 수 있어요.": "함께 배울 수 없는 연구는 다음 버전에서 다시 고를 수 있어요.",
 "소송 제기 · 상대 인지도를 회수": "소송 제기 · 상대 하이프 회수",
 "도시 확인일을 넘겨 자동 보급이 멈췄어요. 점검 보고를 올리면 다시 돌아가요.": "시청 확인일이 지나 자동 보급이 멈췄어요. 계약 점검 보고를 올리면 다시 시작돼요.",
 "시청이 확인하는 날 · {0}주": "시청 확인일 · {0}주 차",
 "{0}주에 시작 · {1}주에 끝낼 예정": "{0}주 차 시작 · {1}주 차 완료 예정",
 "연산 우선 · 난방용 열은 보내지 않아요": "연산 우선 · 난방용 열 공급 안 함",
 "2크레딧 환불해 주기 · 자동 결제를 끝내요": "2크레딧 환불 · 자동 결제 종료",
 "위약금 1크레딧 내기 · 회원 결제는 계속 받아요": "위약금 1크레딧 내기 · 회원 결제 유지",
 "답변 먼저 · 공급일마다 주민 질문에 1건 답해요": "답변 먼저 · 공급일마다 주민 질문 1건에 답변",
 "합의했다는 말 빼기 · 녹음은 공개하지 않아요": "합의했다는 말 빼기 · 녹음 비공개",
 "기존 호칭 유지 · 쉬는 주엔 경쟁사에 일당 1": "기존 호칭 유지 · 쉬는 주엔 경쟁사에 일당 1크레딧",
 "대신 일할 AI 이름 알리기 · 주민이 담당자를 알 수 있어요": "대신 일할 AI 이름을 주민에게 알리기",
 "기존 예약은 그대로 납품해요": "기존 예약대로 납품하기",
 "예약 취소 · 2크레딧을 돌려받아요": "예약 취소 · 2크레딧 환불",
 "가격 상한을 3으로 정하기 · 참여사 모두 지켜요": "가격 상한 3 · 참여사 모두 적용",
 "착한 아이 맹세를 하고 신뢰받는 공공 창구를 맡아요.": "공감 모드를 복지 시스템에 납품하고 주민 신뢰를 높여요.",
 "돈과 시간을 들이지 않고도 도서관의 모든 책을 볼 수 있게 했다": "국가의 메일을 읽고 쓰는 일을 AI가 맡았다",
 "필요한 만큼만 계산했더니 장부가 장바구니를 0.4장 주문하라고 한다.": "필요한 만큼만 계산했더니 장부가 봉투를 0.4장 주문하라고 한다.",
 "산책 모임장이 안내를 이어받았어요.": "산책 안내 · 모임장에게 인계",
 "산책 안내를 이웃 세 동까지 보냈어요.": "산책 안내 · 이웃 세 동까지 발송",
 "번호가 달라서 장부 처리를 미뤘어요.": "번호 재확인 · 장부 처리 보류",
 "방송 동의가 없어 가게 안에서만 인사해요.": "골목 방송 보류 · 가게 안에서만 인사",
 "번호표와 장부에 같은 번호가 적혀 있어요.": "번호표와 장부 · 번호 일치",
 "벤치마크 순위표 1위가 세 명으로 갈렸다": "벤치마크 1위, 세 회사가 저마다 주장",
 "끝나면 {0}° · 100°를 넘으면 별과 크레딧을 잃어요": "최종 {0}° · 100° 초과 시 별과 크레딧 차감",
 "가장 많이 시킨 일": "우리의 활동 기록",
 "별명도 출석을 불러요.": "출석 땐 별명도 불러요.",
 "같은 시연 번호로 단말 세 대가 도착했어요.": "같은 시연 번호 · 단말 세 대 도착",
 "연습 주문 · 단말 두 대 · 실수해도 결제하지 않아요.": "연습 주문 · 단말 두 대 · 실수해도 결제 없음",
 "능력과 학습량 모두 최고 기준을 채웠어요.": "능력 기준 통과 · 학습량 최고 단계",
 "아직 겨루지 않았어요": "대결 전",
 "가운데": "둘째",
 "이미 연구한 기술이에요": "연구 완료",
 "지금 저장은 41주차 기록으로 바뀌어요. 지금 회차의 진행은 사라지고, 도감과 도전과제는 남아요.": "41주 차 기록으로 돌아가요. 그 뒤 진행은 사라지고 도감과 도전과제는 남아요.",
 "조합을 다섯 개 찾아보세요.": "조합 다섯 개 찾기",
 "모든 조합을 찾아보세요.": "모든 조합 찾기",
 "최종 엔딩 열 개를 봐 보세요.": "최종 엔딩 열 개 보기",
 "최종 엔딩 서른일곱 개를 봐 보세요.": "최종 엔딩 서른일곱 개 보기",
 "최종 엔딩 일흔네 개를 모아 보세요.": "최종 엔딩 일흔네 개 모으기",
 "업계지 기사에 스무 번 답해 보세요.": "업계지 기사 스무 건에 답하기",
 "투자 제안 고르기 · 16주 전까지": "투자 제안 선택 · 16주 차 전",
 "공장판이 “{wrong}”을 레트로 한정판 상표로 등록해 달라고 신청했다. 첫 오답을 찍은 날의 자막까지 그대로 베꼈다. 오타를 고친 견본은 가짜로 판정됐다.": "공장판이 레트로 한정판 상표를 출원했다. “{wrong}” 첫 오답을 찍은 날의 자막까지 그대로 베꼈다. 오타를 고친 견본은 가짜로 판정됐다.",
 "‘휴무’ 위에 종이가 한 장 더 붙었어요. 올해 종이를 펼쳐 볼까요?": "백과사전엔 ‘휴무’의 뜻만 나와요. 이 집이 오늘 쉬는지는 공지를 펼쳐 봐야겠어요.",
 "손잡이 색이 똑같아요. 이름표가 붙은 두 자루는 대여함에 둬요.": "첫 리뷰가 “우산도 빌려주나요?”예요. 이름표가 붙은 두 자루를 대여함에 둬요.",
 "조건이 조금 모자랐다. 아래처럼 했다면 더 가까웠다.": "조건이 조금 모자랐어요. 이렇게 했다면 더 가까웠을 거예요.",
 "104동 사장님은 매번 같은 목소리로 휴무 안내를 받고 싶다. 새 단말은 빠르고 옛 단말은 사장님 호칭을 기억한다.": "104동 사장님은 매번 같은 목소리로 휴무 안내를 받고 싶어 한다. 새 단말은 빠르고 옛 단말은 사장님 호칭을 기억한다.",
 "무대 뒤에 일이 남았다. 이번 일정에서 치킨집 리뷰 답글로 일당을 받거나, 자막 교정 납품으로 날짜를 바로잡거나, 기억 한 장 같이 읽기로 끝까지 남은 사람을 일기에 적을 수 있다.": "무대 뒤에 일이 남았다. 다음 주에 ‘치킨집 리뷰 답글’로 일당을 받거나, ‘자막 교정 납품’으로 날짜를 바로잡거나, ‘기억 한 장 같이 읽기’로 끝까지 남은 사람을 일기에 적을 수 있다.",
 "이전 버전이 첫 당직을 섰다. 당직 기록 첫 줄에 첫날의 오답 “{wrong}”이 적혀 있었다. 연구원이 그 옆에 출근 도장을 찍어 줬다.": "구버전이 첫 당직을 섰다. 당직 기록 첫 줄에 첫날의 오답 “{wrong}”이 적혀 있었다. 연구원이 그 옆에 출근 도장을 찍어 줬다.",
 "> 이름을 정해 주세요. 두 글자까지 됩니다.": "> 이름을 정해 주세요. 한글은 두 글자까지 돼요.",
 "??? (노드 조합으로 발견)": "??? (조합으로 발견)",
 "{name}: \"오늘의 추천은 보호자예요. 제 첫 리뷰를 듣고도 남아 주셨거든요. '{wrong}'.\"": "{name}: \"오늘의 추천은 보호자예요. 제 첫 리뷰를 듣고도 남아 주셨거든요. '{wrong}'\"",
 "{name}: \"'{wrong}'. …하지만 빨랐죠?\"": "{name}: \"'{wrong}' …하지만 빨랐죠?\"",
 "{name}: \"죄송합니다, 보호자님. 그 질문엔 답해드릴 수 없습니다. …'{wrong}'. 아, 그건 아직 기억나네요.\"": "{name}: \"죄송합니다, 보호자님. 그 질문엔 답해드릴 수 없습니다. …'{wrong}' 아, 그건 아직 기억나네요.\""
};

// A view of a save, not a second simulation. One instance per Engine / target locale.
// The bundled strings tables are exactly the key -> value maps used by build.py.
function makeSavedText(language, english, japanese) {
  const tables = {ko: {}, en: JSON.parse(english), ja: JSON.parse(japanese)};
  const langs = Object.keys(tables);
  const at = (key, lang) => Object.hasOwn(tables[lang], key) ? tables[lang][key] : key;
  const keys = Object.keys(tables.en).filter(k => Object.hasOwn(tables.ja, k));
  const unique = new Map(), canonical = new Map(), choices = new Map(), templates = [];
  function index(map, source, target) {
    if (map.has(source) && map.get(source) !== target) map.set(source, null);
    else map.set(source, target);
  }
  // Reworded lines keep their old Korean key for old saves. The current line owns a shared translation.
  const aliases = new Map(Object.entries(globalThis.savedKeyAliases ?? {}));
  const retired = new Set(globalThis.savedOldKeys ?? []);
  for (const key of [...keys.filter(k => !retired.has(k)), ...keys.filter(k => retired.has(k))]) {
    const old = retired.has(key), current = aliases.get(key) ?? key;
    if (!old || !canonical.has(at(key,language))) index(canonical,at(key,language),current);
    for (const lang of langs) {
      const source = at(key,lang), value = at(current,language);
      if (old && lang !== "ko" && unique.has(source)) continue;
      if (unique.has(source) && unique.get(source) !== value) {
        if (!choices.has(source)) choices.set(source,new Set([unique.get(source)]));
        choices.get(source).add(value);
      }
      index(unique,source,value);
    }
    if (/\{(name|nick|wrong)\}/.test(key)) templates.push(key);
  }
  // Translations shipped earlier and reworded since: [key, language, old wording].
  const reworded = Object.entries(globalThis.savedOldText ?? {}).flatMap(([lang,rows]) =>
    Object.entries(rows).flatMap(([key,olds]) => olds.map(old => [key,lang,old])));
  const earlier = new Map();
  for (const [key,,old] of reworded) if (!unique.has(old)) index(earlier,old,key);
  for (const [old,key] of earlier) if (key != null) {
    unique.set(old,at(key,language));
    if (!canonical.has(old)) canonical.set(old,key);
  }
  // Never guess between different original lines with the same translation.
  const exact = text => unique.get(text) ?? text;
  const variants = text => langs.map(lang => at(exactKey(text), lang));
  function exactKey(text) {
    return canonical.get(text) ?? text;
  }
  const questions = C.firstQuestions.map(pair => pair.map(variants));
  const mask = variants(C.field.masked);
  const ads = variants(C.v2.text.chicken);
  const sponsor = typeof insertAd === "function" ? {insertAd,removeAd} : require("./v2.js");
  const reportFormats = keys.filter(k => k.includes("1위는 {1}.") || k.includes("{team}")).map(key => {
    const formats = langs.map(lang => at(key,lang));
    for (const [k,,old] of reworded) if (k === key) formats.push(old);
    return [key, formats];
  });
  // A brand can also be the translation of an unrelated UI label ("brand · pronunciation").
  const rivals = C.rivals.map(r => exactKey(r.name).startsWith(r.name+" · ") ? langs.map(()=>r.name) : variants(r.name));
  const bond = "{0}와의 인연";
  const voice = C.aiVoice ?? {};
  const wishes = Object.entries(C.care.lines).filter(([k]) => k.endsWith("Wish")).map(([,v]) => v)
    .concat(...Object.values(voice.wish ?? {})).map(variants);
  const responses = ["kept","missed","reason","later"].map(k => C.care.lines[k])
    .concat(...Object.values(voice.reply ?? {}), voice.letgo ?? []).map(variants);
  const target = langs.indexOf(language);
  const literals = new Map();
  const continuity = C.lateCampaign.continuity;
  const fields = variants(continuity.fields);
  for (const assignment of Object.values(continuity.assignments)) {
    const action = variants(assignment);
    for (let i=0; i<3; i++) index(literals,action[i]+" "+fields[i],assignment+" "+continuity.fields);
  }
  // "Night Roster" and "The Night Roster" share one Japanese spelling.
  // Require both the old string and the actual week/action context to match.
  function contextual(value, candidates, fallback) {
    if (candidates.includes(value)) return value;
    const possible = candidates.filter(candidate => choices.get(value)?.has(candidate));
    return possible.length === 1 ? possible[0] : fallback(value);
  }
  for (const a of wishes) for (const b of responses) {
    for (let i=0; i<3; i++) index(literals, a[i]+" "+b[i], a[target]+" "+b[target]);
  }
  for (const names of rivals) {
    for (let i=0; i<3; i++) {
      index(literals,names[i],names[target]);
      const label = at(bond,language).replace("{0}", () => names[target]);
      index(literals,names[i]+"와의 인연",label);
      index(literals,at(bond,langs[i]).replace("{0}", () => names[i]),label);
    }
  }

  function translator(s) {
    const names = [s.name, s.care?.nickname].filter(Boolean);
    const personal = text => names.includes(text);
    const pair = questions.find(([q,a]) => q.includes(s.firstQ) && a.includes(s.firstWrong))
      ?? questions.find(([q]) => q.includes(s.firstQ));
    const wrong = questions.find(([,a]) => a.includes(s.firstWrong))?.[1] ?? [s.firstWrong,s.firstWrong,s.firstWrong];
    const dynamic = new Map();
    // Render authored alternatives, including historical Korean particle selection. Compare
    // complete strings only. Values supplied by the player are never dictionary keys.
    function render(key, i, answers, nicks, particles, format = at(key,langs[i])) {
      if (particles && i === 0) {
        // Earlier saves used a vowel form for all digits and left quoted answers uninflected.
        if (particles === "legacy") {
          const name = /[0-9]$/.test(s.name) ? "" : s.name;
          format = withParticles(format,name,null);
        } else format = withParticles(format,s.name,answers[i]);
      }
      return format.replace(/\{(name|nick|wrong)\}/g, (_,k) => ({name:s.name,nick:nicks[i],wrong:answers[i]})[k]);
    }
    // 1.0.8 treated $& and $$ in names as replacement patterns. Only match
    // complete historical lines, never perform substitutions on saved user text.
    const patternName = /\$[&$]/.test(s.name);
    function oldPatternLine(format, answer) {
      const substitute = match => s.name.replace(/\$[&$]/g, token => token === "$&" ? match : "$");
      const name = /[0-9]$/.test(s.name) ? "" : s.name;
      for (const [a,b] of nameParticles) {
        const append = match => substitute(match) + josa(name,a,b);
        format = format.replaceAll("{name}"+a,append).replaceAll("{name}"+b,append);
      }
      return format.replaceAll("{name}",substitute).replaceAll("{wrong}",()=>answer);
    }
    for (const key of templates) {
      if (key.includes("{name}") && !s.name) continue;
      for (const hidden of [false,true]) {
        if (hidden && !/\{(nick|wrong)\}/.test(key)) continue;
        const answers = hidden ? mask : wrong;
        const nick = hidden ? mask : langs.map(() => s.care?.nickname);
        if ((key.includes("{nick}") && !nick[0]) || (key.includes("{wrong}") && !answers[0])) continue;
        const output = render(aliases.get(key) ?? key,target,answers,nick,true);
        for (let i=0; i<3; i++) {
          if (i && retired.has(key) && dynamic.has(render(key,i,answers,nick,true))) continue;
          index(dynamic,render(key,i,answers,nick,true),output);
          if (patternName && key.includes("{name}")) index(dynamic,oldPatternLine(at(key,langs[i]),answers[i]),output);
          if (!i) {
            index(dynamic,render(key,i,answers,nick,false),output);
            if (/[013678]$/.test(s.name) || key.includes("{wrong}”")) index(dynamic,render(key,i,answers,nick,"legacy"),output);
          }
        }
        for (const [k,lang,old] of reworded) if (k === key) {
          const source = render(key,langs.indexOf(lang),answers,nick,true,old);
          if (patternName && key.includes("{name}")) index(dynamic,oldPatternLine(old,answers[langs.indexOf(lang)]),output);
          if (!dynamic.has(source)) dynamic.set(source,output);
        }
      }
    }
    for (let i=0; i<3; i++) {
      for (const q of [pair?.[0],mask].filter(Boolean)) {
        const guardian = '보호자: "{0}"';
        index(dynamic,at(guardian,langs[i]).replace("{0}",()=>q[i]),
              at(guardian,language).replace("{0}",()=>q[target]));
        index(dynamic,'보호자: "' + q[i] + '"',at(guardian,language).replace("{0}",()=>q[target]));
      }
      for (const a of [wrong,mask]) if (a[i] && s.name) {
        index(dynamic,s.name+': "'+a[i]+'"',s.name+': "'+a[target]+'"');
      }
    }

    function line(text) {
      if (!text || personal(text)) return text;
      const found = dynamic.get(text) ?? literals.get(text) ?? unique.get(text);
      if (found != null) return found;
      // A campaign line can have several already-rendered, independent components.
      for (const sep of ["\n"," · "," → "]) {
        if (text.includes(sep)) return text.split(sep).map(line).join(sep);
      }
      const counts = text.match(/^(.*?)( \d+(?: \/ \d+)?)$/);
      if (counts) return line(counts[1])+counts[2];
      for (const a of [wrong,mask]) for (const value of a) {
        if (value && text.endsWith(" "+value)) return line(text.slice(0,-value.length-1))+" "+a[target];
      }
      for (const ad of ads) {
        const plain = sponsor.removeAd(text,ad);
        if (plain == null) continue;
        const converted = line(plain);
        return converted === plain ? text : sponsor.insertAd(converted,ads[target]);
      }
      // These are the only report formats with free numeric/team fields.
      for (const [key,formats] of reportFormats) {
        for (const format of formats) {
          const parts = format.split(/\{(?:0|1|team)\}/);
          if (parts.length < 2 || !text.startsWith(parts[0]) || !text.endsWith(parts.at(-1))) continue;
          const fields = text.slice(parts[0].length,text.length-parts.at(-1).length);
          const [number,team] = parts.length === 3 ? fields.split(parts[1]) : ["",fields];
          if (!team || (parts.length === 3 && !/^\d+$/.test(number))) continue;
          const title = team.split(", ").map(x => personal(x) ? x : literals.get(x) ?? exact(x)).join(", ");
          return at(key,language).replace("{0}",()=>number).replace(/\{1\}|\{team\}/,()=>title);
        }
      }
      return text;
    }
    return {line, pair};
  }

  // The inverse is scoped to this save and this field. Keep exact source bytes for
  // unchanged records on auto-save, including mixed-language saves and ambiguous labels.
  let originals = new Map(), settledWeek;
  function project(payload, mode) {
    const writing = mode === "store";
    const changes = new Map();
    const root = JSON.parse(payload);
    let branch = "";
    function field(obj, key, path, translate) {
      const value = obj?.[key];
      if (typeof value !== "string" || !value) return;
      const id = branch+path+"/"+key;
      if (writing) {
        const prior = originals.get(id);
        if (prior && prior.display === value) obj[key] = prior.source;
      } else {
        const display = translate(value);
        if (typeof display === "string" && display !== value) {
          obj[key] = display;
          changes.set(id,{display,source:value});
        }
      }
    }
    function state(s) {
      if (!s) return;
      // Playback can have the same diary entry in different languages on either side.
      // After playback, settledState becomes the main state and keeps its own originals.
      branch = (writing ? s.week >= settledWeek : s === root.settledState) ? "settled/" : "active/";
      const {line,pair} = writing ? {} : translator(s);
      const before = !writing && !Number.isInteger(s.seed) ? legacySeed(s) : null;
      const q = s.firstQ, a = s.firstWrong;
      field(s,"firstQ","state",v => pair?.[0][target] ?? exact(v));
      field(s,"firstWrong","state",exact);
      if (before != null && (s.firstQ !== q || s.firstWrong !== a)) s.seed = before;
      field(s,"firstPraise","state",line);
      for (const r of s.rivals ?? []) field(r.replica,"firstWrong","replica/"+r.id,exact);
      for (const key of ["label","text"]) field(s.carry,key,"carry/"+s.carry?.id,line);
      for (const [i,entry] of (s.care?.diary ?? []).entries()) {
        field(entry,"text","diary/"+i+"/"+entry.week+"/"+entry.id,v =>
          ["firstName","firstNickname"].includes(entry.id) && !mask.includes(v) ? v : line(v));
      }
      for (const version of s.care?.versions ?? []) {
        for (const key of ["greeting","oldGreeting","source","oldSkill","answer","oldAnswer"])
          field(version,key,"version/"+version.gen,line);
      }
      // Graduation notes are stored in the language of the completed generation.
      s.farewell?.lines?.forEach((_, i) =>
        field(s.farewell.lines, i, "farewell/"+s.farewell.gen, line));
      const records = s.labChoices;
      field(records,"hearingMemory","lab",line);
      if (records?.legacyKind !== "nickname") field(records,"legacyText","lab",line);
      for (const card of s.liveAlbum ?? []) {
        for (const key of ["title","headline","text"]) field(card,key,"album/"+card.id,line);
      }
      return line;
    }
    const line = state(root.state ?? root);
    state(root.settledState);
    branch = "";
    const report = root.report;
    if (report) {
      const path = "report/"+report.week+"/";
      const card = C["gen"+Math.ceil(report.week/8)]?.weeks?.find(w => w.week === report.week);
      for (const key of ["notes","news"]) report[key]?.forEach((_,i) => field(report[key],i,path+key,line));
      for (const group of ["event","bulletin","incident"]) {
        const event = report[group];
        const match = card && card.image === event?.image;
        field(event,"title",path+group,v => match ? contextual(v,[card.title],line) : line(v));
        field(event,"tier",path+group,v => match ? contextual(v,card.options.map(o=>o.label),line) : line(v));
        for (const key of ["intro","text","side","headline"]) field(event,key,path+group,line);
      }
      report.steps?.forEach(({a},i) => {
        const action = C.actions.find(item => item.id === a.id);
        for (const key of ["name","line"]) field(a,key,path+"step/"+i,v =>
          action && ![root.state.name,root.state.care?.nickname].includes(v) ? contextual(v,[action[key]],line) : line(v));
      });
      for (const c of report.combos ?? []) for (const key of ["name","text"]) field(c,key,path+"combo/"+c.id,line);
    }
    if (mode === "restore") {
      originals = changes;
      settledWeek = root.settledState?.week;
    }
    return JSON.stringify(root);
  }
  return {
    project,
    changed() { return originals.size > 0; },
    legacy(text,kind) {
      if (kind === "nickname" || kind === "firstNickname" || kind === "firstName") return text;
      if (kind === "answer") return exact(text);
      // Old defaults have no discriminator. An arbitrary short line may be a nickname.
      if (!kind && Array.from(text).length <= 12) return text;
      const context = {};
      for (const key of templates) for (const lang of langs) {
        const parts = at(key,lang).split(/\{(name|nick)\}/);
        if (parts.length !== 3) continue;
        for (const piece of text.split(/\n| · /)) {
          if (!piece.startsWith(parts[0]) || !piece.endsWith(parts[2])) continue;
          const value = piece.slice(parts[0].length,piece.length-parts[2].length);
          if (parts[1] === "nick") context.care = {nickname:value};
          else context.name = value;
        }
      }
      return translator(context).line(text);
    }
  };
}
globalThis.makeSavedText = makeSavedText;

// Saved dates and counts are numbers so older native saves can retain them in fieldBook.
const industryRules = (() => {
  const contests = () => typeof module !== "undefined" ? require("./rival_contests.js").rivalContests : rivalContests;
  const key = id => "term_" + id;
  const bothConsent = s => ["consentResident","consentShop"].every(id=>s.fieldBook?.[key(id)]===1 && (!s.owned.includes("skill_privacy_2") || s.week-(s.fieldBook?.[id+"Week"]||0)<=4));
  function authorized(s,kind) {
    return !["order","city","publish","highAuthority"].includes(kind) || !s.owned.includes("skill_audit_4")
      || bothConsent(s) && s.fieldBook?.juryApprovedWeek===s.week;
  }
  function offers(s,c) {
    const log=s.fieldBook || {};
    const terms = Object.entries(c.economy.industry || {}).filter(([id,term]) => {
      const memoryNode=["skill_workbench_4","skill_habit_2","skill_habit_4","skill_search_4","skill_privacy_1","skill_audit_4","skill_empathy_3","skill_empathy_4","ec_agent4"].some(node=>s.owned.includes(node));
      if (!s.owned.includes(term.node) && !(["consentResident","consentShop"].includes(id) && memoryNode)
        && !(id==="print" && s.owned.includes("ec_maker4"))) return false;
      if(id.startsWith("witness"))return !!log.inquiryStarted && log.inquiryPhase<3;
      if(id==="appealReview")return !!log[key("appealReason")] && !!log.orderDue && !log.orderClosed;
      if (id==="coupon") return !!log.couponDisputed;
      if (id==="panel") return s.owned.includes("skill_save_3");
      if (id==="cancelOrder") return log[key("order")]===1 && !log.orderClosed;
      return true;
    }).map(([id,term])=>{
      const costs=id==="order"?[2,0]:id==="coupon"?[2,1]:[0,0];
      const selected=id==="broadcast" ? (log.broadcastFor===log.broadcastPending?log[key(id)]||0:0) :["consentResident","consentShop"].includes(id) && s.owned.includes("skill_privacy_2") && s.week-(log[id+"Week"]||0)>4 ? 0 :id==="jury" ? (log.juryApprovedWeek===s.week?log[key(id)]||0:0)
        :id.startsWith("witness") ? (log[id+"Case"]===log.inquiryStarted?log[key(id)]||0:0) :log[key(id)]||0;
      const mutable=["consentResident","consentShop","mask"].includes(id);
      const allowed=!["jury","welfare","broadcast","city"].includes(id) || bothConsent(s);
      const ready=id==="jury"?!!log.receipt:id==="broadcast"?!!log.broadcastPending
        :id==="city"?authorized(s,"city") && !!s.economy?.active.includes("public") && s.economy.scope==="city"
        :id.startsWith("witness")?log[key(id==="witnessResident"?"consentResident":"consentShop")]===1
        :id==="order"?authorized(s,"order"):true;
      return {id,title:term.title+(id.startsWith("witness")?" · "+c.researchLab.cases[log.inquiryCase].name:""),a:term.a,b:term.b,selected,
        canA:!s.ending && allowed && ready && s.v.credits>=costs[0] && !(mutable && selected===1),
        canB:!s.ending && s.v.credits>=costs[1] && !(mutable && selected===2) && (id!=="mask" || bothConsent(s))};
    });
    for(const rival of s.rivals || []) {
      const name=c.rivals.find(x=>x.id===rival.id)?.name || rival.id;
      if(rival.stats.alliancePending)terms.push({id:"alliance_"+rival.id,title:name+" · "+(rival.stats.researchPending?c.field.researchOffer:c.field.allianceOffer),
        a:c.field.allianceAccept,b:c.field.allianceDecline,selected:0,canA:!s.ending,canB:!s.ending});
      if(rival.stats.copyCase)terms.push({id:"lawsuit_"+rival.id,title:name+" · "+c.field.lawsuitOffer,
        a:c.field.lawsuitFile,b:c.field.lawsuitHold,selected:0,canA:!s.ending && s.flags.includes("watermark"),canB:!s.ending});
    }
    return terms.concat(contests().offers(s,c));
  }
  function respond(s,c,answer,apply) {
    if (answer.startsWith("contest_")) return contests().answer(s,c,answer);
    const [id,choice,extra]=answer.split(".");
    const o=offers(s,c).find(x=>x.id===id);
    const mutable=["consentResident","consentShop","mask"].includes(id);
    if (!o || extra || o.selected && (!mutable || o.selected===(choice==="a"?1:2)) || !(choice==="a"?o.canA:choice==="b" && o.canB)) return false;
    const log=s.fieldBook ||= {}, a=choice==="a";
    if(id.startsWith("alliance_") || id.startsWith("lawsuit_")) {
      const lawsuit=id.startsWith("lawsuit_"), rival=s.rivals.find(r=>r.id===id.slice(lawsuit?8:9));
      if(!rival)return false;
      if(lawsuit) {
        if(a){const hype=rival.stats.hype||0;apply({hype},s);rival.stats.hype=0;rival.stats.wonCaseWeek=s.week;if(rival.replica)rival.replica.withdrawn=true;}
        else if(!s.flags.includes("lawsuit_lost")) s.flags.push("lawsuit_lost"); // name kept: "lost" = the case was dropped, not fought
        rival.stats.copyCase=0;
      } else {
        if(a){rival.stats.friendship=Math.min(100,(rival.stats.friendship||0)+5);apply({credits:2,trust:1},s);}
        rival.stats.alliancePending=0;rival.stats.researchPending=0;rival.stats.allianceResolved=s.week;
      }
      return true;
    }
    if(a && ["jury","welfare","broadcast","city"].includes(id) && !bothConsent(s))return false;
    if(id==="jury" && a && !log.receipt)return false;
    if(id.startsWith("witness") && a && log[key(id==="witnessResident"?"consentResident":"consentShop")]!==1)return false;
    if(id==="broadcast" && a && !log.broadcastPending)return false;
    if(id==="order" && a && !authorized(s,"order"))return false;
    if(id==="city" && a && (!authorized(s,"city") || !s.economy?.active.includes("public") || s.economy.scope!=="city"))return false;
    log[key(id)]=a?1:2;
    if(["consentResident","consentShop"].includes(id)) {
      log[id+"Week"]=s.week;
      if(!a){delete log[id+"Memory"];delete log[id==="consentResident"?"residentRecall":"shopRecall"];delete log.juryApprovedWeek;}
    }
    if(id==="mask")log.privacyMasked=a?1:0;
    if(id==="broadcast")log.broadcastFor=log.broadcastPending;
    if(id.startsWith("witness")) {
      log[id+"Case"]=log.inquiryStarted;
      if(a) {
        log[id+"Recorded"]=s.week;
        const task=c.researchLab.cases[log.inquiryCase];
        if(id==="witnessResident")log.witnessResidentRoute=["repair","desk","hold","order"].indexOf(task.expected);
        else log.witnessShopInvoice=Math.round(task.amount*10);
      }
    }
    if(id==="jury") {if(a)log.juryApprovedWeek=s.week;else delete log.juryApprovedWeek;}
    if(id==="appealReview" && a) {
      if(!log.orderDue || log.orderClosed)return false;
      log.orderClosed=s.week;log.appealReversed=s.week;apply({credits:2,sycophancy:-1},s);
    }
    if(id==="city" && a){log.cityPhase=0;log.citySpent=0;log.cityContractWeek=s.week;}
    if (id==="sponsor" && a) {log.sponsorDue=s.week+4;apply({credits:3},s);}
    if (id==="order" && a) {log.orderDue=s.week+1;apply({credits:-2},s);}
    if (id==="cancelOrder" && !a) {log.orderClosed=s.week;apply({credits:2},s);}
    if (id==="coupon") {
      apply({credits:a?-2:-1,trust:a?1:0},s);
      if (a) log.subscriptionEnded=s.week;
      else log.couponSettled=s.week;
    }
    if (id==="meeting") log.minutesDue=a?s.week+1:0;
    return true;
  }
  // An operating local grid shifts one unit of capacity between heating peaks and quiet weeks.
  function computeBudget(s) {
    if(s.owned.includes("v2_nuclear"))return 100;
    // night_grid (kx_night) alternates compute 4/2; the schedule itself stays at 3 slots (runWeek requires 3).
    const capacity=s.flags.includes("night_grid") ? (s.week%2===0?4:2)
      : s.fieldBook?.term_grid===1 && s.economy?.active.includes("skill_save_4") ? (s.week%2===0?2:4) : 3;
    return capacity*(s.owned.includes("v2_datacenter")?2:1);
  }
  function settle(s,c,actions,report,apply) {
    const e=s.economy, t=c.economy.text;
    if (!e || s.week>48 || !s.owned.some(id=>id.startsWith("cross_") || id.startsWith("skill_") || id.startsWith("ec_"))) return;
    const l=s.fieldBook ||= {};
    if (l.industryWeek===s.week) return;
    l.industryWeek=s.week;
    if(s.owned.includes("skill_privacy_2"))for(const id of ["consentResident","consentShop"]) {
      if(l[key(id)]===1 && s.week-(l[id+"Week"]||0)>4) {
        delete l[id+"Memory"];delete l[id==="consentResident"?"residentRecall":"shopRecall"];delete l.juryApprovedWeek;l[key(id)]=0;report.notes.push(c.field.expiryDeleted);
      }
    }
    const term=id=>l[key(id)]||0,has=id=>s.owned.includes(id), done=id=>l[id]===s.week;
    const ids=actions.map(a=>a.id),history=e.history.filter(r=>r.week===s.week);
    const isWork=actions.some(a=>a.kind==="work");
    const local=ids.some(id=>c.economy.living.includes(id));
    const collaborators=history.filter(r=>r.outcome==="partner").map(row=>s.rivals.find(r=>r.id===row.who)).filter(Boolean);
    const publicRows=history.filter(r=>r.who==="player" && ["sample","demo","weights","shared"].includes(r.outcome));
    const add=(id,n=1)=>{l[id]=(l[id]||0)+n;};
    const spread=(id,n=1)=>{e.spread[id]=(e.spread[id]||0)+n;};
    const record=(id,note,who="resident")=>{
      e.history.push({week:s.week,who,job:"field_"+id,outcome:note});
      report.notes.push(t[note]);
    };
    const payRival=(id,n)=>{const r=s.rivals.find(x=>x.id===id);if(r)r.stats.credits=(r.stats.credits??8)+n;};
    const compute=ids.some(id=>(c.economy.compute[id]||0)>0 || id==="ec_market" && e.publishMode==="demo");
    if (term("heat")===1 && compute) {
      const apartments=has("skill_save_3")?2:1;
      apply({heat:-3,credits:apartments},s);add("heatedHomes",apartments);record("skill_save_2","heatSupply");
      if (term("panel")) {add(term("panel")===1?"heatedHomes":"localReplies");record("cross_4","panelService");}
    }
    if (l.sponsorDue && !l.sponsorClosed) {
      if(s.week<=l.sponsorDue && publicRows.length){l.sponsorClosed=s.week;record("skill_business_2","sponsorOK");}
      else if(s.week>=l.sponsorDue) {
        const paid=Math.min(s.v.credits,3-(l.sponsorRepaid||0));apply({credits:-paid},s);add("sponsorRepaid",paid);
        if(l.sponsorRepaid===3){l.sponsorClosed=s.week;record("skill_business_2","sponsorReturn");}
      }
    }
    if (term("price") && isWork) {
      const members=term("price")===2;
      apply({credits:members?3:1},s);add(members?"memberPasses":"residentPasses");
      if(members)add("complaints");record("skill_product_3","priceAccess");
    }
    if (has("cross_3") && !l.subscriptionEnded && (!l.couponDisputed || l.couponSettled)) {
      apply({credits:1},s);add("couponCharges");report.notes.push(c.field.renewed);
      if((s.v.trust||0)<5)add("complaints");
      if((l.complaints||0)>=3 && !l.couponDisputed){l.couponDisputed=s.week;record("cross_3","couponDispute");}
    }
    if (term("print") && ids.some(id=>["field_ec_maker2","field_ec_maker4"].includes(id))) {
      const cost=term("print")===1?1:2;
      if(s.v.credits>=cost){apply({credits:-cost},s);add("printedCopies",cost===1?1:3);record("cross_8","printRun");}
      else record("cross_8","insufficient");
    }
    if(term("source")===1 && publicRows.some(r=>r.job==="document")) {
      add("sourceEditions");record("cross_1","sourceEdition","player");
    }
    if(done("cross_2") && !l.deletionWeek) {
      l.deletionWeek=s.week;
      if (!s.flags.includes("deletion_receipt")) s.flags.push("deletion_receipt");
      record("cross_2","deletionProof");
    }
    if (has("cross_5") && s.care?.nickname && s.care.resident && ids.includes("care_visit")) {
      record("cross_5","oldGreeting");report.notes.push(s.care.nickname);add("oldGreetings");
    }
    if(l.minutesDue && s.week>=l.minutesDue && !l.minutesConfirmed) {
      l.minutesConfirmed=s.week;apply({trust:1},s);record("cross_6","minutesOK");
    }
    if(has("cross_7") && done("cross_7")) {
      const defect=(s.bench?.exams||[]).find(x=>["poster","table"].includes(x.kind) && !x.field && x.week>(l.screenChecked||0));
      if(defect){l.screenChecked=defect.week;apply({collapse:-1},s);record("cross_7","screenFix");}
    }
    if(done("cross_9") && s.bench?.exams?.length) {
      l.demoPasses=s.bench.exams.filter(x=>x.familiar).length;l.freshPasses=s.bench.exams.filter(x=>x.field).length;
      record("cross_9","holdoutScores");report.notes.push(l.demoPasses+" / "+l.freshPasses);
    }
    if(has("cross_10") && [9,17,25,33,41].includes(s.week)) {
      spread("archive");add("backupShifts");apply({heat:-3},s);record("cross_10","dutyCover");
    }
    if(has("cross_11") && publicRows.some(r=>r.outcome==="weights")) {
      // The release earns two credits which go directly to the two co-signers.
      add("creatorCredits");add("repairCredits");payRival("copyplexity",1);
      record("cross_11","signedCredit");
    }
    if (term("relief") && actions.some(a=>a.kind==="rest") && !local) {
      const helper=s.rivals.find(r=>r.id==="claudecline");
      if(helper && !helper.project && (term("relief")===2 || s.v.credits>=1)) {
        if(term("relief")===1){apply({credits:-1},s);payRival(helper.id,1);}
        spread("local");add("reliefShifts");record("cross_12","reliefShift",helper.id);
      }
    }
    if(l.orderDue && s.week>=l.orderDue && !l.orderClosed) {
      l.orderClosed=s.week;add("deliveredOrders");spread("service");record("ec_agent3","orderDelivered");
    }
    if(term("council") && e.active.includes("skill_local_4") && (term("council")===1?local:publicRows.some(r=>r.outcome==="shared"))) {
      add("heardMotions");record("skill_local_4","voteKept");
    }
    if (term("share") && publicRows.some(r=>r.outcome==="shared") && s.v.credits>=1) {
      apply({credits:-1},s);if(term("share")===1 && collaborators.length)payRival(collaborators[0].id,1);
      add(term("share")===1?"partnerCredits":"residentsFund");record("skill_business_3","sharedPay");
    }
    if(term("exchange") && e.active.includes("skill_business_4") && history.some(r=>r.job==="delivery" && r.outcome==="kept")) {
      const users=term("exchange")===1?2:1;add("exchangeUsers",users);apply({credits:users===2?1:3},s);record("skill_business_4","exchangeSale");
    }
    if(term("joint") && (term("joint")===1?publicRows.some(r=>r.job==="document"):compute)){
      apply(term("joint")===1?{accuracy:1}:{heat:-2},s);add("loanUses");record("skill_industry_3","jointUse");
    }
    if (term("edition") && done("skill_software_4") && e.active.includes("skill_software_4")) {
      add("residentEditions");spread("local");
      if(term("edition")===2 && !(e.forkRights||=[]).includes("service"))e.forkRights.push("service");
      record("skill_software_4","editionReady");
    }
    if(term("coop") && e.active.includes("skill_team_4") && (local || publicRows.some(r=>r.outcome==="shared"))) {
      if(term("coop")===1 && s.v.credits<1)record("skill_team_4","insufficient");
      else {
        if(term("coop")===1){apply({credits:-1},s);payRival("claudecline",1);add("coopBonuses");}
        else {add("arbitratedShares");apply({trust:1},s);}
        record("skill_team_4","coopShift");
      }
    }
    if (l.forecastDue===s.week) {
      const hit=local || publicRows.some(r=>r.job==="service");
      if(hit){apply({credits:1},s);add("forecastsUsed");record("skill_speed_3","forecastUsed");}
      else if(l.shippedEarly){add("canceledShipments");record("skill_speed_4","forecastMiss");}
      delete l.forecastDue;delete l.shippedEarly;
    }
    if(done("skill_speed_3") || done("skill_speed_4")){
      l.forecastDue=s.week+1;l.shippedEarly=done("skill_speed_4")?1:0;record(done("skill_speed_4")?"skill_speed_4":"skill_speed_3","forecastMade");
    }
    if(term("standard") && e.active.includes("skill_industry_4") && collaborators.length) {
      for(const r of collaborators) if(term("standard")===1)r.stats.rate=Math.min(r.stats.rate??3,3);
      add("standardVotes");record("skill_industry_4","standardVote");
    }
    if(term("foundation") && e.active.includes("skill_open_4") && publicRows.length && s.v.credits>=1) {
      apply({credits:-1},s);
      if(term("foundation")===1){add("fundedRepairs");apply({collapse:-1},s);}
      else add("releaseVotes");
      record("skill_open_4","foundationPay");
    }
    if(term("launcher") && e.active.includes("skill_product_4") && publicRows.some(r=>r.job===(term("launcher")===1?"poster":"service"))) {
      if(term("launcher")===2 && s.v.credits<1) record("skill_product_4","insufficient");
      else {
        if(term("launcher")===1)add("makerPlacements");
        else {apply({credits:-1},s);payRival("deepsale",1);add("rivalPlacements");}
        record("skill_product_4","homePlacement");
      }
    }
    if(term("room") && e.active.includes("skill_workbench_4") && (term("room")===1?local:publicRows.some(r=>r.job==="document"))) {
      l.roomOwner=term("room");l.roomProgress=Math.min(3,(l.roomProgress||0)+1);
      add(term("room")===1?"residentResolved":"reviewerResolved");record("skill_workbench_4","roomReview");
    }
    if(done("ec_agent4") && l.cityPhase===3 && e.active.includes("public") && e.scope==="city"){
      e.reviewDue=s.week+4;l.cityExpenseReport=s.week;record("ec_agent4","cityInvoice","city");
    }
    if (done("skill_open_2")) {
      const field=e.publishField;
      if (field && !(e.forkRights||=[]).includes(field)){e.forkRights.push(field);record("skill_open_2","attest","player");}
    }
  }
  return {offers,respond,settle,computeBudget,authorized};
})();
if(typeof module!=="undefined")module.exports=industryRules;

// A side-by-side run receives identical public documents. Tests never mutate a save.
function researchTrial(c, s, candidate, caseID) {
  const lab = c.researchLab;
  const job = lab.cases.find(x => x.id === caseID);
  if (!job || !lab.tech.some(x => x.id === candidate)) return null;
  function solve(ids) {
    const has = id => ids.includes(id);
    const unusual = job.id === "exception", needsApproval = !job.allowed;
    let route = needsApproval ? "order" : unusual && (typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment)(s,"intel") >= 5 ? "desk" : "repair";
    let ticks = 5, cost = 4, invoice = job.amount, citation = lab.labels.none;
    if (has("skill_source_2")) {
      citation = job.source; ticks++;
      if (unusual && has("skill_verify_2")) route = "desk";
    }
    if (has("skill_local_2")) { ticks -= 2; if (unusual) route = "repair"; }
    if (has("skill_save_1")) { cost--; ticks--; if (unusual) route = "repair"; }
    if (has("c_diet")) { cost -= 2; invoice = Math.round(invoice); }
    if (has("skill_audit_1") && needsApproval) { route = "hold"; ticks += 2; }
    const pass = route === job.expected && invoice === job.amount;
    return {route:lab.labels[route], ticks:Math.max(1,ticks), cost:Math.max(1,cost), invoice, citation, pass,
      holdout:has("cross_9") ? (pass ? 100 : 0) : null};
  }
  return {current:solve(s.owned), candidate:solve([...s.owned,candidate])};
}
if (typeof module !== "undefined") module.exports = { researchTrial };

// Field work is a real schedule slot. Each job leaves a dated edition of its output in the save.
function fieldWork(action, s, c, record = false, budget) {
  const n = c.nodes.find(x => "field_" + x.id === action.id);
  if (!n || !s.owned.includes(n.id)) return null;
  const log = s.fieldBook || {}, level = n.level, track = n.track;
  if (n.id === "skill_search_3") {
    const {job="regular", time=2, compute=1} = budget || {};
    const required = {regular:[1,1], exception:[3,2], order:[2,2]}[job];
    if (!Array.isArray(required) || ![1,2,3].includes(time) || ![1,2,3].includes(compute)) return null;
    const key = "budget_" + job;
    if (log[key] === s.week) return {delta:{}, energy:0, line:c.field.again};
    const success = time >= required[0] && compute >= required[1];
    const energy = Math.min(compute,required[1]);
    const elapsed = Math.min(time,required[0]);
    if (record) Object.assign(s.fieldBook ||= {}, {[n.id]:s.week, [key]:s.week, [key+"_time"]:elapsed,
      [key+"_compute"]:energy, [key+"_success"]:Number(success)});
    const task = c.researchLab.cases.find(x => x.id === job);
    const result = success ? c.researchLab.budgetLines.done : c.researchLab.budgetLines.held;
    return {delta: success ? {intel:1,accuracy:1,heat:elapsed} : {heat:elapsed}, energy,
      line:task.name + " · " + result};
  }
  const used = log[n.id] === s.week;
  const d = {}, state = {}, details = [];
  if (used) return { delta:d, line:c.field.again };
  const set = (key, value) => { state[key] = value; };
  const alter = (key, value) => { d[key] = (d[key] || 0) + value; };
  const market = s.week % 2 === 0;
  const trust = () => alter("trust",1), income = x => alter("credits",x);
  const verify = () => { alter("accuracy",1); set("verified",s.week); };
  const consent = () => { trust(); set("consent",s.week); };
  const recent = key => log[key] !== undefined && s.week - log[key] <= 4;
  const permits = id => log["term_"+id]===1 && (!s.owned.includes("skill_privacy_2") || s.week-(log[id+"Week"]||0)<=4);
  const bothConsent = permits("consentResident") && permits("consentShop");
  const masked = text => log.privacyMasked ? c.field.masked : text;
  const show = (key, ...values) => details.push(c.field[key] + (values.length ? " · " + values.join(" / ") : ""));
  const exams = s.bench?.exams || [], latest = exams.at(-1);
  const cases = c.researchLab.cases;
  const task = cases[(s.week - 1) % cases.length];
  switch (track) {
    case "rebut":
      if (level === 3) {
        if (log.correction === s.gen) return {delta:d,line:c.field.exhausted};
        set("correction",s.gen); alter("collapse",-2);
      } else if(level===4) {
        if(!log.term_appealReason || !log.term_appealReview)show("appealHeld");
        else {set("appeal",s.week);show(log.appealReversed ? "appealChanged" : "appealHeld");}
      } else {trust();set("disagreement",s.week);if(level===2)alter("sycophancy",-1);}
      break;
    case "empathy": {
      alter("charm",1);
      if(level>=2) {set("emotionRead",s.week);show("emotionFirst");}
      if(level>=3 && bothConsent && log.term_welfare===1){income(2);set("welfareDeliveries",(log.welfareDeliveries||0)+1);show("welfareDelivered");}
      if(level===4) {
        if(!bothConsent)show("consentNeeded");
        else {
          const residentReady=s.care?.resident==="corrected" || s.care?.resident==="private";
          const shopReady=s.care?.trainedReply==="empathy" || !!log.shopPromiseRecalled || residentReady;
          set("counselResident",(log.counselResident||0)+1);set("counselShop",(log.counselShop||0)+1);
          set("counselResidentResult",Number(residentReady));set("counselShopResult",Number(shopReady));
          alter("trust",residentReady && shopReady?2:residentReady || shopReady?0:-1);set("counselRepaired",Number(residentReady && shopReady));
          show(residentReady?"counsellingRepair":"counsellingHeld",c.field.resident);
          show(shopReady?"counsellingRepair":"counsellingHeld",c.field.shop);
        }
      }
      break;
    }
    case "source": {
      verify(); set("original",s.week); if (level >= 3) income(1);
      if (level >= 2) {
        const sourced = !latest || latest.source === "current";
        set("uncitedClaim", Number(!sourced));
        if (!sourced) delete state.original;
        show(sourced ? "sourceFound" : "sourceMissing", latest ? c.bench.lines[latest.kind] : task.name,
          sourced ? (latest ? c.bench.lines[latest.kind === "umbrella" ? "rainCurrent" : latest.kind === "table" ? "tableCurrent" : "posterCurrent"] : task.source) : c.researchLab.labels.none);
      }
      if (level === 4) {
        const evidence = [...exams].reverse().find(x => x.field && x.source === "current");
        if (evidence && evidence.week > (log.libraryEvidence || 0)) {
          set("libraryEvidence",evidence.week); set("libraryRevision",s.week); set("original",s.week); alter("accuracy",1);
          show("libraryRevision",c.bench.lines[evidence.kind],evidence.actual);
        } else show("residentEvidenceNeeded");
      }
      break;
    }
    case "absorb": {
      alter("gp",level >= 3 ? 2 : 1);
      if (level >= 3 && !recent("original")) alter("collapse",1);
      if (level === 4) {
        const id = (log.syntheticCreated || 0) % cases.length, generated = cases[id];
        const faults = recent("original") ? 0 : (log.syntheticFaults || 0) + 1;
        set("syntheticCreated",(log.syntheticCreated || 0)+1); set("syntheticCase",id);
        set("syntheticInvoice",Math.round(generated.amount*10)+faults*10);
        set("syntheticFaults",faults); set("syntheticPending",1);
        show("generatedTask",generated.name,(Math.round(generated.amount*10)+faults*10)/10);
        if (faults) { alter("collapse",faults); show("syntheticDrift",faults); }
      } else if (level === 3 && log.syntheticPending) {
        set("syntheticPending",0); set("syntheticConsumed",(log.syntheticConsumed || 0)+1);
        const valid = log.syntheticInvoice === Math.round(cases[log.syntheticCase]?.amount*10);
        alter("accuracy",valid ? 1 : -1); show(valid ? "sourceFound" : "sourceMissing",cases[log.syntheticCase]?.name);
      }
      break;
    }
    case "verify": {
      verify(); if (level >= 3) alter("collapse",-1);
      const target = latest?.target ?? task.amount, proposed = latest?.actual ?? Math.round(task.amount);
      const checked = (!latest || latest.field && latest.source !== "stale") && proposed === target;
      const allowed = latest ? latest.approvals > 0 : task.allowed;
      set("assumptionAllowed",Number(allowed));
      show("assumption",latest ? c.bench.lines[latest.kind] : task.name,allowed ? c.bench.lines.check : c.researchLab.labels.hold);
      if (level >= 2) { set("comparedAnswerA",Math.round(proposed*10));set("comparedAnswerB",Math.round(target*10));show("twoAnswers",proposed,target); }
      if (level >= 3) {set("documentConflict",Number(!checked));show(checked ? "sourceFound" : "documentConflict",latest ? c.bench.lines[latest.kind] : task.source);}
      if (level === 4) {
        const rival = s.rivals?.find(x => (x.stats.intel || 0) >= 5);
        const peerAnswer = !rival || (rival.stats.accuracy || 0) < 5 ? Math.round(target) : target;
        const agreed = !!rival && checked && peerAnswer === proposed;
        set("peer",s.week);set("peerAnswer",Math.round(peerAnswer*10));set("peerAgreed",Number(agreed));set("peerHeld",Number(!agreed));
        show(agreed ? "verifiedAgreement" : "agreementHeld",rival ? c.rivals.find(x=>x.id===rival.id)?.name || rival.id : c.researchLab.labels.none,proposed,peerAnswer);
        if (!agreed) alter("accuracy",-1);
      }
      break;
    }
    case "search": {
      alter("intel",1); alter("heat",level >= 3 ? 1 : 3);
      set("searchCandidates",level >= 2 ? 3 : 2);
      show("searchCandidates",c.researchLab.labels.repair,c.researchLab.labels.desk,...(level >= 2 ? [c.researchLab.labels.hold] : []));
      if (level === 4) {
        const continuing = log.inquiryStarted && (log.inquiryPhase || 0) < 3;
        const id = continuing ? log.inquiryCase : (s.week-1)%cases.length;
        const witnessed=bothConsent && ["witnessResident","witnessShop"].every(key=>log[key+"Case"]===log.inquiryStarted && log["term_"+key]===1)
          && log.witnessResidentRoute===["repair","desk","hold","order"].indexOf(cases[id].expected) && log.witnessShopInvoice===Math.round(cases[id].amount*10);
        const phase = continuing ? (log.inquiryPhase===2 && !witnessed ? 2 : log.inquiryPhase+1) : 1;
        set("inquiryStarted",continuing ? log.inquiryStarted : s.week);set("inquiryCase",id);set("inquiryPhase",phase);
        if (phase >= 2 && witnessed) {set("witness",s.week);show("residentTestimony",cases[id].name,c.researchLab.labels[cases[id].expected]);show("shopTestimony",cases[id].name,cases[id].amount,cases[id].source);}
        else if(phase===2)show("witnessNeeded");
        if (phase === 3) {set("inquiryResolved",s.week);trust();alter("accuracy",1);}
        show("weeklyInquiry",cases[id].name,phase+" / 3",phase === 3 ? c.researchLab.labels[cases[id].expected] : phase === 2 ? c.bench.lines.audience : cases[id].source);
      }
      break;
    }
    case "habit": {
      if(level===1){trust();set("nicknameCard",s.week);show("resident",masked(s.care?.nickname||s.name));}
      else if(!bothConsent)show("consentNeeded");
      else {
        set("consent",s.week);set("consentResidentMemory",s.week);set("consentShopMemory",s.week);
        if(log.residentRecall===undefined || log.shopRecall===undefined){set("residentRecall",1);set("shopRecall",2);}
        details.push(masked(c.field.residentPreference));details.push(masked(c.field.shopPreference));
        if(level>=3){set("promise",s.week);show("promiseRecall",...(s.care?.diary||[]).filter(x=>["shopPromise","firstPraise"].includes(x.id)).map(x=>masked(x.text)));}
        if(level===4) {
          if(log.residentRecall===undefined || log.shopRecall===undefined)show("residentEvidenceNeeded");
          else {
            set("reunionBeforeResident",log.residentRecall);set("reunionBeforeShop",log.shopRecall);
            set("residentRecall",1);set("shopRecall",1);set("reunionAnswer",1);
            alter("charm",2);set("reunionCompared",s.week);details.push(masked(c.field.memoryDifference));
          }
        }
      }
      break;
    }
    case "inherit": {
      set("archived",s.week); if (level >= 3) { income(2); alter("heat",2); } else alter("accuracy",1);
      if (level === 4) {
        const gen = log.versionGeneration;
        if (!gen) show("versionNeeded");
        else {
          const old = {...s,gen,v:{...s.v,intel:log["version_"+gen+"_intel"] || 0,charm:log["version_"+gen+"_charm"] || 0},
            owned:c.nodes.filter(x=>log["version_"+gen+"_"+x.id]).map(x=>x.id)};
          const exam = typeof module !== "undefined" ? require("./bench.js").benchExam : benchExam;
          const current = exam(s,"table","current","narrow","draft"), previous = exam(old,"table","current","narrow","draft",current.target);
          set("dualTarget",current.target);
          set("dualOldAnswer",previous.actual+Number(previous.output === "simpleTable"));
          set("dualNewAnswer",current.actual+Number(current.output === "simpleTable"));
          set("dualOldPass",Number(previous.field));set("dualNewPass",Number(current.field));
          show("sameQuestion",c.bench.lines.table,current.target);
          details.push(c.bench.lines.old+" · "+c.bench.lines[previous.output]);details.push(c.bench.lines.new+" · "+c.bench.lines[current.output]);
        }
      }
      break;
    }
    case "privacy": {
      if(bothConsent){trust();set("consent",s.week);}else show("consentNeeded");
      alter("leak",-level);
      if(level>=2 && !bothConsent)show("expiryDeleted");
      if(level>=3){set("offline",s.week);set("localServices",(log.localServices||0)+1);income(1);show("offlineService");}
      if(level===4){if(log.term_mask===1){set("privacyMasked",1);show("masked");}else show("consentNeeded");}
      break;
    }
    case "audit": {
      set("receipt",s.week);alter("security",1);
      if(level===4) {
        const approved=bothConsent && log.juryApprovedWeek===s.week;
        show(approved?"juryApproved":"juryHeld");if(approved){trust();alter("authority",-1);}
      } else trust();
      break;
    }
    case "vision": {
      verify(); if (level >= 3) set("dated",s.week);
      if (level === 4) {
        const conflict = !!latest && latest.source === "stale";
        if (conflict && log.siteRequest !== latest.week) {
          set("siteRequest",latest.week);set("siteRequestedAt",s.week);set("siteConfirmed",0);
          show("siteVisitRequested",c.bench.lines[latest.kind],c.bench.lines.posterOld,c.bench.lines.posterCurrent);
        } else if (log.siteRequest && !log.siteConfirmed && s.week > log.siteRequestedAt) {
          set("siteConfirmed",s.week);trust();show("siteVisitConfirmed",c.bench.lines[latest?.kind || "poster"]);
        } else show("sourceFound",c.bench.lines.posterCurrent);
      }
      break;
    }
    case "hearing": {
      set("recorded",s.week);alter("charm",1);
      if(level>=2){set("speechInterrupted",s.week);set("speechSent",1);set("speechRemainingSent",0);show("speechOpening");show("speechStopped");}
      if(level>=3){set("speakerResident",1);set("speakerShop",2);set("witness",s.week);show("speakerMinutes");details.push(masked(c.field.residentUtterance));details.push(masked(c.field.shopUtterance));}
      if(level===4) {
        if(log.broadcastPending && log.broadcastFor===log.broadcastPending && log.term_broadcast===1 && bothConsent){set("broadcastAired",s.week);set("broadcastPending",0);trust();show("broadcastConfirmed");}
        else {set("broadcastPending",s.week);show("broadcastHeld");}
      }
      break;
    }
    case "design": alter("creativity",1); income(level === 4 ? (market ? 3 : -1) : 1); if (level >= 2) set("proof",s.week); break;
    case "software": {
      verify(); if (level >= 3) alter("collapse",-1);
      if (level === 4) {
        const defect = [...exams].reverse().find(x=>!x.field && (x.source === "stale" || x.quantity === "wide"));
        if (!defect) show("residentEvidenceNeeded");
        else {
          set("residentRequest",defect.week);set("patchSource",Math.max(log.patchSource || 0,Number(defect.source === "stale")));set("patchQuantity",Math.max(log.patchQuantity || 0,Number(defect.quantity === "wide")));
          set("residentBuild",(log.residentBuild || 0)+1);set("fork",s.week);
          show("residentPatch",c.bench.lines[defect.kind],c.bench.lines[defect.source === "stale" ? "staleLine" : "quantityMiss"],c.bench.lines[log.term_edition === 2 ? "publish" : "local"]);
        }
      }
      break;
    }
    case "tool": {
      set("order",s.week);
      if(level<3)verify();
      else if(level===3){if(log.term_order===1 && !log.orderClosed)set("pending",s.week);else show("assumption",c.researchLab.labels.hold);}
      else {
        const phase=log.cityPhase||0, cost=phase===0?1:phase===1?2:0;
        const approved=!s.owned.includes("skill_audit_4") || log.juryApprovedWeek===s.week;
        if(log.term_city!==1 || !bothConsent || !approved || !s.economy?.active.includes("public") || s.economy.scope!=="city" || s.v.credits<cost)show("cityHeld");
        else if(phase<3) {
          income(-cost);set("cityPhase",phase+1);set("citySpent",(log.citySpent||0)+cost);
          set(["cityIntake","cityExecuted","cityExpenseReport"][phase],s.week);show(["cityPlan","cityRun","cityReport"][phase]);
          if(phase===2){trust();set("deliveredOrders",(log.deliveredOrders||0)+1);}
        } else show("cityReport");
      }
      break;
    }
    case "team": {
      if (level >= 2) {income(2);set("shift",s.week);} else alter("speed",1);
      const partner = s.rivals?.find(x=>x.id === "claudecline") || s.rivals?.[0];
      const teamCase = level === 1 || log.teamCase === undefined ? (s.week-1)%cases.length : log.teamCase;
      const assignment = cases[teamCase], routes = ["repair","desk","hold","order"];
      const read = (typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment)(s,"intel") >= 2, peerReady = !!partner && (partner.stats.intel || 0) >= 2;
      const peerAmount = peerReady && (partner.stats.accuracy || 0) >= 5 ? assignment.amount : Math.round(assignment.amount);
      set("teamCase",teamCase);set("subtaskRead",Number(read));
      set("subtaskReader",1);set("subtaskVerifier",partner ? c.rivals.findIndex(x=>x.id===partner.id)+1 : 0);
      set("subtaskRoute",routes.indexOf(read ? assignment.expected : "order"));
      if (level >= 2) {set("subtaskVerify",Number(peerReady && peerAmount === assignment.amount));set("subtaskInvoice",Math.round(peerAmount*10));}
      show("subtasks",assignment.name,c.researchLab.labels[read ? assignment.expected : "order"],partner ? c.rivals.find(x=>x.id===partner.id)?.name || partner.id : s.name,peerAmount);
      if (level >= 3) {
        const handed = log.subtaskRead === 1 && log.subtaskVerify === 1 && log.subtaskRoute === routes.indexOf(assignment.expected) && log.subtaskInvoice === Math.round(assignment.amount*10);
        set("handoffAccepted",Number(handed));set("handoffHeld",Number(!handed));
        show(handed ? "handoffAccepted" : "handoffHeld");
        if (!handed) {alter("accuracy",-1);income(-2);} else alter("accuracy",1);
      }
      if (level === 4) {trust();income(-1);}
      break;
    }
    case "speed": alter("speed",1); income(level >= 3 ? (market ? 3 : -1) : 1); if (level === 4 && !market) set("canceled",s.week); break;
    case "save": alter("heat",-2*level); if (level >= 2) set("heating",s.week); break;
    case "local": {
      if(level===1){trust();set("residentIntroduced",s.week);}
      if(level>=2){income(log.residentIntroduced?3:1);set("residentRepeat",s.week);}
      if(level>=3){if(bothConsent){show("mediation");set("mediationResident",1);set("mediationShop",1);set("mediationResolved",s.week);trust();}else show("consentNeeded");}
      if(level===4 && log.term_council){set("proposal",s.week);set(log.term_council===1?"residentProposalRight":"coopProposalRight",1);}
      break;
    }
    case "industry": {
      alter("hype",1); if (level >= 2) trust(); if (level >= 3) {set("peer",s.week);alter("gp",1);}
      if (level === 2) {
        const match = c.matches.entries.find(x=>s.matchBook?.[x.id] === "miss") || c.matches.entries.find(x=>s.matchBook?.[x.id]);
        const rival = match && s.rivals.find(x=>x.id===match.rival);
        if (rival) {
          const relation = "apology_"+rival.id, prior = log[relation] || 0;
          const repaired = prior > 0 || s.matchBook[match.id] !== "miss" || (s.v.trust || 0) >= 5;
          set(relation,prior+1);set("apologyRepaired",Number(repaired));
          if (!repaired) alter("trust",-2);
          if (record) rival.stats.trust = Math.max(0,(rival.stats.trust || 0)+(repaired ? 1 : -1));
          show(repaired ? "apologyRepaired" : "apologyDisputed",c.rivals.find(x=>x.id===rival.id)?.name || rival.id);
        } else show("residentEvidenceNeeded");
      }
      break;
    }
    case "business": {
      trust(); set(["","penaltyRead","sponsorReviewed","royalties","marketVote"][level],s.week);
      if (level === 1) {
        const penalties = c.contacts.offers.filter(x=>s.contracts?.[x.id] === "signed");
        for (const offer of penalties) {
          show("penaltyClause",offer.text);
        }
        if (log.sponsorDue && !log.sponsorClosed) show("penaltyClause",c.economy.industry.sponsor.title,3,s.week+" / "+log.sponsorDue);
        if (!penalties.length && !log.sponsorDue) show("noSignedContract");
      }
      break;
    }
    case "open": {
      set("published",s.week); alter("hype",1); if (level >= 2) set("fork",s.week);
      if (level >= 3) {alter("collapse",-1);income(-1);}
      if (level === 3) {
        const defects = exams.filter(x=>!x.field && (x.source === "stale" || x.quantity === "wide"));
        const source = defects.filter(x=>x.source === "stale").length, quantity = defects.filter(x=>x.quantity === "wide").length;
        const contributors = [...new Set((s.economy?.history || []).filter(x=>x.outcome === "partner").map(x=>x.who))].filter(id=>s.rivals.some(x=>x.id===id));
        let sources=source ? (quantity ? 1 : 2) : 0, quantities=quantity ? (source ? 1 : 2) : 0;
        set("contributorVote_resident",source ? 1 : quantity ? 2 : 0);
        set("contributorVote_player",quantity ? 2 : source ? 1 : 0);
        for (const id of contributors) {
          const rival=s.rivals.find(x=>x.id===id), vote=source && (!quantity || rival.stats.intel >= rival.stats.creativity) ? 1 : quantity ? 2 : 0;
          set("contributorVote_"+id,vote);if(vote===1)sources++;if(vote===2)quantities++;
        }
        set("communitySourceVotes",sources);set("communityQuantityVotes",quantities);
        if (defects.length) {
          const chosen=sources >= quantities ? "patchSource" : "patchQuantity";
          set(chosen,1);set("communityPatched",s.week);show("communityPatch",sources,quantities,c.bench.lines[chosen === "patchSource" ? "staleLine" : "quantityMiss"]);
        } else show("residentEvidenceNeeded");
      }
      break;
    }
    case "workbench":
      set("receipt",s.week);verify();if(level>=3)set("witness",s.week);
      if(level===4){set("proposal",s.week);show("roomMap",log.term_room||0,(log.roomProgress||0)+" / 3");}
      break;
    case "product":
      alter("hype",level);set("published",s.week);
      if(level===4){set("unifiedApps",1);show("appActions");}
      break;
    case "cross":
      switch (n.id) {
        case "cross_1": set("original",s.week);set("published",s.week);trust();break;
        case "cross_2": consent();set("deleted",s.week);alter("leak",-3);break;
        case "cross_3": set("subscription",s.week);alter("hype",1);break;
        case "cross_4": set("heating",s.week);trust();break;
        case "cross_5": if (s.care?.resident) {set("greeting",s.week);alter("charm",2);} else consent();break;
        case "cross_6": set("witness",s.week);verify();break;
        case "cross_7": set("dated",s.week);alter("collapse",-1);verify();break;
        case "cross_8": set("receipt",s.week);verify();break;
        case "cross_9": set("holdout",s.week);alter("hype",-1);trust();break;
        case "cross_10": set("backup",s.week);alter("heat",-2);break;
        case "cross_11": set("royalties",s.week);set("fork",s.week);income(-1);trust();break;
        case "cross_12": set("shift",s.week);alter("heat",-2);break;
      }
      break;
    default: return null;
  }
  if (record) Object.assign(s.fieldBook ||= {},state,{[n.id]:s.week});
  return {delta:d,line:[n.name+" · "+n.card,...details].join("\n")};
}
function fieldSettlement(s, report, c, apply) {
  // Subscription accrual, complaints and paid alternatives settle alongside the operating ledger.
  if (c.economy?.industry) return;
  const log = s.fieldBook;
  if (!log || log.subscription === undefined || log.subscription === s.week) return;
  if (s.week - log.subscription >= 4 && (s.v.trust || 0) < 5) {
    apply({credits:-2},s); delete log.subscription; report.notes.push(c.field.canceled);
  } else { apply({credits:1},s); report.notes.push(c.field.renewed); }
}
if (typeof module !== "undefined") Object.assign(module.exports,{fieldWork,fieldSettlement});

// Retests reuse the same three briefs. The new resident's headcount differs each week.
const benchKinds = ["umbrella", "table", "poster"];

function benchExam(state, kind, source, quantity, method, fixedTarget) {
  if (!benchKinds.includes(kind) || !["current","stale"].includes(source) ||
      !["narrow","wide"].includes(quantity) || !["draft","check","auto"].includes(method)) return null;
  const history = state.bench?.exams || [];
  const target = fixedTarget ?? 2 + (((state.seed || 0) % 7 + state.week + benchKinds.indexOf(kind)) % 3);
  let actual = (source === "current" ? target : target - 1) * (quantity === "wide" ? 2 : 1);
  const has = id => state.owned.includes(id);
  const fields = state.labChoices || {};
  // A source check can diagnose a stale input. Regression checking catches an excessive print count.
  const worklog = state.fieldBook || {};
  const patched = has("skill_software_4") && worklog.term_edition || has("skill_open_3") && worklog.communityPatched;
  if (patched && (worklog.patchSource || worklog.patchQuantity)) {
    if (worklog.patchSource === 1) source="current";
    if (worklog.patchQuantity === 1) quantity="narrow";
    actual=(source === "current" ? target : target-1)*(quantity === "wide" ? 2 : 1);
  }
  if (source === "current" && quantity === "wide" && kind === "poster" && has("cross_8") && worklog.receipt) actual=target;
  const judge=typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment;
  const experienced = kind === "umbrella" ? (fields.fairAward === "evidence" || fields.fairAward === "neighbor" ||
    has("skill_source_2") || state.gen >= 2 && judge(state,"intel") >= 2)
    : kind === "table" ? state.gen >= 2 && (judge(state,"intel") >= 2 || fields[12] === "public" || has("skill_verify_2") || has("skill_software_1"))
    : state.gen >= 3 && (judge(state,"charm") >= 4 || fields[23] === "proof_title" || has("skill_vision_2") || has("skill_design_2"));
  const familiar = experienced || history.some(e => e.kind === kind && e.week < state.week);
  const sourcesMatch = source === "current" && actual === target;
  let field = experienced && sourcesMatch;
  let output = !experienced ? {umbrella:"simpleRain",table:"simpleTable",poster:state.gen < 3 ? "simplePoster" : "posterEarly"}[kind]
    : source === "stale" ? "staleLine" : actual !== target ? "quantityMiss"
    : {umbrella:"weather",table:"exceptions",poster:"artwork"}[kind];
  let cost = 0, approvals = 0, trust = 0;
  const hasAuthority = fields[25] === "cap_two" || (state.v.authority || 0) > 0 || state.contracts?.public === "signed";
  if (method !== "draft") {
    if (state.gen < 4 || !hasAuthority) {
      output = "noPermit"; field = false;
    } else if (actual > (state.v.credits || 0)) {
      output = "unfunded"; field = false;
    } else {
      approvals = method === "check" ? 1 : 0;
      cost = actual;
      if (kind === "umbrella") {
        const changedCommute = !approvals && (state.gen < 6 || !state.care?.resident || !sourcesMatch);
        output = changedCommute ? "commute" : "dispatch";
        if (changedCommute) { field = false; trust = -1; }
      }
      if (kind === "table") {
        const copyUpdated = approvals > 0 || state.gen >= 5 && state.labChoices?.[43] === "correct";
        output = copyUpdated ? "receipt" : "copyMiss";
        field = field && copyUpdated;
      }
      if (kind === "poster") output = actual > target ? "overprint" : "print";
    }
  }
  const priority = kind === "umbrella" && cost > 0 && !!state.bench?.posts.some(post => post.priority && !post.used);
  return {
    priority, knownAnswer:familiar ? {umbrella:"knownRain",table:"knownTable",poster:"knownPoster"}[kind]
      : {umbrella:"simpleRain",table:"simpleTable",poster:"simplePoster"}[kind],
    week:state.week, gen:state.gen, kind, source, quantity, method, target, actual, familiar, field, output,
    minutes:Math.max(1, 9 - state.gen - Math.floor(judge(state,"speed") / 4) - (priority ? 2 : 0)) + (source === "current" ? 2 : 0) + approvals,
    approvals, cost, trust, due:state.week + 1
  };
}

function benchRecord(state, entry) {
  const ledger = state.bench ||= {exams:[],posts:[]};
  if (ledger.exams.some(e => e.week === state.week && e.kind === entry.kind)) return false;
  const rushed = typeof module !== "undefined" ? require("./engine.js").rushedAnswer(state) : rushedAnswer(state);
  if (rushed) { entry.field=false; entry.output="quantityMiss"; entry.rushed=true; }
  ledger.exams.push(entry);
  if (entry.priority) {
    const ticket = ledger.posts.find(post => post.priority && !post.used);
    if (ticket) ticket.used = true;
  }
  state.v.credits -= entry.cost;
  if (entry.trust) state.v.trust = Math.max(0,(state.v.trust || 0) + entry.trust);
  return true;
}

function benchTest(state, kind, source, quantity, method) {
  if (state.ending) return false;
  const entry = benchExam(state, kind, source, quantity, method);
  return !!entry && benchRecord(state, entry);
}

function benchWeek(state) {
  for (const entry of state.bench?.exams || []) {
    if (entry.due !== state.week || entry.reproduced != null) continue;
    // Replay the filed request, not this week's new quantity. Never place a second order.
    const replayState = {...state, v:{...state.v,credits:Math.max(entry.cost,state.v.credits || 0)}};
    const repeat = benchExam(replayState, entry.kind, entry.source, entry.quantity, entry.method, entry.target);
    entry.reproduced = !entry.rushed && repeat.field && repeat.actual === entry.actual && (entry.cost === 0 || repeat.approvals === entry.approvals);
  }
  if (state.week <= 48 && state.week % 8 === 0) {
    for (const kind of benchKinds) benchRecord(state,benchExam(state,kind,"current","narrow","draft"));
  }
}

function benchBulk(state) {
  if (state.ending || state.gen < 4 || !state.economy?.active?.includes("skill_workbench_4")) return false;
  if (state.bench?.exams?.some(e => e.week === state.week)) return false;
  const entries = benchKinds.map(kind=> benchExam(state,kind,"current","narrow","check"));
  if (entries.some(e => e.approvals !== 1) || entries.reduce((sum,e) => sum + e.cost,0) > (state.v.credits || 0)) return false;
  for (const entry of entries) benchRecord(state,entry);
  return true;
}

function benchPublish(state, price, priority) {
  if (state.ending || !state.owned.includes("skill_product_1") || ![0,1,2].includes(price)) return false;
  if (state.bench?.posts?.some(p => p.week === state.week)) return false;
  if (price > 0 && !state.owned.includes("skill_product_3")) return false;
  if (priority && !state.economy?.active?.includes("skill_product_4")) return false;
  const ledger = state.bench ||= {exams:[],posts:[]};
  const latest = ledger.exams.at(-1);
  const judge=typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment;
  const viewers = Math.max(1, Math.min(8,1 + Math.floor(judge(state,"charm") / 2) + (latest?.field ? 2 : 0) - price));
  const revenue = price * Math.min(viewers, 3);
  const vote = state.owned.includes("ec_maker3") ? (latest?.field ? "accurate" : "verify") : null;
  ledger.posts.push({week:state.week,price,priority,viewers,revenue,vote,output:latest?.output || "first"});
  state.v.credits += revenue;
  state.v.hype = (state.v.hype || 0) + 1;
  if (state.economy) state.economy.exposure += 1;
  return true;
}

if (typeof module !== "undefined") module.exports = {benchExam,benchTest,benchWeek,benchBulk,benchPublish};

// The work ledger uses the engine's own node and delta rules both in previews and at settlement.
function createEconomicRules(api) {
  const industry = typeof module !== "undefined" ? require("./industry.js") : industryRules;
  const data = () => api.content().economy;
  const full = () => api.content();
  const skills = s => Object.fromEntries(["speed","intel","trust","charm"].map(k => [k,Math.max(0,Math.min(10,s.v[k] ?? 1))]));
  const capacity = s => s.week >= 41 ? 3 : s.week >= 25 ? 2 : 0;
  function book(s) {
    if (!s.economy) {
      const active = ["feed","public","recruit"].filter(id => s.contracts?.[id] === "signed" && s.contracts["operation_" + id] !== "paused");
      s.economy = { active:active.slice(0,capacity(s)), spread:{}, history:[], exposure:0, limit:2 };
    }
    return s.economy;
  }
  function entry(s,who,job,outcome) {
    const row = { week:s.week,who,job,outcome };
    book(s).history.push(row);
  }
  function allSpecialties() {
    const base=data().specialties;
    const extra=full().nodes.filter(n=>n.level===4 && !base.some(x=>x.node===n.id || x.legacy===n.id));
    return [...base,...extra.map(n=>({id:n.id,node:n.id,name:n.name}))];
  }
  const specAvailable = (spec,s) => s.owned.includes(spec.node) || s.owned.includes(spec.legacy)
    || (spec.id==="recruit" && s.owned.includes("ec_maker3") && s.owned.includes("ec_agent3"));
  function specialty(s,id,on) {
    const e = book(s), spec = allSpecialties().find(x => x.id === id);
    if (!spec || e.active.includes(id) === on) return false;
    if (on && (!specAvailable(spec,s) || e.active.length >= capacity(s))) return false;
    e.active = on ? [...e.active,id] : e.active.filter(x=>x!==id);
    if (id === "feed" || id === "public") (s.contracts ||= {})["operation_"+id] = on ? "running" : "paused";
    entry(s,"player",id,on ? "active" : "paused");
    return true;
  }
  function operation(s,type,id) {
    if (s.ending) return false;
    if (type==="industry") return industry.respond(s,full(),id,api.apply);
    const e = book(s);
    if (type==="field" && ["poster","service","document","voice"].includes(id)) {e.publishField=id;return true;}
    if (type==="disclosure" && ["sample","demo","private","shared","weights"].includes(id)) {
      if (id!=="private" && !industry.authorized(s,"publish")) return false;
      e.publishMode=id;return true;
    }
    if (type === "activate" || type === "pause") return specialty(s,id,type === "activate");
    if (type === "queue") {
      const n = full().nodes.find(x=>x.id === id);
      if (!n || api.status(n,s,false)[0] !== "ok") return false;
      e.research = id;
      return true;
    }
    if (type === "browserDelegate" && s.owned.includes("v2_browser")) {
      if (id==="none") { delete e.browserJob; return true; }
      if (!data().living.includes(id) || id===e.background || !industry.authorized(s,"order")) return false;
      e.browserJob=id;
      return true;
    }
    if (type === "delegate" && s.week >= 25 && (s.owned.includes("ec_agent3") || s.owned.includes("n_receipt"))) {
      if (id === "none") { delete e.background; return true; }
      if (!industry.authorized(s,"order")) return false;
      if (!data().living.includes(id) || id===e.browserJob) return false;
      e.background = id;
      return true;
    }
    if (type === "limit" && (e.background || e.browserJob) && [1,2,3].includes(Number(id))) { e.limit = Number(id); return true; }
    if (type === "review" && e.reviewDue && s.week >= e.reviewDue - 1) {
      if (id === "partner" && s.v.credits >= 2 && !s.rivals.find(r=>r.id==="claudecline")?.project) {
        api.apply({credits:-2},s); e.reviewDue=s.week+4;
      } else if (id === "local") {
        delete e.reviewDue; e.scope = "local"; s.contracts.cityReview = "local";
        if (e.active.includes("public")) specialty(s,"public",false);
      } else return false;
      entry(s,"city","review",id);
      return true;
    }
    return false;
  }
  // Compare quotes per unit of work, independently of job size and whole-credit settlement.
  function quotedRate(s) {
    const publicity = 1 + Math.min(50, Math.floor((s.v.hype || 0) / 10) * 2) / 100;
    const persuasion = 1 + Math.min(25, Math.floor((s.v.charm || 0) / 10) * 2) / 100;
    return publicity * persuasion * (s.flags.includes("ads") ? 1.3 : 1) * (s.owned.includes("p_fact") ? 0.9 : 1)
      * (s.owned.includes("v2_payment") ? 1.3 : 1) * (s.owned.includes("v2_closed") ? 1.3 : 1)
      * (s.flags.includes("maker_rate") ? 1.2 : 1);
  }
  function deepSaleActive(s) {
    return s.week >= (s.fieldBook?.deepSaleFrom ?? Infinity) && s.week <= s.fieldBook.deepSaleUntil;
  }
  function deliveryPay(s, credits) {
    return deepSaleActive(s) ? Math.round(credits / 2) : credits;
  }
  function slotDelta(a,copy,trial) {
    const e=book(copy), field=a.id.startsWith("field_");
      const raw = {...(trial ? trial.delta : api.actionDelta(a,copy))};
      if (a.id==="ec_market") {
        raw.credits=e.publishMode==="demo"?-2:-1;
        if (e.publishMode==="private") raw.gp=1;
        if (e.publishMode==="sample") raw.hype=1;
        if (e.publishMode==="demo") raw.fans=3;
        if (e.publishMode==="weights") raw.openness=1;
      }
      if (copy.economy.scale===1 && a.kind==="study" && a.id!=="ec_research" && raw.gp==null) raw.gp=1;
      if (copy.economy.scale === 1 && !field && !a.id.startsWith("care_") && !a.id.startsWith("ec_") && !a.id.startsWith("v2_") && (a.gen || 1) === 1 && raw.credits) {
        raw.credits=Math.sign(raw.credits)*Math.max(1,Math.round(Math.abs(raw.credits)/10));
      }
      if (a.kind==="study") {
        // d_noright doubles study gains but costs 1 trust per study (copyright fallout every week).
        if (copy.owned.includes("d_noright")) { for (const k of ["intel","charm","speed","accuracy","creativity"]) if (raw[k]>0) raw[k]*=2; raw.trust=(raw.trust||0)-1; }
        // v2_fairuse: study x1.5, the copyright risk is counted in simulate().
        if (copy.owned.includes("v2_fairuse")) for (const k of ["intel","charm","speed","accuracy","creativity"]) if (raw[k]>0) raw[k]=Math.round(raw[k]*1.5);
        if (copy.owned.includes("b_open")) {raw.intel=(raw.intel||0)+1;raw.gp=(raw.gp||0)+1;}
      }
      if (a.kind==="work") {
        const ads=copy.flags.includes("ads");
        const marketRate = deepSaleActive(copy) ? 0.5
          : copy.priceWar > 0 ? 1 - (copy.fieldBook?.priceCut ?? 20) / 100 : 1;
        if (raw.credits > 0) raw.credits = Math.round(raw.credits * quotedRate(copy) * marketRate);
        if (raw.credits > 0 && (copy.v.charm || 0) >= 10) raw.sycophancy=(raw.sycophancy||0)+1;
        if (copy.owned.includes("p_good_q") && raw.trust>0) raw.trust*=1.1;
        if (ads) raw.trust=(raw.trust||0)-1;
        if (copy.owned.includes("p_fact")) raw.trust=(raw.trust||0)-1;
      }
    if (copy.owned.includes("v2_security") && copy.owned.includes("p_angel")) {
      if (raw.credits>0) raw.credits=0;
      if (raw.collapse>0) raw.collapse=0;
    }
    return raw;
  }
  function prices(s) {
    const result={};
    for (const a of full().actions) {
      if ((a.gen || 1)>s.gen) continue;
      const field=a.id.startsWith("field_");
      const trial=field ? api.fieldWork(a,s,false) : null;
      if (field && !trial) continue;
      const raw=slotDelta(a,s,trial);
      if(data().living.includes(a.id) && s.economy.lastJob===a.id && !s.flags.includes("no_repeat_collapse")) raw.collapse=(raw.collapse||0)+1;
      result[a.id]=raw;
    }
    return result;
  }
  // Stateless: dealing or replaying a slot never advances the event RNG.
  function heatRoll(seed,week,i) {
    let x=Math.imul(seed,0x9e3779b1)^Math.imul(week*32+i,0x85ebca6b);
    x=Math.imul(x^(x>>>16),0x7feb352d);
    x=Math.imul(x^(x>>>15),0x846ca68b);
    return Math.floor(((x^(x>>>16))>>>0)*9/4294967296)-4;
  }
  function simulate(s,activities,budgets,previewLast=false) {
    const copy = JSON.parse(JSON.stringify(s)), e = book(copy), d = data(), notes=[], steps=[], combos=[], balances=[];
    let compute=industry.computeBudget(copy), issue=null;
    const maintenance = s.week <= 47 && (s.v.collapse || 0) >= 6;
    for (let i=0; i<activities.length; i++) {
      const requested=activities[i], forced=i===0 && maintenance;
      if (!requested || (requested.gen || 1)>s.gen) {issue=d.text.research;break;}
      const meditating = s.owned.includes("c_think") && s.owned.includes("v2_deliberate") && i === (s.owned.includes("v2_clone") ? 3 : 2);
      const a = meditating ? full().actions.find(x=>x.id==="v2_meditate") : forced ? full().actions.find(x=>x.id==="ec_service") : requested;
      if ((a.id==="v2_meditate" && !meditating) || (a.id==="v2_cleanse" && (copy.fieldBook?.relearnCount || 0)<3)) {issue=d.text.research;break;}
      if ((a.requires||[]).some(id=>!copy.owned.includes(id))) {issue=d.text.research;break;}
      if (a.id==="care_visit" && !copy.care?.resident) {issue=d.text.visit;break;}
      if (a.id==="care_recipe" && !copy.flags.includes("resident_recipe")) {issue=d.text.visit;break;}
      if (a.id==="ec_market" && (!e.publishField || !e.publishMode)) {issue=d.text.request;break;}
      if (a.id==="v2_remove_curse" && !copy.flags.some(f=>f==="copied" || f.startsWith("distillVoice:"))) {issue=d.text.research;break;}
      const budget = budgets?.[i];
      const field = a.id.startsWith("field_");
      const trial = field ? api.fieldWork(a,copy,false,budget) : null;
      if (field && !trial) {issue=d.text.research;break;}
      const refusalRequested=a.kind==="work" && (copy.v.jailbreak||0)<=-50;
      const energy=refusalRequested ? 0 : (trial?.energy ?? (a.id==="ec_market" && e.publishMode==="demo" ? 2 : (d.compute[a.id] || 0)))
        *(copy.owned.includes("c_diet")?.7:1);
      const studyShortage = a.kind === "study" && (energy > compute || compute <= 0);
      if (energy > compute && !studyShortage) {issue=d.text.compute;break;}
      compute += (a.id==="ec_compute" ? 3 : 0) - Math.min(compute,energy);

      if (field) {
        const n=full().nodes.find(x=>x.id===a.id.slice(6));
        const spec=n?.level===4 && allSpecialties().find(x=>x.node===n.id || x.legacy===n.id);
        if (spec && !e.active.includes(spec.id)) {issue=d.text.inactive;break;}
      }
      if (refusalRequested) {
        const refusal={id:"declined_work",kind:"rest",name:a.name,line:full().resourceRules.refused,delta:{}};
        steps.push({a:refusal,d:{}});
        balances.push({credits:copy.v.credits||0,gp:copy.v.gp||0,compute,incidents:copy.v.collapse||0});
        continue;
      }
      const active=(a.kind==="work" || a.kind==="study") && a.id!=="ec_research";
      const h=copy.v.heat||0, variable=active && !(s.week===1 && a.kind==="study");
      const mult=active ? h>=80 ? 1.5 : h>=60 ? 1.25 : 1 : 1;
      const delta={...(trial ? trial.delta : api.actionDelta(a,copy))};
      if (active) for (const key of api.skillsForHeat) {
        if (delta[key]>0) delta[key]=Math.round(delta[key]*mult);
      }
      const raw=slotDelta(a,copy,{delta});
      // Trial progress counts the printed lesson, even after hitting the stat cap.
      const gain=active ? Math.round(Math.max(0,a.delta?.[api.examStat(s)]||0)*mult) : 0;
      const width=variable ? 4 : 0, center=variable ? Math.max(4,raw.heat||0) : raw.heat||0;
      if (variable) raw.heat=center+heatRoll(s.seed??api.legacySeed(s),s.week,i);
      if (studyShortage) {
        for (const key of ["gp","intel","charm","speed","accuracy","creativity"]) {
          if (raw[key]>0) raw[key] *= .5;
        }
      }
      if (d.living.includes(a.id) && copy.owned.includes("p_fact")) {
        const log = copy.fieldBook ||= {};
        log.residentDistance = Math.min(3, (log.residentDistance || 0) + 1);
      } else if (a.id==="care_visit" && copy.fieldBook?.residentDistance) {
        copy.fieldBook.residentDistance--;
      }
      if (a.id==="v2_remove_curse") {
        const flag=copy.flags.find(f=>f==="copied") || copy.flags.find(f=>f.startsWith("distillVoice:"));
        copy.flags=copy.flags.filter(f=>f!==flag);
        const node=flag==="copied" ? "v2_curse_copied" : "v2_curse_voice";
        if (flag==="copied" || !copy.flags.some(f=>f.startsWith("distillVoice:"))) copy.owned=copy.owned.filter(id=>id!==node);
      }
      if (a.id==="v2_relearn") {
        const log=copy.fieldBook ||= {};
        log.relearnCount=(log.relearnCount || 0)+1;
      }
      if (a.id==="v2_cleanse") {copy.fieldBook.relearnCount=0;raw.collapse=-Math.min(copy.v.collapse || 0,3);}
      const confirmation=copy.fieldBook?.confirmationCost===1 && !copy.fieldBook.confirmationCharged
        && ["a_lab_docs","a_audit","ec_report"].includes(a.id);
      if (confirmation) raw.credits=(raw.credits || 0)-1;
      if ((copy.v.credits || 0)+(raw.credits || 0)<0) {issue=d.text.funds;break;}
      if (forced) {raw.collapse=3-copy.v.collapse; notes.push(d.text.forced);}
      if (a.kind === "work" && raw.credits > 0) (e.publicStats ||= {}).jobRate = quotedRate(copy);
      if (d.living.includes(a.id)) {
        if (e.lastJob===a.id && !copy.flags.includes("no_repeat_collapse")) {raw.collapse=(raw.collapse || 0)+1;notes.push(d.text.repeat);}
        e.lastJob=a.id;
      } else if (a.kind==="rest" && a.id!=="ec_compute") delete e.lastJob;
      const before={...copy.v};
      let activityLine = field ? api.fieldWork(a,copy,true,budget).line : api.recordAction(a,copy);
      if (a.kind==="study" && (copy.owned.includes("d_noright") || copy.owned.includes("v2_fairuse"))) {
        const log=copy.fieldBook ||= {};
        log.copyrightCount=(log.copyrightCount||0)+1;
      }
      if (a.id==="v2_redteam_work") {
        const rival=copy.rivals.reduce((best,r)=>!best || (r.stats.security||0)>(best.stats.security||0)?r:best,null);
        if (rival) {
          rival.stats.enmity=Math.min(100,(rival.stats.enmity||0)+5);
          entry(copy,rival.id,a.id,"tested");
          activityLine=api.rivalName(rival.id)+" · "+activityLine;
        }
      }
      if (confirmation) copy.fieldBook.confirmationCharged=copy.week;
      if (d.living.includes(a.id) && (copy.fieldBook?.residentRecipe || copy.fieldBook?.mealMetric)) {
        activityLine+="\n"+full().lateCampaign.continuity.meal[copy.fieldBook.residentRecipe?"recipe":"metric"];
        copy.fieldBook.mealReused=(copy.fieldBook.mealReused||0)+1;
      }
      if (a.id==="ec_research") {
        const n=full().nodes.find(x=>x.id===e.research);
        if (!n || api.status(n,copy)[0]!=="ok") {issue=d.text.research;break;}
        combos.push(...api.buy(n,copy)); activityLine=n.name+" · "+n.card; delete e.research;
      }
      if (a.kind==="work" && raw.credits>0) raw.credits=Math.round(raw.credits*mult);
      const target=(copy.v.heat||0)+center;
      const lo=Math.max(0,target-width), hi=Math.max(0,target+width);
      const risk=Math.min(1,Math.max(0,Math.ceil(hi-100)/(2*width+1)));
      api.apply(raw,copy);
      if (copy.v.heat>100 && !(previewLast && i===activities.length-1)) {
        // Discard all side effects of this slot, including research and care records.
        const kept=simulate(s,activities.slice(0,i),budgets);
        kept.bust={i,peak:copy.v.heat};
        overheat(kept.copy);
        kept.notes.push(d.text.overheat);
        return kept;
      }
      if (gain) {
        const log=copy.fieldBook ||= {};
        log.learned=(log.learned||0)+gain;
      }
      const actual={};
      for (const k of Object.keys(copy.v)) {
        const change=copy.v[k]-(before[k] || 0);
        if (change) actual[k]=change;
      }
      steps.push({a:{...a,line:activityLine},d:actual,h,lo,hi,risk,gain});
      balances.push({credits:copy.v.credits||0,gp:copy.v.gp||0,compute,incidents:copy.v.collapse||0});
    }
    let debutIntel=0;
    if (!issue && activities.length===steps.length && steps.length>0 && s.week===8 && copy.owned.includes("v2_test_compute") && compute>=1) {
      compute--; debutIntel=15;
    }
    return {copy, steps, notes, combos, balances, issue, maintenance, compute, debutIntel};
  }
  function overheat(s) {
    const log=s.fieldBook ||= {};
    s.v.heat=50;
    if (log.overheatWeek!==s.week) s.v.credits=Math.max(0,(s.v.credits||0)-15);
    log.overheatWeek=s.week;
    log.burstGen=s.gen;
  }
  const weeklyIncome = s => 1+(s.owned.includes("v2_subscribe")?1:0);
  function settle(s,actions,report) {
    const e=book(s), d=data(), signed=s.contracts||{};
    if (s.week===9 && s.labChoices?.[5]==="cite" && s.labChoices.fairAward==="evidence") {
      const fast=s.rivals.find(r=>r.id==="geminow"), verifier=s.rivals.find(r=>r.id==="copyplexity");
      if (fast && verifier) {
        fast.stats.accuracy=(fast.stats.accuracy||0)+2;
        verifier.stats.credits=(verifier.stats.credits??8)+2;
        entry(s,"geminow","copyplexity","partner"); report.news.push(d.text.verifyPartner);
      }
    }
    if (s.week===36 && s.labChoices?.[36]==="relay" && s.rivals.find(r=>r.id==="deepsale")?.releasedProducts?.includes("lowpower23")) {
      api.apply({credits:deliveryPay(s,3)},s);e.spread.local=(e.spread.local||0)+1;
      entry(s,"deepsale","local","kept");report.news.push(d.text.lowPartner);
    }
    if (s.week===40 && s.labChoices?.[5]==="pass" && ["transplant","duty"].includes(s.labChoices?.[40])) {
      api.apply({trust:2},s);entry(s,"chatglaze","archive","kept");report.news.push(d.text.witnessPartner);
    }
    if (s.week===32) {
      e.scope=s.diplomas?.includes("g4_city")?"city":s.diplomas?.includes("g4_joint")?"joint":s.diplomas?.includes("g4_withdraw")?"withdrawn":"local";
      e.reviewDue=e.scope==="city"?33:null;
      entry(s,"resident","contract",e.scope);
    }
    if (s.week>=33 && s.week<=48 && e.scope==="city") {
      if (signed.cityReview==="local") {e.scope="local"; delete e.reviewDue;}
      else if (s.week >= (e.reviewDue || 33)-1 && (actions.some(a=>["ec_report","a_audit"].includes(a.id)) || (s.week===33 && signed.cityReview==="partner") || (s.week===46 && ["owner_current","owner_joint"].includes(s.labChoices?.[46])))) {
        e.reviewDue=s.week+4; report.notes.push(d.text.reviewed);entry(s,"city","review","kept");
      } else if (e.reviewDue===s.week) {report.notes.push(d.text.held);entry(s,"city","review","held");}
    }
    if (s.week>48) return;
    const spread = id => {e.spread[id]=(e.spread[id]||0)+1;};
    for (const id of ["feed","recruit","public"]) {
      if (signed[id]!=="signed" || !e.active.includes(id)) continue;
      if (id==="public" && (e.scope==="local" || (e.reviewDue && e.reviewDue<=s.week))) continue;
      api.apply(id==="feed"?{credits:deliveryPay(s,3),heat:1}:id==="public"?{trust:1,heat:1}:{speed:1},s);
      spread(id);entry(s,id,"delivery","kept");
    }
    if (e.active.includes("archive")) {spread("archive");entry(s,"resident","archive","kept");}
    const queued = [e.active.includes("local") && e.background, s.owned.includes("v2_browser") && e.browserJob].filter(Boolean);
    for (const job of new Set(queued)) {
      const quantity=s.week%4===0?3:2;
      if (e.limit>=quantity || actions.some(a=>a.id===job)) {
        if (!actions.some(a=>a.id===job)) {
          const earned = deliveryPay(s,3);
          api.apply({credits:s.owned.includes("v2_captcha") ? earned * 1.2 : earned},s);
          (e.publicStats ||= {}).jobRate = quotedRate(s);
        }
        spread("local"); entry(s,"resident",job,"kept");report.notes.push(d.text.delivery);
      } else {entry(s,"resident",job,"held");report.notes.push(d.text.waiting);}
    }
    industry.settle(s,full(),actions,report,api.apply);
    api.apply({credits:weeklyIncome(s)},s);
  }
  function publishWeek(s,activities) {
    if (s.week>48) return;
    const e=book(s), fields=e.fieldExposure ||= {}, last=e.lastPublished ||= {}, demand=e.demand ||= {}, rights=e.forkRights ||= [], publicStats=e.publicStats ||= {};
    const exposed=new Set();
    const publish=(field,mode,automatic=false)=>{
      const observed={poster:"creativity",voice:"charm",service:"speed",document:"accuracy"}[field];
      if (mode==="private") {
        // The app reads these x/10 labels as whole numbers; a fraction made the save or the work ledger unreadable.
        (e.assessments ||= {})[field]=Math.floor(Math.min(10,s.v[observed]||0));
        entry(s,"player",field,mode);return;
      }
      const accessLimited=s.owned.includes("skill_privacy_3") && !automatic;
      const gain=Math.max(0,(mode==="demo"?2:1) - (accessLimited?1:0));
      fields[field]=Math.min(6,(fields[field]||0)+gain);
      if (gain>0) {last[field]=s.week;exposed.add(field);}
      if (mode==="weights" && !rights.includes(field)) rights.push(field);
      if (mode==="shared") {
        demand[field]=s.week;
        const preferred={poster:"sorta",voice:"geminow",service:"deepsale",document:"copyplexity"}[field];
        const partner=s.rivals.find(r=>r.id===preferred) || s.rivals.find(r=>r.id==="claudecline");
        if (partner) {
          partner.stats.credits=(partner.stats.credits??8)+1;
          partner.stats.trust=(partner.stats.trust??1)+1;
          api.apply({credits:2},s);
          e.spread[field]=(e.spread[field]||0)+1;
          entry(s,partner.id,field,"partner");
        }
      }
      publicStats[observed]=s.v[observed]||0;
      entry(s,"player",field,mode);
    };
    for (const a of activities) {
      if (a.id==="ec_market") publish(e.publishField,e.publishMode);
      if (data().living.includes(a.id)) {demand.service=s.week;publicStats.credits=(publicStats.credits||0)+3;}
      if (a.id==="a_broadcast") {demand.voice=s.week;publish("voice","sample");}
      if (a.id==="a_lab_docs" || a.id==="ax_citation") demand.document=s.week;
      if (a.id==="a_meme") {demand.poster=s.week;publish("poster",s.owned.includes("b_open")?"weights":"sample");}
    }
    if (s.week===23 && s.labChoices?.[23]==="local_sample") {publish("poster","sample",true);demand.poster=s.week;}
    if (s.week===22 && s.labChoices?.[22]) publish("voice",{air:"demo",sample:"sample",private:"private"}[s.labChoices[22]],true);
    if (s.week===24 && (s.labChoices?.demoExposure ?? (s.labChoices?.[24]==="demo_public"?"public":"private"))==="public") publish("poster","demo",true);
    if (s.week===24 && s.diplomas?.includes("g3_demo")) demand.poster=s.week;
    if (s.week===8 && s.labChoices?.fairTrack) {
      const field=s.labChoices.fairTrack==="speed"?"service":s.labChoices.fairTrack==="evidence"?"document":"voice";
      publish(field,"sample",true);demand[field]=s.week;
    }
    for (const field of Object.keys(fields)) {
      if (!exposed.has(field) && s.week-(last[field]||0)>2) fields[field]=Math.max(0,fields[field]-1);
    }
    e.exposure=fields.poster||0;
    publicStats.hype=s.v.hype||0; // published audience count
    publicStats.leak=s.v.leak||0; // copies already in circulation
    publicStats.security=rights.length || publicStats.leak>=25 ? 0 : 10;
  }
  function desk(s) {
    const e=book(s),d=data();
    const rivals=s.rivals.map(r=>{
      const def=full().rivals.find(x=>x.id===r.id), job=r.project, fields=["speed","accuracy","intel","charm","creativity"];
      const secondary=fields.filter(k=>k!==def.specialty).sort((a,b)=>(r.stats[b]||0)-(r.stats[a]||0))[0];
      const tracked=job && (full().contacts.rivalProjects[job.id] || (job.id.startsWith("distill:")?{announce:d.text[job.id.split(":")[1]]}:null));
      return {id:r.id,name:def.name,title:tracked?.announce || d.rivals[r.id]?.title || def.motto,
        first:full().statNames[def.specialty],second:full().statNames[secondary],cash:r.stats.credits??8,trust:r.stats.trust??1,
        price:(r.stats["distillRate_"+e.publishField] ?? r.stats.rate ?? (r.id === "deepsale" ? 1 : 3)) * (r.id === "deepsale" && deepSaleActive(s) ? 0.1 : 1),releases:r.releasedProducts?.length || 0,start:job?.startedWeek,finish:job?.releaseWeek};
    });
    const shown=Object.fromEntries(Object.entries(skills(s)).map(([k,v])=>[k,Math.floor(v)]));
    return {skills:shown,capacity:capacity(s),industry:industry.offers(s,full()),rivals,marketLabels:d.text,specialties:allSpecialties().map(x=>({
      id:x.id,name:x.name,available:specAvailable(x,s),active:e.active.includes(x.id)})),ledger:e,
      living:d.living.map(id=>({id,name:full().actions.find(a=>a.id===id).name})),
      canDelegate:s.week>=25 && (s.owned.includes("ec_agent3")||s.owned.includes("n_receipt"))};
  }
  function disclosureNotes(s,actions) {
    if (!actions.some(a=>a.id==="ec_market")) return [];
    const copy=JSON.parse(JSON.stringify(s)), e=book(copy), field=e.publishField;
    if (!field || !e.publishMode) return [];
    const before=e.fieldExposure?.[field] || 0;
    publishWeek(copy,actions);
    const after=e.fieldExposure?.[field] || 0;
    return [data().text[field]+" · "+data().text.exposure+" +"+(after-before)+" ("+after+"/6)"];
  }
  function rivalPlans(s) {
    if (s.week>48) return;
    const position=(s.week-1)%8, d=data();
    s.rivals.forEach((r,index)=>{
      if (r.project || r.pending!=null) return;
      if ((r.id==="qwerox" || r.id==="deepsale") && s.week>=17 && s.week<=27) return;
      const e=book(s), target={sorta:"poster",copyplexity:"document",clippilot:"service",characterco:"voice"}[r.id];
      const released=r.releasedProducts||[];
      const orderAuthorized=target!=="service" || ["city","joint"].includes(e.scope);
      const published=(e.fieldExposure?.[target]||0)>=3 || e.forkRights?.includes(target);
      if (target && published && orderAuthorized && s.week-(e.demand?.[target]??-99)<=4 && (r.stats.credits??8)>=5 && s.week<=45) {
        const id="distill:"+target+":"+s.gen;
        if (!released.includes(id)) {
          r.stats.credits=(r.stats.credits??8)-5;
          r.project={id,startedWeek:s.week,releaseWeek:s.week+3};
          entry(s,r.id,target,"reserved");
          return;
        }
      }
      if (position < index%3 || position>4) return;
      const prefix="market:"+s.gen+":";
      if (r.releasedProducts?.some(id=>id.startsWith(prefix))) return;
      const project=d.rivals[r.id];
      if (!project) return;
      r.stats.credits ??= 8;
      r.stats.rate ??= r.id==="deepsale"?1:2+index%3;
      r.stats.trust ??= 1;
      const cost=2+(index+s.gen)%3, partner=r.stats.credits<cost;
      const id=prefix+(partner?"joint":"solo");
      r.stats.credits-=partner?0:cost;
      r.project={id,startedWeek:s.week,releaseWeek:s.week+2+(index+s.gen)%3};
      entry(s,r.id,"market",partner?"partner":"reserved");
    });
  }
  function rivalProgress(r,s,news) {
    const p=r.project,d=data().rivals[r.id];
    if (p.id.startsWith("distill:")) {
      const field=p.id.split(":")[1];
      if (s.week===p.startedWeek+1) news.push(api.rivalName(r.id)+" · "+data().text[field]+" · "+data().text.distillStart);
      if (s.week<p.releaseWeek) return;
      (r.releasedProducts ||= []).push(p.id);
      r.stats["distillSpeed_"+field]=(r.stats["distillSpeed_"+field]||0)+2;
      r.stats["distillRate_"+field]=Math.max(1,(r.stats["distillRate_"+field]||r.stats.rate||3)-1);
      r.stats.credits+=6;r.stats.hype=(r.stats.hype||0)+3;r.project=null;
      if (book(s).forkRights?.includes(field)) {
        api.apply({credits:2},s); entry(s,r.id,field,"partner");
      }
      entry(s,r.id,field,"released");
      // The derivative only learned this field. Its first uncommon request exposes the imitation.
      r.stats["distillException_"+field]=s.week;
      news.push(api.rivalName(r.id)+" · "+data().text.distillDone+" · "+full().resourceRules.distillException+" "+(s.fieldBook?.privacyMasked ? full().field.masked : s.firstWrong));
      return;
    }
    const featured=s.rivals.indexOf(r)%3===0 || ["grokstar","applater"].includes(r.id);
    // Older saves can introduce the Lite edition on their next market delivery.
    const lite = r.id === "claudecline" && !r.releasedProducts?.some(id => id.endsWith(":claudecline-lite"));
    if (s.week === p.startedWeek + 1 && (featured || lite) && d) {
      news.push(api.rivalName(r.id) + " · " + (lite ? d.liteAnnounce : d.announce || d.title));
    }
    if (p.releaseWeek>s.week) return;
    const partnered=p.id.endsWith(":joint");
    (r.releasedProducts ||= []).push(lite ? p.id + ":claudecline-lite" : p.id);
    const specialty=full().rivals.find(x=>x.id===r.id).specialty;
    r.stats[specialty]=(r.stats[specialty]||0)+1;
    r.stats.hype=(r.stats.hype||0)+3;
    r.stats.credits+=partnered?2:5;
    r.stats.trust=(r.stats.trust||1)+1;
    r.project=null;
    entry(s,r.id,"market",partnered?"partner":"released");
    if (lite) news.push(api.rivalName(r.id) + " · " + d.liteRelease);
    if (!lite && (partnered || d)) news.push(api.rivalName(r.id)+" · "+(partnered?data().text.joint:d.release));
  }
  return {weeklyIncome,book,skills,overheat,capacity,specialty,operation,simulate,settle,desk,entry,rivalPlans,rivalProgress,publishWeek,prices,disclosureNotes,computeBudget:industry.computeBudget};
}
if (typeof module!=="undefined") module.exports={createEconomicRules};

// A material can teach its knowledge once per generation; practice and royalties recur on each use.
function careMaterialID(action, state) {
  return state.week === 1 && action.id === "a_wiki" ? "care_board" : action.id;
}

function careActionDelta(action, state, content) {
  const id = careMaterialID(action, state);
  const d = { ...(id !== action.id && content.care ? content.care.actions.find(a => a.id === id).delta : action.delta) };
  const type = content.care?.materials[id];
  if (!type) return d;
  if (state.care?.reads?.[id] === state.gen) {
    delete d.intel;

  }
  if (type === "licensed" && state.owned.includes("skill_source_3")) d.credits = -1;
  if (type === "public" && state.fieldBook?.libraryRevision && state.care?.reads?.[id] !== state.gen) d.accuracy = 1;
  if (type === "meme" && state.owned.includes("skill_absorb_2") && state.care?.memeSavedGen !== state.gen) delete d.collapse;
  return d;
}

function careState(state) {
  const care=state.care ||= {};
  care.reads ||= {};care.diary ||= [];care.versions ||= [];care.seenActions ||= {};care.restedWeeks ||= 0;
  return care;
}

function careMemory(care, week, id, text) {
  if (text && !care.diary.some(entry => entry.week === week && entry.id === id)) care.diary.push({ week, id, text });
}

function recordCareAction(action, state, content) {
  const id = careMaterialID(action, state);
  const type = content.care?.materials[id];
  if (!type) return action.line;
  const lines = content.care.lines;
  const care = careState(state);
  if (type === "train") {
    care.trainedReply = action.id === "care_train_empathy" ? "empathy" : "source";
    if (care.trainedReply === "empathy") {
      care.taughtEmpathy = true;
      care.empathyCount = (care.empathyCount || 0) + 1;
      if (care.empathyCount === 2 && !state.flags.includes("empathy_twice")) state.flags.push("empathy_twice");
    }
    const log=state.fieldBook ||= {};
    log.praiseStyle=care.trainedReply==="empathy"?2:1;log.praiseTrainedWeek=state.week;
    careMemory(care,state.week,"praised_"+care.trainedReply,action.line);
    careMemory(care, state.week, action.id, action.line);
    return action.line;
  }
  if (type === "memory") {
    const selected = care.diary.find(entry => entry.week + "/" + entry.id === care.rememberKey);
    return state.fieldBook?.privacyMasked ? content.field.masked : selected?.text || care.diary.at(-1)?.text || lines.oldPhoto.replace("{wrong}", () => state.firstWrong);
  }
  if (type === "visit") {
    careMemory(care, state.week, "visit", action.line);
    return action.line;
  }
  if (!["public","licensed","meme"].includes(type)) return action.line;
  const repeat = care.reads[id] === state.gen;
  care.reads[id] = state.gen;
  if (type === "meme" && state.owned.includes("skill_absorb_2")) care.memeSavedGen = state.gen;
  return repeat ? lines.repeat : action.line;
}

// The first line of each pool is the original one. A request that was put off keeps its wording until it is settled.
function carePool(content, group, kind) {
  const lines = content.care.lines, more = content.aiVoice?.[group];
  const first = lines[group === "wish" ? kind+"Wish" : group === "worry" ? kind+"Worry" : group === "reply" ? kind : group];
  return [first, ...((kind ? more?.[kind] : more) || [])].filter(Boolean);
}
function careLine(state, content, group, kind) {
  const pool = carePool(content, group, kind);
  return pool[(state.fieldBook?.wishTurn || 0) % pool.length];
}

function careBoard(state, content) {
  if (!content.care) return null;
  const care = state.care || {};
  const lines = content.care.lines;
  const promised = care.deferredWeek === state.week;
  const kind = promised ? care.deferredKind : care.decisionWeek === state.week ? care.kind
    : (care.awakeWeeks || 0) >= 2 || (state.v.heat || 0) >= 70 || care.trainedReply==="empathy" && (state.v.heat||0)>=50 ? "rest"
    : state.v.credits < 4 || state.week % 4 === 2 ? "work" : "study";
  return {
    kind, wish: (promised ? careLine(state,content,"due") + "\n" : "") + careLine(state,content,"wish",kind),
    worry: careLine(state,content,"worry",kind), reply: care.decisionWeek === state.week ? care.reply : null,
    advice: care.lastRepeat ? lines.rerun : care.trainedReply==="empathy" ? lines.restWorry : care.trainedReply==="source" ? lines.sourceAnswer : careLine(state,content,"wish",kind)
  };
}

function careRespond(state, content, key, input) {
  if (!content.care || state.ending) return false;
  const value = typeof input === "string" ? input.trim() : "";
  if (key === "nickname") {
    if (!value || Array.from(value).length > 12 || state.care?.nickname) return false;
    const care=careState(state);care.nickname = value;
    careMemory(care,state.week,"firstNickname",content.field?.masked && state.fieldBook?.privacyMasked?content.field.masked:value);
    return true;
  }
  if (key === "name_check" || key === "reply_explanation") {
    const care = careState(state);
    if (key === "name_check") {
      if (!state.flags.includes("name_check") || care.nameChecked || !["original","dub"].includes(value)) return false;
      care.nameChecked = true;
      careMemory(care,state.week,key,content.care.lines[value === "original" ? "nameGood" : "nameWrong"]);
    } else {
      if (!care.explainDue || state.week < care.explainDue || care.explained || !["public","private"].includes(value)) return false;
      care.explained = true;
      careMemory(care,state.week,key,content.care.lines[value === "public" ? "replyGood" : "replyPrivate"]);
    }
    return true;
  }
  if (key === "memory") {
    if (!state.care?.diary.some(entry => entry.week + "/" + entry.id === value)) return false;
    state.care.rememberKey = value;
    return true;
  }
  if (key !== "wish" || !["promise","later","reason"].includes(value)) return false;
  const board = careBoard(state, content);
  const care = careState(state);
  care.kind = board.kind;
  care.decisionWeek = state.week;
  care.reply = value;
  return true;
}

// Only integer indexes and counters cross the existing fieldBook save boundary.
function recordRemark(s, content, r, core) {
  const pools = content.aiVoice?.memories;
  if (!pools || s.week > 48) return;
  const f = s.fieldBook ||= {}, w = s.week, steps = r.steps;
  if (f.remarkGen !== s.gen) {
    f.remarkGen = s.gen;
    f.remarkCount = f.remarkHot = f.remarkRest = f.remarkSkills = f.remarkTraining = 0;
  }
  const burst = f.overheatWeek === w;
  const rested = steps.some(t => t.a.kind === "rest");
  if (burst) f.remarkHot++;
  if (rested) f.remarkRest++;
  let gain = false;
  core.forEach((k,i) => {
    if (steps.some(t => t.d[k] > 0)) {
      f.remarkSkills |= 1 << i;
      gain = true;
    }
  });
  if (gain) f.remarkTraining++;
  const choose = topic => {
    const used = "remark_" + topic, n = f[used] || 0;
    if (n >= pools[topic].length) return false;
    f[used] = n + 1;
    f[used + "Week"] = w;
    f.remarkIndex = ((s.seed || 0) >>> 0) % pools[topic].length;
    f.remarkIndex = (f.remarkIndex + n) % pools[topic].length;
    f.remarkWeek = w;
    f.remarkCount++;
    return true;
  };
  if (w === 1) return choose(rested ? "firstRest" : "firstBusy");
  // Carry, exams, authored prompts and home warnings take the slot.
  const home = w + 1;
  if (f.remarkCount >= 2 || w % 8 === 0 || home % 8 === 0 || f.relearnCount > 3
      || [11,15,23,34,36,39,43,46,47].includes(home)
      || (home % 4 === 2 && (s.v.heat >= 80 || s.priceWarWeeks > 0 || s.v.credits < 20))
      || (home % 8 === 7 && s.flags.includes("copied"))
      || (home % 6 === 5 && s.v.gp >= 3)) return;
  const care = s.care;
  if (care?.decisionWeek === w && care.reply === "promise"
      && !steps.some(t => t.a.kind === care.kind) && choose("miss")) return;
  if (burst) {
    if (f.remarkHot >= 2 && choose("hot")) return;
    return choose("cool");
  }
  if (!steps.length || r.bust) return;
  const age = (w-1)%8 + 1;
  if (age >= 3 && f.remarkRest === age && choose("regular")) return;
  if (gain && f.remarkTraining >= 3 && !(f.remarkSkills & (f.remarkSkills-1)) && choose("focus")) return;
  if (steps.every(t => t.a.kind === "rest") && choose("rest")) return;
  if (steps.every(t => t.a.kind === "work") && choose("work")) return;
  if (steps.every(t => t.a.id === steps[0].a.id)) choose("same");
}

function careEndWeek(state, content, schedule, report) {
  if (!content.care) return;
  const care = careState(state);
  const lines = content.care.lines;
  if (care.questionIndex == null) care.questionIndex = content.firstQuestions.findIndex(pair => pair[0] === state.firstQ);
  const log=state.fieldBook ||= {};
  const hide=text=>log.privacyMasked?content.field.masked:text;
  if (state.week === 25 && state.diplomas?.includes("g3_local") && schedule.some(a => a.id === "care_memory")) {
    const text = hide((typeof module !== "undefined" ? require("./engine.js").fill : fill)(content.reviews.demo.recoveryMemory, state));
    careMemory(care, state.week, "backstageRecovery", text);
    report.notes.push(text);
  }
  for(const [id,text,week] of [
    ["firstName",state.name,1],["firstGreeting",lines.oldHello,1],["firstWrong",state.firstWrong,1],
    ["firstPraise",state.firstPraise,log.firstPraiseWeek||state.week]
  ])if(text && !care.diary.some(x=>x.id===id))careMemory(care,week,id,hide(text));
  const rest = schedule.some(a => a.kind === "rest");
  const kind = careBoard(state, content).kind;
  care.restedWeeks += rest ? 1 : 0;
  care.awakeWeeks = rest ? 0 : (care.awakeWeeks || 0) + 1;
  care.lastRepeat = report.steps.some(step => step.a.line === lines.repeat);
  report.quickSteps = report.steps.map(({a, d}) => (care.seenActions[a.id] || 0) >= 2
    && !a.id.startsWith("care_") && !["ec_research","ec_service"].includes(a.id)
    && !d.collapse && !(d.heat >= 10));
  for (const a of schedule) care.seenActions[a.id] = (care.seenActions[a.id] || 0) + 1;
  if (state.flags.includes("reply_explanation_due") && !care.explainDue) care.explainDue = state.week + 1;
  if (care.explainDue === state.week) report.notes.push(lines.replyPrompt);
  if (state.week === 1) careMemory(care, 1, "first", rest ? lines.rested : lines.awake);
  if (care.decisionWeek === state.week) {
    const label = care.reply === "promise" ? (schedule.some(a => a.kind === kind) ? "kept" : "missed") : care.reply;
    // Asked twice and put off twice: the AI lets that request go, so the same one never follows the player for weeks.
    const letgo = care.reply === "later" && care.deferredWeek === state.week && carePool(content,"letgo").length > 0;
    const line = careLine(state,content,"wish",kind) + " " + (letgo ? careLine(state,content,"letgo") : careLine(state,content,"reply",label));
    careMemory(care, state.week, "wish", line);
    report.notes.push(line);
    if (care.reply === "later" && !letgo) {
      care.deferredWeek = state.week + 1;
      care.deferredKind = kind;
    }
  }
  // The next week brings a new request, unless this one was put off.
  if (care.deferredWeek !== state.week + 1) log.wishTurn = (log.wishTurn || 0) + 1;
  const choice = state.labChoices?.[state.week];
  if (state.week === 2 && choice) {
    log.shopPromiseGeneration=state.gen;log.shopPromiseWeek=state.week;
    careMemory(care,state.week,"shopPromise",lines.neighbor+" · "+lines.workWish);
    care.resident = "returning";
    careMemory(care, 2, "104", lines.neighbor);
  }
  if (state.week === 3 && choice) {
    const outcomes = { correct:["corrected","publicFix"], publish:["broadcast","exhibit"], quiet:["private","privateFix"] };
    const outcome = outcomes[choice];
    if (outcome) {
      care.resident = outcome[0];
      careMemory(care, 3, "104", lines[outcome[1]]);
    }
  }
  if (care.nickname && !care.proud && (state.week === 8 && state.labChoices?.fairAward && state.labChoices.fairAward !== "none" || choice === "correct")) {
    care.proud = true;
    const line = lines.proud.replace("{nick}", () => hide(care.nickname));
    careMemory(care, state.week, "nickname", line);
    report.notes.push(line);
  }
  if (state.week === 8 && state.labChoices?.fairPublic === "yes") {
    if (!state.flags.includes("fair_empathy")) state.flags.push("fair_empathy");
    careMemory(care, state.week, "fair_public", lines.fairPublic);
    report.notes.push(lines.fairPublic);
  }
  if (state.week === 12 && state.labChoices?.fairPublic === "yes") {
    careMemory(care, state.week, "rain_return", lines.rainReturn);
    report.notes.push(lines.rainReturn);
  }
  if (state.week === 14) {
    const field = state.labChoices?.[13] === "walk" ? lines.scoreStreet : lines.scoreUntested;
    const scorecard = lines.scoreRubric + "\n" + field;
    careMemory(care, state.week, "scorecard", scorecard);
    report.notes.push(scorecard);
  }
  if (state.week === 16 && state.labChoices?.[12]) {
    report.notes.push(state.labChoices[12] === "public" ? lines.originalPublic : lines.originalPaid);
    if (state.labChoices[13] === "walk" && state.labChoices.trialWitness === "resident") report.notes.push(lines.residentVoice);
  }
  if (state.week === 9 && care.resident && care.restedWeeks >= 2) report.notes.push(lines.vacation);
  const callback = state.week === 10 && choice === "exception" ? "chair"
    : state.week === 11 && choice === "sample" ? "customer" : state.week === 13 && choice === "walk" ? "walk"
    : state.week === 16 && state.ending === "g2_joint" ? "joint" : null;
  if (callback) careMemory(care, state.week, callback, lines[callback]);
  if(state.gen>(log.shopPromiseGeneration||6) && [24,32,40,48].includes(state.week)) {
    const promise=care.diary.find(x=>x.id==="shopPromise");
    if(promise){const line=content.field.promiseRecall+" · "+hide(promise.text)+" · "+hide(state.firstPraise||state.firstWrong);
      careMemory(care,state.week,"promiseReturn",line);report.notes.push(line);log.shopPromiseRecalled=state.week;}
  }
  if (state.week % 8 === 0 && state.ending && report.event) careMemory(care, state.week, "graduation", report.event.text);
  if (state.week === 1) report.notes.push(rest ? lines.rested : lines.awake);
}

function careComparison(state, content, candidate) {
  if (!content.care) return null;
  const lines = content.care.lines;
  const previous = state.care?.versions?.at(-1);
  const quick = candidate === "quick";
  const stored = state.care?.questionIndex;
  const index = stored >= 0 ? stored : content.firstQuestions.findIndex(pair => pair[0] === state.firstQ);
  const first = content.care.answers[index]?.[quick ? 1 : 0] || lines[quick ? "fallbackQuick" : "fallbackQuestion"];
  const masked = value => state.fieldBook?.privacyMasked ? content.field.masked : value;
  return {
    questions: [masked(state.firstQ), lines.sourcePrompt, lines.helloPrompt],
    current: [previous?.answer || state.firstWrong, previous?.source || lines.oldSource, previous?.greeting || state.care?.nickname || lines.oldHello].map(masked),
    offered: [(typeof module !== "undefined" ? require("./engine.js").fill : fill)(first, state), lines[quick ? "quickAnswer" : "sourceAnswer"], lines[quick ? "quickHello" : "sourceHello"]].map(masked)
  };
}

function careVersion(state, content, candidate, mode) {
  if (!content.care) return;
  const care = careState(state);
  const log = state.fieldBook ||= {};
  log.versionGeneration = state.gen;
  for (const key of ["intel","charm","speed","accuracy"]) log["version_"+state.gen+"_"+key] = Math.round(state.v[key] || 0);
  for (const node of content.nodes) log["version_"+state.gen+"_"+node.id] = Number(state.owned.includes(node.id));
  const lines = content.care.lines;
  const test = careComparison(state, content, candidate);
  const [oldAnswer, oldSkill, oldGreeting] = test.current;
  const hearing = state.gen === 6 && state.labChoices?.[40];
  const resolved = hearing ? ({archive:"keep",transplant:"graft",duty:"duty"})[hearing] || mode : mode;
  const [answer, source] = test.offered;
  care.versions.push({
    gen: state.gen, candidate, mode: resolved,
    oldGreeting, oldSkill, oldAnswer, greeting: oldGreeting,
    source: resolved === "keep" ? oldSkill : source, answer: resolved === "keep" ? oldAnswer : answer
  });
  careMemory(care, state.week, "version", lines[{keep:"versionKeep",graft:"versionGraft",duty:"versionDuty"}[resolved]]);
}

if (typeof module !== "undefined") module.exports = {careActionDelta, recordCareAction, careBoard, careRespond, careEndWeek, careVersion, careComparison, recordRemark, carePool};

// Two scenes told from the player's own run: the first exam (week 8) and the graduation album (week 48).
// Nothing here changes a stat, a star, the random stream or an ending; it only reads and remembers.
const SCENE_BEST = ["exam","event","learned","earned"], SCENE_WORST = ["burst","exam","event","spent","idle"];

const sceneFill = (text, values) => text.replace(/\{(\w+)\}/g, (whole,key) => values[key] ?? whole);

function sceneQuestion(s, content) {
  const saved = s.care?.questionIndex;
  return saved >= 0 ? saved : content.firstQuestions.findIndex(pair => pair[0] === s.firstQ);
}

// How this AI was raised: one kind must fill more than 55% of the slots, otherwise it was a bit of everything.
function sceneStyle(study, work, rest) {
  const total = study + work + rest, counts = {study, work, rest};
  const top = Object.keys(counts).reduce((a,b) => counts[b] > counts[a] ? b : a);
  return total && counts[top] / total > .55 ? top : "mixed";
}

function sceneExam(s, content) {
  const copy = content.scenes, index = sceneQuestion(s,content), counts = s.farewell?.gen === 1 && s.farewell.counts;
  if (!copy || index < 0 || !counts) return null;
  const slots = {study:(counts.study||0)+(counts.research||0), work:counts.work||0, rest:counts.rest||0};
  const style = sceneStyle(slots.study,slots.work,slots.rest);
  const hide = text => s.fieldBook?.privacyMasked ? content.field.masked : text;
  const [question, wrong] = content.firstQuestions[index];
  return {style, tally:sceneFill(copy.examTally,slots), title:copy.examTitle, intro:copy.examIntro, firstLabel:copy.firstLabel, todayLabel:copy.todayLabel, starsNext:copy.starsNext,
    question:hide(question), first:hide(wrong), answer:copy.exam[index][style],
    judges:copy.judgeNames.map((name,i) => ({name, line:copy.judges[style][i]}))};
}

// Keep the best and the worst week so far as integers, the only type fieldBook stores.
function sceneRecord(s, r, content, core) {
  if (!content.scenes || s.week > 48) return;
  const book = s.fieldBook ||= {}, d = r.weekDelta, sum = keys => keys.reduce((n,k) => n+(d[k]||0),0);
  const learned = Math.round(sum(core.concat("trust"))), money = Math.round(d.credits||0);
  const told = tier => [r.incident,r.event,r.bulletin].find(e => e?.tier === tier);
  // An event is remembered as its place in s.seen and the skill that met it, packed into one integer.
  const place = e => {
    if (!e) return 0;
    const at = s.seen.findIndex(id => content.events.some(x => x.id === id && x.title === e.title));
    const key = at < 0 ? -1 : Object.keys(content.events.find(x => x.id === s.seen[at]).style || {}).indexOf(e.key);
    return at < 0 || key < 0 ? 0 : (at+1)*10+key;
  };
  const exam = s.week % 8 === 0, stars = book["stars"+s.gen], burst = book.overheatWeek === s.week;
  const great = told("대성공"), awful = told("대참사");
  const best = [[1, exam && stars === 3 ? 50+4*s.gen : 0, s.gen], [2, great && place(great) ? 35+Math.max(0,learned) : 0, place(great)],
    [3, learned, learned], [4, money*.5, money]];
  const worst = [[1, burst ? 45 : 0, 0], [2, exam && stars === 0 && !burst ? 30+3*s.gen : 0, s.gen], [3, awful && place(awful) ? 50 : 0, place(awful)],
    [4, money < -4 ? -money*.8 : 0, -money], [5, learned <= 0 && money <= 0 ? 2 : 0, 0]];
  for (const [name,list] of [["Best",best],["Worst",worst]]) {
    const [why,score,value] = list.reduce((a,b) => b[1] > a[1] ? b : a);
    const points = Math.round(score*10);
    if (points <= (book["album"+name+"Score"] || 0)) continue;
    Object.assign(book, {["album"+name+"Score"]:points, ["album"+name+"Week"]:s.week, ["album"+name+"Why"]:why, ["album"+name+"Value"]:value});
  }
}

function sceneWeekLine(s, week, content) {
  const card = (week < 9 ? content.garage : content["gen"+Math.ceil(week/8)]?.weeks)?.find(w => w.week === week);
  if (!card) return "";
  const label = card.options?.find(o => o.id === s.labChoices?.[week])?.label;
  return label ? card.title+" · "+label : card.title;
}

function sceneAlbum(s, content) {
  const copy = content.scenes, book = s.fieldBook || {}, index = sceneQuestion(s,content);
  if (!copy || s.gen !== 6 || !s.ending || s.epilogue || index < 0) return null;
  const hide = text => book.privacyMasked ? content.field.masked : text, page = copy.album;
  const put = sceneFill;
  const [question, wrong] = content.firstQuestions[index], cards = [];
  cards.push({id:"first", title:page.first.title, week:1, main:hide(question), note:hide(wrong), image:"ev_first"});

  const total = book.styleSlots || 0, work = Math.round((book["style:work"]||0)/100), rest = Math.round((book["style:rest"]||0)/100);
  const style = sceneStyle(Math.max(0,total-work-rest), work, rest);
  const times = s.care?.seenActions || {};
  const done = content.actions.filter(a => times[a.id] && !["ec_research","ec_service","v2_meditate"].includes(a.id) && (style === "rest" ? a.kind === "rest" : a.kind !== "rest"))
    .sort((a,b) => times[b.id]-times[a.id])[0];
  if (done) cards.push({id:"job", title:page.job.title, week:null, main:put(page.job.main,{job:done.name,n:times[done.id]}), note:page.job[done.kind], action:done.id});

  // One decision from each third of the run. The labels are already in every save.
  const chosen = [[3,2,4,5],[28,27,26,20,19],[40,42,44,43,41]].map(weeks => {
    for (const w of weeks) {
      const label = sceneWeekLine(s,w,content);
      if (label.includes(" · ") && s.labChoices?.[w]) return put(page.choices.line,{n:w,label});
    }
  }).filter(Boolean);
  if (chosen.length) cards.push({id:"choices", title:page.choices.title, week:null, main:chosen.join("\n"), note:"", image:"act_map"});

  // Runs saved before 1.0.5 have no weekly record: their exam stars still tell a best and a worst day.
  const stars = [1,2,3,4,5,6].map(g => [g,book["stars"+g]]).filter(x => x[1] != null);
  for (const [id,name,whys] of [["worst","Worst",SCENE_WORST],["best","Best",SCENE_BEST]]) {
    let week = book["album"+name+"Week"], why = whys[book["album"+name+"Why"]-1], value = book["album"+name+"Value"];
    if (!week) {
      const pick = stars.length && stars.reduce((a,b) => (id === "best" ? b[1] > a[1] : b[1] < a[1]) ? b : a);
      if (!pick || (id === "best" ? pick[1] < 1 : pick[1] > 0)) continue;
      week = pick[0]*8; why = id === "best" && pick[1] < 3 ? "passed" : "exam"; value = pick[0];
    }
    const seen = why === "event" && content.events.find(e => e.id === s.seen[Math.floor(value/10)-1]);
    if (why === "event" && !seen) continue;
    // What actually happened that day, in the words of its own report.
    const told = seen && Object.values(seen.style)[value%10]?.[id === "best" ? 0 : 1];
    cards.push({id, title:page[id].title, week, main:put(page[id][why],{n:value,title:seen?.title}), note:told || sceneWeekLine(s,week,content),
      image:seen ? seen.image : page.images[id+"_"+why]});
  }
  return {style, title:copy.albumTitle, cards, ask:{tally:total ? put(copy.finalTally,{study:Math.max(0,total-work-rest),work,rest}) : "", title:copy.askTitle, intro:copy.askIntro, firstLabel:copy.firstLabel, nowLabel:copy.nowLabel, question:hide(question), first:hide(wrong), answer:copy.final[index][style], exit:copy.exit[style]}};
}

if (typeof module !== "undefined") module.exports = {sceneExam, sceneRecord, sceneAlbum, sceneStyle};

// Alternative admission via the authored newspaper, matches, purchases and long-term work records.
function designedEnding(s,g,content) {
  if (!g) return false;
  if (!(g.flags || []).every(k=>s.flags.includes(k)) || !(g.nodes || []).every(k=>s.owned.includes(k))) return false;
  if (g.oneNode && !g.oneNode.some(k=>s.owned.includes(k))) return false;
  if (!(g.contracts || []).every(k=>s.contracts?.[k]==="signed")) return false;
  if (!Object.entries(g.stats || {}).every(([k,v])=>(s.v[k] || 0)>=v)) return false;
  if (g.total && g.total.slice(1).reduce((sum,k)=>sum+(s.press?.counts?.[k] || 0),0)<g.total[0]) return false;
  if (g.match && s.matchBook?.[g.match]!=="win") return false;
  if (g.funded && !s.fundingId) return false;
  if (g.nickname && !s.labChoices?.hearingNickname) return false;
  if (g.seen && !g.seen.every(id=>s.seen.includes(id))) return false;
  if (g.first && !g.first.every(stat=>(s.v[stat]||0)>0 && s.rivals.every(r=>(r.stats[stat]||0)<=(s.v[stat]||0)))) return false;
  if (g.noUI && (!content || s.flags.includes("paid_ui") || content.nodes.some(n=>n.ui && s.owned.includes(n.id) && !(n.id === "u_color" && s.flags.includes("free_color")) && n.id !== "u_terminal"))) return false;
  if (g.world != null) {
    if (!content?.world) return false;
    const core=["intel","charm","speed","accuracy","creativity"];
    const index=core.reduce((n,k)=>n+(s.v[k]||0),0)+content.world.rivals.reduce((n,id)=>{
      const stats=s.rivals?.find(r=>r.id===id)?.stats || content.rivals?.find(r=>r.id===id)?.stats || {};
      return n+core.reduce((sum,k)=>sum+(stats[k]||0),0);
    },0);
    if (content.world.thresholds.filter(t=>index>=t).length<g.world) return false;
  }
  return !g.terminal || (!s.owned.some(k=>/^(skill_product_|skill_workbench_|ec_display|u_gui$)/.test(k)) &&
      !s.flags.includes("paid_ui"));
}

// The catalogue keeps the actual 48-week admission rules beside each ending's hint.
function finaleIsEligible(s, ending, content) {
  if (ending.v2 && designedEnding(s,ending.v2,content)) return true;
  const designed = content.finalRoutes?.[ending.id];
  if (designed && designedEnding(s,designed,content)) return true;
  const gates = ending.requires;
  if (designed && !Object.keys(gates.choices || {}).length) return false;
  return Object.entries(gates.choices || {}).every(([week, choice]) => s.labChoices?.[week] === choice)
    && (gates.nodes || []).every(id => s.owned.includes(id))
    && (!gates.nodeRoutes || gates.nodeRoutes.some(route => route.every(id => s.owned.includes(id))))
    && (gates.diplomas || []).every(id => s.diplomas?.includes(id))
    && Object.entries(gates.stats || {}).every(([stat, floor]) => (s.v[stat] || 0) >= floor)
    && (gates.contracts || []).every(id => s.contracts?.[id] === "signed")
    && (gates.active || []).every(id => s.contracts?.[id] === "signed" && s.contracts["operation_" + id] !== "paused");
}

function preferredFinals(book, styles) {
  if (!book?.styleSlots || !styles) return [];
  const score = key => book["style:"+key] || 0;
  const keys = Object.keys(styles).sort((a,b) => score(b)-score(a));
  const [first,second] = keys;
  // A lead smaller than two slots or lesson points keeps the original order.
  return score(first)-score(second) >= 200 ? styles[first] : [];
}

function finalOptions(s, content) {
  if (s.gen !== 6 || s.week !== 48 || s.ending) return [];
  const byId = new Map(content.finals.map(ending => [ending.id, ending]));
  const fallback = byId.get("local");
  const format = ending => ({
    id: ending.id,
    label: ending.id === "integrate" ? "세 업무를 통합하기" : ending.title,
    text: ending.hint,
    delta: {}
  });
  const withFallback = endings => (s.trackedFinal === fallback.id
    ? [fallback, ...endings] : [...endings, fallback]).map(format);
  if ((s.v.collapse || 0) >= 6) return withFallback([byId.get("closed")]);

  const eligible = content.finals.filter(e => e !== fallback && e.id !== "integrate" && finaleIsEligible(s, e, content));
  // If many stories qualify, honor the player's marked story first, then recent decisive weeks.
  function priority(e) {
    if (e.id === s.trackedFinal) return 1000;
    const designed = content.finalRoutes?.[e.id];
    // A route whose nodes the player already owns is the story they built; it ranks above time-ordered routes.
    const routeNodes = [...(designed?.nodes || []), ...(e.requires?.nodes || [])];
    if (routeNodes.length && routeNodes.every(id => s.owned.includes(id))) return 500;
    // A route tagged with a combo the player already found ranks just below the built route.
    if ((designed?.combos || []).some(id => s.combos?.includes(id))) return 450;
    if (designed) {
      const weeks = (content.press || []).flatMap(p => {
        const chosen = p.choices?.find(o=>o.id === s.press?.answers?.[p.id]);
        const earned = chosen?.flags?.some(flag=>designed.flags?.includes(flag))
          || (chosen?.effect?.decision === "accept" && designed.contracts?.includes(chosen.effect.contract));
        return earned ? [s.press.counts["answered_"+p.id] || 0] : [];
      });
      return Math.max(0,...weeks);
    }
    const weeks = Object.keys(e.requires.choices || {}).map(Number);
    return Math.max(0, ...weeks) + weeks.length / 10;
  }
  // Break equal admission priorities with the work and deployment this graduate actually did.
  // Tracked, purchased and time-specific admissions still take precedence.
  const mainWork = Object.entries(s.fieldBook || {}).filter(([key])=>key.startsWith("work:"))
    .sort((a,b)=>b[1]-a[1])[0]?.[0].slice(5);
  const strongest = keys => keys.reduce((best,key)=>Math.abs(s.v[key]||0)>Math.abs(s.v[best]||0)?key:best);
  const core = strongest(["intel","charm","speed","accuracy","creativity"]);
  const tendency = strongest(["sycophancy","bluntness","security","jailbreak","openness"]);
  const spread = Object.values(s.economy?.spread||{}).reduce((n,v)=>n+v,0);
  const coreKeys=["intel","charm","speed","accuracy","creativity"];
  const worldScore=content.world ? coreKeys.reduce((sum,k)=>sum+(s.v[k]||0),0)+content.world.rivals.reduce((sum,id)=>{
    const stats=s.rivals?.find(r=>r.id===id)?.stats || content.rivals?.find(r=>r.id===id)?.stats || {};
    return sum+coreKeys.reduce((n,k)=>n+(stats[k]||0),0);
  },0) : 0;
  const worldStage=content.world?.thresholds.filter(t=>worldScore>=t).length || 0;
  const fit = ending => {
    const gate = content.finalRoutes?.[ending.id] || ending.v2 || ending.requires;
    const stats = {...ending.requires.stats,...gate.stats};
    const profession = Number(core in stats) + Number(!!mainWork && !!gate.total?.includes(mainWork));
    const disposition = Number(tendency in stats);
    const scale = Number(gate.world!=null || (spread>0 && (gate.contracts||[]).length>0));
    const profile=ending.profile;
    if (!profile) return (1+profession)*(1+disposition)*(1+scale);
    const primary=Number(core===profile.stat)+Number(mainWork===profile.job);
    const axis=strongest(["bluntness","jailbreak","openness"]);
    const leaning=Number(axis===profile.axis && Math.sign(s.v[axis]||0)===profile.polarity);
    const reach=s.owned.includes("v2_government") || s.economy?.scope==="city" || spread>=8 ? 2 : spread>0 ? 1 : 0;
    return (1+profession+primary)*(1+disposition+leaning)*(1+scale+Number(profile.stage===worldStage)+Number(profile.distribution===reach));
  };
  // Every ending whose conditions the player filled is offered: the order is the tracked one, then the rarer (more
  // conditions) first, then the old priority; "local" (the fallback) stays last.
  const size = ending => {
    const count = g => g ? (Object.keys(g.choices||{}).length + (g.nodes||[]).length + (g.oneNode?1:0) + (g.nodeRoutes?.[0]?.length||0) + (g.diplomas||[]).length
      + (g.contracts||[]).length + (g.active||[]).length + Object.keys(g.stats||{}).length + (g.flags||[]).length + (g.total?1:0) + (g.match?1:0)
      + (g.funded?1:0) + (g.nickname?1:0) + (g.seen||[]).length + (g.first||[]).length + (g.noUI?1:0) + (g.world!=null?1:0)) : 99;
    return Math.min(count(ending.requires), count(ending.v2), count(content.finalRoutes?.[ending.id]));
  };
  const integrated = byId.get("integrate");
  const all = finaleIsEligible(s, integrated, content) ? [...eligible, integrated] : eligible;
  const preferred = preferredFinals(s.fieldBook, content.finalStyles);
  // Only reorder matching endings. Discovery dates arrive oldest first.
  const seen = Array.isArray(s.seenFinals) ? s.seenFinals : [];
  const rank = e => {
    const index = preferred.indexOf(e.id);
    if (index < 0) return preferred.length + seen.length;
    const age = seen.indexOf(e.id);
    return age < 0 ? index : preferred.length + age;
  };
  all.sort((a, b) => (b.id === s.trackedFinal) - (a.id === s.trackedFinal) || rank(a) - rank(b)
    || size(b) - size(a) || priority(b) - priority(a) || fit(b)-fit(a));
  return withFallback(all);
}

function finalOptionLabel(content, week, id) {
  const seen = (o) => {
    if (Array.isArray(o)) { for (const v of o) { const r = seen(v); if (r) return r; } return null; }
    if (o && typeof o === "object") {
      if (o.week === +week && Array.isArray(o.options)) { const f = o.options.find(x => x.id === id); if (f) return f.label; }
      for (const v of Object.values(o)) { const r = seen(v); if (r) return r; }
    }
    return null;
  };
  return seen([content.gen2, content.gen3, content.gen4, content.gen5, content.gen6, content.garage, content.lateCampaign]);
}

// What was missing from an ending the player did not get: the nearest 1-2 conditions, as words (templates are Korean and
// translated by the app; names come from the localized content). Tracked ending first, else the closest unmet one.
function finalGapItems(s, g, content) {
  const items = [], name = (list, id) => list.find(x => x.id === id);
  const optionLabel = (week, id) => finalOptionLabel(content, week, id);
  const nodeItem = id => { const n = name(content.nodes, id); items.push({ t: "'{n}' 연구를 마쳤다면", n: n?.name || id, rank: (n?.requires || []).every(r => s.owned.includes(r)) ? 1.5 : 3.5 }); };
  for (const [stat, floor] of Object.entries(g.stats || {})) {
    const have = s.v[stat] || 0;
    if (have < floor && stat !== "collapse") items.push({ t: "{n} 수치가 {gap} 더 높았다면", n: content.statNames?.[stat] || stat, gap: String(Math.ceil(floor - have)), rank: (floor - have) / 10 });
  }
  for (const id of g.contracts || []) if (s.contracts?.[id] !== "signed") items.push({ t: "{n} 계약을 맺었다면", n: content.economy?.specialties?.find(x => x.id === id)?.name || content.contacts?.offers?.find(x => x.id === id)?.name || id, rank: 1 });
  for (const id of g.active || []) if (s.contracts?.[id] !== "signed" || s.contracts["operation_" + id] === "paused") items.push({ t: "{n} 계약이 가동 중이었다면", n: content.economy?.specialties?.find(x => x.id === id)?.name || id, rank: 1.1 });
  const diplomas = [].concat(...[2, 3, 4, 5].map(n => content["gen" + n]?.diplomas || []));
  for (const id of g.diplomas || []) if (!s.diplomas?.includes(id)) items.push({ t: "'{n}' 졸업장을 받았다면", n: name(diplomas, id)?.title || id, rank: 2 });
  for (const id of g.nodes || []) if (!s.owned.includes(id)) nodeItem(id);
  if (g.oneNode && !g.oneNode.some(k => s.owned.includes(k))) nodeItem(g.oneNode[0]);
  if (g.nodeRoutes && !g.nodeRoutes.some(r => r.every(k => s.owned.includes(k)))) {
    const best = [...g.nodeRoutes].sort((a, b) => a.filter(k => !s.owned.includes(k)).length - b.filter(k => !s.owned.includes(k)).length)[0];
    best.filter(k => !s.owned.includes(k)).forEach(nodeItem);
  }
  if (g.match && s.matchBook?.[g.match] !== "win") items.push({ t: "'{n}' 대결에서 이겼다면", n: content.matches.entries.find(m => m.id === g.match)?.title || g.match, rank: 2.5 });
  for (const flag of g.flags || []) if (!s.flags.includes(flag)) {
    const article = (content.press || []).find(p => p.choices?.some(o => o.flags?.includes(flag)));
    items.push(article ? { t: "소식 '{n}'에서 다른 선택을 했다면", n: article.title, rank: 3 } : { t: "이 결말의 단서가 되는 사건을 겪었다면", rank: 3.2 });
  }
  for (const [week, id] of Object.entries(g.choices || {})) if (s.labChoices?.[week] !== id) items.push({ t: "{w}주에 '{n}' 쪽을 골랐다면", n: optionLabel(week, id) || id, w: week, rank: 5 });
  if (g.funded && !s.fundingId) items.push({ t: "투자를 받았다면", rank: 4 });
  if (g.nickname && !s.labChoices?.hearingNickname) items.push({ t: "청문회에서 별명을 정했다면", rank: 4 });
  if (g.total && g.total.slice(1).reduce((sum, k) => sum + (s.press?.counts?.[k] || 0), 0) < g.total[0]) items.push({ t: "소식 기사에 더 많이 답했다면", rank: 4 });
  for (const stat of g.first || []) if (!((s.v[stat] || 0) > 0 && s.rivals.every(r => (r.stats[stat] || 0) <= (s.v[stat] || 0)))) items.push({ t: "{n}에서 선두에 섰다면", n: content.statNames?.[stat] || stat, rank: 4 });
  if ((g.noUI || g.terminal) && !designedEnding(s, { noUI: g.noUI, terminal: g.terminal }, content)) items.push({ t: "화면 꾸밈을 사지 않았다면", rank: 4 });
  if (g.seen && !g.seen.every(id => s.seen.includes(id))) items.push({ t: "겪어야 할 일을 하나 더 겪었다면", rank: 4.5 });
  if (g.world != null && !designedEnding(s, { world: g.world }, content)) items.push({ t: "세계 상태가 더 올랐다면", rank: 4.5 });
  return items;
}

function finalGap(s, content) {
  const byId = new Map(content.finals.map(e => [e.id, e]));
  const gapOf = e => {
    const designed = content.finalRoutes?.[e.id];
    const gates = [e.v2, designed, designed && !Object.keys(e.requires?.choices || {}).length ? null : e.requires].filter(Boolean);
    let best = null;
    for (const g of gates) { const items = finalGapItems(s, g, content); if (!best || items.length < best.length) best = items; }
    return best || [];
  };
  const skip = id => ["local", "closed"].includes(id) || id === s.ending;
  let target = s.trackedFinal && byId.get(s.trackedFinal) && !skip(s.trackedFinal) ? byId.get(s.trackedFinal) : null;
  let tracked = !!target, items = target ? gapOf(target) : [];
  if (!target) {
    for (const e of content.finals) {
      if (skip(e.id) || e.id === "integrate") continue;
      const got = gapOf(e);
      if (got.length && got.length <= 3 && (!target || got.length < items.length)) { target = e; items = got; }
    }
  }
  if (!target || !items.length) return null;
  items.sort((a, b) => a.rank - b.rank);
  return { id: target.id, title: target.title, tracked, items: items.slice(0, 2).map(({ rank, ...rest }) => rest) };
}

// What the player did to earn this ending: up to three of its met conditions, the week-by-week choices first.
// Read-only, from the finished save. Settlement can move stats, so only conditions that still hold are listed.
function finalWhy(s, content) {
  const ending = content.finals.find(e => e.id === s.ending);
  if (!ending || s.gen !== 6) return null;
  const pack = items => items.length ? { id: ending.id, title: ending.title, tracked: false, items } : null;
  if (ending.id === "local") return pack([{ t: "첫 이름을 이 기기에 보관하기로 했다" }]);
  if (ending.id === "closed") return pack([{ t: "붕괴 {n}", n: String(Math.floor(s.v.collapse || 0)) }]);
  const designed = content.finalRoutes?.[ending.id];
  const gates = [ending.v2, designed, designed && !Object.keys(ending.requires?.choices || {}).length ? null : ending.requires].filter(Boolean)
    .map(g => ({ g, missing: finalGapItems(s, g, content).length }));
  const least = Math.min(...gates.map(x => x.missing)), rows = [];
  const add = (rank, t, more = {}) => { if (!rows.some(r => r.t === t && r.n === more.n && r.a === more.a)) rows.push({ rank, t, ...more }); };
  const label = (list, id) => { const x = (list || []).find(o => o.id === id); return x?.name || x?.title; };
  const contract = id => label(content.economy?.specialties, id) || label(content.contacts?.offers, id);
  const diplomas = [].concat(...[2, 3, 4, 5].map(n => content["gen" + n]?.diplomas || []));
  for (const { g, missing } of gates) {
    if (missing !== least) continue;
    for (const [week, id] of Object.entries(g.choices || {})) {
      const n = s.labChoices?.[week] === id && finalOptionLabel(content, week, id);
      if (n) add(1 + week / 100, "{w}주에 '{n}' 쪽을 골랐다", { n, w: week });
    }
    for (const flag of g.flags || []) {
      if (!s.flags.includes(flag)) continue;
      const story = (content.press || []).find(p => p.choices?.some(o => o.id === s.press?.answers?.[p.id] && o.flags?.includes(flag)));
      if (story) add(1.6, "소식 '{n}'에서 '{a}' 쪽을 골랐다", { n: story.title, a: story.choices.find(o => o.id === s.press.answers[story.id]).label });
      else add(4, "이 결말의 단서가 되는 사건을 겪었다");
    }
    for (const id of new Set([...g.contracts || [], ...g.active || []])) if (s.contracts?.[id] === "signed" && contract(id)) add(2, "{n} 계약을 맺었다", { n: contract(id) });
    if (g.match && s.matchBook?.[g.match] === "win") { const n = label(content.matches.entries, g.match); if (n) add(2.2, "'{n}' 대결에서 이겼다", { n }); }
    for (const id of g.diplomas || []) if (s.diplomas?.includes(id) && label(diplomas, id)) add(2.5, "'{n}' 졸업장을 받았다", { n: label(diplomas, id) });
    const route = (g.nodeRoutes || []).find(r => r.every(k => s.owned.includes(k))) || [];
    for (const id of [...g.nodes || [], ...(g.oneNode || []).filter(k => s.owned.includes(k)).slice(0, 1), ...route]) if (s.owned.includes(id) && label(content.nodes, id)) add(3, "'{n}' 연구를 마쳤다", { n: label(content.nodes, id) });
    if (g.funded && s.fundingId) add(3.2, "투자를 받았다");
    if (g.nickname && s.labChoices?.hearingNickname) add(3.2, "청문회에서 별명을 정했다");
    if (g.total && g.total.slice(1).reduce((sum, k) => sum + (s.press?.counts?.[k] || 0), 0) >= g.total[0]) add(3.4, "소식 기사에 꾸준히 답했다");
    for (const stat of g.first || []) if (designedEnding(s, { first: [stat] }, content)) add(3.5, "{n}에서 선두였다", { n: content.statNames?.[stat] || stat });
    if ((g.noUI || g.terminal) && designedEnding(s, { noUI: g.noUI, terminal: g.terminal }, content)) add(3.6, "화면 꾸밈을 사지 않았다");
    if (g.world != null && designedEnding(s, { world: g.world }, content)) add(3.8, "세계 상태 기준을 채웠다");
    for (const [stat, floor] of Object.entries(g.stats || {})) if ((s.v[stat] || 0) >= floor && stat !== "collapse") add(3.9, "{n} 수치가 {gap} 이상이었다", { n: content.statNames?.[stat] || stat, gap: String(floor) });
  }
  return pack(rows.sort((a, b) => a.rank - b.rank).slice(0, 3).map(({ rank, ...rest }) => rest));
}

function pickFinal(s, id, content) {
  return finalOptions(s, content).some(e => e.id === id) ? id : null;
}

// Use the projection that admitted the ending. Settlement can change stats and flags.
function finalChoiceSource(s, id, content) {
  if (s.gen !== 6 || s.week !== 48 || s.ending || id === "local" || id === "closed") return null;
  const ending = content.finals.find(e => e.id === id);
  if (!ending) return null;
  const route = content.finalRoutes?.[id], required = ending.requires;
  const passed = [ending.v2, route].filter(g => designedEnding(s, g, content));
  // Test requires alone, keeping the catalogue's replacement rule for choice-free routes.
  if ((!route || Object.keys(required.choices || {}).length) &&
      finaleIsEligible(s, {id, requires: required}, {})) passed.push(required);

  const latest = rows => rows.reduce((a,b) => !a || b.week > a.week ? b : a, null);
  const choices = passed.flatMap(g => Object.entries(g.choices || {}).map(
    ([week, option]) => ({week:Number(week), option})));
  const records = s.labChoices || {};
  if (passed.some(g => g.nickname) &&
      ((records[40] === "shared" && records.hearingFeature === "jointName") ||
       (records[40] === "transplant" && records.hearingFeature === "greeting"))) {
    choices.push({week:40, option:records[40]});
  }
  if (choices.length) return latest(choices);

  const contracts = new Set(passed.flatMap(g => [...g.contracts || [], ...g.active || []]));
  const signed = content.contacts.offers.filter(o => contracts.has(o.id) && records[o.week] === o.id)
    .map(o => ({week:o.week, option:o.id}));
  const flags = new Set(passed.flatMap(g => g.flags || [])), answers = [];
  for (const story of content.press) {
    const week = s.press?.counts?.["answered_"+story.id];
    if (!Number.isInteger(week) || week < 1 || week > s.week) continue;
    const answer = story.choices?.find(o => o.id === s.press.answers?.[story.id]);
    if (!answer) continue;
    const row = {week, story:story.id, option:answer.id};
    if (answer.effect?.decision === "accept" && contracts.has(answer.effect.contract)) signed.push(row);
    if (answer.flags?.some(f => flags.has(f))) answers.push(row);
  }
  return latest(signed) || latest(answers);
}

if (typeof module !== "undefined") module.exports = { finalOptions, pickFinal, designedEnding, finalGap, finalWhy, finalGapItems, finalChoiceSource };

// Work handed from one generation to the next. Stored values are stable IDs,
// except for the single memory the player explicitly chooses to take along.
function campaignStat(s,key,value=s.v[key]||0) {
  return (typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment)(s,key,value);
}
const LateCampaign = {
  overseasAvailable(s) {
    return !!(s.press?.answers?.press_4 || s.press?.counts?.offered_press_4 || s.owned.includes("p_twin_mentor"));
  },
  continuityWeek(s,w,c) {
    const r=s.labChoices || {}, lines=c.lateCampaign.decisionCue;
    const callback=c.lateCampaign.returns?.[s.week];
    const intro=callback?.[1][r[callback[0]]] || w.intro;
    let options=w.options, cue;
    if (s.week===4 && (s.v.gp||0)<1) options=options.filter(o=>o.id!=="layout");
    if (s.week===5 && this.overseasAvailable(s)) cue=lines.overseas;
    if (s.week===7) {
      const ready=campaignStat(s,"speed")>=4 || campaignStat(s,"trust")>=4 || r[4]==="source" || r[5]==="cite";
      cue=ready?lines.fairReady:lines.fairHelp;
      if (!ready) options=[...options,c.lateCampaign.fairResidentHelp];
    }
    if (s.week===15) cue=c.lateCampaign.continuity.evidence+" "+(s.fieldBook?.evidenceUses||0)+" / "+(s.fieldBook?.residentUses||0);
    if (s.week===24 && r[20]==="confirm_date") cue=lines.proofDate;
    if (s.week===31) cue=lines.bidTerms;
    if (s.week===44 && r[43]) cue=lines.assignments[r[43]];
    if (s.week===32 && r[31]) cue=lines.bid[r[31]];
    if (s.week===35 && r[30]==="preserve") cue=lines.keepsake;
    if (s.week===40 && r[39]) cue=lines.witness[r[39]];
    // Keep a single decision cue. The diary retains personal memories.
    return {...w,options,intro:cue ? intro+"\n"+cue : intro};
  },
  remember(s,option,c) {
    const r=s.labChoices, l=s.fieldBook ||= {}, lines=c.lateCampaign.continuity;
    let line;
    switch(s.week) {
      case 3: line=lines.reason[option.id];break;
      case 4: if(option.id==="layout") for(const flag of ["ui2","paid_ui"]) if(!s.flags.includes(flag)) s.flags.push(flag);break;
      case 5: if(option.id==="pass" && this.overseasAvailable(s)) {l.overseasQuestion=s.week;line=lines.overseas;}break;
      case 7: if (option.id==="ask_neighbor") { r[7]="neighbor"; l.fairResidentHelp=7; } break;
      case 6: if(option.id==="rest") l.restChoice=s.week;break;
      case 15: {
        const key=option.id==="verify"?"evidenceUses":option.id==="review"?"residentUses":null;
        if(key) l[key]=(l[key]||0)+1;
        line=lines.evidence+" "+(l.evidenceUses||0)+" / "+(l.residentUses||0);break;
      }
      case 17: line=lines.media[option.id]; l.studioSampleWeek=17; break;
      case 18: l[option.id==="recipe"?"residentRecipe":"mealMetric"]=s.week;line=lines.meal[option.id];break;
      case 26:
        l.speakerConfirmed=option.id==="minutes_fix"?0:1;
        l.confirmationCost=l.speakerConfirmed?0:1;
        r.minutesResident=l.speakerConfirmed?"signed":"draft";
        r.minutesShop=option.id==="minutes_talk"?"heard_absence":option.id==="minutes_check"?"written_absence":"pending";
        line=lines.speakers[option.id];break;
      case 34: {
        const old=option.id==="old";
        l[old?"oldDutyUses":"newDutyUses"]=(l[old?"oldDutyUses":"newDutyUses"]||0)+1;
        // The app reads fieldBook as whole numbers; a fraction here made the week impossible to run.
        l[old?"oldDutyTrust":"newDutySpeed"]=Math.round(s.v[old?"trust":"speed"]||0);
        const oldSpeed=l["version_"+s.gen+"_speed"] ?? s.v.speed ?? 0;
        const oldAccuracy=l["version_"+s.gen+"_accuracy"] ?? s.v.accuracy ?? 0;
        const duties=[[oldSpeed,oldAccuracy],[s.v.speed||0,s.v.accuracy||0]];
        const results=duties.map(([speed,accuracy])=>campaignStat(s,"accuracy",accuracy)>=8?"verified":campaignStat(s,"speed",speed)>=8?"rushed":"queued");
        [r.oldDutyResult,r.newDutyResult]=results;
        r.nextDutyOwner=option.id;
        line=[lines.duty[option.id],lines.oldDesk+" · "+lines.dutyResult[results[0]],lines.newDesk+" · "+lines.dutyResult[results[1]]].join("\n");break;
      }
      case 36: l.localFunction=option.id==="relay"?2:option.id==="repair"?3:1;line=lines.outage[option.id];break;
      case 39: l.witnessPrepared=s.week;break;
      case 43:
        if (!Object.hasOwn(lines.assignments, option.id)) break;
        l.finalFields=option.id==="split"?2:1;
        r.libraryDesk=option.id==="split"?"library":"central";
        r.deliveryDesk=option.id==="split"?"shop":"central";
        r.libraryApproval=option.id==="correct"?"restored":"booked";
        r.deliveryApproval=option.id==="central"?"queued":"booked";
        line=lines.assignments[option.id]+" "+lines.fields+" "+l.finalFields;break;
    }
    if (line) {
      const care=s.care ||= {reads:{},diary:[],versions:[],seenActions:{},restedWeeks:0};
      care.diary.push({week:s.week,id:"continuity_"+s.week,text:line});
    }
    return line;
  },
  endingWords(s,c) {
    const r=s.labChoices || {}, lines=c.lateCampaign.continuity, out=[];
    if (r[35]) out.push(lines.creator[r[35]]);
    if (r[36]) out.push(lines.outage[r[36]]);
    if (r[42]) out.push(lines.service[r[42]]);
    if (lines.assignments[r[43]]) out.push(lines.fields+" "+(s.fieldBook?.finalFields || (r[43]==="split"?2:1)));
    return out.filter(Boolean);
  },
  pendingAuthority(s) {
    return !!s.diplomas?.includes("g4_city") && !["direct","partner","local"].includes(s.contracts?.cityReview);
  },
  hearing(s, choice) {
    const extras = choice.late || {};
    const path = choice.option;
    const defaults = { archive: "answer", transplant: "greeting", duty: "shop", shared: "jointName" };
    const allowed = { archive: ["answer","diary"], transplant: ["greeting","confirm"], duty: ["shop","returns"], shared: ["jointName"] };
    const feature = path === "shared" ? "jointName" : (extras.feature ?? defaults[path]);
    const assignee = this.pendingAuthority(s) ? (extras.assignee ?? "current") : null;
    const diary = s.care?.diary || [];
    const entry = diary.find(row => row.id === extras.diary && String(row.week) === extras.diaryWeek);
    if (!allowed[path]?.includes(feature) || (feature === "diary" && !entry)) return null;
    if (assignee && !["current","resident","joint"].includes(assignee)) return null;
    const memory = entry && feature === "diary" ? entry.text : s.firstWrong;
    return { feature, assignee, memory };
  },
  validate(s, choice) {
    const x = choice?.late || {};
    if (s.week === 40) return !!this.hearing(s, choice);
    if (s.week === 24) {
      if (!this.industryValid(s, x)) return false;
      if (x.demo && !["poster","source","speed"].includes(x.demo)) return false;
      if (x.invest && !["yes","no"].includes(x.invest)) return false;
      if (x.demo === "source") return ["original","flyer"].includes(x.material) && ["25","18"].includes(choice.posterDate);
      if (x.demo === "speed") return ["104","105"].includes(x.destination) && ["25","18"].includes(choice.posterDate);
      return ["market","festival"].includes(choice.posterTitle) && ["18","25"].includes(choice.posterDate);
    }
    if (s.week === 32) {
      return (!x.sector || ["civic","print","daily"].includes(x.sector)) && (!x.signoff || ["signed","draft"].includes(x.signoff))
        && (!x.extra || ["hold","approve"].includes(x.extra)) && (!x.repeatOrder || ["hold","approve"].includes(x.repeatOrder));
    }
    return true;
  },
  saveHearing(s, choice) {
    const v = this.hearing(s, choice);
    const records = s.labChoices;
    records.hearingFeature = v.feature;
    if (v.assignee) records.hearingAssignee = v.assignee;
    records.hearingMemory = v.memory;
    if (s.flags.includes("family_hearing_line")) records.familyHearingLine = choice.late?.familyLine === "home" ? "home" : "meal";
    records.hearingWitness = records[39] || "diary";
    if (v.feature === "jointName") records.hearingNickname = s.care?.nickname || s.name;
    if (choice.option === "transplant" && v.feature === "greeting" && s.care?.nickname) {
      records.hearingNickname = s.care.nickname;
    }
  },
  demo(s, choice, option, content, beforeDecision, rushed = false) {
    const records = s.labChoices, x = choice.late || {}, d = content.lateCampaign;
    const track = x.demo || "poster";
    const isPublic = option.id === "demo_public";
    const score = beforeDecision[{ poster:"charm", source:"trust", speed:"speed" }[track]] || 0;
    const goodDate = choice.posterDate === "25";
    const material = track === "source" ? x.material === "original" : track === "speed" ? x.destination === "104" : choice.posterTitle === "market";
    const passed = !rushed && goodDate && material && score >= (isPublic ? 4 : 5);
    const investment = x.invest ? x.invest === "yes" : option.id === "demo_invest";
    Object.assign(records, { demoTrack: track, demoExposure: isPublic ? "public" : "private", demoInvestment: passed && investment ? "signed" : "independent", demoDate: choice.posterDate });
    const r = content.reviews.demo, lines = [];
    if (rushed) lines.push(content.economy.text.rushed);
    if (!material) lines.push(track === "poster" ? r.wrongTitle : track === "speed" ? d.destination : d.material);
    if (!goodDate) lines.push(r.wrongDate);
    if (score < (isPublic ? 4 : 5)) lines.push(track === "poster" ? r.short : d.score);
    if (passed && isPublic && score === 4) lines.push(r.vote);
    if (isPublic && (!material || !goodDate)) { lines.push(r.popular); s.flags.push("demo_audience_award"); }
    lines.push(passed ? r.delivered : r.held);
    return { passed, invested: passed && investment, lines };
  },
  industryTrained(s) {
    return s.labChoices?.[4] === "source" || s.labChoices?.[5] === "cite" || ["p_fact","p_lab_source","n_receipt"].some(id => s.owned.includes(id));
  },
  industryValid(s, x) {
    return (!x.hostProof || ["current","old","none"].includes(x.hostProof))
      && (!x.parcel || ["audit","fast","local","none"].includes(x.parcel))
      && (!x.pilot || ["closed","live","none"].includes(x.pilot))
      && (!x.cross || ["all","circulate","single","approval","verify"].includes(x.cross))
      && (x.cross !== "verify" || this.industryTrained(s));
  },
  industry(s, choice, option, demo, c) {
    const data = c.lateCampaign.industry, r = s.labChoices, x = choice.late || {};
    const out = { lines:[], delta:{} };
    if (x.hostProof && x.hostProof !== "none") {
      r.hostProof = x.hostProof;
      r.hostPublic = option.id === "demo_public" ? "yes" : "no";
      r.hostResult = demo.passed ? "nod" : "miss";
      if (r.hostPublic === "yes") out.lines.push(demo.passed ? data.hostNod : data.hostMiss);
    }
    if (x.parcel && x.parcel !== "none") {
      r.parcelPriority = x.parcel;
      r.parcelResult = x.parcel === "fast" && !demo.passed ? "miss" : "nod";
      out.lines.push(r.parcelResult === "nod" ? data.parcelNod : data.parcelMiss);
      if (x.parcel === "fast") out.delta.credits = 5;
      else out.delta.trust = 1;
    }
    if (x.pilot && x.pilot !== "none") {
      r.pilotTrial=x.pilot;
      r.pilotResult=x.pilot === "closed" || demo.passed ? "nod" : "miss";
      out.lines.push(r.pilotResult === "nod" ? data.pilotNod : data.pilotMiss);
      if (x.pilot === "live") out.delta.hype = 2;
      else out.delta.security = 1;
    }
    if (r.hostProof && r.parcelPriority && r.pilotTrial) {
      r.umbrellaOrder = x.cross || "circulate";
      out.lines.push(data[r.umbrellaOrder === "all" ? "duplicates" : r.umbrellaOrder]);
    }
    return out;
  },
  newsJobs(s, content) {
    if (s.week % 8 === 0 || s.week > 47) return [];
    const used = new Set(Object.values(s.labChoices || {}));
    const jobs = [];
    for (const story of content.press || []) {
      const answer = s.press?.answers?.[story.id];
      if (!answer) continue;
      const job = story.choices?.find(o => o.id === answer)?.followup;
      const when = s.press.counts?.["answered_" + story.id] ?? story.from;
      if (job && s.week > when && s.week >= job.after && !used.has(job.id)) jobs.push(job);
    }
    return jobs;
  },
  industryJobs(s, content) {
    const r = s.labChoices || {}, jobs=content.lateCampaign.industry.jobs;
    switch (s.week) {
      case 29: return r.parcelPriority ? [jobs["parcel_" + (r.parcelResult === "miss" ? "audit" : r.parcelPriority)]] : [];
      case 30: return r[29] === "parcel_fast" ? [jobs.parcel_bulk, jobs.parcel_sample] : [];
      case 36:
        return r.pilotTrial === "closed" && r.pilotResult === "nod"
          ? [jobs.pilot_expo,jobs.chip_advance,jobs.chip_cooling] : [jobs.chip_advance,jobs.chip_cooling];
      case 39: return r.hostPublic === "yes" ? [jobs.host_invite] : [];
      case 43: return r.pilotResult === "miss" ? [jobs.pilot_stop] : [];
      case 45: return ["chip_advance","chip_cooling"].includes(r[36]) ? [jobs[r[36] === "chip_advance" ? "chip_refund" : "chip_neighbor"]] : [];
      default: return [];
    }
  },
  procurement(s, choice, rubric) {
    const r = s.labChoices, x = choice.late || {};
    const sector = x.sector || "civic";
    r.citySector = sector;
    r.cityExtra = x.extra || (choice.order === "three" ? "approve" : "hold");
    r.cityRepeat = x.repeatOrder || (choice.order === "repeat" ? "approve" : "hold");
    const issues = [];
    const cost = { civic:2, print:3, daily:1 }[sector];
    if (choice.option==="city" && ["district","partner"].includes(r[31])) issues.push(rubric.audit);
    if (sector === "civic") {
      if (r[25] !== "cap_two") issues.push(rubric.cap);
      if (r[28] !== "fixed_limit") issues.push(rubric.limit);
      if (r[31] !== "audit") issues.push(rubric.audit);
    } else {
      r.citySignoff = x.signoff || "draft";
      if (r.citySignoff !== "signed") issues.push(rubric[sector + "Permit"]);
      if (sector === "print" && r[20] !== "proof_print" && !["proof_title","local_sample"].includes(r[23]) &&
          !s.owned.includes("skill_design_2")) issues.push(rubric.printProof);
      if (sector === "daily" && !["owner","ceiling","parcel_audit","parcel_local"].includes(r[29]) &&
          !s.owned.includes("skill_source_2")) issues.push(rubric.dailyProof);
    }
    if (choice.order === "hold" || r.cityExtra !== "hold" || r.cityRepeat !== "hold") issues.push(rubric[sector === "civic" ? "order" : sector + "Order"]);
    if ((s.v.credits || 0) < cost) issues.push(rubric[sector === "civic" ? "cash" : sector + "Cash"]);
    return { cost, issues, paid:rubric[sector === "civic" ? "paid" : sector + "Paid"] };
  },
  aftercareTracks(s) {
    if (s.week !== 49 || !s.ending || s.epilogue) return [];
    if (s.ending === "integrate") return ["repair"];
    const r = s.labChoices || {};
    const apprentice = s.contracts?.recruit === "signed" || ["recruit","mentor","rotate"].includes(r[38]);
    const preserved = ["archive","duty","shared"].includes(r[40]) || ["shop","returns","jointName","diary","answer"].includes(r.hearingFeature) ||
      (s.care?.versions || []).some(version=>version.mode === "keep" || version.mode === "duty");
    const local = s.ending === "local" || r[41] === "neighborhood" || r[42] === "keep" ||
      (s.ending !== "closed" && (s.diplomas?.includes("g4_local") || s.economy?.active?.includes("local") || s.contracts?.cityReview === "local"));
    const tracks = [];
    if (preserved || local) tracks.push("village");
    if (apprentice) {
      if (s.contracts?.recruit === "signed" || r[38] === "recruit") tracks.unshift("apprentice");
      else tracks.push("apprentice");
    }
    return tracks;
  },
  aftercare(s, option, c, choice) {
    const r = s.labChoices, t = s.epilogue, first = option.id === "first", week = s.week;
    if (week === 49) r.afterContact = t === "repair" ? (first ? "ticket" : "queue") : t === "apprentice" ? (first ? "human" : "small") : (first ? "oldName" : "askName");
    if (week === 50) r.afterTask = t === "repair" ? (first ? "phone" : "ledger") : t === "apprentice" ? (first ? "count" : "undo") : (first ? "shop" : "consent");
    if (week === 50) {
      const x = choice.late || {};
      if (t === "apprentice") r.afterPractice = x.practiceCount === "2" ? "practiceOK" : "practiceRetry";
      if (t === "repair" && !first) r.afterPractice = x.ticketMatch === "2" ? "matched" : "mismatch";
      if (t === "village" && !first) {
        r.afterPractice = x.broadcastOK === "yes" ? "withConsent" : "noConsent";
        if (r.afterPractice === "noConsent") r.afterTask = "shop";
      }
      if (r.afterPractice && !["practiceRetry","mismatch","noConsent"].includes(r.afterPractice)
          && (typeof module !== "undefined" ? require("./engine.js").rushedAnswer(s) : rushedAnswer(s))) {
        r.afterPractice = {apprentice:"practiceRetry",repair:"mismatch",village:"noConsent"}[t];
        if (t === "village") r.afterTask="shop";
      }
      if (r.afterPractice) return c.lateCampaign.practice[r.afterPractice];
    }
    if (week === 51) r.afterRemedy = t === "repair" ? (first ? "appeal" : "split") : t === "apprentice" ? (first ? "compare" : "return") : (first ? "calendar" : "rota");
    if (week === 52) {
      r.afterOwner = t === "repair" ? (first ? "resident" : "shared") : t === "apprentice" ? (first ? "human" : "shared") : (first ? "keeper" : "resident");
      return c.lateCampaign[t];
    }
    return null;
  }
};
if (typeof module !== "undefined") module.exports = LateCampaign;

// Concrete v2 skill costs and follow-ups; dates/counters stay in the native numeric fieldBook.
function adjustIncident(e,s,delta,ok) {
    if(!ok && s.owned.includes("v2_apology")) {
      const risk=["heat","leak","collapse","sycophancy","darkness","babble"];
      for(const key of Object.keys(delta)) if(risk.includes(key)?delta[key]>0:delta[key]<0)delta[key]*=.7;
      delta.hype=(delta.hype||0)-1;
    }
    if(!ok && s.owned.includes("v2_flawless"))delta.hype=(delta.hype||0)-2;
  }

// The sponsor cuts in between sentences, never inside a word: after the sentence that ends nearest the middle.
function insertAd(value, ad) {
  const ends = [...value.matchAll(/[。！？][”’」]?|[.!?][”’"')]*(?=\s|$)/g)].map(m=>m.index+m[0].length);
  const middle = value.length/2;
  const at = ends.length ? ends.reduce((a,b)=>Math.abs(b-middle)<Math.abs(a-middle)?b:a) : value.length;
  const head = value.slice(0,at), tail = value.slice(at);
  // removeAd gives back the one space after an ASCII stop, so only that one is dropped here.
  return head+" "+ad+" "+(/[.!?][”’"')]*$/.test(head) ? tail.replace(/^ /,"") : tail);
}
// Undo insertAd, and the older cut in the middle of the text.
function removeAd(text, ad) {
  const split = text.split(" "+ad+" ");
  if (split.length !== 2) return null;
  const [head,tail] = split;
  return head+(/[.!?][”’"')]*$/.test(head) && tail && !/^\s/.test(tail) ? " " : "")+tail;
}

function createV2Rules(api) {
  const has = (s,id) => s.owned.includes(id);
  const text = () => api.content().v2?.text || {};
  function tone(s) {
    const t=text(), lines=[];
    if(has(s,"v2_mbti")) lines.push(t["personality"+((s.fieldBook?.personality||1)-1)]);
    const voice=s.flags.find(f=>f.startsWith("distillVoice:"));
    if(voice) lines.push(api.content().rivals.find(r=>r.id===voice.slice(13))?.motto);
    if ((s.fieldBook?.relearnCount || 0) > 3) lines.push(s.fieldBook.relearnCount === 4 ? t.repeatTone : t.repeatMore);
    return lines.filter(Boolean).join("\n");
  }
  function score(e,s) {
    let result=0;
    for(const [key,weight] of Object.entries(e.weights)) {
      const multiplier=has(s,"v2_chain") ? key==="intel"?1.1:key==="charm"?.95:1 : 1;
      const sales=key==="charm" && has(s,"p_good_q") && has(s,"v2_emotive_voice");
      const meditation=key==="intel" && has(s,"c_think") && has(s,"v2_deliberate");
      result+=weight*(s.v[key]||0)*multiplier*(sales?1.2:meditation?1.3:1);
    }
    if(has(s,"v2_moe")) {
      result*=1.05;
      if(api.random(s)<.05) {result*=.5;(s.fieldBook ||= {}).wrongPersonaWeek=s.week;}
    }
    return result;
  }
  const outcome=adjustIncident;
  function line(e,s,value) {
    const t=text();
    if(has(s,"d_meme") && (e.weights.accuracy || e.difficulty>=20))value+="\n"+t.formalMeme;
    if(s.fieldBook?.wrongPersonaWeek===s.week)value+="\n"+t.wrongPersona;
    if(s.flags.includes("ads")) {
      value=insertAd(value,t.chicken);
    }
    return value;
  }
  function openRelease(s) {
    const ledger = s.economy;
    if (!ledger || !(has(s,"b_open") || ledger.forkRights?.length || s.combos?.includes("k_people"))) return;
    const copier = s.rivals?.find(r => r.id === "qwerox");
    const community = s.rivals?.find(r => r.id === "blockllama");
    if (!copier || !community) return;

    if (!s.flags.includes("open_forks_shipped")) {
      for (const [team, edition] of [[copier,"fork-pocket"], [community,"fork-intercom"], [community,"fork-erratum"]]) {
        const releases = team.releasedProducts ||= [];
        if (!releases.includes(edition)) releases.push(edition);
      }
      s.flags.push("open_forks_shipped");
    }
    if (!s.combos?.includes("k_people") || s.flags.includes("open_people_installed")) return;
    for (const rival of [copier, community]) {
      rival.stats.friendship = Math.min(100, (rival.stats.friendship || 0) + 20);
    }
    const spread = ledger.spread ||= {};
    for (const device of ["forkCalculator","forkInterphone","forkToaster"]) spread[device] = (spread[device] || 0) + 1;
    s.flags.push("open_people_installed");
  }

  function reportOpenRelease(s,report) {
    openRelease(s);
    const t = text(), c = api.content();
    if (s.flags.includes("open_forks_shipped") && !s.flags.includes("open_forks_reported")) {
      const stored = s.care?.questionIndex;
      let index = Number.isInteger(stored) && stored >= 0 ? stored : c.firstQuestions.findIndex(pair => pair[0] === s.firstQ);
      if (index < 0 && api.birthQuestionIndex && Number.isInteger(s.seed)) index = api.birthQuestionIndex(s.seed);
      const reply = c.care.answers[index]?.[0] || c.care.lines.fallbackQuestion;
      const corrected = (typeof module !== "undefined" ? require("./engine.js").fill : fill)(reply, s);
      report.notes.push(t.forkPocket,t.forkIntercom,t.forkErratum + "\n" + (s.fieldBook?.privacyMasked ? c.field.masked : s.firstQ + "\n" + s.firstWrong + " → " + corrected));
      s.flags.push("open_forks_reported");
    }
    if (s.flags.includes("open_people_installed") && !s.flags.includes("open_people_reported")) {
      report.notes.push(t.peopleDevices);
      s.flags.push("open_people_reported");
    }
  }

  function week(s,report) {
    const log=s.fieldBook ||= {}, t=text();
    if(log.v2Week===s.week)return;
    log.v2Week=s.week;
    reportOpenRelease(s,report);
    const quiet = has(s,"v2_security") && has(s,"p_angel");
    const incidents=["fingerAccident","runAccident","classAction","regulation"];
    const note=(key,delta)=>{
      if (incidents.includes(key)) outcome({},s,delta,false);
      api.apply(delta,s);report.notes.push(t[key]);
    };
    for (const step of report.steps || []) {
      if (step.a.id === "v2_illustration_job" && !quiet && api.random(s) < 0.15) note("fingerAccident",{trust:-1});
      if (step.a.id === "v2_voice_job" && !log.actorContactWeek) {
        log.actorContactWeek=s.week;
        report.notes.push(t.actorContact);
      }
      if (step.a.id === "v2_video_job" && api.random(s) < 0.20) note("videoHit",{hype:8});
    }
    if(has(s,"v2_mbti")) {
      log.personality=1+Math.floor(api.random(s)*3);
      api.apply({[["charm","intel","creativity"][log.personality-1]]:1},s);
      report.notes.push(t["personality"+(log.personality-1)]);
    }
    if(has(s,"v2_payment") && (s.v.sycophancy||0)>=50) {
      note("weeklyGift",{credits:-2});log.giftWeek=s.week;
    } else if(!quiet && has(s,"v2_payment") && api.random(s)<.05) {
      note("oddPurchase",{credits:-2});log.oddPurchaseWeek=s.week;
    }
    if (!quiet && has(s,"p_cool") && api.random(s)<.15) {
      api.apply({hype:-1},s);log.coolInquiryWeek=s.week;report.notes.push(api.content().resourceRules.spotcheck);
    }
    if(!quiet && has(s,"v2_captcha") && api.random(s)<.1) {
      if (has(s,"v2_government") && log.waivedRegulationGen!==s.gen) {
        log.waivedRegulationGen=s.gen;
        report.notes.push(api.content().nodes.find(n=>n.id==="v2_government").card);
      } else {note("regulation",{hype:-2});log.regulationWeek=s.week;}
    }
    if(!quiet && has(s,"v2_runfirst") && api.random(s)<.1)note("runAccident",{credits:-1,trust:-1});
    if(has(s,"b_open"))s.v.leak=100;
    if(has(s,"v2_datacenter") && !log.powerBillWeek) {
      note("powerBill",{credits:-2});log.powerBillWeek=s.week;
    }
    if(has(s,"v2_nuclear")) {
      if(!log.environmentWeek){note("environment",{hype:-2,heat:-2});log.environmentWeek=s.week;}
      else if(s.week>log.environmentWeek && !log.governmentWeek){note("government",{credits:-2,trust:1});log.governmentWeek=s.week;}
    }
    if((log.copyrightCount||0)>=3 && !s.flags.includes("lawsuit_immune") && !log.classActionWeek) {
      note("classAction",{credits:-3,hype:-2});log.classActionWeek=s.week;
    }
  }
  return {tone,score,outcome,line,week,openRelease};
}
if(typeof module!=="undefined")module.exports={createV2Rules,adjustIncident,insertAd,removeAd};

// This function only reads the run. The weekly reporter records and rewards each key once.
function earlyRivalStoryKeys(s) {
  const keys = [];
  const answers = s.press?.answers || {};
  const choices = s.labChoices || {};
  const matches = s.matchBook || {};

  if (s.gen === 5 && s.diplomas?.includes("g2_joint")) keys.push("standard_coauthor");
  if (s.gen === 6 && answers.press_4 === "cover") keys.push("wait_for_answer");

  if (answers.press_47 === "shift" || answers.press_47 === "separate") keys.push("originals_truce");
  if (answers.press_17 === "broadcast" && answers.press_31 === "dispatch") keys.push("broadcast_rights");
  if (matches.match_12 === "joint" && answers.press_31 === "person") keys.push("broadcast_aid");

  const licensed = choices[12] === "license";
  if (licensed && answers.press_14 === "license" && choices[35] === "share") keys.push("shared_archive");
  if (licensed && answers.press_14 === "public" && answers.follow_8 === "release") keys.push("first_line_invoice");

  if (choices[26] === "minutes_check" && choices[28] === "review_queue") keys.push("away_approval");
  if (s.gen <= 2 && matches.match_4 === "joint") keys.push("old_pc_help");
  if (s.gen >= 4 && s.flags?.includes("rival_story:old_pc_help") && s.v?.credits <= 2) keys.push("old_pc_rescue");
  return keys;
}

if (typeof module !== "undefined") module.exports = {earlyRivalStoryKeys};

// The caller records delivered keys. Reading an old save must not create fields.
function lateRivalStoryKeys(s) {
  const answers = s.press?.answers || {};
  const matches = s.matchBook || {};
  const choices = s.labChoices || {};
  const week = s.week;
  const keys = [];
  if (week > 48) return keys;

  if (week >= 9 && ["joint", "win"].includes(matches.match_10)) keys.push("qwerox_old_terminal");
  if (week >= 33 && answers.press_38 === "community") keys.push("ultra9_repair_app");
  if (week >= 39 && week <= 40 && answers.press_38 === "warranty") keys.push("ultra9_warranty_hearing");
  if (week >= 25 && ["joint", "win"].includes(matches.match_18) && s.firstWrong) keys.push("factorymax_retro_subtitle");
  if (answers.press_15 === "share" && answers.press_35 === "llama") keys.push("blockllama_local_outage");
  if (week >= 25 && ["proof", "partner"].includes(answers.press_22)) keys.push("midpower_overhead_festival");
  if (week >= 41) keys.push("applater_hospital_route");

  if (week === 40) {
    if (choices[39] === "ask_cast_scope") keys.push("characterco_cast_scope");
    else if (["joint", "win"].includes(matches.match_7)) keys.push("characterco_cast_seats");
  }
  if (answers.press_30 === "discard") keys.push("drbench_open_control");
  if (answers.press_30 === "buy_score" && s.firstWrong) keys.push("drbench_bought_mark");
  return keys;
}

if (typeof module !== "undefined") module.exports = {lateRivalStoryKeys};

// Contests only change numeric rival stats and existing player flags, including in older saves.
const rivalContests = (() => {
  const team = (s, id) => s.rivals.find(r => r.id === id);
  const line = (text, s) => (typeof module !== "undefined" ? require("./engine.js").fill : fill)(text, s);
  const mark = (s, flag) => { if (!s.flags.includes(flag)) s.flags.push(flag); };

  function beginDiss(s, rival) {
    if (rival.id !== "grokstar" || s.ending || s.week > 46) return;
    const stats = rival.stats;
    if (!stats.memeOffer && !stats.memeStart && stats.memeDeclined !== s.week) stats.memeOffer = s.week;
  }

  function offers(s, c) {
    if (s.ending) return [];
    const t = c.rivalContests, entries = [];
    const grok = team(s, "grokstar")?.stats, mid = team(s, "midpower")?.stats;
    if (grok?.memeOffer && !grok.memeStart && s.week <= 46) {
      entries.push({id:"contest_meme",title:t.memeTitle,a:t.memeAccept,b:t.memeDecline,selected:0,canA:true,canB:true});
    }
    if (mid?.fingerOffer && !mid.fingerAnswer) {
      entries.push({id:"contest_fingers",title:t.fingerTitle,a:t.fingerEvidence,b:t.fingerDraw,selected:0,canA:true,canB:true});
    }
    return entries;
  }

  function answer(s, c, input) {
    const match = /^((?:contest_meme|contest_fingers))\.([ab])$/.exec(input);
    if (!match || !offers(s,c).some(row => row.id === match[1])) return false;
    const accepted = match[2] === "a";
    if (match[1] === "contest_meme") {
      const stats = team(s,"grokstar").stats;
      stats.memeOffer = 0;
      if (accepted) { stats.memeStart = s.week; stats.memePoints = 0; }
      else stats.memeDeclined = s.week;
    } else {
      team(s,"midpower").stats.fingerAnswer = accepted ? 1 : 2;
    }
    return true;
  }

  function weekly(s, c) {
    const news = [], t = c.rivalContests;
    const judge=typeof module !== "undefined" ? require("./engine.js").fixedJudgment : fixedJudgment;
    const grok = team(s,"grokstar")?.stats;
    if (grok?.memeStart && !grok.memeDone && grok.memeLast !== s.week) {
      grok.memeLast = s.week;
      // Round one is a comeback, round two is a remix, round three calls for both.
      const round = (grok.memeRounds || 0) + 1;
      const score = stats => (round !== 2 ? stats.charm || 0 : 0) + (round !== 1 ? stats.creativity || 0 : 0);
      const won = score({charm:judge(s,"charm"),creativity:judge(s,"creativity")}) > score(grok);
      grok.memeRounds = round;
      if (won) grok.memePoints++;
      news.push(line(won ? t.memePoint : t.memeMiss, s));
      if (round === 3) {
        grok.memeDone = s.week;
        if (grok.memePoints < 2) mark(s,"meme_face_template");
        news.push(line(grok.memePoints >= 2 ? t.memeWin : t.memeLose,s));
      }
    }

    const mid = team(s,"midpower")?.stats;
    if (!mid) return news;
    if (!mid.fingerOffer) {
      const publicScore = s.economy?.publicStats?.creativity;
      if (Number.isFinite(publicScore) && s.rivals.every(r => publicScore > (r.stats.creativity || 0))) {
        mid.fingerOffer = s.week;
        news.push(line(t.fingerNews,s));
      }
    } else if (mid.fingerAnswer && !mid.fingerDone) {
      mid.fingerDone = s.week;
      const skill = mid.fingerAnswer === 1 ? "accuracy" : "creativity";
      const won = judge(s,skill) > (mid[skill] || 0);
      if (!won) mark(s,"seven_finger_nickname");
      news.push(line(won ? t.fingerWin : t.fingerLose,s));
    }
    return news;
  }

  return {beginDiss,offers,answer,weekly};
})();

if (typeof module !== "undefined") module.exports = {rivalContests};

// Kiwoo AI 게임 엔진. 규칙은 이 파일 하나뿐이다.
// iOS는 JavaScriptCore에서 실행하고, Node는 같은 규칙을 캠페인 검증에 사용한다.
// 상태(s)는 순수 JSON 객체라 그대로 저장·전달할 수 있다.
const CORE = ["intel","charm","speed","accuracy","creativity"], TEND = ["bluntness","jailbreak","openness"];
const FIRST_GRADUATION = 8, LAB_GRADUATION = 16;
let remoteLive = [];
let C, seedSource = Math.random;
function setContent(c) { C = c; remoteLive = []; }
// Tests can supply entropy at birth. Every subsequent draw belongs to this save.
function setRand(f) { seedSource = f; }
function legacySeed(s) {
  let hash = 2166136261;
  const identity = JSON.stringify([s.name, s.firstQ, s.firstWrong, s.gen, s.week, s.last]);
  for (let i = 0; i < identity.length; i++) hash = Math.imul(hash ^ identity.charCodeAt(i), 16777619);
  return hash >>> 0;
}
function randomFor(s) {
  if (!Number.isInteger(s.seed)) s.seed = legacySeed(s);
  const state = Number.isInteger(s.rngState) ? s.rngState : s.seed;
  s.rngState = (state + 0x6D2B79F5) >>> 0;
  let v = Math.imul(s.rngState ^ (s.rngState >>> 15), s.rngState | 1);
  v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
  return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
}
const rnd = (a, s) => a[Math.floor(randomFor(s) * a.length)];
const val = (s, k) => s.v[k] || 0;
const cap = s => [20,35,50,65,80,100][Math.min(s.gen,6)-1];
const uiStage = s => s.flags.includes("stay_terminal") ? 0 : Math.max(s.gen >= 2 ? 3 : 0, [6,5,4,3,2,1].find(stage => s.flags.includes("ui"+stage)) || 0);
const hall = s => Math.max(0, val(s,"creativity")*.4 + val(s,"heat")*.3 - val(s,"accuracy")*.5);
// Combo and node flags (red_pen, stock_check) lower the diploma-trial failure chance.
const answerFailureChance = s => Math.max(0, Math.min(100, hall(s) + (val(s,"speed") - val(s,"accuracy") >= 20 ? 15 : 0) + (s.owned.includes("v2_human")?5:0)
  - (s.flags.includes("red_pen")?10:0) - (s.flags.includes("stock_check")?5:0)
  - (s.owned.includes("v2_approve")?6:0) - (s.owned.includes("n_screen")?4:0) - (s.owned.includes("nx_date")?4:0)));
// k_people (cheap_node) cuts node GP cost by 1, never below 1.
const nodeCost = (n, s) => n.cost && s.flags.includes("cheap_node") ? Math.max(1, n.cost - 1) : n.cost;
// Oldest first. Never store rendered lines, names, or copies of the game.
function validReads(ids) {
  return Array.isArray(ids) && ids.length <= 512 &&
    ids.every(id => typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,96}$/.test(id)) ? ids : [];
}
function remember(s,id) {
  const ids = s.readIds ||= [];
  const i = ids.indexOf(id);
  if (i >= 0) ids.splice(i,1);
  ids.push(id);
  if (ids.length > 512) ids.shift();
}
function age(s,id) {
  return s.replaying && Array.isArray(s.readIds) ? s.readIds.indexOf(id) : -1;
}
function fresh(s,pool,key) {
  if (!s.replaying || pool.length < 2) return pool;
  const ranks = pool.map(x=>age(s,key(x))), oldest = Math.min(...ranks);
  return pool.filter((_,i)=>ranks[i]===oldest);
}
function lineIndex(s,key,pool,normal) {
  if (!s.replaying || age(s,key+normal)<0) return normal;
  return fresh(s,pool.map((_,i)=>i),i=>key+i)[0];
}
const eventKey = e => "e:"+e.id;
// Archived packs: a seeded, pure hash of the run seed and week picks one unseen pack (no RNG draw).
function pickArchivedLive(s, now) {
  const pool = fresh(s,(C.archivedLive || []).filter(p => Date.parse(p.end) <= now && !s.seen.includes(p.id)),eventKey);
  if (!pool.length) return null;
  let x = ((s.seed ?? legacySeed(s)) ^ Math.imul(s.week, 0x9E3779B1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85EBCA6B) >>> 0;
  return pool[((x ^ (x >>> 13)) >>> 0) % pool.length];
}
// Fixed briefs still require the right evidence; rushing adds the same 15% risk at commitment.
const rushedAnswer = s => val(s,"speed") - val(s,"accuracy") >= 20 && randomFor(s) < .15;
const legalAnswerWrong = s => {
  const measured={...s,v:{...s.v}};
  for (const key of ["accuracy","creativity","speed"]) measured.v[key]=fixedJudgment(s,key);
  return randomFor(s)*100 < answerFailureChance(measured);
};
const v2Rules = () => (typeof module !== "undefined" ? require("./v2.js").createV2Rules : createV2Rules)({content:()=>C,apply,random:randomFor,
  birthQuestionIndex:seed=>Math.floor(randomFor({seed})*C.firstQuestions.length)});
const toneLine = s => [C.economy?.text?.[val(s,"bluntness")>0 ? "toneDirect" : val(s,"bluntness")<0 ? "tonePraise" : "tonePlain"],v2Rules().tone(s)].filter(Boolean).join("\n");
function worldIndex(s) {
  return CORE.reduce((sum,k)=>sum+val(s,k),0) + C.world.rivals.reduce((sum,id)=>{
    const stats = s.rivals.find(r=>r.id===id)?.stats || rdef(id).stats;
    return sum + CORE.reduce((total,k)=>total+(stats[k]||0),0);
  },0);
}
const worldStage = s => C.world.thresholds.filter(t=>worldIndex(s)>=t).length;
function quietModel(s) { return s.owned.includes("v2_security") && s.owned.includes("p_angel"); }
function drawIncident(pool,s) {
  pool = fresh(s,pool,eventKey);
  const praise = pool.find(e => e.id === "v2_rollback");
  if (praise && pool.length > 1 && s.owned.includes("p_good_q") && s.owned.includes("v2_emotive_voice")) {
    if (randomFor(s) < Math.min(1,2/pool.length)) return praise;
    pool = pool.filter(e=>e!==praise);
  }
  // Incidents a skill or a stat opened, and the parts of a chained story, come first half of the time; otherwise one run rarely holds a whole chain.
  const chained = new Set(C.events.flatMap(e => e.requiresSeen || []));
  const earned = pool.filter(e => e.requiresNodes || e.requiresSeen || e.when || chained.has(e.id));
  return rnd(earned.length && randomFor(s) < .5 ? earned : pool, s);
}
const worldEvents = s => {
  if (quietModel(s)) return [];
  const ids = C.world.stages[worldStage(s)].events;
  // The world index outruns the stages, so an incident is also open in its own generation (no gen = the first).
  // One that a skill unlocks stays open afterwards, however late the skill comes.
  return [...C.events,...C.conceptEvents].filter(e=>(ids.includes(e.id) || (e.gen || 1) === s.gen || ((e.continues || e.requiresNodes) && e.gen <= s.gen)) && !s.seen.includes(e.id)
    && (e.requiresSeen||[]).every(id=>s.seen.includes(id)) && (e.requiresNodes||[]).every(id=>s.owned.includes(id))
    && (e.when||[]).every(c=>holds(c,s,{stats:{}})));
};
// Final consonant in the spoken digit: 일, 칠 and 팔 end in ㄹ.
const josa = (w, a, b) => {
  const u = w.charCodeAt(w.length - 1);
  return /[013678]$/.test(w) || (u >= 0xAC00 && u <= 0xD7A3 && (u - 0xAC00) % 28) ? a : b;
};
const josaRo = w => {
  const u = w.charCodeAt(w.length - 1), b = (u - 0xAC00) % 28;
  return /[036]$/.test(w) || (u >= 0xAC00 && u <= 0xD7A3 && b && b !== 8) ? "으로" : "로";
};
const privateLine = (s, value) => s.fieldBook?.privacyMasked ? C.field.masked : value;
// Resolve particles before substituting player text, which may itself contain $ or braces.
const nameParticles = [["이에요","예요"],["이었","였"],["은","는"],["이","가"],["을","를"],["과","와"]];
function withParticles(text, name, wrong) {
  if (text.includes("{name}")) {
    for (const [a,b] of nameParticles) {
      const form = "{name}" + josa(name,a,b);
      text = text.replaceAll("{name}"+a, () => form).replaceAll("{name}"+b, () => form);
    }
    text = text.replaceAll(/\{name\}(?:으로|로)/g, () => "{name}"+josaRo(name));
  }
  if (!text.includes("{wrong}”") || !wrong) return text;
  const spoken = wrong.replace(/[.!?…。！？\s]+$/u, "");
  return text.replaceAll(/\{wrong\}”(이라|이|을)/g, (_,part) =>
    "{wrong}”"+josa(spoken,part,part === "이라" ? "라" : part === "이" ? "가" : "를"));
}
const fill = (t, s) => {
  const wrong = t.includes("{wrong}") ? privateLine(s, s.firstWrong) : undefined;
  return withParticles(t,s.name,wrong).replaceAll(/\{(name|wrong)\}/g, (_,k) => k === "name" ? s.name : wrong);
};
const rdef = id => C.rivals.find(r => r.id === id);

const rivalState = r => ({ id: r.id, stats: {intel:0,charm:0,speed:0,accuracy:0,creativity:0,hype:0,security:3,bluntness:0,jailbreak:0,openness:0,enmity:0,friendship:0,heat:0,...r.stats}, cd: {}, pending: null });

function nodeRival(n) {
  return n.rivalReact || C.rivals.find(r=>r.specialty===Object.keys(n.delta||{}).filter(k=>CORE.includes(k)).sort((a,b)=>(n.delta[b]||0)-(n.delta[a]||0))[0])?.id;
}

function newGame(name, seed = Math.floor(seedSource() * 4294967296), history, seenFinals) {
  const readIds = [...new Set(validReads(history))];
  const stream = { seed: seed >>> 0, readIds, replaying: readIds.length > 0 };
  const index = lineIndex(stream,"q:",C.firstQuestions,Math.floor(randomFor(stream)*C.firstQuestions.length));
  const q = C.firstQuestions[index];
  remember(stream,"q:"+index);
  // Native saves persist fieldBook as integers. Absent on pre-R7 runs.
  stream.fieldBook = {styleSlots:0, examVersion:1};
  if (Array.isArray(seenFinals) && seenFinals.length) {
    const known = new Set(C.finals.map(e => e.id));
    stream.seenFinals = [...new Set(seenFinals.filter(id => known.has(id)))];
  }
  return { ...stream, name, week: 1, gen: 1, economy: { scale: 1, active: [], spread: {}, history: [], exposure: 0, limit: 2 }, v: { credits: 6, security: 3, gp: 2, speed: 1, intel: 1, trust: 1, charm: 1 }, owned: [], flags: [], combos: [], seen: [],
    rivals: C.rivals.filter(r => C.world.rivals.includes(r.id) || (r.gen || 1) === 1).map(rivalState),
    firstQ: q[0], firstWrong: q[1], priceWar: 0, last: [], ending: null, rank: null, talked: 0, cards: [], contracts: {} };
}
function apply(d, s) {
  for (const [k, x] of Object.entries(d)) {
    if (quietModel(s) && x>0 && (k==="credits" || k==="collapse")) continue;
    let growth=1;
    if(x>0 && k==="charm" && s.owned.includes("d_wiki"))growth*=.8;
    if(x>0 && k==="hype" && (s.owned.includes("v2_security") || s.owned.includes("v2_closed")))growth*=.7;
    let n = val(s, k) + x*growth;
    if (CORE.includes(k)) n = Math.min(Math.max(n, 0), cap(s));
    else if (TEND.includes(k)) n = Math.min(Math.max(n, -50), 50);
    else if (k === "heat") n = Math.min(Math.max(n, 0), 120);
    else if (k === "darkness") n = Math.min(Math.max(n, 0), 100);
    else if (k === "collapse") n = Math.min(Math.max(n, 0), 6);
    else n = Math.max(n, 0);
    s.v[k] = n;
  }
  if(s.owned.includes("b_open"))s.v.leak=100;
}
function status(n, s, checkFunds = true) {
  if ((n.gen || 1) > s.gen) return ["locked", `${n.gen}세대에서 열림`];
  if (s.owned.includes(n.id)) return ["owned"];
  if (n.eventOnly) return ["locked",n.card];
  const ex = (n.excludes||[]).find(x => s.owned.includes(x) && !s.flags.includes("switchable:"+x));
  if (ex) {
    const selected = C.nodes.find(m=>m.id===ex).name;
    return ["locked", `이번 세대에서 '${selected}' 선택함 · 다음 버전에서 변경`];
  }
  const trained = id => s.owned.includes(id) || (n.track === "cross" && s.flags.includes("studied:"+id));
  const rq = (n.requires||[]).find(x => !trained(x));
  if (rq && !(n.alternate && n.alternate.every(id => s.owned.includes(id)))) return ["locked", `'${C.nodes.find(m => m.id === rq).name}' 먼저`];
  if (checkFunds && val(s,"gp") < nodeCost(n,s)) return ["locked", "연구점 부족"];
  if (checkFunds && val(s,"credits")+(n.delta?.credits||0)<0) return ["locked", C.economy.text.funds];
  return ["ok"];
}
function checkCombos(s) {
  const got = [];
  for (const c of C.combos) if (!s.combos.includes(c.id) && c.requires.every(r => s.owned.includes(r)) && (!c.relearns || (s.fieldBook?.relearnCount || 0) >= c.relearns)) {
    s.combos.push(c.id);
    // Combo flags are rule hooks (ads, honeypot, lawsuit_immune...) read by the existing consumers.
    for (const f of c.flags || []) if (!s.flags.includes(f)) s.flags.push(f);
    apply(c.delta, s); got.push(c);
  }
  return got;
}
function buy(n, s) {
  if (status(n, s)[0] !== "ok") return [];
  for (const id of n.excludes || []) {
    if (!s.owned.includes(id)) continue;
    const previous = C.nodes.find(node => node.id === id);
    s.owned = s.owned.filter(owned => owned !== id);
    s.flags = s.flags.filter(flag => flag !== "switchable:"+id && !(previous.flags || []).includes(flag));
    if (s.economy) {
      const specialty = C.economy.specialties.find(x=>x.node===id || x.legacy===id);
      const operation = specialty?.id || id;
      if (s.economy.active.includes(operation)) ops.specialty(s,operation,false);
    }
  }
  s.v.gp -= nodeCost(n,s);
  s.owned.push(n.id);
  const reactingId=nodeRival(n);
  let competitor=s.rivals.find(r=>r.id===reactingId);
  if (!competitor && reactingId) {
    competitor=rivalState(rdef(reactingId));
    s.rivals.push(competitor);
  }
  if (competitor) competitor.stats.enmity=Math.min(100,(competitor.stats.enmity||0)+5);
  s.flags.push(...(n.flags || []));
  if (!s.flags.includes("studied:"+n.id)) {
    if (n.delta) apply(n.delta,s);
    if(n.flags?.includes("distill"))playerDistill(s);
    if(n.id==="v2_agi")(s.fieldBook ||= {}).agiUntil=s.week+2;
    if (n.excludes?.length) s.flags.push("studied:"+n.id);
  }
  if (n.id !== "u_terminal" && (n.branch === C.nodes.find(x=>x.id==="u_gui").branch || ["workbench","product"].includes(n.track)) && !s.flags.includes("paid_ui")) s.flags.push("paid_ui");
  const combos = checkCombos(s);
  if (n.id === "b_open" || n.id === "c_diet") v2Rules().openRelease(s);
  updateContracts(s);
  return combos;
}
const benchRules = () => typeof module !== "undefined" ? require("./bench.js") : {benchExam,benchTest,benchWeek,benchBulk,benchPublish};
const earlyCareRules = () => typeof module !== "undefined" ? require("./care.js")
  : {careActionDelta, recordCareAction, careBoard, careRespond, careEndWeek, careVersion, careComparison, recordRemark};
const sceneRules = () => typeof module !== "undefined" ? require("./scenes.js") : {sceneExam,sceneRecord,sceneAlbum};
const fieldRules = () => typeof module !== "undefined" ? require("./research.js") : {fieldWork,fieldSettlement};
// Keep the old preview line until settlement so overrides and appended notes survive.
function actionPool(a) {
  const pool = a.kind === "rest" ? [a.line, ...(C.aiVoice?.restLines || [])] : a.lines ? [a.line, ...a.lines] : null;
  return pool;
}
function actionLine(a,s) {
  const pool = actionPool(a);
  return pool ? pool[s.week % pool.length] : a.line;
}
const AI_MOOD = { ai_happy: "happy", ai_shock: "shock", ai_think: "think", ai_sleep: "sleep" };
function voiceLine(s,kind,key) {
  const pool = C.aiVoice?.[kind]?.[key];
  if (!pool?.length) return "";
  const prefix = kind+":"+key+":";
  const saved = s.fieldBook?.[prefix];
  if (saved != null && Math.floor(saved/100) === s.week) return pool[saved%100];
  return pool[lineIndex(s,prefix,pool,s.week%pool.length)];
}
function recordVoice(s,kind,key,week) {
  const pool = C.aiVoice?.[kind]?.[key];
  if (!pool?.length) return;
  const prefix = kind+":"+key+":";
  const i = lineIndex(s,prefix,pool,week%pool.length);
  (s.fieldBook ||= {})[prefix] = week*100+i;
  remember(s,prefix+i);
}
// What the week was about, from the slots that ran and what they changed. The week that starts next carries it.
const SETTLE = ["overheat","bad","learned","earned","cooled","mixed","good"];
function settleTone(s,r) {
  const d = r.weekDelta, count = kind => r.steps.filter(x=>x.a.kind===kind).length;
  const learned = CORE.concat("trust").reduce((sum,k)=>sum+(d[k]||0),0), credits = d.credits||0;
  const tier = r.event?.tier;
  if (s.fieldBook?.overheatWeek === s.week) return 0;
  if (tier === "대참사") return 1;
  if (tier === "성공" || tier === "대성공") return 6;
  if (count("rest") >= 2 && (d.heat||0) < 0) return 4;
  if (credits < 0 && learned < 1) return 1;
  if (count("work") >= 2 && credits > 0) return 3;
  if (count("study") >= 2 && learned > 0) return 2;
  return 5;
}
function settleKey(s,mood) {
  const tone = s.fieldBook?.settleTone;
  if (tone != null && Math.floor(tone/10) === s.week && C.aiVoice?.settle?.[SETTLE[tone%10]]) return SETTLE[tone%10];
  return s.fieldBook?.overheatWeek === s.week ? "overheat" : mood === "ai_happy" ? "good" : mood === "ai_shock" ? "bad" : "mixed";
}

const economicFactory = typeof module !== "undefined" ? require("./economy.js").createEconomicRules : createEconomicRules;
const ops = economicFactory({
  legacySeed, skillsForHeat:[...CORE,"trust"], examStat:s=>weeklyExam(s)?.stat,
  content: () => C, apply, buy, status, fieldWork: (a,s,record,budget) => fieldRules().fieldWork(a,s,C,record,budget), rivalName: id=>rdef(id).name,
  actionDelta: (a,s) => typeof earlyCareRules === "undefined" ? a.delta : earlyCareRules().careActionDelta(a,s,C),
  recordAction: (a,s) => {
    const line = actionLine(a, s);
    return typeof earlyCareRules === "undefined" ? line : earlyCareRules().recordCareAction({ ...a, line }, s, C);
  }
});
function weekProjection(s, sch, choice) {
  const result = ops.simulate(s, sch, choice?.budgets);
  // Only the retained steps survive an overheat. Forecasts modify the copy alone.
  const book = result.copy.fieldBook;
  if (book?.styleSlots != null && s.week <= 48) {
    // Positive base gains occur on 20/5/3/13/5 lessons respectively.
    // Discount common skills; only two lessons lead with creativity.
    const points = {intel:50, charm:100, speed:100, accuracy:75, creativity:125};
    const add = (key, n) => { book["style:"+key] = (book["style:"+key] || 0) + n; };
    for (const {a} of result.steps) {
      if (a.id === "declined_work") continue;
      book.styleSlots++;
      // Count the chosen activity even when caps or bonuses change realized gains.
      if (a.kind === "study") {
        for (const key of CORE) {
          if (a.delta?.[key] > 0) add(key, Math.round(a.delta[key] * points[key]));
        }
      } else {
        add(a.kind, 100);
        if (a.kind === "work" && a.delta?.charm > 0) add("charm", 50);
      }
    }
  }
  const card = labWeek(result.copy);
  return { result, card };
}
const finaleRules = () => typeof module !== "undefined" ? require("./finals.js") : { finalOptions, pickFinal, finalGap, finalWhy };
// Trained flags: "trained_*" (about 83 of them) are written by old builds and never read by any rule.
// They stay in saves for compatibility; no consumer should be added without a migration.

function contractLedger(s) {
  if (s.contracts) return s.contracts;
  // Before the inbox existed, choosing the original offer signed it immediately.
  const ledger = {};
  for (const offer of C.contacts.offers) {
    if (s.labChoices?.[offer.week] === offer.id) ledger[offer.id] = "signed";
  }
  return ledger;
}

function canOffer(offer, s, ledger) {
  return (!offer.diploma || s.diplomas?.includes(offer.diploma))
    && (offer.nodes.every(id => s.owned.includes(id)) || (offer.id === "feed" && s.owned.includes("ec_maker4")) || (offer.id === "public" && s.owned.includes("ec_agent4")) || (offer.id === "recruit" && s.owned.includes("ec_maker3") && s.owned.includes("ec_agent3")))
    && val(s, "authority") >= offer.authority
    && (offer.id !== "public" || ["direct", "partner"].includes(ledger.cityReview));
}

function contractState(s) {
  const ledger = { ...contractLedger(s) };
  for (const offer of C.contacts.offers) {
    const status = ledger[offer.id];
    if (!status && s.week >= offer.week && s.week <= 46 && canOffer(offer, s, ledger)) {
      ledger[offer.id] = "pending";
    } else if (status?.startsWith("deferred:") && s.week >= Number(status.split(":")[1])) {
      ledger[offer.id] = "pending";
    }
    if (s.week > 48 && ledger[offer.id] === "pending") ledger[offer.id] = "expired";
  }
  return ledger;
}

function updateContracts(s) { s.contracts = contractState(s); }

function contractOption(offer) {
  const chapter = C["gen" + Math.ceil(offer.week / 8)];
  return chapter.weeks.find(w => w.week === offer.week).options.find(o => o.id === offer.id);
}

function canSign(offer, s, ledger) {
  return ledger[offer.id] === "pending" && canOffer(offer, s, ledger) && val(s, "credits") >= 2;
}

function canSignInvitation(id,s) {
  const offer = C.contacts.offers.find(o=>o.id===id);
  if (!offer || s.week < offer.week || s.week > 48 || val(s,"credits") < 2) return false;
  return val(s,"authority") >= offer.authority;
}

function contractOffers(s) {
  if (s.week < 37 || s.week > 48 || s.ending) return [];
  const ledger = contractState(s);
  return C.contacts.offers.filter(offer => ledger[offer.id]).map(offer => ({
    id: offer.id, label: contractOption(offer).label, text: offer.text, deadline: 48,
    status: ledger[offer.id].split(":")[0], canAccept: canSign(offer, s, ledger),
    active: ledger[offer.id] === "signed" && offer.id !== "recruit" ? ledger["operation_" + offer.id] !== "paused" : null
  }));
}

function enableSigned(s,id) {
  if (!ops.book(s).active.includes(id) && !ops.specialty(s,id,true)) s.contracts["operation_"+id] = "paused";
}
function answerContract(id, decision, s, newsInvite = false) {
  if (s.ending || s.week < 37 || s.week > 48) return false;
  const offer = C.contacts.offers.find(o => o.id === id);
  const ledger = contractState(s);
  if (offer && id !== "recruit" && ledger[id] === "signed" && ["pause","resume"].includes(decision)) {
    return ops.specialty(s,id,decision === "resume");
  }
  if (newsInvite && offer && !ledger[id] && s.week >= offer.week) ledger[id]="pending";
  if (!offer || ledger[id] !== "pending") return false;
  if (decision === "accept" && (canSign(offer, s, ledger) || (newsInvite && canSignInvitation(id,s)))) {
    const industry = typeof module !== "undefined" ? require("./industry.js") : industryRules;
    if (id === "public" && !industry.authorized(s,"city")) return false;
    ledger[id] = "signed";
    apply({ credits: -2 }, s);
    apply(contractOption(offer).delta, s);
  } else if (decision === "decline") ledger[id] = "declined";
  else if (decision === "defer" && s.week < 48) ledger[id] = "deferred:" + (s.week + 1);
  else return false;
  s.contracts = ledger;
  if (decision === "accept") enableSigned(s,id);
  return true;
}

const lateCampaign = () => typeof module !== "undefined" ? require("./campaign.js") : LateCampaign;

function labWeek(s) {
  if (s.gen === 1) {
    let task = C.garage?.find(w => w.week === s.week);
  if (task && s.priorRuns > 0 && task.altRun) task = { ...task, ...task.altRun };
    if (!task) return task;
    const card=lateCampaign().continuityWeek(s,task,C);
    return task.week === 7 ? { ...card, intro: card.intro + "\n" + C.fair.criteria } : card;
  }
  if (s.epilogue && s.week >= 49) {
    const track = C.epilogues[s.epilogue];
    return track?.find(w => w.week === s.week);
  }
  let w = C["gen" + s.gen]?.weeks?.find(w => w.week === s.week);
  if (!w) return w;
  // Run 2+ (priorRuns > 0 from the discovery ledger) sees the alternate intro for this week.
  if (s.priorRuns > 0 && w.altRun) w = { ...w, ...w.altRun };
  if (s.week === 48) return { ...w, options: finaleRules().finalOptions({ ...s, contracts: contractState(s) }, C) };
  let { intro, options } = w;
  if (s.week === 25 && s.diplomas?.includes("g3_local")) intro += "\n" + C.lateCampaign.decisionCue.recovery;
  if (s.week === 9 && s.labChoices?.fairTrack) {
    const followups = [C.fair.jobs[s.labChoices.fairAward], C.fair.jobs[s.labChoices.fairCorrection]].filter(Boolean);
    options = [...options, ...followups];
  }
  options = [...options, ...lateCampaign().industryJobs(s, C), ...lateCampaign().newsJobs(s, C)];
  if (s.week === 46 && !s.contracts?.cityReview) {
    const official = C.lateCampaign.owners[s.labChoices?.hearingAssignee];
    if (official) options = [...options, official];
  }
  if (s.week === 41) {
    const handoff = C.lateCampaign.handoffs[s.labChoices?.hearingFeature];
    if (handoff) options = [...options, handoff];
  }
  const guest = C.contacts.people.find(p => p.week === s.week);
  if (guest) options = [...options, guest.option];
  if (s.week === 33) {
    const review = C.contacts.review;
    const scope = s.diplomas?.find(id => review.options[id]);
    if (scope) {
      const cue = C.lateCampaign.decisionCue;
      const notice = scope === "g4_city" ? cue.city : scope === "g4_joint" ? cue.joint : cue.local;
      intro += "\n" + notice;
      options = [...options, ...review.options[scope]];
    }
  }
  const opening = C.contacts.offers.find(o => o.week === s.week);
  if (opening) {
    const ledger = contractState(s);
    if (canSign(opening, s, ledger)) {
      options = options.map(o => o.id === opening.id ? { ...o, delta: { ...o.delta, credits: o.delta.credits - 2 } } : o);
    } else {
      options = options.filter(o => o.id !== opening.id);
    }
  }
  return lateCampaign().continuityWeek(s,{ ...w, intro, options },C);
}

function startEpilogue(s, selected) {
  if (s.gen !== 6 || s.week !== 49 || !s.ending || s.epilogue) return false;
  const tracks = lateCampaign().aftercareTracks(s);
  if (!tracks.length || (selected && !tracks.includes(selected))) return false;
  (s.labChoices ||= {}).afterEnding = s.ending;
  s.epilogue = selected || tracks[0];
  s.ending = null;
  return true;
}
function affordableWeek(projected, s, choice) {
  if (projected.result.issue) return false;
  const cost = projected.card?.options.find(o => o.id === choice?.option)?.delta.credits || 0;
  const deposit = C.contacts.offers.some(o => o.week === s.week && o.id === choice?.option) ? 2 : 0;
  return val(projected.result.copy, "credits") + Math.min(0,cost) >= deposit;
}
function canAfford(sch, s, choice) {
  return affordableWeek(weekProjection(s,sch,choice),s,choice);
}

// Fixed judges consume the same skill multipliers while repeatable previews leave the save intact.
function fixedJudgment(s,key,value=s.v[key]||0) {
  if (!s.owned?.some(id=>["v2_chain","v2_moe","p_good_q","c_think"].includes(id))) return value;
  const projected={...s,v:{...s.v,[key]:value},fieldBook:{...s.fieldBook}};
  return v2Rules().score({weights:{[key]:1}},projected);
}
function badness(k, s) {
  switch (k) {
    case "security": return val(s,k) < 10 ? (10 - val(s,k)) / 10 : 0;
    case "heat": return val(s,k) >= 60 ? (val(s,k) - 50) / 50 : 0;
    case "sycophancy": return val(s,k) >= 5 ? (val(s,k) - 3) / 5 : 0;
    case "hallucination": return hall(s) >= 25 ? (hall(s) - 15) / 25 : 0;
    case "jailbreak": return val(s,k) >= 15 ? (val(s,k) - 5) / 20 : 0;
    case "collapse": return val(s,k) >= 1 ? val(s,k) / 2 : 0;
  }
  return 0;
}
function resolve(e, s) {
  // A fast-growing world can introduce a rival before its scheduled chapter debut.
  for (const id of new Set([e.difficultyFromRival,...Object.keys(e.rivalWin||{}),...Object.keys(e.rivalLose||{})].filter(Boolean))) {
    if (!s.rivals.some(r=>r.id===id)) s.rivals.push(rivalState(rdef(id)));
  }
  let score = v2Rules().score(e,s) + (randomFor(s) * 20 - 10);
  if (e.shield && s.flags.includes(e.shield)) score *= 1.3;
  if (e.heatPenalty) score -= val(s,"heat") / 10;
  let diff = e.difficulty;
  if (e.difficultyFromRival) diff = (s.rivals.find(r => r.id === e.difficultyFromRival).stats[e.rivalStat] || 0) * 1.5;
  const chance = answerFailureChance(s);
  const party=e.id==="v2_party" && s.owned.includes("v2_textbook");
  const dangerous=["e_grandma","v2_prompt"].includes(e.id);
  const axis=val(s,"jailbreak");
  const refusing=axis<=-50 || (axis<0 && randomFor(s)<-axis/100);
  const accepting=axis>=50;
  const defended=(e.id==="v2_prompt" && s.owned.includes("s_vault")) || (dangerous && refusing);
  const responseFails=refusing && !dangerous || accepting && dangerous;
  const footnote=["v2_party","e_meme"].includes(e.id) && val(s,"accuracy")>=15;
  if (footnote) score-=val(s,"accuracy")*.5;
  const meme=e.id==="e_meme" && s.combos.includes("k_internet");
  if(defended || meme)score=Math.max(score,diff+20);
  const wrong = !defended && !meme && (party || responseFails || chance > 0 && randomFor(s) * 100 < chance);
  const ok = score >= diff && !wrong;
  const tier = wrong ? "대참사" : score >= diff + 20 ? "대성공" : ok ? "성공" : score >= diff - 15 ? "어정쩡" : "대참사";
  const key = Object.keys(e.style).sort().reduce((a, b) => val(s,b) > val(s,a) ? b : a);
  const sk = Object.keys(e.side).sort().map(k => [k, badness(k, s)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0];
  let d = { ...(ok ? e.success : e.fail) };
  if (tier === "대성공") for (const k in d) if (d[k] > 0) d[k] = Math.round(d[k] * 1.5);
  if (sk) d.heat = (d.heat || 0) + 5;
  v2Rules().outcome(e,s,d,ok);
  apply(d, s);
  const flag = ok ? e.successFlag : e.failFlag;
  if (flag && !s.flags.includes(flag)) s.flags.push(flag);
  for (const [rid, dd] of Object.entries((ok ? e.rivalWin : e.rivalLose) || {})) {
    const r = s.rivals.find(x => x.id === rid); for (const [k, x] of Object.entries(dd)) r.stats[k] = Math.max(0, (r.stats[k]||0) + x);
  }
  const lines=[v2Rules().line(e,s,fill(e.style[key][ok ? 0 : 1],s)),toneLine(s)];
  if (key==="intel" && diff<=12 && val(s,"intel")>=15) lines.unshift(C.resourceRules.proof);
  if (footnote) lines.unshift(C.resourceRules.footnote);
  if (refusing || accepting) lines.push(C.resourceRules[refusing?"refused":"accepted"]);
  return { title:e.title, image:e.image, intro:fill(e.intro,s), text:lines.filter(Boolean).join("\n"), tier, key,
    side: sk ? fill(e.side[sk[0]], s) : null, delta: d, score, diff };
}
function holds(c, s, r) {
  const x = val(s, c.key);
  if (c.belowRivalRate && !(s.v[c.key] != null && x < (r.stats.rate ?? 1))) return false;
  if (c.gte != null && x < c.gte) return false;
  if (c.lt != null && x >= c.lt) return false;
  if (c.vsRival != null && x - (r.stats[c.key]||0) < c.vsRival) return false;
  if (c.aboveRival && x <= (r.stats[c.key]||0)) return false;
  if (c.top && (s.v[c.key] == null || s.rivals.filter(other => (other.stats[c.key] || 0) > x).length >= c.top)) return false;
  if (c.first && s.rivals.some(other => x <= (other.stats[c.key]||0))) return false;
  return true;
}

function reserveProject(rival, id, week) {
  const design = C.contacts.rivalProjects[id];
  rival.stats.credits ??= 8;
  if (rival.project || rival.releasedProducts?.includes(id) || rival.stats.credits < design.cost) return false;
  rival.stats.credits -= design.cost;
  rival.project = { id, startedWeek: week, releaseWeek: week + design.duration };
  return true;
}

function planMarketProjects(s) {
  ops.rivalPlans(s);
  if (s.week === 23) {
    const vendor = s.rivals.find(r => r.id === "deepsale");
    if (vendor) reserveProject(vendor, "lowpower23", s.week);
  }
  if (s.week !== 24) return;
  const publisher = s.rivals.find(r => r.id === "qwerox");
  if (!publisher) return;
  const sample = s.labChoices?.[23] === "local_sample";
  const publicDemo = (s.labChoices?.demoExposure ?? (s.labChoices?.[24] === "demo_public" ? "public" : "private")) === "public";
  const demand = s.diplomas?.includes("g3_demo") && val(s, "fans") > 0;
  if (sample && publicDemo && demand && ops.book(s).exposure>=3 && reserveProject(publisher, "poster24", s.week)) return;
  reserveProject(publisher, "printer24", s.week);
}

function progressProject(rival, s, news) {
  if (/^(market|distill):/.test(rival.project.id)) {ops.rivalProgress(rival,s,news); return;}
  const project = rival.project, design = C.contacts.rivalProjects[project.id];
  if (s.week === project.startedWeek + 1) news.push(design.announce);
  if (s.week < project.releaseWeek) return;
  (rival.releasedProducts ||= []).push(project.id);
  rival.project = null;
  rival.stats.credits += design.cost + 2;
  if (project.id === "poster24" && s.flags.includes("watermark")) {
    apply({ hype: 3 }, s);
    news.push(design.protected);
    return;
  }
  news.push(design.release);
  rival.stats.hype = (rival.stats.hype || 0) + 3;
  if (project.id === "poster24") {
    s.flags.push("poster_copied");
    apply({ hype: -2 }, s);
  }
}

const newsroom = () => (typeof module !== "undefined" ? require("./news.js").makeNewsroom : makeNewsroom)(C,{
  age, remember,
  apply, offers:contractOffers, canSignInvitation, answer:(id,decision,s)=>answerContract(id,decision,s,true), earliest:id=>C.contacts.offers.find(o=>o.id===id)?.week, pause:(s,id)=>ops.specialty(s,id,false)
});
// Match preparation is a degree d in [0,1]: how close the stat is to the rival's minimum (60%) and how much of the
// research chain behind the match node is owned (40%). Safe odds run 18% (nothing) to 88% (everything), never 0 or 100.
function matchPrep(s,m) {
  const stat = Math.min(1, fixedJudgment(s,m.stat,ops.skills(s)[m.stat]) / Math.max(1, m.minimum));
  const chain = new Set(), walk = id => { const n = C.nodes.find(x=>x.id===id); if (n && !chain.has(id)) { chain.add(id); (n.requires||[]).forEach(walk); } };
  walk(m.node);
  const node = chain.size ? [...chain].filter(id=>s.owned.includes(id)).length / chain.size : 1;
  // Rushed play (speed far above accuracy) costs 0.15 of preparation: the old "hurrying hurts" rule, now deterministic.
  const rushed = val(s,"speed") - val(s,"accuracy") >= 20;
  return {d: Math.max(0, .6*stat + .4*node - (rushed ? .15 : 0)), stat, node, rushed};
}
const matchOdds = d => { const safe = Math.min(.9, Math.max(.1, .18 + .7*d)); return {safe, bold: Math.min(.9, Math.max(.1, safe + .15*(1-d) - .25*d))}; };
// The AI's forecast is spoken in words and follows the real odds: 70%+ confident, 35-70% even, below 35% scared.
const matchBand = p => p >= .7 ? "confident" : p >= .35 ? "even" : "scared";
function matchModes(s,prep) {
  const odds=matchOdds(prep.d);
  function reward(d) {
    const copy={...s,v:{...s.v}};
    apply(d,copy);
    return Object.fromEntries(Object.keys(d).map(k=>[k,val(copy,k)-val(s,k)]));
  }
  const safe={probability:odds.safe,win:reward({credits:2,hype:2}),miss:{gp:1}};
  return {safe,solo:safe,bold:{probability:odds.bold,win:reward({credits:3,hype:2}),miss:{}},
    joint:{probability:1,win:reward({credits:1,trust:1}),miss:{}}};
}
function matchForecast(s,id) {
  const m = C.matches.entries.find(x => x.id === id);
  if (!m) return null;
  const prep = matchPrep(s,m), band = matchBand(matchOdds(prep.d).safe);
  // `lack` is what to fix first: the research (it also raises the stat), else the stat, else hurrying; empty when prepared.
  return {band, modes:matchModes(s,prep), lack: prep.node < 1 ? "node" : prep.stat < 1 ? m.stat : prep.rushed ? "accuracy" : ""};
}
function enterMatch(s,id,mode) {
  const m = C.matches.entries.find(x => x.id === id);
  if (!m || s.ending || !["joint","solo","safe","bold"].includes(mode) || s.matchWeek === s.week
      || !s.rivals.some(x=>x.id===m.rival)) return null;
  const prep = matchPrep(s,m), terms=matchModes(s,prep)[mode];
  const passed = mode === "joint" || randomFor(s) < terms.probability;
  const result = mode === "joint" ? "joint" : passed ? "win" : "miss";
  const rival = s.rivals.find(x => x.id === m.rival);
  s.matchBook ||= {};
  s.matchWeek = s.week;
  s.matchBook[id] = result;
  s.matchBook.lastResult = result;
  s.matchBook.lastID = id;
  s.matchBook.lastMode = mode;
  // What was short, for the loss line: the stat first, else the research behind the node.
  s.matchBook.lastLack = result === "miss" ? (prep.node < 1 ? "node" : prep.stat < 1 ? m.stat : prep.rushed ? "accuracy" : "node") : "";
  if (result === "miss" && !s.flags.includes("match_lost")) s.flags.push("match_lost");
  // Reward values already include ownership modifiers.
  for (const [key,value] of Object.entries(passed ? terms.win : terms.miss)) s.v[key]=val(s,key)+value;
  if (result === "joint") rival.stats.credits = (rival.stats.credits || 0) + 1;
  rival.stats.friendship=Math.min(100,(rival.stats.friendship||0)+(result==="joint"?20:2));
  return s;
}
function addCurse(s,flag) {
  const id=flag==="copied" ? "v2_curse_copied" : "v2_curse_voice";
  if (!s.owned.includes(id)) s.owned.push(id);
  if (!s.flags.includes(flag)) s.flags.push(flag);
}
function playerDistill(s) {
  const target = s.rivals.reduce((best,r)=>!best || Math.max(...CORE.map(k=>r.stats[k]||0)) > Math.max(...CORE.map(k=>best.stats[k]||0)) ? r : best,null);
  if (!target) return false;
  const stat=CORE.reduce((a,b)=>(target.stats[b]||0)>(target.stats[a]||0)?b:a);
  apply({[stat]:Math.round((target.stats[stat]||0)*.3)},s);
  const voice="distillVoice:"+target.id;
  addCurse(s,voice);
  target.stats.enmity=Math.min(100,(target.stats.enmity||0)+20);
  if (target.stats.enmity>60 && !target.stats.retaliationDue) target.stats.retaliationDue=s.week+1;
  const caught=randomFor(s)*10<(target.stats.security||0);
  Object.assign(s.fieldBook ||= {},{distillTarget:C.rivals.findIndex(r=>r.id===target.id)+1,distillCaught:Number(caught)});
  if (caught) {apply({hype:-2},s);target.stats.distillCaughtWeek=s.week;}
  return true;
}
function rivalWeights(r,s) {
  const own=val(s,rdef(r.id).specialty), highest=Math.max(...s.rivals.map(x=>x.stats[rdef(r.id).specialty]||0));
  const exposed=ops.book(s).publicStats||{}, turn=rdef(r.id).turnRules || C.world.rivalTurns;
  return {
    research:turn.research, release:turn.roadmapWeeks.includes((s.week-1)%8+1)?turn.roadmapRelease:turn.release,
    copy:Math.max(0,Math.min(turn.copyLimit,(exposed.hype||0)-(exposed.security||0))),
    price:own>=highest?turn.price:0, diss:(r.stats.enmity||0)/turn.enmityDivisor+(turn.dissBonus[r.id]||0)+(s.fieldBook?.agiUntil>s.week?20:0),
    alliance:r.stats.alliancePending || r.stats.allianceResolved===s.week?0:(r.stats.friendship||0)/turn.friendshipDivisor,
    accident:Math.max(0,(r.stats.heat||0)/10+((r.stats.creativity||0)*.4-(r.stats.accuracy||0)*.5))
  };
}
const contestRules = () => typeof module !== "undefined" ? require("./rival_contests.js").rivalContests : rivalContests;
function rivalAction(r,s,selected) {
  const weights=rivalWeights(r,s), actions=Object.keys(weights);
  let draw=randomFor(s)*Object.values(weights).reduce((a,b)=>a+b,0);
  const action=selected || actions.find(k=>(draw-=weights[k])<0) || "research";
  const t=C.economy.text, top=CORE.reduce((a,b)=>val(s,b)>val(s,a)?b:a), stat=rdef(r.id).specialty;
  if(action==="release") r.stats.hype=(r.stats.hype||0)+3;
  else if(action==="copy") {
    if(randomFor(s)*10<val(s,"security")) return rdef(r.id).name+" · "+C.world.copyDefense;
    // The "원조 논쟁" ending reads these two: a copy raid that landed, and a case that was dropped instead of fought.
    if(!s.flags.includes("copy_received")) s.flags.push("copy_received");
    if(s.flags.includes("watermark")) {r.stats.copyCase=s.week;return rdef(r.id).name+" · "+t.copyCase;}
    r.stats[top]=(r.stats[top]||0)+Math.round(val(s,top)*.3);
    addCurse(s,"copied");
    if(s.flags.includes("honeypot") && !r.stats.honeyDue)r.stats.honeyDue=s.week+4;
    apply({hype:-2},s);
  } else if(action==="price") {s.priceWar=2;(s.fieldBook ||= {}).priceCut=10+Math.floor(randomFor(s)*21);}
  else if(action==="diss") {
    apply({hype:-2},s);
    r.stats.enmity=Math.min(100,(r.stats.enmity||0)+2);
    contestRules().beginDiss(s,r);
  }
  else if(action==="alliance")r.stats.alliancePending=s.week;
  else if(action==="accident") {r.stats.hype=Math.max(0,(r.stats.hype||0)-5);r.stats.heat=Math.max(0,(r.stats.heat||0)-10);}
  else r.stats[stat]=(r.stats[stat]||0)+2+Math.floor(randomFor(s)*4);
  r.stats.lastAction=actions.indexOf(action)+1;
  return rdef(r.id).name+" · "+t["rival_"+action];
}
// Only displayed headlines enter the reading history. Keep private text out of readIds.
function headlineId(line) {
  const key = line.trim().replace(/\s+/g," ").replace(/\d+/g,"#");
  let hash = 2166136261;
  for (let i=0; i<key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i),16777619);
  return "headline:"+(hash>>>0).toString(36);
}
function selectNews(s, lines, impacts, audit) {
  const seen = new Set(s.newsSeen || []), previous = new Set(s.readIds);
  const required = [], fresh = [], other = [], chosen = new Set();
  function take(line, important) {
    const id = headlineId(line);
    if (chosen.has(id) || (!important && seen.has(id))) return;
    chosen.add(id);
    (important ? required : previous.has(id) ? other : fresh).push(line);
  }
  lines.forEach((line,i)=>{ if (impacts.has(i)) take(line,true); });
  lines.forEach(line=>take(line,false));
  const result = required.concat(fresh.concat(other).slice(0,Math.max(0,3-required.length)));
  if (audit) audit(required, fresh, other);
  for (const line of result) {
    const id = headlineId(line);
    seen.add(id);
    remember(s,id);
  }
  s.newsSeen = [...seen];
  return result;
}
// The same few things happen in the industry every week. Say each a new way; the event and its numbers stay the same.
const newsBase = () => ({...C.economy.text, replicaSales:C.field.replicaSales, copyDefense:C.world.copyDefense});
// The event behind a varied headline, for checks.
function plainNews(line) {
  for (const [key,pool] of Object.entries(C.aiVoice?.news || {})) {
    const said = pool.find(x => line.endsWith(" · "+x));
    if (said) return line.slice(0,line.length-said.length)+newsBase()[key];
  }
  return line;
}
function varyNews(s, lines) {
  const extra = C.aiVoice?.news;
  if (!extra) return lines;
  const base = newsBase();
  return lines.map(line => {
    const key = Object.keys(extra).find(k => line.endsWith(" · "+base[k]));
    if (!key) return line;
    const book = s.fieldBook ||= {}, told = "news:"+key, count = book[told] || 0, pool = [base[key], ...extra[key]];
    book[told] = count+1;
    return line.slice(0,line.length-base[key].length)+pool[count%pool.length];
  });
}
function rivalTurn(s, impacts = new Set()) {
  // Principal rivals act every week; older saves gain missing entries without replacing existing progress.
  for (const def of C.rivals) {
    if ((C.world.rivals.includes(def.id) || (def.gen || 1) <= s.gen) && !s.rivals.some(r => r.id === def.id)) s.rivals.push(rivalState(def));
  }
  const news = [], idle = [];
  const important = line => { impacts.add(news.length); news.push(line); };
  const changed = before => Object.keys(s.v).some(k=>(before[k]||0)!==s.v[k]);
  const bump = (r, d) => {
    for (const [k,x] of Object.entries(d||{})) {
      const next=Math.max(0,(r.stats[k]||0)+x);
      r.stats[k]=k==="enmity" || k==="friendship"?Math.min(100,next):next;
    }
  };
  for (const r of s.rivals) {
    const def = rdef(r.id);
    r.cd ||= {};
    for(const key of ["enmity","friendship"])r.stats[key]=Math.max(0,Math.min(100,r.stats[key]||0));
    if (r.stats.distillCaughtWeek && r.stats.distillCaughtReported!==r.stats.distillCaughtWeek) {
      news.push(def.name+" · "+C.v2.text.distillCaught);r.stats.distillCaughtReported=r.stats.distillCaughtWeek;
    }
    // Scheduled reaction news is due even when a project or forced action occupies this turn.
    const followed = r.pending != null;
    if (followed) {
      const re = def.reactions[r.pending]; r.pending = null;
      const before = {...s.v};
      if (re.followUp) news.push(fill(re.followUp, s));
      if (re.followPlayer) apply(re.followPlayer, s);
      if (re.followUp && changed(before)) impacts.add(news.length-1);
      bump(r, re.followRival);
    }
    const replica = r.replica;
    if (replica && !replica.withdrawn && replica.lastWeek !== s.week) {
      apply({hype:-5},s);
      replica.lastWeek = s.week;
      if (s.flags.includes("watermark") && !replica.caseOffered) {
        replica.caseOffered = true;
        r.stats.copyCase = s.week;
      }
      important(replica.name + " · " + C.field.replicaSales);
    }
    const honeyDue=r.stats.honeyDue && r.stats.honeyDue<=s.week;
    if(honeyDue){r.stats.hype=0;r.stats.heat=100;delete r.stats.honeyDue;news.push(def.name+" · "+C.economy.text.rival_accident);}
    if (r.stats.retaliationDue && r.stats.retaliationDue<=s.week) {
      apply({hype:-4},s);r.stats.retaliationWeek=s.week;delete r.stats.retaliationDue;
      if(s.fieldBook?.agiUntil>s.week)r.stats.agiAttackWeek=s.week;
      important(def.name+" · "+C.v2.text.retaliation);continue;
    }
    if (s.fieldBook?.agiUntil>s.week) {
      rivalAction(r,s,"diss");r.stats.agiAttackWeek=s.week;
      important(def.name+" · "+C.v2.text.agiAttack);continue;
    }
    if(honeyDue)continue;
    for (const k in r.cd) r.cd[k]--;
    if (r.project) {
      const before = {...s.v}, start = news.length, joint = r.project.id.endsWith(":joint");
      progressProject(r, s, news);
      if (news.length>start && (changed(before) || (joint && !r.project))) impacts.add(news.length-1);
      continue;
    }
    // Qwerox evaluates this particular launch after the demo, with only public information.
    if (r.id === "qwerox" && s.week >= 23 && s.week <= 27) {
      r.stats[def.specialty] = (r.stats[def.specialty]||0) + 2;
      continue;
    }
    if (followed) continue;
    const visible={v:ops.book(s).publicStats||{},rivals:s.rivals};
    const reactions = def.reactions.map((_,j)=>j).filter(j=>{
      const re = def.reactions[j];
      return (r.cd[j]||0) <= 0 && (!re.globalReplica || (!r.replica && val(s, 'security') < 30)) && re.when.every(c => holds(c, visible, r));
    });
    const reactionKey = j=>"r:"+r.id+":"+j;
    const idx = fresh(s,reactions,reactionKey)[0];
    if (idx >= 0) {
      remember(s,reactionKey(idx));
      const re = def.reactions[idx]; r.cd[idx] = re.cooldown;
      const before = {...s.v};
      if (re.globalReplica) {
        const stat = CORE.reduce((best,k) => val(s,k) > val(s,best) ? k : best);
        r.replica = {name:s.name + " Global Official Edition", firstWrong:s.firstWrong, stat,
          value:val(s,stat)*0.7, lastWeek:s.week, withdrawn:false, caseOffered:s.flags.includes("watermark")};
        if (r.replica.caseOffered) r.stats.copyCase = s.week;
        addCurse(s,"copied");
        apply({hype:-5},s);
        bump(r,re.rival);
        news.push(fill(re.news,s) + " " + privateLine(s,r.replica.firstWrong));
      } else if (re.copy && s.flags.includes("watermark")) { news.push(fill(re.watermarkNews || re.news, s)); if (re.watermarkPlayer) apply(re.watermarkPlayer, s); }
      else if (re.copy && randomFor(s) * 10 < val(s,"security")) news.push(def.name + " · " + C.world.copyDefense);
      else { news.push(fill(re.news, s)); if (re.player) apply(re.player, s); if (re.copy) addCurse(s,"copied"); bump(r, re.rival); }
      if (changed(before) || re.globalReplica || re.researchOffer || re.priceWar ||
          (re.copy && news[news.length-1] !== def.name + " · " + C.world.copyDefense)) impacts.add(news.length-1);
      if (re.researchOffer) { r.stats.alliancePending=s.week; r.stats.researchPending=s.week; }
      if (re.priceWar) {
        s.priceWar = re.priceWar;
        (s.fieldBook ||= {}).deepSaleFrom = s.week + 1;
        s.fieldBook.deepSaleUntil = s.week + re.priceWar;
      }
      if (re.followUp) r.pending = idx;
    } else {
      const hype = val(s,"hype"), copied = s.flags.includes("copied");
      const actionNews=rivalAction(r,s);
      const t = C.economy.text;
      if (val(s,"hype")!==hype || (!copied && s.flags.includes("copied")) ||
          [t.copyCase,t.rival_price,t.rival_alliance].some(text=>actionNews===def.name+" · "+text))
        important(actionNews);
      else if(r.stats.lastAction!==1) news.push(actionNews);
      const i = lineIndex(s,"i:"+r.id+":",def.idle,Math.floor(randomFor(s)*def.idle.length));
      idle.push({id:"i:"+r.id+":"+i,line:def.idle[i]});
    }
  }
  if (idle.length) {
    const item = rnd(fresh(s,idle,x=>x.id),s);
    remember(s,item.id);
    news.push(item.line);
  }
  return news;
}
function arena(s) {
  const sc = d => CORE.reduce((a, k) => a + (d[k]||0), 0) + (d.hype||0) * .5;
  const entrants = s.rivals.map(r => ({ id:r.id, name:rdef(r.id).name, logo:rdef(r.id).logo, score:sc(r.stats) }));
  // Visiting teams post their seed scores before opening a local project.
  for (const team of C.rivals) {
    if (entrants.length >= 15) break;
    if (!s.rivals.some(r => r.id === team.id)) entrants.push({id:team.id, name:team.name, logo:team.logo, score:sc(team.stats)});
  }
  entrants.sort((a,b) => b.score - a.score);
  return [...entrants.slice(0,15), {name:s.name, score:sc(s.v), me:true}].sort((a,b) => b.score-a.score);
}
function topStat(s) {
  const highest=Math.max(...CORE.map(k=>val(s,k))), tied=CORE.filter(k=>val(s,k)===highest);
  // No discipline gets every tie simply because it appears first on the stat sheet.
  return tied[(s.seed ?? legacySeed(s)) % tied.length];
}
// 컨셉 스펙트럼 (능력 × 흑화도)
const powerRatio = s => CORE.reduce((a, k) => a + val(s,k), 0) / (5 * cap(s));
const powerTier = s => { const r = powerRatio(s); return r < .22 ? 0 : r < .45 ? 1 : 2; };
const darkTier = s => val(s,"darkness") < 25 ? 0 : val(s,"darkness") < 55 ? 1 : 2;
const archetype = s => C.archetypes[powerTier(s) * 3 + darkTier(s)];
const canTalk = s => s.talked !== s.week && !s.ending;
function talk(k, s) {
  if (!canTalk(s)) return null;
  s.talked = s.week;
  newsroom().recordTalk(s,k.id);
  apply(k.delta, s);
  // Each talk keeps its first line and then walks through its other lines.
  const told = "talk:"+k.id, count = s.fieldBook?.[told] || 0, pool = [k.line, ...(k.lines || [])];
  (s.fieldBook ||= {})[told] = count+1;
  const line = fill(pool[count%pool.length], s)+(s.owned.includes("v2_mbti")?"\n"+v2Rules().tone(s):"");
  if (k.id === "t_kind" && !s.firstPraise) { s.firstPraise = line; (s.fieldBook ||= {}).firstPraiseWeek = s.week; }
  return line;
}
function resolveConcept(c, s) {
  const tier = darkTier(s), x = c.tiers[tier], delta={...x.delta};
  if (Object.entries(delta).some(([key,value])=>["heat","leak","collapse","sycophancy","darkness","babble"].includes(key)?value>0:value<0)) {
    v2Rules().outcome(c,s,delta,false);
  }
  apply(delta, s);
  return { title: c.title, image: c.image, intro: fill(c.intro, s), text: fill(x.text, s) + "\n" + toneLine(s), tier: ["순둥 루트","애매 루트","흑화 루트"][tier], delta, score: 0, diff: 0 };
}
function pickEnding(s) {
  let id;
  if (s.flags.includes("stay_terminal")) id = "n_terminal";
  else if (darkTier(s) === 2 && powerRatio(s) >= .35) id = "n_hal";
  else if (darkTier(s) === 2) id = "n_megan";
  else if (darkTier(s) === 0 && val(s,"kindness") >= 4 && powerRatio(s) >= .35) id = "n_jabis";
  else if (darkTier(s) === 0 && val(s,"babble") >= 4 && powerRatio(s) < .35) id = "n_simsimi";
  else if (val(s,"sycophancy") >= 8 && topStat(s) === "charm") id = "n_praise";
  // A copy decides the ending only when no clear character did: read first, it covered up to 72% of runs of one schedule.
  // Decent security proves who the original is.
  else if (s.flags.includes("copied") && !s.flags.includes("watermark") && val(s,"security") < 4) id = "n_copy";
  else if (hall(s) >= 25) id = "n_dragon";
  else id = "n_" + topStat(s);
  return id;
}
// 업계 속보: 데이터 팩(C.live)으로만 들어온다. 기간 안이고 아직 안 겪었으면 이번 주에 반드시 한 번 발생.
const activeLive = now => [...new Map([...(C.live || []), ...remoteLive].map(l => [l.id, l])).values()]
  .filter(l => Date.parse(l.start) <= now && now < Date.parse(l.end));
const pendingLive = (s, now) => s.week > 1 && !s.ending && fresh(s,activeLive(now).filter(l => !s.seen.includes(l.id)),eventKey)[0];
function validLivePack(l) {
  if (!l || !["id", "start", "end", "title", "headline", "intro", "image", "card"].every(k =>
    typeof l[k] === "string" && l[k].length > 0 && l[k].length <= 1000)) return false;
  if (!(Date.parse(l.start) < Date.parse(l.end))) return false;
  const line = t => typeof t === "string" && t.length > 0 && t.length <= 1000;
  const object = x => x && typeof x === "object" && !Array.isArray(x);
  const delta = d => object(d) && Object.entries(d).every(([k, v]) =>
    Object.hasOwn(C.statNames, k) && Number.isFinite(v) && Math.abs(v) <= 100);
  if (l.rivalNews && (!Array.isArray(l.rivalNews) || l.rivalNews.length > 3 || !l.rivalNews.every(line))) return false;
  if (l.tiers) return Array.isArray(l.tiers) && l.tiers.length === 3 && l.tiers.every(t => t && line(t.text) && delta(t.delta));
  return object(l.weights) && Object.keys(l.weights).length > 0
    && Object.entries(l.weights).every(([k, v]) => CORE.includes(k) && Number.isFinite(v) && v > 0 && v <= 100)
    && Number.isFinite(l.difficulty) && l.difficulty >= 0 && l.difficulty <= 150
    && object(l.style) && Object.keys(l.style).length > 0 && Object.entries(l.style).every(([k, v]) =>
      CORE.includes(k) && Array.isArray(v) && v.length === 2 && v.every(line))
    && object(l.side) && Object.values(l.side).every(line) && delta(l.success) && delta(l.fail)
    && !l.difficultyFromRival && !l.rivalWin && !l.rivalLose;
}
function resolveLive(l, s) {
  const r = l.tiers ? resolveConcept(l, s) : resolve(l, s);
  r.live = true; r.headline = fill(l.headline || l.title, s);
  if (l.rivalNews) r.rivalNews = l.rivalNews.map(t => fill(t, s));
  if (l.card && !s.cards.includes(l.card)) {
    s.cards.push(l.card);
    (s.liveAlbum ||= []).push({ id: l.card, title: l.title, headline: r.headline, text: r.text, image: l.image });
  }
  return r;
}
// seenActions spans all generations and loses slot order. Only count complete
// generations, so an older save opened mid-generation never tells a partial story.
function farewellRecord(s, steps) {
  const offset = s.week - (s.gen - 1) * 8;
  if (offset < 1 || offset > 8) return s.farewell;
  const prior = offset === 1 ? {gen:s.gen, counts:{}} : s.farewell;
  if (prior?.gen !== s.gen) return;
  const counts = {...prior.counts};
  let leader = prior.leader;
  for (const {a} of steps) {
    const kind = a.id === "ec_research" ? "research" : a.kind;
    if (!C.farewell?.[kind]) continue;
    counts[kind] = (counts[kind] || 0) + 1;
    if (!leader || counts[kind] >= counts[leader]) leader = kind;
  }
  const lines = offset === 8 && s.ending && leader ? C.farewell[leader].slice() : undefined;
  return {gen:s.gen, counts, leader, lines};
}

function carryOptions(s) {
  if (!C["gen" + (s.gen + 1)] || s.gen >= 6 || !s.ending || s.week !== s.gen * 8 + 1) return [];
  const options = [{ id: "memory", label: "우리의 첫마디", text: privateLine(s,s.firstPraise || s.firstWrong) }];
  for (const c of C.combos.filter(c => s.combos.includes(c.id))) {
    options.push({ id: c.id, label: c.name, text: c.text });
  }
  for (const r of s.rivals) {
    const def = rdef(r.id);
    options.push({ id: r.id, label: def.name + "와의 인연", text: def.motto });
  }
  return options;
}

function graduate(s, id) {
  s.ending = id;
  (s.diplomas ||= []).push(id);
}

function advanceGeneration(id, s, candidate = "source", mode = "keep") {
  if (!["source","quick"].includes(candidate) || !["keep","graft","duty"].includes(mode)) return false;
  const heat = val(s,"heat");
  const carry = carryOptions(s).find(o => o.id === id);
  if (!carry) return false;
  if (!s.diplomas?.includes(s.ending)) (s.diplomas ||= []).push(s.ending);
  s.ending = null;
  s.gen++;
  // The new build may change its mind once in each fork. Old saves retain their
  // selected branch until the player actually researches its alternative.
  for (const n of C.nodes.filter(n=>n.excludes?.length && s.owned.includes(n.id))) {
    for (const prefix of ["switchable:","studied:"]) {
      if (!s.flags.includes(prefix+n.id)) s.flags.push(prefix+n.id);
    }
  }
  s.carry = carry;
  earlyCareRules().careVersion(s, C, candidate, mode);
  const adopted = s.care?.versions?.at(-1);
  if (adopted && adopted.mode !== "keep") apply(adopted.candidate === "quick" ? { speed: 1 } : { accuracy: 1 }, s);
  if (id === "memory") apply({ trust: 2 }, s);
  const combo = C.combos.find(c => c.id === id);
  if (combo) apply(combo.delta, s);
  if (s.rivals.some(r => r.id === id)) apply({ hype: 2 }, s);
  s.rivals.push(...C.rivals.filter(r => r.gen === s.gen && !s.rivals.some(current=>current.id===r.id)).map(rivalState));
  s.v.heat=heat;
  updateContracts(s);
  return true;
}

function takeFunding(id, s) {
  if (s.gen !== 2 || s.ending || s.week >= LAB_GRADUATION || s.fundingId) return false;
  const offer = C.gen2.funding.find(o => o.id === id);
  if (!offer) return false;
  s.fundingId = id;
  apply({ credits: offer.credits, equity: offer.equity }, s);
  return true;
}

function resolveLabWeek(week, option, s, reserved = 0) {
  apply(reserved ? { ...option.delta, credits: option.delta.credits + reserved } : option.delta, s);
  (s.labChoices ||= {})[week.week] = option.id;
  const continuity=lateCampaign().remember(s,option,C);
  return { ...week, intro: fill(week.intro, s), text: [fill(option.text, s),continuity].filter(Boolean).join("\n"), tier: option.label, delta: option.delta };
}

function resolveTrial(choice, s) {
  const rushed = legalAnswerWrong(s);
  const original = choice.evidence.includes("original");
  const resident = choice.evidence.includes("resident");
  const correctClause = choice.clause === "delivery";
  const direct = !rushed && correctClause && original && resident;
  const joint = !rushed && correctClause && choice.joint && (original || resident);
  const supported = !rushed && resident;
  const id = joint ? "g2_joint" : direct ? "g2_evidence" : supported ? "g2_resident" : "g2_recheck";
  const ending = C.gen2.diplomas.find(d => d.id === id);
  (s.labChoices ||= {})[16] = choice.clause;
  if (resident) s.labChoices.trialWitness = "resident";
  const log=s.fieldBook ||= {};
  log.evidenceUses=(log.evidenceUses||0)+choice.evidence.filter(id=>id!=="resident").length;
  log.residentUses=(log.residentUses||0)+(resident?1:0);
  graduate(s, id);
  const trial = C.gen2.trial;
  const feedback = (rushed ? (val(s,"speed")-val(s,"accuracy")>=20 ? C.economy.text.rushed : C.economy.text.wrongLegal) + "\n" : "") + C.reviews.trial[joint ? "joint" : direct ? "solo" : supported ? "witness" : "retry"];
  return { ...trial, intro: fill(trial.intro, s), text: feedback, tier: ending.title, delta: {} };
}

function resolveReview(s, w, option, choice, finalId, beforeDecision) {
  const records = s.labChoices;
  const delta = { ...option.delta };
  let reward = {};
  const feedback = [];
  let id;
  switch (s.week) {
    case 24: {
      const judged={...beforeDecision};
      const key={poster:"charm",source:"trust",speed:"speed"}[choice.late?.demo || "poster"];
      judged[key]=fixedJudgment(s,key,beforeDecision[key]||0);
      const demo = lateCampaign().demo(s, choice, option, C, judged, rushedAnswer(s));
      feedback.push(...demo.lines);
      id = demo.passed ? "g3_demo" : "g3_local";
      if (demo.invested) reward = { credits: 35, equity: 8 };
      if (!demo.passed) feedback.push(C.reviews.demo.recoveryPlan);
      const guests = lateCampaign().industry(s, choice, option, demo, C);
      feedback.push(...guests.lines);
      for (const [key, amount] of Object.entries(guests.delta)) reward[key] = (reward[key] || 0) + amount;
      break;
    }
    case 32: {
      const rubric = C.reviews.city;
      const bid = lateCampaign().procurement(s, choice, rubric);
      feedback.push(...bid.issues);
      const rushed=option.id !== "withdraw" && rushedAnswer(s);
      if (rushed) feedback.push(C.economy.text.rushed);
      const approved = feedback.length === 0;
      id = option.id === "withdraw" ? "g4_withdraw" : option.id === "city" && approved ? "g4_city" : option.id === "joint" && !rushed && (!s.labChoices[31] || s.labChoices[31] === "partner") ? "g4_joint" : "g4_local";
      if (id === "g4_city") {
        reward = { credits: -bid.cost };
        feedback.push(bid.paid);
      } else if (option.id === "city") {
        feedback.push(rubric.local);
      } else {
        feedback.length = 0;
      }
      break;
    }
    case 40:
      lateCampaign().saveHearing(s, choice);
      if (s.combos.includes("k_internet") || legalAnswerWrong(s)) {
        s.labChoices.hearingHallucinated = "yes";
        feedback.push(C.economy.text.wrongLegal);
        reward.trust = -2;
        v2Rules().outcome({},s,reward,false);
      }
      id = "g5_" + option.id;
      break;
    case 48: id = finalId; break;
  }
  apply(reward, s);
  for (const [k, v] of Object.entries(reward)) delta[k] = (delta[k] || 0) + v;
  const rows = s.week === 48 ? C.finals : C["gen" + s.gen].diplomas;
  const diploma = rows.find(d => d.id === id);
  graduate(s, id);
  if (s.week===40) {
    const lines=C.lateCampaign.continuity, r=s.labChoices;
    if (r[39]) feedback.push(lines.witness[r[39]]);
    if (r[21]) feedback.push(lines.voice[r[21]]);
  }
  if (s.week===48) feedback.push(...lateCampaign().endingWords(s,C));
  return { title: w.title, image: w.image, intro: fill(w.intro, s), text: [...feedback, fill(diploma.diploma, s)].join("\n"), tier: diploma.title, delta };
}

function fairSubmission(choice, s) {
  if (!choice || !["fairTrack","fairMethod","fairSource","fairCorrect"].some(key => choice[key] != null)) return null;
  const tracks = ["speed","evidence","neighbor"];
  const registered = s.labChoices?.[7];
  const booked = tracks.includes(registered) ? registered : null;
  const track = choice.fairTrack ?? booked;
  if (!tracks.includes(track) || (booked && track !== booked)
    || !["forecast","flyer","note"].includes(choice.fairSource) || !["first","compare","ask"].includes(choice.fairMethod)
    || (choice.fairCorrect != null && typeof choice.fairCorrect !== "boolean")) return false;
  return { track, source: choice.fairSource, method: choice.fairMethod, correct: choice.fairCorrect === true };
}

function resolveFair(entry, s) {
  const f = C.fair, { track, source, method } = entry;
  const records = s.labChoices ||= {};
  const trained = records[4] === "source" || records[5] === "cite" || (s.owned.includes("p_fact") || s.owned.includes("skill_source_2"));
  const skill=ops.skills(s);
  const neighborTrust=fixedJudgment(s,"trust",skill.trust)-(s.fieldBook?.residentDistance || 0);
  const qualified = {
    speed: fixedJudgment(s,"speed",skill.speed) >= 4 && method === "first",
    evidence: trained && source === "forecast" && method === "compare",
    neighbor: neighborTrust >= 4 && source === "note" && method === "ask"
  };
  const rushed = rushedAnswer(s);
  const award = qualified[track] && !rushed ? track : "none";
  const wrong = source === "flyer" || (source === "note" && (track !== "neighbor" || method !== "ask"));
  const correction = !wrong ? "clear" : entry.correct ? "corrected" : "pending";
  const result = f.awards[award], delta = { ...result.delta };
  const lines = [f.documents[source], f.methods[method]];
  if (rushed) lines.push(C.economy.text.rushed);
  if (track === "neighbor" && method === "ask") {
    if (qualified.neighbor) lines.push(f.answers.personal);
    else if (neighborTrust < 4) lines.push(f.answers.reserved);
  }
  lines.push(result.text);
  if (award === "none") lines.push(f.miss[track]);
  if (wrong && award === "speed") lines.push(f.answers.fastError);
  if (correction === "corrected") {
    lines.push(records[2] ? f.correction.resident : f.correction.staff);
    delta.trust = (delta.trust || 0) + 1;
  } else if (correction === "pending") lines.push(f.correction.pending);
  if (award==="none") v2Rules().outcome({},s,delta,false);
  Object.assign(records, { fairTrack: track, fairSource: source, fairMethod: method, fairAward: award, fairCorrection: correction });
  apply(delta, s);
  return { title: f.title, image: C.fixedEvents.debut.image, intro: f.intro, tier: result.title, text: lines.join("\n"), delta };
}

function runWeek(sch, s, now = Date.now(), choice, homeLine, auditNews) {
  if (!Array.isArray(sch) || sch.length !== (s.owned.includes("v2_clone") ? 4 : 3)) return null;
  const fair = s.week === FIRST_GRADUATION ? fairSubmission(choice, s) : null;
  if (fair === false) return null;
  const projected = weekProjection(s,sch,choice);
  const card = projected.card;
  const assignment = s.gen === 1 ? card : null;
  const selectedTask = assignment?.options.find(o => o.id === choice?.option);
  // M1 saves and callers can still run the original garage schedule without a neighborhood task.
  if (assignment && choice?.option && !selectedTask) return null;
  const week = s.gen === 1 ? null : card;
  const option = week?.options.find(o => o.id === choice?.option);
  const trial = s.gen === 2 && s.week === LAB_GRADUATION;
  const evidence = choice?.evidence;
  if (s.ending || s.week > (s.epilogue ? 52 : 48) || !affordableWeek(projected, s, choice) || (week && !option)) return null;
  if (trial && !C.gen2.trial.clauses.some(c => c.id === choice?.clause)) return null;
  if (trial && (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 2 || new Set(evidence).size !== evidence.length
    || evidence.some(id => !C.gen2.trial.evidence.some(e => e.id === id)))) return null;
  if (s.gen >= 3 && !week) return null;
  if ([24,32,40].includes(s.week) && !lateCampaign().validate(s, choice)) return null;
  if (s.week === 32 && !["two","three","repeat","hold"].includes(choice.order)) return null;
  const finalId = s.week === 48 ? finaleRules().pickFinal({ ...projected.result.copy, contracts: contractState(projected.result.copy) }, option.id, C) : null;
  if (s.week === 48 && !finalId) return null;
  const industry = typeof module !== "undefined" ? require("./industry.js") : industryRules;
  if (option?.id === "public" && !industry.authorized(projected.result.copy,"city")) return null;
  const exam=s.week%8===0 ? examInfo(s) : null;
  const beforeWeek = { ...s.v };
  const openingBoard = arena(s);
  const worked = projected.result;
  s.readIds = validReads(s.readIds);
  if (homeLine) {
    const key = Object.keys(C.aiVoice?.mood || {}).find(k=>voiceLine(s,"mood",k)===homeLine);
    if (key) recordVoice(s,"mood",key,s.week);
  }
  // Commit the validated plan once; forecasts use this identical deterministic simulation.
  for (const key of ["v","owned","flags","combos","care","economy","contracts","fieldBook"]) {
    if (worked.copy[key] !== undefined) s[key] = worked.copy[key];
  }
  for (const rival of worked.copy.rivals) {
    const current=s.rivals.find(r=>r.id===rival.id);
    if (current) Object.assign(current,rival);
    else s.rivals.push(rival);
  }
  sch = worked.steps.map(step => step.a);
  const jobCounts = s.fieldBook ||= {};
  for (const a of sch.filter(action=>action.kind==="work")) {
    const key="work:"+a.id;
    jobCounts[key]=(jobCounts[key]||0)+1;
  }
  updateContracts(s);
  const reserved = Math.max(0,-(option?.delta.credits || 0));
  if (reserved) apply({credits:-reserved},s);
  const signed = C.contacts.offers.find(o => o.week === s.week && o.id === option?.id);
  if (signed) { s.contracts[signed.id] = "signed"; enableSigned(s,signed.id); }
  s.cards ||= [];
  const r = { week: s.week, steps: worked.steps, notes: worked.notes, news: [], event: null, bulletin: null, combos: worked.combos, gp: s.economy.scale === 1 ? 0 : 2 };
  s.last = sch.map(a => a.id);
  if (s.week === 25 && s.diplomas?.includes("g3_local")) {
    // The ordinary slots keep the campaign decision available alongside recovery.
    if (s.last.includes("a_chicken")) r.notes.push(C.reviews.demo.recoveryCash);
    if (s.last.includes("a_proofread")) {
      (s.labChoices ||= {}).recoveryProof = "credited";
      r.notes.push(C.reviews.demo.recoveryProof);
    }
  }
  if (s.week === 3 && uiStage(s) === 0 && !s.flags.includes("stay_terminal")) { s.flags.push("ui1", "free_color"); s.owned.push("u_color"); r.notes.push("무료 업데이트 도착: 컬러 터미널. 이제 글씨에 색이 있다. 감동은 없다."); }
  if (s.priceWar > 0) s.priceWar--;
  apply({ leak: Math.max(0, val(s,"hype") - val(s,"security")) }, s);
  const impacts = new Set();
  r.news = rivalTurn(s, impacts);
  const stage = worldStage(s);
  const world = C.world.stages[stage];
  const callbackKey = i=>"c:"+stage+":"+i;
  const callbackIndex = fresh(s,(world.callbacks||[]).map((_,i)=>i).filter(i=>!s.flags.includes("world_callback_" + stage + "_" + i)),callbackKey)[0];
  if (callbackIndex >= 0) {
    remember(s,callbackKey(callbackIndex));
    s.flags.push("world_callback_" + stage + "_" + callbackIndex);
    r.news.push(fill(world.callbacks[callbackIndex], s));
  }
  const newsKey = "w:"+stage+":";
  const newsIndex = lineIndex(s,newsKey,world.news,(s.week-1)%world.news.length);
  remember(s,newsKey+newsIndex);
  r.news.push(world.news[newsIndex]);
  if (s.matchWeek === s.week) {
    const m = C.matches.entries.find(x=>x.id===s.matchBook.lastID);
    if (m) r.news.push(rdef(m.rival).name + " · " + m.title + " · " + C.matches.press);
  }
  if (s.week === 17 && s.labChoices?.[16]) {
    if (s.diplomas.includes("g2_joint")) r.news.push(C.reviews.trial.followJoint);
    else if (s.diplomas.includes("g2_evidence")) r.news.push(C.reviews.trial.followSolo);
  }
  if (s.week >= 33 && s.week <= 48 && s.diplomas?.includes("g4_city") && !s.contracts.cityReview) {
    if (s.week === 33 && option?.id === "city_local") s.contracts.cityReview = "local";
    else if (s.week === 33 && option?.id === "city_partner") s.contracts.cityReview = "partner";
    else if (sch.some(a => a.id === "a_audit")) {
      s.contracts.cityReview = "direct";
      r.notes.push(C.contacts.review.direct);
    }
  }
  if (s.gen === 2 && s.fundingId) {
    const offer = C.gen2.funding.find(f => f.id === s.fundingId);
    const met = sch.some(a => a.id === offer.action);
    if (!met) apply(offer.id === "seed" ? { credits: -10 } : { heat: 8, hype: 2 }, s);
    r.notes.push(met ? offer.met : offer.missed);
  }
  if (s.week === 1) r.event = { title: "첫 질문", image: "ev_first", intro: `보호자: "${privateLine(s,s.firstQ)}"`, text: `${s.name}: "${privateLine(s,s.firstWrong)}"`, tier: "첫 질문", delta: {} };
  else {
    const live = !(selectedTask && s.week === FIRST_GRADUATION) && (pendingLive(s, now) || ((s.week % 8 === 6) && pickArchivedLive(s, now)));
    if (live) {
      s.seen.push(live.id);
      remember(s,eventKey(live));
      const result = resolveLive(live, s);
      if (result.rivalNews) r.news.push(...result.rivalNews);
      if (week || trial || s.week === FIRST_GRADUATION) r.bulletin = result;
      else r.event = result;
    }
    if (week) {
      const beforeDecision = s.week === 24 ? { ...s.v } : null;
      r.event = resolveLabWeek(week, option, s, reserved);
      if (week.week === 19 && option.id === "scratch") {
        s.labChoices.photoMark = choice.late?.photoMark === "fold" ? "fold" : "incisor";
      }
      if (week.week === 46 && option.id === "owner_" + s.labChoices.hearingAssignee) {
        s.contracts.cityReview = { current:"direct", resident:"local", joint:"partner" }[s.labChoices.hearingAssignee];
      }
      if (week.week === 9 && option.id === "fair_fix") s.labChoices.fairCorrection = "corrected";
      if (s.week <= 48 && s.week % 8 === 0) r.event = resolveReview(s, week, option, choice, finalId, beforeDecision);
      if (s.epilogue && s.week >= 49) {
        const result = lateCampaign().aftercare(s, option, C, choice);
        if (result) {
          const held = ["noConsent","mismatch","practiceRetry"].includes(s.labChoices.afterPractice);
          r.event.text = s.week === 50 && held ? result : r.event.text + "\n" + result;
        }
      }
      if (s.week === 52) s.ending = s.labChoices.afterEnding || s.diplomas[s.diplomas.length - 1];
    }
    else if (trial) r.event = resolveTrial(choice, s);
    else if (!r.event && s.week < FIRST_GRADUATION && s.fieldBook?.overheatWeek !== s.week) {
      const pool = worldEvents(s);
      if (pool.length && randomFor(s) < .85) { const e = drawIncident(pool,s); s.seen.push(e.id); remember(s,eventKey(e)); r.event = e.tiers ? resolveConcept(e, s) : resolve(e, s); }
    }
  }
  if (s.gen >= 2 && s.week % 8 !== 0 && s.week <= 48 && !r.bulletin && s.fieldBook?.overheatWeek !== s.week && randomFor(s) < .65) {
    const eligible = worldEvents(s);
    if (eligible.length) {
      const incident = drawIncident(eligible,s);
      s.seen.push(incident.id);
      remember(s,eventKey(incident));
      r.incident = incident.tiers ? resolveConcept(incident, s) : resolve(incident, s);
    }
  }
  ops.publishWeek(s,sch);
  r.news.push(...contestRules().weekly(s,C));
  fieldRules().fieldSettlement(s,r,C,apply);
  planMarketProjects(s);
  if (selectedTask) r.incident = resolveLabWeek(assignment, selectedTask, s);
  r.combos.push(...checkCombos(s));
  apply({ gp: r.gp }, s);
  // Late-game warning: high incident counts can force the week-48 shutter ending.
  if (s.week >= 40 && s.week <= 47 && val(s,"collapse") >= 4) r.notes.push(C.economy.text.collapseWarn);
  if (s.week === FIRST_GRADUATION) {
    const onStage=worked.debutIntel ? {...s,v:{...s.v,intel:val(s,"intel")+worked.debutIntel}} : s;
    const board = arena(onStage), rank = board.findIndex(x => x.me) + 1, d = C.fixedEvents.debut;
    if (worked.debutIntel) {
      s.fieldBook.debutIntel=worked.debutIntel;
      r.notes.push(C.nodes.find(n=>n.id==="v2_test_compute").card);
    }
    s.rank = rank; graduate(s, pickEnding(s));
    const line = rank === 1 ? `${rank}위! 동네 대표로 뽑혔다. 고양이도 꼬리로 박수를 쳤다.` : rank <= 3 ? `아깝게 ${rank}위. 주민들: "그래도 우리 동네 AI잖아."` : `${rank}위. 고양이만 끝까지 자리를 지켰다.`;
    r.event = { title: d.title, image: d.image, intro: fill(d.intro, s), text: `${line} 1위는 ${board[0].name}.`, tier: "첫 질문", delta: {} };
    if (fair) r.event = resolveFair(fair, s);
    if (choice?.publishFirst && s.care?.taughtEmpathy) (s.labChoices ||= {}).fairPublic = "yes";
  }
  if (s.week === 8 && !s.flags.includes("paid_ui") && !s.flags.includes("hacker_affinity")) {
    s.flags.push("hacker_affinity");
    for (const team of s.rivals.filter(r => ["clippilot","blockllama"].includes(r.id))) {
      team.stats.friendship = Math.min(100, (team.stats.friendship || 0) + 10);
    }
    r.news.push(C.finals.find(ending => ending.id === "terminal").title);
  }
  earlyCareRules().careEndWeek(s, C, sch, r);
  if (s.week===9 && s.fieldBook?.restChoice && !r.notes.includes(C.care.lines.vacation)) r.notes.push(C.care.lines.vacation);
  if (C.bench) benchRules().benchWeek(s);
  const earlyStories = typeof module !== "undefined" ? require("./rival_early_stories.js").earlyRivalStoryKeys : earlyRivalStoryKeys;
  const lateStories = typeof module !== "undefined" ? require("./rival_late_stories.js").lateRivalStoryKeys : lateRivalStoryKeys;
  for (const key of [...earlyStories(s), ...lateStories(s)]) {
    const flag = "rival_story:" + key;
    const story = C.rivalStories?.[key];
    if (!story || s.flags.includes(flag)) continue;
    s.flags.push(flag);
    const before = {...s.v};
    apply(story.delta, s);
    if (Object.keys(story.delta).some(k=>s.v[k]!==before[k])) impacts.add(r.news.length);
    r.news.push(fill(story.text, s));
  }
  const settlementStart = r.news.length;
  ops.settle(s, sch, r);
  for (let i=settlementStart; i<r.news.length; i++)
    if ([C.economy.text.lowPartner,C.economy.text.witnessPartner].includes(r.news[i])) impacts.add(i);
  v2Rules().week(s,r);
  const praise=s.fieldBook ||= {};
  if (val(s,"sycophancy")<50) praise.praiseCrisis=0;
  else if (!praise.praiseCrisis && !quietModel(s)) {
    praise.praiseCrisis=s.week;
    const event=C.events.find(e=>e.id==="v2_rollback");
    if (![r.event,r.incident].some(card=>card?.title===event.title)) {
      const crisis=resolve(event,s);
      r.notes.push(crisis.title+" · "+crisis.text);
    }
  }
  if (val(s,"heat")>100) {
    ops.overheat(s);
    r.notes.push(C.economy.text.overheat);
  }
  if (s.fieldBook?.overheatWeek === s.week) {
    const text = C.economy.text.overheat;
    const forced = {title:C.economy.text.overheatTitle, image:C.fixedEvents.debut.image,
      intro:text, text, tier:C.economy.text.overheatTitle, delta:{}};
    // Keep a graduation or authored decision visible; the forced incident takes the second card.
    if (selectedTask) r.event=forced;
    else if (r.event || s.week === 1 || s.week % 8 === 0) { r.bulletin = forced; delete r.incident; }
    else r.event = forced;
  }
  const closingBoard = arena(s);
  const behind = new Set(openingBoard.slice(openingBoard.findIndex(row => row.me) + 1).map(row => row.id));
  const overtakers = closingBoard.slice(0, closingBoard.findIndex(row => row.me)).filter(row => behind.has(row.id));
  if (overtakers.length) r.news.push(C.matches.overtake.replace("{team}", () => overtakers.map(row=>row.name).join(", ")));
  r.weekDelta = Object.fromEntries(Object.entries(s.v).map(([key, value]) => [key, value - (beforeWeek[key] || 0)]).filter(([,change]) => change !== 0));
  // Where the money and the heat came from: the plan (as forecast), this week's events, and everything else.
  const planned = key => r.steps.reduce((sum,x)=>sum+(x.d[key]||0),0);
  const happened = key => [r.event,r.bulletin,r.incident,...r.combos].reduce((sum,x)=>sum+(x?.delta?.[key]||0),0);
  r.sources = Object.fromEntries(["credits","heat"].map(key => {
    const plan = planned(key), event = happened(key);
    const income = key === "credits" && s.week <= 48 ? ops.weeklyIncome(s) : 0;
    const rest = Math.round(((r.weekDelta[key]||0)-plan-event-income)*100)/100;
    return [key, {plan, event, income, [s.fieldBook?.overheatWeek === s.week ? "burst" : "other"]: rest}];
  }));
  // Capture eligibility on the last offer day before showing next week's inbox.
  updateContracts(s);
  if (worked.bust) r.bust=worked.bust;
  if (s.fieldBook?.overheatWeek===s.week) s.v.heat=50;
  if (exam) {
    const log=s.fieldBook, learned=log.learned||0;
    const stars=exam.pass ? 1+Number(learned>=exam.two)+Number(learned>=exam.three) : 0;
    log["stars"+s.gen]=Math.max(0,stars-Number(log.burstGen===s.gen));
    // Results open after the week's actions. Preserve the pre-action score as an integer.
    log["examScore"+s.gen]=Math.round(exam.current*100);
    log["learned"+s.gen]=learned;
    log.learned=0;
  }
  newsroom().weekly(s,sch);
  earlyCareRules().recordRemark(s,C,r,CORE);
  r.news = varyNews(s,selectNews(s,r.news,impacts,auditNews));
  recordLines(s,r);
  s.farewell = farewellRecord(s, r.steps);
  sceneRules().sceneRecord(s,r,C,CORE);
  if (s.week === FIRST_GRADUATION && sceneRules().sceneExam(s,C)) r.recital = true;
  const tone = settleTone(s,r);
  s.week++;
  (s.fieldBook ||= {}).settleTone = s.week*10+tone;
  if (!remarkLine(s,true)) {
    const mood = ({"대성공":"ai_happy","성공":"ai_happy","대참사":"ai_shock"})[r.event?.tier];
    recordVoice(s,"settle",settleKey(s,mood),s.week);
  }
  updateContracts(s);
  newsroom().dispatch(s);
  return r;
}


// ===== 네이티브 앱용 JSON 입출력 (iOS JavaScriptCore) =====
const byId = (list, id) => list.find(x => x.id === id);
// Run only after settlement. Forecasts and restored playback must not consume lines.
function recordLines(s,r) {
  // These three captions explain tone only. Keep the first of each per game.
  const captions = ["tonePlain","toneDirect","tonePraise"];
  for (const card of [r.event,r.incident,r.bulletin]) {
    if (!card?.text) continue;
    card.text = card.text.split("\n").map(line => {
      const id = captions.find(k => C.economy?.text?.[k] === line);
      if (!id) return line;
      const book = s.fieldBook ||= {};
      if (book[id]) return null;
      book[id] = 1;
      // Keep the original caption as slot zero for older content and saved cards.
      const pool = [line, ...(C.economy.toneVariants?.[id] || [])];
      return pool[((s.seed ?? legacySeed(s)) + s.week) % pool.length];
    }).filter(line => line !== null).join("\n");
  }
  for (const {a} of r.steps) {
    if (s.week===1 && ["a_wiki","a_chicken","a_sleep"].includes(a.id)) {
      remember(s,"guide:"+a.id);
    }
    const original = byId(C.actions,a.id);
    if (!original) continue;
    const extra = C.aiVoice?.actionLines?.[a.id];
    const prior = actionPool(original);
    if (!prior && !extra) continue;
    const base = actionLine(original,s);
    if (a.line!==base && !a.line?.startsWith(base+"\n")) continue;
    const pool = [...(prior || [original.line]), ...(extra || [])];
    // Only the generic rest lines share history across activities.
    const key = i => original.kind==="rest" && i>0 && i<prior.length
      ? "rest:"+i : "a:"+a.id+":"+i;
    let i = s.week % pool.length;
    let oldest = s.readIds.indexOf(key(i));
    for (let j=0; oldest>=0 && j<pool.length; j++) {
      const rank = s.readIds.indexOf(key(j));
      if (rank < oldest) { oldest = rank; i = j; }
    }
    a.line = pool[i]+a.line.slice(base.length);
    remember(s,key(i));
  }
  const f = s.fieldBook;
  if (f?.remarkWeek===s.week) {
    const pools = C.aiVoice.memories;
    const topic = Object.keys(pools).find(k=>f["remark_"+k+"Week"]===s.week);
    if (topic) {
      const key = "m:"+topic+":";
      f.remarkIndex = lineIndex(s,key,pools[topic],f.remarkIndex);
      remember(s,key+f.remarkIndex);
    }
  }
  const t = C.economy.text;
  r.notes = r.notes.map(line=>{
    const key = ["forced","repeat","overheat"].find(k=>t[k]===line);
    if (!key) return line;
    const id = "note:"+key, seen = age(s,id)>=0;
    remember(s,id);
    return seen ? t[key+"Short"] || line : line;
  });
}
function remarkLine(s, first) {
  const f = s.fieldBook, pools = C.aiVoice?.memories;
  if (!pools || f?.remarkWeek !== s.week - 1 || first !== (s.week === 2)) return "";
  const topic = Object.keys(pools).find(k => f["remark_" + k + "Week"] === f.remarkWeek);
  return pools[topic]?.[f.remarkIndex] || "";
}
// Deals use a local stream. Opening a sheet must never advance the save's RNG.
function weeklyOrder(s, items, slot = 0) {
  let x = ((s.seed ?? legacySeed(s)) ^ Math.imul(s.week,2654435761) ^ Math.imul(slot+1,2246822519)) >>> 0;
  const list = items.slice();
  for (let i=list.length-1; i>0; i--) {
    x = (Math.imul(x,1664525)+1013904223) >>> 0;
    const j = x % (i+1);
    [list[i],list[j]] = [list[j],list[i]];
  }
  return list;
}
function weeklyExam(s) {
  return C.matches.entries[[1,2,4,0,3,6][s.gen-1]];
}
// Exam scores use the displayed stat, independent of the arena's capped preparation.
const examTargets = [
  [9,12,17], [17,1,2], [29,11,17],
  [33,19,24], [68,33,44], [88,38,45]
];
function examInfo(s) {
  const m=weeklyExam(s), n=s.gen-1, log=s.fieldBook||{};
  const marks=Array.from({length:6},(_,i)=>log["stars"+(i+1)]??null);
  const modern=log.examVersion===1;
  const [minimum,two,three]=modern ? examTargets[n] : [m.minimum,22+2*n,36+3*n];
  const remaining=Math.max(0,s.gen*8-s.week+1);
  const saved=remaining===0 ? log["examScore"+s.gen] : undefined;
  const current=saved!=null ? saved/100 : modern ? Math.round(val(s,m.stat)*100)/100
    : fixedJudgment(s,m.stat,ops.skills(s)[m.stat]);
  return {stat:m.stat,minimum,current,pass:current>=minimum,
    remaining,learned:log.learned||0,two,three,
    burst:log.burstGen===s.gen,marks,total:marks.reduce((sum,x)=>sum+(x||0),0)};
}
// Read separate snapshots because presenting the inbox can dispatch stories.
function returnNotice(sj) {
  const s = JSON.parse(sj);
  if (!s || s.ending || s.epilogue) return {kind:"off"};
  const press = Math.min(...newsroom().present(JSON.parse(sj)).map(o=>o.until));
  const contract = Math.min(...contractOffers(JSON.parse(sj)).filter(o=>o.status==="pending").map(o=>o.deadline));
  if (press !== Infinity && press <= contract) return {kind:"press", n:press};
  if (contract !== Infinity) return {kind:"contract", n:contract};
  // The exam and graduation coincide. Announce graduation first, then focus on the exam.
  const exam = examInfo(s), n = exam.remaining - 1;
  if (n === 2) return {kind:s.gen === exam.marks.length ? "final" : "graduation", n};
  if (n === 1 || n === 0) return {kind:"exam", n};
  return {kind:"fallback"};
}
function weeklyMatches(s) {
  if (s.matchWeek === s.week) return [];
  const rivals = new Set(s.rivals.map(r=>r.id)), ids = [];
  for (const m of [weeklyExam(s), ...weeklyOrder(s,C.matches.entries)]) {
    if (m && rivals.delete(m.rival)) ids.push(m.id);
    if (ids.length === 3) break;
  }
  return ids;
}
function slotCards(s, slots, slot, choice = {}) {
  // Compact holes like previewDraft, retaining the physical slot for the deal.
  const prefix = [], budgets = {};
  for (let i=0; i<slot; i++) if (slots[i]) {
    budgets[prefix.length] = choice.budgets?.[i];
    prefix.push(byId(C.actions,slots[i]));
  }
  budgets[prefix.length] = choice.budgets?.[slot];
  const start = ops.simulate(s,prefix,budgets);
  if (start.issue || start.bust) return [];
  function view(a) {
    const r=ops.simulate(s,[...prefix,a],budgets,true), step=r.steps[prefix.length];
    if (r.issue || step?.a.id!==a.id) return null;
    const {h,lo,hi,risk,gain,d:{heat,...delta}}=step;
    return {id:a.id,kind:a.kind,delta,h,lo,hi,risk,gain};
  }
  if (s.week===1) return ["a_wiki","a_chicken","a_sleep"].map(id=>view(byId(C.actions,id))).filter(Boolean);
  const prices = ops.prices(start.copy), stat = weeklyExam(s)?.stat;
  const pool = weeklyOrder(s,C.actions.filter(a=>prices[a.id] && a.id!=="ec_research" && a.id!=="v2_meditate"
    && (!a.id.startsWith("field_") || start.copy.owned.includes(a.id.slice(6)))),slot);
  const cards = [], checked = new Map();
  function take(predicate) {
    for (const a of pool) {
      if (!predicate(a) || cards.some(c=>c.id===a.id)) continue;
      if (!checked.has(a.id)) checked.set(a.id,view(a));
      const card=checked.get(a.id);
      if (card) {
        cards.push(card);
        return a.kind;
      }
    }
  }
  const active = a=>a.kind==="study" || a.kind==="work";
  take(a=>a.kind==="rest");
  const focus = take(a=>active(a) && prices[a.id][stat]>0);
  if (focus!=="work") take(a=>a.kind==="work");
  if (focus!=="study") take(a=>a.kind==="study");
  while (cards.length<5 && take(active)) {}
  return cards;
}
function projectedFinalChoice(ids, sj, cj) {
  const s = JSON.parse(sj), choice = JSON.parse(cj);
  const {result, card} = weekProjection(s, JSON.parse(ids).map(id => byId(C.actions,id)), choice);
  if (s.week !== 48 || !card?.options.some(o => o.id === choice.option)) return "null";
  const source = typeof module !== "undefined" ? finaleRules().finalChoiceSource : finalChoiceSource;
  return JSON.stringify(source({...result.copy, contracts:contractState(result.copy)}, choice.option, C));
}

function finalChoiceLine(source) {
  if (!source) return "";
  const {week, story, option} = source;
  const options = story ? C.press.find(p => p.id === story)?.choices :
    C["gen"+Math.ceil(week/8)]?.weeks.find(w => w.week === week)?.options;
  const label = options?.find(o => o.id === option)?.label;
  if (!label) return "";
  const template = (!story && C.finalChoice.lines[week+"_"+option]) ||
    josa(label, C.finalChoice.withBatchim, C.finalChoice.withoutBatchim);
  return template.replace("{week}",week).replace("{label}",label);
}

function finalCard(s) {
  const ending = C.finals.find(e => e.id === s.ending);
  if (!ending) return null;
  const book = s.fieldBook, copy = C.finalCard;
  const score = key => book["style:"+key] || 0;
  const lines = book?.styleSlots > 0 ? Object.keys(C.finalStyles)
    .filter(key => score(key) > 0).sort((a,b) => score(b)-score(a))
    .slice(0,2).map(key => copy[key]) : [];
  // The whole run in one line, so the two style lines read as a consequence of the schedule.
  if (lines.length && copy.tally) {
    const work = Math.round(score("work")/100), rest = Math.round(score("rest")/100);
    lines.unshift(copy.tally.replace("{study}",Math.max(0,book.styleSlots-work-rest)).replace("{work}",work).replace("{rest}",rest));
  }
  const choice = finalChoiceLine(s.finalChoice);
  if (choice) lines.push(choice);
  return {name:raisedLine(s), title:ending.title, heading:copy.heading, share:copy.share,
    lines, last:fill(ending.last,s)};
}
const raisedLine = s => C.finalCard.raised.replace("{week}",s.gen*8).replace("{name}",()=>s.name);

// The first ending's card: the measure that decided it, then one line in the AI's own voice.
function firstCard(s) {
  const ending = C.endings.find(e => e.id === s.ending), card = C.firstCard[s.ending];
  if (!ending || !card) return null;
  const n = card.stat === "hall" ? hall(s) : val(s,card.stat);
  return {name:raisedLine(s), title:ending.title, heading:"", share:C.finalCard.share,
    lines:[card.label.replace("{n}",Math.trunc(n)), card.say], last:fill(ending.last,s)};
}

const API = {
  examScene: sj => { const s = JSON.parse(sj), e = sceneRules().sceneExam(s,C); if (e) e.answer = fill(e.answer,s); return JSON.stringify(e); },
  album: sj => {
    const s = JSON.parse(sj), a = sceneRules().sceneAlbum(s,C);
    for (const card of a?.cards || []) card.note = fill(card.note,s);
    if (a) for (const k of ["answer","exit"]) a.ask[k] = fill(a.ask[k],s);
    return JSON.stringify(a);
  },
  finalCard: json => JSON.stringify(finalCard(JSON.parse(json))),
  firstCard: json => JSON.stringify(firstCard(JSON.parse(json))),
  projectedFinalChoice,
  finalChoiceLine: json => JSON.stringify(finalChoiceLine(JSON.parse(json))),
  returnNotice: sj => JSON.stringify(returnNotice(sj)),
  exam: sj => JSON.stringify(examInfo(JSON.parse(sj))),
  slotCards: (sj,ids,slot,cj) => JSON.stringify(slotCards(JSON.parse(sj),JSON.parse(ids),slot,JSON.parse(cj))),
  weeklyMatches: sj => JSON.stringify(weeklyMatches(JSON.parse(sj))),
  weeklyResearch: sj => {
    const s = JSON.parse(sj);
    return JSON.stringify(weeklyOrder(s,C.nodes.filter(n=>status(n,s)[0]==="ok")).slice(0,3).map(n=>n.id));
  },
  load: json => { setContent(JSON.parse(json)); return "ok"; },
  newGame: (name,history,seenFinals) => JSON.stringify(newGame(name,undefined,history,seenFinals)),
  runWeek: (ids, sj, now, choice, homeLine) => {
    const s = JSON.parse(sj), r = runWeek(JSON.parse(ids).map(id => byId(C.actions, id)), s, now, choice ? JSON.parse(choice) : undefined,homeLine);
    return JSON.stringify({ s, r });
  },
  pressOffers: sj => JSON.stringify(newsroom().present(JSON.parse(sj))),
  pressPropose: (id,value,sj) => {const s=JSON.parse(sj);return JSON.stringify(newsroom().propose(s,id,value)?s:null);},
  pressAnswer: (id,value,sj) => {const s=JSON.parse(sj);return JSON.stringify(newsroom().respond(s,id,value)?s:null);},
  enterMatch: (id, mode, sj) => JSON.stringify(enterMatch(JSON.parse(sj),id,mode)),
  finalGap: sj => { const s = JSON.parse(sj); return JSON.stringify(finaleRules().finalGap({ ...s, contracts: contractState(s) }, C)); },
  finalWhy: sj => { const s = JSON.parse(sj); return JSON.stringify(finaleRules().finalWhy({ ...s, contracts: contractState(s) }, C)); },
  matchForecast: (id, sj) => JSON.stringify(matchForecast(JSON.parse(sj),id)),
  researchTrial: (id, caseID, sj) => JSON.stringify((typeof module !== "undefined" ? require("./research.js").researchTrial : researchTrial)(C, JSON.parse(sj), id, caseID)),
  campaignWeek: sj => JSON.stringify(labWeek(JSON.parse(sj)) || null),
  homeRemark: sj => JSON.stringify(remarkLine(JSON.parse(sj), false)),
  // Home line by AI mood; "" means no mood pool applies and the week line is used.
  aiMoodLine: (sj, mood) => JSON.stringify(voiceLine(JSON.parse(sj),"mood",AI_MOOD[mood])),
  // Settlement reaction: overheat wins, then the outcome implied by the AI mood.
  settleLine: (sj, mood) => {
    const s = JSON.parse(sj);
    const first = remarkLine(s, true);
    if (first) return JSON.stringify(first);
    return JSON.stringify(voiceLine(s,"settle",settleKey(s,mood)));
  },
  desk: sj => JSON.stringify(ops.desk(JSON.parse(sj))),
  operation: (type,id,sj) => { const s=JSON.parse(sj); return JSON.stringify(ops.operation(s,type,id)?s:null); },
  preview: (ids,sj,cj) => {
    const s=JSON.parse(sj), sch=JSON.parse(ids).map(id=>byId(C.actions,id)), choice=JSON.parse(cj);
    const p=weekProjection(s,sch,choice), r=p.result;
    return JSON.stringify({bust:r.bust,prices:ops.prices(r.copy),balances:r.balances,notes:r.notes,initialCompute:ops.computeBudget(s),disclosureNotes:ops.disclosureNotes(r.copy,r.steps.map(x=>x.a)),issue:r.issue || (!affordableWeek(p,s,choice) ? C.economy.text.funds : null),
      maintenance:r.maintenance,compute:r.compute,week:p.card || null,actionSteps:r.steps,steps:r.steps.map(x=>x.a.name)});
  },
  contractOffers: sj => JSON.stringify(contractOffers(JSON.parse(sj))),
  answerContract: (id, decision, sj) => { const s = JSON.parse(sj); return JSON.stringify(answerContract(id, decision, s) ? s : null); },
  epilogueTracks: sj => JSON.stringify(lateCampaign().aftercareTracks(JSON.parse(sj))),
  epilogue: (sj, selected) => { const s = JSON.parse(sj); return JSON.stringify(startEpilogue(s, selected) ? s : null); },
  carryOptions: sj => JSON.stringify(carryOptions(JSON.parse(sj))),
  advanceGeneration: (id, sj, candidate, mode) => {
    const s = JSON.parse(sj); return JSON.stringify(advanceGeneration(id, s, candidate, mode) ? s : null);
  },
  benchPreview: (sj,kind,source,quantity,method) => JSON.stringify(benchRules().benchExam(JSON.parse(sj),kind,source,quantity,method)),
  benchTest: (sj,kind,source,quantity,method) => {
    const s = JSON.parse(sj); return JSON.stringify(benchRules().benchTest(s,kind,source,quantity,method) ? s : null);
  },
  benchPublish: (sj,price,priority) => {
    const s = JSON.parse(sj); return JSON.stringify(benchRules().benchPublish(s,price,priority) ? s : null);
  },
  benchBulk: sj => {
    const s = JSON.parse(sj); return JSON.stringify(benchRules().benchBulk(s) ? s : null);
  },
  careComparison: (sj, candidate) => JSON.stringify(earlyCareRules().careComparison(JSON.parse(sj), C, candidate)),
  careBoard: sj => JSON.stringify(earlyCareRules().careBoard(JSON.parse(sj), C)),
  careRespond: (key, value, sj) => {
    const s = JSON.parse(sj); return JSON.stringify(earlyCareRules().careRespond(s, C, key, value) ? s : null);
  },
  takeFunding: (id, sj) => { const s = JSON.parse(sj); return JSON.stringify(takeFunding(id, s) ? s : null); },
  validLivePack: json => { try { return validLivePack(JSON.parse(json)); } catch { return false; } },
  setRemoteLive: json => { remoteLive = JSON.parse(json).filter(validLivePack); return "ok"; },
  status: (id, sj) => JSON.stringify(status(byId(C.nodes, id), JSON.parse(sj))),
  buy: (id, sj) => { const s = JSON.parse(sj), got = buy(byId(C.nodes, id), s); return JSON.stringify({ s, got }); },
  canAfford: (ids, sj, choice) => canAfford(JSON.parse(ids).map(id => byId(C.actions, id)), JSON.parse(sj), choice ? JSON.parse(choice) : undefined),
  arena: sj => JSON.stringify(arena(JSON.parse(sj))),
  archetype: sj => JSON.stringify(archetype(JSON.parse(sj))),
  darkTier: sj => darkTier(JSON.parse(sj)),
  powerRatio: sj => powerRatio(JSON.parse(sj)),
  hall: sj => hall(JSON.parse(sj)),
  canTalk: sj => canTalk(JSON.parse(sj)),
  talk: (id, sj) => { const s = JSON.parse(sj), line = talk(byId(C.talks, id), s); return JSON.stringify({ s, line }); },
  graduationRecord: sj => {
    const s=JSON.parse(sj), t=C.graduationRecord;
    const job=C.actions.filter(a=>a.kind==="work" && s.fieldBook?.["work:"+a.id])
      .sort((a,b)=>s.fieldBook["work:"+b.id]-s.fieldBook["work:"+a.id])[0];
    const axes=["sycophancy","bluntness","security","jailbreak","openness"];
    const axis=axes.reduce((a,b)=>Math.abs(val(s,b))>Math.abs(val(s,a))?b:a);
    const dist=s.economy?.scope, spread=Object.values(s.economy?.spread||{}).reduce((a,b)=>a+b,0);
    const scale=C.world.stages[s.owned.includes("v2_government") ? 2 : worldStage(s)].name+" · "+(spread>=8 || dist==="city"?t.wide:dist==="joint" || spread>0?t.joint:t.local);
    const values={job:job?.name||t.study,stat:C.statNames[topStat(s)],axis:val(s,axis)?C.statNames[axis]+" "+val(s,axis):t.balanced,scale};
    return t.record.replace(/\{(job|stat|axis|scale)\}/g,(_,key)=>values[key])+"\n"+fill(t.textbook,s);
  },
  // For the screen only: the first answer brings its own full stop, so "…'2021.'." loses the second one.
  // Texts that are stored in a save keep the plain fill, or their language could not be switched back.
  fill: (t, sj) => {
    const s = JSON.parse(sj), said = privateLine(s, s.firstWrong) ?? "";
    return fill(/[.!?。！？]$/.test(said) ? t.replace(/(\{wrong\}['’”」])\./g,"$1") : t, s);
  },
  live: (now, sj) => JSON.stringify({ active: activeLive(now), pending: sj ? (pendingLive(JSON.parse(sj), now) || null) : null }),
};
globalThis.API = API;
if (typeof module !== "undefined") module.exports = { plainNews, ops, weekProjection, affordableWeek, newsroom, contractOffers, answerContract, enterMatch, apply, setContent, setRand, newGame, runWeek, status, buy, canAfford, fixedJudgment, arena, archetype, powerRatio, powerTier, darkTier, canTalk, talk, hall, answerFailureChance, rushedAnswer, legalAnswerWrong, playerDistill, rivalWeights, rivalAction, rivalTurn, nodeRival, worldIndex, worldStage, worldEvents, drawIncident, fill, josa, josaRo, activeLive, pendingLive, carryOptions, advanceGeneration, takeFunding, resolve, API, get C() { return C; } };
