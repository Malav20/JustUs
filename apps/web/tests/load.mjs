// Loads party-overlay modules the way the build joins them, with stand-ins for the page.
import fs from "node:fs";
import vm from "node:vm";

const modules = new URL("../party-overlay/modules/", import.meta.url);

/** Runs the modules and `setup`, and returns what the `result` expression evaluates to. */
export function load(names, result, { globals = {}, setup = "" } = {}) {
  const code = names.map((name) => fs.readFileSync(new URL(name, modules), "utf8")).join("\n");
  const timers = {
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (...args) => clearTimeout(...args),
    setInterval: () => 0,
    clearInterval: () => {},
  };
  const context = vm.createContext({ URL, URLSearchParams, crypto, console, Date, ...timers, ...globals });
  return vm.runInContext(`${setup}\n${code}\n;(${result})`, context);
}
