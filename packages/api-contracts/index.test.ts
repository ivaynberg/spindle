import { expect, test, vi } from "vitest";
import { router } from "./index";

test("invalid thread ids never reach the service", async () => {
  const send = vi.fn();
  const caller = router({
    delivery: vi.fn(),
    deliveryAct: vi.fn(),
    assignments: vi.fn(),
    decide: vi.fn(),
    publication: vi.fn(),
    pulls: {
      merge: vi.fn(),
      recoverClosed: vi.fn(),
      history: vi.fn(),
      refresh: vi.fn(),
      create: vi.fn(),
      lookup: vi.fn(),
      draft: vi.fn(),
    },
    installedAgents: vi.fn(),
    models: vi.fn(),
    references: vi.fn(),
    commands: vi.fn(),
    previewRetention: vi.fn(),
    acknowledgeNotice: vi.fn(),
    takeNotice: vi.fn(),
    updatePolling: vi.fn(),
    updateArchive: vi.fn(),
    updateRetention: vi.fn(),
    settings: vi.fn(),
    updateExperimental: vi.fn(),
    updateIdle: vi.fn(),
    updateEnvironment: vi.fn(),
    updateLimits: vi.fn(),
    resolveExecution: vi.fn(),
    updateTrust: vi.fn(),
    deletionScope: vi.fn(),
    cleanupPending: vi.fn(),
    retryDeletion: vi.fn(),
    deleteTask: vi.fn(),
    action: vi.fn(),
    preview: vi.fn(),
    newer: vi.fn(),
    review: vi.fn(),
    githubRepositories: vi.fn(),
    localRepositories: vi.fn(),
    recover: vi.fn(),
    furnish: vi.fn(),
    conflicts: vi.fn(),
    chooseOwner: vi.fn(),
    listDecisions: vi.fn(),
    answerDecision: vi.fn(),
    listPins: () => [],
    editPin: () => [],
    list: () => [],
    steer: vi.fn(),
    changeMode: vi.fn(),
    stopTurn: vi.fn(),
    resumeQueue: vi.fn(),
    queue: vi.fn(),
    replaceQueue: vi.fn(),
    history: () => [],
    historySearch: () => [],
    send,
  }).createCaller({});
  await expect(caller.send({ text: "hello", id: "not-an-id" })).rejects.toThrow();
  await expect(caller.send({ text: "hello", agent: "codex", mode: "auto" })).rejects.toThrow();
  await expect(
    caller.send({ text: "hello", agent: "claude", mode: "bypassPermissions" as never }),
  ).rejects.toThrow();
  await expect(
    caller.send({ text: "hello", id: crypto.randomUUID(), agent: "claude", mode: "plan" }),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

test("line submissions require the original revision and a matching side", async () => {
  const id = crypto.randomUUID();
  const send = vi.fn(async () => id);
  const caller = router({
    delivery: vi.fn(),
    deliveryAct: vi.fn(),
    assignments: vi.fn(),
    decide: vi.fn(),
    publication: vi.fn(),
    pulls: {
      merge: vi.fn(),
      recoverClosed: vi.fn(),
      history: vi.fn(),
      refresh: vi.fn(),
      create: vi.fn(),
      lookup: vi.fn(),
      draft: vi.fn(),
    },
    installedAgents: vi.fn(),
    models: vi.fn(),
    references: vi.fn(),
    commands: vi.fn(),
    previewRetention: vi.fn(),
    acknowledgeNotice: vi.fn(),
    takeNotice: vi.fn(),
    updatePolling: vi.fn(),
    updateArchive: vi.fn(),
    updateRetention: vi.fn(),
    settings: vi.fn(),
    updateExperimental: vi.fn(),
    updateIdle: vi.fn(),
    updateEnvironment: vi.fn(),
    updateLimits: vi.fn(),
    resolveExecution: vi.fn(),
    updateTrust: vi.fn(),
    deletionScope: vi.fn(),
    cleanupPending: vi.fn(),
    retryDeletion: vi.fn(),
    deleteTask: vi.fn(),
    action: vi.fn(),
    preview: vi.fn(),
    newer: vi.fn(),
    githubRepositories: vi.fn(),
    localRepositories: vi.fn(),
    recover: vi.fn(),
    furnish: vi.fn(),
    conflicts: vi.fn(),
    chooseOwner: vi.fn(),
    listDecisions: vi.fn(),
    answerDecision: vi.fn(),
    listPins: () => [],
    editPin: () => [],
    list: () => [],
    steer: vi.fn(),
    changeMode: vi.fn(),
    stopTurn: vi.fn(),
    resumeQueue: vi.fn(),
    queue: vi.fn(),
    replaceQueue: vi.fn(),
    history: () => [],
    historySearch: () => [],
    send,
    review: async (_, mode) => ({
      comparisons:
        mode === "unpushed"
          ? [
              {
                repo: "org/api",
                branch: "task",
                head: "h",
                base: "b",
                remote: "b",
                target: "main",
                stale: true,
              },
            ]
          : [],
      revision: "r1",
      files: [{ repo: "org/api", path: "note", patch: "@@ -3 +3,2 @@\n-before\n+after\n+more" }],
    }),
  }).createCaller({});
  const comment = { repo: "org/api", path: "note", line: 4, side: "new" as const, text: "explain" };
  const input = { id, comparison: "turn" as const, revision: "r1", comments: [comment] };
  await expect(caller.comments({ ...input, comparison: "unpushed" })).rejects.toThrow(
    "Stale GitHub",
  );
  await expect(caller.comments({ ...input, revision: "stale" })).rejects.toThrow("Review changed");
  await expect(
    caller.comments({ ...input, comments: [{ ...comment, side: "old" }] }),
  ).rejects.toThrow("Review changed");
  expect(send).not.toHaveBeenCalled();
  await caller.comments(input);
  await caller.comments({ ...input, comments: [comment, { ...comment, side: "old", line: 3 }] });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(
    expect.stringMatching(/new line 4.*\n> \+more\n.*old line 3.*\n> -before/),
    id,
  );
});
