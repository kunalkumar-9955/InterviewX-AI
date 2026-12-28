import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const nodeModulesDir = path.join(frontendDir, "node_modules");
const playwrightCli = path.join(nodeModulesDir, "@playwright", "test", "cli.js");

const existingNodePath = process.env.NODE_PATH ? `${path.delimiter}${process.env.NODE_PATH}` : "";
const result = spawnSync(process.execPath, [playwrightCli, "test", ...process.argv.slice(2)], {
  cwd: frontendDir,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_PATH: `${nodeModulesDir}${existingNodePath}`,
  },
});

process.exit(result.status ?? 1);
