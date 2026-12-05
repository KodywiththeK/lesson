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

## 검수 결과

| 단계 | 찾은 것 | 고친 것 | 남긴 것(이유) |
| --- | --- | --- | --- |
| 정리 패스(`/simplify`) | 가짜 날짜로 문구 재사용, 메일 대상 필터 중복(본인 제외 누락), 받는 사람 이중 대기, 모든 사건 역할 분할, 결과 모양 들쭉날쭉 | 전부 반영(위 '품질') | `buildPushPayload` 역할 기본값 — 다른 사건은 역할 무관 |
| 코드 리뷰(`/code-review`, high) | 7건: ① 푸시 실패 시 메일 미발송 ② 완료 기록 실패·재시도 시 메일 중복 ③ 메일 동시 발송으로 한도 초과 ④ 앱이 DB보다 먼저 배포되면 설정 저장 실패 ⑤ 역할 그룹 하나 실패 시 다른 역할 푸시 중복(기존 구조) ⑥ 데스크 알림함 링크가 알림함 자신 ⑦ 메일 실패 이유 유실 | ①② 메일은 첫 시도에만, 푸시 성공 여부와 무관하게 보냄 ③ 한 통씩 차례로 ⑥ 데스크는 대시보드로 ⑦ 실패 이유 보존 + `APP_BASE_URL` 형식 오류가 다른 발송을 막지 않게(리드 재확인 중 추가 발견). 회귀 테스트: `dispatch-outbox.test.ts` '가입 요청 메일' 묶음 4개, `notification-dispatch.test.ts` 데스크 주소 | ④ 절차로 막음: migration 적용 후 병합(PR 본문·배포 전 검토 F). ⑤ 기존 알림함 기록 중복 방지 구조의 한계 — 백로그 D-11 |

## 남은 위험

- 운영 DB 적용 전. 적용 전 운영 `get_my_notification_preferences`·`list_notification_recipients`(20261130000200)·`set_my_notification_preferences`(20261128000000) 본문 md5 확인.
- 앱이 DB보다 먼저 배포되면 설정 저장이 새 인자 때문에 실패할 수 있다 → **migration 적용 후 병합**.
- 메일 실제 발송은 운영 Resend 설정(`RESEND_API_KEY`, `MAIL_FROM`)을 쓴다. 아침 메일이 오고 있어 설정은 있다.
