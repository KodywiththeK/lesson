# 알림(아침 메일·푸시) 운영 준비

2026-11-19 1단계(오늘 할 일·아침 브리핑 메일·PWA 푸시)를 운영에서 켜는 절차다. 코드가 배포돼도 아래 설정이 없으면 메일·푸시는 조용히 꺼져 있고(503 응답 또는 호출 생략) 앱의 다른 기능에는 영향이 없다.

## 구조

- 즉시 푸시: DB 트리거 → `notification_outbox` → pg_cron 1분마다(대기열이 있을 때만) pg_net으로 `POST /api/notifications/dispatch` → web-push.
- 아침 브리핑: pg_cron `0 23 * * *`(한국 08:00) → `POST /api/cron/morning-brief` → Resend 메일 + web-push 한 줄. `morning_brief_deliveries`가 사람·채널별 하루 한 번만 보내게 막는다.
- 두 주소 모두 `Authorization: Bearer <CRON_SECRET>`이 맞아야 실행된다.
- 받은 알림 기록(2026-11-28): 모든 푸시는 `notify`(`src/lib/notifications/notify.ts`)를 거친다.
  - 받는 사람마다 `notification_receipts`에 한 줄을 남긴다. 같은 사건은 푸시 tag(`source_key`)로 한 번만 남는다.
  - 방해 금지 중인 사람은 `deliver_after`에 끝나는 시각을 넣고 지금 보내지 않는다.
  - 1분마다 도는 발송이 때가 된 미룬 알림을 사람별로 묶어 보낸다. pg_cron은 대기열이나 때가 된 미룬 알림이 있을 때만 앱을 부른다.
  - 30일 지난 기록은 아침 브리핑 정리 작업이 지운다.
- 가입 요청 메일(2026-12-05): 가입 요청 사건은 원장·데스크에게 푸시와 함께, '직원 가입 요청 메일'을 켠 사람에게 Resend 메일도 보낸다.
  - 메일은 보조 채널이다. 푸시가 실패해도 메일은 보내고, 푸시 실패로 사건을 다시 시도해도 Resend 중복 방지 키(`join-request:<사건 id>:<user id>:<받는 주소 요약>`)로 같은 메일은 한 번만 간다. 메일이 실패하면 잠시 뒤 한 번 더 보내고, 그래도 실패하면 다시 보내지 않는다(푸시는 이미 감). 한 번 실행에 최대 40통. 사건 완료는 푸시가 끝나면 기록하고 메일 대기열을 기다리지 않는다.
  - 방해 금지와 무관하다. 한 통씩 600ms 간격으로 보낸다. 실패 이유는 Vercel 로그 `[notifications] 가입 요청 메일 실패 outbox=…`(받는 주소는 남기지 않음), 응답에는 건수만.
  - `RESEND_API_KEY`·`MAIL_FROM`이 없으면 메일은 조용히 건너뛰고, `APP_BASE_URL`이 없거나 형식이 틀리면 링크 없이 보낸다.

## 1. 메일 도메인(Resend)

1. 학원 도메인을 준비한다(구매 또는 기존 도메인).
2. Resend에 가입해 도메인을 추가하고 안내된 DNS 레코드(SPF·DKIM, 권장 DMARC)를 도메인 관리 화면에 등록한다. 인증 완료(Verified)까지 기다린다.
3. API 키를 만든다(권한: Sending access, 도메인 한정 권장).
4. 무료 요금은 하루 100통·월 3,000통이다(가입 시 현재 조건 확인).

## 2. VAPID 키(웹 푸시)

```bash
pnpm exec web-push generate-vapid-keys
```

공개 키는 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, 비공개 키는 `VAPID_PRIVATE_KEY`에 넣는다. 키를 바꾸면 기존 기기 구독이 모두 무효가 되어 각자 다시 켜야 한다.

## 3. Vercel 환경변수(Production)

