# TeamTime 통합 UI 규격

적용 범위: public/style.css 및 해당 스타일을 사용하는 화면. 별도 synthesis 작업 공간은 별도 검증 후 통합한다. CSS의 실제 토큰과 반응형 재정의가 구현의 기준이다.

| 역할 | 토큰 / 규격 |
| --- | --- |
| 간격 | [ui-spacing.md](ui-spacing.md), --gap-*, --inset-* |
| 글꼴 | --font-ui, Pretendard 우선 |
| 페이지 제목 | --type-page, 28–32px |
| 섹션 제목 | --type-section, 20px |
| 카드 제목 | --type-card, 17px |
| 본문 | --type-body, 15px |
| 컨트롤 / 보조 정보 | --type-control 14px / --type-meta 13px |
| 입력 텍스트 | 16px |
| 굵기 | --type-weight-body 400, --type-weight-control 600, --type-weight-heading 700 |
| 기본 / 밀집 컨트롤 | --control-height 44px / --compact-height 36px (모바일 터치 영역 44px) |
| 인라인 대상 | --inline-target 24px |
| 카드 / 컨트롤 모서리 | --surface-radius 14px / --control-radius 8px |
| 세부 / 작은 모서리 | --radius-detail 4px / --radius-small 6px |
| 테두리 | --border-width 1px, --edge / --field-edge |
| 아이콘 | --icon-size 20px, --icon-inline-size 18px; 선 2px / 1.5px |
| 색상 | --ink, --muted, --canvas, --surface, --surface-subtle, --accent*, --status-* |
| 그림자 | --surface-shadow, 다크 테마에서는 기존 재정의 |
| 포커스 | --focus-ring, --focus-width 2px, --focus-offset 2px |
| 전환 | --motion-control 150ms, reduced-motion에서는 제거 |
| 레이어 | navigation 5, modal 10, tooltip 30, help 40, toast 100 (각 --layer-* 토큰) |
| 작업 공간 | --workspace-width 1340px, --workspace-side 230px |

## 컴포넌트 규칙
- 버튼: 주요 작업과 보조 작업, 위험 작업을 의미로 구분한다. 기존 버튼 스타일을 재사용하며 한 그룹의 높이와 정렬을 맞춘다.
- 폼: 실제 label과 입력 요소를 연결하고 오류는 텍스트로 제공한다. 관련 컨트롤보다 그룹 간격을 넓게 유지한다.
- 카드: 공통 제목 역할, 내부 여백, 테두리, 모서리를 사용한다. 제목과 액션의 읽기 순서를 유지한다.
- 모달: 기존 모달 구조와 닫기 동작을 사용하고 키보드 포커스, Escape, 스크롤 및 작은 화면을 확인한다.
- 상태: 로딩, 빈 상태, 오류, 성공, 비활성 상태를 명확히 구분한다. 색상만으로 의미를 전달하지 않는다.
- 접근성: 일반 텍스트 대비 4.5:1, 큰 텍스트 및 필요한 비텍스트 UI 대비 3:1을 목표로 검증한다. 키보드 접근과 보이는 포커스를 유지한다.
- 반응형: 기존 분기점을 우선 사용하며 긴 한국어 이름과 320px 화면에서도 잘림 및 페이지 가로 넘침이 없어야 한다.
- 예외: 달력 셀, 시간축, 차트, 아이콘 광학 보정, 스크롤 오프셋 및 내부 stacking context는 기능적 기하로 분리한다. 예외 추가 시 이유와 검증 방법을 기록한다.
- 테마: 직접 색상 추가보다 의미 토큰을 우선한다. 네 가지 기존 테마에서 대비와 상태 표현을 확인한다.

## 검증 및 변경
npm test는 핵심 토큰의 계약을 확인한다. 기존 Playwright 테스트는 9개 너비에서 주요 화면의 타이포그래피, 컨트롤 기하, 회의 추천 간격 등을 검증한다. 이 검사는 모든 CSS 선언이나 모든 상태의 완전한 준수를 증명하지 않는다. PR에서 실제 화면과 예외를 검토한다. 기존 레이아웃을 일괄 치환하지 않는다.
