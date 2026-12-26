import { spawn } from "node:child_process";
import { join } from "node:path";

if (process.argv[2] === "serve") {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", join(import.meta.dirname, "../server/index.ts")],
    { stdio: "inherit" },
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => child.kill(signal));
  child.once("exit", (code) => {
    process.exitCode = code ?? 1;
  });
} else {
  console.error("Usage: spindle serve");
  process.exitCode = 1;
}
