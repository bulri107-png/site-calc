# 건설 실무 계산기 (Construction Field Calculator)

현장에서 바로 쓰는 무료 건설 계산기 웹툴입니다. 서버·계정·외부 라이브러리 없이 정적 파일 3개(`index.html`, `style.css`, `app.js`)로만 동작하며, 모든 계산은 브라우저 안에서만 처리됩니다.

A free, mobile-friendly construction calculator web tool for the jobsite. It runs entirely as static files with no server, account, or external library — every calculation stays in your browser.

**Live site:** https://bulri107-png.github.io/site-calc/

## 계산기 (Calculators)

1. **콘크리트 물량·할증 (Concrete volume & waste)** — 가로×세로×높이 또는 면적×두께 입력, 할증률(철근콘크리트 1% / 무근 2% 프리셋), 레미콘 대수(기본 6㎥/대)와 마지막 차 적재량·여유 계산
2. **철근 단위중량·중량 (Rebar weight)** — KS D 3504:2021 이형철근 D10~D32 단위중량, 본수·1본 길이·할증률(이형 3% / 원형 5%)로 총 길이·총 중량(kg/ton) 계산
3. **평 ↔ ㎡ · 개구부 공제 (Pyeong ↔ ㎡ & openings)** — 1평 = 3.305785㎡ 양방향 변환, DA·PS·창호 등 개구부를 여러 개 입력해 순면적과 측면 마구리 길이(둘레 합) 계산
4. **일할 급여 · 연장·휴일 (Prorated pay & overtime)** — 월급 × 근무일수 ÷ 해당 월 일수, 시급 기준 연장·휴일 1.5배 간이 계산

## 기능 (Features)

- 모바일 한 손 조작에 맞춘 하단 탭 UI, 다크/라이트 테마
- 계산 결과 복사, 최근 계산 이력 저장(이 브라우저의 localStorage에만 저장)
- SEO 메타 태그·FAQ·구조화 데이터(JSON-LD) 포함

## 참고 (Notes)

- 계산 결과는 참고용입니다. 실제 물량·중량·급여는 설계도서, 시방서, 표준품셈, 회사 급여 규정에 따라 달라질 수 있습니다.
- Calculations are for reference only. Always confirm actual quantities, weights, and pay with the applicable drawings, specifications, and company rules.