| 이름 | 값 | 비고 |
| --- | --- | --- |
| `RESEND_API_KEY` | Resend API 키 | 서버 전용 |
| `MAIL_FROM` | `마디마디 <noreply@학원도메인>` | 인증한 도메인 주소 |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | VAPID 공개 키 | 브라우저에 노출돼도 됨 |
| `VAPID_PRIVATE_KEY` | VAPID 비공개 키 | 서버 전용 |
| `CRON_SECRET` | 32자 이상 임의 문자열 | Vault의 `cron_secret`과 같아야 함 |
| `APP_BASE_URL` | `https://madimadi.site` | 메일 링크·VAPID 발신자 |
| `SUPABASE_SERVICE_ROLE_KEY` | (기존) | 서버 전용 |

설정 후 재배포한다.

## 4. Supabase

1. migration을 순서대로 적용한다(`docs/engineering/supabase-migration-runbook.md` 절차, 사용자 요청 시에만): `20261119000000_daily_tasks` → `20261119000100_notification_settings` → `20261119000200_notification_outbox`(pg_net 확장 포함) → `20261119000300_morning_brief`. 앱 배포 전에 DB를 먼저 적용한다(대시보드가 새 RPC를 부른다).
2. Vault에 비밀값 두 개를 넣는다(SQL Editor):

```sql
select vault.create_secret('https://madimadi.site', 'app_base_url');
select vault.create_secret('<CRON_SECRET과 같은 값>', 'cron_secret');
```

3. 확인: `select jobname, schedule from cron.job where jobname in ('notification-dispatch', 'morning-brief');`

이미 넣은 값을 바꿀 때(예: 앱 주소 변경):

```sql
select vault.update_secret((select id from vault.secrets where name = 'app_base_url'), 'https://madimadi.site');
```

## 5. 동작 확인

- 내 알림 설정 → 이 기기에서 알림 켜기 → 테스트 알림 보내기(아이폰은 홈 화면에 추가한 앱에서).
- 내 알림 설정 → `테스트 메일 보내기`로 로그인 메일 수신(스팸함 포함)을 확인한다. 마지막 아침 메일 발송 시각도 같은 곳에 보인다.
- 미룬 알림이 안 오면 `select kind, deliver_after, pushed_at from notification_receipts where pushed_at is null order by deliver_after limit 20;`을 본다.
- 상담을 하나 등록해 1분 안에 원장·데스크 기기에 푸시가 오는지 확인한다. 실패하면 `select kind, attempts, last_error from notification_outbox order by created_at desc limit 10;`과 `select * from net._http_response order by created desc limit 5;`를 본다.
- 아침 브리핑은 수동으로 한 번 실행해 볼 수 있다(같은 날 두 번 보내지 않는다):

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://madimadi.site/api/cron/morning-brief
```

## 6. 푸시가 오지 않을 때 (2026-11-30)

- 2026-11-30 운영 확인: 저장된 구독 2건 모두 `last_success_at`이 비어 있었다. 운영에서 푸시가 한 번도 성공하지 못한 상태였다.
- 이제 설정 화면의 `테스트 알림 보내기`가 원인을 그대로 보여 준다.
  - `알림 서버 키 설정이 맞지 않습니다(공개 키와 개인 키가 짝이 아닙니다)`
    - Vercel의 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`와 `VAPID_PRIVATE_KEY`가 같은 쌍인지 확인한다.
    - 키를 다시 만들었다면 두 값을 함께 바꾸고 다시 배포한다. 공개 키는 빌드에 들어가므로 재배포가 필요하다.
    - 각 기기에서 알림을 다시 켠다.
  - `알림 발송 주소(APP_BASE_URL)가 https 주소가 아닙니다`: `https://madimadi.site`로 바꾼다. Apple은 localhost 발신자를 거부한다.
  - `알림 서버가 이 기기로 보내지 못했습니다(403 …)`: 키와 발신 주소를 확인한다. 이 기기에서 알림을 껐다가 다시 켠다.
  - `알림을 받을 기기가 없습니다`: 이 기기에서 알림을 켠다. 아이폰은 홈 화면에 추가한 앱 안에서 켜야 한다.
- 서버 로그(Vercel Functions)에는 `[web-push]`로 시작하는 실패 이유가 남는다.
- 기기에 옛 공개 키로 만든 구독이 남아 있으면 설정 화면이 그 기기를 꺼진 것으로 보여 준다. 다시 켜면 새 키로 구독하고 서버의 옛 구독을 지운다.
