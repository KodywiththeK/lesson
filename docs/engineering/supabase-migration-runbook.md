# Supabase DB 마이그레이션 실행 Runbook

## 목적

이 문서는 이 프로젝트에서 원격 Supabase DB에 migration을 적용하는 표준 절차다. 매번 연결 방법을 추측하지 않고, 현재 repo와 도구 상태에 맞는 경로를 우선순위대로 사용한다.

## 기본 원칙

- DB migration은 실제 데이터를 바꾸는 작업이므로 사용자가 명시적으로 요청했을 때만 적용한다.
- `entity_memos` 삭제, 결제/급여/권한 변경, 컬럼 삭제처럼 되돌리기 어려운 변경은 migration SQL을 먼저 읽고 삭제/변경 범위를 사용자 요청과 대조한다.
- `.env.local`의 공개 키(`NEXT_PUBLIC_*`)는 DB migration에 사용할 수 없다.
- 비밀값은 터미널 출력, 문서, evidence, 채팅에 노출하지 않는다.
- Supabase CLI 명령은 실행 전 `--help`로 현재 옵션을 확인한다.
- Supabase MCP가 사용 가능하면 원격 DDL 적용은 MCP의 `apply_migration`을 우선 사용한다.

## 이 프로젝트의 현재 기준

- Supabase project ref: `zkzqmqtzzlgljkuctpbn`
- project ref 파일: `supabase/.temp/project-ref`
- 앱 실행 환경변수: `.env.local`의 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- 현재 CLI 버전 확인 명령: `pnpm supabase --version`
- CLI advisor 주의: Supabase CLI `2.81.3+`가 아니면 `supabase db advisors`를 신뢰 경로로 쓰지 않는다.

## 로컬 DB로 migration 실행 검증 (2026-11-14)

운영 DB에 적용하기 전에 Docker 위 로컬 Supabase에서 migration 전체와 seed를 실제로 실행해 본다.

- 준비: Docker Desktop 실행(로그인만 하면 된다). Supabase CLI는 설치하지 않고 `npx -y supabase@3.1.0`로 실행한다.
- 시작(DB·Auth만, 다른 서비스 제외):
  `npx -y supabase@3.1.0 start -x realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`
  - 처음 한 번은 Postgres 이미지(약 1~2GB)를 내려받는다. 시작하면 `supabase/migrations` 전체와 `supabase/seed.sql`이 적용된다.
- 다시 처음부터: `npx -y supabase@3.1.0 db reset --local`. 끄기: `npx -y supabase@3.1.0 stop --no-backup`.
- SQL 확인: `docker exec -i supabase_db_mingyu psql -U postgres`. 역할별 확인은 `select set_config('request.jwt.claims', '{"sub":"<user id>","role":"authenticated"}', false); set role authenticated;`처럼 사용자를 바꿔 RPC를 부른다.
- CLI v2.122+/v3는 migration 파일을 트랜잭션으로 감싸지 않는다. `LOCK TABLE`처럼 트랜잭션이 필요한 문장은 파일 안에 `begin;` … `commit;`을 직접 둔다. 이 때문에 `20261028073720_lesson_ticket_cancellation_history.sql`에 내용 변경 없이 트랜잭션 경계만 더했다(2026-11-14 사용자 승인). 이 파일은 그때까지 운영에 적용되지 않은 상태였고, 2026-11-14 피드백 migration과 함께 처음 적용했다.
- `supabase/config.toml`은 CLI v3 형식이다(`[inbucket]` → `[local_smtp]`, `auth.sms.enable_signup` → `auth.sms.enabled`).
- `seed.sql`은 원장 권한이 필요한 trigger(선생님 계정 연결 등) 때문에 데모 원장으로 `request.jwt.claims`를 지정해 실행하고 끝에서 해제한다. 개인레슨 일정은 회차권(입금완료)과 등록 이력보다 뒤에 넣는다.

## 2026-12-01 개인레슨 일정 수정에서 반 회차 나누기·되돌리기 — 2026-12-01 운영 적용 완료

- 파일: `20261202200000_private_lesson_half_split_from_edit.sql`
  - `lesson_ticket_splits.lesson_event_id` 추가, `guard_private_lesson_reservation` 재정의(반 회차 여부는 설정이 켜졌을 때만 변경)
  - 새 함수: `split_private_lesson_session`, `merge_private_lesson_session`(시간·선생님 수정까지 한 트랜잭션), `private.set_private_lesson_half_session`
- 적용 결과(2026-12-01)
  - 적용 전: 운영 `guard_private_lesson_reservation` 본문 md5가 기준 migration(`20261202100000`)과 같음을 확인. `--dry-run` 대상 1건.
  - 적용 후(읽기 전용 조회): 원격 이력 마지막 `20261202200000`. 칸 추가, 예약 검사에 설정 반영, 나누기·되돌리기는 `authenticated`만 실행·`anon` 불가, 내부 함수는 `authenticated` 실행 불가. 반 회차 수업 0건(데이터 변경 없음).

## 2026-12-01 회차권 반 회차 나누기 — 2026-12-01 운영 적용 완료

- 파일: `20261202100000_lesson_ticket_half_split.sql`
  - `lesson_ticket_splits` 표(RLS 켬, 원장·데스크 조회, 쓰기는 RPC만), `lesson_events.ticket_half_session`
  - 다시 만든 함수: `private_lesson_grant_available_count`, `guard_private_lesson_reservation`, `assign_private_ticket_usage`, `lesson_ticket_refund_context`, `calculate_verified_payroll_breakdown`, `get_private_lesson_availability`(반환 칸 추가로 drop 후 생성)
  - 새 함수: `private_lesson_grant_half_counts`, `private_lesson_grant_half_available_count`, `pick_private_lesson_half_grant`, `split_lesson_ticket_sessions`
- 적용 결과(2026-12-01)
  - 적용 전: 다시 만드는 운영 함수 6개 본문 md5가 기준 migration(`20261114000300`, `20261114000600` 2개, `20261027144316`, `20261114000500`, `20261028055929`)과 모두 같음을 확인. `--dry-run` 대상 1건.
  - 적용 후(읽기 전용 조회): 원격 이력 마지막 `20261202100000`. 표·RLS·칸 생성, 급여·환불·차감·예약 함수에 반 회차 반영. 나누기·예약 가능 조회는 `authenticated`만 실행, `anon` 불가, 내부 계산 함수는 `authenticated` 실행 불가. 반 회차 수업 0건(데이터 변경 없음).
  - 적용과 화면 배포 사이: 옛 화면은 예약 가능 조회의 새 칸을 무시하고, 새 칸 기본값(false)으로 수업을 등록하므로 그대로 동작한다.

## 2026-12-01 원생 요일 변경 적용일 — 2026-12-01 운영 적용 완료

- 파일: `20261202000000_student_schedule_effective_date.sql`
  - `student_instruments.schedule_effective_from` 추가
  - `update_student_profile_from_date`: 시간표가 그대로면 다시 만들지 않음, 바뀌면 적용일은 오늘 이후만, 미래 적용일이면 옛 시리즈를 전날까지 유지, 적용일 기록
- 적용 결과(2026-12-01)
  - 적용 전: 운영 함수 본문 md5가 기준 migration(`20261020090600`)과 같음을 확인. `--dry-run` 대상 1건.
  - 적용 후(읽기 전용 조회): 원격 이력 마지막 `20261202000000`. 칸(date) 추가, 함수에 `v_schedule_changed` 반영, `authenticated` 직접 실행 불가 유지, 기존 행의 적용일은 모두 비어 있음(데이터 변경 없음).

## 2026-12-01 학원레슨 다른 달 이동 — 2026-12-01 운영 적용 완료

- 파일: `20261201100000_cross_month_lesson_move.sql`
  - `move_academy_lesson_event`: 같은 달 검사 제거, null 시간 = 시간 미정, 달이 바뀌면 원래·옮길 달 급여 지급 완료 검사
  - `update_private_lesson_event`: 달이나 선생님이 바뀌면 원래·새 급여 달 지급 완료 검사
  - `private.assert_salary_month_open`: 공통 검사(`authenticated` 실행 불가)
- 적용 결과(2026-12-01)
  - 적용 전: 운영의 두 함수 본문 md5가 기준 migration(`20261016090000`, `20261026130428`)과 같음을 확인. `--dry-run` 대상 1건.
  - 적용 후(읽기 전용 조회): 원격 이력 마지막 `20261201100000`. 검사 함수 1개, 이동 함수에서 같은 달 문구 없음, 두 RPC 모두 지급 검사 포함. `authenticated`는 이동 RPC 실행 가능·검사 함수 실행 불가, `anon`은 이동 RPC 실행 불가.
- CLI 3.x 메모: `db push`·`migration list`·`db query`는 기본이 로컬이다. 운영은 `--remote=<project-ref>`를 붙이고, 조회는 `db query --read-only`를 쓴다.

## 2026-11-30 원천징수 미포함 지급 · 알림 받을 메일 — 2026-11-30 운영 적용 완료

