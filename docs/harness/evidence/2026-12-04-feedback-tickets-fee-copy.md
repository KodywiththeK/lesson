# 2026-12-04 학원 피드백: 복사 문구 시간, 회차권 정렬·폰 카드, 레슨비 반영 시점

## 배경과 결정 (Kody)

| 피드백 | 결정 |
| --- | --- |
| 레슨원생 검색 복사 문구에 레슨 시간 | `12/2 (수) 16:00 - 1/4`처럼 시작 시간만 |
| 회차권 등록일 정렬 | 정렬 선택(이름순 기본·등록일 최신순·오래된순) |
| 폰에서 정보가 너무 나열됨 | 회차권 먼저 고치고 나머지 목록은 자동 개발(D-8, '이번 주 순서' 1번) |
| 레슨비 바꿨는데 학원 고정 수입에 안 들어감 | 저장할 때 고르기: 이번 달부터(이번 달 입금 전 기록 갱신, 입금 완료 달은 그대로) / 다음 달부터 |
| 현관 번호 입력 출석 | 로드맵 F11, F1 다음 설계안 |
| 계좌 연동·월 비용 | 조사 보고서 `docs/auto-dev/designs/F5-bank-research.md` |

## 변경

- 복사 문구: `PrivateLessonSearchResultScheduleItem.startTime`(서울 HH:mm), 같은 날은 시간순.
- 회차권 정렬: `LessonTicketListFilters.sort`, `buildListView`의 `getSortValue`·`sortDirection` 재사용, 조회 키에 정렬 포함, 초기화하면 이름순.
- 폰 짧은 카드: 공용 `Table mobileLayout="compact"` + `TableCell mobile`(`title`·`subtitle`·`aside`·`third`·`half`·`full`), CSS는 `globals.css` 767px 이하 6칸 그리드. 회차권 목록에 적용, 서비스 회차가 없으면 유료·서비스 내역 줄 숨김. 폰 필터는 두 선택 칸을 나란히.
- 레슨비 반영 시점: 원생 수정에서 학원레슨 레슨비가 바뀌면 "레슨비 반영 시점" 라디오(고르기 전 저장 불가). DB `20261204000000_student_fee_applies_this_month.sql`: `private.apply_student_fee_to_current_month`(이번 달 입금 전 기록을 월 기록 생성과 같은 계산으로 갱신, 감사 `tuition.fee_synced`), `update_student_with_contacts` 재정의(최신 `20261030020933` + `fee_applies_from='this_month'` 처리, `fee_paid_month_kept` 반환). 저장 뒤 입금 완료라 그대로 둔 경우 안내.
- 공용 `RadioCardOption`(회차권 삭제 창과 함께 사용), `ListFilterSelect includeAll`.
- 문서: functional-spec, acceptance-scenarios, traceability-matrix, decision-log, design-system, roadmap(F11), dev-backlog(D-8 우선), F5 조사 보고서.

## Red → Green

- 복사 문구 시간 테스트가 시간 없음으로 실패 확인 후 구현.
- 회차권 정렬 도메인 테스트(등록일 순이 이름순으로 나옴), 화면 테스트(정렬 칸 없음) 실패 확인 후 구현.
- 표 `compact` 속성 테스트, 회차권 행 `data-mobile` 배치 테스트 실패 확인 후 구현.
- 레슨비 반영 시점: 상태 빌더(`feeAppliesFrom` 없음), 수정 폼(라디오 없음), API(`fee_applies_from` 없음) 테스트 실패 확인 후 구현. SQL 계약 테스트 추가.

## 검증

- `pnpm verify`: lint·typecheck 통과, 315파일 2,830개 통과(정리 뒤 영향 테스트 330개 재통과).
- `pnpm test:e2e` 55개 통과. `home.spec` 회차권 폭별 배치는 폰 짧은 카드라 767px 이하 1열로 기대값을 바꿨다. `responsive-lists` 회차권(PC 표·태블릿 행·폰 카드 같은 값·액션) 통과.
- 스크린샷(데모, 375·768·1280): 폰 카드 2장 기준 페이지 높이 1,667px → 1,406px, 카드마다 11줄 → 제목 줄 + 3칸 두 줄 + 입금·관리. 태블릿·PC는 정렬 칸 외 그대로.
- 로컬 Supabase(`db reset --local`, 새 migration 포함 전체 적용) 트랜잭션 시나리오 후 되돌림:
  - 이번 달부터: 미입금 15만 → 16만(감사 기록 1건), 할인 1만 원생은 18만 레슨비 → 금액 17만(할인 유지).
  - 입금 완료 달: 그대로, `fee_paid_month_kept: true`.
  - 다음 달부터: 이번 달 그대로.
  - 선생님 역할 저장 거부, 반영 함수 직접 호출 거부.

## 품질

- 가독성: 반영 시점 판단은 `hasInstrumentFeeChange`·`getInstrumentFeeTimingError` 두 함수, 저장 값은 `buildEnrollmentChanges` 한 곳. 폰 카드는 칸마다 자리 이름 하나.
- 예측 가능성: 반영 시점은 기본값 없이 꼭 고른다. 서버는 원생 저장과 같은 트랜잭션에서 반영하고 결과를 돌려준다.
- 응집도: 월 기록 계산 규칙은 서버, 화면은 선택만. 폰 배치는 공용 표 부품과 CSS에 모았다.
- 결합도: 기존 저장 내부 함수·할인 동기화 트리거는 건드리지 않고 바깥 함수만 재정의.
- simplify 결과(4갈래): 반영 함수에 원생 id를 넘겨 중복 조회 제거, 달 계산 한 번, 잠근 행의 상태 재검사 제거, `Table` 기본값 타입 제거, CSS `::before` 선택자 합침·우선순위 주석, 서비스 회차 값 한 번 계산, 라디오 카드 공용 부품(`RadioCardOption`), 정렬 칸을 `ListFilterSelect`로. 남김: ① 월 기록 금액 계산(소개 할인 상한·라벨)이 생성·할인 트리거·새 함수 세 곳에 있다 — 운영에 적용된 함수를 다시 만들어야 해 다음 정리로(새 함수는 생성 계산과 같게 맞춤). ② 레슨비와 할인을 함께 바꾸면 할인 트리거가 먼저 한 번, 새 함수가 다시 한 번 계산한다(최종 값은 새 함수 기준으로 맞고 감사 기록이 2건) — ①과 함께 하나의 동기화로 합친다. ③ 정렬 변경 때 목록을 다시 받아오는 것은 기존 목록 방식 그대로(학원 하나 규모라 효과 작음).

## 남은 위험

- 운영 DB 적용 전. 적용 전 운영 `update_student_with_contacts` 본문 md5가 `20261030020933` 정의와 같은지 확인한다. 적용 전에 앱만 배포되면 `fee_applies_from`은 서버가 무시하고 기존 동작(다음 달부터)이 된다.
- 지난 달 미입금 기록은 바꾸지 않는다(결정 범위 밖).
- 초대링크 가입 신청 알림 미수신: 코드 경로(가입 신청 → 대기열 → 발송기 → 알림함·푸시)는 이상 없음. 운영 데이터 확인이 필요하다(아래 Kody 확인 항목).
