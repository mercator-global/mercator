# MERCATOR

The public sourcing site and private command room are served from `main` on GitHub Pages. Supabase stores finance, goals, issues, contacts, correspondence and agent tasks. Mustafa and Maryam use the company login and choose the Arabic or French interface. The profile choice is a language preference within the same authenticated account.

## Command room

Goals, issues, contacts, correspondence and reports refresh every 12 seconds while the room is visible. The financial totals retain the existing per-company load and save behavior. The public quote form opens a draft in the visitor’s mail client. The correspondence panel records communications and follow-up dates.

## Agent runtime integration

Each runtime needs its own Supabase Auth identity with the administrator-assigned `app_metadata.mercator_agent` set to `EU` or `DZ`. Do not add runtime identities to `mercator_members`. Keep runtime credentials server-side. Use the publishable key for `apikey` and the runtime access token for `Authorization: Bearer …`.

- List queued records from `/rest/v1/mercator_agent_tasks?status=eq.queued&order=created_at.asc,id.asc`. RLS restricts the result to the authenticated agent.
- Claim a record with a PATCH filtered by both `id=eq.<uuid>` and `status=eq.queued` and body `{"status":"running"}`. Use `Prefer: return=representation` and run the task only when one row changes.
- Submit the report with a PATCH filtered by the same ID and `status=eq.running`. Set `status` to `done` or `blocked` and supply a non-empty `report`. The command room displays the status and report.

Apply the migration before publishing the related frontend. If the inline legacy script changes, recompute its SHA-256 value in the HTML Content Security Policy.
