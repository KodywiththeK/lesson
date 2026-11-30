# 2026-11-30 알림 설정 메뉴 이동 · 기존 원장 대표 메일 교체

## 요약

- 알림 설정을 `/me/notifications`에서 설정 하위 메뉴 맨 위(`/settings/notifications`)로 옮겼다. 선생님에게도 설정 메뉴가 생기고 그 안에는 알림 설정만 보인다(사용자 결정 2026-11-30). 옛 주소는 새 주소로 넘긴다(이미 보낸 메일·푸시 링크 보호).
- 테스트 메일이 `owner@lesson.local`로 가던 원인: 기존 데모 원장 계정에 카카오를 연결해도 Supabase 대표 메일(`auth.users.email`)은 시드 임시 주소 그대로다. 테스트 메일·아침 메일은 모두 대표 메일을 쓴다. 운영 읽기 전용 조회로 확인: 대표 메일 도메인 `lesson.local`, identity는 email(lesson.local)과 kakao(naver.com), 비밀번호 해시 남아 있음.
- 사용자 결정: 대표 메일만 카카오 메일로 바꾼다. 옛 이메일 로그인·비밀번호는 그대로 둔다.

## Red → Green

- 메뉴·권한·셸·알림함 링크·아침 메일 링크·테스트 푸시 주소 테스트를 먼저 바꿔 6건 실패를 확인했다. `my-notifications` 기능 키(모든 구성원), 메뉴 항목, 페이지 이동, 옛 주소 redirect로 통과했다. 선생님 메뉴 테스트는 결정에 맞게 "설정 보임, 회차권 설정 숨김"으로 고쳤다.
- migration 계약 테스트(`legacy-owner-email-contract.test.ts`)는 파일이 없어 실패했고, `20261130000000_legacy_owner_kakao_email.sql`로 통과했다.

## Verify

- `pnpm lint` 통과, `pnpm typecheck` 통과, `pnpm test:run` 293개 파일·2,679개 통과.
- 로컬 Supabase `db reset --local` 전체 적용. 롤백 트랜잭션에서 migration 본문 실행: 카카오 identity가 있으면 대표 메일이 카카오 메일(소문자)로 바뀌고 확인 시각 유지, 다시 실행하면 변화 없음, 다른 계정이 같은 메일을 쓰면 바꾸지 않음.
- 운영 읽기 전용: 기존 원장 kakao identity 1건, 같은 메일을 쓰는 다른 계정 0건. `db push --dry-run` 대상은 이 1건뿐.
- 브라우저(데모 빌드, 375px): `/me/notifications` → `/settings/notifications` 이동, 제목 "설정", 하위 탭 맨 앞 "알림 설정" 선택, 가로 넘침 없음. 레슨 시간표 헤더도 한 줄.

## 운영 적용

- 2026-11-30 `db push --dry-run`으로 대상 1건 확인 후 적용. 원격 이력 83건, 마지막 `20261130000000`. 읽기 전용 확인으로 대표 메일 도메인 `naver.com`, 메일 확인 상태 유지.
- `/simplify` 4관점 검토는 변경이 작아 생략했다(사용자에게 알림).

## 남은 일

- 원장이 테스트 메일을 다시 보내 카카오 메일함에서 받는지 확인한다.
- 옛 이메일 로그인·공개된 데모 비밀번호는 남아 있다(사용자 결정). `/auth/retire-email` 정리는 별도로 한다.
