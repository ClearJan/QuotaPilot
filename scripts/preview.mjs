import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(path.join(root, "web-dist", name), "utf8");
const icon =
  "data:image/svg+xml;base64," +
  Buffer.from(read("pilot.svg")).toString("base64");
const html = read("index.html")
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, src) =>
      '<script type="module">' +
      read(src).replace(/<\/script/gi, "<\\/script") +
      "</script>",
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="([^"]+)">/,
    (_, src) => "<style>" + read(src) + "</style>",
  )
  .replaceAll("/pilot.svg", icon)
  .replace(
    /\/marks\/(gemini|antigravity|codex)\.svg/g,
    (src) =>
      "data:image/svg+xml;base64," +
      readFileSync(path.join(root, "web-dist", src)).toString("base64"),
  )
  .replace("<title>QuotaPilot</title>", "<title>QuotaPilot · 演示</title>");
if (
  html.includes('src="/assets/') ||
  html.includes('href="/assets/') ||
  html.includes("/marks/") ||
  (html.match(/data:image\/svg\+xml;base64/g) || []).length < 4 ||
  !html.includes("演示数据")
)
  throw Error("Missing preview assets");
mkdirSync(path.join(root, "release"), { recursive: true });
writeFileSync(path.join(root, "release", "QuotaPilot-Demo.html"), html);
