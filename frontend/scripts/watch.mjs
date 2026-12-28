// Builds the screens again after every change; that takes a few seconds. Laravel shows them: run "php artisan serve" in
// backend/ and open http://localhost:8000. Run: npm run dev
import { spawn } from "node:child_process";
import { watch } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
let running = false, again = false, timer;
function build() {
  if (running) { again = true; return; }
  running = true;
  const start = Date.now();
  spawn("npx", ["vite", "build", "--logLevel", "warn"], { cwd: root, stdio: "inherit" }).on("exit", (code) => {
    console.log(code ? "The build failed. Waiting for the next change." : `Built in ${((Date.now() - start) / 1000).toFixed(1)} s. Load the page again.`);
    running = false;
    if (again) { again = false; build(); }
  });
}
const soon = () => { clearTimeout(timer); timer = setTimeout(build, 200); };
for (const folder of ["src", "vite", "public"]) watch(`${root}${folder}`, { recursive: true }, soon);
watch(`${root}index.html`, soon);
build();
