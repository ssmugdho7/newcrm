## What changed and why

<!-- One or two sentences. Link the change request issue or the prompt you used. -->

## Area

- [ ] Staff workspace (`/admin`)
- [ ] Customer portal (`/`, `/portal`)
- [ ] Sign-in pages
- [ ] Laravel API / database
- [ ] Deploy, CI or tooling

## Access and data

<!-- Which roles (admin, staff, customer) can see or change what this touches? Any new API route? -->

- [ ] New or changed API routes are declared in `backend/tests/Feature/AccessMatrixTest.php`
- [ ] Queries are scoped in Laravel (not only hidden in the UI)
- [ ] Schema changes are new migrations; no shipped migration was edited
- [ ] No secrets, `.env` files, real customer data or production credentials in the diff

## Verification

- [ ] `composer test` and `vendor/bin/pint --test` (backend)
- [ ] `npm run lint` and `npm run build` (frontend)
- [ ] `bash ops/e2e-local.sh` (browser checks) for any UI or permission change
- [ ] Checked at phone width (375px) for UI changes; screenshots attached below

## Screenshots

<!-- Before / after, desktop and phone, for visible changes. -->
