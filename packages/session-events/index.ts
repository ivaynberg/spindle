import { z } from "zod";
export const claudeMode = z.enum(["auto", "manual", "acceptEdits", "plan", "dontAsk"]);
export type ClaudeMode = z.infer<typeof claudeMode>;
export const agent = z.enum(["fixture", "codex", "claude"]);
export type Agent = z.infer<typeof agent>;
export const decisionQuestion = z
  .strictObject({
    key: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    question: z.string().trim().min(1).max(500),
    context: z.string().trim().max(2000).default(""),
    options: z.array(z.string().trim().min(1).max(200)).max(5).default([]),
    recommended: z.int().nonnegative().optional(),
  })
  .refine(
    (q) =>
      new Set(q.options).size === q.options.length &&
      (q.recommended === undefined || q.recommended < q.options.length),
  );
export type UserDecision = z.infer<typeof decisionQuestion> & {
  id: string;
  thread: string;
  created: number;
  answer: string | null;
};
export type Overlap = {
  repo: string;
  path: string;
  line: number;
  base: string;
  first: string;
  second: string;
};
export type ConflictNotice = Overlap & {
  id: string;
  task: string;
  state: "waiting" | "disputed" | "agreed" | "chosen" | "resolved";
  owner: string | null;
  human: boolean;
};
export type DecisionList = {
  enabled: boolean;
  questions: UserDecision[];
  requests: { id: string; thread: string; label: string; answer: string | null }[];
};
const atMs = z.number().int().nonnegative().optional();
const id = z.string().min(1);
const resolvedReference = z.object({ label: id, detail: id, thread: z.uuid().optional() });
export type ResolvedReference = z.infer<typeof resolvedReference>;
export const activity = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("sibling"),
    messageId: z.uuid(),
    questionId: z.uuid().optional(),
    label: z.enum(["Question", "Reply", "Late reply"]).optional(),
    outgoing: z.boolean().optional(),
    sender: id,
    senderTitle: id,
    recipient: id,
    text: z.string().min(1).max(1000),
    atMs: z.number().int(),
  }),
  z.object({
    kind: z.literal("user"),
    questionTurn: z.boolean().optional(),
    assignment: z.string().optional(),
    idle: z.literal(true).optional(),
    compact: z.literal(true).optional(),
    references: z.array(resolvedReference).max(8).optional(),
    attachments: z
      .array(
        z.object({ id: z.uuid(), name: z.string().max(255), size: z.number().int().positive() }),
      )
      .max(8)
      .optional(),
    atMs,
    text: z.string().trim().min(1).max(32000),
  }),
  z.object({ kind: z.literal("steer"), text: z.string().trim().min(1).max(32000), atMs }),
  z.object({ kind: z.literal("delta"), messageId: id.optional(), text: z.string() }),
  z.object({ kind: z.literal("startup"), step: z.enum(["connecting", "resuming", "starting"]) }),
  z.object({
    kind: z.literal("usage"),
    used: z.int().nonnegative().optional(),
    limit: z.int().positive().optional(),
  }),
  z.object({ kind: z.literal("compacting") }),
  z.object({ kind: z.literal("compacted"), manual: z.boolean() }),
  z.object({ kind: z.literal("turnReady") }),
  z.object({ kind: z.literal("messageEnd"), messageId: id }),
  z.object({ kind: z.literal("summaryDelta"), summaryId: id, text: z.string() }),
  z.object({
    kind: z.literal("toolStart"),
    callId: id,
    name: id,
    category: z.enum(["command", "read", "search", "edit", "other"]),
    target: z.string().optional(),
    input: z.string().optional(),
  }),
  z.object({
    kind: z.literal("toolEnd"),
    atMs,
    callId: id,
    name: id,
    outcome: z.enum(["succeeded", "failed", "declined", "interrupted"]),
    result: z.string().optional(),
    expired: z.boolean().optional(),
  }),
  z
    .object({
      kind: z.literal("tool"),
      atMs,
      name: z.string(),
      result: z.string().optional(),
      expired: z.boolean().optional(),
    })
    .refine((a) => (a.expired ? a.result === undefined : a.result !== undefined)),
  z.object({ kind: z.literal("failure"), stopped: z.boolean().optional(), atMs, text: z.string() }),
  z.object({ kind: z.literal("done"), atMs, summary: z.string() }),
]);
export type Activity = z.infer<typeof activity>;
export type Entry = { position: number; activity: Activity };
