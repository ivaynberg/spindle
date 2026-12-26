import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { generateTitles } from "./index";

test.each(["codex", "claude"] as const)(
  "isolated %s title request validates JSON and discards unsolicited task titles",
  async (agent) => {
    const home = mkdtempSync(join(tmpdir(), "spindle-title-test-"));
    try {
      vi.stubEnv("PATH", home);
      const mock = (reply: string) =>
        writeFileSync(
          join(home, agent),
          `#!/bin/sh
read line
echo '${reply}'
`,
          { mode: 0o700 },
        );
      const signal = new AbortController().signal;
      mock('{"task":"Payments","thread":"Test retries"}');
      await expect(generateTitles(agent, "test", true, signal)).resolves.toEqual({
        task: "Payments",
        thread: "Test retries",
      });
      await expect(generateTitles(agent, "test", false, signal)).resolves.toEqual({
        thread: "Test retries",
        task: undefined,
      });
      mock('{"task":"Payments","thread":" "}');
      await expect(generateTitles(agent, "test", true, signal)).rejects.toThrow("Invalid title");
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test.each(["codex", "claude"] as const)(
  "short %s requests apply environment rules at launch",
  async (agent) => {
    const home = mkdtempSync(join(tmpdir(), "spindle-env-"));
    try {
      vi.stubEnv("PATH", home);
      vi.stubEnv("SPINDLE_TEST_MARKER", "allowed");
      writeFileSync(
        join(home, agent),
        `#!/bin/sh
read line
printf '{"thread":"%s"}' "\${SPINDLE_TEST_MARKER:-filtered}"
`,
        { mode: 0o700 },
      );
      const signal = new AbortController().signal;
      expect((await generateTitles(agent, "sample", false, signal)).thread).toBe("filtered");
      expect(
        (
          await generateTitles(agent, "sample", false, signal, () => ({
            patterns: ["SPINDLE_TEST_*"],
          }))
        ).thread,
      ).toBe("allowed");
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);
