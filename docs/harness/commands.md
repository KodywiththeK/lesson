# 명령어 기준

이 문서는 하네스가 사용하는 표준 명령어를 정의한다. 패키지 스크립트를 추가하거나 바꾸면 이 문서를 함께 갱신한다.

## 프로젝트

- `pnpm install`: `pnpm-lock.yaml` 기준으로 의존성을 설치한다.
- `pnpm dev`: 로컬 개발 서버를 실행한다.
- `pnpm build`: production build를 실행한다. 현재 환경에서는 Next 16 Turbopack 빌드가 내부 포트 바인딩 오류를 내므로 `next build --webpack` 경로를 사용한다.
- `pnpm lint`: ESLint로 소스 파일을 검사한다.
- `pnpm typecheck`: TypeScript 타입 검증을 실행한다.

## 테스트

- `pnpm test`: Vitest watch 모드로 unit/component 테스트를 실행한다.
- `pnpm test:run`: CI형 Vitest 단일 실행을 수행한다.
- `pnpm test:watch`: Vitest watch 모드를 명시적으로 실행한다.
- `pnpm test:components`: 컴포넌트 테스트 프로젝트만 실행한다.
- `pnpm build:demo`: 데모 데이터(`NEXT_PUBLIC_E2E_DEMO=1`)로 production build를 만든다. `test:e2e`와 `screenshots`가 함께 쓴다. Supabase 공개 주소·키가 쉘에 없으면 가짜 로컬 값(`http://127.0.0.1:54321`)을 넣는다. `.env.local`이 없는 자동 개발 작업 폴더에서도 같은 결과가 나오게 하고, 데모 빌드가 운영 DB를 가리키지 않게 하려는 것이다. 응답은 e2e가 `page.route`로 가짜로 채운다.
- `pnpm test:e2e`: 데모 빌드 뒤 Playwright E2E를 실행한다. 기본 포트는 `127.0.0.1:3107`이다.
- `pnpm test:e2e responsive-lists`: 폭별 목록 일관성 검사만 돌린다(데모 빌드 포함). 목록 화면을 PC 표(1280)·태블릿 행(768)·폰 카드(375)로 열어 행 수, 열 값, 행 안 버튼·링크 이름이 PC 표와 같은지 본다. 빌드가 이미 있으면 `NEXT_PUBLIC_E2E_DEMO=1 pnpm exec playwright test responsive-lists`로 바로 돌린다.
  - 도우미: `tests/e2e/helpers/responsive-list.ts`의 `expectSameListAcrossWidths(page, 설정)`. 설정은 `path`(경로), `table`(표의 `aria-label`), `columns`(비교할 머리글 = 좁은 화면 항목명), `rowActions`(행마다 있어야 할 버튼·링크 이름)다.
  - 화면 더하기: `tests/e2e/responsive-lists.spec.ts`의 `cases`에 한 줄 넣는다. 폭마다 안 맞는 화면은 고치기 전까지 `test.fixme`로 두고 이유를 적는다.
  - '도우미 자체 검사' 4개는 일부러 화면을 어긋나게 만들고 실패를 기대한다(`test.fail`). 목록에 ✘로 보여도 합계가 `passed`면 정상이다.
  - 시각은 스크린샷과 같은 2026-08-21 12:00 KST로 고정한다. 한 폭에서만 숨은 칸은 `(숨김)`, 항목명이 머리글과 다르면 `[항목명: …]`으로 차이에 드러난다.
- `pnpm test:e2e:ui`: Playwright UI 모드로 디버깅한다.
- `pnpm verify`: `lint` → `typecheck` → `test:run`을 차례로 실행한다. 자동 개발(`docs/auto-dev/dev-team.md`)의 커밋 전 기본 검증이다. 화면이 넓게 바뀌면 `pnpm test:e2e`를 더한다.
- `pnpm screenshots`: 데모 데이터로 빌드한 뒤 메뉴의 모든 화면을 폰(375)·태블릿(768)·PC(1280) 폭으로 찍어 `.auto-dev-tmp/screenshots/<SHOTS_LABEL>/`(기본 `current`)에 저장한다. 검사가 아니라 사진만 찍는다(`playwright.screenshots.config.ts`, 포트 3108). 전후를 눈으로 볼 때는 `SHOTS_LABEL=before`·`after`로 두 번 찍는다. 대상 목록은 `src/lib/auto-dev/screenshot-targets.ts`가 메뉴에서 뽑는다. 브라우저 시각은 2026-08-21 12:00 KST(시간대 Asia/Seoul)로 고정한다.
- `pnpm screenshots:baseline`: 같은 화면을 찍어 기준 사진으로 `.auto-dev-tmp/screenshots/baseline/`에 덮어쓴다. main에서 돌린다.
- `pnpm screenshots:compare`: 브랜치에서 같은 화면을 찍어 기준과 픽셀 비교한다. 바뀐 화면이 있으면 실패하고 `.auto-dev-tmp/compare/changed.txt`(화면 · 폭, 폴더)와 폴더마다 `-expected`·`-actual`·`-diff.png`를 남긴다. 파일이 없으면 차이 0개다.
  - 순서: `git switch --detach origin/main && pnpm screenshots:baseline && git switch - && pnpm screenshots:compare`
  - 워크트리에서는 main이 다른 폴더에 체크아웃돼 있어 `git switch main`이 막히므로 `--detach origin/main`을 쓴다.