- 파일
  - `20261130000100_payroll_withholding_exempt.sql`: `private.mark_salary_settlement_paid_without_breakdown`를 운영 정의 그대로 다시 만들고, 세금 검사만 "3.3% 내림 또는 0원"으로 바꿨다. 적용 전 운영·로컬 정의 md5가 같음을 확인했다.
  - `20261130000200_notification_email.sql`: `notification_emails` 표(RLS 켬, 권한 회수), 받는 주소 규칙(확인된 알림 메일, 없으면 로그인 메일), 변경 요청·확인·되돌리기 RPC
- 적용 결과(2026-11-30)
  - `--dry-run` 대상 2건 확인 후 적용. 원격 이력 85건, 마지막 `20261130000200`
  - 세금 검사 반영. `authenticated`는 내부 지급 함수·확인 함수·알림 메일 표에 접근할 수 없다. `service_role`만 확인 함수를 실행한다. 변경 요청 RPC는 `authenticated` 실행 가능.

## 2026-11-30 기존 원장 대표 메일 교체 — 2026-11-30 운영 적용 완료

- 파일: `20261130000000_legacy_owner_kakao_email.sql`
  - 기존 데모 원장(`11111111-...`)의 대표 메일이 아직 `owner@lesson.local`이면 연결된 카카오 메일로 바꾼다. 다른 계정이 같은 메일을 쓰면 바꾸지 않는다. 비밀번호·이메일 identity는 건드리지 않는다.
- 적용 결과(2026-11-30)
  - 적용 전 읽기 전용 확인: 카카오 identity 1건, 같은 메일을 쓰는 다른 계정 0건. `--dry-run` 대상 1건.
  - 원격 이력 83건, 마지막 버전 `20261130000000`. 대표 메일 도메인이 `naver.com`으로 바뀌었고 메일 확인 상태 유지.
- `db reset --local`에서는 시드보다 먼저 실행돼 대상 계정이 없으므로 아무것도 바꾸지 않는다.

## 2026-11-28 알림 보완 migration — 2026-11-28 운영 적용 완료

- 파일: `20261128000000_notification_improvements.sql`
  - 방해 금지 설정 열 추가
  - 설정·받는 사람 RPC: 반환 열 추가. drop 후 다시 만든다.
  - 트리거: 오늘·내일 범위와 `actorId`
  - `notification_receipts` 표와 알림함 RPC
  - 미룬 알림 조회, 발송 호출 조건, 정리 작업
- 적용 결과(2026-11-28)
  - CLI `db push --remote=<ref> --dry-run`으로 대상 1건만 확인하고 적용했다.
  - 원격 이력 82건, 마지막 버전 `20261128000000`
  - `notification_receipts`와 방해 금지 열 3개가 있다.
  - 레슨 변경 트리거에 내일 범위가 반영됐다.
  - `claim_due_deferred_receipts`는 `authenticated` 실행 권한이 없다.
  - 앱 배포 전에 적용했다.
- 적용 순서: **DB를 먼저 적용하고 앱을 배포한다.** 설정 저장 RPC의 새 인자는 기본값이 있어서, 이전 앱이 6인자로 불러도 그대로 동작한다(로컬에서 확인).
- 로컬 검증: `db reset --local`로 전체 적용한 뒤, 롤백 트랜잭션에서 아래를 확인했다.
  - 알림함 RPC가 본인 것만 보이고, 표를 직접 읽으면 거부된다.
  - 학원별 안 읽은 수와 읽음 처리
  - 6인자 저장 후에도 방해 금지 값이 유지된다.
  - 미룬 알림을 한 번만 가져간다.
  - 같은 `source_key`는 한 번만 기록된다.
  - 내일 레슨 삭제 트리거에 `actorId`가 담기고, 3일 뒤 레슨은 제외된다.

## 2026-11-27 오늘 할 일 모달 처리·연락처 migration — 2026-11-27 운영 적용 완료

- 파일: `20261127000000_daily_task_actions.sql`. `private.daily_task_source`에 처리용 id·시간·정규 요일과 학생 대표 연락처·상담 전화번호를 더한다. 연락처는 원장·데스크 범위만 채운다.
- 로컬 검증: Docker 로컬 Supabase에서 `db reset --local`로 전체 적용 후, 롤백 트랜잭션에서 범위별로 실행해 필드를 확인했다.
- 적용 결과(2026-11-27): CLI `db push --remote=<ref> --dry-run`으로 대상 1건만 확인 후 적용. 원격 이력 81건이 로컬과 일치하고 마지막 버전은 `20261127000000`이다. 앱 배포 전에 적용했다(새 필드가 없으면 보강·재등록 처리 창이 열리지 않기 때문).

## 2026-11-19 오늘 할 일·알림 migration — 2026-11-26 운영 적용 완료

- 대상: `20261119000000_daily_tasks.sql`, `20261119000100_notification_settings.sql`, `20261119000200_notification_outbox.sql`(pg_net 확장 포함), `20261119000300_morning_brief.sql`. 이 기기에 Docker가 없어 로컬 DB 실행 검증은 하지 못했고, 대신 각 파일을 `begin;`…`commit;`으로 감싸 중간 실패 시 파일 전체가 되돌아가게 했다.
- 적용 결과(2026-11-26): CLI `db push --remote=<ref> --dry-run`으로 대상 4건만 확인 후 적용. 원격 이력 80건이 로컬과 일치하고 마지막 버전은 `20261119000300`이다.
- 적용 후 읽기 전용 확인: 새 테이블 5개 RLS on, `pg_net` 설치, 트리거 3개, cron `notification-dispatch`(매분)·`morning-brief`(`0 23 * * *`) 등록, `authenticated`는 `get_daily_task_source`만 실행 가능하고 서버 전용 RPC·`push_subscriptions` 직접 조회 불가, `service_role`은 `claim_notification_outbox` 실행 가능. Vault 비밀값(`app_base_url`, `cron_secret`)은 아직 없어 크론은 호출을 건너뛴다.
- 읽기 전용 계정은 private 함수 실행 권한이 없어 원천 함수의 실제 실행은 확인하지 못했다. 배포 후 원장 계정으로 대시보드 '오늘 할 일'이 오류 없이 뜨는지 확인한다.
- 순서: migration 적용 → `main` push(Vercel 배포). 새 앱은 `get_daily_task_source`를 부르므로 migration이 먼저다. 옛 앱은 새 함수를 쓰지 않아 영향이 없다.
- 운영 설정: `docs/engineering/notifications-operations.md`.

## 2026-11-17 카드 수수료·회차권 납입일 미정 migration — 2026-11-17 운영 적용 완료

- 적용 결과(2026-11-17): CLI `db push --remote=<ref> --dry-run`으로 대상 2건만 확인 후 적용. 원격 이력 75건이 로컬과 일치하고 마지막 버전은 `20261117000100`이다. 이어서 `main` push(`837ea11`)로 Vercel 운영 배포했다. 옛 4인자 입금 RPC 정리는 아래 `20261117000200`으로 한다.

- 대상: `20261117000000_card_fee.sql`, `20261117000100_lesson_ticket_due_on_later.sql`. 로컬 DB에 적용하고 역할별 시나리오를 확인했다(evidence `2026-11-17-card-fee-ticket-due-later.md`).
- 순서: migration 적용 → 새 앱 배포. 새 앱은 6인자 입금 RPC(`mark_fixed_income_snapshot_paid`, `mark_lesson_ticket_paid`), `card_fee_rates`, `set_lesson_ticket_due_on`을 쓰므로 migration이 먼저다. 옛 4인자 입금 RPC와 옛 등록 경로는 그대로 두어 적용 직후 옛 앱도 동작한다(수수료 없이 기록, 납입일은 등록일).
- 후속 `20261117000200_drop_legacy_paid_rpcs.sql`(2026-11-17 운영 적용 완료: dry-run으로 이 1건만 확인 후 적용, 원격 이력 76건·마지막 `20261117000200`, public에는 6인자만 실행 가능하고 private 두 함수는 `authenticated` 실행 권한 없음을 확인): 새 앱 배포(`837ea11`) 확인 뒤 적용한다. 옛 4인자 `mark_fixed_income_snapshot_paid`·`mark_lesson_ticket_paid`를 본문 그대로 private(`*_without_card_fee`)으로 옮겨 앱 사용자 실행 권한을 회수하고, 6인자가 옮긴 함수를 부르게 다시 만든다. 남아 있으면 직접 호출로 카드사 필수 검사를 건너뛸 수 있기 때문이다. 앱은 6인자에 수수료 인자를 항상 `null`로라도 보내므로 영향이 없다. 적용 뒤 확인: 두 private 함수의 `has_function_privilege('authenticated', ..., 'execute')`가 false이고 public에는 6인자만 남는다.
- 되돌릴 때: 새 표·칸·함수만 추가하고 기존 RPC 동작은 바꾸지 않는다(10인자 등록 RPC만 `p_due_on = null` 처리를 더함). `lesson_ticket_grants.due_on`의 not null 해제는 미정 회차권이 생긴 뒤에는 되돌릴 수 없으니 미정 행을 먼저 정리한다.

