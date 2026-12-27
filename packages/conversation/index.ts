import type { Activity, Entry } from "@spindle/session-events";

type Start = Extract<Activity, { kind: "toolStart" }>;
type End = Extract<Activity, { kind: "toolEnd" }>;
type Call = {
  id: number;
  kind: "call";
  name: string;
  category: Start["category"];
  input?: string;
  target?: string;
  status: End["outcome"] | "running" | "unknown";
  result?: string;
  expired?: boolean;
};
type Thought = { kind: "thought"; id: number; text: string };
type Group = {
  role: "activity";
  id: number;
  items: (Call | Thought)[];
  live: boolean;
  waiting?: string;
};
type Header = {
  role: "header";
  id: number;
  start?: number;
  end?: number;
  active: boolean;
  history: (Call | Thought | { kind: "commentary"; id: number; text: string })[];
  failed: boolean;
};
type TextRow = {
  idle?: boolean;
  compact?: boolean;
  references?: string[];
  questionTurn?: boolean;
  assignment?: string;
  attachments?: Extract<Activity, { kind: "user" }>["attachments"];
  id: number;
  role: "stopped" | "user" | "steer" | "assistant" | "failure" | "compaction";
  text: string;
};
type Sibling = Extract<Activity, { kind: "sibling" }> & { role: "sibling"; id: number };
type Row = TextRow | Header | Group | Sibling;

