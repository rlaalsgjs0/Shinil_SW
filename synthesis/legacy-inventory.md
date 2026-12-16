# Legacy API inventory (main source inspection)
All routes below remain authoritative. No production route or database is replaced.

| Area | Existing capabilities | Candidate status |
|---|---|---|
| Access | service, me, create project, invite preview, join, recover, logout | retain existing |
| Projects | view, versioned settings, invite rotate/close, recovery rotate, ownership transfer, member cleanup and member routes | retain existing |
| Schedule | list/create, bulk delete, individual schedule routes, exceptions, copy week, confirmations, availability reminders | calendar prototype only; retain existing |
| Tasks | list/create, individual task routes, reorder, roles, comments | board prototype only; retain existing |
| Meetings | list/create, individual meeting routes, ICS export, recommend, preferences | recommendation prototype only; retain existing |
| Activity | notifications, read status, audit | retain existing |
| Runtime | healthz, isolated demo sessions, origin checks, member authorization, due reminders | retain existing |

Integration: use existing authenticated project API and database; do not switch to synthesis SQLite store. Verify field shapes, privacy rules and status mapping before connecting candidate views. Existing routes and UI stay available until feature parity and regression tests pass. This is a server-route inventory, not a complete UI action inventory.