## 2026-11-14 학원 피드백 migration — 2026-11-14 운영 적용 완료

- 적용 결과(2026-11-14): CLI `db push --remote=<ref> --include-all`로 `20261028073720`(이전부터 미적용)과 `000000`~`000500`을 먼저 적용하고, `main` push로 Vercel 운영 배포(`60f3d49`) 성공과 배포 번들에 `credit_authorized` 참조가 없음을 확인한 뒤 `000600`을 적용했다. 적용 전 운영 외상 일정·기록 0건, 합쳐진 이전 회차권 4건. 적용 후 원격 이력 73건이 로컬과 모두 일치하고 마지막 버전은 `20261114000600`이다. `db push`는 대기 migration을 한 번에 적용하므로 `000600` 파일을 잠시 작업 폴더 밖으로 옮겨 두고 앞의 7건만 적용했다.
- 대상: `20261114000000`~`20261114000600` 7개. 로컬 DB에서 전체 적용과 시나리오를 확인했다(evidence `2026-11-14-academy-feedback-batch1.md`).
- 순서: `20261114000000`~`000500` 적용 → 새 앱 배포 → `000600` 적용. 새 앱은 새 RPC(`register_book_releases`, 10인자 `register_lesson_ticket`, 입금 상태 RPC)와 `payment_status`·`legacy_merged` 칸을 쓰므로 `000500`까지가 배포보다 먼저여야 한다. 그 사이 옛 앱에서는 환불·취소한 회차권이 지워지지 않고 잔여 0 행으로 남아 보이고 다시 처리하면 "이미 환불되었거나 취소된 회차권입니다."로 거부된다. 적용과 배포 사이 간격을 짧게 둔다.
- `20261114000600_drop_private_lesson_credit.sql`은 `lesson_events.credit_authorized` 칸을 지운다. 지금 배포된 앱이 이 칸을 읽고 있으면 오류가 나므로 **새 앱을 먼저 배포한 뒤** 마지막에 적용한다.
- 적용 전 운영에서 확인: `select count(*) from public.lesson_events where credit_authorized;`, `select count(*) from public.private_lesson_credits;`. 하나라도 0이 아니면 migration이 멈추므로 정리 방법을 먼저 정한다.
- `20261114000500_payroll_exclude_cancelled_tickets.sql`(급여 단가에서 취소 회차권 제외)은 독립적이라 앱 배포와 순서 관계가 없다. 환불 회차권으로 환불 전에 수업한 회차는 원래 단가로 계속 계산된다.

## 권장 경로: Supabase MCP로 적용

MCP 도구가 보이면 이 경로를 먼저 사용한다.

1. 관련 Supabase 기준 확인
   - Supabase skill을 읽는다.
   - `https://supabase.com/changelog.md` 또는 changelog 검색으로 schema/Data API/RLS 관련 breaking change를 확인한다.

2. 로컬 migration 파일 확인
   - `supabase/migrations/<timestamp>_<name>.sql`을 읽는다.
   - 삭제, 제약 제거, RLS, grant, trigger, function 변경을 따로 확인한다.
   - public table을 앱에서 `supabase-js`로 접근한다면 필요한 role에 명시적 `grant`가 있는지 확인한다.

3. 프로젝트 ID 확인
   - `supabase/.temp/project-ref`가 있으면 그 값을 `project_id`로 사용한다.
   - 없거나 값이 의심스러우면 추측하지 말고 사용자에게 프로젝트 ref를 질문한다.

4. migration 적용
   - MCP `apply_migration`을 사용한다.
   - `name`은 timestamp 없는 snake_case 이름을 사용한다.
   - `query`는 로컬 migration SQL 전체를 그대로 사용한다.

5. 원격 history 확인
   - MCP `list_migrations`로 적용된 migration 이름과 version을 확인한다.
   - MCP가 원격 history에 기록한 timestamp가 로컬 파일명과 다르면 먼저 **의존 migration의 순서**를 대조한다. 이름만 바꾸면 선행 migration보다 앞서 실행되는 경우에는 로컬 파일을 이동하지 않는다.
   - 순서가 유지되는 경우에는 로컬 파일명을 원격 version에 맞춘다. 순서가 깨지는 경우에는 적용된 SQL과 원격 이력 한 건을 검증한 뒤 공식 CLI `migration repair --help` 절차로 **이력 버전만** 정렬한다. 이력 복구가 승인·검증되기 전에는 `db push`로 같은 SQL을 재적용하지 않는다.

6. SQL 검증
   - MCP `execute_sql`로 실제 schema를 확인한다.
   - 최소 확인 항목:
     - 새 컬럼 존재 여부
     - 제거해야 하는 제약/table이 사라졌는지
     - 새 FK/index/trigger/policy 존재 여부
     - 필요한 `grant` 존재 여부

7. 앱 검증
   - schema contract 테스트를 실행한다.
   - 변경된 API 테스트를 실행한다.
   - 영향이 큰 변경이면 관련 UI 테스트, `pnpm build`, E2E를 실행한다.

8. evidence 기록
   - 적용한 remote migration version
   - SQL 검증 결과
   - 실행한 테스트 명령과 결과
   - advisor를 못 돌렸다면 이유
   - 남은 위험

## CLI fallback: 로그인된 linked project

MCP가 없고 Supabase CLI 로그인이 되어 있으면 이 경로를 사용한다.

```bash
pnpm supabase migration list
pnpm supabase db push --dry-run
pnpm supabase db push
pnpm supabase migration list
```

- `SUPABASE_ACCESS_TOKEN`이 없거나 `supabase login`이 되어 있지 않으면 실패한다.
- 실패 메시지가 access token 문제라면 같은 명령을 반복하지 않는다.
- 로그인 또는 access token 제공이 필요한지 사용자에게 묻는다.

## CLI fallback: direct DB URL

MCP가 없고 CLI 로그인도 없으면 valid Postgres connection string이 필요하다.

```bash
POSTGRES_URL_NON_POOLING=...
pnpm supabase db push --dry-run --db-url "$POSTGRES_URL_NON_POOLING"
pnpm supabase db push --db-url "$POSTGRES_URL_NON_POOLING"
```

- 권장 제공값: Dashboard의 non-pooling Postgres URL.
- `.env.local`에 넣을 때는 `POSTGRES_URL_NON_POOLING`처럼 `NEXT_PUBLIC_` 접두사를 붙이지 않는다.
- `supabase/.temp/pooler-url`은 stale password일 수 있으므로 우선 경로로 쓰지 않는다.
- URL을 출력하지 않는다. 키 존재 여부만 확인한다.
- DNS/network sandbox 오류가 나면 같은 명령을 승인 권한으로 1회 재시도한다.
- 인증 실패가 나면 비밀번호가 틀린 것이므로 반복하지 않고 사용자에게 새 URL이나 CLI 로그인을 요청한다.

## 운영 데이터 비우기와 schema reset 구분

운영·검수 데이터를 비우는 작업은 migration이나 `db reset --linked`가 아니다. schema와 migration history를 유지해야 하면 아래 절차로 **한 번만 실행하는 명시적 트랜잭션**을 사용한다. seed를 다시 넣지 않으며 실행 SQL을 migration 폴더에 두지 않는다.

1. 사용자가 삭제 범위, 유지할 Auth 계정·학원·멤버십, 백업 여부를 명시적으로 확정해야 한다.
2. 대상 project ref를 다시 확인하고, 유지 조건(예: 학원 1개·활성 원장 1명)과 유지할 ID를 읽는다. 조건이 다르면 삭제하지 않는다.
3. 삭제 전 public 업무 테이블, Auth 사용자·identity·session, Storage bucket·object, migration 개수·마지막 버전의 건수를 기록한다.
4. 짧은 `lock_timeout`·`statement_timeout`을 둔 단일 트랜잭션에서 업무 테이블을 이름으로 열거해 `TRUNCATE`한다. 보존 테이블에 닿을 수 있는 `CASCADE`는 사용하지 않는다.
5. 보존 대상이 아닌 Auth 사용자를 같은 트랜잭션에서 삭제해 profile·membership·identity·session을 FK 규칙에 따라 정리한다. 감사 trigger가 삭제 중 새 행을 만들 수 있으면 마지막에 `audit_events`를 다시 비운다.
6. 트랜잭션 안에서 유지 데이터의 사후 조건을 확인하고 어긋나면 예외로 전체 롤백한다.
7. 커밋 뒤 모든 업무 테이블 0건, 유지 Auth/profile/academy/membership 일치, Storage 건수, migration 개수·마지막 버전 불변을 다시 조회한다.
8. 원장 로그인과 원생·레슨·회차권·교재·수입 화면의 빈 상태를 확인하고, 삭제 전후 집계와 실패·재시도 내역을 evidence에 남긴다. ID·이메일·토큰 같은 민감값은 문서에 적지 않는다.

`db reset --linked`는 원격 schema를 migration 기준으로 다시 만들고 데이터도 지울 수 있으므로 이 용도로 쓰지 않는다. 개발 브랜치 전체를 재구성하는 별도 요청에만 사용한다.

