import { once } from "node:events";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { launch, resolveProvider } from "@spindle/agent-process";
import { expect, test } from "vitest";
import { macProfile } from "./permissions";

test("scope the socket to the current workspace and activate the managed proxy", () => {
  const profile = macProfile(process.cwd(), process.execPath);
  expect(profile.args.slice(0, 2)).toEqual(["--enable", "network_proxy"]);
  expect(profile.args[3]).toContain(
    `domains={},unix_sockets={"${realpathSync(process.cwd())}/.s"="allow"}`,
  );
});

test.skipIf(process.platform !== "darwin" || process.env.SPINDLE_SOCKET_TEST !== "1")(
  "Codex app-server restricts IPC to the thread socket",
  async () => {
    const root = mkdtempSync(join(homedir(), ".sp-test-"));
    const cwd = join(root, "work");
    mkdirSync(cwd);
    writeFileSync(join(root, "outside"), "fixture");
    const exe = realpathSync(resolveProvider("codex"));
    const profile = macProfile(cwd, exe);
    const child = launch(exe, ["app-server", ...profile.args], cwd, profile.paths);
    const servers = [createServer(), createServer(), createServer()];
    try {
      for (const [i, s] of servers.entries()) {
        if (i === 2) s.listen(0, "127.0.0.1");
        else s.listen(join(cwd, i ? ".other" : ".s"));
        await once(s, "listening");
      }
      const tcp = servers[2].address();
      if (!tcp || typeof tcp === "string") throw Error("No listener");
      async function rpc(id: number, method: string, params: unknown) {
        child.send({ id, method, params });
        for (;;) {
          const msg = await child.read<{
            id: number;
            error?: unknown;
            result: { stdout: string; exitCode: number };
          }>();
          if (msg.id !== id) continue;
          expect(msg.error).toBeUndefined();
          return msg.result;
        }
      }
      await rpc(1, "initialize", {
        clientInfo: { name: "spindle", version: "1" },
        capabilities: { experimentalApi: true },
      });
      child.send({ method: "initialized" });
      const result = await rpc(2, "command/exec", {
        cwd,
        permissionProfile: "spindle",
        command: [
          process.execPath,
          "-e",
          `
try {require("fs").readFileSync("../outside");process.exit(2)} catch(e){if(e.code!=="EPERM")throw e}
if(!process.env.HTTPS_PROXY)process.exit(3);
for(const target of [".s",".other",${tcp.port}])require("net").connect(target,"127.0.0.1").on("connect",function(){console.log(target,"allowed");this.destroy()}).on("error",e=>console.log(target,e.code));
`,
        ],
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout.split("\n").filter(Boolean).sort()).toEqual(
        [".s allowed", ".other EPERM", `${tcp.port} EPERM`].sort(),
      );
    } finally {
      await child.close();
      for (const s of servers) s.close();
      rmSync(root, { recursive: true, force: true });
    }
  },
  15000,
);
