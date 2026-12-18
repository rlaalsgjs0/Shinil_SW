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
| 레이어 | navigation 5, modal 10, help 40, toast 100 (각 --layer-* 토큰) |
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

## 상태 및 동작 계약

| 컴포넌트 | 정상 / 상태별 규칙 |
| --- | --- |
| 버튼 | 기본 44px, 보조 밀집형은 기존 예외 적용. disabled는 실제 disabled 속성, --opacity-disabled 및 not-allowed 사용. |
| 입력 / 선택 | 실제 label, 포커스 표시, 오류 문구 연결. 필수 여부는 색상만으로 표시하지 않는다. |
| 카드 | 공통 제목, surface 및 inset 토큰. 내용이 없으면 빈 상태를 표시한다. |
| 배지 | 의미별 --status-* 색상과 텍스트. 클릭 동작이 있다면 버튼 또는 링크로 구현한다. |
| 빈 상태 | .empty, --inset-empty, --muted. 데이터가 없다는 설명과 가능한 다음 행동을 제공한다. |
| 오류 | .error 또는 .save-status.error, 위험 상태 토큰 및 구체적 복구 안내. |
| 로딩 | 비동기 결과 영역에 aria-busy, 완료 시 해제. 중복 요청 방지 및 상태 안내. |
| 알림 | 기존 #toast와 레이어 토큰, 중요한 오류는 사라지는 알림에만 의존하지 않는다. |
| 모달 | --modal-backdrop, surface 및 공통 여백. Escape, 닫기 버튼, 포커스 복귀, 내부 스크롤 확인. |
| 도움말 | 키보드와 포인터로 접근 가능해야 하며 필수 정보는 도움말에만 숨기지 않는다. |

이 표는 신규 및 변경 컴포넌트의 계약이다. 기존 모든 동작이 이미 검증되었다는 의미는 아니다.

## 검증 범위 및 완료 기준

- 주요 7개 작업 화면: 대시보드, 내 일정, 팀 요약, 시간표·회의, 과제·역할, 진행 현황, 설정.
- 기존 브라우저 너비별 검사: 제목과 본문 역할, 카드/입력/아이콘 기하, 화면 넘침 및 회의 추천 간격. 추가 검사: 화면에 표시되는 disabled 버튼과 빈 상태 색상.
- 정적 검사: 핵심 토큰과 간격/시각 선언 기준 목록. 현재 탐지된 선언의 개수 및 상위 조건·선택자·속성·값을 예외 목록과 정확히 비교한다. 예외 목록은 전수 승인된 규격이 아니라 검토 대상이다. 신규 또는 이동한 예외는 적용 조건과 이유를 PR에 기록한다.
- 별도 synthesis, 로그인/모달의 모든 상태, 테마별 대비 및 키보드 흐름은 별도 검증이 필요하다. 자동 검사 통과만으로 전수 검증 완료를 선언하지 않는다.
- 최종 승인 전 최신 커밋 CI 결과와 실제 화면 검토를 확인한다.

## Synthesis UI 단계적 통합

synthesis/ui/design.css의 --tt-* 토큰은 별도 CSS 범위를 유지하되 공통 컨트롤 높이, 카드/버튼 모서리, 간격, 포커스, 비활성 상태 및 컨트롤 글자 크기를 production과 일치시킨다. npm test에서 대응 토큰 값을 비교한다. 색상 팔레트, 반응형 분기, 달력/칸반 기하 및 실제 기능 동등성은 아직 통합하지 않았다. 기존 COMPATIBILITY.md의 배포 전환 조건을 유지한다.

### Line-height roles

Use `--leading-body` (1.5) for normal reading, `--leading-compact` (1.35) for compact controls and headings, `--leading-tight` (1.2) for dense headings and calendar text, and `--leading-label` (1.4) for intermediate label spacing. Existing specialized line heights remain subject to review; do not change calendar geometry solely to eliminate a literal.

