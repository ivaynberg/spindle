import { type Board, type Decision, decision, policies } from "@spindle/assignments";
import { pollSeconds, type TaskPull } from "@spindle/conversation";
import {
  type Decision as DeliveryDecision,
  decision as deliveryDecision,
  type Eligibility,
  type Plan,
} from "@spindle/delivery";
import { lines } from "@spindle/diff-lines";
import {
  type Agent,
  agent,
  type ClaudeMode,
  type ConflictNotice,
  claudeMode,
  type DecisionList,
  type Entry,
} from "@spindle/session-events";
import { initTRPC } from "@trpc/server";
import { z } from "zod";

export type { ClaudeMode };

const t = initTRPC.create();
const id = z.uuid();
const pinTarget = z.object({ kind: z.enum(["task", "thread"]), id });
const pinEdit = z.union([
  pinTarget.extend({ action: z.enum(["pin", "unpin"]) }),
  pinTarget.extend({ action: z.enum(["up", "down"]), neighbor: pinTarget }),
]);
export type PinTarget = z.infer<typeof pinTarget>;
export type PinEdit = z.infer<typeof pinEdit>;
const experimental = z.strictObject({
  decisionInbox: z.boolean(),
  conflictPrediction: z.boolean(),
  coordination: z.boolean(),
  revision: z.int().nonnegative(),
});
export type Experimental = z.infer<typeof experimental>;
const polling = z.object({
  seconds: z.literal(pollSeconds),
  revision: z.int().nonnegative(),
});
export type Polling = z.infer<typeof polling>;
const days = z.int().positive();
const retention = z.object({ days, revision: z.int().nonnegative() });
const archivePolicy = retention.extend({ days: days.nullable() });
type ArchivePolicy = z.infer<typeof archivePolicy>;
type Retention = z.infer<typeof retention>;
const limits = z.object({
  policy: z.enum(policies),
  minutes: z.int().positive(),
  revision: z.int().nonnegative(),
  codex: z.int().positive(),
  claude: z.int().positive(),
  fixture: z.int().positive(),
});
export type Limits = z.infer<typeof limits>;
const resolution = z.object({
  id,
  ticket: z.int().positive(),
  result: z.enum(["check", "complete", "retry"]),
});
const queueState = z.object({
  canSteer: z.boolean().optional(),
  held: z.boolean(),
  paused: z.boolean().default(false),
  owner: z.int().nonnegative(),
  revision: z.int().nonnegative(),
  items: z.array(
    z.object({
      id,
      text: z.string().trim().min(1).max(32000),
      added: z.int().optional(),
      steering: z.boolean().optional(),
    }),
  ),
});
export type QueueState = z.infer<typeof queueState>;
const target = z.object({ id, title: z.string(), settled: z.boolean() });
export type TaskTarget = z.infer<typeof target>;
export type DeliveryPlan = Plan & { eligibility?: Record<string, Eligibility> };
export type Thread = {
  planVersion?: number;
  planStatus?: string;
  archived?: boolean;
  archiveAt?: number;
  taskComplete?: boolean;
  delivery?: { gates: string[]; open: number; queued: number; closed: number; pending: number };
  activityAt: number;
  wake: number;
  settled: boolean;
  task: string;
  taskTitle: string;
  taskBadge?: string;
  repos: { repo: string; branch: string; base: string; restore?: string }[];
  id: string;
  title: string;
  working: boolean;
  workingSince?: number;
  waitingOn?: string;
  questionAlert?: string;
  execution?: {
    stopping?: boolean;
    state: string;
    ticket: number;
    canCheck: boolean;
    approval?: string;
  };
  preparation?: {
    remaining: string[];
    failed: boolean;
    github?: string[];
    failure?: "access" | "download";
  };
  agent: Agent;
  model: string;
  mode?: ClaudeMode;
};
const op = z.enum([
  "archive",
  "rename",
  "task",
  "full",
  "commits",
  "clean",
  "settle",
  "reopen",
  "snooze",
  "rebase",
  "editor",
]);
const comparison = z.enum(["unpushed", "all", "uncommitted", "turn"]);
export type Comparison = z.infer<typeof comparison>;
export type Operation = z.infer<typeof op>;
const comment = z.object({
  repo: z.string(),
  path: z.string(),
  line: z.number().int().positive(),
  text: z.string().trim().min(1).max(4000),
  side: z.enum(["old", "new"]),
});
export type Comment = z.infer<typeof comment>;
const modelId = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}(?:\[1m\])?$/);
export const catalog = z.object({
  models: z.array(z.object({ id: modelId, label: z.string().min(1) })),
  defaultModel: z.string().optional(),
});
const repository = z.string().trim().min(3).max(201).toLowerCase();
const targetRepo = z.object({ id, repo: repository });
export type PushReview = {
  repo: string;
  branch: string;
  head: string;
  base: string;
  target: string;
  remote: string;
  revision: string;
  files: { repo: string; path: string; patch: string }[];
  status: "ready" | "current" | "stale" | "diverged" | "unknown" | "reconciled" | "rejected";
  token: string;
};
const pullKey = targetRepo.extend({ number: z.int().positive() });
const createPull = targetRepo
  .extend({
    token: z.uuid().optional(),
    revision: z.string().length(64),
    parent: z.int().positive().optional(),
    title: z.string().trim().min(1).max(256),
    body: z.string().trim().min(1).max(50000),
    confirmed: z.literal(true),
  })
  .strict();
