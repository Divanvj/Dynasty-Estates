// Used by tests/e2e/run.mjs (npm run test:e2e). Resolves the app's "@/..." alias and extensionless .ts imports so server code runs in plain Node (emulator test only).
import { existsSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const SRC = path.resolve(process.cwd(), "src");
function tryFile(base) {
  for (const ext of ["", ".ts", ".tsx", "/index.ts"]) if (existsSync(base + ext) && !base.endsWith("/")) { if (ext || /\.[mc]?[jt]sx?$/.test(base)) return base + ext; }
  return null;
}
export async function resolve(specifier, context, next) {
  // Next supplies "server-only" itself; outside Next it is an empty module.
  // Next's own subpaths are CommonJS files without an exports map for ESM.
  if (specifier === "next/server") return next("next/server.js", context);
  if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const f = tryFile(path.join(SRC, specifier.slice(2)));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const f = tryFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  return next(specifier, context);
}
