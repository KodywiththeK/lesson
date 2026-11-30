# 2026-11-30 마디마디 자동 개발 기준

## 변경

- `docs/auto-dev/dev-team.md`: 자동 개발팀 규칙(자율·금지 영역, 데이터 원칙, 자동 병합·금지 경로, 고르는 법, 보고서 형식, 시작 체크리스트). 모두의무대 `modu-stage/dev-team.md`를 참고했다.
- `docs/auto-dev/dev-backlog.md`: 갈래(남은 기능·고도화·수정 보완·최적화)별 기준과 후보 목록.
- `package.json`: `verify` 스크립트(lint → typecheck → test:run). `docs/harness/commands.md` 갱신.
- `BRAND-INBOX.md`: 본사 러너 확장 요청 한 줄.

## Kody 결정 (2026-11-30)

- 본사 러너를 넓혀서 함께 쓰고, 규칙·백로그·보고서는 lesson 레포에 둔다.
- 보고는 Slack 새 채널(`#p-madimadi`)로 받는다.
- 자동 병합 범위는 모두의무대처럼 넓게: 새 기능·DB·금지 영역·패키지 변경만 Kody가 병합한다. 금지 영역을 돈(회차권·수입·급여·교재 결제)·출결·로그인·권한·개인정보·알림으로 옮긴 것은 이번에 정한 해석이다.
- 실행 시각은 모두의무대 새벽 작업 바로 다음이다.

## 검증

- `pnpm verify`: lint·typecheck 통과, Vitest 297파일 2,711개 테스트 통과.
- 제품 코드는 바뀌지 않아 Red 단계는 없다(스크립트·문서 변경).

## 품질

- 가독성: 규칙은 dev-team.md, 할 일은 dev-backlog.md에 나눠 두고, 기존 SSOT(code-quality, design-system, migration runbook)는 다시 쓰지 않고 링크한다.
- 예측 가능성: 갈래마다 '완료 기준'과 자동 병합 여부를 표에 둔다.
- 응집도: 자동 개발 문서는 `docs/auto-dev/`에 모으고, 러너가 찾는 보고서 경로(`docs/auto-dev/날짜.md`)도 같은 곳이다.
- 결합도: 러너 설정값은 whats-your-dream에서 바꾸고, 이 레포는 규칙만 소유한다.
- simplify 결과: 문서·스크립트만 바뀌어 코드 simplify 대상이 없다.

## 남은 위험

- 러너 확장(체크리스트 6), Vercel PR 미리보기 검사(4), Slack 채널(5), 스크린샷 준비 PR(3)이 남아 있어 아직 켤 수 없다.
- 금지 경로는 파일 이름 기준이라 넓게 걸린다. `ticket`, `pass` 같은 단어 때문에 자동 병합이 안 되는 PR이 생기면 일요일 회고에서 목록을 줄인다.
