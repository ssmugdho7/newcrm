# Smart Choice CRM frontend

This Next.js App Router app provides the staff workspace and customer portal. See the [root README](../README.md) for local setup and test accounts.

- `src/app/admin/(workspace)/` contains the protected staff screens.
- `src/app/portal/` contains the account-scoped customer project view.
- `src/lib/api.ts` is the server-only API client.
- `src/lib/actions.ts` handles sign-in, sign-out and lead mutations. Laravel validates requests and enforces permissions.
- Set `CRM_API_ORIGIN` to the API base origin without an API path. Keep it a server environment variable. Use HTTPS for hosted environments.

```sh
npm ci
npm run lint
npm run build
```

Use the `frontend` base directory for Netlify. See the [hosted staging guide](../docs/netlify-bluehost.md).
