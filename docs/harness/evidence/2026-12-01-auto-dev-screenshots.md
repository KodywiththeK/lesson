# 2026-12-01 자동 개발 스크린샷 스크립트 (T1-1)

## 변경

- `pnpm screenshots`: 데모 데이터(`NEXT_PUBLIC_E2E_DEMO=1`)로 빌드하고 `playwright.screenshots.config.ts`(포트 3108)로 메뉴의 모든 화면을 375·768·1280 폭으로 찍는다. 저장 위치는 `.auto-dev-tmp/screenshots/<SHOTS_LABEL>/`이고 git이 무시한다.
- `src/lib/auto-dev/screenshot-targets.ts`: 찍을 화면 목록을 `mainNavigation`에서 뽑는다(하위 메뉴가 있으면 하위만, 같은 경로는 한 번, 메뉴 밖 `/me/inbox` 추가). 폭 세 가지도 여기 둔다.
- 문서: `docs/harness/commands.md`, `docs/auto-dev/dev-team.md`(체크리스트 3 완료, 매일 순서 3), `docs/auto-dev/dev-backlog.md`(T1-1 완료, T1-2 날짜 고정 메모, D-7).
- 패키지 추가 없음(Playwright는 이미 있다).

## Red → Green

- Red: `src/lib/auto-dev/screenshot-targets.test.ts`를 먼저 쓰고 `Cannot find module './screenshot-targets'`로 실패하는 것을 확인했다.
- Green: 구현 뒤 4개 테스트 통과.
- 옛 주소 `/me/notifications`는 `/settings/notifications`로 넘어가는 화면이라 같은 사진이 두 번 찍혀 목록에서 뺐다.

## 검증

- `pnpm screenshots`: 빌드 포함 약 39초. 옛 주소를 뺀 뒤 다시 찍어 25개 화면 × 3폭 = 75장 통과(촬영만 14초).
- 직접 본 사진: 레슨 시간표(PC), 선생님 월급(폰, 표가 카드로 바뀜), 알림 설정(PC). 모두 데모 데이터로 그려졌고 로그인·오류 화면이 아니다.
- `pnpm verify` 통과(아래 커밋 전 실행).

## 품질

- 가독성: 화면 목록 규칙이 함수 하나(10줄)에 있고 스펙 파일은 찍기만 한다.
- 예측 가능성: 메뉴가 늘면 따로 고치지 않아도 같이 찍힌다. 실제 메뉴 전체를 담는지 테스트가 지킨다.
- 응집도: 자동 개발용 코드는 `src/lib/auto-dev/`, 스펙은 `tests/screenshots/`에 둔다.
- 결합도: `test:e2e` 설정과 나눠 서로 영향을 주지 않는다. 두 스크립트 모두 `.next`를 다시 빌드한다는 점은 같다.
- simplify 결과: 재사용·단순화·효율·위치 네 갈래를 에이전트로 나눠 점검했다.
  - 고침: 스크린샷 Playwright 설정이 e2e 설정을 복사하던 것을 가져와 덮어쓰기로 바꿈(기기 설정도 e2e와 같아짐), 포트를 상수 하나로. 데모 빌드를 `build:demo`로 빼서 `test:e2e`와 함께 씀. 구현을 그대로 다시 계산하던 테스트와 폭 값만 옮겨 적은 테스트를 지우고, 겹침·필수 화면 확인으로 바꿈. 메뉴 밖 화면 목록 상수를 기본값으로 합침.
  - 남김: `networkidle` 대기(데모 데이터가 브라우저에서 그려져 사진 정확도가 먼저), 화면마다 폭별로 새로 여는 방식(처음 연 폭에 따라 사이드바 접힘 등이 달라 크기만 바꾸면 실제와 다름), 서버 재사용 끄기(전후 비교 때 옛 빌드 서버를 쓰지 않게), 320·1024 폭 추가(dev-team.md 기준 세 폭 유지, 필요하면 T1-3에서), 알림함 주소 상수화(변경 범위 밖 파일).

## 남은 위험

- 데모 데이터가 오늘 날짜 기준이라 날마다 사진이 달라진다. 픽셀 비교(T1-2) 전에 날짜 고정이 필요하다.
- 데모 학원 이름이 실제 고객 이름과 같다(D-7).
- 대화창·드롭다운을 연 상태는 찍지 않는다. 필요하면 화면별 동작을 더한다.
