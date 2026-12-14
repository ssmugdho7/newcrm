// Lists English text passed to t("…") that has no Spanish in src/lib/i18n-es.ts, and fails if any is missing.
// Labels passed as variables (status names and the like) can't be found this way; keep those in the
// dictionary by hand. Run: npm run i18n:check
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../src/", import.meta.url).pathname;
const dictionary = readFileSync(join(root, "lib/i18n-es.ts"), "utf8");
const known = new Set([...dictionary.matchAll(/^\s+("(?:[^"\\]|\\.)*"):/gm)].map((match) => JSON.parse(match[1])));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The first argument of each t( … ) call: every string literal in it, outside any {vars} object. */
function keysIn(source) {
  const keys = [];
  for (const match of source.matchAll(/\bt\(/g)) {
    let depth = 0;
    let quoted = false;
    let first = "";
    for (let at = match.index + 2; at < source.length; at++) {
      const char = source[at];
      if (quoted) {
        first += char;
        if (char === "\\") { first += source[++at]; continue; }
        if (char === "\"") quoted = false;
        continue;
      }
      if (char === "\"") { quoted = true; first += char; continue; }
      if ("([{".includes(char)) depth++;
      if (")]}".includes(char)) { if (depth === 0) break; depth--; }
      if (char === "," && depth === 0) break;
      first += char;
    }
    for (const literal of first.matchAll(/"((?:[^"\\]|\\.)*)"/g)) keys.push(JSON.parse(`"${literal[1]}"`));
  }
  return keys;
}

const translated = files(root).filter((path) => /\b(useT|getT|translator)\b|type T\b/.test(readFileSync(path, "utf8")));
const missing = new Map();
for (const path of translated) {
  for (const key of keysIn(readFileSync(path, "utf8"))) {
    if (!known.has(key)) missing.set(key, path.slice(root.length));
  }
}
if (missing.size) {
  console.error(`${missing.size} English text(s) have no Spanish in src/lib/i18n-es.ts:`);
  for (const [key, path] of missing) console.error(`  ${JSON.stringify(key)}  (${path})`);
  process.exit(1);
}
console.log(`Spanish dictionary covers every t("…") text in ${translated.length} files.`);
