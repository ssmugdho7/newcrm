# Smart Choice CRM

This repository is the rebuild. The legacy CRM checkout is a separate project and a read-only reference for migration decisions.

- `frontend/` is the Next.js App Router UI. Keep API requests and token handling in server-only code. A browser interaction should call a narrowly scoped Server Action for a write.
- `backend/` is the Laravel API and MySQL schema. Scope the query and enforce permissions at the Laravel boundary. Version public API routes under `/api/v1`.
- `docs/legacy-crm-map.md` records existing behavior and source evidence. Check it before changing a migrated workflow.
- Use synthetic local data and a dedicated test schema. See the root and backend READMEs for commands.
- When adding a workflow, document access and visibility, validation, side effects, and what evidence is required for migration. Add a focused cross-role check when changing record access.
