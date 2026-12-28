import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Plugin, Rolldown } from "vite";
import { routesOf } from "../src/platform/match";

type Chunk = { fileName: string; code: string; imports: string[]; facades: string[] };

/** Which part of the CRM a page belongs to: "customers", "sales", "portal". Its pages are one file, so going around in it asks for nothing new. */
function sectionOf(id: string): string | null {
  const parts = /\/src\/app\/(.+)\/(?:page|layout)\.tsx/.exec(id)?.[1].split("/");
  if (!parts) return null;
  const [top, second, third] = parts;
  if (top === "admin" && second === "(workspace)") return third && !third.startsWith("(") ? `admin-${third}` : "admin";
  if (/^(sign-in|register|forgot-password|reset-password)$/.test(top === "admin" ? second : top)) return "sign-in";
  return top;
}

const isAction = (id: string) => /\/src\/.*actions\.ts/.test(id);
const isLarge = (id: string) => /\/src\/lib\/i18n-(es|dictionary)|\/components\/voice\/|\/lib\/voice\/|@twilio|node_modules\/(events|loglevel|rtcpeerconnection|sdp|ws|xmlhttprequest)/.test(id);

/** Bluehost sends one file after the other over few connections: a handful of files is quicker than hundreds of small ones. */
const pageGroups: Rolldown.OutputOptions["codeSplitting"] = {
  groups: [
    { name: "core", priority: 30, test: (id) => !isLarge(id) && !isAction(id) && !sectionOf(id), minShareCount: 3 },
    { name: "actions", priority: 20, test: isAction },
    { name: (id) => (isLarge(id) ? null : sectionOf(id)), priority: 10 },
  ],
};
const partGroups: Rolldown.OutputOptions["codeSplitting"] = {
  groups: [
    // Together, so that they keep their order: the general styles first (platform/styles.ts), then those of the parts.
    { name: "styles", priority: 50, test: /\.css$/ },
    { name: "react", priority: 40, test: /node_modules\/(react|react-dom|scheduler|@vitejs\/plugin-rsc)\// },
    { name: "shared", priority: 30, test: (id) => !isLarge(id), minShareCount: 3 },
  ],
};

/**
 * Two builds that run in the same browser: "rsc" holds the pages of src/app and the actions, "client" everything that is
 * drawn and pressed. The React tool (@vitejs/plugin-rsc) is made for a server that runs the first one; this lets the
 * browser do it, after the tool's own example "browser".
 */
export function pagesInTheBrowser(out: string): Plugin[] {
  const chunks: Chunk[] = [];
  const working = path.join(out, "assets/pages");
  return [
    {
      name: "crm-pages",
      config: () => ({
        appType: "spa",
        environments: {
          client: { build: { outDir: out, emptyOutDir: false, rolldownOptions: { output: { codeSplitting: partGroups } } } },
          ssr: { build: { outDir: "node_modules/.vite-unused" } },
          rsc: {
            build: {
              outDir: working,
              emptyOutDir: true,
              minify: true,
              sourcemap: false,
              rolldownOptions: { output: { codeSplitting: pageGroups, entryFileNames: "[name].js", chunkFileNames: "[name]-[hash].js", assetFileNames: "[name]-[hash][extname]" } },
            },
            keepProcessEnv: false,
            resolve: { noExternal: true, mainFields: ["browser", "module"] },
          },
        },
        rsc: { serverHandler: false },
      }),
      configResolved(config) {
        // A browser has no AsyncLocalStorage.
        const plugin = config.plugins.find(({ name }) => name === "rsc:inject-async-local-storage");
        if (plugin) delete plugin.transform;
      },
      buildApp: { order: "pre", async handler() { rmSync(out, { recursive: true, force: true }); } },
      writeBundle(_, bundle) {
        if (this.environment.name !== "rsc") return;
        chunks.length = 0;
        for (const file of Object.values(bundle)) if (file.type === "chunk") chunks.push({ fileName: file.fileName, code: file.code, imports: file.imports, facades: Object.keys(file.modules) });
      },
    },
    {
      name: "crm-pages:finish",
      buildApp: { order: "post", async handler(builder) { finish(out, working, chunks, builder.config.base, builder.config.root); } },
    },
  ];
}

/**
 * Gives the pages a folder named after their content, which browsers may keep for good, and writes down (pages.json) which
 * files every address needs. Laravel puts those into the page (PageShell.php), so the browser fetches them all at once.
 */
function finish(out: string, working: string, chunks: Chunk[], base: string, root: string) {
  const hash = createHash("sha256");
  for (const file of readdirSync(working).sort()) hash.update(file).update(readFileSync(path.join(working, file)));
  const folder = `assets/pages-${hash.digest("base64url").slice(0, 10)}`;
  if (existsSync(path.join(out, folder))) rmSync(path.join(out, folder), { recursive: true });
  renameSync(working, path.join(out, folder));
  // The tool also collects the styles of the pages' side. They are all in the one style file already (platform/styles.ts).
  for (const file of readdirSync(out)) if (/^style-.*\.css$/.test(file)) rmSync(path.join(out, file));

  const assets = readdirSync(path.join(out, "assets"), { recursive: true }) as string[];
  const text = (end: string) => assets.filter((file) => file.endsWith(end)).map((file) => readFileSync(path.join(out, "assets", file), "utf8")).join("\n");
  const styles = text(".css");
  if (styles.search(/\._[a-zA-Z][\w-]*_[a-z\d]{5}_\d/) < styles.indexOf(".skip-link")) throw new Error("The styles of the parts come before the general ones");
  const bare = [...new Set(text(".js").match(/\b_[a-zA-Z][\w-]*_[a-z\d]{5}_\d+\b/g))].filter((name) => !styles.includes(name));
  if (bare.length) throw new Error(`These class names have no style: ${bare.join(", ")}`);

  const listName = "__vite_rsc_assets_manifest.js";
  const { clientReferenceDeps, clientEntryDeps } = new Function(readFileSync(path.join(out, folder, listName), "utf8").replace("export default", "return"))() as
    { clientReferenceDeps: Record<string, { js: string[] }>; clientEntryDeps: { js: string[] } };
  const always = new Set(clientEntryDeps.js);
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const holding = (module: string) => chunks.find((chunk) => chunk.facades.includes(path.join(root, module)))!;
  const withImports = (chunk: Chunk, all = new Set<Chunk>()): Set<Chunk> => {
    if (!all.has(chunk)) { all.add(chunk); for (const name of chunk.imports) { const next = byName.get(name); if (next) withImports(next, all); } }
    return all;
  };
  const partsOf = (chunk: Chunk) => Object.entries(clientReferenceDeps).flatMap(([id, { js }]) => (chunk.code.includes(id) ? js.filter((file) => !always.has(file)) : []));

  const entry = `${base}${folder}/index.js`;
  const first = new Set([...withImports(byName.get("index.js")!)].flatMap((chunk) => [`${base}${folder}/${chunk.fileName}`, ...partsOf(chunk)]));
  first.add(`${base}${folder}/${listName}`);
  first.delete(entry);

  // entry.pages.tsx takes along what is called …actions.ts. An action in any other file would only fail once somebody presses its button.
  for (const file of readdirSync(path.join(root, "src"), { recursive: true }) as string[]) {
    if (/\.tsx?$/.test(file) && /^["']use server["']/m.test(readFileSync(path.join(root, "src", file), "utf8")) && !chunks.some(({ facades }) => facades.includes(path.join(root, "src", file)))) throw new Error(`src/${file} has "use server" but isn't in the build. Give it a name that ends in actions.ts.`);
  }

  const files = readdirSync(path.join(root, "src/app"), { recursive: true }).map((file) => `/src/app/${file}`);
  const routes = routesOf(files.filter((file) => file.endsWith("/page.tsx")), files.filter((file) => file.endsWith("/layout.tsx")), "/src/app");
  const names: string[] = [];
  const numberOf = (file: string) => { if (!names.includes(file)) names.push(file); return names.indexOf(file); };
  const pages = routes.map(({ test, segments }) => {
    const needed = new Set<string>();
    for (const { file } of segments) for (const chunk of withImports(holding(file))) { needed.add(`${base}${folder}/${chunk.fileName}`); for (const part of partsOf(chunk)) needed.add(part); }
    return { path: test.source, files: [...needed].filter((file) => !first.has(file) && file !== entry).map(numberOf) };
  });
  writeFileSync(path.join(out, "pages.json"), JSON.stringify({ files: names, pages }));

  const shell = path.join(out, "index.html");
  // What saves things comes when the browser has nothing else to do, before somebody presses the first button.
  const later = chunks.filter(({ fileName }) => fileName.startsWith("actions-")).map(({ fileName }) => `<link rel="prefetch" as="script" href="${base}${folder}/${fileName}">`).join("");
  const links = [...first].map((file) => `<link rel="modulepreload" href="${file}">`).join("\n    ");
  writeFileSync(shell, readFileSync(shell, "utf8").replaceAll(" crossorigin", "").replace("</head>", `  <link rel="modulepreload" id="crm-pages" href="${entry}">\n    ${links}\n    ${later}\n  </head>`));
}
