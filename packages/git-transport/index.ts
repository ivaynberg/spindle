import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import type { Socket } from "node:net";
import { join } from "node:path";
export async function transport(socket: Socket, bare: string, task: string, service: string) {
  if (service !== "git-upload-pack" && service !== "git-receive-pack")
    throw Error("Invalid Git service");
  if (socket.destroyed) return;
  accessSync(join(import.meta.dirname, "pre-receive"), constants.X_OK);
  const child = spawn(
    "git",
    [
      "-c",
      "gc.auto=0",
      "-c",
      `core.hooksPath=${import.meta.dirname}`,
      "-c",
      "receive.denyDeletes=true",
      "-c",
      "receive.denyNonFastForwards=true",
      "-c",
      "receive.fsckObjects=true",
      service.slice(4),
      ".",
    ],
    {
      cwd: bare,
      env: {
        PATH: process.env.PATH,
        GIT_NAMESPACE: task,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
      },
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  child.stdin.on("error", () => {});
  socket.on("close", () => {
    if (child.exitCode === null) child.kill();
  });
  socket.write("\n");
  socket.pipe(child.stdin);
  child.stdout.pipe(socket, { end: false });
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", () => resolve());
  });
  socket.end();
}