export type PullInput = z.infer<typeof createPull>;
export type PullKey = z.infer<typeof pullKey>;
const recovery = z
  .object({
    id,
    node: z.string().min(1),
    version: z.int().positive(),
    decision: z.discriminatedUnion("action", [
      z.object({ action: z.literal("reopen"), confirmed: z.literal(true) }),
      z.object({ action: z.literal("preview"), replacement: z.string().min(1).optional() }),
      z.object({
        action: z.literal("approve"),
        replacement: z.string().min(1).optional(),
        revision: z.int().positive(),
      }),
    ]),
  })
  .strict();
export type Recovery = z.infer<typeof recovery>;
const mergeInput = pullKey
  .extend({
    node: z.string().min(1),
    head: z.string().regex(/^[0-9a-f]{40}$/),
    target: z.string().min(1),
    revision: z.int().nonnegative(),
    previous: z.int().nonnegative(),
    confirmed: z.literal(true),
  })
  .strict();
export type MergeInput = z.infer<typeof mergeInput>;
export type PullHistory = {
  attempts?: Record<
    string,
    { id: number; head: string; target: string; started: number; outcome: string; blocked: boolean }
  >;

  plan?: Pick<
    Plan,
    "resolutions" | "version" | "status" | "revision" | "savedOrder" | "automatic" | "approved"
  >;
  eligibility?: Record<string, Eligibility>;
  stale?: boolean;
  items: TaskPull[];
  pending: { repo: string; branch: string }[];
};
const reference = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pull"), repo: repository, number: z.int().positive() }),
  z.object({ kind: z.literal("file"), repo: repository, path: z.string().min(1).max(4096) }),
  z.object({ kind: z.literal("document"), name: z.string().min(1).max(128) }),
  z.object({ kind: z.literal("thread"), id }),
]);
export type Reference = z.infer<typeof reference>;
export type Suggestion = { reference: Reference; label: string };
export type HistoryHit = {
  archived?: boolean;
  thread: string;
  taskTitle: string;
  taskBadge?: string;
  title: string;
  settled: boolean;
  sender: string;
  position: number;
  atMs: number;
  before: string;
  match: string;
  after: string;
};
export function router(service: {
  delivery(task: string): DeliveryPlan | undefined;
  deliveryAct(d: DeliveryDecision): void;
  historySearch(query: string, offset: number): HistoryHit[];
  assignments(id: string): Board;
  decide(id: string, change: Decision): void;
  pulls: {
    merge(input: MergeInput): Promise<void>;
    recoverClosed(input: Recovery): Promise<{ revision: number; order: string } | null>;
    history(id: string): PullHistory;
    refresh(id: string): Promise<void>;
    lookup(key: PullKey, node?: string): Promise<TaskPull>;
    create(input: PullInput): Promise<void>;
    draft(id: string, repo: string, revision: string): Promise<{ title: string; body: string }>;
  };
  references(id: string, query: string): Promise<Suggestion[]>;
  commands(
    id: string,
    retry?: boolean,
  ): Promise<{ names: string[]; loading: boolean; failed: boolean }>;
  publication(
    request: { id: string; repo: string; pull?: boolean },
    token?: string,
  ): Promise<PushReview>;
  installedAgents(): { codex: boolean; claude: boolean };
  models(agent: Agent): Promise<z.infer<typeof catalog>>;
  resolveExecution(input: z.infer<typeof resolution>): void;
  updateLimits(input: Limits): Limits;
  previewRetention(days: number): number;
  updatePolling(input: Polling): Polling;
  acknowledgeNotice(token: string): void;
  updateArchive(input: ArchivePolicy): ArchivePolicy;
  takeNotice(): {
    kind: "check" | "comment";
    identity: string;
    token: string;
    task: string;
    repo: string;
    number: number;
    label: string;
  } | null;
  updateRetention(input: Retention & { affected?: number }): Retention;
  updateEnvironment(input: { text: string; revision: number; confirmAll: boolean }): {
    patterns: string[];
    revision: number;
  };
  updateExperimental(input: Experimental): Experimental;
  updateIdle(input: { enabled: boolean; revision: number }): { enabled: boolean; revision: number };
  settings(): {
    experimental: Experimental;
    idle: { enabled: boolean; revision: number };
    environment: { patterns: string[]; revision: number };
    polling: Polling;
    archive: ArchivePolicy;
    retention: Retention;
    limits: Limits;
    home: string;
    port: number;
    orgs: string[];
    revision: string;
  };
  updateTrust(revision: string, orgs: string[]): { orgs: string[]; revision: string };
  deletionScope(task: string): { documents: number; attachments: number; results: number };
  cleanupPending(): boolean;
  retryDeletion(): boolean;
  deleteTask(task: string, threads: string[]): Promise<boolean>;
  action(id: string, op: Operation, value?: string, discard?: boolean): Promise<string | undefined>;
  preview(id: string): { losses: string[]; revision: string };
  newer(id: string): string[];
  review(
    id: string,
    mode: Comparison,
  ): Promise<{
    revision: string;
    files: { repo: string; path: string; patch: string }[];
    comparisons: (Pick<PushReview, "repo" | "branch" | "head" | "base" | "target" | "remote"> & {
      stale: boolean;
    })[];
  }>;

  githubRepositories(): Promise<string[]>;
  localRepositories(): string[];
  recover(id: string, repo: string, action: "retry" | "remove"): void;
  furnish(id: string, repo: string, branch?: string): Promise<void>;
  conflicts(task: string): Promise<{
    noticeFailure?: boolean;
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
  }>;
  listDecisions(thread?: string): DecisionList & { notices: ConflictNotice[] };
  chooseOwner(input: { id: string; owner: string }): void;
  answerDecision(input: { id: string; answer: string }): void;
  listPins(): PinTarget[];
  editPin(input: PinEdit): PinTarget[];
  list(): Thread[];
  queue(id: string): QueueState;
  steer(id: string, owner: number, revision: number, item: string): Promise<boolean>;
  changeMode(id: string, mode: ClaudeMode, previous: ClaudeMode): Promise<void>;
  stopTurn(id: string, ticket: number): boolean;
  resumeQueue(id: string, revision: number): void;
  replaceQueue(id: string, state: QueueState): QueueState;
  history(id: string, after: number): Entry[];
  send(
    text: string,
    id?: string,
    agent?: Agent,
    model?: string,
    task?: TaskTarget,
    taskName?: string,
    draft?: string,
    repositories?: (string | { github: string })[],
    attachments?: string[],
    references?: Reference[],
    mode?: ClaudeMode,
  ): Promise<string>;
}) {
  return t.router({
    assignments: t.procedure.input(id).query(({ input }) => service.assignments(input)),
    decide: t.procedure
      .input(z.object({ id, change: decision }))
      .mutation(({ input }) => service.decide(input.id, input.change)),
    delivery: t.procedure.input(id).query(({ input }) => service.delivery(input) ?? null),
    deliveryAct: t.procedure
      .input(deliveryDecision)
      .mutation(({ input }) => service.deliveryAct(input)),
    pulls: t.procedure.input(id).query(({ input }) => service.pulls.history(input)),
    recoverClosed: t.procedure
      .input(recovery)
      .mutation(({ input }) => service.pulls.recoverClosed(input)),
    mergePull: t.procedure.input(mergeInput).mutation(({ input }) => service.pulls.merge(input)),
    refreshPulls: t.procedure.input(id).mutation(({ input }) => service.pulls.refresh(input)),
    findPull: t.procedure.input(pullKey).query(({ input }) => service.pulls.lookup(input)),
    linkPull: t.procedure
      .input(pullKey.extend({ node: z.string().min(1) }))
      .mutation(({ input }) => service.pulls.lookup(input, input.node)),
    createPull: t.procedure.input(createPull).mutation(({ input }) => service.pulls.create(input)),
    draftPull: t.procedure
      .input(targetRepo.extend({ revision: z.string() }))
      .mutation(({ input: i }) => service.pulls.draft(i.id, i.repo, i.revision)),
    references: t.procedure
      .input(z.object({ id, query: z.string().max(256) }))
      .query(({ input }) => service.references(input.id, input.query)),
    commands: t.procedure.input(id).query(({ input }) => service.commands(input)),
    retryCommands: t.procedure.input(id).mutation(({ input }) => service.commands(input, true)),
    installedAgents: t.procedure.query(() => service.installedAgents()),
    models: t.procedure.input(agent).query(({ input }) => service.models(input)),
    resolveExecution: t.procedure
      .input(resolution)
      .mutation(({ input }) => service.resolveExecution(input)),
    updateLimits: t.procedure.input(limits).mutation(({ input }) => service.updateLimits(input)),
    previewRetention: t.procedure.input(days).query(({ input }) => service.previewRetention(input)),
    acknowledgeNotice: t.procedure
      .input(id)
      .mutation(({ input }) => service.acknowledgeNotice(input)),
    takeNotice: t.procedure.mutation(() => service.takeNotice()),
    updatePolling: t.procedure.input(polling).mutation(({ input }) => service.updatePolling(input)),
    updateArchive: t.procedure
      .input(archivePolicy)
      .mutation(({ input }) => service.updateArchive(input)),
    updateRetention: t.procedure
      .input(retention.extend({ affected: z.int().nonnegative().optional() }))
      .mutation(({ input }) => service.updateRetention(input)),
    updateEnvironment: t.procedure
      .input(
        z.object({
          text: z.string().max(4096),
          revision: z.int().nonnegative(),
          confirmAll: z.boolean(),
        }),
      )
      .mutation(({ input }) => service.updateEnvironment(input)),
    updateExperimental: t.procedure
      .input(experimental)
      .mutation(({ input }) => service.updateExperimental(input)),
    updateIdle: t.procedure
      .input(z.object({ enabled: z.boolean(), revision: z.int().nonnegative() }))
      .mutation(({ input }) => service.updateIdle(input)),
    settings: t.procedure.query(() => service.settings()),
    updateTrust: t.procedure
      .input(z.object({ revision: id, orgs: z.array(z.string().max(100)) }))
      .mutation(({ input }) => service.updateTrust(input.revision, input.orgs)),
    deletionScope: t.procedure.input(id).query(({ input }) => service.deletionScope(input)),
    cleanupPending: t.procedure.query(() => service.cleanupPending()),
    retryDeletion: t.procedure.mutation(() => service.retryDeletion()),
    deleteTask: t.procedure
      .input(z.object({ task: id, threads: z.array(id).min(1), confirmed: z.literal(true) }))
      .mutation(({ input }) => service.deleteTask(input.task, input.threads)),
    action: t.procedure
      .input(
        z.object({
          id,
          op,
          value: z.string().max(160).optional(),
          discard: z.boolean().optional(),
        }),
      )
      .mutation(({ input: i }) => service.action(i.id, i.op, i.value, i.discard)),
    preview: t.procedure.input(id).query(({ input }) => service.preview(input)),
    newer: t.procedure.input(id).query(({ input }) => service.newer(input)),
    review: t.procedure
      .input(z.object({ id, comparison }))
      .query(({ input }) => service.review(input.id, input.comparison)),
    publication: t.procedure
      .input(targetRepo.extend({ pull: z.boolean().optional() }))
      .query(({ input }) => service.publication(input)),
    push: t.procedure
      .input(targetRepo.extend({ token: z.uuid(), confirmed: z.literal(true) }).strict())
      .mutation(({ input }) => service.publication(input, input.token)),
    comments: t.procedure
      .input(
        z.object({
          id,
          comparison,
          publication: repository.optional(),
          pull: z.boolean().optional(),
          revision: z.string(),
          comments: z.array(comment).min(1).max(50),
        }),
      )
      .mutation(async ({ input: i }) => {
        const current = i.publication
          ? await service.publication({ id: i.id, repo: i.publication, pull: i.pull })
          : await service.review(i.id, i.comparison);
        const stale = "Review changed. Refresh and recheck line comments.";
        if ("comparisons" in current && current.comparisons.some((c) => c.stale))
          throw Error("Stale GitHub data. Reconnect and refresh.");
        if (i.revision !== current.revision || ("status" in current && current.status === "stale"))
          throw Error(stale);
        const notes = i.comments.map((c) => {
          const file = current.files.find((f) => f.repo === c.repo && f.path === c.path);
          const line =
            file && lines(file.patch).find((row) => row[c.side]?.line === c.line)?.[c.side];
          if (!line) throw Error(stale);
          return `${c.repo} / ${c.path} (${c.side} line ${c.line}) ${c.text}\n> ${line.text}`;
        });
        return service.send(
          `Review ${i.comparison} at ${"head" in current ? current.head : i.revision}\n${notes.join("\n")}`,
          i.id,
        );
      }),
    githubRepositories: t.procedure.query(() => service.githubRepositories()),
    localRepositories: t.procedure.query(() => service.localRepositories()),
    recover: t.procedure
      .input(z.object({ id, repo: z.string().max(201), action: z.enum(["retry", "remove"]) }))
      .mutation(({ input }) => service.recover(input.id, input.repo, input.action)),
    furnish: t.procedure
      .input(
        z.object({ id, repo: z.string().trim().min(1).max(201), branch: z.string().optional() }),
      )
      .mutation(({ input }) => service.furnish(input.id, input.repo, input.branch)),
    chooseOwner: t.procedure
      .input(z.strictObject({ id, owner: id }))
      .mutation(({ input }) => service.chooseOwner(input)),
    conflicts: t.procedure.input(id).mutation(({ input }) => service.conflicts(input)),
    listDecisions: t.procedure
      .input(id.optional())
      .query(({ input }) => service.listDecisions(input)),
    answerDecision: t.procedure
      .input(z.strictObject({ id, answer: z.string().trim().min(1).max(4000) }))
      .mutation(({ input }) => service.answerDecision(input)),
    listPins: t.procedure.query(() => service.listPins()),
    editPin: t.procedure.input(pinEdit).mutation(({ input }) => service.editPin(input)),
    list: t.procedure.query(() => service.list()),
    queue: t.procedure.input(id).query(({ input }) => service.queue(input)),
    steer: t.procedure
      .input(z.object({ id, owner: z.int().positive(), revision: z.int().nonnegative(), item: id }))
      .mutation(({ input }) => service.steer(input.id, input.owner, input.revision, input.item)),
    changeMode: t.procedure
      .input(z.object({ id, mode: claudeMode, previous: claudeMode }))
      .mutation(({ input }) => service.changeMode(input.id, input.mode, input.previous)),
    stopTurn: t.procedure
      .input(resolution.pick({ id: true, ticket: true }))
      .mutation(({ input }) => service.stopTurn(input.id, input.ticket)),
    resumeQueue: t.procedure
      .input(z.object({ id, revision: z.int().nonnegative() }))
      .mutation(({ input }) => service.resumeQueue(input.id, input.revision)),
    replaceQueue: t.procedure
      .input(z.object({ id, state: queueState }))
      .mutation(({ input }) => service.replaceQueue(input.id, input.state)),
    historySearch: t.procedure
      .input(
        z.object({
          query: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .refine((q) => !q.includes("\0")),
          offset: z.int().nonnegative(),
        }),
      )
      .query(({ input }) => service.historySearch(input.query, input.offset)),
    history: t.procedure
      .input(z.object({ id, after: z.number().int().nonnegative() }))
      .query(({ input }) => service.history(input.id, input.after)),
    send: t.procedure
      .input(
        z
          .object({
            id: id.optional(),
            task: target.optional(),
            draft: id.optional(),
            references: z.array(reference).min(1).max(8).optional(),
            attachments: z
              .array(id)
              .max(8)
              .refine((ids) => new Set(ids).size === ids.length)
              .optional(),
            repositories: z
              .array(z.union([repository, z.object({ github: repository }).strict()]))
              .optional(),
            taskName: z.string().trim().max(120).optional(),
            agent: agent.optional(),
            model: modelId.optional(),
            mode: claudeMode.optional(),
            text: z.string().trim().min(1).max(32000),
          })
          .strict()
          .refine(
            (v) =>
              (!v.mode || (!v.id && v.agent === "claude")) &&
              !(v.id && (v.task || v.taskName || v.draft || v.repositories)) &&
              (!v.references || !!v.id) &&
              !(v.task && v.taskName),
          ),
      )
      .mutation(({ input }) =>
        service.send(
          input.text,
          input.id,
          input.agent,
          input.model,
          input.task,
          input.taskName,
          input.draft,
          input.repositories,
          input.attachments,
          input.references,
          input.mode,
        ),
      ),
  });
}
export type Router = ReturnType<typeof router>;
