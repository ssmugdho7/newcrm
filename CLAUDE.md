# Smart Choice CRM rebuild — rules for Claude and collaborators

@AGENTS.md

This repo rebuilds the legacy CRM at crm.justsmartchoice.com as one Laravel application on Bluehost (`backend/`, https://app.justsmartchoice.com). It also serves the React screens (`frontend/`), which are built into plain files. Everything the legacy CRM does, including the staff workspace (`/admin`) and the customer portal (`/`), must survive in the rebuild. Check `docs/legacy-crm-map.md` and `docs/parity-status.md` before changing a migrated workflow.

## Never

- Never touch the legacy CRM: no requests that change data on crm.justsmartchoice.com, no edits to its files, database or document root. The team moved to the new CRM on 2026-12-21, so its database holds the real records: never run `crm:import-legacy` there again. The old CRM stays up as a reference.
- Never deploy to production, push to `main`, or run `ops/deploy-bluehost.sh` without the owner's explicit go-ahead in the conversation. Use the `deploy` skill when they ask.
- Never read, print, commit or overwrite `.env` files, the server's `~/newcrm-api/.env`, private storage, SSH keys or tokens. Never ask for credentials in chat.
- Never run `migrate:fresh`, `migrate:reset`, `migrate:rollback`, `db:wipe` or the demo seeder against Bluehost.
- Never edit a migration that has shipped. Add a new migration.
- Never weaken, skip or delete a test to make CI pass. Fix the code, or explain why the test is wrong and get agreement first.

## Always

- Enforce access in Laravel. Hiding a button is not access control. Every new API route goes under `/api/v1`, behind `auth:sanctum` unless intentionally public, and gets an entry in `backend/tests/Feature/AccessMatrixTest.php` (the suite fails until it does).
- Everything in `frontend/` is sent to the browser: no keys, secrets or settings in it. The session is an HttpOnly cookie that only Laravel reads. Pages and `*-actions.ts` use `src/lib/api.ts`; client components use an action or `src/lib/ask-crm.ts`.
- Reuse `frontend/src/components/ui.tsx`, the tokens in `globals.css` and `DeleteDialog`. Destructive actions ask for typed confirmation.
- Keep the form field `name` attributes (`email`, `password`, `name`, …). The browser checks in `e2e/` use them so redesigns don't break tests.
- Design for phone width first (375px, no sideways scroll), keyboard focus, visible labels and clear error messages. The rebuild should feel modern and calm: motion supports understanding and respects `prefers-reduced-motion`.
- Add or update tests with every behavior change: a Laravel feature test for API logic and permissions, and a page in `e2e/tests/smoke.spec.ts` for new top-level screens.

## Verify before you say done

Run the `qa` skill, or at minimum:

```sh
bash ops/check-guardrails.sh                         # repo guardrails
(cd backend && composer test && vendor/bin/pint --test)
(cd frontend && npm run lint && npx tsc --noEmit && npm run build)
bash ops/e2e-local.sh                                # browser checks, SQLite + demo data
```

CI runs the same checks on every pull request (`.github/workflows/ci.yml`). Work on a branch, open a pull request with the template filled in, and let the owner merge.

## Skills in this repo

- `build-feature` — turn a change request (issue or prompt) into a tested pull request.
- `qa` — quality, security and UX verification, with a written report.
- `deploy` — release `main` to Bluehost, with backups and health checks.