## Supabase

- `supabase --help`: CLI 사용 전 현재 명령을 확인한다.
- `supabase login`: 원격 프로젝트에 CLI로 접근해야 할 때 로그인한다.
- `supabase link --project-ref <project-ref>`: 로컬 repo와 원격 Supabase 프로젝트를 연결한다.
- `supabase migration new <name>`: migration 파일을 만든다.
- Supabase MCP `apply_migration`: MCP가 사용 가능할 때 원격 DB DDL migration을 적용하는 기본 경로다.
- Supabase MCP `list_migrations`: 원격 migration history와 로컬 파일명 정렬 여부를 확인한다.
- Supabase MCP `execute_sql`: migration 적용 후 실제 schema를 검증한다.
- `supabase db push --dry-run`: MCP가 없고 CLI 로그인이 되어 있을 때 적용 전 migration 영향을 확인한다.
- `supabase db push`: MCP가 없고 CLI 로그인이 되어 있을 때 사용자 승인 후 원격 DB에 migration을 적용한다.
- `supabase db push --dry-run --db-url "$POSTGRES_URL_NON_POOLING"`: CLI 로그인 대신 direct DB URL이 있을 때 적용 전 영향을 확인한다.
- `supabase db push --db-url "$POSTGRES_URL_NON_POOLING"`: CLI 로그인 대신 direct DB URL이 있을 때 사용자 승인 후 적용한다.
- `supabase db reset --local --no-seed`: Docker 기반 로컬 DB에 migration을 처음부터 적용해 검증한다.
- `supabase db lint --local --fail-on error`: 로컬 DB schema lint를 실행한다.
- `supabase db advisors`: 사용 가능할 때 데이터베이스 advisor를 실행한다.
- `docs/engineering/supabase-migration-runbook.md`: 실제 원격 migration 적용 순서의 SSOT다.

## PDF

- `pdfinfo <file>`: PDF 메타데이터와 페이지 수를 확인한다.
- `pdftotext -layout <file> <output.txt>`: 레이아웃을 보존해 텍스트를 추출한다.
- `pdftoppm -png <file> <prefix>`: PDF 페이지를 PNG로 렌더링한다.
- `pdfplumber`: 텍스트와 표 추출을 보조한다.
- `tesseract <image> <output> -l kor+eng`: 이미지 기반 텍스트 OCR fallback을 수행한다.

## Git

- `git status --short --branch`: 작업 전후 변경 상태를 확인한다.
- `git init -b main`: 저장소를 `main` 브랜치로 초기화한다.
- `git remote add origin git@github.com:KodywiththeK/lesson.git`: GitHub remote를 연결한다.
- `git add <path>`: 논리적 작업 단위에 맞는 파일을 stage한다.
- `git commit -m "<type>(<scope>): <summary>"`: 컨벤션에 맞춰 커밋한다.
- `git log --oneline --decorate -5`: 최근 커밋을 확인한다.

## 규칙

- 스크립트와 이 문서가 다르면 작업 완료로 보지 않는다.
- 파괴적 명령은 사용자가 명시적으로 승인한 경우에만 실행한다.
- 샌드박스 제한으로 실패한 명령은 같은 명령을 승인 권한으로 재실행하고, 결과를 증거에 남긴다.

## 검수 (2026-12-05)

- `/simplify`: 매 작업 정리 패스(재사용·단순화·효율·근본 수정). 저장소 스킬 `.agents/skills/simplify/SKILL.md`.
- `/code-review`: 매 작업 정확성 리뷰(정리 패스 뒤). 체크리스트는 `docs/engineering/code-quality.md` '정확성 코드 리뷰'.
- `/release-review <PR 번호>` · `/release-review weekly`: 배포 전 넓은 검토. `.claude/skills/release-review/SKILL.md`, 기록 `docs/harness/release-review-log.md`.
