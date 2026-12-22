import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

// Use Vite's compiled Tailwind styles. The offline reader doesn't use KaTeX fonts.
const assets = "dist/public/assets";
const styles = (await readdir(assets)).filter(name => /^index-.*\.css$/.test(name));
if (styles.length !== 1) throw Error("Expected one index CSS asset. Run pnpm build first.");
const css = (await readFile(assets + "/" + styles[0], "utf8"))
  .replace(/@font-face\s*\{[^}]*\}/gi, "");
if (/@import\b|url\((?!["']?data:)|<\/style/i.test(css)) {
  throw Error("The review stylesheet must be self-contained.");
}

// A separate entry point excludes the router, network clients and Manus runtime.
const { outputFiles } = await build({
  stdin: {
    contents: [
      'import { createRoot } from "react-dom/client";',
      'import ReviewPage from "./client/src/pages/ReviewPage";',
      'createRoot(document.getElementById("root")).render(<ReviewPage portable />);',
    ].join("\n"),
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  platform: "browser",
  format: "iife",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  bundle: true,
  jsx: "automatic",
  charset: "utf8",
  minify: true,
  legalComments: "inline",
  write: false,
});
const code = outputFiles[0].text.replace(/\r\n?/g, "\n");
if (/<\/script|__MANUS_HOST_DEV__|debug-collector\.js|\/api\/trpc/i.test(code)) {
  throw Error("Unexpected code in standalone reader.");
}
const digest = createHash("sha256").update(code).digest("base64");
const html = [
  '<!doctype html>',
  '<html lang="zh-CN" class="dark"><head>',
  '<meta charset="utf-8">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-' +
    digest + '\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>CompChem Analyzer · 离线专项审读</title>',
  '<style>' + css + '</style></head>',
  '<body><div id="root"></div><noscript>请在启用 JavaScript 的浏览器中打开此文件。</noscript>',
  '<script>' + code + '</script>',
  '</body></html>',
].join("\n");
await writeFile("dist/CompChem-Review.html", html);
console.log("Built dist/CompChem-Review.html (" + Buffer.byteLength(html) + " bytes)");
