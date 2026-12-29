# Smart Choice CRM screens

React and TypeScript, built with Vite into plain files that Laravel serves (`backend/public/frontend`, not committed). There is no second server: Bluehost runs PHP only.

- `src/app/admin/(workspace)/` contains the staff screens, `src/app/portal/` the customer's. A folder is an address, `page.tsx` its page, `layout.tsx` what stays around it.
- Pages are async components. They ask Laravel for what they show with `src/lib/api.ts` and run in the browser, apart from the interactive parts (`"use client"`).
- `src/lib/*-actions.ts` (`"use server"`) hold what saves something. The name must end in `actions.ts`; the build stops otherwise. Laravel validates and enforces permissions.
- An interactive part that needs data itself uses `src/lib/ask-crm.ts`.
- `src/platform/` is the small engine under it: addresses, links, going back, saving. Import `Link`, `redirect`, `useRouter`, `cache` and `revalidatePath` from there.
- A page reacts to a click at once: `loading.tsx` in a folder is what stands in for its pages until they are there. Wrap what is further down in `<Later>` (`src/platform/later.tsx`), so the top doesn't wait for it, and start its requests with `early(...)` at the top of the page (`src/lib/api.ts`), so nothing waits for something else. A `Link` with `ahead` works out its page while the pointer rests on it.
- Bluehost is far away and closes a connection after five quiet seconds, so what counts is how often a screen waits for the server, not how much it asks for:
  - Reads that begin in the same moment travel in one request (`src/lib/reads.ts`, `GET /api/v1/together`). A read that starts after another one was answered is a second wait: put `early("/its/path")` at the top of the page, with exactly the path that is read later.
  - A page that is opened or loaded again brings the answers it needed the last time inside its HTML (`PageReads`, `PageShell` in Laravel).
  - What is saved brings along what the page reads right after it (`X-Read-Along`, `SendFreshReads`). Nothing has to be done for that: an action saves with `crmApi(...)` and calls `revalidatePath` or `redirect` as before.
  - `src/platform/warm.ts` keeps the connection open while somebody is working.
- `vite/pages.ts` decides which code goes into which file, and writes down for Laravel which files each address needs.

```sh
npm ci
npm run dev      # builds again after every change; Laravel shows it on http://localhost:8000
npm run lint
npx tsc --noEmit
npm run build
```

Everything here is sent to the browser. Never put a key or a secret into it. The session is an HttpOnly cookie that only Laravel reads. See [hosting](../docs/hosting.md).
