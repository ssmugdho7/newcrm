# Browser checks

Playwright checks for the staff workspace and customer portal. They run against a throwaway stack: Laravel on SQLite with the synthetic `LocalDemoSeeder` users, which serves a production build of the screens as on Bluehost. They never touch Bluehost or a real database.

```sh
bash ops/e2e-local.sh                                  # build and run everything
SKIP_BUILD=1 bash ops/e2e-local.sh -g "portal"        # reuse the last build, filter by name
```

First run: `npm ci` here, then `npx playwright install chromium`. Selectors use form field names (`email`, `password`, `name`) and page structure rather than copy, so restyling a page shouldn't break a test. Add new top-level pages to `tests/smoke.spec.ts`.
