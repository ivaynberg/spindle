import { lstatSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { openStore } from "@spindle/conversation-store";
import { directory } from "@spindle/local-git";
import { cache, removePrivateRefs } from "@spindle/workspace-inspection";

export function resumeDeletion(
  home: string,
  store: ReturnType<typeof openStore>,
  workspacePath: (id: string) => string,
) {
  for (const { task, id, repos } of store.deletion.pending()) {
    try {
      const cwd = workspacePath(id);
      const turns = join(home, "turns");
      if (lstatSync(turns, { throwIfNoEntry: false })) directory(turns);
      for (const path of [
        cwd,
        cache(home, id),
        `${cache(home, id)}.previous`,
        join(home, `retired-${id}`),
        join(home, `previous-${id}`),
      ])
        rmSync(path, { recursive: true, force: true });
      for (const repo of repos) removePrivateRefs(home, repo, task, id);
      store.deletion.finish(id);
    } catch {
      // Independent rows can finish even when one repository is locked.
      console.warn("Task cleanup incomplete. Retry cleanup or restart Spindle.");
    }
  }
  return store.deletion.pending().length > 0;
}
