import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Plugin, Rolldown } from "vite";
import { routesOf } from "../src/platform/match";
import { sectionOf } from "../src/platform/section";

type Chunk = { fileName: string; code: string; imports: string[]; facades: string[] };
/** The files of the pages' side, once they are built. */
const chunks: Chunk[] = [];

const isAction = (id: string) => /\/src\/.*actions\.ts/.test(id);
const isLarge = (id: string) => /\/src\/lib\/i18n-(es|dictionary)|\/components\/voice\/|\/lib\/voice\/|@twilio|node_modules\/(events|loglevel|rtcpeerconnection|sdp|ws|xmlhttprequest)/.test(id);

const isBundler = (id: string) => /rolldown[/:]runtime/.test(id);

/** Bluehost sends one file after the other over few connections: a handful of files is quicker than many small ones. */
const pageGroups: Rolldown.OutputOptions["codeSplitting"] = {
  groups: [
    { name: "core", priority: 30, test: (id) => isBundler(id) || (!isLarge(id) && !isAction(id) && !sectionOf(id)), minShareCount: 2 },
    { name: "actions", priority: 20, test: isAction },
    { name: (id) => (isLarge(id) ? null : sectionOf(id)), priority: 10 },
  ],
};
const partGroups: Rolldown.OutputOptions["codeSplitting"] = {
  groups: [
    // Together, so that they keep their order: the general styles first (platform/styles.ts), then those of the parts.
    { name: "styles", priority: 50, test: /\.css$/ },
    { name: "react", priority: 40, test: /node_modules\/(react|react-dom|scheduler|@vitejs\/plugin-rsc)\/|rolldown[/:]runtime/ },
    { name: "shared", priority: 30, test: (id) => !isLarge(id), minShareCount: 2 },
  ],
};

/** What is drawn and pressed is bundled like the pages that show it. What every page needs is one file. */
export function drawnWith({ id }: { id: string }): string {
  const name = chunks.find(({ facades }) => facades.includes(id))?.fileName.replace(/-[\w-]{8}\.js$|\.js$/, "") ?? "base";
  return /^(index|core|actions)$/.test(name) ? "base" : name;
}

/**
 * Two builds that run in the same browser: "rsc" holds the pages of src/app and the actions, "client" everything that is
 * drawn and pressed. The React tool (@vitejs/plugin-rsc) is made for a server that runs the first one; this lets the
 * browser do it, after the tool's own example "browser".
 */
export function pagesInTheBrowser(out: string): Plugin[] {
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
      buildApp: { order: "post", async handler(builder) { finish(out, working, builder.config.base, builder.config.root); } },
    },
  ];
}

/**
 * Gives the pages a folder named after their content, which browsers may keep for good, and writes down (pages.json) which
 * files every address needs. Laravel puts those into the page (PageShell.php), so the browser fetches them all at once.
 */
function finish(out: string, working: string, base: string, root: string) {
  const listName = "__vite_rsc_assets_manifest.js";
  const { clientReferenceDeps, clientEntryDeps } = new Function(readFileSync(path.join(working, listName), "utf8").replace("export default", "return"))() as
    { clientReferenceDeps: Record<string, { js: string[] }>; clientEntryDeps: { js: string[] } };
  // The tool's list is only for a server. One request less.
  const wantsList = `import"./${listName}";`;
  const wanting = readdirSync(working).filter((file) => file.endsWith(".js") && readFileSync(path.join(working, file), "utf8").includes(wantsList));
  if (!wanting.length) throw new Error("The pages no longer name the tool's list of files the way this expects");
  for (const file of wanting) writeFileSync(path.join(working, file), readFileSync(path.join(working, file), "utf8").replace(wantsList, ""));
  rmSync(path.join(working, listName));
  const always = new Set(clientEntryDeps.js);
  const partsOf = (chunk: Chunk) => Object.entries(clientReferenceDeps).flatMap(([id, { js }]) => (chunk.code.includes(id) ? js.filter((file) => !always.has(file)) : []));
  // For entry.pages.tsx: the files with what is drawn in every part of the CRM.
  const drawn: Record<string, string[]> = {};
  for (const chunk of chunks) {
    const section = chunk.facades.map(sectionOf).find(Boolean);
    if (section) drawn[section] = [...new Set([...(drawn[section] ?? []), ...partsOf(chunk)])];
  }
  const main = path.join(working, "index.js");
  const unfilled = readFileSync(main, "utf8");
  const filled = unfilled.replace(/(["'`])CRM_DRAWN\1/, () => JSON.stringify(JSON.stringify(drawn)));
  if (filled === unfilled) throw new Error("index.js has no place for the list of what is drawn");
  writeFileSync(main, filled);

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

  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const holding = (module: string) => chunks.find((chunk) => chunk.facades.includes(path.join(root, module)))!;
  const withImports = (chunk: Chunk, all = new Set<Chunk>()): Set<Chunk> => {
    if (!all.has(chunk)) { all.add(chunk); for (const name of chunk.imports) { const next = byName.get(name); if (next) withImports(next, all); } }
    return all;
  };

  const entry = `${base}${folder}/index.js`;
  const first = new Set([...withImports(byName.get("index.js")!)].flatMap((chunk) => [`${base}${folder}/${chunk.fileName}`, ...partsOf(chunk)]));
  for (const file of always) first.add(file);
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
  // The largest first: the one connection that is open already carries it while the others are being made.
  const sizeOf = (file: string) => statSync(path.join(out, file.slice(base.length))).size;
  const links = [entry, ...first].sort((a, b) => sizeOf(b) - sizeOf(a)).map((file) => `<link rel="modulepreload"${file === entry ? ' id="crm-pages"' : ""} href="${file}">`);
  const fonts = assets.filter((file) => /^(inter|manrope)-latin-wght-normal-.*\.woff2$/.test(file)).map((file) => `<link rel="preload" as="font" type="font/woff2" href="${base}assets/${file}" crossorigin>`);
  // What saves things comes when the browser has nothing else to do, before somebody presses the first button.
  const later = chunks.filter(({ fileName }) => fileName.startsWith("actions-")).map(({ fileName }) => `<link rel="prefetch" as="script" href="${base}${folder}/${fileName}">`);
  let html = readFileSync(shell, "utf8").replaceAll(" crossorigin", "");
  const own = html.match(/<script type="module"[^>]*><\/script>|<link rel="(?:modulepreload|stylesheet)"[^>]*>/g) ?? [];
  for (const tag of own) html = html.replace(tag, "");
  const [script, style] = [/^<script/, /stylesheet/].map((kind) => own.filter((tag) => kind.test(tag)));
  if (script.length !== 1 || style.length !== 1 || fonts.length !== 2) throw new Error("index.html is not put together the way this expects");
  html = html.replace(/\n\s*\n+/g, "\n").replace("<title>", `${[...style, ...links].join("\n    ")}\n    <title>`).replace("</head>", `  ${[...script, ...fonts, ...later].join("\n    ")}\n  </head>`);
  writeFileSync(shell, html);
}
