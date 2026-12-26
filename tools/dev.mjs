import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const input = createInterface({ input: process.stdin, terminal: false });
let quitting = false;
function quit() {
  quitting = true;
  input.close();
}
process.on("SIGINT", quit);
process.on("SIGTERM", quit);
input.on("close", () => {
  quitting = true;
});

function start() {
  // Yarn, the build and the server share a private process group on macOS.
  const child = spawn("yarn", ["start"], {
    detached: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const output = createInterface({ input: child.stdout });
  let opened = false;
  let stopping = false;
  output.on("line", (line) => {
    console.log(line);
    if (
      opened ||
      stopping ||
      quitting ||
      !/^http:\/\/127\.0\.0\.1:\d+\/#[-a-f0-9]{36}$/.test(line.trim())
    )
      return;
    opened = true;
    execFile(process.platform === "darwin" ? "open" : "xdg-open", [line.trim()], (error) => {
      if (error) console.warn("Could not open the browser. Use the launch link above.");
    });
    console.log("Press Enter to restart Spindle or Ctrl+C to quit.");
  });
  child.once("error", (error) => console.error(error.message));
  child.once("exit", (code) => {
    if (!quitting && !stopping) console.log(`Start exited (${code}). Press Enter to retry.`);
  });
  return async () => {
    if (stopping) return;
    stopping = true;
    await stop(child);
  };
}

async function stop(child) {
  if (!child.pid) return;
  // The Yarn wrapper can exit before the server releases its port and SQLite lock.
  const group = -child.pid;
  try {
    process.kill(group, "SIGTERM");
    for (let i = 0; i < 120; i++) {
      await delay(50);
      process.kill(group, i === 99 ? "SIGKILL" : 0);
    }
    throw Error("Spindle did not exit. Aborting restart.");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

let stopCurrent = start();
try {
  for await (const _line of input) {
    if (quitting) break;
    await stopCurrent();
    if (!quitting) stopCurrent = start();
  }
} finally {
  input.close();
  await stopCurrent();
}
