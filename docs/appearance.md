# Appearance and shared UI

Open **Settings → Appearance**. The editor previews brand text, staff and customer sign-in headlines, theme colors and images. Select **Publish appearance** to apply the changes. Load default colors and copy in the editor when you want to start over. Published image removal asks for the exact confirmation `DELETE`.

The background image appears in sign-in introductions and the staff and customer overview banners. The foreground image appears above the sign-in form and can have alternative text. Both are public brand assets. Use JPEG, PNG or WebP, up to 1.5 MiB and 4096 pixels in each dimension per image. Laravel checks file content and theme contrast before publishing.

**Brand name and tagline**: without a logo, the brand shows as the name plus an optional **Tagline** (standard: "Contractors USA"), up to 48 characters each. **Two lines** puts the tagline under the name, and **One line** shows them side by side, for example "Smart Choice Contractors USA". The choice applies to the workspace, the portal and the sign-in pages, and the live preview shows it. An empty tagline shows only the name. The sign-in footer repeats the tagline.

**Powered by**: both sign-in pages show "Powered by SmartChoice" under the form, linked to https://justsmartchoice.com (owner's choice, 2026-12-13, replacing the old CRM's "powered by" credit). Administrators can change the name (up to 48 characters) and the link (an `https://` address, up to 200 characters) under **Brand and welcome text**. An empty name hides the line; without a link, the name shows as plain text. Keys: `powered_by`, `powered_by_url`.

**Logos and browser icon** (from the legacy company logo, dark logo and favicon settings):

- **Logo** replaces the brand name at the top of the workspace and the portal (and on the public signing page). The brand name stays as hidden text for screen readers; the collapsed sidebar shows the usual mark.
- **Logo for dark mode** is shown instead when someone uses dark mode (the theme toggle or their device setting). Without it, the logo is used in both.
- **Contract logo** heads every contract and proposal: the staff page, the portal, the customer's signing page and the printout. Without it, the logo is used; with neither, nothing is shown.
- **Browser icon** (favicon) is used for browser tabs and bookmarks. It must be 16 to 1024 pixels on each side; a square PNG of 64 pixels or more works best.

A file you just chose has a × to take it off again before publishing. Each published image shows under its field as **In use now**, where **Remove** takes it down with the confirmation `DELETE`.

The CMS stores a single version of the theme in MySQL. Image bytes are on the backend Laravel local disk outside the web root. Keep that storage persistent across deployments and back it up with the database. Next.js serves published images through a same-origin route. Set PHP upload and post limits to handle six 1.5 MiB images in one request (`post_max_size` 12M, as for file uploads). The Next.js action limit is 11 MB.

Use the shared `Button`, `Panel`, and `DataTable` components from `frontend/src/components/ui.tsx`. Button variants, sizes and labels are component props or content. Color, background, borders and table spacing come from the tokens and shared styles in `frontend/src/app/globals.css`. Primary button text and background, page and panel colors, and body text are editable from Appearance. Reuse the shared primitives and the `DeleteDialog` instead of adding separate per-page copies.
