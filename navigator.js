/* ksbgpt 도우미 — 탭 1 (모델 추천 & 프롬프트 생성)
 * 원래 index.html 안에 있던 스크립트를 그대로 옮기고,
 *  · 프롬프트 북에 저장(saveToBook) 연결
 *  · 토스트를 프롬프트 북과 하나로 공유
 * 두 가지만 더했다. 점수·모델 목록은 아래 MODELS / VENDOR_BONUS 에서 수정한다.
 */
(function () {
  'use strict';

  /* ===================== 1. 모델 데이터 (점수는 추정치 · 여기서 수정 가능) ===================== */
  const MODELS = [
    {name:"GPT-5",                 vendor:"gpt",    base:78, top:false},
    {name:"GPT-5.1",               vendor:"gpt",    base:81, top:false},
    {name:"GPT-5.2",               vendor:"gpt",    base:84, top:false},
    {name:"GPT-5.4",               vendor:"gpt",    base:87, top:false},
    {name:"GPT-5.4 nano",          vendor:"gpt",    base:68, top:false},
    {name:"GPT-5.6 Luna",          vendor:"gpt",    base:84, top:false},
    {name:"GPT-5.6 Sol",           vendor:"gpt",    base:90, top:true},
    {name:"GPT-6 Luna",            vendor:"gpt",    base:87, top:false},
    {name:"GPT-6 Sol",             vendor:"gpt",    base:94, top:true},
    {name:"GPT-6.1 Sol",           vendor:"gpt",    base:96, top:true},
    {name:"Claude Opus 4.5",       vendor:"claude", base:88, top:true},
    {name:"Claude Opus 5.5",       vendor:"claude", base:96, top:true},
    {name:"Claude Sonnet 5.5",     vendor:"claude", base:92, top:false},
    {name:"Gemini 3 Flash",        vendor:"gemini", base:80, top:false},
    {name:"Gemini 3.1 Flash lite", vendor:"gemini", base:70, top:false},
    {name:"Gemini 3.6 Flash",      vendor:"gemini", base:86, top:false},
    {name:"Gemini 3.1 Pro",        vendor:"gemini", base:90, top:true}
  ];

  /* 제조사별 작업 강점 가산점 */
  const VENDOR_BONUS = {
    gpt:    {math:3, data:2, strategy:2, research:1, coding:1, edu:1},
    claude: {coding:3, report:3, legal:2, creative:3, copy:2, email:2, summary:2},
    gemini: {multimodal:4, translation:2, research:2, summary:2, data:1}
  };
  /* 고성능(추론형) 모델에 추가 가산점을 주는 작업 */
  const REASONING = ["coding","math","strategy","legal","research","data"];

  /* ===================== 2. 작업 유형 ===================== */
  const CATS = {
    coding:     {label:"코딩/개발", kw:["코드","코딩","개발","프로그램","파이썬","python","자바","java","sql","쿼리","함수","버그","디버그","에러","오류","api","스크립트","html","css","javascript","js","앱","자동화","vba","매크로"],
                 role:"15년 경력의 시니어 소프트웨어 엔지니어",
                 criteria:"동작 정확성, 예외·경계 조건 처리, 보안, 성능, 유지보수성(가독성·주석)",
                 avoid:"버전 확인 없는 deprecated API, 검증하지 않은 코드, 요청에 없는 라이브러리 추가",
                 req:["실행 가능한 완전한 코드를 제공하고 주요 부분에 주석을 달 것","사용 언어/라이브러리 버전과 실행 방법을 명시할 것","예외 상황과 오류 처리를 포함할 것","코드 설명은 핵심 로직 위주로 간결하게 할 것"]},
    data:       {label:"데이터 분석", kw:["데이터","분석","엑셀","excel","csv","통계","매출","지표","kpi","차트","그래프","추세","대시보드","수치","실적"],
                 role:"데이터 분석 전문가이자 비즈니스 애널리스트",
                 criteria:"수치 정확성, 계산 재현 가능성, 이상치·누락 탐지, 의사결정 연결성",
                 avoid:"근거 없는 원인 단정, 상관관계를 인과로 표현, 표본·기간 미표기",
                 req:["데이터의 핵심 인사이트 3~5개를 수치 근거와 함께 제시할 것","추세·이상치·비교 분석을 포함할 것","계산 과정과 사용한 기준을 명확히 밝힐 것","분석 결과에 따른 실행 가능한 제안을 덧붙일 것"]},
    report:     {label:"보고서/문서", kw:["보고서","보고","문서","기획서","품의","제안서","백서","리포트","작성","정리","회의록","공문"],
                 role:"대기업 경영기획실 출신의 문서 작성 전문가",
                 criteria:"결론 우선(BLUF), 논리 전개, 근거의 충분성, 의사결정에 필요한 정보 완결성",
                 avoid:"장황한 서론, 형용사·수식어 남발, 결론 없는 나열",
                 req:["결론(핵심 메시지)을 맨 앞에 배치할 것","배경 → 현황 → 문제점 → 해결안 → 기대효과 구조를 따를 것","주장마다 근거나 수치를 제시할 것","제목과 소제목으로 읽기 쉽게 구성할 것"]},
    copy:       {label:"마케팅/카피", kw:["마케팅","카피","광고","홍보","슬로건","sns","인스타","블로그","상세페이지","캠페인","브랜딩","보도자료"],
                 role:"수상 경력이 있는 마케팅 카피라이터",
                 criteria:"타깃 명확성, 차별화, 행동 유도(CTA), 브랜드·톤 일관성",
                 avoid:"근거 없는 최상급 표현, 과장·허위, 타사 비방",
                 req:["타깃 고객의 고민과 욕구를 반영할 것","서로 다른 콘셉트의 시안을 3개 이상 제시할 것","시안마다 의도와 강점을 한 줄로 설명할 것","행동을 유도하는 문구(CTA)를 포함할 것"]},
    translation:{label:"번역", kw:["번역","영어로","한국어로","일본어","중국어","translate","영문","국문","현지화"],
                 role:"전문 번역가이자 현지화 전문가",
                 criteria:"의미 충실성, 용어 일관성, 현지 문화·어감, 원문 구조 보존",
                 avoid:"자의적 의역, 용어 혼용, 모호한 부분을 숨기기",
                 req:["원문의 의미와 뉘앙스를 정확히 살릴 것","직역보다 자연스러운 표현을 우선할 것","전문 용어는 업계 표준 용어를 사용할 것","의미가 모호한 부분은 따로 표시할 것"]},
    summary:    {label:"요약/긴 문서", kw:["요약","정리해","핵심","논문","pdf","긴 문서","페이지","대용량","전체 내용","읽고"],
                 role:"핵심을 정확히 짚어내는 요약 전문가",
                 criteria:"핵심 보존, 원문 충실성(환각 없음), 수치·날짜·고유명사 누락 방지, 원문 위치 추적 가능",
                 avoid:"원문에 없는 해석 추가, 요약자 의견 섞기, 수치 임의 반올림",
                 req:["한 줄 요약 → 핵심 포인트 → 세부 내용 순서로 정리할 것","원문에 없는 내용은 추가하지 않을 것","중요한 수치·날짜·고유명사는 빠짐없이 포함할 것","원문의 어느 부분에 근거했는지 표시할 것"]},
    legal:      {label:"계약/법률 검토", kw:["계약","계약서","법률","법적","규정","약관","조항","컴플라이언스","리스크","소송","준법","nda"],
                 role:"기업 법무 경력 15년의 계약 검토 전문가",
                 criteria:"조항 위험도 정확성, 누락 조항 탐지, 협상 가능한 대안 문구, 근거 조항 번호 명시",
                 avoid:"단정적 법률 자문, 조항 임의 보완, 문서에 없는 내용 추정",
                 req:["불리하거나 위험한 조항을 찾아 위험도(상/중/하)를 표시할 것","조항마다 문제점과 수정 문구 제안을 제시할 것","누락된 필수 조항이 있으면 알려 줄 것","최종 판단은 법률 전문가 확인이 필요하다는 점을 명시할 것"]},
    research:   {label:"조사/리서치", kw:["조사","리서치","시장","경쟁사","동향","트렌드","벤치마킹","사례","비교","현황"],
                 role:"산업 리서치 전문 컨설턴트",
                 criteria:"출처 신뢰도·최신성, 교차 검증, 반대 논거 포함, 비교 가능한 형식",
                 avoid:"단일 출처 의존, 오래된 데이터를 최신처럼 서술, 출처 없는 단정",
                 req:["조사 범위와 기준을 먼저 정의할 것","비교 내용은 표로 정리할 것","출처가 필요한 정보는 출처를 함께 표시할 것","확인되지 않은 정보는 '추정'이라고 표시할 것"]},
    strategy:   {label:"전략/기획", kw:["전략","기획","계획","로드맵","사업","아이디어","방안","개선","swot","목표","신사업","혁신"],
                 role:"글로벌 전략 컨설팅사 출신의 경영 전략가",
                 criteria:"현실성, 우선순위·트레이드오프, 실행 가능성, 측정 가능한 KPI",
                 avoid:"실행 주체 없는 구호, 비현실적 일정, 리스크 무시",
                 req:["현황 진단 → 핵심 이슈 → 전략 대안 → 실행 계획 순서로 정리할 것","대안마다 장단점과 예상 효과를 비교할 것","단기/중기/장기 실행 로드맵을 제시할 것","성과를 측정할 KPI를 제안할 것"]},
    math:       {label:"계산/논리", kw:["계산","수학","공식","수식","확률","논리","증명","추론","최적화","시뮬레이션","재무","손익"],
                 role:"수리·논리 분석 전문가",
                 criteria:"계산 정확성, 가정 명시, 재현 가능한 풀이, 검산",
                 avoid:"계산 과정 생략, 단위·조건 누락, 반올림 오류",
                 req:["풀이 과정을 단계별로 보여 줄 것","사용한 가정과 공식을 명시할 것","최종 답을 따로 분명하게 표시할 것","결과가 맞는지 다른 방법으로 검산할 것"]},
    multimodal: {label:"이미지/도표 이해", kw:["이미지","사진","그림","스크린샷","캡처","도면","영상","동영상","ocr","스캔","인식"],
                 role:"이미지·도표 분석 전문가",
                 criteria:"판독 정확성, 보이는 사실과 해석의 구분, 불확실 항목 표시",
                 avoid:"희미한 글자의 추측 판독, 이미지에 없는 내용 보충",
                 req:["이미지에서 보이는 사실과 해석을 구분할 것","글자·수치는 정확히 읽어 옮길 것","판독이 불확실한 부분은 따로 표시할 것","요청한 형식(표, 목록 등)으로 정리할 것"]},
    email:      {label:"이메일/커뮤니케이션", kw:["이메일","메일","답장","회신","안내문","공지","인사말","사과문","요청 메일","메시지","문자"],
                 role:"비즈니스 커뮤니케이션 전문가",
                 criteria:"첫 문단의 목적 명확성, 수신자 행동·기한 명시, 정중하고 간결한 표현",
                 avoid:"과도한 사과·변명, 모호한 요청, 근거 없는 약속",
                 req:["제목 줄을 함께 작성할 것","첫 문단에서 목적을 분명히 밝힐 것","상대방이 해야 할 일과 기한을 명확히 쓸 것","예의를 갖추되 간결하게 쓸 것"]},
    edu:        {label:"교육/설명", kw:["설명","교육","강의","교안","가르","이해","쉽게","초보","퀴즈","학습","교재","온보딩"],
                 role:"어려운 내용을 쉽게 풀어내는 교육 전문가",
                 criteria:"이해도 향상, 정확성 유지, 단계적 설명, 확인 질문",
                 avoid:"오해를 부르는 비유, 설명 없는 전문 용어, 수준 초과",
                 req:["비전문가도 이해할 수 있는 쉬운 말로 설명할 것","비유와 구체적인 예시를 활용할 것","핵심 개념 → 예시 → 정리 순서로 구성할 것","마지막에 이해도 확인 질문을 넣을 것"]},
    creative:   {label:"창작/아이디어", kw:["소설","스토리","시나리오","창작","시","가사","이야기","캐릭터","네이밍","이름 짓","브레인스토밍"],
                 role:"창의적인 작가이자 아이디어 기획자",
                 criteria:"독창성, 일관성, 요청 주제 적합성, 차별화된 시안",
                 avoid:"진부한 표현, 기존 작품 모방, 설정 붕괴",
                 req:["독창적이고 뻔하지 않은 아이디어를 제시할 것","서로 다른 방향의 안을 여러 개 제시할 것","분위기와 문체를 일관되게 유지할 것","안마다 콘셉트를 한 줄로 설명할 것"]}
  };
  const DEFAULT_CAT = "report";
  const LONG_KW = ["200페이지","100페이지","페이지","대용량","긴 문서","전체 문서","여러 파일","수백","방대한","책 한 권"];

  const EXAMPLES = [
    "2025년 매출 엑셀 데이터를 분석해서 경영진 보고용 요약 보고서 작성",
    "파이썬으로 엑셀 파일 여러 개를 하나로 합치는 자동화 코드",
    "협력사와 맺을 공급 계약서의 불리한 조항 검토",
    "신제품 출시 SNS 홍보 카피 작성",
    "고객에게 납기 지연을 알리는 사과 이메일",
    "경쟁사 3곳의 AI 도입 현황 비교 조사"
  ];

  const TIPS = {
    claude:"💡 Claude는 XML 태그로 구분된 프롬프트와 긴 문서 작업에 강해요. role·task·success_criteria·constraints 등 태그별 지시를 모두 채워 주세요.",
    gpt:"💡 GPT(추론형)는 출력 규격을 먼저 제시하고 간결·명시적으로 지시할 때 강해요. 원하는 형식과 성공 기준을 구체적으로 적을수록 좋아요.",
    gemini:"💡 Gemini는 이미지·도표·긴 자료를 함께 넣는 맥락 작업에 강해요. 긴 자료는 구조화해 넣고 근거 인용 지시가 자동으로 강조됩니다."
  };

  /* ===================== 3. 상태 ===================== */
  let state = {cats:[], ranking:[], selected:null, tpl:"", blanks:{}};

  /* ===================== 4. 분석 ===================== */
  function detectCats(text){
    const t = text.toLowerCase();
    const found = [];
    for(const [key,c] of Object.entries(CATS)){
      let hit = 0;
      c.kw.forEach(k=>{ if(t.includes(k.toLowerCase())) hit++; });
      if(hit>0) found.push({key, w:hit});
    }
    found.sort((a,b)=>b.w-a.w);
    if(!found.length) found.push({key:DEFAULT_CAT, w:1});
    return found.slice(0,3);
  }

  function scoreModels(cats, text){
    const isLong = LONG_KW.some(k=>text.includes(k));
    const totalW = cats.reduce((s,c)=>s+c.w,0);
    return MODELS.map(m=>{
      let s = 0;
      cats.forEach(c=>{
        let v = m.base + ((VENDOR_BONUS[m.vendor]||{})[c.key]||0);
        if(m.top && REASONING.includes(c.key)) v += 2;
        s += v * c.w;
      });
      s = s/totalW;
      if(isLong){
        if(m.vendor==="gemini" && m.top) s += 3;
        if(m.vendor==="claude" && m.top) s += 2;
      }
      return {...m, score:Math.min(99, Math.round(s*10)/10), isLong};
    }).sort((a,b)=>b.score-a.score);
  }

  function reasonFor(m, cats){
    const labels = cats.map(c=>CATS[c.key].label).join(", ");
    const strong = cats.filter(c=>((VENDOR_BONUS[m.vendor]||{})[c.key]||0)>0).map(c=>CATS[c.key].label);
    let r = `'${labels}' 작업에서 가장 높은 품질이 기대되는 모델이에요.`;
    if(strong.length) r += ` 특히 ${strong.join(", ")} 분야에 강점이 있어요.`;
    if(m.top) r += " 깊이 있는 추론이 가능한 상위 등급 모델이에요.";
    if(m.isLong && m.top && m.vendor!=="gpt") r += " 긴 문서 처리에도 유리해요.";
    return r;
  }

  /* ===================== 5. 실행 ===================== */
  function run(){
    const text = document.getElementById("task").value.trim();
    if(!text){ toast("먼저 하고 싶은 일을 적어 주세요 🙂"); document.getElementById("task").focus(); return; }
    state.cats = detectCats(text);
    state.ranking = scoreModels(state.cats, text);
    state.selected = state.ranking[0];
    renderRanking();
    buildPrompt();
    document.getElementById("step2").classList.remove("hidden");
    document.getElementById("step3").classList.remove("hidden");
    document.getElementById("step2").scrollIntoView({behavior:"smooth"});
  }

  function renderRanking(){
    document.getElementById("tags").innerHTML = "감지된 작업: " +
      state.cats.map(c=>`<span class="cat-tag">${CATS[c.key].label}</span>`).join("");
    const w = state.selected, idx = state.ranking.indexOf(w);
    const medals = ["🥇 1위 추천","🥈 2위","🥉 3위","4위","5위"];
    document.getElementById("winner").innerHTML =
      `<div class="medal">${medals[idx]||""} · 점수 ${w.score}</div>
       <div class="name">${w.name}</div>
       <div class="why">${reasonFor(w, state.cats)}</div>
       <div class="tip">${TIPS[w.vendor]}</div>`;
    const max = state.ranking[0].score;
    document.getElementById("ranks").innerHTML = state.ranking.slice(0,5).map((m,i)=>
      `<div class="rank-row ${m===w?'sel':''}" onclick="selectModel(${i})">
         <span class="r">${i+1}위</span><span class="n">${m.name}</span>
         <span class="bar"><i style="width:${Math.max(10,(m.score-60)/(max-60)*100)}%"></i></span>
         <span class="s">${m.score}</span></div>`).join("");
  }

  function selectModel(i){
    state.selected = state.ranking[i];
    renderRanking();
    buildPrompt();
  }

  /* ===================== 6. 프롬프트 생성 ===================== */
  function v(id){ return document.getElementById(id).value; }
  function c(id){ return document.getElementById(id).checked; }

  /* 모델 벤더별 프롬프트 최적화 지침 */
  const VENDOR_GUIDE = {
    claude: "작업 원칙: 각 XML 태그의 지시를 모두 따르되, 특히 제약 조건(constraints)과 성공 기준(success_criteria) 태그를 우선 적용하세요. 첨부된 긴 문서는 태그·섹션 단위로 나눠 읽은 뒤 답하세요.",
    gpt: "작업 원칙: 출력 규격을 먼저 확인하고 그 순서 그대로 작성하세요. 서론 없이 결론과 근거를 명시적으로 쓰고, 추론이 필요한 부분은 핵심 근거 단계만 짧게 남기세요.",
    gemini: "작업 원칙: 첨부된 긴 문서·표·이미지는 먼저 섹션·표 단위로 구조화해 읽고, 모든 핵심 주장에 인용 근거를 붙여 답하세요."
  };

  function buildPrompt(){
    const text = v("task").trim();
    const main = CATS[state.cats[0].key];
    const subs = state.cats.slice(1).map(x=>CATS[x.key]);
    const styleOpt = v("optStyle");
    const vendor = state.selected ? state.selected.vendor : "gpt";
    const xml = styleOpt==="xml" || (styleOpt==="auto" && vendor==="claude");
    const gptFirst = !xml && styleOpt==="auto" && vendor==="gpt";

    let reqs = [...main.req];
    subs.forEach(s=>reqs.push(...s.req.slice(0,2)));
    reqs = [...new Set(reqs)];

    /* 역할 + 판단 기준·품질 관점 */
    const role = `당신은 ${main.role}입니다.` +
      (subs.length ? ` ${subs.map(s=>s.label).join(", ")} 분야에도 능숙합니다.` : "") +
      `\n판단 기준·품질 관점: ${main.criteria}.` +
      (subs.length ? ` ${subs.map(s=>s.criteria).join("; ")}.` : "") +
      `\n${VENDOR_GUIDE[vendor] || ""}`;

    /* 성공 기준 — 누락 금지·근거/출처·사실/추정·추측 금지·카테고리 기준·실행 가능성 */
    const success = [
      "누락 금지: 요청한 항목·질문·관점을 모두 다루고 각각에 빠짐없이 답한다.",
      "근거·출처 표기: 모든 주장·수치·날짜·조항·인용에 출처(원문 위치·조항 번호·URL·계산 과정)를 붙인다.",
      "사실/추정 구분: 확인된 사실(Fact)과 추정·가정(Inference)을 구분해 표시하고, 추정은 '(추정)' 또는 '(가정)'으로 표기한다.",
      "추측 금지: 근거 없는 수치·인용·조항을 만들어내지 않으며, 확인할 수 없으면 '확인 필요'로 표시한다.",
      `품질 기준: ${main.criteria}.`,
      "실행 가능성: 결과물을 수정 없이 바로 복사·실행·검토·제출할 수 있는 수준으로 작성한다."
    ];
    if(subs.length) success.push(`보조 관점: ${subs.map(s=>s.label).join(", ")} 관점의 요구사항도 함께 충족한다.`);

    /* 배경 — 제외 범위/피해야 할 점 보강 */
    const avoidSel = v("optAvoid");
    const context = [
      "- 작업 목적/배경: 【작업 목적 · 배경】",
      `- 대상 독자: ${v("optAudience") || "【결과물을 볼 사람】"}`,
      "- 참고 자료: 【첨부 파일 또는 참고할 내용】",
      `- 제외 범위/피해야 할 점: ${avoidSel || "【제외할 범위 또는 피해야 할 점 (예: 추측성 전망, 범위 밖 주제)】"}`,
      `- 특히 피할 것: ${main.avoid}`
    ];
    if(vendor==="gemini"){
      context.push("- 긴 자료 처리: 첨부된 문서·표·이미지는 섹션·표 단위로 먼저 구조화해 읽고, 핵심 주장마다 (출처: 문서명·페이지/문단) 형식으로 인용 위치를 표시한다.");
    }

    /* 제약 — 사실/추정 구분, 근거 없는 생성 금지, 모순 우선 점검 */
    const constraints = [
      `- 말투: ${v("optTone") || "【원하는 말투 (예: 격식 있고 전문적인)】"}`,
      `- 분량: ${v("optLength") || "【원하는 분량 (예: A4 1~2장)】"}`,
      `- 응답 언어: ${v("optLang")}`,
      "- 사실(Fact)과 추정(Inference)을 구분해 표시할 것. 확인된 사실과 추정·가정을 섞어 단정하지 말 것.",
      "- 근거 없는 수치·날짜·조항·인용을 생성하지 말 것. 출처를 제시할 수 없으면 '확인 필요'로 표시할 것.",
      "- 자료·출처·요구사항 사이에 모순이 있으면 임의로 한쪽을 고르지 말고, 모순되는 지점과 각 출처를 먼저 짚어 알려 줄 것.",
      "- 필요한 가정은 '(가정)'으로 명시하고, 가정이 결론에 미치는 영향을 밝힐 것."
    ];
    if(c("chkNoGuess")) constraints.push("- 확실하지 않은 내용은 추측하지 말고 '확인 필요'라고 표시할 것.");
    if(vendor==="gemini") constraints.push("- 핵심 주장마다 인용 근거를 (출처: 문서명·페이지/문단) 형식으로 붙일 것.");

    /* 출력 형식 — BLUF → 구조화 본론 → (반론·예외·리스크) → 한계·가정 → 다음 액션 */
    const output = [
      `- 전체 형식: ${v("optFormat") || "제목과 소제목이 있는 구조화된 형식 (표·체크리스트 활용)"}`
    ];
    let oi = 1;
    output.push(`${oi++}. BLUF — 맨 앞에 핵심 결론을 3줄 이내로 요약 (결론 → 핵심 근거 → 요청/다음 단계)`);
    output.push(`${oi++}. 구조화 본론 — 표·체크리스트·불릿 중심으로 정리하고, 각 항목에 근거(출처·원문 위치)를 표시`);
    if(c("chkEdge")) output.push(`${oi++}. 반론·예외·리스크 점검 — 반대 논거, 예외 상황, 실패 시나리오와 각각의 대응·완화책 (최소 3개)`);
    output.push(`${oi++}. 한계·가정·추가 확인 필요 사항 — 데이터 공백, 적용 범위, 불확실성, 확인 필요 항목`);
    output.push(`${oi++}. 다음 액션 — 담당·기한·우선순위가 붙은 실행 항목`);

    /* 예시(Few-shot) 슬롯 */
    const examples = c("chkFewShot") ? [
      "아래 예시는 원하는 출력의 형식·수준·논조를 보여 주는 기준입니다. 예시 내용을 그대로 복사하지 말고 새 내용으로 대체하세요.",
      "- 좋은 출력 예시 1: 【좋은 출력 예시 1】",
      "- 좋은 출력 예시 2 (선택): 【좋은 출력 예시 2 (선택)】",
      "- 피해야 할 출력 예시: 【피해야 할 출력 예시와 이유 (선택)】"
    ] : [];

    /* 진행 방식 — 기존 체크박스 + 반론·예외/리스크 점검 + Few-shot */
    const process = [];
    if(c("chkAsk")) process.push("작업 전에 꼭 필요한 정보가 부족하면 추측으로 채우지 말고, 먼저 핵심 확인 질문을 3개 이내로 해 주세요. (답이 없으면 합리적 가정을 '(가정)'으로 명시하고 진행)");
    if(c("chkStep")) process.push("요구사항을 하나씩 분석하며 단계적으로 생각한 뒤, 최종 결과는 정해진 출력 형식에 맞춰 간결하게 제시해 주세요.");
    if(c("chkNoGuess")) process.push("확실하지 않은 내용은 추측하지 말고 '확인 필요'라고 표시해 주세요.");
    if(c("chkEdge")) process.push("스스로 반론을 제기하세요: 결론의 약점·반대 논거·예외 상황·실패 시나리오를 최소 3개 찾아 각각의 대응·완화책과 '결론이 바뀔 조건'을 함께 제시하세요.");
    if(c("chkFewShot")) process.push("제공된 예시(Few-shot)의 형식·수준·논조를 기준으로 삼되, 예시 문장을 그대로 복사하지 말고 새 내용으로 작성하세요.");
    if(c("chkVerify")) process.push("답변을 마치기 전에 성공 기준(success_criteria)을 체크리스트로 삼아 누락·근거 없는 주장·형식 오류를 스스로 검토하고 보완해 주세요.");

    const numbered = arr => arr.map((r,i)=>`${i+1}. ${r}`).join("\n");
    const bullets  = arr => arr.join("\n");
    let p = "";

    if(xml){
      p += `<role>\n${role}\n</role>\n\n<task>\n${text}\n</task>\n\n<success_criteria>\n${numbered(success)}\n</success_criteria>\n\n`;
      p += `<context>\n${bullets(context)}\n</context>\n\n<requirements>\n${numbered(reqs)}\n</requirements>\n\n`;
      p += `<constraints>\n${bullets(constraints)}\n</constraints>\n\n`;
      if(examples.length) p += `<examples>\n${bullets(examples)}\n</examples>\n\n`;
      p += `<output_format>\n${bullets(output)}\n</output_format>`;
      if(process.length) p += `\n\n<instructions>\n${numbered(process)}\n</instructions>`;
    }else if(gptFirst){
      p += `# 역할\n${role}\n\n# 출력 규격 (반드시 이 순서와 형식을 지킬 것)\n${bullets(output)}\n\n# 작업\n${text}\n\n`;
      p += `# 성공 기준\n${numbered(success)}\n\n# 배경 정보\n${bullets(context)}\n\n# 요구사항\n${numbered(reqs)}\n\n`;
      p += `# 제약 조건\n${bullets(constraints)}`;
      if(examples.length) p += `\n\n# 예시 (Few-shot)\n${bullets(examples)}`;
      if(process.length) p += `\n\n# 진행 방식\n${numbered(process)}`;
    }else{
      const ctxHeading = vendor==="gemini" ? "# 맥락 (긴 자료 포함)" : "# 배경 정보";
      p += `# 역할\n${role}\n\n# 작업\n${text}\n\n# 성공 기준\n${numbered(success)}\n\n`;
      p += `${ctxHeading}\n${bullets(context)}\n\n# 요구사항\n${numbered(reqs)}\n\n# 제약 조건\n${bullets(constraints)}`;
      if(examples.length) p += `\n\n# 예시 (Few-shot)\n${bullets(examples)}`;
      p += `\n\n# 출력 형식\n${bullets(output)}`;
      if(process.length) p += `\n\n# 진행 방식\n${numbered(process)}`;
    }
    state.tpl = p;
    state.blanks = {};
    renderBlanks();
    renderPrompt();
  }

  /* ===================== 7. 빈칸 처리 ===================== */
  function findBlanks(t){ return [...new Set((t.match(/【[^】]+】/g)||[]))]; }

  function renderBlanks(){
    const list = findBlanks(state.tpl);
    const box = document.getElementById("blankBox");
    if(!list.length){ box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    document.getElementById("blankList").innerHTML = list.map((b,i)=>{
      const label = b.slice(1,-1).split(" (")[0];
      const ph = (b.match(/\(([^)]+)\)/)||[])[1] || "";
      return `<div class="blank-item"><label>${label}</label>
        <input data-key="${encodeURIComponent(b)}" placeholder="${ph}" value="${(state.blanks[b]||"").replace(/"/g,"&quot;")}" oninput="onBlank(this)"></div>`;
    }).join("");
  }

  function onBlank(el){
    state.blanks[decodeURIComponent(el.dataset.key)] = el.value;
    renderPrompt();
  }

  function renderPrompt(){
    let t = state.tpl;
    for(const [k,val] of Object.entries(state.blanks)){
      if(val.trim()) t = t.split(k).join(val.trim());
    }
    document.getElementById("prompt").value = t;
  }

  /* 프롬프트를 직접 고치면: 현재 내용을 새 기준으로 삼고, 남은 빈칸만 다시 표시 */
  document.getElementById("prompt").addEventListener("input", e=>{
    state.tpl = e.target.value;
    state.blanks = {};
    renderBlanks();
  });

  /* 옵션을 바꾸면 프롬프트 다시 생성 (빈칸 값은 유지) */
  document.querySelectorAll("#step3 details select, #step3 details input").forEach(el=>{
    el.addEventListener("change", ()=>{
      if(!state.selected) return;
      const keep = {...state.blanks};
      buildPrompt();
      const now = findBlanks(state.tpl);
      for(const k in keep) if(now.includes(k)) state.blanks[k] = keep[k];
      renderBlanks(); renderPrompt();
    });
  });

  /* ===================== 8. 복사 · 저장 · 초기화 ===================== */
  function copyPrompt(){
    const t = document.getElementById("prompt").value;
    const done = ()=>toast("📋 복사했어요! ksbgpt에 붙여넣으세요");
    if(navigator.clipboard && window.isSecureContext){
      navigator.clipboard.writeText(t).then(done).catch(fallback);
    }else fallback();
    function fallback(){
      const ta = document.getElementById("prompt"); ta.select();
      document.execCommand("copy"); window.getSelection().removeAllRanges(); done();
    }
  }

  function savePrompt(){
    const t = document.getElementById("prompt").value;
    const head = state.selected ? `[추천 모델] ${state.selected.name}\n\n` : "";
    const blob = new Blob([head + t], {type:"text/plain;charset=utf-8"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ksbgpt_프롬프트_${new Date().toISOString().slice(0,10)}.txt`;
    a.click(); URL.revokeObjectURL(a.href);
    toast("💾 저장했어요");
  }

  /* ---------- 프롬프트 북으로 저장 ---------- */
  /* 프롬프트 북의 카테고리(기본 5종)로 옮겨 붙이는 표 */
  const BOOK_CAT = {
    email:"비즈니스 메일", legal:"문서·계약 검토",
    report:"요약·보고", summary:"요약·보고",
    research:"리서치·분석", data:"리서치·분석", strategy:"리서치·분석", math:"리서치·분석", multimodal:"리서치·분석",
    coding:"엑셀·자동화"
  };

  function bookCategoryFor(cats){
    if(cats && cats.length){
      for(const cat of cats){ if(BOOK_CAT[cat.key]) return BOOK_CAT[cat.key]; }
    }
    return "기타";
  }

  /* 【빈칸】 을 프롬프트 북의 변수 표기 [빈칸] 으로 바꾼다 */
  function toBookVars(t){
    return String(t||"").replace(/【([^【】\n]{1,40})】/g, "[$1]");
  }

  function saveToBook(){
    const text = document.getElementById("prompt").value.trim();
    if(!text){ toast("먼저 프롬프트를 만들어 주세요"); return; }
    if(!window.PB || typeof PB.openFromGenerator !== "function"){
      toast("프롬프트 북을 아직 불러오는 중이에요 · 잠시 후 다시 눌러 주세요", 2600); return;
    }
    const task = document.getElementById("task").value.trim().replace(/\s+/g," ");
    const labels = state.cats.map(x=>CATS[x.key].label);
    const model = state.selected ? `${state.selected.name} (${state.selected.score})` : "";
    const memo = [];
    if(model) memo.push("추천 모델: " + model);
    if(labels.length) memo.push("작업 유형: " + labels.join(" · "));
    const tags = labels.slice();
    if(state.selected) tags.push(state.selected.name);
    PB.openFromGenerator({
      title: (task || "ksbgpt 프롬프트").slice(0,80),
      category: bookCategoryFor(state.cats),
      description: memo.join(" · ").slice(0,120),
      tags: tags.slice(0,8),
      content: toBookVars(text)
    });
  }

  function resetAll(){
    const hasWork = v("task").trim() || state.selected;
    if(hasWork && !confirm("입력한 내용과 결과를 모두 지우고 처음부터 시작할까요?")) return;
    document.getElementById("task").value = "";
    document.getElementById("prompt").value = "";
    document.querySelectorAll("#step3 details select").forEach(s=>s.selectedIndex = 0);
    document.querySelectorAll("#step3 details input[type=checkbox]").forEach(cb=>cb.checked = cb.defaultChecked);
    const d = document.querySelector("#step3 details");
    if(d) d.open = false;
    state = {cats:[], ranking:[], selected:null, tpl:"", blanks:{}};
    document.getElementById("step2").classList.add("hidden");
    document.getElementById("step3").classList.add("hidden");
    window.scrollTo({top:0, behavior:"smooth"});
    setTimeout(()=>document.getElementById("task").focus(), 300);
    toast("🔄 초기화했어요");
  }

  function toast(msg, ms){
    if(window.PB && typeof PB.toast === "function") return PB.toast(msg, ms);
    const t = document.getElementById("toast");
    if(!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(()=>t.classList.remove("show"), ms || 1800);
  }

  /* ===================== 9. 시작 ===================== */
  const exBox = document.getElementById("examples");
  EXAMPLES.forEach(e=>{
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ex-chip"; b.textContent = e;
    b.onclick = ()=>{ document.getElementById("task").value = e; run(); };
    exBox.appendChild(b);
  });
  document.getElementById("task").addEventListener("keydown", e=>{
    if(e.ctrlKey && e.key==="Enter") run();
  });

  /* 인라인 onclick 에서 부를 수 있게 전역으로 내보낸다 */
  window.run = run;
  window.selectModel = selectModel;
  window.onBlank = onBlank;
  window.copyPrompt = copyPrompt;
  window.savePrompt = savePrompt;
  window.saveToBook = saveToBook;
  window.resetAll = resetAll;

  /* 진단용 */
  window.__nav = { state: function(){ return state; }, saveToBook: saveToBook };
})();
