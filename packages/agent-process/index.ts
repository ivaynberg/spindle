import { spawn } from "node:child_process";
import { on } from "node:events";
import { accessSync, constants, mkdtempSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { matchesEnvironment } from "@spindle/settings";
export type EnvironmentSource = () => { patterns: string[] };
const essential = new Set([
  "HOME",
  "PATH",
  "SHELL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TMPDIR",
  "TMP",
  "TEMP",
]);
export function providerEnvironment(source?: EnvironmentSource) {
  const patterns = source?.().patterns ?? [];
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => essential.has(name) || patterns.some((p) => matchesEnvironment(name, p)),
    ),
  );
}
export function launch(
  command: string,
  args: string[],
  cwd: string,
  toolPaths: string[] = [],
  source?: EnvironmentSource,
) {
  const env = providerEnvironment(source);
  const trusted = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute);
  const executable = resolveProvider(command);
  const child = spawn(executable, args, {
    cwd,
    detached: true,
    env: { ...env, PATH: [...toolPaths, ...trusted, join(cwd, ".spindle")].join(delimiter) },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let reason = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    reason = (reason + chunk).slice(-2048);
  });
  child.once("error", () => {
    reason = "Executable unavailable";
  });
  child.stdin.on("error", () => child.kill());
  const output = createInterface({ input: child.stdout });
  // Consume background notifications even while the turn reader is idle.
  let intercept: ((message: unknown) => boolean) | undefined;
  const lines = on(output, "frame", { close: ["close"], highWaterMark: 256, lowWaterMark: 64 });
  output.on("line", (line) => {
    let frame: unknown;
    try {
      frame = JSON.parse(line);
    } catch {
      output.emit("frame");
      return;
    }
    if (!intercept?.(frame)) output.emit("frame", frame);
  });
  const exited = new Promise<void>((resolve) => child.once("close", () => resolve()));
  // A provider can exit before a tool that inherited its pipes. Keep ownership
  // until the entire group disappears, then forget its ID permanently.
  let group = child.pid;
  function signal(value: NodeJS.Signals | 0) {
    if (!group) return false;
    try {
      process.kill(-group, value);
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ESRCH") {
        group = undefined;
        return false;
      }
      // macOS reports EPERM while the last group member is being reaped.
      if (code === "EPERM") return true;
      throw error;
    }
  }
  let closing: Promise<void> | undefined;
  let deadline = 0,
    guarded = false;
  child.once("close", () => {
    if (!closing) void close();
  });
  function close() {
    if (closing) return closing;
    child.stdin.end();
    if (!signal("SIGTERM")) return exited;
    deadline ||= Date.now() + 2000;
    closing = Promise.all([
      exited,
      new Promise<void>((resolve) => {
        const timer = setInterval(() => {
          if (!signal(Date.now() >= deadline ? "SIGKILL" : 0)) {
            clearInterval(timer);
            resolve();
          }
        }, 40);
      }),
    ]).then(() => {});
    return closing;
  }
  return {
    close,
    cancel() {
      if (group && !guarded) {
        guarded = true;
        deadline ||= Date.now() + 2000;
        // The in-process timer still handles a failure to launch the fallback.
        const guard = spawn(
          process.execPath,
          [
            fileURLToPath(new URL("./escalate.mjs", import.meta.url)),
            String(group),
            String(deadline),
          ],
          { detached: true, stdio: "ignore", env: {} },
        );
        guard.on("error", () => console.warn("Stop watchdog unavailable"));
        guard.unref();
      }
      return close();
    },
    get pid() {
      return group;
    },
    get disconnected() {
      return child.exitCode !== null || child.signalCode !== null || child.stdout.readableEnded;
    },
    intercept(listener: (message: unknown) => boolean) {
      intercept = listener;
    },
    send(value: unknown) {
      child.stdin.write(`${JSON.stringify(value)}\n`);
    },
    async read<T>(): Promise<T> {
      const timer = setTimeout(close, 120000).unref();
      try {
        const line = await lines.next();
        if (line.done) throw Error(reason || "Agent disconnected");
        if (!line.value.length) throw Error("Invalid agent response");
        return line.value[0] as T;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

// Keep arbitrary shell arguments and environment assignments out of the transcript.
export function commandPreview(command?: string) {
  if (typeof command !== "string") return undefined;
  const source = command.trim().replace(/^(?:\/[^\s]+\/)?(?:bash|zsh|sh) -l?c ['"]?/, "");
  const [program, task] = source.split(/[\s'"]+/);
  if (!/^[\w./-]+$/.test(program)) return undefined;
  if (
    /^(yarn|npm|pnpm|git|cargo|go|bun)$/.test(program) &&
    /^(test|build|run|lint|check|format|status|diff|log|show|typecheck)$/.test(task)
  )
    return `${program} ${task}`;
  return program.split("/").at(-1) || undefined;
}
function findProvider(command: string) {
  const trusted = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute);
  return isAbsolute(command)
    ? command
    : [...trusted, join(homedir(), ".local", "bin")]
        .map((dir) => join(dir, command))
        .find((file) => {
          try {
            accessSync(file, constants.X_OK);
            return statSync(file).isFile();
          } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code !== "ENOENT" && code !== "EACCES" && code !== "ENOTDIR" && code !== "ELOOP") {
              throw Error("Could not check provider installation");
            }
            return false;
          }
        });
}

export function installedAgents() {
  return { codex: !!findProvider("codex"), claude: !!findProvider("claude") };
}

export function resolveProvider(command: string) {
  const executable = findProvider(command);
  if (!executable) throw Error("Provider not installed");
  return executable;
}

export type Catalog = { models: { id: string; label: string }[]; defaultModel?: string };

// Discovery never opens a thread or runs in a user's checkout.
export async function discover(
  command: string,
  args: string[],
  read: (child: ReturnType<typeof launch>) => Promise<Catalog>,
  source?: EnvironmentSource,
) {
  const cwd = mkdtempSync(join(tmpdir(), "spindle-models-"));
  try {
    const child = launch(command, args, cwd, [], source);
    const timer = setTimeout(child.close, 12000).unref();
    try {
      return await read(child);
    } finally {
      clearTimeout(timer);
      await child.close();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