### Elevation roles

Use `--surface-shadow` for ordinary surfaces and `--shadow-help`, `--shadow-modal`, and `--shadow-toast` for their respective overlays. These tokens preserve the existing elevation values; they do not imply that every overlay has identical elevation. Keep focus indicators and forced-colors outlines independent of decorative shadows.

### Calendar data palette

Calendar event fills use `--status-{available,unavailable,avoid}-bg`; event text, event edges and corresponding legend markers share the theme-aware `--status-{available,unavailable,avoid}-ink`. The unknown legend marker retains `--calendar-unknown-edge`. Verify calendar surface contrast separately, and keep textual status labels.

### Chart and heatmap palettes

Use `--data-chart-{done,doing,review,todo,blocked,unassigned}` for task data, mapped to theme-aware semantic foreground roles. Dashboard and team summary use the same 8px progress bars, track, status fills and native accessible progress markup; member bars use the accent foreground. Tests check a declared fill/track contrast ratio of at least 3:1 across all four themes. The detailed and summary availability views and legends share `--data-heat-{all,some,none}` and a common unknown hatch using `--heat-hatch-step` (5px full size, 3px miniature). Existing rendered heatmap colors and slot geometry are preserved. Do not use these data colors for general buttons or text; retain textual labels. Retired schedule-grid, heat-grid and donut-chart styles have been removed; the current rendered calendar and progress markup remains unchanged.

### Specialized component dimensions

- `--checkbox-size`: 18px
- `--progress-height`: 10px
- `--progress-compact-height`: 8px
- `--legend-marker-size`: 12px
- `--calendar-date-size`: 34px
- Help trigger: `--inline-target` (24px) on desktop; `--control-height` (44px) on touch and in dialogs.

These preserve existing component geometry. Checkbox glyph size is not the interactive target size; the associated label must provide the required target. Help icons retain their 18px artwork independently of the interactive target.

### Specialized typography

Use `--type-brand` (1.125rem), `--type-badge` (.6875rem) for compact notification counts, and `--type-metric` (1.5rem) for secondary numeric metrics. Primary page headings, section headings and statistics use the existing responsive typography roles. Verify badge legibility and heading wrapping at narrow widths.

### Remaining spacing review inventory

`test/ui-spacing-exceptions.json` records the remaining literal spacing declarations by enclosing rule context, selector, property, value and rationale. This is a review inventory, not final accessibility approval. The contract test rejects additions, context changes and obsolete entries. Responsive gutters, dense calendar geometry, miniature previews and compact controls require visual review before normalization.

### Remaining visual declaration review inventory

`test/ui-visual-exceptions.json` records remaining detected visual literals by enclosing rule context, selector, property, value, category and review rationale. Font-face metadata, chart plotting geometry and screen-reader-only dimensions must not be normalized as ordinary UI sizes. Computed styles and browser accessibility checks are still required.

### Responsive layout geometry

The day and week calendar share `--calendar-axis-width` (56px); week columns use `--calendar-day-min-width` (86px), and their aggregate minimum width is calculated from the seven day columns and time axis. The individual and team calendar share a single scroll sizing rule (700px desktop cap; 60vh cap and 320px minimum up to 850px). The `.heat-scroll` class remains a team calendar interaction hook, without an independent scroll height cap. Both the detailed team calendar and summary tracks use `--calendar-slots-per-day` (48 half-hour intervals). Authentication, loading and help overlays use two `--space-4` side gutters; the modal cap subtracts two `--space-4` gutters on desktop and two `--space-2` gutters at 480px and below. Keep specialized content-width limits separate from the spacing scale.

### Workspace and overlay clearance

The main workspace now uses `--inset-page` on all sides (24px, 16px at 650px and below); desktop no longer reserves the obsolete 74px bottom-navigation space. On mobile, the bottom inset is the measured navigation height plus `--space-4`. The same measured height determines document scroll clearance and the toast offset (plus `--space-2`). The toast uses logical viewport edges, a bounded 380px content width and wrapping for unbroken messages.

