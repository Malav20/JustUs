// Puts the extension together in dist/. The party controls are the same file the iPad and
// Android apps load from the website, so a fix there only has to be made once.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const extension = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.resolve(extension, "../apps/web");
const dist = path.join(extension, "dist");

execFileSync(process.execPath, [path.join(web, "scripts/build-party-overlay.mjs")], { stdio: "inherit" });

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(extension, "public"), dist, { recursive: true });
fs.cpSync(path.join(extension, "src"), dist, { recursive: true });
fs.copyFileSync(path.join(extension, "manifest.json"), path.join(dist, "manifest.json"));
fs.copyFileSync(path.join(web, "public/party-overlay.js"), path.join(dist, "party-overlay.js"));
fs.copyFileSync(path.join(web, "party-overlay/modules/party-core.js"), path.join(dist, "party-core.js"));
console.log(`Built ${dist}`);
