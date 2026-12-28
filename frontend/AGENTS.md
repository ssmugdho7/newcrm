# The screens

- This is not Next.js. Folders in `src/app` work the same way (`page.tsx`, `layout.tsx`, `error.tsx`, groups in brackets, `[id]`), but everything runs in the browser and Laravel serves the files. Read `README.md` here first. There are no route handlers, middleware or environment variables; an address that answers with a file belongs in `backend/routes/pages.php`.
- Import from `@/platform/link`, `@/platform/navigation`, `@/platform/router` and `@/platform/cache`, never from `next/…`.
- Which pages may be framed, use the microphone or be found by search engines is set in `backend/app/Support/Browser/PagePolicy.php`.
