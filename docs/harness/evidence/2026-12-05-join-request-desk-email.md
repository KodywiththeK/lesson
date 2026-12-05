# 2026-12-05 가입 요청 알림: 데스크 수신과 메일 설정

## 배경과 결정

- 원장 답변(2026-12-05): 가입 요청 알림을 데스크도 받고, 설정에서 메일로도 받을 수 있게.
- Kody 결정: 데스크는 **알림만**, 승인은 지금처럼 원장만.
- 운영 기록으로 확인한 사실: 12/2 가입 요청 1건은 원장 알림함 기록·푸시 발송·열람·승인까지 정상이었다(대기열·발송 응답·알림함 기록 조회). 아침 브리핑 푸시도 정상 수신.

## 변경

- 도메인 `notification-settings.ts`: `pushJoinRequest` 받는 역할 원장·데스크, 새 설정 `emailJoinRequest`(메일, 원장·데스크, 기본 꺼짐).
- 도메인 `notification-dispatch.ts`: 가입 요청 문구를 역할별로(`joinRequestCopy`) — 원장은 승인 화면, 데스크는 알림함 + "원장님께 승인을 요청해 주세요". `resolvePushRecipients`에 설정 항목 인자를 더해 메일 받는 사람도 같은 규칙(역할·설정·본인 제외)으로 고름. `buildJoinRequestEmail`(신청자 이름 HTML 이스케이프).
- 발송기 `dispatch-outbox.ts`: 가입 요청만 역할별로 나눠 알림함·푸시, 그 뒤 메일을 켠 사람에게 Resend로 메일. 메일 실패는 건수만 세고 사건은 완료로 둔다(다시 돌리면 푸시가 중복되므로). 발송 라우트에 메일 발송기·`APP_BASE_URL` 연결.
- 설정 화면: 받는 주소·테스트 메일 칸은 아침 메일 항목에만.
- DB `20261205200000_join_request_desk_email.sql`: `notification_preferences.email_join_request`(기본 false), 설정 읽기·받는 사람 목록·저장 RPC 3개 재정의(최신 `20261130000200`·`20261128000000` 정의 + 새 칸). 저장은 새 인자를 비우면 기존 값 유지(이전 앱 호환).

## Red → Green

- 역할별 설정 항목, 기본 꺼짐, 데스크 문구·주소, 발송기의 역할별 발송·메일 대상·메일 실패 처리, API 읽기·저장 인자 테스트가 실패하는 것을 확인한 뒤 구현.
- SQL 계약 테스트 `join-request-desk-email-contract.test.ts`.

## 검증

- `pnpm verify`(lint·typecheck·단위 2,897개 이상) 통과.
- 로컬 Supabase(`db reset --local`) 트랜잭션 시나리오: 기본값 false → 저장 true → 이전 앱(9개 인자)으로 저장해도 true 유지 → 로그인 사용자의 받는 사람 목록 호출 거부 → 서비스 권한으로 역할별 값 확인.

## 품질

- 가독성: 가입 요청 문구는 `joinRequestCopy` 한 곳, 메일과 푸시가 같이 쓴다.
- 예측 가능성: 메일 받는 사람은 푸시와 같은 `resolvePushRecipients` 규칙. 결과는 항상 `processed·failed·emails·emailFailures`.
- 응집도: 누가 받는지는 도메인 설정 목록, DB는 설정 칸만.
- 결합도: 메일은 알림함·푸시 경로(`createNotify`)와 분리. 가입 요청만 메일이 있어 발송기 안의 작은 함수로 둠.
- simplify 결과(2갈래 × 2관점): 문구 helper로 가짜 날짜 호출 제거, 메일 대상 필터를 도메인 함수로(본인 제외 포함), 받는 사람 한 번만 기다림, 역할별 묶음은 가입 요청만, 결과 모양 고정. 남김: `buildPushPayload`의 역할 기본값(owner) — 다른 사건은 역할과 무관해 기본값 유지.

## 남은 위험

- 운영 DB 적용 전. 적용 전 운영 `get_my_notification_preferences`·`list_notification_recipients`(20261130000200)·`set_my_notification_preferences`(20261128000000) 본문 md5 확인.
- 앱이 DB보다 먼저 배포되면 설정 저장이 새 인자 때문에 실패할 수 있다 → **migration 적용 후 병합**.
- 메일 실제 발송은 운영 Resend 설정(`RESEND_API_KEY`, `MAIL_FROM`)을 쓴다. 아침 메일이 오고 있어 설정은 있다.