`public/shared/layout-metrics.js` measures the navigation and sticky dialog header border boxes immediately after each render and observes size changes, including text wrapping and transitions across the navigation breakpoint. Old elements are disconnected when markup is replaced. The hidden desktop navigation or logged-out view reserves zero navigation height. Where ResizeObserver is unavailable, the measurement is refreshed on render only.

Dialogs keep their established 650px maximum width, 520px task drawer width, mobile/desktop gutter and modal focus behavior. Dialog scroll clearance is the measured header height plus `--gap-group`; meeting-record jump targets no longer add a second fixed 80px scroll offset. This targets the focus-not-obscured requirement (WCAG 2.2, 2.4.11), not full accessibility certification. The close control retains its 44px hit area and 20px icon. Browser tests cover the shared workspace insets and dialog clearance at the existing nine widths, a tall mobile navigation at 320px, a live switch across the 850px navigation breakpoint, and enlarged mirrored dialog headings in short 320px and 1440px viewports. The expanded-heading and navigation checks are scoped stress fixtures; full zoom, screen-reader, safe-area and real-device validation are still separate.


### Access, invitation and recovery screens

The logged-out workspace retains the 1060px content cap and 16px side gutters. It uses the shared page inset for vertical spacing (24px / 16px), a 24px desktop column gap and a 16px gap at the existing single-column breakpoint (850px). Authentication results and invitation screens keep their 580px cap. Access cards own their vertical gap rather than layering sibling margins over the grid. They use 17px card headings, 15px body text, 14px control labels and 16px input text; the 44px control minimum is retained. Only the introductory display heading remains fluid and distinct. This intentionally reduces excess top spacing and aligns the introduction and sign-in cards.

The access result separates private recovery credentials from shareable invitation credentials, with LTR code display, long-code wrapping, secondary copy controls and one final primary entry action. The existing server endpoints, credential handling and project-switch confirmation remain unchanged. Access forms retain server error messages inline, with focus and `aria-invalid` / `aria-describedby` on known invalid visible fields (WCAG 3.3.1 and 3.3.3). Form-level errors receive focus without assigning an arbitrary field; the existing toast remains supplementary. Editing the identified field or resubmitting clears stale error markup. Access-view transitions update the heading/focus and title, including joining an invited team and returning to the access workspace (WCAG 2.4.3). The invite preview preserves the back action's focus if the preview finishes while that action is focused. No additional credential storage is introduced.

Browser coverage includes all nine existing viewport widths for the access forms, 390px and 1440px creation/recovery flow errors and results, and a 320px invitation fixture for invalid links/codes, long mirrored titles with enlarged text, duplicate nicknames, successful joining and existing-member navigation. Screen-reader announcements, full-page zoom, and physical-device verification remain separate.

### Help, disclosures and feedback

Help is now an explicit button-controlled disclosure rather than hover/focus-only content (WCAG 2.1.1, 4.1.2). Each trigger has a unique controlled region, exposes its expanded state, and toggles using the native button activation keys or a tap. Only one help region remains open. Escape closes help before the enclosing dialog and restores focus; tapping or moving focus outside dismisses it. The 18px icon retains its shape, with a 24px desktop and 44px touch/dialog hit area. The panel uses the existing 260px cap and theme-aware surface, a native top layer when supported (fixed-position fallback), and viewport-clamped positioning above/below the trigger with scrollable content. Measured mobile navigation and dialog header bounds are taken into account. The CSS hover-only legacy section-info variants were unused and removed with their unused tooltip layer and shadow tokens. Background polling is deferred while help or a task action disclosure is open so it cannot silently replace the current control.