## 레슨 시간표 migration 체크리스트 (2026-10-16 시리즈)

후속 `20261016090200_lesson_ticket_registration_history.sql`은 회차권 등록 이력, 범위 유일성, 역할별 권한, 기간 공백 방어를 추가한다. **2026-10-16에 운영 DB에 SQL 적용 완료**했다. 적용 전 학원·원생·악기 중복, `registered_at <> valid_from`, 등록 감사 이벤트가 2회 이상인 회차권, 연결 원장이 2건 이상인 회차권을 확인했고 모두 0건이었다. MCP가 임시 버전 `20261015224536`으로 기록했으나, 적용 SQL·기존 4건 backfill을 확인한 뒤 사용자 승인을 받아 공식 CLI `migration repair`로 `20261016090200`을 applied로 표시하고 임시 버전을 reverted로 제거했다. 순서가 깨지므로 로컬 파일명을 임시 버전으로 바꾸거나 SQL을 재적용하지 않았다. 격리 DB 역할별 실행 검증은 Docker 부재로 수행하지 못했다.

`20261016090300_preserve_lesson_ticket_expiry_on_reregistration.sql`은 재등록 시 기존 만료일을 앞당기지 않도록 등록 RPC만 재정의한다. 2026-10-16 운영 DB에 CLI `db push --dry-run`으로 이 파일 하나만 대상임을 확인한 뒤 적용했고, 원격 함수 정의에 `greatest`와 등록 이력의 최종 만료일 사용이 반영됐음을 확인했다.

**2026-10-15에 적용 완료**(CLI `db push`, 아래 기록 참고). 새 환경에 적용할 때는 아래 순서와 확인 항목을 그대로 따른다.

1. `supabase/migrations/20261016090000_lesson_schedule_workflows.sql` — `lesson_events.time_unspecified`, `monthly_memos.lesson_kind`와 새 unique 제약, `move_academy_lesson_event` 재정의, `resolve_academy_lesson_absence`, `delete_academy_lesson_event`, `cancel_private_lesson_attendance`.
2. `supabase/migrations/20261016090100_lesson_ticket_registration_and_adjustment.sql` — `register_lesson_ticket`, `adjust_lesson_ticket`.

**배포 순서(중요)**: 앱 코드가 `lesson_events.time_unspecified`와 `monthly_memos.lesson_kind` 컬럼을 select/upsert하므로 **migration을 먼저 적용한 뒤 앱을 배포한다**. 순서가 바뀌면 레슨 캘린더 조회가 PostgREST 400으로 실패해 레슨 화면 전체가 "불러오지 못했습니다"로 막힌다.

적용 전 확인:
- 기존 `monthly_memos` 행이 `lesson_kind='academy'`로 채워지는지, 옛 `(academy_id, month)` unique가 모두 제거되는지. migration은 `monthly_memos_academy_month_key`와 `monthly_memos_academy_id_month_key` 두 이름을 지우지만 `drop constraint if exists`라 다른 이름이면 조용히 건너뛴다. 적용 전에 `select conname from pg_constraint where conrelid = 'public.monthly_memos'::regclass and contype = 'u';`로 실제 이름을 확인한다.
- `absence_resolutions` 테이블·FK 이름과 `lesson-workspace.ts`의 embed 힌트가 일치하는지.
- 원격에 이미 같은 이름의 함수가 있다면 인자 시그니처가 다른지(overload 충돌).

적용 후 기록:
- 원격 migration history와 로컬 파일명 timestamp 일치 여부, 실제 함수 정의 SQL, `pnpm vitest run src/lib/supabase/schema-contract.test.ts` 결과.
- 현재 계약 테스트는 SQL 문자열 확인만 하므로 실제 DB 동작(보강 멱등, 차감 복구, 합산)은 적용 후 수동 또는 DB 테스트로 확인한다.

## 수입 관리 명세 migration (20261017090000) — 2026-10-16 적용 완료

`supabase/migrations/20261017090000_finance_income_spec.sql`을 적용했다. 이 migration 없이는 3상태·급여 지급/취소·교재 결제 완료·원장 연결이 실패하므로 **migration을 먼저 적용한 뒤 앱을 배포한다.**

포함 내용:
- `fixed_income_snapshots.status`에 `overdue`(미납) 추가, `mark_fixed_income_snapshot_overdue`(미납), `clear_fixed_income_snapshot_overdue`(미납 해제, 미납만), `mark_fixed_income_snapshot_paid`(미입금·미납에서만, 0원 거부), `mark_fixed_income_snapshot_unpaid`(입금 취소, 입금 완료만, 연결 id가 비어도 ref로 원장 삭제). 모두 owner 전용.
- `mark_salary_settlement_paid`: 선생님·월 advisory lock, 같은 달 중복 지급 거부, 보낸 등원 수업 목록이 그 선생님·그 달(한국 시간)의 실제 등원 수업 전체와 같은지 검증, 월급제·시급제 서버 재계산, 세금(3.3% 내림) 검증, 비율제는 등원 기록 존재 확인. `cancel_salary_settlement_paid`: 같은 달 지급 완료가 여러 건이어도 모두 되돌림.
- 교재: `book_releases.paid_ledger_entry_id`(FK, 기존 결제 완료 건 backfill), `complete_book_release_payment`(신규), `register_book_release`(같은 시그니처 재정의).

적용 전에 확인한 것: 원격 카탈로그로 함수 시그니처·반환 타입, `fixed_income_snapshots_status_check` 정의(`unpaid, paid`뿐), `salary_settlements` unique, `book_releases` 컬럼·trigger를 확인했고, 별도 독립 SQL 리뷰(Critical 1·Warning 3 지적을 모두 반영)를 거쳤다.

적용 기록:
- 방법: `pnpm supabase db push --dry-run`(대상이 이 파일 하나뿐) 후 `pnpm supabase db push --yes`. 원격 history `20261017090000`이 로컬 파일명과 일치한다.
- 스키마 검증(읽기 전용 카탈로그 조회): status check가 `unpaid, paid, overdue`, 함수 8종 모두 anon 실행 불가·authenticated 실행 가능, `book_releases.paid_ledger_entry_id` 컬럼과 `book_releases_paid_ledger_fk`(`on delete set null`) 존재, `mark_salary_settlement_paid`에 advisory lock·`Asia/Seoul`·비율제 가드 포함. 이어서 `notify pgrst, 'reload schema'`로 스키마 캐시를 갱신했다.
- 한계: 운영 데이터 행은 읽지 않았다(분류기 거부 선례). 동시 지급 락, 서버 재계산 일치, 교재 backfill 결과 같은 **실제 DB 동작은 계약 테스트(SQL 문자열)와 문법 검사까지만** 검증했다.

### 적용 기록 (2026-10-15)

- 방법: `.env.local`의 `SUPABASE_ACCESS_TOKEN`으로 `pnpm supabase db push --dry-run` 후 `pnpm supabase db push --yes`(MCP는 이 세션에서 인증되지 않아 CLI fallback 사용).
- 결과: 원격 history `20261016090000`, `20261016090100`이 로컬 파일명과 일치. 스키마 확인: `lesson_events.time_unspecified`, `monthly_memos.lesson_kind` 존재, `monthly_memos`의 옛 `(academy_id, month)` unique 제거와 `monthly_memos_academy_kind_month_key`만 남음, RPC 6종 존재, `guard_resolved_absence_attendance` trigger 활성, 옛 `create_makeup_lesson_event`의 authenticated 실행 권한 회수.
- 적용 후 `notify pgrst, 'reload schema'`로 스키마 캐시를 갱신했다.
- 실제 데이터로 보강 멱등·차감 복구·병합 동작을 확인하는 스모크 테스트는 운영 데이터 읽기 권한이 거부되어 실행하지 못했다.

## 원생·선생님·상담 명세 migration (20261018080000~20261018120000) — 2026-10-17 적용 완료

2026-10-17 `원생_선생님_거래처관리_기능명세서` 반영분이다. 사용자 요청으로 같은 날 운영 DB에 적용했다. 앱 코드가 새 컬럼·RPC를 이미 쓰므로 **이 migration이 적용된 상태에서만 새 앱이 동작한다**(앱을 먼저 배포하면 원생 목록·선생님 목록 조회가 실패한다).

