import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const result = await build({
  entryPoints: ["server/offlineEngine.ts"],
  bundle: true,
  target: "es2022",
  platform: "neutral",
  format: "iife",
  globalName: "CompChem",
  charset: "utf8",
  write: false,
});
const code = result.outputFiles[0].text;
const catalog = runInNewContext(code + "\nCompChem.skillCatalog");
for (const { id } of catalog) {
  const md = await readFile(`skills/${id}/SKILL.md`, "utf8");
  if (!md.split(/\r?\n/).includes(`name: ${id}`)) throw Error("Skill ID mismatch: " + id);
}
await writeFile("python/compchem_paper_analyzer/engine.js", code);
console.log(`Built local analysis engine with ${catalog.length} review skills.`);
