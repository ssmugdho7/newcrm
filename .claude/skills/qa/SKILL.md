---
name: qa
description: Quality, security and UX verification for the Smart Choice CRM rebuild - runs guardrails, Laravel and frontend checks, browser tests for staff and customer flows, a security review of the diff, and phone-width screenshots, then writes a pass/fail report. Use before opening or merging a pull request, after any UI or permission change, or when asked to test.
---

# QA and security check

Goal: prove the change works, didn't break existing CRM behavior, and didn't open a security hole. Report facts, not hopes. If a check can't run, say so.

## 1. Scope

- `git diff --stat origin/main...HEAD` and read the diff.
- Note which areas changed: API routes/policies, migrations, staff pages, portal pages, sign-in, deploy/CI.

## 2. Automated checks (all must pass)

```sh
BASE_REF=origin/main bash ops/check-guardrails.sh
(cd backend && composer test && vendor/bin/pint --test && composer audit --locked)
(cd frontend && npm run lint && npx tsc --noEmit && npm run build && npm audit --omit=dev --audit-level=high)
bash ops/e2e-local.sh
```

`ops/e2e-local.sh` starts a throwaway SQLite API with synthetic demo users and the production frontend build, then runs `e2e/` in Chromium: signed-out redirects, wrong-password errors, role boundaries (customer ↛ staff, staff ↛ admin pages), every admin and portal page rendering, lead creation, sign-out, phone-width overflow and security headers. Re-run only failing tests while fixing: `SKIP_BUILD=1 bash ops/e2e-local.sh -g "<test name>"`.

When the change adds a page, add it to `e2e/tests/smoke.spec.ts`. When it adds an API route, add it to `backend/tests/Feature/AccessMatrixTest.php` and write a feature test with at least one allowed and one denied role, plus cross-account isolation for customer data.

## 3. Security review of the diff

Check each and note the evidence (file:line):

- **Authorization in Laravel**: every new query is scoped to the user (staff assignment, customer account/contact). IDs from the request are never trusted for ownership. Look for `::find(`, `::all(`, unscoped `where` on customer data.
- **Validation and mass assignment**: Form Request or `validate()` on every input; no `$request->all()` into `create/update`; `$fillable` doesn't include role, account or ownership fields that users shouldn't set.
- **Files**: upload size and type checked by content; stored on the private disk; downloads authorized per record; no user-controlled paths.
- **Output**: no `dangerouslySetInnerHTML` or `{!! !!}` with user content; links built from user input are `https:` only.
- **Secrets and server boundary**: no key, secret or token in `frontend/` (all of it reaches the browser); the session stays in the HttpOnly cookie; nothing sensitive logged or returned in errors.
- **Abuse**: login, uploads and other expensive writes are rate limited; destructive actions need typed confirmation and are soft-deleted where the existing modules do so.
- **Outbound requests**: provider calls use fixed, trusted origins (no SSRF via user-supplied URLs).

The built-in `/security-review` command is a good second pass on large diffs.

## 4. UX check

For each changed screen, take screenshots at 1440×900 and 375×812 with Playwright (or use computer use / the built-in browser on the owner's Mac against the local app):

- Nothing overlaps or scrolls sideways; tap targets are at least 40px.
- Every input has a visible label; errors say what to do; empty states explain the next step.
- Tab order is logical with a visible focus ring; dialogs trap focus and close on Escape.
- Motion is purposeful and disabled under `prefers-reduced-motion`.
- Staff and customer views still match the legacy CRM's capabilities listed in `docs/parity-status.md`.

## 5. Report

Write a short report: what changed, each check with ✓/✗ and the command, security findings with file:line and severity, UX notes with screenshots, and anything not verified. A single failing check means the change isn't ready.
