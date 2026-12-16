# Dashboard synthesis research

## Evidence reviewed
- GridStack master src/gridstack-engine.ts and src/gridstack.ts: https://github.com/gridstack/gridstack.js/blob/master/src/gridstack-engine.ts and https://github.com/gridstack/gridstack.js/blob/master/src/gridstack.ts. Engine separates geometry from DOM; collision, packing, bounds and layout caching. Public API should mediate mutations. Package metadata reports MIT and 14.1.1; master is mutable, exact release source still needs verification.
- Grafana Scenes layout documentation: https://grafana.github.io/scenes/docs/scene-layout/. Panel layout supports 24 columns, drag settings and lazy initialization. Design reference only; source not yet audited.
- Homarr GridStack fork: https://www.npmjs.com/package/@homarr/gridstack. React-specific fork; prefer original for vanilla TeamTime. Source not yet audited.
- Homepage: pending source inspection.

## Proposed integration
Widget registry -> normalized persisted layout -> draft transaction -> GridStack adapter -> render -> capture geometry -> validate -> commit or cancel. Keep content and permissions outside geometry. Persist IDs and x/y/w/h only, never HTML. Retain hidden widgets and migrate old layouts. Use desktop canonical geometry; mobile changes must not overwrite desktop layout accidentally. Destroy grid before DOM replacement. Add tests for lifecycle, undo, cancellation, malformed storage, responsive behavior and Docker asset delivery.

No upstream source copied. Exact release, notices, lockfile and browser verification remain gates.
