---
name: release-review
description: 마디마디(lesson) 배포 전 넓은 검토. main 병합이 곧 운영 배포라, Kody가 병합할 PR은 병합 전에, 자동 병합된 변경은 주 1회 모아서 영역별 읽기 전용 검토 에이전트를 동시에 띄우고 운영 DB 적용 상태를 읽기 전용으로 확인한 뒤 '병합 전 꼭 / 고치길 추천 / 나중에'로 보고하고 처리 범위를 묻는다. "/release-review", "배포 전 검토", "병합 전 검토", "주간 배포 검토"에 쓴다.
argument-hint: <PR 번호> | weekly
---

# 배포 전 넓은 검토 (release-review)

`main` 병합 = 운영(madimadi.site) 배포다. 별도 staging 브랜치가 없으므로 이 검토가 운영 앞의 마지막 관문이다. 매 작업의 정리 패스(`/simplify`)와 코드 리뷰(`/code-review`)는 이미 끝났다고 보고, 여기서는 **쌓인 변경 전체를 영역별로 넓게** 본다.

규칙의 출처: `AGENTS.md`, `docs/harness/agent-loop.md`, `docs/harness/git-workflow.md`. 문서와 보고는 한국어로 쓴다.

## 절대 규칙

- **읽기 전용.** 검토 단계에서는 코드·DB·원격 브랜치를 바꾸지 않는다. 운영 DB는 `--read-only` 조회와 `--dry-run`만 쓴다. 쓰기(migration 적용, 병합, 데이터 수정)는 Kody 답을 받은 뒤 별도로 한다.
- **비밀 값을 출력하지 않는다.** 토큰은 `.env.local`에서 환경 변수로만 읽고(`export SUPABASE_ACCESS_TOKEN="$(grep '^SUPABASE_ACCESS_TOKEN=' .env.local | cut -d= -f2- | tr -d '"')"`), env는 이름만 본다. 조회 결과에 원생·보호자 개인정보가 나오지 않게 건수·id·md5 위주로 묻는다.
- **에이전트 말만 믿지 않는다.** 보고에 올리는 지적은 리드가 코드를 직접 열어 근거(파일:줄)와 재현 경로를 확인한 것만 올린다. 확인 못 한 것은 "미확인"으로 표시한다.
- 고치기 전에 처리 범위를 Kody에게 묻는다.

## 0. 범위 정하기 (리드)

인자에 따라:

- **PR 모드** `<번호>`: `gh pr view <번호> --json title,headRefName,files,body`, `gh pr diff <번호>`. 기준은 `main`.
- **주간 모드** `weekly`: `docs/harness/release-review-log.md`의 마지막 검토 커밋부터 `origin/main`까지(`git fetch origin main && git log --oneline <마지막>..origin/main`, `git diff <마지막>..origin/main`). 이미 배포된 변경이라 결과의 '병합 전 꼭'은 '바로 고칠 것'으로 읽는다.

바뀐 파일을 아래 영역에 나눈다. 건드린 파일이 없는 영역은 띄우지 않고 보고에 "해당 없음"으로 적는다. F(배포 준비·운영 상태)는 항상 리드가 직접 한다.

## 1. 영역별 읽기 전용 검토 (한 메시지에서 동시에)

`Agent` 도구로 영역마다 하나씩 동시에 띄운다(`general-purpose` 또는 `Explore`). 프롬프트에 넣을 것: 검토 범위(PR 번호 또는 커밋 범위와 diff 얻는 명령), 해당 영역 파일 목록, 아래 체크 항목, 먼저 읽을 문서(`AGENTS.md`와 영역 문서), "파일을 고치지 말 것, 운영 DB·원격에 쓰지 말 것", 보고 형식. 리드의 가설은 넣지 않는다.

보고 형식: 발견마다 `ID / 심각도 후보(꼭·추천·나중) / 근거(파일:줄) / 무엇이 어떻게 틀리나(재현 시나리오) / 제안 / 확신도(높음·중간·낮음)`. 300~500단어.

### A. 권한·데이터 경계

읽을 것: `docs/engineering/permissions.md`, `docs/engineering/security.md`, `docs/engineering/platform-admin-plan.md`(관리 대행이 있을 때).

