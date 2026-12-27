/**
 * Concatenates party-overlay source modules into public/party-overlay.js.
 * Each module must stay under 500 lines. Order matters — shared state lives in the IIFE closure.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");
const modulesDir = path.join(webRoot, "party-overlay", "modules");
const outFile = path.join(webRoot, "public", "party-overlay.js");

const MODULE_ORDER = [
  "bootstrap.js",
  "party-core.js",
  "sync-math.js",
  "player-detect.js",
  "prime-player.js",
  "player-controls.js",
  "ads.js",
  "chat.js",
  "panel-styles.js",
  "panel.js",
  "call-audio.js",
  "livekit.js",
  "clock.js",
  "sync-handlers.js",
  "ad-wait.js",
  "movie-choice.js",
  "together.js",
  "watchers.js",
];

const header = `// JustUS party controls, built from apps/web/party-overlay/modules.
// Don't edit this file: change the modules, then run npm run build:overlay

`;

function build() {
  const parts = [header];
  for (const name of MODULE_ORDER) {
    const filePath = path.join(modulesDir, name);
    if (!fs.existsSync(filePath)) {
      console.error(`Missing module: ${filePath}`);
      process.exit(1);
    }
    const content = fs.readFileSync(filePath, "utf8");
    const lineCount = content.split(/\r?\n/).length;
    if (lineCount > 500) {
      console.warn(`WARNING: ${name} has ${lineCount} lines (max 500 recommended)`);
    }
    parts.push(content);
    if (!content.endsWith("\n")) parts.push("\n");
  }

  const code = parts.join("").replace(/\r\n/g, "\n");
  fs.writeFileSync(outFile, code);
  const totalLines = code.split("\n").length;
  console.log(`Built ${outFile} (${totalLines} lines, ${MODULE_ORDER.length} modules)`);
}

build();
