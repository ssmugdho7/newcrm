# Collaborating with Claude on the rebuild

Anyone on the team can ask for a change by writing a prompt. The repository's rules (`CLAUDE.md`), skills (`.claude/skills/`), tests and CI keep each change from breaking existing CRM behavior or security.

## Write the request

Open a GitHub issue with **New issue → Change request**. The form asks for the area, the outcome, who can and can't use it, a "done when" checklist and what must not break. That issue is the prompt. Then either:

- in Claude Code, say `Work on issue #12 using the build-feature skill`, or
- paste the same five answers into a Claude Code prompt.

A good prompt names the screen and role, and says what "done" looks like:

> Port the legacy "Leads → filter by source" to `/admin/leads`. Admins and staff can use it; staff still only see their own or assigned leads; customers never see leads. Done when the filter sits next to the status filter, survives reload and works at phone width. Search, status filter and pagination must keep working.

Ask for one change per request. Large redesigns go page by page so each pull request stays reviewable.

## What happens next

1. Claude follows `CLAUDE.md` and the `build-feature` skill: reads the legacy behavior map, writes tests for the access rules, builds on a branch.
2. The `qa` skill runs guardrails, Laravel and frontend checks, the browser checks for staff and customer flows, a security review of the diff, and phone/desktop screenshots.
3. A pull request opens with the template filled in. GitHub Actions reruns every check. A failing check blocks the merge.
4. The owner reviews and merges. Deploying is separate and needs the owner's go-ahead (`deploy` skill).

## Guardrails that run automatically

| Guardrail | Where | Catches |
| --- | --- | --- |
| API access matrix | `backend/tests/Feature/AccessMatrixTest.php` | A new endpoint without a declared role, a signed-out request getting through, a customer reaching staff routes, staff reaching admin routes |
| Feature tests | `backend/tests/Feature` | Broken business rules, cross-account data leaks, token expiry and revocation, rate limits |
| Browser checks | `e2e/` via `ops/e2e-local.sh` | Pages that crash, broken sign-in or sign-out, role redirects, sideways scrolling at phone width, missing security headers |
| Repo checks | `ops/check-guardrails.sh` | Committed `.env` or keys, code that targets the legacy crm.justsmartchoice.com, deploy script losing its database/host pins or `.env`/storage excludes, debug leftovers, secrets in client code, edits to shipped migrations |
| Claude permissions | `.claude/settings.json` | Reading `.env` files and SSH keys, destructive database commands, force pushes; deploys, SSH and pushes to `main` always ask first |
| CI | `.github/workflows/ci.yml` | All of the above, plus Pint, ESLint, TypeScript, the production build, MySQL 5.7 tests (the Bluehost version) and dependency audits on every pull request |

## Recommended GitHub settings (owner)

- **Branch protection on `main`** (Settings → Branches): require a pull request, require the CI checks (Guardrails, Backend, Frontend, Browser checks) to pass, and block force pushes.
- **Secret scanning and push protection** (Settings → Code security).
- **`production` environment** with yourself as required reviewer, if you use the Deploy workflow.
