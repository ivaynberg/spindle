import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FolderGit2, GitBranch, MessagesSquare, PanelRight, Plus } from "lucide-react";
import { useState } from "react";
import { AssignmentInspector, AssignmentPolicy } from "./assignments";
import { api, queryClient } from "./client";
import { ContextUsage } from "./context-usage";
import { Lifecycle } from "./lifecycle";
import { Pulls } from "./pulls";
import { TaskBadge, threadIdentity } from "./task-badge";
import { state, ThreadStatus } from "./thread-status";

function AddRepo({ thread }: { thread: Thread }) {
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api.furnish.mutate({ id: thread.id, repo: repo.trim(), branch: branch.trim() || undefined }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["threads"] });
      setRepo("");
      setBranch("");
    },
  });
  return (
    <details className="action">
      <summary>
        <Plus />
        Add repository
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!add.isPending) add.mutate();
        }}
      >
        <label>
          Repository
          <input
            required
            placeholder="owner/repository"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
          />
        </label>
        <label>
          Shared branch (optional)
          <input
            placeholder="Task default"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={add.isPending || !repo.trim()}>
          {add.isPending ? "Preparing…" : "Furnish checkout"}
        </Button>
        {add.isError && <p role="alert">{add.error.message}</p>}
        {add.isSuccess && !repo && <p role="status">Checkout ready</p>}
      </form>
    </details>
  );
}
export function Inspector({
  conflicts,
  deleteButton,
  reopen,
  prepare,
  online,
  add,
  review,
  threads,
  active,
  agent,
}: {
  conflicts: React.ReactNode;
  deleteButton: React.ReactNode;
  reopen?: () => void;
  online: boolean;
  prepare: (prompt: string, fresh: boolean, repo: string) => boolean;
  add: () => void;
  review: (repo?: string, parent?: number) => void;
  threads: Thread[];
  active?: Thread;
  agent: string;
}) {
  const group = threads.filter((t) => t.task === active?.task);
  const shared = [...new Set(group.flatMap((t) => t.repos.map((r) => r.repo)))];
  return (
    <aside id="inspector">
      <header>
        <PanelRight />
        Inspector
      </header>
      <h3>Thread</h3>
      <p>
        Agent <b>{agent}</b>
      </p>
      {active?.model && active.agent !== "fixture" && (
        <p>
          Model <b>{active.model}</b>
        </p>
      )}
      <p>
        Status <b>{active ? <ThreadStatus thread={active} focusable /> : "Ready"}</b>
      </p>
      {active && <ContextUsage id={active.id} />}
      {active && (
        <AssignmentInspector online={online} key={`assignments-${active.id}`} id={active.id} />
      )}
      {active && <Lifecycle reopen={reopen} thread={active} review={() => review()} />}
      {conflicts}
      <h3>{active?.settled ? "Restore points" : "Worktrees"}</h3>
      {active?.repos.length ? (
        active.repos.map((r) => (
          <div className="checkout" key={r.repo}>
            <strong>
              <FolderGit2 />
              {r.repo}
            </strong>
            <small>
              <GitBranch />
              {r.branch}
            </small>
            <code>{r.repo.replace("/", "--")}/</code>
            {!active.settled && !active.preparation && (
              <div className="work-actions">
                <Button
                  variant="outline"
                  id={`push-${r.repo}`}
                  aria-label={`Push ${r.repo}`}
                  onClick={() => review(r.repo)}
                >
                  Push
                </Button>
                <Button
                  variant="outline"
                  id={`pr-${r.repo}`}
                  aria-label={`Create PR for ${r.repo}`}
                  onClick={() => review(r.repo, 0)}
                >
                  Create PR
                </Button>
              </div>
            )}
          </div>
        ))
      ) : (
        <p>
          <FolderGit2 />
          No repositories attached
        </p>
      )}
      {active && !active.settled && !active.preparation && <AddRepo thread={active} />}
      {active && group.length === 1 && (
        <p className="task-name" aria-live="polite">
          Task · {active.taskTitle}
        </p>
      )}
      {active && group.length > 1 && (
        <>
          <h3>Task · {group.length} threads</h3>
          <p className="task-name">{active.taskTitle}</p>
        </>
      )}
      {active && !active.settled && <AssignmentPolicy online={online} id={active.id} />}
      {active && group.length > 1 && (
        <>
          {group.map((t) => (
            <Link to={`/thread/${t.id}`} key={t.id} {...threadIdentity(t)}>
              <i className={state(t) === 1 ? "busy" : "waiting"} />
              <TaskBadge value={t.taskBadge} />
              <span>{t.title}</span>
            </Link>
          ))}
          {shared.length > 0 && (
            <>
              <h3>Task repositories</h3>
              {shared.map((repo) => (
                <p key={repo}>{repo}</p>
              ))}
            </>
          )}
        </>
      )}
      {active && !active.archived && (
        <Button variant="ghost" onClick={add}>
          <MessagesSquare />
          Add thread to this task
        </Button>
      )}
      {active?.planStatus && <Link to={`/delivery/${active.task}`}>Delivery plan →</Link>}
      {active && <div className="life">{deleteButton}</div>}
      {active ? (
        <Pulls
          prepare={prepare}
          key={active.id}
          thread={active}
          repos={shared}
          review={review}
          online={online}
        />
      ) : (
        <>
          <h3>Pull requests</h3>
          <p>No pull requests</p>
        </>
      )}
    </aside>
  );
}
