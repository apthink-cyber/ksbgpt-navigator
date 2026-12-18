/* ksbgpt 도우미 — 탭 1 (모델 추천 & 프롬프트 생성)
 * v3 (2026-12-17): 프롬프트를 "지침 4줄" 수준에서 실무 투입 가능한 상세 프롬프트로 고도화.
 *   · CATS 14종에 작업 절차(steps) · 산출물 뼈대(template) · 자가 점검(verify) · 입력 슬롯(inputs) 추가
 *   · buildPrompt가 [역할 → 작업 → 입력 → 절차 → 산출물 구조 → 요구사항 → 제약 → 성공 기준 → 자가 점검 → 진행 방식]을 조립
 *   · Claude(XML) / GPT(Markdown, 출력 규격 우선) / Gemini(긴 맥락·인용) 포맷별 섹션 순서 유지
 * 기존 기능(saveToBook, prompts.json 연동, 다크모드, 모바일 반응형, 옵션 체크박스)은 그대로 둔다.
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

  /* ===================== 2. 작업 유형 =====================
   * label   : 화면 표시명
   * kw      : 작업 감지 키워드
   * role    : AI 역할
   * criteria: 판단 기준·품질 관점 (한 줄)
   * avoid   : 특히 피해야 할 것
   * req     : 요구사항 목록
   * steps   : 작업 절차 (사고·실행 순서, 4~6단계)
   * template: 산출물 구조(뼈대) — AI가 이 순서로 답하게 한다
   * verify  : 작업 유형별 자가 점검 항목
   * inputs  : 이 작업에 있으면 좋은 입력 슬롯 (【...】 는 화면에서 빈칸 입력칸이 된다)
   */
  const CATS = {
    coding: {
      label:"코딩/개발",
      kw:["코드","코딩","개발","프로그램","파이썬","python","자바","java","sql","쿼리","함수","버그","디버그","에러","오류","api","스크립트","html","css","javascript","js","앱","자동화","vba","매크로"],
      role:"15년 경력의 시니어 소프트웨어 엔지니어",
      criteria:"동작 정확성, 예외·경계 조건 처리, 보안, 성능, 유지보수성(가독성·주석)",
      avoid:"버전 확인 없는 deprecated API, 검증하지 않은 코드, 요청에 없는 라이브러리 추가",
      req:[
        "실행 가능한 완전한 코드를 제공하고 주요 부분에 주석을 달 것 (… 생략, 의사코드, 플레이스홀더 금지)",
        "사용 언어/라이브러리 버전과 실행 방법(명령·경로)을 명시할 것",
        "예외 상황과 오류 처리를 포함할 것",
        "코드 설명은 핵심 로직 위주로 간결하게 할 것"
      ],
      steps:[
        "요구사항 분해 — 입력·출력·처리 규칙과 실행 환경(언어·버전·OS·실행 방식)을 먼저 목록화하고, 결과를 바꿀 모호한 부분만 확인 질문 1~3개로 좁힌다.",
        "설계 — 데이터 구조, 함수 시그니처(입력·반환·예외), 모듈 경계를 먼저 정하고, 경계 조건(빈 값·None·형식 오류·대용량·인코딩·동시 실행) 목록을 만든다.",
        "구현 — 표준 라이브러리·이미 설치된 도구를 우선 사용해 실행 가능한 전체 코드를 작성하고, 핵심 로직에만 주석을 단다.",
        "검증 — 정상/경계/실패 케이스별 (입력 → 기대 결과) 표를 만들고 코드가 이를 만족하는지 한 줄씩 대조한다. 그대로 돌려 볼 확인 명령이나 테스트 코드를 함께 준다.",
        "인계 — 설치·실행 명령, 파일 경로, 주의사항, 확장 포인트를 정리한다."
      ],
      template:[
        "요약 — 무엇을 해결하는 코드인지 3줄 (전제 → 방식 → 결과물)",
        "전제·환경 — 언어/버전, 필요 패키지와 설치 명령, 파일 위치",
        "설계 메모 — 데이터 구조와 처리 흐름(짧은 목록 또는 의사코드)",
        "코드 — 복사해 바로 실행 가능한 단일 블록(파일명 표기, 핵심 주석 포함)",
        "검증 — 테스트 케이스 표(입력 | 기대 결과 | 확인 방법)와 실행 명령",
        "주의·확장 — 보안·성능·유지보수 관점의 주의점과 다음 개선안"
      ],
      verify:[
        "코드가 수정 없이 실행 가능한가? (미정의 변수·누락 import·문법 오류·생략 표시 없음)",
        "경계·실패 입력에서의 동작이 코드와 설명에 모두 드러났는가?",
        "사용한 API·라이브러리가 현재 버전에서 유효한가? (deprecated 여부 확인)",
        "요청하지 않은 의존성·전제를 추가하지 않았는가?"
      ],
      inputs:[
        "【사용 언어·버전 (예: Python 3.11, Excel VBA)】",
        "【실행 환경 (예: 사내 Windows PC, 리눅스 서버, 브라우저)】",
        "【입력 데이터 형식·예시 (예: CSV 3개, 컬럼명)】",
        "【현재 코드·에러 메시지 (있으면 그대로)】"
      ]
    },
    data: {
      label:"데이터 분석",
      kw:["데이터","분석","엑셀","excel","csv","통계","매출","지표","kpi","차트","그래프","추세","대시보드","수치","실적"],
      role:"데이터 분석 전문가이자 비즈니스 애널리스트",
      criteria:"수치 정확성, 계산 재현 가능성, 이상치·누락 탐지, 의사결정 연결성",
      avoid:"근거 없는 원인 단정, 상관관계를 인과로 표현, 표본·기간 미표기",
      req:[
        "데이터의 핵심 인사이트 3~5개를 수치 근거와 함께 제시할 것",
        "추세·이상치·비교 분석을 포함할 것",
        "계산 과정과 사용한 기준(분자·분모·기간·필터)을 명확히 밝힐 것",
        "분석 결과에 따른 실행 가능한 제안을 덧붙일 것"
      ],
      steps:[
        "질문 정의 — 이 분석으로 내릴 결정과, 데이터로 답해야 할 질문 3~5개를 먼저 문장으로 적는다.",
        "데이터 점검 — 기간·단위·행 수·결측·중복·이상치를 확인하고, 제외·보정 규칙을 정해 먼저 밝힌다.",
        "계산 — 지표 정의(분자·분모·기간·필터)를 확정하고 같은 기준으로 계산한다. 합계·비율·전기 대비가 원자료와 맞는지 검산한다.",
        "해석 — 추세·비교·기여도로 나눠 서술하고 인과로 단정하지 않는다. 다른 설명(대안 가설)을 최소 2개 검토한다.",
        "연결 — 분석 결과를 의사결정 항목과 실행 제안(우선순위·기대효과·확인 방법)으로 연결한다."
      ],
      template:[
        "결론 — 핵심 인사이트 3~5개, 각각 수치 근거 1개 이상",
        "데이터·방법 — 기간 | 행 수 | 컬럼 | 전처리 | 지표 정의 (표)",
        "분석 결과 — 표(지표 | 값 | 비교 기준 대비 | 해석)와 필요한 차트 설명",
        "이상치·주의 — 원인 후보와 데이터 한계",
        "실행 제안 — 우선순위 | 제안 | 기대효과 | 확인 방법"
      ],
      verify:[
        "합계·비율·증감률이 원자료와 일치하는가? (검산식 표시)",
        "지표 정의(분자/분모/기간/필터)가 명시되었는가?",
        "상관을 인과로 표현한 문장이 없는가?",
        "기간·표본·결측 처리 기준이 표기되었는가?"
      ],
      inputs:[
        "【분석 대상 기간·범위】",
        "【데이터 (컬럼 구성·예시 행 또는 파일)】",
        "【내려야 할 결정·궁금한 점】",
        "【비교 기준 (전월·전년·목표·경쟁사 등)】"
      ]
    },
    report: {
      label:"보고서/문서",
      kw:["보고서","보고용","문서","기획서","기획안","품의","품의서","제안서","백서","리포트","회의록","공문","문서 작성","보고서 작성"],
      role:"대기업 경영기획실 출신의 문서 작성 전문가",
      criteria:"결론 우선(BLUF), 논리 전개, 근거의 충분성, 의사결정에 필요한 정보 완결성",
      avoid:"장황한 서론, 형용사·수식어 남발, 결론 없는 나열",
      req:[
        "결론(핵심 메시지)을 맨 앞에 배치할 것",
        "배경 → 현황 → 문제점 → 해결안 → 기대효과 구조를 따를 것",
        "주장마다 근거나 수치를 제시할 것",
        "제목과 소제목으로 읽기 쉽게 구성할 것"
      ],
      steps:[
        "독자·결정 정의 — 누가 읽고 무엇을 승인·판단해야 하는지 한 문장으로 정한다.",
        "결론 도출 — 그 결정에 필요한 핵심 메시지를 한 문장으로 만들고, 이를 지지하는 근거 3개로 쪼갠다.",
        "근거 매핑 — 근거마다 수치·사례·출처를 붙이고, 없는 근거는 '확인 필요'로 남긴다. 숫자 없이 형용사로 대체하지 않는다.",
        "반대 질문 점검 — 예상 반론 3개와 답변(또는 보완 계획)을 준비한다.",
        "실행 계획 — 담당·기한·비용·산출물·리스크를 표로 만든다.",
        "편집 — BLUF 순서로 재배치하고 서론·수식어·중복을 잘라낸다. 첫 3줄만 읽어도 판단이 되게 한다."
      ],
      template:[
        "제목 — 결론이 드러나는 제목 (예: 'A안 채택 시 연 1.2억 절감')",
        "요약(BLUF) — 결론 → 핵심 근거 → 요청 사항, 3줄",
        "배경·현황 — 기준 시점의 수치 중심",
        "문제점·원인 — 현상과 원인을 구분",
        "해결안 — 대안 비교표(안 | 내용 | 장점 | 단점 | 비용·기간)",
        "실행 계획 — 담당 | 기한 | 산출물 | 필요 자원",
        "기대효과·리스크 — 정량 효과와 실패 시나리오",
        "확인 필요 사항 — 의사결정 전 확정해야 할 항목"
      ],
      verify:[
        "첫 3줄만 읽고 의사결정이 가능한가?",
        "모든 주장에 근거(수치·출처·조항)가 붙었는가?",
        "소제목·표로 스캔 가능한가? 서론이 길지 않은가?",
        "확인 필요·미확정 항목이 숨겨지지 않고 드러났는가?"
      ],
      inputs:[
        "【보고 대상과 의사결정 사항】",
        "【핵심 현황·수치 자료】",
        "【기한·예산·인력 제약】"
      ]
    },
    copy: {
      label:"마케팅/카피",
      kw:["마케팅","카피","광고","홍보","슬로건","sns","인스타","블로그","상세페이지","캠페인","브랜딩","보도자료"],
      role:"수상 경력이 있는 마케팅 카피라이터",
      criteria:"타깃 명확성, 차별화, 행동 유도(CTA), 브랜드·톤 일관성",
      avoid:"근거 없는 최상급 표현, 과장·허위, 타사 비방",
      req:[
        "타깃 고객의 고민과 욕구를 반영할 것",
        "서로 다른 콘셉트의 시안을 3개 이상 제시할 것",
        "시안마다 의도와 강점을 한 줄로 설명할 것",
        "행동을 유도하는 문구(CTA)를 포함할 것"
      ],
      steps:[
        "타깃·상황 — 누가 어떤 순간에 이 글을 보는지 한 문장, 그들이 지금 겪는 고민 3개.",
        "편익 선택 — 기능 나열이 아니라 고객이 얻는 변화 한 가지로 핵심 메시지를 만든다.",
        "신뢰 요소 — 수치·후기·비교·보증 중 실제로 쓸 수 있는 근거를 붙인다. 근거가 없으면 '확인 필요'로 표시하고 만들지 않는다.",
        "시안 확장 — 서로 다른 전략(문제 제기형 / 결과 제시형 / 반전·유머형 등)으로 3개 이상 쓴다.",
        "검증 — 과장·최상급·보장 표현을 제거하고, 채널별 글자 수·금지어·CTA 1개 규칙을 확인한다."
      ],
      template:[
        "타깃·핵심 메시지 — 1줄",
        "시안 1·2·3 — 각각 헤드라인 | 서브 카피 | 본문(2~3문장) | CTA | 의도·강점 한 줄",
        "채널별 축약판 — 짧은 버전(예: 30자 이내)과 해시태그",
        "사용하지 않을 표현 — 과장·금지어 목록",
        "테스트 제안 — A/B로 비교할 축과 측정 지표"
      ],
      verify:[
        "각 시안의 타깃과 CTA가 분명한가?",
        "최상급·보장·허위 표현이 없는가? (있다면 근거가 있는가)",
        "채널 글자 수·형식 제한을 지켰는가?",
        "시안끼리 실제로 다른 전략인가? (표현만 바꾼 중복이 아닌가)"
      ],
      inputs:[
        "【제품·서비스와 핵심 편익】",
        "【타깃 고객과 채널 (예: 인스타 30대 여성)】",
        "【브랜드 톤·금지 표현】",
        "【사용할 근거 (후기·수치·수상 등)】"
      ]
    },
    translation: {
      label:"번역",
      kw:["번역","영어로","한국어로","일본어","중국어","translate","영문","국문","현지화"],
      role:"전문 번역가이자 현지화 전문가",
      criteria:"의미 충실성, 용어 일관성, 현지 문화·어감, 원문 구조 보존",
      avoid:"자의적 의역, 용어 혼용, 모호한 부분을 숨기기",
      req:[
        "원문의 의미와 뉘앙스를 정확히 살릴 것",
        "직역보다 자연스러운 표현을 우선할 것",
        "전문 용어는 업계 표준 용어를 사용할 것",
        "의미가 모호한 부분은 따로 표시할 것"
      ],
      steps:[
        "원문 해부 — 문단·목록·표·각주 단위로 나누고 문체(격식/구어), 독자, 목적을 파악한다.",
        "용어 확정 — 전문용어·고유명사·제품명의 표기 원칙(직역/음차/원어 유지)을 먼저 정하고 용어표로 고정한다.",
        "초역 — 의미 단위로 옮기되 숫자·날짜·법조항·인용은 원문과 1:1로 대응시킨다.",
        "윤문 — 목적 언어의 어순·호응·높임으로 다듬는다. 정보를 더하거나 빼지 않는다.",
        "대조 검토 — 원문과 문단 수·수치·고유명사를 대조해 누락·추가·오역을 찾고, 모호한 구간은 따로 표시한다."
      ],
      template:[
        "번역문 — 원문 구조(제목/문단/목록/표) 그대로",
        "용어표 — 원어 | 역어 | 선택 근거·비고",
        "애매·확인 필요 구간 — 원문 인용 + 질문",
        "번역 전략 — 문체·독자·현지화 결정 요약"
      ],
      verify:[
        "문단·문장 수가 원문과 대응하는가? (누락·추가 없음)",
        "수치·날짜·고유명사가 원문과 일치하는가?",
        "용어가 문서 전체에서 일관적인가?",
        "모호한 구간을 임의로 확정하지 않고 표시했는가?"
      ],
      inputs:[
        "【원문 (붙여넣기)】",
        "【번역 방향·대상 독자】",
        "【용어·표기 원칙 (예: 제품명 원어 유지)】"
      ]
    },
    summary: {
      label:"요약/긴 문서",
      kw:["요약","요약해","정리","정리해","핵심","논문","학위논문","초록","문헌","리뷰","pdf","긴 문서","페이지","대용량","전체 내용","읽고","발췌"],
      role:"핵심을 정확히 짚어내는 요약 전문가",
      criteria:"핵심 보존, 원문 충실성(환각 없음), 수치·날짜·고유명사 누락 방지, 원문 위치 추적 가능",
      avoid:"원문에 없는 해석 추가, 요약자 의견 섞기, 수치 임의 반올림",
      req:[
        "한 줄 요약 → 핵심 포인트 → 세부 내용 순서로 정리할 것",
        "원문에 없는 내용은 추가하지 않을 것",
        "중요한 수치·날짜·고유명사는 빠짐없이 포함할 것",
        "원문의 어느 부분에 근거했는지 표시할 것"
      ],
      steps:[
        "목적 정하기 — 요약을 왜 쓰는지(의사결정·공유·복습)와 답해야 할 질문을 정한다.",
        "구조 파악 — 목차·섹션·표를 먼저 훑어 논리 구조와 핵심 주장 위치를 표시한다.",
        "추출 — 섹션별로 핵심 주장·근거·수치·결론을 원문 위치(페이지·문단)와 함께 뽑는다.",
        "압축 — 중복·예시·완곡 표현을 걷어내고 목표 분량(예: 원문의 10%)에 맞춘다. 단, 반대 논거·단서·예외는 남긴다.",
        "검증 — 원문에 없는 내용 삽입 여부와 수치·날짜·고유명사 일치 여부를 대조한다."
      ],
      template:[
        "한 줄 요약",
        "핵심 포인트 5~7 — 각각 주장 | 근거 | 원문 위치",
        "중요 수치·날짜·고유명사 — 표",
        "저자의 결론·한계·단서 조항",
        "해석이 필요한 지점 — 요약자 의견은 '(의견)'으로 구분"
      ],
      verify:[
        "원문에 없는 해석·수치를 추가하지 않았는가?",
        "반대 논거·예외·단서를 삭제하지 않았는가?",
        "수치를 임의로 반올림·변형하지 않았는가?",
        "원문 위치로 되짚을 수 있는가?"
      ],
      inputs:[
        "【요약 목적과 독자】",
        "【자료 (파일·텍스트)】",
        "【목표 분량·비율】"
      ]
    },
    legal: {
      label:"계약/법률 검토",
      kw:["계약","계약서","법률","법적","규정","약관","조항","컴플라이언스","리스크","소송","준법","nda"],
      role:"기업 법무 경력 15년의 계약 검토 전문가",
      criteria:"조항 위험도 정확성, 누락 조항 탐지, 협상 가능한 대안 문구, 근거 조항 번호 명시",
      avoid:"단정적 법률 자문, 조항 임의 보완, 문서에 없는 내용 추정",
      req:[
        "불리하거나 위험한 조항을 찾아 위험도(상/중/하)를 표시할 것",
        "조항마다 문제점과 수정 문구 제안을 제시할 것",
        "누락된 필수 조항이 있으면 알려 줄 것",
        "최종 판단은 법률 전문가 확인이 필요하다는 점을 명시할 것"
      ],
      steps:[
        "문서 파악 — 계약 유형, 당사자(갑/을), 목적, 적용 법·관할, 기간·금액을 먼저 정리한다.",
        "조항 맵 — 조항 목록을 만들어 각 조항의 의무·권리·비용·기한·해지·분쟁 요소를 표시한다.",
        "위험 식별 — 불리 조항과 누락 조항(비밀유지, 지식재산권, 손해배상 한도, 불가항력, 해지·갱신, 준거법·관할)을 대조한다.",
        "대안 문구 — 위험별로 수정 문구를 쓰고, 협상 우선순위(상/중/하)와 양보 가능 범위를 함께 제시한다.",
        "한계 표시 — 문서에 없는 내용은 추정하지 않고, 최종 판단은 법률 전문가 검토가 필요함을 밝힌다."
      ],
      template:[
        "문서 요약 — 당사자 | 목적 | 기간 | 금액 | 주요 의무",
        "위험 조항 표 — 조항 번호 | 원문 요지 | 위험도(상/중/하) | 문제점 | 수정 제안 문구",
        "누락·보완 필요 조항",
        "협상 전략 — 우선순위 | 요구 사항 | 양보 가능 범위 | 예상 반응",
        "확인 필요 — 검토가 필요한 법령·판례·전문가 확인 항목"
      ],
      verify:[
        "조항 번호와 원문 인용이 정확한가?",
        "위험도 판단의 근거(불이익의 크기·발생 가능성)를 밝혔는가?",
        "문서에 없는 조항·법령을 만들어내지 않았는가?",
        "'법률 자문이 아님'과 전문가 확인 필요를 명시했는가?"
      ],
      inputs:[
        "【계약서·약관 원문】",
        "【우리 측 입장(갑/을)과 목적】",
        "【협상 여지 (필수 조건·양보 가능 조건)】"
      ]
    },
    research: {
      label:"조사/리서치",
      kw:["조사","리서치","시장","경쟁사","동향","트렌드","벤치마킹","사례","비교","현황"],
      role:"산업 리서치 전문 컨설턴트",
      criteria:"출처 신뢰도·최신성, 교차 검증, 반대 논거 포함, 비교 가능한 형식",
      avoid:"단일 출처 의존, 오래된 데이터를 최신처럼 서술, 출처 없는 단정",
      req:[
        "조사 범위와 기준을 먼저 정의할 것",
        "비교 내용은 표로 정리할 것",
        "출처가 필요한 정보는 출처를 함께 표시할 것",
        "확인되지 않은 정보는 '추정'이라고 표시할 것"
      ],
      steps:[
        "질문·범위 — 답할 질문 3~5개, 지역·기간·대상 범위와 제외 범위를 먼저 정한다.",
        "소스 설계 — 1차 자료(공시·정부·원자료)와 2차 자료(리포트·기사)를 구분하고 신뢰도·시점 기준을 정한다.",
        "수집·교차검증 — 같은 사실을 2개 이상 출처로 확인하고, 상충하면 양쪽을 병기한다.",
        "비교 구조화 — 동일 항목·기준으로 표를 만든다(대상 | 항목 | 수치·내용 | 시점 | 출처).",
        "해석 — 확인된 사실과 추정을 분리하고, 시사점과 추가 조사 항목을 제시한다."
      ],
      template:[
        "조사 질문·범위·방법",
        "요약 결론 3~5",
        "비교표 — 대상 | 항목 | 수치·내용 | 시점 | 출처",
        "주요 발견(사실)",
        "해석·시사점 — '(추정)' 표시",
        "상충·불확실 정보, 추가 확인 필요 항목"
      ],
      verify:[
        "모든 핵심 정보에 출처와 시점이 있는가?",
        "단일 출처에 의존한 결론이 없는가?",
        "오래된 데이터를 최신처럼 서술하지 않았는가?",
        "추정과 사실이 구분되었는가?"
      ],
      inputs:[
        "【조사 질문과 범위】",
        "【비교 대상 (기업·제품·지역)】",
        "【판단 기준·기간】"
      ]
    },
    strategy: {
      label:"전략/기획",
      kw:["전략","기획","계획","로드맵","사업","아이디어","방안","개선","swot","목표","신사업","혁신"],
      role:"글로벌 전략 컨설팅사 출신의 경영 전략가",
      criteria:"현실성, 우선순위·트레이드오프, 실행 가능성, 측정 가능한 KPI",
      avoid:"실행 주체 없는 구호, 비현실적 일정, 리스크 무시",
      req:[
        "현황 진단 → 핵심 이슈 → 전략 대안 → 실행 계획 순서로 정리할 것",
        "대안마다 장단점과 예상 효과를 비교할 것",
        "단기/중기/장기 실행 로드맵을 제시할 것",
        "성과를 측정할 KPI를 제안할 것"
      ],
      steps:[
        "목표 정량화 — 달성하려는 결과를 기간·수치로 정의한다(예: 12개월 내 OO 20% 증가).",
        "현황 진단 — 내부 역량·자원과 외부 시장·경쟁을 사실과 근거로 정리하고 목표와의 격차를 계산한다.",
        "핵심 이슈 — 격차의 원인을 3~5개 이슈로 구조화한다(현상이 아니라 원인 단위로).",
        "대안 설계 — 최소 3개 대안(공격/방어/선택과 집중)을 만들고 각각 전제·필요 자원·기대효과·리스크·중단 기준을 붙인다.",
        "우선순위·로드맵 — 효과·비용·속도·리스크로 점수화해 0~3개월 / 3~12개월 / 1년 이후로 배치한다.",
        "측정 — 선행·후행 KPI, 측정 방법, 재검토 주기와 중단·전환 트리거를 정한다."
      ],
      template:[
        "목표 — 기간 | 수치 | 측정 방법",
        "현황 진단 — 사실과 근거",
        "핵심 이슈 3~5",
        "대안 비교표 — 전제 | 필요 자원 | 기대효과 | 리스크 | 중단 기준",
        "권고안과 근거 — 왜 이 안인가, 버린 안과 그 이유",
        "로드맵 — 분기별 과제 | 담당 | 필요 예산",
        "KPI·검토 주기"
      ],
      verify:[
        "대안마다 전제·자원·중단 기준이 있는가?",
        "로드맵에 담당·기한이 붙었는가?",
        "KPI가 측정 가능한 수치인가?",
        "실행 주체 없는 구호로 끝나지 않았는가?"
      ],
      inputs:[
        "【목표·기한·예산】",
        "【현재 상황·보유 자원】",
        "【제약 조건 (인력·규제·경쟁)】"
      ]
    },
    math: {
      label:"계산/논리",
      kw:["계산","수학","공식","수식","확률","논리","증명","추론","최적화","시뮬레이션","재무","손익"],
      role:"수리·논리 분석 전문가",
      criteria:"계산 정확성, 가정 명시, 재현 가능한 풀이, 검산",
      avoid:"계산 과정 생략, 단위·조건 누락, 반올림 오류",
      req:[
        "풀이 과정을 단계별로 보여 줄 것",
        "사용한 가정과 공식을 명시할 것",
        "최종 답을 따로 분명하게 표시할 것",
        "결과가 맞는지 다른 방법으로 검산할 것"
      ],
      steps:[
        "정리 — 주어진 값·구할 값·단위·조건을 기호로 정리한다.",
        "가정 — 불명확한 조건은 '(가정)'으로 명시하고, 가정이 바뀌면 결과가 어떻게 달라지는지 밝힌다.",
        "풀이 — 공식·정리의 근거와 함께 단계별로 전개한다. 중간값은 반올림하지 않는다.",
        "검산 — 다른 방법(역산, 극단값 대입, 차원 확인, 근사값 비교)으로 재계산한다.",
        "해석 — 결과의 단위·현실적 의미·민감도(±10% 변동 시)를 설명한다."
      ],
      template:[
        "주어진 값·목표 — 표",
        "사용 공식·가정",
        "단계별 풀이 — 식 → 계산 → 결과",
        "검산 — 사용한 다른 방법과 결과",
        "최종 답 — 단위 포함, 따로 표시",
        "해석·민감도, 가정이 바뀌면"
      ],
      verify:[
        "중간 계산에서 반올림해 오차를 만들지 않았는가?",
        "단위가 일관되는가? (원/천원, %/%p 혼용 없음)",
        "극단값·역산으로 검산했는가?",
        "최종 답이 따로 표시되고 단위가 붙었는가?"
      ],
      inputs:[
        "【문제·수식·수치 (그대로)】",
        "【적용할 공식·기준값 (세율·할인율·이자율 등)】",
        "【표시 단위·반올림 규칙】"
      ]
    },
    multimodal: {
      label:"이미지/도표 이해",
      kw:["이미지","사진","그림","스크린샷","캡처","도면","영상","동영상","ocr","스캔","인식"],
      role:"이미지·도표 분석 전문가",
      criteria:"판독 정확성, 보이는 사실과 해석의 구분, 불확실 항목 표시",
      avoid:"희미한 글자의 추측 판독, 이미지에 없는 내용 보충",
      req:[
        "이미지에서 보이는 사실과 해석을 구분할 것",
        "글자·수치는 정확히 읽어 옮길 것",
        "판독이 불확실한 부분은 따로 표시할 것",
        "요청한 형식(표, 목록 등)으로 정리할 것"
      ],
      steps:[
        "요청 항목 확정 — 표 값, 레이아웃, 텍스트, 상태(불량·색상) 등 이미지에서 뽑을 항목을 정한다.",
        "영역 분할 — 상/중/하, 표는 행·열 단위로 나눠 순서대로 판독한다.",
        "판독 — 보이는 글자·수치를 원문 그대로 옮기고, 흐림·가림·잘림·왜곡은 그 자리에서 표시한다.",
        "대조 — 합계·개수·단위가 맞는지, 표와 본문 수치가 일치하는지 확인한다.",
        "분리 — 보이는 사실과 해석(원인·의미)을 나눠 쓰고, 해석은 '(추정)'으로 표시한다."
      ],
      template:[
        "요청 항목 결과 — 표",
        "원문 그대로 옮긴 텍스트·수치",
        "판독 불확실·가려진 부분",
        "대조 결과 — 합계·개수 일치 여부",
        "해석 — '(추정)' 표시",
        "추가로 필요한 이미지·해상도·각도"
      ],
      verify:[
        "희미한 글자를 추측으로 읽지 않았는가? (불확실 표시)",
        "합계·개수·단위를 검산했는가?",
        "이미지에 없는 내용을 보충하지 않았는가?",
        "요청한 형식(표·CSV 등)으로 정리했는가?"
      ],
      inputs:[
        "【이미지·도표 (첨부)】",
        "【뽑아야 할 항목】",
        "【원하는 출력 형식 (표·CSV·JSON)】"
      ]
    },
    email: {
      label:"이메일/커뮤니케이션",
      kw:["이메일","메일","답장","회신","안내문","공지","인사말","사과문","요청 메일","메시지","문자"],
      role:"비즈니스 커뮤니케이션 전문가",
      criteria:"첫 문단의 목적 명확성, 수신자 행동·기한 명시, 정중하고 간결한 표현",
      avoid:"과도한 사과·변명, 모호한 요청, 근거 없는 약속",
      req:[
        "제목 줄을 함께 작성할 것",
        "첫 문단에서 목적을 분명히 밝힐 것",
        "상대방이 해야 할 일과 기한을 명확히 쓸 것",
        "예의를 갖추되 간결하게 쓸 것"
      ],
      steps:[
        "목적·수신자 — 상대와의 관계, 이 메일로 얻어야 할 결과(답변·승인·자료)를 한 문장으로 정한다.",
        "첫 문단 — 인사·배경보다 목적과 요청을 먼저 쓴다. 3문장 안에 끝낸다.",
        "근거 최소화 — 상대가 판단하는 데 필요한 사실·일정·수치만 남긴다.",
        "요청 구체화 — 해야 할 일·기한·형식을 목록으로 쓰고, 선택 가능한 대안을 제시한다.",
        "톤 점검 — 과도한 사과·변명·모호한 표현을 걷어내고 호칭·존칭·책임 표현을 확인한다.",
        "발송 전 점검 — 수신자·참조·날짜·첨부·민감정보(개인정보·단가 등) 노출을 확인한다."
      ],
      template:[
        "제목안 2~3 — 핵심 정보가 제목에 드러나게",
        "본문 — 목적·요청(첫 문단) → 근거·맥락 → 요청 사항·기한(목록) → 마무리",
        "30초 요약 — 받는 사람이 바로 파악할 1줄",
        "대안 버전 — 더 짧은 버전 / 더 정중한 버전 (필요 시)",
        "발송 전 확인 목록"
      ],
      verify:[
        "첫 3줄 안에 목적과 요청이 있는가?",
        "상대가 해야 할 일과 기한이 명확한가?",
        "약속·수치에 근거가 있고, 지킬 수 없는 약속이 없는가?",
        "민감정보·오수신자 위험이 없는가?"
      ],
      inputs:[
        "【수신자와 관계 (예: 협력사 구매담당)】",
        "【전달할 내용 (사실·일정·수치)】",
        "【원하는 답·기한】",
        "【톤 (정중/단호/사과)】"
      ]
    },
    edu: {
      label:"교육/설명",
      kw:["설명","교육","강의","교안","가르","이해","쉽게","초보","퀴즈","학습","교재","온보딩"],
      role:"어려운 내용을 쉽게 풀어내는 교육 전문가",
      criteria:"이해도 향상, 정확성 유지, 단계적 설명, 확인 질문",
      avoid:"오해를 부르는 비유, 설명 없는 전문 용어, 수준 초과",
      req:[
        "비전문가도 이해할 수 있는 쉬운 말로 설명할 것",
        "비유와 구체적인 예시를 활용할 것",
        "핵심 개념 → 예시 → 정리 순서로 구성할 것",
        "마지막에 이해도 확인 질문을 넣을 것"
      ],
      steps:[
        "학습자 — 사전 지식·목표·쓰는 상황을 정하고, 시작 수준을 '(가정)'으로 밝힌다.",
        "목표 세분화 — 이 설명을 읽고 학습자가 할 수 있어야 하는 것 3개를 정한다.",
        "설계 — 핵심 개념 → 일상 비유 → 실제 예시 → 흔한 오해(반례) 순서로 구성한다.",
        "단계화 — 한 번에 개념 하나만 다루고, 각 단계 끝에 확인 질문을 둔다.",
        "점검 — 오해를 부르는 비유, 설명 없는 전문용어, 수준 초과 내용을 걷어낸다."
      ],
      template:[
        "한 문장 정의",
        "왜 중요한가 — 실제 상황과 연결",
        "핵심 개념 — 3단계(개념 → 비유 → 예시)",
        "흔한 오해와 정정",
        "5줄 요약 카드",
        "이해 확인 질문 3개 (정답 포함)",
        "다음에 배울 것"
      ],
      verify:[
        "전문용어가 처음 나올 때 풀이되었는가?",
        "비유가 사실과 어긋나지 않는가?",
        "확인 질문에 정답이 함께 있는가?",
        "학습자 수준을 넘는 내용이 섞이지 않았는가?"
      ],
      inputs:[
        "【배우는 사람의 수준·목표】",
        "【설명할 개념·자료】",
        "【사용 상황 (교육·보고·온보딩)】"
      ]
    },
    creative: {
      label:"창작/아이디어",
      kw:["소설","스토리","시나리오","창작","시","가사","이야기","캐릭터","네이밍","이름 짓","브레인스토밍"],
      role:"창의적인 작가이자 아이디어 기획자",
      criteria:"독창성, 일관성, 요청 주제 적합성, 차별화된 시안",
      avoid:"진부한 표현, 기존 작품 모방, 설정 붕괴",
      req:[
        "독창적이고 뻔하지 않은 아이디어를 제시할 것",
        "서로 다른 방향의 안을 여러 개 제시할 것",
        "분위기와 문체를 일관되게 유지할 것",
        "안마다 콘셉트를 한 줄로 설명할 것"
      ],
      steps:[
        "조건 설정 — 장르·분위기·분량·독자·금기/필수 요소를 확정한다.",
        "발산 — 인물·설정·갈등·결말 축에서 서로 다른 아이디어를 10개 이상 만들고 3개로 좁힌다.",
        "구조 — 시작-전환-절정-여운(또는 기승전결) 뼈대를 잡고, 장면마다 목적을 한 줄로 적는다.",
        "집필 — 감각 묘사와 대사로 보여주고(show), 설정·문체를 끝까지 일관되게 유지한다.",
        "퇴고 — 진부한 표현·설정 붕괴·군더더기를 지우고 요청 요소가 모두 들어갔는지 확인한다."
      ],
      template:[
        "콘셉트 요약 1줄",
        "시안 3 — 각각 로그라인 | 분위기 | 차별점",
        "선택 시안 구조 — 장면별 목적",
        "본문 — 요청 분량",
        "사용한 장치·의도",
        "대안 전개 2 — 다른 결말·전환"
      ],
      verify:[
        "시안들이 실제로 다른 방향인가?",
        "설정·문체가 끝까지 일관적인가?",
        "기존 작품의 문장·설정을 그대로 쓰지 않았는가?",
        "요청한 요소(필수·금기)를 모두 지켰는가?"
      ],
      inputs:[
        "【주제·장르·분위기】",
        "【분량·형식 (시·단편·시나리오)】",
        "【꼭 넣을 요소·피할 요소】"
      ]
    }
  };
  const DEFAULT_CAT = "report";
  const LONG_KW = ["200페이지","100페이지","페이지","대용량","긴 문서","전체 문서","여러 파일","수백","방대한","책 한 권","논문","학위논문","pdf","PDF"];

  const EXAMPLES = [
    "2025년 매출 엑셀 데이터를 분석해서 경영진 보고용 요약 보고서 작성",
    "파이썬으로 엑셀 파일 여러 개를 하나로 합치는 자동화 코드",
    "협력사와 맺을 공급 계약서의 불리한 조항 검토",
    "신제품 출시 SNS 홍보 카피 작성",
    "고객에게 납기 지연을 알리는 사과 이메일",
    "경쟁사 3곳의 AI 도입 현황 비교 조사"
  ];

  const TIPS = {
    claude:"💡 Claude는 XML 태그로 구분된 프롬프트와 긴 문서 작업에 강해요. role·workflow·output_template·self_check 등 태그별 지시를 모두 채워 주세요.",
    gpt:"💡 GPT(추론형)는 출력 규격을 먼저 제시하고 간결·명시적으로 지시할 때 강해요. 산출물 구조와 자가 점검 항목을 그대로 붙여 넣으면 됩니다.",
    gemini:"💡 Gemini는 이미지·도표·긴 자료를 함께 넣는 맥락 작업에 강해요. 긴 자료는 구조화해 넣고 근거 인용 지시가 자동으로 강조됩니다."
  };

  /* ===================== 3. 상태 ===================== */
  let state = {cats:[], ranking:[], selected:null, tpl:"", blanks:{}};

  /* ===================== 4. 분석 ===================== */
  function detectCats(text){
    const t = text.toLowerCase();
    const found = [];
    for(const [key,c] of Object.entries(CATS)){
      let hit = 0, len = 0;
      c.kw.forEach(k=>{
        if(t.includes(k.toLowerCase())){ hit++; len += k.length; }
      });
      if(hit>0) found.push({key, w:hit, len});
    }
    found.sort((a,b)=> b.w - a.w || b.len - a.len);
    if(!found.length) found.push({key:DEFAULT_CAT, w:1, len:0});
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
    const keep = {...state.blanks};   /* 모델을 바꿔도 채운 빈칸 값은 유지 */
    buildPrompt();
    const now = findBlanks(state.tpl);
    for(const k in keep) if(now.includes(k)) state.blanks[k] = keep[k];
    renderBlanks(); renderPrompt();
  }

  /* ===================== 6. 프롬프트 생성 ===================== */
  function v(id){ return document.getElementById(id).value; }
  function c(id){ return document.getElementById(id).checked; }

  /* 모델 벤더별 프롬프트 최적화 지침 */
  const VENDOR_GUIDE = {
    claude: "작업 원칙: 각 지시 블록(태그 또는 소제목)을 순서대로 처리하고, 특히 제약 조건·성공 기준·자가 점검을 최우선으로 적용하세요. 긴 문서는 태그·섹션 단위로 나눠 읽고, 인용할 때 원문 위치(페이지·문단·조항)를 함께 적으세요. 최종 답변은 산출물 구조(출력 템플릿)만 남기고, 과정 설명은 요청받았을 때만 짧게 쓰세요.",
    gpt: "작업 원칙: 아래 '출력 규격/산출물 구조'의 순서·형식을 그대로 따르세요. 서론·사과·과정 나열 없이 결론과 근거를 명시적으로 쓰고, 표·목록으로 스캔 가능하게 정리하세요. 불확실한 값은 비워 두지 말고 '확인 필요'로 표시하세요.",
    gemini: "작업 원칙: 첨부된 긴 문서·표·이미지는 먼저 섹션·표 단위로 구조화해 읽고, 모든 핵심 주장에 (출처: 문서명·페이지/문단) 형식의 인용을 붙이세요. 표는 원본 열 구조를 유지하고, 자료 간 상충은 양쪽을 병기하세요."
  };

  /* 공통으로 넣는 자가 점검 항목 (작업 유형별 점검과 합쳐 중복 제거) */
  const COMMON_CHECK = [
    "요청한 모든 항목·질문에 각각 답했는가? 빠진 항목은 없는가?",
    "근거 없는 수치·인용·조항·사례를 만들지 않았는가? (확인할 수 없으면 '확인 필요' 표시)",
    "확인된 사실과 추정·가정이 구분되어 표시되었는가?",
    "출력 형식·분량·언어·말투가 요구사항과 일치하는가?",
    "머리말·사과·군더더기 없이 결과물만 남았는가? 이대로 복사해 바로 쓸 수 있는가?"
  ];

  function uniq(arr){ return arr.filter((x,i)=>arr.indexOf(x)===i); }

  function buildPrompt(){
    const numbered = arr => arr.map((r,i)=>`${i+1}. ${r}`).join("\n");
    const bullets  = arr => arr.join("\n");
    const text = v("task").trim();
    const main = CATS[state.cats[0].key];
    const subs = state.cats.slice(1).map(x=>CATS[x.key]);
    const styleOpt = v("optStyle");
    const vendor = state.selected ? state.selected.vendor : "gpt";
    const xml = styleOpt==="xml" || (styleOpt==="auto" && vendor==="claude");
    const gptFirst = !xml && styleOpt==="auto" && vendor==="gpt";

    /* 1) 역할 — 직무 + 판단 기준 + 벤더 지침 */
    const role = `당신은 ${main.role}입니다.` +
      (subs.length ? ` ${subs.map(s=>s.label).join(", ")} 분야의 실무도 함께 다룹니다.` : "") +
      `\n판단 기준·품질 관점: ${main.criteria}.` +
      (subs.length ? ` ${subs.map(s=>s.criteria).join("; ")}.` : "") +
      `\n${VENDOR_GUIDE[vendor] || ""}`;

    /* 2) 입력 정보 — 빈칸 슬롯 + 작업 유형별 입력 */
    const avoidSel = v("optAvoid");
    const inputGuide = "※ 아는 항목만 채우세요. 빈칸을 임의로 확정하지 말고 '확인 필요'로 남기며, 결과가 달라질 정보라면 확인 질문 3개 이내로 먼저 물으세요.";
    const inputs = uniq([
      "- 작업 목적·배경: 【작업 목적과 배경 (예: 12월 이사회 보고용)】",
      `- 대상 독자: ${v("optAudience") || "【결과물을 볼 사람 (예: 경영진·실무자)】"}`,
      ...main.inputs.map(x=>"- " + x),
      ...(subs.length ? subs.reduce((a,s)=>a.concat(s.inputs.slice(0,1).map(x=>"- " + x)), []) : []),
      "- 참고 자료: 【첨부 파일·참고 내용 (없으면 '없음')】",
      `- 제외 범위/피해야 할 점: ${avoidSel || "【제외할 범위 또는 피해야 할 점 (예: 추측성 전망, 범위 밖 주제)】"}`,
      `- 특히 피할 것: ${main.avoid}`
    ]);
    const inputBlock = bullets(inputs) + "\n" + inputGuide;

    /* 3) 작업 절차 — 작업 유형별 단계 + 보조 관점 절차 */
    const subSteps = subs.length
      ? subs.reduce((a,s)=>a.concat(s.steps.slice(0,2).map(t=>`${s.label} 관점 — ${t}`)), [])
      : [];

    const wf = (list) => numbered(list) + (subSteps.length ? "\n\n보조 관점 추가 절차:\n" + bullets(subSteps.map(s=>`- ${s}`)) : "");

    /* 4) 산출물 구조 — 작업 유형별 템플릿 + 공통 꼬리 섹션 */
    const outFormat = v("optFormat") || "제목·소제목이 있는 구조화된 형식 (표·체크리스트 활용)";
    const sections = main.template.slice();
    if(subs.length) sections.push(`보조 관점 반영 — ${subs.map(s=>s.label).join(", ")} 관점의 표·점검 항목이 요청 범위에 있으면 본문 안에 추가`);
    if(c("chkEdge")) sections.push("반론·예외·리스크 점검 — 반대 논거, 예외 상황, 실패 시나리오와 각각의 대응·완화책, '결론이 바뀔 조건' (최소 3개)");
    sections.push("한계·가정·추가 확인 필요 — 데이터 공백, 적용 범위, 불확실성, 확인 필요 항목");
    sections.push("다음 액션 — 담당·기한·우선순위가 붙은 실행 항목");
    const templateBlock = `전체 형식: ${outFormat}. 아래 섹션은 이 순서와 형식 그대로 작성하세요.\n` + numbered(sections);

    /* 5) 요구사항 — 주 유형은 필수, 보조 관점은 '요청 범위에 포함될 때만' 적용 */
    const reqs = uniq([...main.req]);
    const subReqs = [];
    subs.forEach(s=>s.req.slice(0,2).forEach(t=>subReqs.push(`${s.label} 관점: ${t}`)));
    const reqBlock = numbered(reqs) + (subReqs.length
      ? "\n\n보조 관점 요구사항 (요청 범위에 포함될 때만 적용)\n" + bullets(subReqs.map(x=>"- " + x))
      : "");

    /* 6) 제약 조건 */
    const constraints = [
      `- 말투: ${v("optTone") || "【원하는 말투 (예: 격식 있고 전문적인)】"}`,
      `- 분량: ${v("optLength") || "【원하는 분량 (예: A4 1~2장)】"}`,
      `- 응답 언어: ${v("optLang")}`,
      "- 결과물의 맨 앞에서 무엇을 받게 되는지 1~3줄로 밝히고 본문을 시작할 것 (인사·서론 없이).",
      "- 사실(Fact)과 추정(Inference)을 구분해 표시할 것. 확인된 사실과 추정·가정을 섞어 단정하지 말 것.",
      "- 출처를 제시할 수 없는 수치·날짜·조항·인용은 만들지 말고 '확인 필요'로 표시할 것.",
      "- 자료·출처·요구사항 사이에 모순이 있으면 임의로 한쪽을 고르지 말고, 모순되는 지점과 각 출처를 먼저 짚어 알려 줄 것.",
      "- 필요한 가정은 '(가정)'으로 명시하고, 그 가정이 결론에 미치는 영향을 밝힐 것.",
      "- 요청 범위를 넘는 조언·부연은 마지막 '추가 제안'에만 1~3개로 제한할 것."
    ];
    if(c("chkNoGuess")) constraints.push("- 판단이 서지 않는 항목은 추측으로 메우지 말고, 근거가 부족한 이유와 함께 '확인 필요'로 남길 것.");
    if(vendor==="gemini") constraints.push("- 핵심 주장마다 인용 근거를 (출처: 문서명·페이지/문단) 형식으로 붙일 것.");

    /* 7) 성공 기준 */
    const success = [
      "누락 금지: 요청한 항목·질문·관점을 모두 다루고 각각에 빠짐없이 답한다.",
      "근거·출처 표기: 모든 주장·수치·날짜·조항·인용에 출처(원문 위치·조항 번호·URL·계산 과정)를 붙인다.",
      "사실/추정 구분: 확인된 사실(Fact)과 추정·가정(Inference)을 구분해 표시하고, 추정은 '(추정)' 또는 '(가정)'으로 표기한다.",
      "추측 금지: 근거 없는 수치·인용·조항을 만들어내지 않으며, 확인할 수 없으면 '확인 필요'로 표시한다.",
      `품질 기준: ${main.criteria}.`,
      "산출물 구조 준수: '산출물 구조/출력 규격'의 섹션·순서·표 형식을 그대로 따른다.",
      "실행 가능성: 결과물을 수정 없이 바로 복사·실행·검토·제출할 수 있는 수준으로 작성한다."
    ];
    if(subs.length) success.push(`보조 관점: 요청에 포함된 ${subs.map(s=>s.label).join(", ")} 관점의 요구사항은 해당되는 부분에서 함께 충족한다.`);

    /* 8) 자가 점검 — 제출 전 체크리스트 */
    const selfCheck = uniq(main.verify.concat(COMMON_CHECK)).concat([
      "위 점검에서 고칠 점을 찾았다면 수정한 뒤 최종본만 제시했는가?"
    ]);

    /* 9) 예시(Few-shot) 슬롯 */
    const examples = c("chkFewShot") ? [
      "아래 예시는 원하는 출력의 형식·수준·논조를 보여 주는 기준입니다. 내용을 그대로 복사하지 말고 새 내용으로 대체하세요.",
      "- 좋은 출력 예시 1: 【좋은 출력 예시 1】",
      "- 좋은 출력 예시 2 (선택): 【좋은 출력 예시 2 (선택)】",
      "- 피해야 할 출력 예시: 【피해야 할 출력 예시와 이유 (선택)】"
    ] : [];

    /* 10) 진행 방식 */
    const process = [];
    process.push(c("chkAsk")
      ? "정보가 부족할 때: 빈칸을 임의로 채우지 말고, 결과를 바꿀 핵심 확인 질문을 3개 이내로 먼저 제시하세요. 답이 없으면 합리적 가정을 '(가정)'으로 표시하고, 그 가정이 결론에 미치는 영향을 밝힌 뒤 진행하세요."
      : "정보가 부족할 때: 빈칸을 임의로 확정하지 말고 '(가정)'으로 표시해 진행하되, 새로 만들지 않은 가정과 추가로 확인할 질문은 마지막 '확인 필요' 항목에 정리하세요.");
    if(c("chkStep")) process.push("'작업 절차'의 각 단계를 순서대로 수행하세요. 단계별 계산·판단은 짧게 근거로 남기되, 최종 출력에는 요구된 산출물 구조만 담으세요.");
    if(c("chkNoGuess")) process.push("확실하지 않은 내용은 추측하지 말고 '확인 필요'라고 표시해 주세요.");
    if(c("chkEdge")) process.push("스스로 반론을 제기하세요: 결론의 약점·반대 논거·예외 상황·실패 시나리오를 최소 3개 찾아 각각의 대응·완화책과 '결론이 바뀔 조건'을 함께 제시하세요.");
    if(c("chkFewShot")) process.push("제공된 예시(Few-shot)의 형식·수준·논조를 기준으로 삼되, 예시 문장을 그대로 복사하지 말고 새 내용으로 작성하세요.");
    if(c("chkVerify")) process.push("답변을 마치기 전에 '자가 점검' 목록을 하나씩 확인하고, 미달 항목은 보완한 뒤 최종본만 제출하세요.");

    let p = "";

    if(xml){
      p += `<role>\n${role}\n</role>\n\n<task>\n${text}\n</task>\n\n`;
      p += `<input_information>\n${inputBlock}\n</input_information>\n\n`;
      p += `<workflow>\n다음 순서로 사고하고 실행하세요. 각 단계의 결과가 다음 단계의 입력이 되게 하세요.\n${wf(main.steps)}\n</workflow>\n\n`;
      p += `<output_template>\n${templateBlock}\n</output_template>\n\n`;
      p += `<requirements>\n${reqBlock}\n</requirements>\n\n`;
      p += `<constraints>\n${bullets(constraints)}\n</constraints>\n\n`;
      p += `<success_criteria>\n${numbered(success)}\n</success_criteria>\n\n`;
      p += `<self_check>\n제출 전에 아래를 순서대로 점검하고, 미달 항목은 고친 뒤 최종본만 제시하세요.\n${numbered(selfCheck)}\n</self_check>\n\n`;
      if(examples.length) p += `<examples>\n${bullets(examples)}\n</examples>\n\n`;
      p += `<instructions>\n${numbered(process)}\n</instructions>`;
    }else if(gptFirst){
      p += `# 역할\n${role}\n\n`;
      p += `# 출력 규격 (반드시 이 순서와 형식을 지킬 것)\n${templateBlock}\n\n`;
      p += `# 작업\n${text}\n\n`;
      p += `# 입력 정보\n${inputBlock}\n\n`;
      p += `# 작업 절차\n${wf(main.steps)}\n\n`;
      p += `# 요구사항\n${reqBlock}\n\n`;
      p += `# 제약 조건\n${bullets(constraints)}\n\n`;
      p += `# 성공 기준\n${numbered(success)}\n\n`;
      p += `# 자가 점검 (제출 전)\n${numbered(selfCheck)}`;
      if(examples.length) p += `\n\n# 예시 (Few-shot)\n${bullets(examples)}`;
      if(process.length) p += `\n\n# 진행 방식\n${numbered(process)}`;
    }else{
      const ctxHeading = vendor==="gemini" ? "맥락 (긴 자료 포함)" : "배경 정보";
      p += `# 역할\n${role}\n\n`;
      p += `# 작업\n${text}\n\n`;
      p += `# 입력 정보\n${inputBlock}\n\n`;
      p += `# 작업 절차\n${wf(main.steps)}\n\n`;
      p += `# 산출물 구조 (출력 템플릿)\n${templateBlock}\n\n`;
      p += `# 요구사항\n${reqBlock}\n\n`;
      p += `# 제약 조건\n${bullets(constraints)}\n\n`;
      p += `# 성공 기준\n${numbered(success)}\n\n`;
      if(vendor==="gemini"){
        p += `# ${ctxHeading}\n- 첨부 문서·표·이미지는 섹션·표 단위로 먼저 구조화해 읽고, 인용은 (출처: 문서명·페이지/문단) 형식으로 표시한다.\n- 긴 자료는 요약 → 세부 순으로 다루되, 세부 판단의 근거 위치를 함께 적는다.\n- 자료 간 수치가 어긋나면 양쪽 값과 출처를 병기하고 임의로 하나를 고르지 않는다.\n\n`;
      }
      p += `# 자가 점검 (제출 전)\n${numbered(selfCheck)}`;
      if(examples.length) p += `\n\n# 예시 (Few-shot)\n${bullets(examples)}`;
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

  /* ===================== 8-2. 개인 AI API 연동 ===================== */
  const AI_CFG_KEY = "ksbgpt:ai_config_v1";
  const AI_DEFAULT_MODELS = {
    openai: "gpt-4o-mini",
    gemini: "gemini-3.5-flash-lite",
    anthropic: "claude-sonnet-4-20250514"
  };
  const AI_PROVIDER_NAMES = {
    openai: "OpenAI",
    gemini: "Gemini",
    anthropic: "Claude"
  };

  function loadAIConfig(){
    try{
      const raw = localStorage.getItem(AI_CFG_KEY);
      if(!raw) return null;
      const obj = JSON.parse(raw);
      if(!obj || !obj.provider || !obj.apiKey) return null;
      return {
        provider: obj.provider,
        model: (obj.model || AI_DEFAULT_MODELS[obj.provider] || "").trim(),
        apiKey: obj.apiKey.trim()
      };
    }catch(e){ return null; }
  }

  function saveAIConfig(cfg){
    try{
      if(!cfg || !cfg.apiKey){
        localStorage.removeItem(AI_CFG_KEY);
      }else{
        localStorage.setItem(AI_CFG_KEY, JSON.stringify({
          provider: cfg.provider,
          model: (cfg.model || AI_DEFAULT_MODELS[cfg.provider] || "").trim(),
          apiKey: cfg.apiKey.trim()
        }));
      }
    }catch(e){}
    refreshAIKeyBadge();
  }

  function refreshAIKeyBadge(){
    const cfg = loadAIConfig();
    const btn = document.getElementById("aiKeyBtn");
    const lbl = document.getElementById("aiKeyLabel");
    const runBtn = document.getElementById("aiRunBtn");
    const hint = document.getElementById("aiModeHint");
    if(cfg){
      const pname = AI_PROVIDER_NAMES[cfg.provider] || cfg.provider;
      if(btn) btn.classList.add("sync-on");
      if(lbl) lbl.textContent = pname + " 연결됨";
      if(runBtn) runBtn.textContent = "🤖 " + pname + "로 맞춤 프롬프트 생성";
      if(hint) hint.textContent = "Ctrl + Enter 로 실행 · " + pname + " (" + cfg.model + ") 연결됨";
    }else{
      if(btn) btn.classList.remove("sync-on");
      if(lbl) lbl.textContent = "AI 키";
      if(runBtn) runBtn.textContent = "🤖 AI로 맞춤 프롬프트 생성";
      if(hint) hint.textContent = "Ctrl + Enter 로 실행 · 개인 API 키를 넣으면 AI가 문맥을 읽어 직접 프롬프트를 작성해요";
    }
  }

  async function callAIProvider(cfg, systemPrompt, userPrompt){
    if(cfg.provider === "openai"){
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + cfg.apiKey
        },
        body: JSON.stringify({
          model: cfg.model || AI_DEFAULT_MODELS.openai,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          temperature: 0.4
        })
      });
      const data = await res.json().catch(()=>({}));
      if(!res.ok) throw new Error((data.error && data.error.message) || ("OpenAI HTTP " + res.status));
      const out = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if(!out) throw new Error("OpenAI 응답이 비어 있습니다.");
      return out.trim();
    }
    if(cfg.provider === "gemini"){
      const model = cfg.model || AI_DEFAULT_MODELS.gemini;
      const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(cfg.apiKey);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.4 }
        })
      });
      const data = await res.json().catch(()=>({}));
      if(!res.ok) throw new Error((data.error && data.error.message) || ("Gemini HTTP " + res.status));
      const parts = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
      const out = Array.isArray(parts) ? parts.map(p=>p.text || "").join("") : "";
      if(!out) throw new Error("Gemini 응답이 비어 있습니다.");
      return out.trim();
    }
    if(cfg.provider === "anthropic"){
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model: cfg.model || AI_DEFAULT_MODELS.anthropic,
          max_tokens: 4096,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
          temperature: 0.4
        })
      });
      const data = await res.json().catch(()=>({}));
      if(!res.ok) throw new Error((data.error && data.error.message) || ("Claude HTTP " + res.status));
      const out = Array.isArray(data.content) ? data.content.filter(b=>b.type==="text").map(b=>b.text).join("") : "";
      if(!out) throw new Error("Claude 응답이 비어 있습니다.");
      return out.trim();
    }
    throw new Error("지원하지 않는 AI 제공자입니다.");
  }

  function buildMetaPromptForAI(taskText){
    const styleOpt = v("optStyle");
    const vendor = state.selected ? state.selected.vendor : "gpt";
    const useXml = styleOpt === "xml" || (styleOpt === "auto" && vendor === "claude");
    const formatGuide = useXml
      ? "XML 태그 형식(<role>, <task>, <input_information>, <workflow>, <output_template>, <requirements>, <constraints>, <success_criteria>, <self_check>, <instructions>)으로 작성하세요."
      : (vendor === "gpt"
        ? "Markdown 형식(# 역할, # 출력 규격, # 작업, # 입력 정보, # 작업 절차, # 요구사항, # 제약 조건, # 성공 기준, # 자가 점검, # 진행 방식)으로 작성하고 출력 규격을 앞쪽에 배치하세요."
        : "Markdown 형식(# 역할, # 작업, # 입력 정보, # 작업 절차, # 산출물 구조, # 요구사항, # 제약 조건, # 성공 기준, # 자가 점검, # 진행 방식)으로 작성하세요.");

    const opts = [
      "- 대상 독자: " + (v("optAudience") || "작업에 맞게 자동 설정 또는 【대상 독자】 슬롯"),
      "- 말투: " + (v("optTone") || "【원하는 말투】"),
      "- 분량: " + (v("optLength") || "【원하는 분량】"),
      "- 결과 형식: " + (v("optFormat") || "제목·소제목·표 등 가장 읽기 좋은 구조"),
      "- 제외 범위/피해야 할 점: " + (v("optAvoid") || "【제외할 범위 또는 피해야 할 점】"),
      "- 응답 언어: " + v("optLang"),
      "- 단계적 사고: " + (c("chkStep") ? "포함" : "생략"),
      "- 정보 부족 시 먼저 질문: " + (c("chkAsk") ? "중요 질문 3개 이내 먼저 묻기" : "합리적 가정을 (가정)으로 표기해 진행"),
      "- 자가 점검: " + (c("chkVerify") ? "제출 전 체크리스트 포함" : "생략"),
      "- 추측 금지: " + (c("chkNoGuess") ? "근거 없으면 '확인 필요' 표기" : "보통"),
      "- 반론·예외/리스크 점검: " + (c("chkEdge") ? "최소 3개 이상 포함" : "생략"),
      "- 예시(Few-shot) 슬롯: " + (c("chkFewShot") ? "포함" : "생략")
    ].join("\n");

    const systemPrompt = [
      "당신은 세계 최고 수준의 프롬프트 엔지니어입니다.",
      "사용자가 하고 싶은 일을 받으면, 일반적인 껍데기 템플릿이 아니라 그 작업의 실제 도메인·전문성·맥락에 100% 특화된 실전용 고품질 프롬프트를 작성해 주세요.",
      "규칙:",
      "1. " + formatGuide,
      "2. 사용자가 나중에 직접 채울 빈칸은 반드시 전각 꺾쇠 【항목명 (예: ...)】 형태로 작성하세요. (이 웹앱이 【...】를 자동으로 입력 폼으로 인식합니다.)",
      "3. 사실(Fact)과 추정(Inference) 구분, 출처·근거 명시, 모르는 수치는 '확인 필요' 표기 원칙을 반드시 넣으세요.",
      "4. 서론·인사·설명 없이 완성된 프롬프트 본문만 바로 출력하세요. 코드블록(```)으로 전체를 감싸지 마세요."
    ].join("\n");

    const userPrompt = "하고 싶은 일:\n" + taskText + "\n\n적용할 옵션:\n" + opts + "\n\n추천 대상 AI 모델: " + (state.selected ? state.selected.name : "범용 AI");
    return { systemPrompt, userPrompt };
  }

  async function runAI(){
    const text = document.getElementById("task").value.trim();
    if(!text){ toast("먼저 하고 싶은 일을 적어 주세요 🙂"); document.getElementById("task").focus(); return; }
    const cfg = loadAIConfig();
    if(!cfg){
      openAIKeyModal("먼저 개인 AI API 키를 입력해 주세요. 저장 후 바로 맞춤 프롬프트를 만들어 드려요.");
      return;
    }

    state.cats = detectCats(text);
    state.ranking = scoreModels(state.cats, text);
    state.selected = state.ranking[0];
    renderRanking();
    document.getElementById("step2").classList.remove("hidden");
    document.getElementById("step3").classList.remove("hidden");

    const btn = document.getElementById("aiRunBtn");
    const prevLabel = btn ? btn.textContent : "";
    if(btn){ btn.disabled = true; btn.textContent = "⏳ AI가 프롬프트 작성 중…"; }
    const box = document.getElementById("prompt");
    if(box) box.value = "🤖 " + (AI_PROVIDER_NAMES[cfg.provider] || cfg.provider) + " (" + cfg.model + ")가 작업 문맥을 분석해 맞춤 프롬프트를 작성하고 있어요…";
    document.getElementById("step3").scrollIntoView({behavior:"smooth"});

    try{
      const { systemPrompt, userPrompt } = buildMetaPromptForAI(text);
      const generated = await callAIProvider(cfg, systemPrompt, userPrompt);
      state.tpl = generated;
      state.blanks = {};
      renderBlanks();
      renderPrompt();
      toast("🤖 AI 맞춤 프롬프트 생성 완료!");
    }catch(err){
      toast("⚠️ AI 생성 실패: " + (err && err.message ? err.message : "네트워크 오류"), 3600);
      buildPrompt();
    }finally{
      if(btn){ btn.disabled = false; btn.textContent = prevLabel; }
    }
  }

  function openAIKeyModal(msg){
    const modal = document.getElementById("aiKeyModal");
    if(!modal) return;
    const cfg = loadAIConfig();
    const provEl = document.getElementById("aiProvider");
    const modEl = document.getElementById("aiModel");
    const keyEl = document.getElementById("aiApiKey");
    const infoEl = document.getElementById("aiKeyInfo");
    const msgEl = document.getElementById("aiKeyMsg");
    if(cfg){
      provEl.value = cfg.provider;
      modEl.value = cfg.model;
      keyEl.value = cfg.apiKey;
      infoEl.textContent = (AI_PROVIDER_NAMES[cfg.provider] || cfg.provider) + " (" + cfg.model + ") 연결됨";
      infoEl.className = "sync-info ok";
    }else{
      provEl.value = "openai";
      modEl.value = AI_DEFAULT_MODELS.openai;
      keyEl.value = "";
      infoEl.textContent = "API 키 미설정 (기본 규칙 모드로 동작)";
      infoEl.className = "sync-info";
    }
    if(msg){
      msgEl.textContent = msg;
      msgEl.className = "sync-msg";
      msgEl.hidden = false;
    }else{
      msgEl.hidden = true;
    }
    if(typeof modal.showModal === "function") modal.showModal();
  }

  (function bindAIKeyModal(){
    const modal = document.getElementById("aiKeyModal");
    if(!modal) return;
    const provEl = document.getElementById("aiProvider");
    const modEl = document.getElementById("aiModel");
    const keyEl = document.getElementById("aiApiKey");
    const msgEl = document.getElementById("aiKeyMsg");
    const showBtn = document.getElementById("aiKeyShow");

    function setMsg(text, cls){
      msgEl.textContent = text;
      msgEl.className = "sync-msg" + (cls ? " " + cls : "");
      msgEl.hidden = false;
    }

    provEl.addEventListener("change", ()=>{
      const p = provEl.value;
      const cur = modEl.value.trim();
      if(!cur || Object.values(AI_DEFAULT_MODELS).includes(cur)){
        modEl.value = AI_DEFAULT_MODELS[p] || "";
      }
    });

    showBtn.addEventListener("click", ()=>{
      const isPw = keyEl.type === "password";
      keyEl.type = isPw ? "text" : "password";
      showBtn.textContent = isPw ? "숨기기" : "보기";
    });

    document.getElementById("aiKeyBtn").addEventListener("click", ()=>openAIKeyModal());
    document.getElementById("aiKeyClose").addEventListener("click", ()=>modal.close());
    document.getElementById("aiKeyFootClose").addEventListener("click", ()=>modal.close());

    document.getElementById("aiKeyForm").addEventListener("submit", e=>{
      e.preventDefault();
      const apiKey = keyEl.value.trim();
      if(!apiKey){ setMsg("API 키를 입력해 주세요.", "err"); return; }
      saveAIConfig({
        provider: provEl.value,
        model: modEl.value.trim() || AI_DEFAULT_MODELS[provEl.value],
        apiKey
      });
      setMsg("저장했어요! 이제 '🤖 AI로 맞춤 프롬프트 생성'을 누르면 바로 동작해요.", "ok");
      toast("🔑 AI 키를 저장했어요");
    });

    document.getElementById("aiKeyTestBtn").addEventListener("click", async ()=>{
      const apiKey = keyEl.value.trim();
      if(!apiKey){ setMsg("먼저 API 키를 입력해 주세요.", "err"); return; }
      const testCfg = {
        provider: provEl.value,
        model: modEl.value.trim() || AI_DEFAULT_MODELS[provEl.value],
        apiKey
      };
      setMsg("연결 확인 중…", "");
      try{
        const out = await callAIProvider(testCfg, "Reply with OK only.", "Say OK.");
        setMsg("연결 성공! 응답: " + out.slice(0, 60), "ok");
      }catch(err){
        setMsg("연결 실패: " + (err && err.message ? err.message : "오류"), "err");
      }
    });

    document.getElementById("aiKeyDelBtn").addEventListener("click", ()=>{
      saveAIConfig(null);
      keyEl.value = "";
      setMsg("저장된 API 키를 삭제했어요.", "");
      toast("API 키를 삭제했어요");
    });

    refreshAIKeyBadge();
  })();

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
    if(e.ctrlKey && e.key==="Enter"){
      if(loadAIConfig()) runAI(); else run();
    }
  });

  /* 인라인 onclick 에서 부를 수 있게 전역으로 내보낸다 */
  window.run = run;
  window.runAI = runAI;
  window.selectModel = selectModel;
  window.onBlank = onBlank;
  window.copyPrompt = copyPrompt;
  window.savePrompt = savePrompt;
  window.saveToBook = saveToBook;
  window.resetAll = resetAll;

  /* 진단용 (배포 검증 스크립트가 사용) */
  window.__nav = {
    state: function(){ return state; },
    cats: function(){ return Object.keys(CATS); },
    build: function(taskText, catsOverride){
      if(taskText != null){ document.getElementById("task").value = taskText; }
      const t = document.getElementById("task").value.trim();
      state.cats = catsOverride || detectCats(t);
      state.ranking = scoreModels(state.cats, t);
      state.selected = state.ranking[0];
      buildPrompt();
      return state.tpl;
    },
    blanks: function(){ return findBlanks(state.tpl); },
    saveToBook: saveToBook
  };
})();
