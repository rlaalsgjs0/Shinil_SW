# Open-source reuse strategy

Prefer maintained, compatible upstream libraries over bespoke implementations when they demonstrably improve usability and reliability. TeamTime remains responsible for domain logic, accessibility, security and integration.

| Area | Candidates | Evaluation |
|---|---|---|
| Dashboard grid | GridStack.js | Vanilla JS integration, touch, collision, resize, keyboard fallback, layout migration |
| Charts | Apache ECharts | Responsive charts, accessible summaries, bundle size |
| Calendar | FullCalendar | Standard open-source modules only unless separately approved; shared personal/team views |
| UI | Tabler, Lucide | Consistent tokens, icons, components without unnecessary framework migration |
| Workflow references | Grafana, Home Assistant, Homepage, Rallly, Cal.com, Plane, OpenProject, Kanboard, Novu | Study interaction and architecture; do not copy code until license compatibility is established |

## Adoption gate

- Verify the exact upstream version, license, dependencies, security and maintenance status. Check TeamTime's distribution license before copying source; preserve required notices and source obligations. Do not assume all editions or plugins have the same license.
- Prefer package integration or documented APIs; avoid copying entire applications. Record provenance, version, license, modifications and notices for reused code.
- Pin versions and include assets in the Docker build; avoid runtime CDN dependency. Update static allowlist as needed.
- Preserve existing database and user data; migrate saved layouts and retain accessible keyboard alternatives.
- For PR #36, evaluate GridStack before further bespoke grid development. Compare actual browser behavior, test drag, resize, cancel, save, reload, mobile and keyboard. Do not merge merely because CI is green if the editor remains incomplete.
- Introduce dependencies incrementally in separate reviewed PRs; avoid wholesale framework migration.