| 순서 | 파일 | 내용 | 적용 후 확인 |
| --- | --- | --- | --- |
| 1 | `20261018080000_student_status_and_edit_fixes.sql` | 재원 복귀 시 정기 일정 재생성, 같은 상태 재처리 거부(서버 시각), 원생 수정 RPC(요일별 시간·악기별 배정·서버 검증), 예전 4인자 `update_student_status`·`update_teacher_status` 삭제, `archive_expired_people` 앱 사용자 실행 회수 | `pg_get_functiondef`로 5인자 상태 함수 본문 확인, 4인자 오버로드가 없는지 |
| 2 | `20261018090000_hourly_payroll_from_work_schedule.sql` | `mark_salary_settlement_paid` 시급 분기를 출근 일정 기준 재계산으로 교체 | 시급제 선생님으로 지급 확정 시 화면 금액과 서버 검증이 일치하는지 |
| 3 | `20261018090100_teacher_profile_owner_only_salary.sql` | 선생님 등록·수정 RPC가 급여 인자를 원장에게만 허용 | 데스크 계정으로 급여 없이 등록·수정이 되는지 |
| 4 | `20261018090200_teacher_resident_registration.sql` | 주민등록번호 암호화 저장·원장 전용 열람·audit, 직접 쓰기 차단 트리거 | **Vault에 `teacher_rrn_key`가 실제로 만들어졌는지**(NOTICE만 남기고 넘어갈 수 있음), 함수 소유자의 Vault 읽기 권한, 키 백업 |
| 5 | `20261018100000_consultations.sql` | `consultations` 표·RLS(원장·데스크 전용, 컬럼 단위 grant), 1년 만료 삭제 함수, pg_cron 등록 | `cron.job`에 `lesson-delete-expired-consultations` 존재, 함수 실행, `\dp`로 권한 |
| 6 | `20261018110000_student_pricing_age_discount.sql` | `students.age_as_of_year`, 할인 종류·소개 달 컬럼, 등록·수정 RPC 서버 검증, `update_student_basic_info`, 월 snapshot 생성 시 소개 할인 차감 | 17인자 수정 RPC가 없고 21인자만 남았는지, backfill 결과, 월 snapshot 새로 생성 시 금액 |
| 7 | `20261018120000_teacher_student_roster.sql` | `list_students_for_teacher`, 선생님의 수강 정보 표 직접 조회 차단 | 선생님 계정으로 원생 화면·레슨표·개인레슨 검색이 동작하는지 |

적용 전 절차:
- `pnpm supabase migration list`로 원격 history가 `20261017090000`까지인지 확인하고 `pnpm supabase db push --dry-run`으로 대상이 위 7개뿐인지 본다.
- 6번이 5번(선생님 원생 조회)·1번의 함수를 다시 만들므로 순서를 바꾸지 않는다. 6번은 1번이 만든 17인자 수정 RPC를 `drop`한다.
- 독립 SQL 리뷰(2026-10-17)에서 Critical 2건(선생님 개인레슨 검색 회귀, 담당 선생님 A→B→A unique 위반)을 지적받아 고쳤고, 6번 파일은 리뷰 범위 밖이므로 적용 전에 한 번 더 읽는다.
- 이 SQL들은 로컬에서 실제 Postgres에 적용해 보지 못했다(주민번호·시급 재계산은 PGlite stub으로만 확인). 적용 후 위 확인 항목으로 실제 동작을 검증한다.

적용 기록 (2026-10-17):
- 방법: `.env.local`의 `SUPABASE_ACCESS_TOKEN`으로 `pnpm supabase migration list`(대기 7개 확인) → `pnpm supabase db push --dry-run`(대상이 위 7개뿐) → `pnpm supabase db push --yes`. 7개 모두 오류 없이 적용됐고 NOTICE는 "존재하지 않아 건너뜀"(drop if exists) 5건뿐이다.
- 적용 후 읽기 전용 카탈로그 확인:
  - 함수: 이전 오버로드가 모두 사라졌다(`update_student_status`·`update_teacher_status`는 5인자만, `update_student_profile_from_date`는 21인자만). `list_students_for_teacher`·`set/reveal_teacher_resident_registration`·`update_student_basic_info`는 anon 실행 불가, `archive_expired_people`·`delete_expired_consultations`는 service_role만 실행 가능.
  - Vault: `teacher_rrn_key`가 만들어졌다(값은 읽지 않음). **키 백업 절차는 아직 없다.**
  - pg_cron: `lesson-delete-expired-consultations`(`0 18 * * *`), `lesson-archive-expired-people`이 활성이다.
  - 정책: `consultations` 4개(select·insert·update·delete), `student_instruments`·`student_instrument_weekly_schedules` select는 `*_select_owner_desk` 하나뿐이다. `teachers`에 `teachers_guard_resident_registration` 트리거가 있다.
  - 컬럼: `students.age_as_of_year`, `student_instruments.discount_kinds`·`referral_discount_month`·`referral_discount_amount`, `consultations` 표. 나이가 있는 원생 3명이 모두 backfill됐다.
- 한계: 운영 데이터 행은 읽지 않았고, 선생님·데스크 계정으로 직접 확인하지 못했다. **실제 동작 검증(재원 복귀 일정 재생성, 시급 서버 재계산, 주민번호 저장·열람, 상담 만료 삭제, 선생님 화면, 소개 할인 snapshot)은 앱에서 직접 확인해야 한다.**

## 교재 관리 migration (20261019090000~20261019090100) — 2026-10-17 적용 완료

`docs/product/book-management-spec.md` 반영분이다. 사용자 요청으로 2026-10-17 운영 DB에 적용했다. 앱 코드가 새 컬럼·RPC를 쓰므로 **적용된 상태에서만 새 앱이 동작한다.** 반대로 옛 앱(옛 7인자 `register_book_release` 호출)은 적용 즉시 출고 등록이 실패하므로 앱 배포를 바로 이어서 한다.

| 순서 | 파일 | 내용 | 적용 후 확인 |
| --- | --- | --- | --- |
| 1 | `20261019090000_book_stock_schema.sql` | `books.quantity·stocked_on·title_key`(+active 교재 부분 unique), `book_releases.quantity`, 같은 도서명 교재 병합 이행(재고 0), 원생 삭제 시 판매 기록 보존 FK, `books`·`book_releases` 직접 쓰기 권한 회수 | 병합 결과(같은 학원·도서명 중복 없음, 출고 기록의 `book_id`가 합쳐진 교재를 가리킴), `book_releases_student_id_fkey`가 없고 복합 FK가 `on delete set null (student_id)`인지, `authenticated`의 insert/update/delete 회수 |
| 2 | `20261019090100_book_stock_rpcs.sql` | 교재·출고 RPC 8개, 내부 함수 3개, 옛 7인자 `register_book_release` 삭제 | 새 시그니처만 남았는지(오버로드), anon 실행 불가, `private.*`는 앱 사용자 실행 불가 |

적용 전 절차: `pnpm supabase migration list`로 원격 history가 직전 migration까지인지 확인하고 `pnpm supabase db push --dry-run`으로 대상이 위 2개뿐인지 본다. 병합 이행은 운영 데이터를 바꾸므로(교재 행 삭제, 출고 `book_id` 재연결) 적용 전에 `books`·`book_releases` 행 수와 도서명 중복 현황을 카탈로그가 아니라 사용자가 확인하도록 안내한다. 적용 직후 모든 교재 재고는 0권이라 원장이 실제 권수를 직접 입력해야 출고할 수 있다. SQL은 로컬에서 실제 Postgres에 적용해 보지 못했고 계약 테스트(SQL 문자열)까지만 검증했다.

실패 시: 1번만 적용되고 2번이 실패하면 옛 출고 등록(7인자, security invoker)이 쓰기 권한 회수로 `permission denied`가 나고 새 앱도 아직 못 쓰는 중간 상태가 된다. 2번은 `create or replace`·`drop … if exists` 위주라 원인을 고친 뒤 2번부터 다시 적용하면 된다(1번도 다시 돌려도 병합이 no-op이다). 적용 전에 `select count(*) from books where not active`(보관 교재), `book_inventory_batches` 행 수를 확인한다(병합은 보관 교재를 활성 교재와 묶지 않고, 입고 이력은 대표 교재로 옮긴다). 운영 DB의 collation은 확인하지 않았다(도서명 정규화가 소문자 변환을 DB에 맡기므로 한글·영문 위주 도서명이면 문제없다).

적용 기록 (2026-10-17):
- 적용 전 확인(집계만, 행은 읽지 않음): 교재 2행(보관 0, 도서명 중복 그룹 0), 입고 이력 2행, 출고 2행. 병합할 중복이 없어 이행은 컬럼 채우기만 일어났다.
- 방법: `pnpm supabase migration list`(대기 2개) → `pnpm supabase db push --dry-run`(대상이 위 2개뿐) → `pnpm supabase db push --yes`. 2개 모두 오류 없이 적용됐고 원격 history가 로컬 파일명과 일치한다. NOTICE는 `books_title_key_check` "존재하지 않아 건너뜀"(drop if exists) 1건뿐이다.
- 적용 후 읽기 전용 카탈로그 확인: 공개 RPC 8개가 새 시그니처로만 존재(옛 7인자 `register_book_release` 없음, 오버로드 없음), anon 실행 불가, `private.apply_book_stock_delta`·`mark_book_release_paid`·`assert_book_role`은 앱 사용자 실행 불가. `books`·`book_releases`에서 anon·authenticated는 SELECT만 남았다. `books_title_key_check`, `book_releases_academy_student_fk`(`on delete set null (student_id)`), 인덱스 `books_academy_title_key_active_key`·`book_releases_academy_status_paid_idx`, `book_releases.student_id` nullable 확인. 두 교재의 `title_key`는 모두 채워졌고 재고는 0권, 출고 수량은 1로 이전됐다.
- 한계: 운영 데이터 행은 읽지 않았다. **재고 잠금·동시성, 결제 취소의 원장 삭제, 데스크 거부, 병합 이행(이번에는 중복이 없어 실행되지 않음)은 앱에서 직접 확인해야 한다.**

