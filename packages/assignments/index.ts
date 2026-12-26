import { z } from "zod";

const title = z.string().trim().min(1).max(128);
const text = z.string().trim().min(1).max(3000);
const id = z.uuid();
const version = z.int().positive();
export const policies = ["Ask me first", "Never", "Automatically"] as const;
const policy = z.enum(policies);
export type Policy = z.infer<typeof policy>;
export const visibility = ["Private", "Descendants", "Workspace"] as const;
export const permissions = [
  "Inherited",
  "Not shared",
  "Snapshot",
  "Read-only",
  "Read and write",
] as const;
const permission = z.enum(permissions);
export type Permission = z.infer<typeof permission>;
const destination = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("current") }),
  z.object({ kind: z.literal("new"), title }),
  z.object({ kind: z.literal("existing"), task: id, title }),
]);
export type Destination = z.infer<typeof destination>;
export const proposal = z.strictObject({
  key: title,
  plan: title,
  version,
  jobs: z
    .array(
      z.strictObject({
        title,
        brief: text,
        newTask: title.optional(),
        suggestedTask: title.optional(),
      }),
    )
    .min(1)
    .max(16)
    .refine(
      (jobs) => new Set(jobs.map((j) => j.title)).size === jobs.length,
      "Use distinct assignment titles.",
    ),
  suggestions: z
    .array(z.strictObject({ name: title, reason: text, mode: permission }))
    .max(20)
    .optional(),
});
export type Proposal = z.infer<typeof proposal>;
export function disposition(p: Policy, b: Proposal) {
  if (p === "Never") return "denied";
  if (p === "Automatically" && !b.jobs.some((j) => j.newTask || j.suggestedTask)) return "launch";
  return "review";
}
const grant = z.object({ name: title, version, mode: permission });
export const decision = z.discriminatedUnion("op", [
  z.object({ op: z.literal("policy"), policy }),
  z.object({ op: z.literal("deny"), batch: id }),
  z.object({
    op: z.literal("approve"),
    batch: id,
    always: z.boolean(),
    routes: z.array(z.object({ destination, grants: z.array(grant).max(100) })).max(16),
    notify: z.enum(["all", "each", "inbox"]),
  }),
  z.object({
    op: z.literal("review"),
    worker: id,
    revision: version,
    action: z.enum(["accept", "revise", "resolve"]),
    note: text.optional(),
  }),
  z.object({ op: z.literal("visibility"), name: title, value: z.enum(visibility) }),
  z.object({
    op: z.literal("answer"),
    request: id,
    version,
    action: z.enum(["copy", "live", "deny"]),
    note: text.optional(),
  }),
  z.object({
    op: z.literal("access"),
    worker: id,
    name: title,
    version,
    mode: permission,
    wholeTask: z.boolean(),
  }),
  z.object({ op: z.literal("read"), batch: id }),
]);
export type Decision = z.infer<typeof decision>;
export type Job = {
  worker: string;
  title: string;
  task: string;
  taskTitle: string;
  brief: string;
  state: string;
  revision: number;
  report: string;
  working: boolean;
  queued: boolean;
  unread: boolean;
};
export type Batch = { id: string; proposal: Proposal; status: string; jobs: Job[]; notify: string };
export type Board = {
  activity: { worker: string; phase: string; body: string; revision: number }[];
  policy: Policy;
  batches: Batch[];
  origin?: {
    thread: string;
    title: string;
    task: string;
    taskTitle: string;
    plan: string;
    version: number;
    job: Job;
  };
  documents: { name: string; version: number; visibility: (typeof visibility)[number] }[];
  requests: {
    id: string;
    thread: string;
    title: string;
    source: string;
    task: string;
    name: string;
    reason: string;
    version: number;
    status: string;
    body?: string;
  }[];
  shared: { source: string; title: string; name: string; version: number; access: string }[];
  grants: {
    name: string;
    worker: string;
    recipient: string;
    wholeTask: boolean;
    mode: Permission;
  }[];
};
