// `npm test`: every unit test file (tests/*.test.mjs), each in its own node
// process, with a pass/fail line per file. The rules tests need the emulators
// and run with `npm run test:rules` and `npm run test:storage-rules`;
// `npm run test:all` runs those and the end-to-end tests too (tracker 2.13).
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const NEEDS_EMULATORS = new Set(["firestore-rules.test.mjs", "storage-rules.test.mjs"]);
const files = readdirSync("tests")
  .filter((f) => f.endsWith(".test.mjs") && !NEEDS_EMULATORS.has(f))
  .sort();

let failed = 0;
for (const file of files) {
  const run = spawnSync(process.execPath, ["--no-warnings", `tests/${file}`], { encoding: "utf8" });
  if (run.status === 0) {
    console.log(`✔ ${file}`);
  } else {
    failed += 1;
    console.log(`✖ ${file} (exit ${run.status})\n${(run.stdout + run.stderr).trim()}\n`);
  }
}
console.log(`\n${files.length - failed} of ${files.length} unit test files passed.`);
process.exit(failed ? 1 : 0);