## 원생 수정 악기 추가·종료·결석 사유 migration (20261020090000~20261020090100) — 2026-10-18 적용 완료

원생 수정의 악기 추가·종료·원자 저장과 개인레슨 결석 사유 반영분이다. 사용자 요청으로 2026-10-18 운영 DB에 적용했다. 앱 코드가 새 RPC(`update_student_with_enrollments`, 7인자 `mark_private_lesson_attendance`)를 호출하므로 **적용된 상태에서만 새 앱이 동작**한다. 반대로 옛 앱은 2번이 옛 6인자 출결 함수를 지우므로 적용 즉시 개인레슨 출결 저장이 실패한다. 적용과 앱 배포를 이어서 한다.

| 순서 | 파일 | 내용 | 적용 후 확인 |
| --- | --- | --- | --- |
| 1 | `20261020090000_student_enrollment_edit.sql` | `student_instruments.started_on·ended_on`, 수강 unique를 활성 행 한정 index로 교체(종료 행 보존·재추가는 새 행), 내부 함수 `private.insert_student_enrollment`·`end_student_enrollment`, 공개 RPC `update_student_with_enrollments`, `ensure_monthly_fixed_income_snapshots` 재정의(시작·종료 달 기준) | 새 RPC 시그니처 1개(5인자)와 anon 실행 불가, `private.*`가 앱 사용자 실행 불가, 두 컬럼 존재, **옛 unique 제약이 사라지고 활성 한정 unique index `student_instruments_active_enrollment_key`(`where active`)만 남았는지**, 같은 악기·수업 형태의 종료 행과 활성 행이 공존할 수 있는지, 기존 활성 수강의 월 수강료 snapshot 결과가 이전과 같은지(시작일·종료일이 없는 행) |
| 2 | `20261020090100_private_absence_reason.sql` | 옛 6인자 `mark_private_lesson_attendance` 삭제, 사유를 받는 7인자 래퍼 | 7인자 시그니처만 남았는지(오버로드 없음), anon 실행 불가, `private.mark_private_lesson_attendance_impl`이 그대로인지 |

적용 전 절차: `pnpm supabase migration list`로 원격 history가 `20261019090100`까지인지 확인하고 `pnpm supabase db push --dry-run`으로 대상이 위 2개뿐인지 본다. 1번은 운영 데이터를 바꾸는 이행이 없다(컬럼 추가와 함수 정의뿐). SQL은 로컬에서 실제 Postgres에 적용해 보지 못했고 계약 테스트(SQL 문자열)와 독립 코드 리뷰까지만 했다.

앱에서 직접 확인할 것(적용 후): ① 복수 악기 원생에서 악기 추가 → 정기 일정 생성(시작일 이후)과 월 수강료 시작 달, ② 악기 종료 → 시리즈 닫힘·오늘 이후 정기 일정 취소·이동/보강/개인레슨 일정 유지, ③ 마지막 악기 종료 거부와 한 호출 안 실패 시 전체 롤백(이름 포함), ④ 종료한 조합 재추가 시 새 수강 행이 생기고(unique 오류 없음) 종료 행은 그대로이며, 예전 기간의 월 수강료가 열어 본 적 없는 달에도 만들어지는지, ⑤ 개인레슨 결석 사유 저장·수정이 회차권 잔액을 바꾸지 않는지, 선생님 계정에서도 동작하는지.

적용 기록 (2026-10-18):
- 방법: `pnpm supabase migration list`(대기 2개, 원격에 없음 확인) → `pnpm supabase db push --dry-run`(대상이 위 2개뿐) → `pnpm supabase db push --yes`. 2개 모두 오류 없이 적용됐고 원격 history가 로컬 파일명과 일치한다. 적용 전에 `20261020090000`을 수강 unique 교체(활성 한정 partial index)와 재추가=새 행 정책으로 제자리 수정했다.
- 적용 후 읽기 전용 카탈로그 확인: `student_instruments`에 옛 4컬럼 unique 제약이 사라지고 PK와 `(academy_id, id)` unique만 남았으며 활성 한정 unique index `student_instruments_active_enrollment_key`가 있다. `started_on`·`ended_on` 컬럼 존재. `update_student_with_enrollments`(5인자)는 authenticated만 실행 가능, `private.insert_student_enrollment`·`end_student_enrollment`·`mark_private_lesson_attendance_impl`은 anon·authenticated 실행 불가, `mark_private_lesson_attendance`는 7인자 하나만 있다(옛 6인자 없음, 오버로드 없음). `ensure_monthly_fixed_income_snapshots`가 시작·종료 달 조건과 `created_at desc, id desc` 정렬을 포함한다.
- 한계: 운영 데이터 행은 읽지 않았다. **원자 롤백, 시리즈 닫기·정기 일정 취소, 종료 행과 활성 행 공존·재추가, snapshot 결과, 결석 재호출의 회차권 영향은 앱에서 직접 확인해야 한다.**

## 운영 화면·입력 흐름 migration (20261020090200~20261020090700) — 2026-10-20 적용 완료

사용자 요청으로 원격 운영 DB에 7개 migration을 적용했다. `pnpm supabase db push --dry-run`에서 대기 파일이 아래 7개뿐임을 확인한 뒤 `pnpm supabase db push --yes`로 적용했다. 이번에는 CLI를 사용해 로컬 파일명과 원격 version을 일치시켰다. 원격 history에서 모두 같은 version으로 확인했다.

| 순서 | 파일 | 주요 변경 |
| --- | --- | --- |
| 1 | `20261020090200_student_grade_anchor.sql` | 학년 기준연도 컬럼·기존 학년 보정·변경 트리거 |
| 2 | `20261020090300_student_secondary_contact.sql` | 두 번째 연락처 등록·수정 RPC, 직접 삭제 권한 회수 |
| 3 | `20261020090350_book_order_ledger_source.sql` | 발주 원장 source enum 값 추가 |
| 4 | `20261020090400_book_orders.sql` | 발주·품목 테이블, 입고·지급·취소 RPC, RLS·권한 |
| 5 | `20261020090500_lesson_audit_history.sql` | 결석 감사 트리거, 원장·데스크용 변경 이력 RPC |
| 6 | `20261020090600_time_unspecified_academy_lessons.sql` | 시간 미정 학원레슨 생성·원생 등록/수정·상태 처리 RPC 재정의 |
| 7 | `20261020090700_book_payment_at_registration_only.sql` | 나중 교재 결제 완료 RPC 실행 권한 회수 |

적용 후 원격 카탈로그에서 컬럼·트리거·RLS·정책·권한·함수 시그니처를 확인했다. 기존 학년의 기준연도 누락은 0건이고 새 발주/품목은 각 0건이다. 스키마 계약/API 테스트는 통과했다. 실제 역할별 JWT로 발주·입고·지급·취소, 출석, 연락처를 실행하는 테스트와 동시성·롤백 검증은 별도 테스트 DB 부재로 못 했다. 자세한 검증과 남은 위험은 `docs/harness/evidence/2026-10-20-operations-input-improvements.md`를 본다.

## 운영 화면 수정 migration (20261021090000~20261021090400) — 2026-10-22 적용 완료

사용자 요청으로 운영 DB에 5개 migration을 적용했다. 앱 코드가 새 RPC·컬럼을 쓰므로 **적용된 상태에서만 새 앱이 동작한다**(앱을 먼저 배포하면 회차권 삭제·환불 규정 저장·거래처 삭제가 실패한다). 교재 등록은 옛 시그니처를 지우므로 옛 앱의 교재 등록·수정도 적용 즉시 실패한다. 적용 후 앱 배포를 바로 잇는다.

| 순서 | 파일 | 주요 변경 |
| --- | --- | --- |
| 1 | `20261021090000_teacher_contract_optional.sql` | `teachers.contract_start_on·contract_end_on` NOT NULL 해제, 선생님 검증 함수 2개 재정의(둘 다 있을 때만 순서 검사) |
| 2 | `20261021090100_vendor_delete.sql` | `delete_vendor`(원장·데스크, 감사 기록) |
| 3 | `20261021090200_book_purchase_vendor.sql` | `books.purchase_vendor_name`, `register_book_stock`·`update_book`을 거래처 인자가 있는 시그니처로 교체(옛 시그니처 삭제) |
| 4 | `20261021090300_academy_settings.sql` | `academy_settings`(RLS, 원장 읽기), `set_lesson_ticket_refund_policy`, `private.lesson_ticket_refund_policy` |
| 5 | `20261021090400_lesson_ticket_delete_refund.sql` | 원장 쓰기 트리거의 회차권 예외, `register_lesson_ticket` 데스크 결제 허용, 환불 계산·`get_lesson_ticket_refund_preview`·`delete_lesson_ticket`, `lesson_ticket_usages_grant_idx` |

