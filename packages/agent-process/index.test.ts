import { expect, test } from "vitest";
import { commandPreview, installedAgents, launch } from "./index";

test("missing executables fail without hanging the caller", async () => {
  const child = launch("/nonexistent/spindle-agent", [], process.cwd());
  try {
    await expect(child.read()).rejects.toThrow();
  } finally {
    child.close();
  }
});
test("reads one message at a time", async () => {
  const child = launch(
    process.execPath,
    ["-e", "process.stdin.pipe(process.stdout)"],
    process.cwd(),
  );
  try {
    child.send({ message: "a\nb" });
    expect(await child.read()).toEqual({ message: "a\nb" });
  } finally {
    child.close();
  }
});
test("agent-writable tool directories cannot provide the host executable", async () => {
  const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = await import("node:fs");
  const cwd = mkdtempSync("/tmp/spindle-provider-");
  try {
    mkdirSync(`${cwd}/.spindle`);
    writeFileSync(`${cwd}/.spindle/absent-provider`, `#!${process.execPath}\n`, { mode: 0o700 });
    expect(() => launch("absent-provider", [], cwd)).toThrow("not installed");
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});

test("command previews omit arbitrary arguments", () => {
  expect(commandPreview("/bin/zsh -lc 'yarn test'")).toBe("yarn test");
  expect(commandPreview("curl -H Authorization:example")).toBe("curl");
  expect(commandPreview("TOKEN=example cli")).toBeUndefined();
});
test("uses the user-local install when the server PATH omits it, with PATH taking priority", async () => {
  const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { vi } = await import("vitest");
  const home = mkdtempSync("/tmp/spindle-home-");
  try {
    vi.stubEnv("HOME", home);
    vi.stubEnv("PATH", home);
    mkdirSync(`${home}/.local/bin`, { recursive: true });
    for (const [dir, expected] of [
      [".local/bin", "fallback"],
      [".", "preferred"],
    ]) {
      writeFileSync(
        `${home}/${dir}/codex`,
        `#!${process.execPath}\nconsole.log(JSON.stringify("${expected}"))\n`,
        { mode: 0o700 },
      );
      const child = launch("codex", [], home);
      try {
        expect(await child.read()).toBe(expected);
      } finally {
        await child.close();
      }
    }
  } finally {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  }
});

test("installation checks ignore directories and non-executable files and never launch agents", async () => {
  const { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } = await import("node:fs");
  const { vi } = await import("vitest");
  const home = mkdtempSync("/tmp/spindle-detect-");
  try {
    vi.stubEnv("HOME", home);
    vi.stubEnv("PATH", `relative:${home}`);
    mkdirSync(`${home}/codex`);
    writeFileSync(`${home}/claude`, "", { mode: 0o600 });
    expect(installedAgents()).toEqual({ codex: false, claude: false });
    mkdirSync(`${home}/.local/bin`, { recursive: true });
    writeFileSync(`${home}/.local/bin/codex`, `#!/bin/sh\ntouch ${home}/called`, { mode: 0o700 });
    expect(installedAgents()).toEqual({ codex: true, claude: false });
    expect(existsSync(`${home}/called`)).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a tool keeping pipes open after provider exit is still stopped with its group", async () => {
  const proc = launch(
    process.execPath,
    [
      "-e",
      `
 require("node:child_process").spawn("/bin/sleep",["8"],{stdio:"inherit"}).unref()
 console.log(JSON.stringify(process.pid))
 process.exit()
 `,
    ],
    process.cwd(),
  );
  const pid = await proc.read<number>();
  try {
    await expect.poll(() => proc.disconnected).toBe(true);
    expect(proc.pid).toBe(pid);
    await proc.cancel();
    expect(() => process.kill(-pid, 0)).toThrow();
    expect(proc.pid).toBeUndefined();
  } finally {
    await proc.close();
  }
});

test("new processes use current rules, including explicit access to previously filtered prefixes", async () => {
  const { vi } = await import("vitest");
  const vars = [
    "ACME_TEST",
    "ACME_other",
    "GITHUB_TEST",
    "GH_TEST",
    "GIT_TEST",
    "SPINDLE_TEST_ONLY",
    "PRIVATE_TEST",
  ];
  const run = async (patterns: string[]) => {
    const proc = launch(
      process.execPath,
      ["-e", `console.log(JSON.stringify(${JSON.stringify(vars)}.map(k=>process.env[k]??null)))`],
      process.cwd(),
      [],
      () => ({ patterns }),
    );
    try {
      return await proc.read();
    } finally {
      await proc.close();
    }
  };
  try {
    for (const key of vars) vi.stubEnv(key, "sample");
    expect(await run([])).toEqual(vars.map(() => null));
    expect(await run(["ACME_*", "GITHUB_TEST"])).toEqual([
      "sample",
      "sample",
      "sample",
      null,
      null,
      null,
      null,
    ]);
    expect(await run(["*"])).toEqual(vars.map(() => "sample"));
  } finally {
    vi.unstubAllEnvs();
  }
});
