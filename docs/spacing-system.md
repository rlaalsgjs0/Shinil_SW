# TeamTime spacing contract

Use relationship-based CSS tokens declared in `public/style.css` (Site preview: `dist/style.css`).
Do not introduce a page-specific raw pixel gap to fix a local alignment issue.

| Relationship | Token | Desktop | Mobile ≤650px |
| --- | --- | ---: | ---: |
| Text + help icon | `--gap-icon` | 2px | 2px |
| Label + control / metric detail | `--gap-label` | 4px | 4px |
| Related controls / title + content / list items | `--gap-control`, `--gap-content` | 8px | 8px |
| Separate form groups | `--gap-group` | 12px | 12px |
| Card or nested panel inset | `--inset-card`, `--inset-panel` | 12px | 12px |
| Independent cards and main sections | `--gap-section` | 16px | 12px |
| Page top inset | `--inset-page` | 24px | 16px |

- The parent grid/flex layout owns the gap. Reset child block margins in that layout to avoid additive spacing.
- Normal-flow cards use shared sibling spacing; a title with a help icon is a single centered heading group.
- Align card titles to the top inset even next to a taller control. A compact heading's visual text may vary slightly with font dimensions.
- Calendar grid cells, 44px primary controls, 24px inline help targets, focus rings, outline and chart geometry are not layout gaps and retain their functional dimensions.
- Verify the dashboard, personal schedule, team schedule, settings, other available views and modals at desktop and mobile widths. Check overflow and actual card gaps, not just computed gap tokens.

When changing the spacing system, update these tokens and the regression test together rather than accumulating local overrides.
