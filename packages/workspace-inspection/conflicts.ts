import { fork } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Thread } from "./index";
export type Candidate = Thread & { cwd: string };
export type Scan = {
  matches: {
    repo: string;
    path: string;
    base: string;
    first: string;
    second: string;
    line: number;
    left: string;
    right: string;
  }[];
  incomplete: string[];
};

export async function scanConflicts(
  home: string,
  threads: Candidate[],
  timeout = 60000,
): Promise<Scan> {
  const scratch = await mkdtemp(join(home, ".conflicts-"));
  try {
    return await new Promise<Scan>((resolve, reject) => {
      const child = fork(new URL("./scan.ts", import.meta.url), [], {
        execArgv: ["--import", "tsx"],
        cwd: import.meta.dirname,
        stdio: ["ignore", "ignore", "ignore", "ipc"],
        timeout,
      });
      let scan: Scan | undefined;
      child.once("message", (result: Scan) => {
        scan = result;
      });
      child.once("error", reject);
      child.once("close", (code) =>
        code === 0 && scan ? resolve(scan) : reject(Error("Scan incomplete")),
      );
      child.send({ home, threads, scratch });
    });
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}
