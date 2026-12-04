# Appearance and shared UI

Open **Admin → Appearance**. The editor previews brand text, staff and customer sign-in headlines, theme colors and images. Select **Publish appearance** to apply the changes. Load default colors and copy in the editor when you want to start over. Published image removal asks for the exact confirmation `DELETE`.

The background image appears in sign-in introductions and the staff and customer overview banners. The foreground image appears above the sign-in form and can have alternative text. Both are public brand assets. Use JPEG, PNG or WebP, up to 1.5 MiB and 4096 pixels in each dimension per image. Laravel checks file content and theme contrast before publishing.

The CMS stores a single version of the theme in MySQL. Image bytes are on the backend Laravel local disk outside the web root. Keep that storage persistent across deployments and back it up with the database. Next.js serves published images through a same-origin route. Set PHP upload and post limits to handle two 1.5 MiB images in one request. The Next.js action limit is 4 MB.

Use the shared `Button`, `Panel`, and `DataTable` components from `frontend/src/components/ui.tsx`. Button variants, sizes and labels are component props or content. Color, background, borders and table spacing come from the tokens and shared styles in `frontend/src/app/globals.css`. Primary button text and background, page and panel colors, and body text are editable from Appearance. Reuse the shared primitives and the `DeleteDialog` instead of adding separate per-page copies.
