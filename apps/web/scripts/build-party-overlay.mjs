/**
 * Concatenates party-overlay source modules into public/party-overlay.js.
 * Each module must stay under 500 lines. Order matters — shared state lives in the IIFE closure.
 *
 * The call is the website's own, from src/call: its types are taken out and it is put in as one more
 * module. That needs Node 22.13 or newer. An older one leaves the committed file as it is.
 */
import fs from "fs";
import * as nodeModule from "node:module";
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
  "../../src/call",
  "call.js",
  "call-audio.js",
  "sync-handlers.js",
  "ad-wait.js",
  "movie-choice.js",
  "together.js",
  "watchers.js",
];

/** Each after those it uses. */
const CALL_FILES = [
  "patience.ts", "store.ts", "sound-mode.ts", "picture-watch.ts", "pictures.ts", "camera.ts", "echo-watch.ts", "echo-guard.ts",
  "microphone.ts", "voices.ts", "call.ts",
];

/** The call as plain JavaScript, with nothing but the class Call to be seen from outside. */
export function packCall(from = path.join(webRoot, "src", "call")) {
  const files = CALL_FILES.map((name) => {
    const source = fs.readFileSync(path.join(from, name), "utf8").replace(/\r\n/g, "\n");
    const code = nodeModule.stripTypeScriptTypes(source)
      .replace(/^import .*$/gm, "")
      .replace(/^export /gm, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (/^(import|export)\b/m.test(code)) throw new Error(`${name}: write every import on one line`);
    // Each file keeps its small helpers to itself, as it does as a module
    const names = [...code.matchAll(/^(?:async )?(?:class|function|const|let) (\w+)/gm)].map(([, found]) => found);
    const shared = names.filter((found) => new RegExp(`^export (?:async )?(?:class|function|const) ${found}\\b`, "m").test(source));
    return `  // ── src/call/${name}\n  const { ${shared.join(", ")} } = (() => {\n${code}\nreturn { ${shared.join(", ")} };\n  })();\n`;
  });
  return `  // The call, from apps/web/src/call\n  const { Call } = (() => {\n${files.join("\n")}\n  return { Call };\n  })();\n`;
}

const header = `// JustUS party controls, built from apps/web/party-overlay/modules.
// Don't edit this file: change the modules, then run npm run build:overlay

`;

function build() {
  if (!nodeModule.stripTypeScriptTypes) {
    console.warn(`Node ${process.version} can't build the party controls: keeping the committed ${path.basename(outFile)}`);
    return;
  }
  const parts = [header];
  for (const name of MODULE_ORDER) {
    if (name === "../../src/call") {
      parts.push(packCall());
      continue;
    }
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

if (process.argv[1] === fileURLToPath(import.meta.url)) build();