- 새·바뀐 표의 RLS가 켜졌나, 역할(원장·데스크·선생님)별 읽기·쓰기가 `permissions.md`와 같은가.
- `security definer` RPC가 **권한 확인을 데이터 읽기·쓰기보다 먼저** 하나. `search_path` 고정, `revoke ... from public, anon` 뒤 필요한 역할에만 `grant`.
- 서버 전용 키(service_role) 경로(`src/app/api/**`, `createSupabaseServiceRoleClient`)가 요청자 확인(로그인·`CRON_SECRET`·학원 멤버)을 **먼저** 하고 그 학원 범위로만 읽나.
- 다른 학원 데이터: 모든 조회·RPC 인자에 `academy_id`가 묶였나. 클라이언트가 보낸 id를 그대로 믿지 않나(다른 원생·다른 학원 id를 넣어 보기).
- 사용자 수정 가능 metadata를 권한 판단에 쓰지 않나.
- 로그인 전 화면(로그인, 초대·가입 신청, 법적 고지)과 서버 컴포넌트가 **권한 밖 데이터를 페이지 소스(직렬화된 props)에 싣지 않나**.
- `NEXT_PUBLIC_*` 환경 변수에 비밀·계정 정보가 없나(브라우저 번들에 들어간다).
- 관리 대행(F3)이 생기면: 대행 중 동작이 관리자 본인 계정·다른 학원에 적용되지 않나, 대행 기록이 남나.

### B. 돈·출결 규칙

읽을 것: `docs/product/functional-spec.md` 해당 절, `docs/harness/decision-log.md` 최근 결정.

- 회차권 차감·반 회차·서비스 회차·환불, 수강료 월 기록(snapshot), 급여(비율제·지급 잠금), 교재 결제·입출입내역 계산이 **화면과 서버가 같은 규칙**인가.
- 입금 완료 기록·지급 완료 달·출석 확정 기록을 바꾸지 않나(바꾸면 막는 검사가 서버에 있나).
- 같은 요청이 두 번 와도(더블 클릭, 재시도, 알림 재발송) 두 번 차감·기록·발송되지 않나.
- 한국 시간 기준 날짜·월 경계, 월말, 시간 미정 수업, 공휴일·휴원일.
- 돈·출결이 바뀌는 동작에 감사 기록(`audit_events`)이 남나. 개인정보를 기록에 넣지 않나.
- 데모 데이터 경로(`src/lib/demo/`)와 실제 경로의 계산이 갈라지지 않았나.

### C. DB·migration

읽을 것: `docs/engineering/supabase-migration-runbook.md`, 바뀐 migration과 그 함수의 **바로 앞 정의**.

- 재정의(`create or replace`, `drop` 후 재생성)한 함수가 최신 정의를 기준으로 했나(중간 migration의 변경을 덮어쓰지 않았나).
- migration 파일 이름(시간) 순서가 운영 이력보다 앞서지 않나.
- **앱과 DB 배포 순서**: 반환 칸·인자·이름이 바뀐 RPC를 앱이 먼저 부르면 깨지나. 깨지면 'migration 적용 후 병합'이 PR에 적혔나.
- 제약(check·unique·FK), 인덱스(새 조회 조건), 잠금 순서(학원 잠금 `pg_try_advisory_xact_lock` → 행 `for update`)와 읽고-쓰기 경합.
- **조회 상한**: Supabase API는 한 번에 `max_rows`(지금 1000)행까지만 준다. 범위 없는 전체 조회·합계가 데이터가 쌓이면 소리 없이 잘리지 않나.
- 보존·삭제 정책(상담 1년 자동 삭제, 퇴원·퇴사 보관)과 어긋나지 않나.

### D. 화면·흐름 회귀

읽을 것: `docs/engineering/design-system.md`, `docs/engineering/testing-strategy.md`.

- 목록이 PC 표·태블릿 행·폰 카드에서 같은 값·버튼을 주나(`tests/e2e/responsive-lists.spec.ts`).
- 메뉴(`src/domain/navigation.ts`)와 페이지 권한 확인이 같은 역할 규칙인가. 권한 없는 역할이 주소로 들어오면 빈 화면이 아니라 안내가 나오나.
- 저장 뒤 무효화할 React Query 키, 실패 시 입력 유지, 바로 저장(메모·체크)·자동 저장 중 이동할 때 유실.
- 날짜·월·시간 입력은 `date-time-fields.tsx`, 색·크기는 토큰만.
- 기존 흐름 회귀: 바뀐 공용 부품(`src/components/ui`, `src/components/shared`, `src/components/management`)을 쓰는 다른 화면.

### E. 알림·예약 작업·외부 연동

읽을 것: `docs/engineering/notifications-operations.md`.