export function project(entries: Entry[]) {
  const rows: Row[] = [];
  const sideMessages: (Sibling | TextRow)[] = [];
  let compacting = false,
    manual = false;
  let bodyStart = 0;
  let slot = 0;
  let cursor = 0,
    working = false,
    closed = false;
  let header: Header | undefined, group: Group | undefined, openMessage: string | undefined;
  let waiting: string | undefined;
  const calls = new Map<string, Call>(),
    thoughts = new Map<string, Thought>(),
    messages = new Map<string, TextRow>();
  function sequence() {
    if (!group) {
      group = { role: "activity", id: slot || cursor, items: [], live: false };
      rows.push(group);
    }
    openMessage = undefined;
    return group;
  }
  for (const { position, activity: a } of entries) {
    if (position <= cursor) continue;
    if (position !== cursor + 1) throw Error("Missing conversation event");
    cursor = position;
    // Project side messages separately so they never split a stream or fold into tool history.
    if (a.kind === "compacting") {
      compacting = true;
      continue;
    }
    if (a.kind === "compacted") {
      compacting = false;
      sideMessages.push({
        role: "compaction",
        id: position,
        text: a.manual ? "Context compacted" : "Context compacted automatically",
      });
      continue;
    }
    if (a.kind === "usage") continue;
    if (a.kind === "steer") {
      sideMessages.push({ role: "steer", id: position, text: a.text });
      continue;
    }
    if (a.kind === "sibling") {
      sideMessages.push({ ...a, role: "sibling", id: position });
      continue;
    }
    if (closed && a.kind !== "user") continue;
    if (a.kind !== "user" && a.kind !== "startup") waiting = undefined;
    switch (a.kind) {
      case "user":
        compacting = false;
        manual = Boolean(a.compact);
        slot = position;
        working = true;
        closed = false;
        waiting = "waiting";
        group = undefined;
        openMessage = undefined;
        calls.clear();
        thoughts.clear();
        messages.clear();
        rows.push({
          role: "user",
          ...(a.questionTurn ? { questionTurn: true } : {}),
          ...(a.idle ? { idle: true } : {}),
          ...(a.compact ? { compact: true } : {}),
          id: position,
          text: a.assignment ?? a.text,
          ...(a.assignment ? { assignment: a.assignment } : {}),
          ...(a.references ? { references: a.references.map((r) => r.label) } : {}),
          ...(a.attachments ? { attachments: a.attachments } : {}),
        });
        header = {
          role: "header",
          id: position,
          start: a.atMs,
          active: true,
          history: [],
          failed: false,
        };
        if (!manual) rows.push(header);
        bodyStart = rows.length;
        break;
      case "startup":
        if (waiting) waiting = a.step;
        break;
      case "turnReady":
        break;
      case "delta": {
        if (!a.text) break;
        const id = a.messageId ?? "";
        const last = rows.at(-1);
        const existing = a.messageId
          ? messages.get(id)
          : last?.role === "assistant"
            ? last
            : undefined;
        if (existing) existing.text += a.text;
        else {
          const row: TextRow = { role: "assistant", id: position, text: a.text };
          rows.push(row);
          messages.set(id, row);
        }
        if (!existing || existing === last) {
          slot = existing?.id ?? position;
          group = undefined;
          openMessage = id;
        }
        break;
      }
      case "messageEnd":
        if (openMessage === a.messageId) openMessage = undefined;
        break;
      case "summaryDelta": {
        const existing = thoughts.get(a.summaryId);
        if (existing) existing.text += a.text;
        else if (a.text.trim()) {
          const item: Thought = { kind: "thought", id: position, text: a.text };
          thoughts.set(a.summaryId, item);
          sequence().items.push(item);
        }
        break;
      }
      case "tool":
        sequence().items.push({
          kind: "call",
          id: position,
          name: a.name,
          category: "other",
          status: "unknown",
          result: a.result,
          expired: a.expired,
        });
        break;
      case "toolStart":
      case "toolEnd": {
        let call = calls.get(a.callId);
        if (!call) {
          call = { kind: "call", id: position, name: a.name, category: "other", status: "running" };
          calls.set(a.callId, call);
          sequence().items.push(call);
        }
        if (a.kind === "toolStart")
          Object.assign(call, {
            name: a.name,
            category: a.category,
            target: a.target,
            input: a.input,
          });
        else Object.assign(call, { status: a.outcome, result: a.result, expired: a.expired });
        break;
      }
      case "done":
      case "failure":
        working = false;
        closed = true;
        if (header) {
          header.active = false;
          header.end = a.atMs;
          header.failed = a.kind === "failure" && !a.stopped;
          if (!header.failed) {
            // Keep the last assistant message outside the disclosure, including
            // when a tool result arrives after it.
            const body = rows.splice(bodyStart);
            const answer = body.findLast((row) => row.role === "assistant");
            for (const row of body) {
              if (row.role === "activity") {
                for (const item of row.items) header.history.push(item);
              } else if (row.role === "assistant" && row !== answer) {
                header.history.push({ kind: "commentary", id: row.id, text: row.text });
              }
            }
            if (answer) rows.push(answer);
          }
        }
        for (const call of calls.values())
          if (call.status === "running") call.status = "interrupted";
        if (a.kind === "failure")
          rows.push({ role: a.stopped ? "stopped" : "failure", id: position, text: a.text });
        break;
    }
  }
  if (working && compacting)
    sideMessages.push({
      role: "compaction",
      id: cursor + 1,
      text: "Compacting context automatically…",
    });
  if (working && !manual && !compacting && openMessage === undefined) {
    if (group) group.live = true;
    else rows.push({ role: "activity", id: slot, items: [], live: true, waiting });
  }
  if (sideMessages.length) {
    rows.push(...sideMessages);
    rows.sort((a, b) => a.id - b.id);
  }
  return { rows, cursor, working };
}

export const pollSeconds = [-1, 30, 60, 120, 300, 0] as const;
export type PollSeconds = (typeof pollSeconds)[number];
export type PullEvent = {
  excerpt?: string;
  id: string;
  kind: "check" | "comment" | "review";
  label: string;
  state: string;
  url: string;
  at: string;
};
export type TaskPull = {
  expectedTarget?: string;
  mergedAt?: string;
  editHead?: string;
  evidence?: {
    head: string;
    target: string;
    mergeState: string;
    decision: string | null;
    approvals: number;
    requiredReviews: number;
    checks: string[];
  };
  stateObservedAt?: number;
  signals?: PullEvent[];
  checkedAt?: number;
  repo: string;
  number: number;
  title: string;
  branch: string;
  head: string;
  target: string;
  state: "Open" | "Closed" | "Queued" | "Merged";
  parent?: number;
  node: string;
};
