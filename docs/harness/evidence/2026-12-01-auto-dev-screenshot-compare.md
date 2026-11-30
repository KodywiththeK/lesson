# 2026-12-01 자동 개발 화면 전후 비교 (T1-2)

## 변경

- `tests/screenshots/screens.spec.ts`: 화면마다 `page.clock.setFixedTime(2026-08-21 12:00 KST)`. 데모 데이터가 몰려 있는 평일이고 e2e가 가장 많이 쓰는 시각이다. `SHOTS_COMPARE=1`이면 `toHaveScreenshot`으로 기준과 비교하고, 실패한 화면을 `.auto-dev-tmp/compare/changed.txt`에 적는다.
- `playwright.screenshots.config.ts`: 기준 위치 `.auto-dev-tmp/screenshots/baseline/`, 비교 결과 `.auto-dev-tmp/compare/`, 허용 오차 `threshold 0.1`·`maxDiffPixels 0`, 시간대 `Asia/Seoul`, `reducedMotion: "reduce"`.
- `package.json`: `screenshots:baseline`(main, `--update-snapshots=all`), `screenshots:compare`(브랜치, `--update-snapshots=none`). 둘 다 `pnpm screenshots`에 인자를 더한 것이다. 의존성 변경 없음.
- 문서: `docs/harness/commands.md`, `docs/auto-dev/dev-team.md` '매일 하는 순서' 3, `docs/auto-dev/dev-backlog.md` T1-2 완료.

## Red → Green

- 순수 함수를 새로 만들지 않아 단위 테스트는 없다. 스펙 자체를 두 가지로 확인했다.
- 결정성: 기준을 찍은 뒤 다시 빌드해 비교 → 1회 차에 `finance-overview · tablet` 92픽셀 차이. 원인은 Recharts 막대·라벨의 JS 애니메이션(`animations: "disabled"`는 CSS만 멈춤). Recharts가 `prefers-reduced-motion`을 따르므로 설정에서 `reducedMotion: "reduce"`로 고쳤다. 그 뒤 기준 다시 찍기 + 비교 3회 연속 차이 0개(25개 화면 × 3폭 = 75장).
- 감지: 대시보드 설명 문구를 임시로 바꾸고 비교 → `dashboard` 폰·태블릿·PC 3장만 실패, diff 사진에 바뀐 글자만 표시. 원복 후 커밋에 넣지 않았다.
- 서버 렌더 날짜: 데모 화면은 모두 클라이언트에서 그려 `page.clock`으로 잡힌다(시간표 '오늘' 8월 21일, 수입 관리 2026-08 확인). 빌드 시각이 다른 두 빌드끼리 비교해도 차이 0개.

## 검증

- 시간: `screenshots:baseline`·`compare` 각각 빌드 포함 약 30초(촬영만 15초 안팎).
- `pnpm screenshots`(사진만 찍기) 75장 그대로 통과.
- `pnpm verify` 통과(커밋 전 실행).
- `simplify` 스킬(재사용·단순화·효율·위치 4갈래 병렬) 재실행: 스펙·설정 머리 주석의 명령·경로 설명을 `commands.md` 한 곳으로 모으고, `commands.md`의 긴 비교 줄을 순서·워크트리 안내 두 줄로 나눴다. 코드 동작 변경 없음, `pnpm verify` 다시 통과.

## 품질

- 가독성: 찍기와 비교가 한 스펙에서 마지막 한 줄만 갈린다.
- 예측 가능성: 시각·시간대·움직임을 고정해 날마다, 맥마다 같은 사진이 나온다. `changed.txt`가 없으면 차이 0개다.
- 응집도: 비교 설정은 스크린샷 설정 한 곳, 명령은 `pnpm screenshots` 위에 얹었다.
- 결합도: `test:e2e` 설정은 건드리지 않았다.
- simplify 결과: 첫 커밋 전에는 네 갈래를 직접 검토했고, 뒤에 `simplify` 스킬로 네 갈래를 병렬로 다시 돌렸다(고친 것은 '검증').
  - 고침: 새 두 명령이 `build:demo && … playwright test -c …` 줄을 복사하던 것을 `SHOTS_COMPARE=1 pnpm screenshots --update-snapshots=…`로 줄였다. 흔들린 차트는 화면별 mask 대신 설정의 `reducedMotion`으로 원인에서 막았다.
  - 남김: `SHOTS_COMPARE`를 설정과 스펙 두 곳에서 읽음(각 진입점이 한 줄씩, 공용 모듈을 만들 만큼 아님). e2e 여러 파일에 흩어진 같은 고정 시각(범위 밖). `maxDiffPixels: 0`은 기본값과 같지만 뜻을 드러내려 둠. 바뀐 화면 목록은 전용 reporter 대신 `afterEach` 한 곳(작아서). 기존 `networkidle` 대기(이번 변경 밖).

## 남은 위험

- 기준은 main에서 찍어야 한다. 이 PR이 병합되기 전 main에는 비교 명령이 없다.
- 대화창·드롭다운을 연 상태는 여전히 찍지 않는다.
- 폰트·Chromium 버전이 바뀌면 기준을 다시 찍어야 한다(같은 맥에서 main → 브랜치 순으로 바로 찍으면 문제없다).