- 대기열(`notification_outbox`) → 발송 라우트 → 알림함 기록·푸시·메일 경로에서 받는 사람(역할·설정·본인 제외)이 맞나, 실패 재시도 때 중복 발송되지 않나.
- pg_cron·vault 설정(`app_base_url`, `cron_secret`)과 라우트 인증(`CRON_SECRET`), 방해 금지 시간.
- 메일 본문에 사용자 입력(이름 등)을 HTML 이스케이프하나. 메일·푸시에 개인정보를 과하게 싣지 않나.
- 외부 API(Resend, Web Push, 공휴일 API, 카카오 로그인) 키가 없을 때 조용히 꺼지는지 vs 오류가 나야 하는지.

## 2. F. 배포 준비·운영 상태 (리드가 직접, 읽기 전용)

- **migration 적용 여부**: `npx -y supabase@3.1.0 db push --remote=zkzqmqtzzlgljkuctpbn --dry-run`으로 운영에 아직 없는 migration 목록. PR의 migration과 일치하는지.
- **재정의 기준이 운영과 같은지**: 바뀐 함수마다 `npx -y supabase@3.1.0 db query --read-only --remote=zkzqmqtzzlgljkuctpbn "select md5(prosrc) from pg_proc where proname = '<함수>'"` 결과를 바로 앞 migration 정의 본문 md5와 비교한다(본문은 `$$`와 `$$` 사이).
- **문서와 실제 상태**: runbook·evidence에 '적용함'이라 적힌 migration이 운영 이력에 있는지, 열린 PR 목록(`gh pr list`)과 문서의 '남은 일'이 맞는지.
- **검사**: 최신 커밋의 검사가 등록·통과했는지(`gh pr checks <번호>`).
- **env**: 새로 쓰는 env 이름이 문서(`docs/engineering/supabase-setup.md`, `notifications-operations.md`)와 `.env.local`(이름만)에 있는지. 운영(Vercel) 값은 볼 수 없으니 필요하면 Kody에게 확인 요청으로 남긴다.
- **의존성·흔적**: `pnpm-lock.yaml` 변경 이유, `console.log`·`test.only`·`describe.only`·임시 주석·`TODO(임시)`, 생성물·비밀 파일이 커밋되지 않았는지.
- 토큰이 거부되면(401, 권한 부족, IPv6 오류) 다시 시도하지 말고 runbook의 토큰 메모대로 Kody에게 요청한다.

## 3. 재확인과 분류 (리드)

에이전트 지적마다 코드를 직접 열어 확인한다. 가능하면 테스트나 로컬 DB(`npx -y supabase@3.1.0 db reset --local`, 트랜잭션 안에서 실행 후 `rollback`)로 재현한다. 오탐은 이유와 함께 '제외'로 둔다.

- **병합 전 꼭**: 운영 데이터 손상·돈 계산 오류·권한 누출·배포 순서로 운영이 깨짐·되돌리기 어려운 것.
- **고치길 추천**: 실제로 생길 수 있지만 피해가 작거나 우회가 있는 것, 테스트 공백.
- **나중에**: 품질·확장 대비. `docs/auto-dev/dev-backlog.md` 후보로 옮길 것.

## 4. 보고와 질문

1. 표 하나: `등급 / 영역 / 무엇이 문제인가(한 줄) / 근거(파일:줄) / 제안 / 재확인 방법`. 영역별 "해당 없음"과 "제외(오탐)"도 한 줄씩.
2. F의 운영 상태 확인 결과(대기 migration, md5 일치 여부, 검사).
3. `AskUserQuestion`으로 처리 범위를 묻는다(추천: '병합 전 꼭'만 지금, 나머지는 백로그). 답 전에는 고치지 않는다.

## 5. 처리 뒤

- 고친 것은 매 작업 흐름(Red → 수정 → `/simplify` → `/code-review` → `pnpm verify`, 영향 있으면 `pnpm test:e2e`)을 그대로 따른다. 수정분 코드 리뷰가 같은 구조에서 되풀이해 지적을 내면 덧대지 말고 근본 원인을 다시 정한다(`agent-loop.md` 'Code Review').
- DB migration을 고쳤으면 F의 dry-run·md5 확인을 적용 직전에 한 번 더 한다.
- `docs/harness/release-review-log.md`에 한 줄 남긴다: 날짜, 모드(PR 번호·주간), 범위(커밋), 결과 건수(꼭·추천·나중·제외), 처리한 것, 마지막 검토 커밋.
- 남긴 것은 `dev-backlog.md`나 `open-questions.md`로 옮긴다.