적용 기록 (2026-10-22):
- 방법: `pnpm supabase migration list`(대기 5개) → `pnpm supabase db push --dry-run`(대상이 위 5개뿐) → `pnpm supabase db push --yes`. 오류 없이 적용됐고 원격 history가 로컬 파일명과 일치한다. NOTICE는 `books_purchase_vendor_name_check` "존재하지 않아 건너뜀"(drop if exists) 1건뿐이다.
- 적용 후 읽기 전용 카탈로그 확인(Management API, 운영 데이터 행은 읽지 않음): 교재 RPC는 새 7·6인자 시그니처만 존재(옛 시그니처·오버로드 없음), 신규 공개 RPC 4종과 `register_lesson_ticket`은 anon 실행 불가·authenticated 실행 가능, `private.lesson_ticket_refund_*`·`require_finance_owner_for_ledger`는 anon·authenticated 실행 불가, `academy_settings` RLS 활성, 두 컬럼 nullable, `books.purchase_vendor_name` 존재, 인덱스 `lesson_ticket_usages_grant_idx` 존재, 원장 트리거 본문에 NULL 방어(`coalesce(current_setting(...), '')`) 포함.
- 한계: 적용 전 같은 SQL을 pglite(WASM Postgres) 하네스의 최소 스키마 스텁 위에서 실행해 동작을 확인했지만(회차권 28·기타 14 시나리오), 운영 스키마·실제 역할 JWT로는 확인하지 못했다. **앱에서 직접 확인할 것**: ① 데스크 계정의 회차권 등록(결제 금액 입력)과 삭제, 데스크가 입출입내역·수동 수입 행은 여전히 못 쓰는지, ② 원장의 환불 규정 저장·환불 처리·잘못 등록 삭제와 수입 행 감액, ③ 거래처 삭제와 과거 발주 이름 보존, ④ 교재 재입고 거래처 덮어쓰기·유지, ⑤ 계약기간 없는 선생님 등록과 급여.

## 원생·선생님 등록 개선 migration (20261024233825) — 2026-10-25 적용 완료

`20261024233825_student_teacher_registration_improvements.sql`은 원생 출생연도, 개인레슨 월 횟수·수업 길이, 출석 ID 충돌 재시도, 선생님 비율제 10% 단위 제약을 추가한다. 2026-10-25 운영 DB 적용을 완료했으므로 앱을 배포할 수 있다.

적용 전에는 다음을 확인한다.

1. `teacher_salary_settings.ratio_teacher_share` 중 10의 배수가 아닌 값이 없는지 읽기 전용으로 확인한다. 있으면 migration이 중단되며 임의 반올림하지 않는다.
2. Supabase MCP `list_migrations`로 이 파일만 대기 중인지 확인한다.
3. 공개 RPC를 오버로드할 때는 새 시그니처 grant뿐 아니라 옛 시그니처, 내부 legacy 함수, 그 함수가 호출하는 하위 쓰기 RPC의 `PUBLIC`·`anon`·`authenticated` 실행 권한 회수를 확인한다. 이 migration은 `update_student_basic_info`, `update_student_profile_from_date`, `register/update_student_with_enrollments`를 공개 wrapper 밖에서 실행하지 못하게 하고 `students`·`student_instruments` 직접 insert/update 권한도 회수한다.
4. 직접 테이블 권한을 회수할 때는 별도 정상 mutation RPC의 실행 방식도 확인한다. 이 migration은 역할 검사가 있는 `update_student_status`를 `SECURITY DEFINER`로 전환해 휴원·퇴원·복귀는 유지하고, `PUBLIC`·`anon` 실행은 막는다.
5. 적용 후 `students.birth_year`, `student_instruments.sessions_per_month·lesson_duration_minutes`, 비율 check constraint, 함수 시그니처·권한을 카탈로그에서 확인하고 PostgREST schema reload를 확인한다. 선생님 기본·급여 검증 함수 모두 계약 시작일과 종료일을 선택 입력으로 허용하는지도 확인한다.
6. 원장·데스크 계정으로 등록·수정·휴원·퇴원·복귀, 동일 출석 ID 충돌 재시도, 주 1일 4회·주 2일 8회 서버 거부 규칙, 비율 소수 입력 거부를 실제 호출로 확인한다.

적용 기록 (2026-10-25):

- 대상: Supabase `lesson` 프로젝트(`zkzqmqtzzlgljkuctpbn`). 적용 전 프로젝트 상태가 `ACTIVE_HEALTHY`이고 대상 migration이 미적용임을 확인했다.
- 사전 검증: `teacher_salary_settings.ratio_teacher_share` 중 10의 배수가 아닌 행은 0건이었다.
- 방법: Supabase MCP `apply_migration`에 로컬 SQL 전체를 전달해 적용했다. MCP가 기록한 원격 version `20261024233825`가 기존 마지막 migration 이후이고 의존 순서를 유지하므로 로컬 파일명도 같은 version으로 정렬했다.
- 스키마 검증: `students.birth_year`, `student_instruments.sessions_per_month`, `student_instruments.lesson_duration_minutes`와 check constraint 4개가 모두 존재한다. 비정상 비율제 데이터는 적용 후에도 0건이다.
- 권한 검증: authenticated의 `students`·`student_instruments` 직접 insert/update는 모두 거부된다. 새 등록 wrapper와 상태 변경 RPC만 authenticated 실행 가능하고 anon은 실행할 수 없으며, 옛 등록 오버로드의 authenticated 실행 권한도 회수됐다. 공개 등록·수정·상태 RPC가 `SECURITY DEFINER`임을 확인했다.
- Security Advisor: 이번 변경 함수는 의도적으로 authenticated가 호출하는 역할 검사형 `SECURITY DEFINER` RPC라 일반 경고에 포함된다. 별도로 기존 `private.lesson_ticket_refund_quote`의 mutable search path 경고와 leaked password protection 비활성 경고가 남아 있으며 이번 migration 범위에서는 변경하지 않았다.
- 한계: 운영 데이터 mutation을 만드는 owner·desk JWT 스모크 호출은 수행하지 않았다. 원장·데스크 계정으로 등록·수정·상태 변경을 앱에서 확인한다.

## 레슨시간표·회차권 예약 migration (20261026130428) — 2026-10-26 적용 완료

- 대상: Supabase `lesson` 프로젝트(`zkzqmqtzzlgljkuctpbn`). 사용자의 명시 요청에 따라 `private_lesson_reservations_and_calendar_settings` **한 건만** MCP `apply_migration`으로 적용했다. 별도 `academy_onboarding` migration은 미적용 상태다.
- 원격 migration version `20261026130428`과 로컬 파일명을 일치시켰다. 온보딩 파일은 이번 migration의 의존 대상이 아니며, 나중에 적용할 때 원격 이력 순서를 다시 확인한다.
- 적용 전후 예정 개인레슨 36건, 회차권 8건이 유지됐다. 기존 예약 초과 조합 1개는 데이터를 고치지 않고 새 예약만 막는다.
- 트리거 3개·설정 테이블 2개·RLS·GRANT·RPC 실행 권한을 카탈로그에서 확인했다. 롤백 트랜잭션으로 원장 조회·수정·숨김 삭제, 초과 예약 거부, 직접 삭제 거부, 원장 휴원일 쓰기와 비회원 쓰기 거부를 확인했다. 실제 두 세션 동시 등록과 선생님 실계정은 검증하지 못했다.
- `pnpm lint`, `pnpm typecheck`, `pnpm test:run`(2,145개), `NEXT_PUBLIC_E2E_DEMO=1 pnpm build --webpack`, 관련 Playwright(3개)가 통과했다. 세부 결과와 advisor 경고는 `docs/harness/evidence/2026-10-26-lesson-schedule-ticket-flow.md`에 기록했다.

## 학원 가입·권한 migration (20261027060000) — 2026-10-27 적용 완료

