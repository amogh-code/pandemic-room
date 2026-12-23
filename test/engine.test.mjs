// Runs the same checks the "Check the model" screen runs in the browser, and prints them.
//   node test/engine.test.mjs
import { readFileSync } from "node:fs";
import { CHECKS, tally } from "../js/checks.js";

const data = JSON.parse(readFileSync(new URL("../data/india.json", import.meta.url)));
const all = [];
for (const group of CHECKS) {
  console.log(`\n${group.title}\n  ${group.source}`);
  const rows = group.run(data);
  all.push({ group, rows });
  for (const r of rows) {
    const mark = r.ok === null ? "  note" : r.ok ? "  ok  " : "FAILED";
    console.log(`${mark}  ${r.name}: ${r.got}${r.want ? `  (expected ${r.want})` : ""}`);
  }
}
const { pass, fail } = tally(all);
console.log(`\n${pass} checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
