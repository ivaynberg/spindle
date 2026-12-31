import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installedAgents } from "@spindle/agent-process";
import { type ClaudeMode, catalog, router, type TaskTarget } from "@spindle/api-contracts";
import { generateTitle } from "@spindle/automatic-titles";
import { openStore } from "@spindle/conversation-store";
import { publication } from "@spindle/github-push";
import { lifecycle } from "@spindle/thread-lifecycle";
import { models, runner } from "@spindle/turn-runner";
import { bridge, preparationFailure } from "@spindle/workspace-bridge";
import { TRPCError } from "@trpc/server";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import express from "express";
import { WebSocketServer } from "ws";
import { authorize } from "./auth";
import { startDelivery } from "./delivery";
import { monitor } from "./poll";
import { pullService } from "./pulls";
import { referenceService } from "./references";
import { uploads } from "./uploads";

export function serve(
  path: string,
  web: string,
  port = 4321,
  onReady: (url: string) => void = console.log,
) {
  const store = openStore(path, process.env.SPINDLE_ORGS);
  const app = express();
  const server = createServer(app);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const host = `127.0.0.1:${port}`;
  const auth = authorize(app, host);
  function notify(expired = false) {
    for (const client of sockets.clients)
      if (client.readyState === 1) client.send(expired ? "expired" : "changed");
  }
  function cleanup() {
    try {
      if (store.archive.sweep()) notify();
    } catch {
      console.warn("Archival failed. Retrying in one minute.");
    }
    try {
      if (store.retention.expire()) notify(true);
    } catch {
      console.warn("Tool result cleanup failed. Retrying in one minute.");
    }
  }
  cleanup();
  const retentionTimer = setInterval(cleanup, 60000).unref();
  const home = path === ":memory:" ? mkdtempSync(join(tmpdir(), "spindle-")) : dirname(path);
  const staging = uploads(app, store);
  function schedule<T>({ starts, value }: { starts: string[]; value: T }) {
    for (const id of starts) void activate(id, true);
    notify();
    return value;
  }
  const workspaces = bridge(
    home,
    {
      ...store,
      askUser(id, json) {
        life.available(id);
        const result = store.decisions.ask(id, json);
        notify();
        return result;
      },
      question(id, op, target, text) {
        life.assertIdle(id);
        if (store.questions.expire()) notify();
        if (op === "ask") {
          const receipt = store.questions.ask(id, target, text);
          notify();
          dispatchQuestions();
          return receipt;
        }
        const receipt = store.questions.reply(id, target, text);
        if (receipt.start) void activate(receipt.start, true);
        notify();
        return { status: receipt.status };
      },
      assignment: (id: string, args: string[]) =>
        schedule(store.assignments.command(id, args, life.assertIdle)),
    },
    notify,
  );
  const refs = referenceService(store, workspaces.checkout);
  const turns = runner(store, workspaces.workspace, notify, (id) => {
    life.review(id, "turn", true);
  });
  const life = lifecycle(home, store, workspaces, turns.stop);
  life.retryDeletion();
  let closed = false;
  const shutdown = new AbortController();
  startDelivery(store, notify, shutdown.signal, turns.drain);
  const polling = monitor(
    store,
    () => {
      for (const client of sockets.clients) if (client.readyState === 1) client.send("pulls");
    },
    shutdown.signal,
  );
  // Lifecycle owns the per-thread lock while restoring a settled checkout.
  // A slow restore must not delay deadlines or other recipients.
  async function deliverQuestion(id: string) {
    try {
      life.assertIdle(id);
      if (store.thread(id).settled) await life.action(id, "reopen");
      if (closed) return;
      life.assertIdle(id);
      if (store.questions.deliver(id)) {
        void activate(id, true);
        notify();
      }
    } catch {
      // Retry busy or unavailable workspaces until the saved deadline.
    }
  }
  function dispatchQuestions() {
    if (closed) return;
    if (store.questions.expire()) notify();
    for (const id of store.questions.targets()) void deliverQuestion(id);
  }
  const idleTimer = setInterval(
    () =>
      void turns
        .compactIdle(life.assertIdle)
        .catch(() => console.warn("Idle compaction check failed.")),
    60000,
  ).unref();
  const questionTimer = setInterval(dispatchQuestions, 1000);

  // One durable queue per first turn. Only its current failed item can be resumed.
  async function prepare(id: string) {
    while (!closed) {
      const pending = store.preparation(id);
      if (!pending || pending.failed) return;
      const repo = pending.remaining[0];
      if (!repo) {
        const missing = workspaces.missingCheckout(id);
        store.finishPreparation(id, missing);
        notify();
        if (!missing) await activate(id, true);
        return;
      }
      try {
        await workspaces.prepare(id, repo, pending.github?.includes(repo));
      } catch (error) {
        if (!closed) {
          store.advance(id, repo, "failed", preparationFailure(error));
          notify();
        }
        return;
      }
      if (!closed) {
        store.advance(id, repo, "ready");
        notify();
      }
    }
  }
  async function activate(id: string, working: boolean) {
    try {
      await workspaces.start(id);
      if (!closed && working) turns.start(id);
    } catch {
      if (closed) return;
      console.error("Workspace unavailable for thread", id);
      const execution = store.thread(id).execution;
      if (execution?.stopping) return;
      if (working && execution?.state === "interrupted" && store.session(id).dispatched)
        store.scheduling.pause(id);
      else if (
        working &&
        execution &&
        execution?.state !== "approval" &&
        execution?.state !== "review"
      )
        store.append(id, {
          kind: "failure",
          text: "Workspace unavailable. Check the socket path and permissions before retrying.",
        });
      turns.drain();
      notify();
    }
  }
  function resolveTarget(target: TaskTarget) {
    const group = store.list().filter((t) => t.task === target.id);
    const first = group.at(-1);
    if (
      !first ||
      first.archived ||
      first.taskTitle !== target.title ||
      Boolean(first.taskComplete) !== target.settled
    )
      throw new TRPCError({
        code: "CONFLICT",
        message: "Task changed or was removed. Choose again.",
      });
    for (const t of group) life.assertIdle(t.id);
    return first.id;
  }
  function send(
    text: string,
    id?: string,
    agent?: Parameters<typeof store.begin>[2],
    model?: string,
    target?: TaskTarget,
    taskName?: string,
    draft?: string,
    choices: (string | { github: string })[] = [],
    attachmentIds: string[] = [],
    references?: Parameters<typeof refs.resolve>[1],
    mode?: ClaudeMode,
  ) {
    const prior = store.submitted(draft);
    if (prior) return prior;
    const compact = text === "/compact";
    if (/^\/compact(?:\s|$)/.test(text) && (!compact || attachmentIds.length || references?.length))
      throw Error("Send /compact alone without files or references.");
    if (compact && (!id || !store.session(id).providerId))
      throw Error("Start a provider conversation before compacting context.");
    const resolved = id && references ? refs.resolve(id, references) : undefined;
    const files = staging.resolve(id ?? "new", attachmentIds);
    const sibling = target && resolveTarget(target);

    if (id) {
      const t = life.available(id);
      // The client can still see an idle composer while a background turn starts.
      if (
        t.working &&
        !compact &&
        !attachmentIds.length &&
        !references?.length &&
        t.execution?.state === "running" &&
        !t.execution.stopping &&
        store.isIdleTurn(id)
      ) {
        const queue = store.queue(id);
        store.replaceQueue(id, { ...queue, items: [...queue.items, { id: randomUUID(), text }] });
        notify();
        return id;
      }
      if (t.working) throw Error("Thread busy");
      life.review(id, "turn", true);
    }
    const { repositories, github } = workspaces.planRepositories(choices);
    const thread = store.begin(
      text,
      id,
      agent,
      model,
      sibling,
      taskName,
      draft,
      repositories,
      github,
      files,
      { source: "user", references: resolved, compact, mode },
    );
    attachmentIds.forEach(staging.discard);
    if (repositories.length) void prepare(thread);
    else void activate(thread, true);
    if (!id)
      void generateTitle(agent ?? "fixture", text, shutdown.signal, store.environment)
        .catch(() => undefined)
        .then((title) => {
          if (closed) return;
          store.applyTitle(thread, title);
          notify();
        })
        .catch(() => {
          /* Startup retries missing badges from the durable excerpt. */
        });

    notify();
    return thread;
  }
  async function lookup(agent: Parameters<typeof models>[0], mode?: ClaudeMode, model?: string) {
    try {
      return catalog.parse(await models(agent, mode, model, store.environment));
    } catch (error) {
      if (error instanceof Error && error.message === "Claude mode unavailable")
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Claude mode unavailable. Choose another mode or model.",
        });
      const name = agent === "codex" ? "Codex" : "Claude Code";
      const message =
        agent === "fixture"
          ? "Could not load simulated models."
          : installedAgents()[agent]
            ? `Could not load models for ${name}. Check CLI sign-in on the server and retry.`
            : `${name} was not found. Install ${agent} on the server PATH and retry.`;
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message,
      });
    }
  }
  const publish = publication(home, (id, repo) => {
    const t = life.available(id);
    const checkout = t.repos.find((r) => r.repo === repo);
    if (closed || !checkout || t.preparation || !store.trust().orgs.includes(repo.split("/")[0]))
      throw Error("Repository unavailable");
    return { task: t.task, branch: checkout.branch };
  });
  const pulls = pullService(
    store,
    workspaces.withRepository,
    publish,
    notify,
    shutdown.signal,
    polling,
  );
  const scans = new Map<string, ReturnType<typeof life.conflicts>>();
  const api = router({
    async conflicts(task) {
      const flags = store.experimental.settings();
      if (!flags.conflictPrediction) throw Error("Conflict Prediction is disabled.");
      let scan = scans.get(task);
      if (!scan) {
        scan = life.conflicts(task).finally(() => scans.delete(task));
        scans.set(task, scan);
      }
      const result = await scan;
      if (closed || store.experimental.settings().revision !== flags.revision)
        throw Error("Settings changed. Retry the scan.");
      if (flags.coordination) {
        try {
          if (store.coordination.reconcile(task, result)) notify();
        } catch {
          return { ...result, noticeFailure: true };
        }
      }
      return result;
    },
    listDecisions(thread) {
      return { ...store.decisions.list(thread), notices: store.coordination.list(thread) };
    },
    chooseOwner(input) {
      store.coordination.choose(input.id, input.owner);
      notify();
    },
    answerDecision(input) {
      const item = store.decisions.get(input.id);
      if (item.answer === input.answer) return;
      if (item.answer !== null) throw Error("Already answered.");
      const id = item.thread;
      const t = life.available(id);
      if (t.working || t.archived) throw Error("Wait for the thread to be available.");
      life.review(id, "turn", true);
      store.begin(
        `Answer to decision ${item.key}: ${input.answer}`,
        id,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        [],
        [],
        [],
        { source: "user", decision: input },
      );
      void activate(id, true);
      notify();
    },
    listPins: store.pins.list,
    editPin(input) {
      const result = store.pins.edit(input);
      for (const client of sockets.clients) if (client.readyState === 1) client.send("pins");
      return result;
    },
    decide(id, d) {
      schedule(store.assignments.decide(id, d, life.assertIdle));
    },
    references: refs.search,
    commands(id, retry) {
      if (life.available(id).preparation) throw Error("Wait for repository preparation");
      return turns.commands(id, retry);
    },
    publication: ({ id, repo, pull }, token) =>
      workspaces.withRepository(id, repo, async () => {
        const result = await publish({ id, repo, pull }, token);
        if (token && !closed) void polling.tick(store.thread(id).task);
        return result;
      }),
    acknowledgeNotice: store.pulls.acknowledgeNotice,
    takeNotice: store.pulls.takeNotice,
    updatePolling(input) {
      const result = store.pulls.updatePolling(input);
      notify();
      return result;
    },
    installedAgents,
    models: lookup,
    previewRetention: store.retention.preview,
    updateArchive(input) {
      const result = store.archive.save(input);
      notify();
      return result;
    },
    updateRetention(input) {
      const result = store.retention.save(input);
      notify(result.expired > 0);
      return result.settings;
    },
    updateExperimental(input) {
      const saved = store.experimental.update(input);
      notify();
      return saved;
    },
    updateIdle(input) {
      const saved = store.idle.update(input);
      notify();
      return saved;
    },
    settings: () => ({
      experimental: store.experimental.settings(),
      idle: store.idle.policy(),
      environment: store.environment(),
      polling: store.pulls.polling(),
      archive: store.archive.settings(),
      retention: store.retention.settings(),
      home,
      port,
      limits: store.scheduling.limits(),
      ...store.trust(),
    }),
    updateLimits(input) {
      const limits = store.scheduling.update(input);
      turns.drain();
      notify();
      return limits;
    },
    resolveExecution({ id, ticket, result }) {
      life.available(id);
      store.scheduling.resolve(id, ticket, result);
      if (store.thread(id).working) void activate(id, true);
      notify();
    },
    updateTrust(revision, orgs) {
      const result = store.replaceTrust(revision, orgs);
      notify();
      return result;
    },
    deletionScope: store.deletion.scope,
    cleanupPending: () => store.deletion.pending().length > 0,
    retryDeletion() {
      const pending = life.retryDeletion();
      notify();
      return pending;
    },
    async deleteTask(task, threads) {
      const pending = await life.deleteTask(task, threads);
      notify();
      return pending;
    },
    preview: life.preview,
    newer: life.newer,
    async review(id, mode) {
      if (mode !== "unpushed") return life.review(id, mode);
      const { repos } = life.available(id);
      const tracking = await Promise.all(
        repos.map(({ repo }) =>
          workspaces.withRepository(id, repo, () => publish.track({ id, repo })),
        ),
      );
      return life.review(id, mode, false, tracking);
    },
    async action(id, op, value, discard) {
      const result = await life.action(id, op, value, discard);
      if (result === "agent") {
        send(
          "Reconcile newer local Spindle commits. Inspect edits and conflicts first. Fetch and rebase only when safe. Preserve all work and do not push.",
          id,
        );
        return;
      }
      if (result) await activate(result, false);
      notify();
      return result;
    },
    ...store,
    updateEnvironment(input) {
      const saved = store.updateEnvironment(input);
      notify();
      return saved;
    },
    delivery: pulls.delivery,
    deliveryAct(d) {
      store.delivery.act(d);
      notify();
    },
    pulls,
    assignments: store.assignments.board,
    queue(id) {
      return { ...store.queue(id), canSteer: turns.canSteer(id) };
    },
    steer(id, owner, revision, item) {
      life.available(id);
      return turns.steer(id, owner, revision, item);
    },
    async changeMode(id, mode, previous) {
      life.available(id);
      await turns.changeMode(id, mode, previous);
    },
    stopTurn(id, ticket) {
      life.available(id);
      return turns.stopTurn(id, ticket);
    },
    resumeQueue(id, revision) {
      const current = store.queue(id);
      if (!current.held || current.revision !== revision)
        throw Error("Queue changed. Check the latest messages.");
      life.review(id, "turn", true);
      store.resumeQueue(id, revision);
      void activate(id, true);
      notify();
    },
    replaceQueue(id, state) {
      life.available(id);
      if (state.items.some((item) => /^\/compact(?:\s|$)/.test(item.text)))
        throw Error("Wait for the turn to finish before compacting context.");
      const result = { ...store.replaceQueue(id, state), canSteer: turns.canSteer(id) };
      notify();
      return result;
    },
    githubRepositories: workspaces.githubRepositories,
    localRepositories: workspaces.localRepositories,
    recover(id, repo, action) {
      if (action === "remove" && workspaces.occupied(id, repo)) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Files still occupy this checkout. Move the directory outside the workspace before removing it, or repair it and retry.",
        });
      }
      store.advance(id, repo, action);
      notify();
      void prepare(id);
    },
    furnish: async (id, repo, branch) => {
      if (life.available(id).preparation) throw Error("Wait for repository preparation");
      try {
        await workspaces.command(id, ["repo", "furnish", repo, ...(branch ? [branch] : [])]);
      } catch (error) {
        if (error instanceof Error && error.constructor === Error && !("code" in error))
          throw error;
        throw Error("Could not furnish repository. Check Git, gh sign-in and repository access.");
      }
    },
    async send(
      text,
      id,
      agent,
      model,
      target,
      taskName,
      draft,
      repositories,
      attachments,
      references,
      mode,
    ) {
      const prior = store.submitted(draft);
      if (prior) return prior;
      if (!id) {
        if (text === "/compact")
          throw Error("Start a provider conversation before compacting context.");
        agent ??= target ? store.taskAgent(resolveTarget(target)) : "fixture";
        const available = await lookup(
          agent,
          agent === "claude" ? (mode ?? "auto") : undefined,
          model,
        );
        if (!available.models.length || (model && !available.models.some((m) => m.id === model)))
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Model unavailable." });
      }
      if (
        id &&
        text === "/compact" &&
        life.available(id).agent === "claude" &&
        !(await turns.commands(id)).names.includes("compact")
      )
        throw Error("Manual compaction is unavailable for this session.");
      return send(
        text,
        id,
        agent,
        model,
        target,
        taskName,
        draft,
        repositories,
        attachments,
        references,
        mode,
      );
    },
  });
  app.use("/api", createExpressMiddleware({ router: api }));
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/events" || !auth.accept(req.headers)) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, () => {});
  });
  app.use(express.static(web));
  app.get(["/thread/:id", "/task/:taskId", "/delivery/:deliveryId"], (_req, res) =>
    res.sendFile("index.html", { root: web }),
  );
  server.listen(port, "127.0.0.1", () => {
    for (const thread of store.list()) {
      if (thread.preparation) void prepare(thread.id);
      else if (!thread.settled) void activate(thread.id, thread.working);
    }
    dispatchQuestions();
    onReady(auth.link);
  });
  return () => {
    closed = true;
    clearInterval(questionTimer);
    clearInterval(idleTimer);
    clearInterval(retentionTimer);
    shutdown.abort();
    staging.close();
    const stopping = turns.close();
    workspaces.close();
    for (const client of sockets.clients) client.terminate();
    server.close(async () => {
      await stopping;
      store.close();
      if (path === ":memory:") rmSync(home, { force: true, recursive: true });
    });
    server.closeAllConnections();
  };
}