- 사용자 요청 범위는 `academy_onboarding` 한 건이다. 같은 저장소에서 대기하던 `instrument_color_palette`와 `private_lesson_credit_and_service_tickets`는 적용하지 않았다.
- 적용 전 원격 마지막 버전은 `20261026130428`이었다. 미적용 가입 파일을 `20261026053115`에서 `20261027060000_academy_onboarding.sql`로 이동해 선행 이력 뒤, 다른 두 대기 파일 앞에 배치했다. 기존 학원·멤버십·프로필은 각 1건이었고 새 테이블·휴대폰 컬럼은 없었다.
- Supabase MCP `apply_migration`으로 파일 SQL 전체를 한 번 적용했다. MCP 임시 이력 버전 `20261027120024`가 생성되어 실제 SQL과 스키마를 확인한 뒤 공식 CLI `migration repair --help` 절차로 `20261027060000`을 `applied`, 임시 버전을 `reverted`로 정렬했다. SQL은 재실행하지 않았다.
- `migration list`에서 로컬·원격 `20261027060000`이 일치하며 임시 버전은 없다. `db push --dry-run`에는 미적용 색상·회차권 파일 두 건만 나타났다. 이후 `db push`를 실행할 때 두 건은 별도 사용자 범위 확인을 거친다.
- 원격 카탈로그에서 `profiles.phone`, 신청·비밀값 테이블 3개, RLS, 공개 RPC 13개, 선생님 트리거 2개, 고유 인덱스 2개를 확인했다. `authenticated`의 학원/멤버십 직접 insert와 멤버십 update는 거부되며, 새 RPC는 authenticated만 실행할 수 있다. 원장 조회와 비원장 거부, 롤백 트랜잭션의 초대 발급·목록 조회를 확인했다. 운영 Auth의 기존 이메일 로그인 후 같은 원장 멤버십·학원도 조회됐다.
- 기존 학원·멤버십·프로필 수는 각 1건으로 유지됐다. 초대·신청·코드 행은 0건이다. 기존 학원이 학원 코드를 쓰려면 앱 배포 뒤 원장이 처음 발급해야 한다. 자세한 명령·한계는 `docs/harness/evidence/2026-10-27-academy-onboarding-migration.md`를 본다.

## 기존 원장 비밀번호 정리 함수 (2026-10-27 적용)

- 사용자 요청으로 `20261027140448_retire_legacy_owner_password.sql`의 함수만 원격에 미리 설치했다. Supabase MCP `apply_migration` 결과와 원격 history 버전은 `20261027140448`이며 로컬 파일명도 같은 버전으로 맞췄다. 다른 대기 migration 두 건은 적용하지 않았다.
- 설치 직후 `pg_get_functiondef`·함수 권한을 확인했다. 원장·학원 멤버십은 그대로이고 Kakao identity는 0건, 비밀번호 해시는 존재하며 정리 감사 이벤트는 0건이다. 함수 설치 자체는 인증 정보를 변경하지 않았다.
- 정리 함수의 실행은 고정 데모 원장 사용자 ID, 해당 학원 활성 owner, 연결된 Kakao identity, OAuth 로그인 JWT가 모두 있어야 한다. `anon` 실행 권한은 없으며, `authenticated` 실행은 전용 화면에서 호출하기 위해 의도적으로 열었다. Security Advisor의 `authenticated_security_definer_function_executable` 경고 2건은 이 공개 RPC에 관한 것으로, 실제 권한 검사를 함수 안에서 수행한다. 자세한 증거는 `docs/harness/evidence/2026-10-27-kakao-legacy-retirement-and-onboarding-logout.md`를 본다.
- 실제 비밀번호 해시 제거와 이메일 identity 해제는 카카오 연결 뒤 원장이 일반 카카오 로그인으로 기존 학원을 확인하고 정리 버튼을 눌렀을 때만 진행한다. 그 후 Email provider와 앱 이메일 로그인 코드를 제거한다.

## 개인레슨 색상·외상/서비스 회차 migration (2026-10-27 적용)

- 사용자 요청에 따라 `instrument_color_palette`와 `private_lesson_credit_and_service_tickets` 두 건만 Supabase MCP `apply_migration`으로 순서대로 적용했다. 원격 history 버전은 `20261027144305`, `20261027144316`이며 로컬 파일명도 맞췄다. 선행 원격 버전 `20261027140448` 뒤라 의존 순서는 유지됐다.
- 사전 조회에서 색상 설정 0건, 총 부여/등록 불일치 0건, 판정 불가능한 0원 등록 0건이었다. 적용 후 색상 제약 1개, 외상 테이블 RLS·조회 정책 1개, 회차권 등록 8·9인자 함수가 확인됐다. 외상·서비스 이관 행은 0건이다.
- 새 테이블 SELECT와 공개 등록·미정산 조회·서비스 회수 RPC는 `authenticated`에게만 열려 있고 `anon`은 거부된다. 기존 앱의 8인자 유료 등록은 호환 함수를 유지하며 0원 일반 등록은 거부한다. 원장 JWT 문맥의 롤백 트랜잭션에서 9인자 서비스 등록과 8인자 유료 등록이 각각 성공했고 생성 행은 남지 않았다.
- `pnpm test:run` 2,189개, `pnpm lint`, `pnpm typecheck`, `pnpm build`, 해당 Playwright 4개와 격리 PGlite migration 시나리오가 통과했다. 실제 브라우저 세션의 역할별 조작과 두 세션 동시 트랜잭션은 수행하지 않았다. 상세 증거는 `docs/harness/evidence/2026-10-27-private-lesson-color-contrast.md`와 `docs/harness/evidence/2026-10-27-private-lesson-credit-service.md`에 있다.

## 금지 사항

- 공개 Supabase URL/key로 migration을 시도하지 않는다.
- service role key를 브라우저 코드나 `NEXT_PUBLIC_*` 환경변수에 넣지 않는다.
- DB password, access token, service role key를 evidence에 기록하지 않는다.
- 적용 후 원격 history와 로컬 파일명이 불일치한 상태로 끝내지 않는다.
- 실패한 연결 명령을 원인 분석 없이 반복하지 않는다.

## 사용자가 제공해주면 좋은 것

현재는 Supabase MCP가 연결되어 있어 migration 적용 자체는 가능하다. 더 안정적으로 하려면 아래 중 하나가 있으면 좋다.

- 가장 좋음: Supabase MCP 연결 유지와 project ref 확인.
- CLI fallback용: Supabase CLI 로그인 상태 또는 `SUPABASE_ACCESS_TOKEN`.
- direct fallback용: 유효한 `POSTGRES_URL_NON_POOLING`.
- 운영 안전용: migration 적용 대상이 production인지 staging인지 명시.
- 파괴적 변경용: 삭제 대상 데이터의 백업/이관 여부에 대한 명시 결정.

## 2026-12-05 레슨비 반영 시점 (`20261204000000`)

사용자 요청으로 운영 DB에 적용했다(PR #15).

- 적용 전: 운영 `public.update_student_with_contacts` 본문 md5 `2e791dd6b3a90443886384b82a71722b`가 기준 정의(`20261030020933`)와 같음을 확인.
- 방법: `npx -y supabase@3.1.0 db push --remote=<ref> --dry-run`(대상이 이 파일 1개뿐) → `--yes`. 오류 없음.
- 적용 후: 원격 history 마지막 `20261204000000`, 새 `update_student_with_contacts` 본문 md5 `8f806af0b98e487fb9f6e30dda06d85a`가 파일과 같음, `private.apply_student_fee_to_current_month(p_academy_id, p_student_id, p_student_instrument_id)` 존재·`authenticated` 실행 권한 없음.
- 토큰 메모: 프로젝트 범위 토큰은 Project settings 읽기, Database·Migrations 읽기·쓰기, **Connection pooling 읽기**가 필요하다. 마지막이 없으면 IPv6가 안 되는 네트워크에서 `DbConfigIpv6Error`로 막힌다.
- 로컬 시나리오와 테스트 결과는 `docs/harness/evidence/2026-12-04-feedback-tickets-fee-copy.md`.

## 2026-12-05 학원 악기 표 (`20261205100000`, F1-2)

사용자 요청으로 운영 DB에 적용했다(PR #11).

- 이름 변경: 자동 개발이 `20261202300000`으로 만들었으나 운영에 `20261204000000`이 먼저 적용돼, 적용 전에 `20261205100000`으로 바꿨다(운영 미적용 파일이라 안전). 자동 개발 보고서 `docs/auto-dev/2026-12-02.md`의 옛 이름은 기록으로 둔다.
- 적용 전: `public.academy_instruments` 표와 RPC 4개가 운영에 없음을 확인. 이 migration은 새 표·새 함수만 만들어 기존 함수 재정의가 없다.
- 방법: `db push --dry-run`(대상 이 파일 1개) → `--yes`. 오류 없음.
- 적용 후: history 마지막 `20261205100000`, 학원 2곳 모두 기본 악기 4개씩(8행), RLS 켜짐, RPC 4개 존재.

## 2026-12-06 가입 요청 알림 데스크·메일 설정 (`20261205200000`)

사용자 요청으로 운영 DB에 적용했다(PR #16). 3단계 검수(정리 패스·코드 리뷰·`/release-review 16`)를 마친 뒤 적용했다.

- 적용 전: 재정의 대상 `get_my_notification_preferences`·`list_notification_recipients`(기준 `20261130000200`)·`set_my_notification_preferences`(기준 `20261128000000`)의 운영 본문 md5가 기준 정의와 같음(각 `e2ac0516…`, `982ef1e8…`, `313eb31e…`).
- 방법: `db push --dry-run`(대상 이 파일 1개) → `--yes`. 파일 안 `begin;`…`commit;`(CLI v3는 감싸지 않음).
- 적용 후: history 마지막 `20261205200000`, `notification_preferences.email_join_request` 칸 있음(켠 사람 0명), 저장 함수 인자 10개(마지막 `p_email_join_request`), 받는 사람 목록에 새 칸·`authenticated` 실행 불가·`service_role` 실행 가능, 설정 읽기는 `authenticated`만.
