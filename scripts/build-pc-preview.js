import { spawnSync } from "node:child_process";
import path from "node:path";
import { projectRoot } from "./release-config.js";
const result = spawnSync(process.execPath, ["--max-old-space-size=384", path.join(projectRoot,"node_modules/vite/bin/vite.js"), "build", "--outDir", ".deployment/pc-preview"], {
  cwd:projectRoot, stdio:"inherit", env:{...process.env, MODE:"production", VITE_API_BASE_URL:"/preview-api", VITE_PC_PREVIEW:"true"},
});
if (result.error) console.error(result.error.message);
process.exitCode=result.status ?? 1;
