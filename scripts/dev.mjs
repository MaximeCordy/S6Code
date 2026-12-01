// Serveur de développement : génère les pages anglaises, puis les REGÉNÈRE à chaque modification
// d'une page française ou du dictionnaire (sinon les pages /en/ restent périmées dans le navigateur).
// Les arguments éventuels (ex. --port 1235) sont transmis à Parcel.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const opts = { cwd: ROOT, stdio: "inherit" };
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

if (spawnSync(process.execPath, ["scripts/build-i18n.mjs"], opts).status !== 0) process.exit(1);
spawnSync(npx, ["rimraf", ".parcel-cache"], opts);

const watcher = spawn(process.execPath, ["scripts/build-i18n.mjs", "--watch"], opts);
const parcel = spawn(
  npx,
  ["parcel", "src/*.html", "src/en/*.html", "--dist-dir", ".dev-dist", ...process.argv.slice(2)],
  opts,
);

const stop = () => {
  watcher.kill();
  parcel.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
parcel.on("exit", (code) => {
  watcher.kill();
  process.exit(code ?? 0);
});
