# Open-source feature synthesis

Goal: combine independently evaluated upstream strengths into coherent TeamTime workflows, not a collection of unrelated apps.

## Research backlog

- Dashboard: GridStack, Grafana, Homepage, Homarr.
- Work management: Plane, OpenProject, Taiga, Vikunja, Kanboard, Wekan.
- Scheduling: FullCalendar, Nextcloud Calendar, Rallly, Cal.com, Easy!Appointments.
- Collaboration: Mattermost, Zulip.
- Analytics: ECharts, Metabase.
- Automation: Node-RED, n8n.
- UI: Tabler, shadcn/ui, PatternFly, Home Assistant.
- Notifications: Novu, ntfy.

These are research candidates, not approved dependencies or verified license-compatible source.

## Repeatable pipeline

1. Define a user workflow and acceptance criteria.
2. Inspect at least three relevant upstream implementations where practical; record repository, exact commit, paths, behavior, strengths and weaknesses.
3. Verify licenses at file and dependency level, distribution obligations, maintenance, security and compatibility. Prefer package/API integration; copy source only after compatibility review and retain notices. For incompatible sources use independently designed implementations based on permitted behavior and public specifications, not copied code.
4. Compare candidates and choose adopt, adapt, independently implement, or reject. Record rationale.
5. Design shared domain model and adapters; preserve authorization and existing data. Avoid wholesale framework migrations.
6. Integrate in small PRs with migration, unit, browser, accessibility and Docker tests. Record provenance and dependency lockfile. Do not merge incomplete prototypes solely on CI success.

## First integrated workflow

Project creation -> task and role assignment -> availability collection -> meeting recommendation -> confirmed shared calendar -> progress dashboard -> notifications and retrospective. Each transition should have explicit authorization, validation, event semantics and tests.

## Initial priority

Complete dashboard PR #36: evaluate GridStack integration and benchmark dashboard interaction patterns; then charts and calendar; then tasks and meeting workflows. No upstream code is approved by this document alone.
