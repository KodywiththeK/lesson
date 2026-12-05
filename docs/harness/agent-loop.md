# 자율 에이전트 루프

하네스 루프는 다음 순서를 따른다.

```text
Discover -> Plan -> Red -> Green -> Refactor -> Verify -> Consolidate -> Simplify -> Code Review -> Evidence -> Commit -> (병합 전) Release Review
```

## Discover

- 관련 문서와 기존 코드를 먼저 읽는다.
- `docs/product/pdf-understanding.md`와 `docs/product/open-questions.md`를 확인한다.
- 코드 품질에 영향이 있는 작업은 `docs/engineering/code-quality.md`를 확인한다.
- PDF 기반 요구사항은 텍스트 추출본과 렌더 이미지 노트를 함께 확인한다.
- Supabase 작업은 최신 Supabase 문서와 changelog를 확인한 뒤 진행한다.

## Plan

- 작업을 작은 phase로 나눈다.
- 작성할 테스트 파일과 시나리오를 먼저 이름 붙인다.
- 작업 완료를 증명할 검증 명령을 정한다.
- 제품 정책, 민감 권한, 계산 기준, UX 의사결정처럼 문서/코드에서 안전하게 추론할 수 없는 결정은 사용자에게 질문한다.

## Red

- 요구사항을 포착하는 가장 작은 실패 테스트를 작성한다.
- 실패가 setup 문제가 아니라 누락된 동작 때문인지 확인한다.
- 진행을 위해 기존 테스트를 약화하지 않는다.

## Green

- 실패 테스트가 요구하는 최소 구현만 한다.
- 회차권, 출석, 보강, 미납, 급여 같은 규칙은 가능한 한 UI 밖의 도메인 함수로 둔다.
- 현재 phase와 무관한 리팩터링은 미룬다.

## Refactor

- 이름, 경계, 중복, 데이터 흐름을 정리한다.
- 의미 있는 리팩터링마다 테스트가 계속 통과하는지 확인한다.

## Verify

- `docs/harness/verification-matrix.md`에 맞는 검증을 실행한다.
- UI 변경은 브라우저에서 데스크톱/모바일을 확인한다.
- Supabase 변경은 역할별 RLS와 접근 권한을 검증한다.

## Consolidate

- `docs/harness/quality-consolidation.md`를 적용한다.
- `docs/engineering/code-quality.md`의 가독성, 예측 가능성, 응집도, 결합도 기준으로 변경 diff를 리뷰한다.
- 개발 중 임시 테스트를 유지보수 가능한 회귀 테스트로 정리한다.
- 일회용 코드와 우연한 복잡성을 제거한다.

## Simplify (정리 패스, 필수)

- 이번 작업의 diff 전체(커밋 안 한 변경 포함)를 네 관점으로 다시 본다. 가능하면 관점별 독립 에이전트를 한 메시지에서 동시에 띄운다(Claude Code `/simplify`, 저장소 스킬 `.agents/skills/simplify/SKILL.md`).
  - **재사용**: 이미 있는 helper·공용 부품(`src/components/shared`, `src/components/management`, `src/domain`, 기존 SQL 함수)을 다시 만들지 않았나.
  - **단순화**: 중복, 죽은 코드, 파생 가능한 상태, 거의 같은 복사본.
  - **효율**: 반복 조회·불필요한 계산, 데이터가 몇 년 쌓이면 느려지거나 잘리는 곳.
  - **근본 수정**: 공용 구조에 특수 처리를 덧대지 않고 맞는 깊이에서 고쳤나.
- 동작을 바꾸지 않는 정리는 바로 반영하고 영향받은 테스트를 다시 돌린다. 동작이 바뀌거나 운영에 적용된 SQL 함수를 다시 만들어야 하는 정리는 이유와 함께 남긴다.

## Code Review (정확성 리뷰, 필수)

- 정리 패스 뒤에 정확성 버그만 찾는다. Claude Code는 `/code-review`, 그 밖에는 `docs/engineering/code-quality.md` '정확성 코드 리뷰' 체크리스트로 독립 에이전트 또는 직접 리뷰한다. 작은 수정도 건너뛰지 않는다.
- 찾은 문제마다: 코드를 직접 열어 재현 경로를 확인 → 실패하는 회귀 테스트(Red) → 수정 → 영향 검증 재실행.
- 고치지 않은 지적은 이유(오탐, 범위 밖, 정책 결정 필요)와 함께 evidence와 최종 보고에 남긴다. 정책 결정이 필요하면 Kody에게 묻는다.
- 고친 뒤에는 그 수정분에 다시 정리 패스·코드 리뷰를 돈다. **같은 구조에서 지적이 되풀이되면 덧대지 말고 멈춰서 근본 원인을 다시 정한다**(2026-12-06 PR #16: 메일 선점 칸을 덧댈수록 유실 경로가 늘었고, '메일은 보조 채널, 사건 완료와 분리'로 바꾸자 수렴했다). 공용 구조(예: `createNotify`)를 바꾸는 수정은 다른 사용처(아침 브리핑 등)의 재시도·회귀를 함께 본다.
- 끝내는 기준: 새로 나온 지적이 나중에(nit)나 기존 구조(pre_existing) 뿐이면 멈추고, 그것들은 백로그로 옮긴다.

## Evidence

- `docs/harness/evidence-template.md` 또는 작업별 evidence 문서에 결과를 기록한다.
- 실행하지 못한 명령이 있으면 이유를 남긴다.

## Commit

- `docs/harness/git-workflow.md`의 컨벤션을 따른다.
- 검증된 논리적 작업 단위를 작업 브랜치에 커밋하고 PR로 올린다. 커밋·push는 사용자 지시가 있을 때만 한다.

## Release Review (배포 전 넓은 검토)

- `main` 병합 = 운영 배포다. Kody가 병합하는 PR(DB migration·돈·출결·권한·새 기능)은 병합 전에, 자동 개발이 자동 병합한 변경은 일요일 회고 때 지난 검토 이후 쌓인 `main` 변경을 모아 `/release-review`를 돌린다(`.claude/skills/release-review/SKILL.md`, 기록은 `docs/harness/release-review-log.md`).
- 결과는 **병합 전 꼭 / 고치길 추천 / 나중에**로 묶어 보고하고, 어디까지 처리할지 Kody에게 묻는다. DB 적용·병합은 Kody 답을 받은 뒤 한다.
