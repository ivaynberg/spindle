import type { Thread } from "@spindle/api-contracts";
import {
  type Board,
  type Decision,
  type Job,
  type Permission,
  type Policy,
  permissions,
  policies,
  visibility,
} from "@spindle/assignments";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { AssignmentReview } from "./assignment-review";
import { api, queryClient } from "./client";
import "./assignments.css";

function useBoard(id: string) {
  const board = useQuery({
    queryKey: ["assignments", id],
    queryFn: () => api.assignments.query(id),
  });
  const mutation = useMutation({
    mutationFn: (change: Decision) => api.decide.mutate({ id, change }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["assignments", id] }),
  });
  return {
    data: board.data,
    send: mutation.mutate,
    pending: mutation.isPending,
    saveFailed: mutation.isError,
    error: mutation.error || board.error,
  };
}
type Send = (change: Decision) => void;
export function AssignmentPolicy({ id, online }: { id: string; online: boolean }) {
  const { data, send, pending, error, saveFailed } = useBoard(id);
  return (
    <fieldset className="assignment-policy" tabIndex={-1} aria-label="Task permission">
      <label htmlFor="sibling-policy">Sibling threads</label>
      <select
        id="sibling-policy"
        aria-describedby="sibling-scope"
        disabled={!online || pending || !data}
        value={data?.policy ?? ""}
        onChange={(e) => send({ op: "policy", policy: e.target.value as Policy })}
      >
        {!data && <option value="">{error ? "Unavailable" : "Loading…"}</option>}
        {policies.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <small id="sibling-scope">Applies to all threads in this task.</small>
      {error && (
        <span role="alert">
          {saveFailed ? "Couldn’t save. Choose the option again." : error.message}
        </span>
      )}
    </fieldset>
  );
}
function AssignmentRequest({
  request: r,
  send,
}: {
  request: Board["requests"][number];
  send: Send;
}) {
  const [reviewed, review] = useState(r.version);
  const [live, set] = useState(false);
  const [note, type] = useState("");
  function answer(action: "copy" | "live" | "deny") {
    send({
      op: "answer",
      request: r.id,
      version: r.version,
      action,
      note: action === "deny" ? note.trim() || undefined : undefined,
    });
  }
  return (
    <div className="assignment-card">
      <div className="assignment-head">
        <strong>Document access request</strong>
        <small>{r.status}</small>
      </div>
      <div>
        <strong>
          {r.name} · v{r.version}
        </strong>
        <p>{r.source} · Read only</p>
        <strong>
          {r.title} · {r.task}
        </strong>
        <p>{r.reason}</p>
        {r.status === "Pending" && (
          <>
            <details>
              <summary>Review source document</summary>
              <pre>{r.body}</pre>
            </details>
            {reviewed !== r.version ? (
              <div role="alert">
                The document changed.{" "}
                <Button
                  variant="outline"
                  onClick={() => {
                    review(r.version);
                    set(false);
                  }}
                >
                  Review v{r.version}
                </Button>
              </div>
            ) : (
              <>
                <fieldset>
                  <legend>Who can read this document?</legend>
                  <label>
                    <input type="radio" name={r.id} checked={!live} onChange={() => set(false)} />
                    Only this assignment · Copy v{r.version}
                  </label>
                  <label>
                    <input type="radio" name={r.id} checked={live} onChange={() => set(true)} />
                    Everyone in {r.task} · Live until revoked
                  </label>
                </fieldset>
                <label>
                  Instructions if denied (optional)
                  <input value={note} maxLength={1000} onChange={(e) => type(e.target.value)} />
                </label>
                <div className="assignment-actions">
                  <Button variant="outline" onClick={() => answer("deny")}>
                    Deny
                  </Button>
                  <Button onClick={() => answer(live ? "live" : "copy")}>
                    {live ? "Allow live access" : `Share v${r.version} once`}
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
function JobRow({ job: j, send, activity }: { job: Job; send: Send; activity: Board["activity"] }) {
  const [note, type] = useState("");
  const done = j.state === "Reported complete",
    blocked = j.state === "Blocked";
  function review(action: "accept" | "revise" | "resolve") {
    send({
      op: "review",
      worker: j.worker,
      revision: j.revision,
      action,
      note: note.trim() || undefined,
    });
  }
  return (
    <div>
      <div className="assignment-head">
        <Link to="/thread/$id" params={{ id: j.worker }}>
          {j.title} ↗
        </Link>
        <small>
          {j.unread ? "New · " : ""}
          {j.queued ? "Queued" : j.working && j.state === "Assigned" ? "Running" : j.state}
        </small>
      </div>
      <p>{j.taskTitle}</p>
      <details>
        <summary>Assignment</summary>
        <p>{j.brief}</p>
        {activity
          .filter((r) => r.worker === j.worker)
          .map((r) => (
            <p key={r.revision}>
              <strong>{r.phase}</strong> {r.body}
            </p>
          ))}
      </details>
      {j.report && <p>{j.report}</p>}
      {(done || blocked) && (
        <>
          <input
            aria-label={`Instructions for ${j.title}`}
            placeholder="Instructions for further work"
            maxLength={2000}
            value={note}
            onChange={(e) => type(e.target.value)}
          />
          <div className="assignment-actions">
            <Button
              variant="outline"
              disabled={!note.trim()}
              onClick={() => review(blocked ? "resolve" : "revise")}
            >
              {blocked ? "Send instructions" : "Request changes"}
            </Button>
            {done && <Button onClick={() => review("accept")}>Accept result</Button>}
          </div>
        </>
      )}
    </div>
  );
}
export function Assignments({ thread, online }: { thread: Thread; online: boolean }) {
  const { data, send, pending, error } = useBoard(thread.id);
  const { data: threads } = useQuery({ queryKey: ["threads"], queryFn: () => api.list.query() });
  if (!data || !threads) return null;
  const a = data.origin;
  return (
    <fieldset disabled={!online || pending} className="min-w-0">
      {!online && (data.batches.length > 0 || data.requests.length > 0) && (
        <p role="status">Assignment decisions paused. Reconnect to continue.</p>
      )}
      {a && (
        <div className="assignment-card">
          <div>
            Assigned by{" "}
            <Link to="/thread/$id" params={{ id: a.thread }}>
              {a.title} ↗
            </Link>
            <p>
              {a.plan} · v{a.version} · {a.job.state}
            </p>
            {a.job.report && <p>{a.job.report}</p>}
          </div>
        </div>
      )}
      {data.requests.map((r) => (
        <AssignmentRequest key={r.id} request={r} send={send} />
      ))}
      {data.batches.map((b) =>
        b.status === "Review" ? (
          <AssignmentReview
            key={b.id}
            batch={b}
            task={thread.task}
            board={data}
            threads={threads}
            send={send}
          />
        ) : (
          <div key={b.id} className="assignment-card">
            <div className="assignment-head">
              <strong>
                {b.proposal.plan} · v{b.proposal.version}
              </strong>
              <small>
                {b.status === "Approved"
                  ? b.jobs.filter((j) => j.state === "Accepted").length +
                    " of " +
                    b.proposal.jobs.length +
                    " accepted"
                  : b.status}
              </small>
            </div>
            {b.jobs.map((j) => (
              <JobRow key={j.worker} job={j} send={send} activity={data.activity} />
            ))}
            {b.jobs.some((j) => j.unread) && (
              <div>
                <Button variant="outline" onClick={() => send({ op: "read", batch: b.id })}>
                  Mark updates read
                </Button>
              </div>
            )}
          </div>
        ),
      )}
      {error && <p role="alert">{error.message}</p>}
    </fieldset>
  );
}
export function AssignmentInspector({ id, online }: { id: string; online: boolean }) {
  const { data, send, pending, error } = useBoard(id);
  if (!data) return null;
  const a = data.origin;
  const jobs = data.batches.flatMap((b) => b.jobs);
  return (
    <fieldset className="assignment-panel" disabled={!online || pending}>
      {a && (
        <>
          <strong>Assigned by</strong>
          <Link to="/thread/$id" params={{ id: a.thread }}>
            {a.title} ↗
          </Link>
          <small>
            {a.taskTitle} · {a.plan} v{a.version}
          </small>
        </>
      )}
      {jobs.length > 0 && (
        <details open>
          <summary>Assigned threads</summary>
          {jobs.map((j) => (
            <Link key={j.worker} to="/thread/$id" params={{ id: j.worker }}>
              {j.title} ↗
            </Link>
          ))}
        </details>
      )}
      {data.documents.length > 0 && (
        <details>
          <summary>Document access</summary>
          <small>
            Descendants includes assigned workers in existing tasks. Workspace includes every
            thread. Explicit grants are separate.
          </small>
          {data.documents.map((d) => (
            <label key={d.name}>
              {d.name} · v{d.version}
              <select
                value={d.visibility}
                onChange={(e) =>
                  send({
                    op: "visibility",
                    name: d.name,
                    value: e.target.value as typeof d.visibility,
                  })
                }
              >
                {visibility.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          {data.grants.map((g) => (
            <label key={JSON.stringify(g)}>
              {g.name} → {g.recipient} ({g.wholeTask ? "task" : "thread"})
              <select
                value={g.mode}
                onChange={(e) =>
                  send({
                    op: "access",
                    worker: g.worker,
                    name: g.name,
                    wholeTask: g.wholeTask,
                    mode: e.target.value as Permission,
                    version: data.documents.find((d) => d.name === g.name)?.version ?? 0,
                  })
                }
              >
                {permissions.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <small>Not shared blocks future reads. Existing copies cannot be withdrawn.</small>
        </details>
      )}
      {data.shared.length > 0 && (
        <details open>
          <summary>Shared documents</summary>
          {data.shared.map((d) => (
            <small key={d.source + d.name}>
              {d.name} · v{d.version} · {d.access} · {d.title}
            </small>
          ))}
        </details>
      )}
      {error && <p role="alert">{error.message}</p>}
    </fieldset>
  );
}