Keep native details/summary semantics. Ordinary summaries and the availability cancellation disclosure have a 44px minimum; the task-more icon retains its existing 36px desktop / 44px touch dimensions and shows its open state. Only one task-more disclosure opens at a time; outside activation/focus dismisses it, and Escape closes it and restores focus to the summary. Pointer focus waits for click before dismissing another disclosure, preventing a mobile reflow between pointerdown and activation.

The save status retains its semantic error state across renders and resets when the account changes. Feedback uses a stable polite live region for non-urgent updates (WCAG 4.1.3), with ordinary success feedback lasting five seconds and pausing while hovered or focused. Known errors and actionable warnings remain until explicitly closed or superseded by a subsequent action; error feedback uses semantic danger colors and text, with a 44px dismissal action. The existing toast is moved into the active dialog when necessary so its dismiss action participates in the existing modal keyboard trap. Screen-reader announcements, very old browser fallback, and physical touch-device behavior need separate verification.

### Static inventory scanner (revised)

`test/support/ui-css-inventory.mjs` reads consecutive CSS declarations independently and retains enclosing conditions such as `@media`, `@container` and `@supports`. It shields comments, quoted strings and URL contents, and tracks nonzero px/rem/em lengths, including decimals, signed values and lengths inside functions. The visual property list also covers logical sizes, background images, SVG fill/stroke, accent colors and text shadows. Explicit numeric font weights, line heights, z-indices and stroke widths, and literal hexadecimal or CSS color-function values are checked. Token definitions themselves are intentionally excluded; the shared token values have separate contract tests.

The per-property baselines now match the detected declaration counts, rather than only allowing an upper limit, and the inventories match exact context/selector/property/value occurrences. Keep duplicates visible until they are actually removed. A move into another media condition requires review even when the selector and literal are unchanged.

This is a targeted lexical scan, not a full CSS parser or cascade engine. It excludes fluid-only units, named colors, arbitrary inline styles and unlisted properties (for example grid tracks); it does not resolve the cascade, validate CSS support or guarantee accessibility. It fails on malformed block structures and unsupported custom-property blocks. Browser checks remain necessary.

The scanner migration exposed 113 declarations (30 spacing + 83 visual) in the previously unchanged CSS, whereas the older detector reported 56. After removing shadowed declarations and reusing exact-value tokens, 94 remain under the new scanner (25 spacing + 69 visual). After subsequent workspace, overlay and access-flow cleanup, 42 remained (12 spacing + 30 visual). Following the help/disclosure cleanup, 38 remain (11 spacing + 27 visual). The retained 260px help width is an intentional bounded component token rather than a removal of that size. Do not compare the two detector versions as an increase or decrease in UI quality.

### Inward focus indicators

For a focus ring drawn inside its control, use `calc(-1 * var(--focus-width))`; selected calendar events use `calc(-1 * var(--focus-width-selected))`. This preserves the existing -2px and -3px offsets while keeping offsets synchronized with ring thickness. Do not use negative offsets for elements that require an external focus ring.

### Global typography and demo toolbar

Use the same `--type-control` (14px) for compact controls, navigation, table cells and form labels, and `--type-meta` (13px) for auxiliary text, badges and metadata. `--font-label` aliases the control role. Remove the unused former `--font-small` token; keep the existing 12px `--font-caption` only for genuinely dense data-grid captions. Workspace-specific weight and line-height rules remain in place. Only the introductory authentication display heading retains its distinct fluid size range; access-result and invitation headings use the standard page role.

The demo banner separates its title/annotation and action group using wrapping flex layouts. It uses the shared page inset, related-content and group gaps, 13px annotation and 14px action text. Reset and exit keep 44px minimum target height. The mobile summary heatmap retains the common 13px axis type and shows three instead of five labels at 420px and below; it no longer scales down text to fit. Preserve label non-overlap and tabular numbers.

The browser contract checks the banner and summary heat axis at the existing nine viewport widths, and the banner's wrapping with 200% text size and RTL at 320px and 1440px. This is scoped text scaling and mirroring, not full application zoom/RTL certification.
