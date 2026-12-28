# Smart Choice CRM screens

React and TypeScript, built with Vite into plain files that Laravel serves (`backend/public/frontend`, not committed). There is no second server: Bluehost runs PHP only.

- `src/app/admin/(workspace)/` contains the staff screens, `src/app/portal/` the customer's. A folder is an address, `page.tsx` its page, `layout.tsx` what stays around it.
- Pages are async components. They ask Laravel for what they show with `src/lib/api.ts` and run in the browser, apart from the interactive parts (`"use client"`).
- `src/lib/*-actions.ts` (`"use server"`) hold what saves something. The name must end in `actions.ts`; the build stops otherwise. Laravel validates and enforces permissions.
- An interactive part that needs data itself uses `src/lib/ask-crm.ts`.
- `src/platform/` is the small engine under it: addresses, links, going back, saving. Import `Link`, `redirect`, `useRouter`, `cache` and `revalidatePath` from there.
- `vite/pages.ts` decides which code goes into which file, and writes down for Laravel which files each address needs.

```sh
npm ci
npm run dev      # builds again after every change; Laravel shows it on http://localhost:8000
npm run lint
npx tsc --noEmit
npm run build
```

Everything here is sent to the browser. Never put a key or a secret into it. The session is an HttpOnly cookie that only Laravel reads. See [hosting](../docs/hosting.md).
