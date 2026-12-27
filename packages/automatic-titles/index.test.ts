import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { generateTitle } from "./index";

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
      await expect(generateTitle(agent, "test", signal)).resolves.toBe("Test retries");
      mock('{"task":"Payments","thread":" "}');
      await expect(generateTitle(agent, "test", signal)).rejects.toThrow("Invalid title");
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
      expect(await generateTitle(agent, "sample", signal)).toBe("filtered");
      expect(
        await generateTitle(agent, "sample", signal, () => ({
          patterns: ["SPINDLE_TEST_*"],
        })),
      ).toBe("allowed");
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);
