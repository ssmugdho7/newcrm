// Makes a small copy (.br and .gz) of every text file of the build, so the web server doesn't compress it for each visitor.
// Run after the build: node scripts/compress.mjs   (ops/deploy-bluehost.sh does)
import { readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const out = fileURLToPath(new URL("../../backend/public/frontend", import.meta.url));
const { mtime } = await stat(path.join(out, "index.html"));
const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter((file) => file.isFile() && !/\.(br|gz)$/.test(file.name)).map((file) => path.join(file.parentPath, file.name));
let before = 0, after = 0;
await Promise.all(files.map(async (file) => {
  const text = await readFile(file);
  const save = async (name, content) => { await writeFile(name, content); await utimes(name, mtime, mtime); };
  if (/\.(js|css|svg|json)$/.test(file) && text.length > 1000 && !/\/pages\.json$/.test(file)) {
    const [br, gz] = await Promise.all([promisify(brotliCompress)(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: text.length } }), promisify(gzip)(text, { level: 9 })]);
    before += text.length; after += br.length;
    await Promise.all([save(`${file}.br`, br), save(`${file}.gz`, gz)]);
  }
  // Every file of a build has the same time: the server keeps those of the last build when it tidies up.
  await utimes(file, mtime, mtime);
}));
console.log(`${files.length} files, ${Math.round(before / 1024)} KB made ${Math.round(after / 1024)} KB`);
