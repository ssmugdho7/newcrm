---
name: build-feature
description: Turn a change request for the Smart Choice CRM rebuild (a GitHub issue from the change-request template, or a collaborator's prompt) into a tested pull request without breaking existing behavior. Use when asked to build, port, fix or redesign something in this repo.
---

# Build a change safely

1. **Understand the ask.** If it's an issue, read it with `gh api repos/ssmugdho7/newcrm/issues/<n>`. Pin down: area, who can and can't see it, "done when" list, and what must not break. If the issue leaves access rules unclear, pick the most restrictive reasonable reading and say so in the PR.
2. **Find the existing behavior.** Read `docs/legacy-crm-map.md`, `docs/parity-status.md` and the module doc in `docs/`. For ported features the legacy CRM's behavior wins unless the request says otherwise. Read the sibling code you'll follow (controller, request, policy/scope, feature routes file, page, Server Action, shared UI).
3. **Branch.** `git checkout -b <short-topic>` from an up-to-date `main`. Never commit to `main`.
4. **Test first where logic changes.** Add a Laravel feature test for the rule (allowed role, denied role, other account) and register new routes in `AccessMatrixTest`. Add new pages to `e2e/tests/smoke.spec.ts`.
5. **Implement** following `CLAUDE.md`: Laravel owns rules and scoping; Next.js calls the API from server code; shared UI primitives and tokens; field `name`s stay stable; phone width first.
6. **Verify** with the `qa` skill. Fix failures; don't weaken tests.
7. **Document** user-visible behavior in the relevant `docs/*.md` file (access, validation, side effects), in the same plain style.
8. **Open a pull request** with `.github/pull_request_template.md` filled in, screenshots for UI changes, and the QA report. Let CI run. The owner reviews and merges; deploying is a separate step with the `deploy` skill.
