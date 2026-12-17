# Teamtime 개발 지침

## UI·UX 스킬 사용

프로젝트 루트의 `.agents/skills/<name>/SKILL.md`에 Codex용 스킬을 저장합니다. 사용자가 `$better-interface`처럼 이름을 지정하면 해당 `SKILL.md`를 먼저 읽습니다. 스킬이 가리키는 참고 파일은 같은 스킬 디렉터리를 기준으로 찾습니다. Codex의 스킬 목록에 즉시 표시되지 않으면 저장소 루트에서 새 세션을 열거나 해당 `SKILL.md`를 직접 읽습니다.

UI 변경이나 검토에 관련 있는 스킬만 사용합니다. 기존 화면을 전반적으로 검토할 때는 `better-interface`를, 변경분만 검토할 때는 사용자가 지정한 `interface-review`를 사용합니다. 모바일·PC 레이아웃 작업에는 `better-layout`을 적용하고, 사용자가 `viewport-audit`를 지정하면 실제 화면 너비별로 확인합니다. 원본에 `disable-model-invocation: true`가 있는 스킬은 사용자가 요청했을 때만 사용합니다.

| 스킬 | 사용 범위 |
| --- | --- |
| `better-interface` | 화면과 사용자 흐름의 전반적인 검토 |
| `better-accessibility` | 키보드, 포커스, 폼, 스크린리더 |
| `better-colors` | 팔레트, 색상 토큰, 대비 |
| `better-layout` | 정렬, 간격, 반응형 배치 |
| `better-motion` | 전환, 애니메이션, 드래그 |
| `better-typography` | 글꼴, 크기, 행간, 줄바꿈 |
| `better-ui` | 아이콘, 테두리, 그림자 등 시각적 마감 |
| `better-writing` | 버튼, 오류, 빈 상태 등 화면 문구 |
| `build-design` | Figma 또는 이미지 기반 화면 구현 |
| `interface-review` | 브랜치와 PR의 UI 변경 검토 |
| `explain-interface` | 화면과 인터랙션 구현 방식 설명 |
| `break` | 다양한 입력·표시 조건에서 컴포넌트 점검 |
| `state-machine` | 모의 데이터로 컴포넌트 상태별 재현 |
| `variant` | 컴포넌트 대안 비교 |
| `viewport-audit` | 화면 너비별 UI 검증 |
| `afk` | 사용자 지정 범위 내에서 비동기 개선 작업 |
| `upskill` | 프로젝트 작업 흐름에 맞는 스킬과 자동화 제안 |

원본 `skills/` 전체를 `f8457b0f6c786ae1342d20ecd85ef8e332d652a2`에서 복사했습니다. 갱신할 때는 원본 지침, 참고 파일, 에이전트 메타데이터와 MIT 라이선스 원문을 함께 유지합니다. [원본 저장소](https://github.com/jakubkrehel/skills/tree/f8457b0f6c786ae1342d20ecd85ef8e332d652a2) · [MIT 라이선스](.agents/skills/LICENSE)

## UI 간격 규격

UI 변경 시 [공통 간격 규격](docs/ui-spacing.md)을 준수합니다. 기존 CSS 디자인 토큰을 우선 사용하고 부모의 gap과 자식 margin을 중복 적용하지 않습니다. 예외는 이유를 기록하며 모바일·PC에서 확인합니다.

## 통합 UI 디자인 시스템

모든 UI 변경 전에 [통합 UI 규격](docs/design-system.md)을 확인합니다. 의미 토큰과 기존 컴포넌트를 재사용하고 예외를 기록합니다. npm test 및 관련 브라우저 테스트를 실행하며, 검증하지 않은 항목은 PR에 명시합니다.
