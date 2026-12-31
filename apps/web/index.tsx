import type { Thread } from "@spindle/api-contracts";
import { project } from "@spindle/conversation";
import { TranscriptView } from "@spindle/conversation-view";
import { options } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { ArrowLeft, ArrowUp, MessageSquare, Moon, Search, SquarePen, Sun, X } from "lucide-react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useArchive } from "./archive";
import { Assignments } from "./assignments";
import { SentAttachments, useAttachments } from "./attachments";
import { Attention } from "./attention";
import { Availability } from "./availability";
import { cycleMode, ModePicker, useClaudeMode } from "./claude-mode";
import { api, type Connection, connect, login, queryClient } from "./client";
import { useCommands } from "./commands";
import { useConflicts } from "./conflicts";
import { useDeletion } from "./deletion";
import { DeliveryView } from "./delivery";
import { AgentSetup, StartupNotice } from "./first-run";
import { HistorySearch, type Selection } from "./history-search";
import { useInbox } from "./inbox";
import { Inspector } from "./inspector";
import { useMerges } from "./manual-merge";
import { modelError, Pickers, useModels } from "./models";
import { Notices } from "./notices";
import { Overview, TaskInspector } from "./overview";
import { Palette, type PaletteState, PaletteTrigger } from "./palette";
import { Pins, usePins } from "./pins";
import { mac, quickChange, useDark, usePrefs } from "./preferences";
import { Followups, useQueue } from "./queue";
import { ThreadRecap } from "./recap";
import { Recovery } from "./recovery";
import { useReferences } from "./references";
import { Preparation, RepositoryPicker, useRepositories } from "./repositories";
import { Review } from "./review";
import { useSettings } from "./settings";
import { useStop } from "./stop";
import { TaskBadge } from "./task-badge";
import { type TaskDraft, TaskPicker, useTask } from "./tasks";
import "./style.css";

const names = options.agent;
type Agent = keyof typeof names;
function Screen() {
  const {
    id,
    taskId: overviewId,
    deliveryId,
  } = useParams({ strict: false }) as { id?: string; taskId?: string; deliveryId?: string };
  const taskId = overviewId ?? deliveryId;
  const dark = useDark();
  const {
    values: { agent: choice },
    error,
  } = usePrefs();

  const [panel, setPanel] = useState<"history" | "inbox" | "conflicts">();
  const searching = !!panel;
  function search(show: boolean) {
    setPanel(show ? "history" : undefined);
  }
  const [selection, select] = useState<Selection>();
  const previous = useRef<Selection | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const match = selection?.thread === id ? selection : undefined;
  const [compact, setCompact] = useState<{ id: string; run: () => void }>();
  const [palette, setPalette] = useState<PaletteState>();
  const restore = useRef<PaletteState | undefined>(undefined);
  function back() {
    expand(false);
    if (restore.current) setPalette(restore.current);
    else search(true);
  }
  async function visit(id: string, hit?: Selection, source?: PaletteState) {
    expand(false);
    await navigate({ to: "/thread/$id", params: { id } });
    restore.current = source;
    if (hit) previous.current = hit;
    select(hit);
    search(false);
    if (!hit) requestAnimationFrame(() => document.getElementById("thread-title")?.focus());
  }
  function closeSearch() {
    search(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (selection && selection.thread !== id) select(undefined);
  }, [id, selection]);
  const [expanded, expand] = useState(false);
  useEffect(() => {
    if (taskId) {
      expand(false);
      document.getElementById("thread-title")?.focus();
    }
  }, [taskId]);
  const [connection, setOnline] = useState<Connection>("offline");
  const online = connection === "online";
  const pins = usePins(online);
  const settings = useSettings(online);
  const disconnect = useRef<() => void>(undefined);
  useEffect(() => {
    disconnect.current = connect(setOnline);
    return () => disconnect.current?.();
  }, []);
  function retryConnection() {
    disconnect.current?.();
    setOnline("offline");
    disconnect.current = connect(setOnline);
  }
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => api.list.query() });
  function openInbox() {
    expand(false);
    setPanel("inbox");
    requestAnimationFrame(() => document.getElementById("thread-title")?.focus());
  }
  const inbox = useInbox(
    id,
    threads.data ?? [],
    online,
    panel === "inbox",
    openInbox,
    visit,
    (key) => {
      search(false);
      expand(false);
      void navigate({ to: `/delivery/${key}` });
    },
  );
  useEffect(() => {
    if (panel === "inbox" && inbox.enabled === false) setPanel(undefined);
  }, [panel, inbox.enabled]);
  const task = useTask(threads.data, threads.isError, threads.refetch);
  const draft = useModels(task.agent ?? choice, !id && !taskId, true);
  const navigate = useNavigate();
  const [reviewing, review] = useState<{ id: string; repo?: string; parent?: number }>();
  const [clock, tick] = useState(0);
  useEffect(() => {
    const next = Math.min(
      ...(threads.data ?? []).map((t) => t.wake).filter((w) => w > Math.max(clock, Date.now())),
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => {
        tick(Date.now());
        void threads.refetch();
      },
      Math.min(2147483647, next - Date.now() + 10),
    );
    return () => clearTimeout(timer);
  }, [threads.data, threads.refetch, clock]);
  const group = threads.data?.filter((t) => t.task === taskId) ?? [];
  const merges = useMerges(overviewId && !searching ? group[0]?.id : undefined, online);
  function addThread() {
    const parent = group[0] ?? active;
    if (!parent) return;
    task.selectParent(parent.task);
    expand(false);
    search(false);
    void navigate({ to: "/" });
  }
  const insert = useRef<((value: string) => boolean) | null>(null);
  const active = threads.data?.find((t) => t.id === id);
  const comparing = panel === "conflicts";
  const conflicts = useConflicts(
    active,
    threads.data ?? [],
    online,
    comparing,
    inbox,
    () => {
      expand(false);
      setPanel("conflicts");
    },
    () => {
      setPanel(undefined);
      requestAnimationFrame(() => {
        const button = document.getElementById("conflict-trigger");
        (button?.offsetWidth ? button : document.getElementById("thread-title"))?.focus();
      });
    },
    visit,
  );
  const deletion = useDeletion(
    searching ? undefined : (overviewId ?? active?.task),
    threads.data ?? [],
    online,
  );
  const archival = useArchive(
    searching || deliveryId ? undefined : (active ?? group[0]),
    threads.data ?? [],
    online,
    !!active,
  );
  const stop = useStop(searching || reviewing?.id === id ? undefined : active, online);
  function prepare(prompt: string, fresh: boolean, repo: string) {
    const parent = active ?? group[0];
    if (!parent) return false;
    if (fresh) {
      if (
        [
          "spindle.draft.new",
          "spindle.repositories",
          "spindle.taskName",
          "spindle.newSubmission",
        ].some((k) => sessionStorage.getItem(k))
      )
        return false;

      sessionStorage.setItem("spindle.draft.new", prompt);
      sessionStorage.setItem("spindle.repositories", JSON.stringify([repo]));
      addThread();
    } else if (!insert.current?.(prompt)) return false;
    expand(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>("section form textarea")?.focus(),
    );
    return true;
  }
  function showInspectorControl(target: "pull-heading" | "sibling-policy") {
    expand(true);
    requestAnimationFrame(() => {
      const control = document.getElementById(target);
      if (control?.matches(":disabled")) control.parentElement?.focus();
      else control?.focus();
      control?.scrollIntoView({ block: target === "pull-heading" ? "start" : "center" });
    });
  }
  if (reviewing && reviewing.id === id)
    return (
      <div className={dark ? "dark" : ""}>
        <Review
          settings={settings.button}
          online={online}
          key={id}
          id={id}
          repo={reviewing.repo}
          parent={reviewing.parent}
          close={(sent) => {
            if (sent || !reviewing.repo) expand(false);
            else if (reviewing.parent !== undefined) showInspectorControl("pull-heading");
            else
              requestAnimationFrame(() =>
                document.getElementById(`push-${reviewing.repo}`)?.focus(),
              );
            review(undefined);
          }}
        />
      </div>
    );
  return (
    <main
      data-inspector={expanded}
      className={`${dark ? "dark" : ""} ${comparing ? "review" : ""}`}
    >
      <nav
        data-searching={searching}
        onClickCapture={(e) => {
          if (e.target instanceof Element && e.target.closest("a")) {
            search(false);
            select(undefined);
            expand(false);
          }
        }}
      >
        {comparing ? (
          conflicts.files
        ) : (
          <>
            <header>
              <img src="/icon.svg" alt="" width="25" />
              Spindle{" "}
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-label="Toggle theme"
                onClick={() => quickChange({ theme: dark ? "light" : "dark" })}
              >
                {dark ? <Sun /> : <Moon />}
              </Button>
            </header>
            <Link to="/" activeOptions={{ exact: true }}>
              <SquarePen />
              New thread
            </Link>
          </>
        )}
        <PaletteTrigger open={() => setPalette({ text: "", filter: "All" })} />
        {!comparing && (
          <>
            <button
              type="button"
              className="search-trigger"
              ref={trigger}
              aria-pressed={panel === "history"}
              onClick={() => {
                expand(false);
                search(panel !== "history");
              }}
            >
              <Search />
              Search history
            </button>
            {inbox.trigger}
            <Pins.Provider value={pins}>
              <Attention threads={threads.data?.filter((t) => !t.archived) ?? []} />
            </Pins.Provider>
            {threads.data?.length === 0 && (
              <div className="hint">
                <MessageSquare />
                Your threads will appear here.
              </div>
            )}
          </>
        )}
        {settings.button} {error && <p role="alert">{error}</p>}
      </nav>
      {palette && (
        <Palette
          pin={overviewId ? pins.command(group[0], "task") : pins.command(active)}
          deleteTask={overviewId ? deletion.ask : undefined}
          archive={archival.archive}
          reopen={archival.reopen}
          historySettings={settings.openHistory}
          merges={merges.actions}
          openDelivery={(key) => {
            search(false);
            expand(false);
            void navigate({ to: `/delivery/${key}` });
          }}
          stop={stop.run}
          stopDetail={[active?.title, stop.label].filter(Boolean).join(" · ")}
          initial={palette}
          openTask={async (key) => {
            expand(false);
            search(false);
            await navigate({ to: `/task/${key}` });
            requestAnimationFrame(() => document.getElementById("thread-title")?.focus());
          }}
          add={group.length && !group[0].archived && !searching ? addThread : undefined}
          pulls={active ? () => showInspectorControl("pull-heading") : undefined}
          siblingPolicy={
            active && !active.settled && !searching
              ? () => showInspectorControl("sibling-policy")
              : undefined
          }
          threads={threads.data ?? []}
          close={() => setPalette(undefined)}
          visit={visit}
          history={() => {
            expand(false);
            search(true);
          }}
          notifications={settings.openNotifications}
          recapSettings={settings.openRecap}
          ignoredModes={settings.openIgnoredModes}
          conflicts={conflicts.open}
          inbox={inbox.enabled ? inbox.open : undefined}
          openFlag={settings.openFlag}
          idle={settings.openIdle}
          compact={
            compact &&
            compact.id === active?.id &&
            !active.working &&
            !searching &&
            !reviewing &&
            online
              ? compact.run
              : undefined
          }
          environment={settings.openEnvironment}
          settings={settings.openShortcuts}
        />
      )}
      {conflicts.view}
      <section
        style={comparing ? { display: "none" } : undefined}
        aria-label="Conversation panel"
        onKeyDown={(e) => {
          if (
            e.key === "Escape" &&
            e.target instanceof Element &&
            e.target.matches(".history-match")
          ) {
            e.preventDefault();
            back();
          }
        }}
      >
        <header>
          {!searching && (group[0] ?? active) && (
            <TaskBadge value={(group[0] ?? active)?.taskBadge} />
          )}
          <span
            id="thread-title"
            tabIndex={-1}
            aria-live="polite"
            className="truncate"
            title={searching ? undefined : active?.title}
          >
            {searching
              ? panel === "inbox"
                ? "Decision Inbox"
                : "Search history"
              : deliveryId
                ? `${group[0]?.taskTitle ?? "Task"} / Delivery`
                : (group[0]?.taskTitle ?? active?.title ?? (taskId ? "Task" : "New thread"))}
          </span>
          {panel === "inbox" && inbox.toggle}
          {!(panel === "inbox" && online) && (
            <small role="status" className={online ? "connected" : "offline"}>
              {online ? "Connected" : connection === "expired" ? "Sign in again" : "Reconnecting…"}
            </small>
          )}
          <Button
            className="inspector-toggle"
            variant="outline"
            aria-expanded={expanded}
            aria-controls="inspector"
            onClick={() => expand(!expanded)}
          >
            {expanded ? "Close" : "Inspector"}
          </Button>
        </header>
        {online && !(expanded && window.innerWidth <= 950) && <Notices threads={threads.data} />}
        <Availability connection={connection} retry={retryConnection} />
        {panel === "inbox" && inbox.list}
        {panel === "history" && (
          <HistorySearch
            previous={previous.current}
            close={closeSearch}
            choose={(hit) => visit(hit.thread, hit)}
          />
        )}
        <div style={{ display: searching ? "none" : "contents" }}>
          {deletion.ui}
          {archival.bar}
          {match && (
            <div className="history-bar">
              <Button variant="ghost" onClick={back}>
                <ArrowLeft />
                Back to results
              </Button>
              {active?.settled ? "Settled" : null}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss highlight"
                onClick={() => {
                  select(undefined);
                  trigger.current?.focus();
                }}
              >
                <X />
              </Button>
            </div>
          )}
          {deliveryId ? (
            <DeliveryView key={deliveryId} task={deliveryId} online={online} expand={expand} />
          ) : taskId ? (
            group.length ? (
              <Overview
                deleteButton={deletion.button}
                merges={merges}
                prepare={prepare}
                key={taskId}
                group={group}
                add={addThread}
                online={online}
              />
            ) : (
              <p>{threads.isPending ? "Loading task…" : "Task unavailable."}</p>
            )
          ) : id && threads.isError && !threads.data ? (
            online && <p role="alert">Could not load this thread.</p>
          ) : id && threads.data && !active ? (
            <p>Thread unavailable.</p>
          ) : (
            <AgentSetup.Provider value={settings.openAgents}>
              <Conversation
                decisions={inbox.thread}
                paletteOpen={!!palette}
                setCompact={setCompact}
                insert={insert}
                stop={stop}
                match={match}
                thread={active}
                task={task}
                settled={active?.settled ?? false}
                savedModel={active?.model}
                choice={draft}
                agent={active?.agent ?? draft.agent}
                choose={(value) => {
                  quickChange({ agent: value });
                }}
                key={id}
                id={id}
                online={online}
              />
            </AgentSetup.Provider>
          )}
        </div>
      </section>
      {comparing ? null : panel === "inbox" ? (
        inbox.inspector
      ) : searching ? (
        <aside id="inspector">
          <header>Inspector</header>
          <h3>Search scope</h3>
          <p>All tasks</p>
          <p>Conversation messages, including settled and archived threads.</p>
        </aside>
      ) : deliveryId ? (
        <DeliveryView sidebar key={deliveryId} task={deliveryId} online={online} expand={expand} />
      ) : taskId ? (
        <TaskInspector group={group} />
      ) : (
        <Inspector
          conflicts={conflicts.trigger}
          deleteButton={deletion.button}
          reopen={archival.reopen}
          prepare={prepare}
          online={online}
          add={addThread}
          review={(repo, parent) => {
            if (id) review({ id, repo, parent });
          }}
          key={id}
          active={active}
          threads={threads.data ?? []}
          agent={names[active?.agent ?? draft.agent]}
        />
      )}
    </main>
  );
}

function Conversation({
  decisions,
  paletteOpen,
  setCompact,
  insert,
  stop,
  match,
  thread,
  task,
  settled,
  savedModel,
  choice,
  id,
  online,
  agent,
  choose,
}: {
  decisions: React.ReactNode;
  paletteOpen: boolean;
  setCompact: (action?: { id: string; run: () => void }) => void;
  insert: React.RefObject<((value: string) => boolean) | null>;
  stop: ReturnType<typeof useStop>;
  match?: Selection;
  thread?: Thread;
  task: TaskDraft;
  savedModel?: string;
  choice: ReturnType<typeof useModels>;
  settled: boolean;
  id?: string;
  online: boolean;
  agent: Agent;
  choose: (agent: Agent) => void;
}) {
  const navigate = useNavigate();
  const repositories = useRepositories();
  const sendKey = usePrefs((s) => s.values.sendKey);
  const submissionKey = "spindle.newSubmission";
  const draftKey = `spindle.draft.${id ?? "new"}`;
  const [text, update] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  function setText(value: string) {
    if (!value) setPrepared(false);
    if (value) sessionStorage.setItem(draftKey, value);
    else sessionStorage.removeItem(draftKey);
    update(value);
  }
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (document.activeElement?.id !== "pull-heading") editor.current?.focus();
  }, []);
  const key = ["history", id];
  const events = useQuery({
    queryKey: key,
    // Without cached data, invalidations reuse the first in-flight request and
    // can miss a reply that arrived after its snapshot. Allow it to be replaced.
    initialData: [],
    initialDataUpdatedAt: 0,
    enabled: Boolean(id),
    queryFn: async () => {
      const saved =
        queryClient.getQueryData<Awaited<ReturnType<typeof api.history.query>>>(key) ?? [];
      if (!id) return [];
      const next = await api.history.query({ id, after: saved.at(-1)?.position ?? 0 });
      if (next.some((event, index) => event.position !== saved.length + index + 1)) {
        const replay = await api.history.query({ id, after: 0 });
        project(replay);
        return replay;
      }
      return saved.concat(next);
    },
  });
  const hasHistory = events.dataUpdatedAt > 0;
  const projected = useMemo(() => project(events.data), [events.data]);
  const working = Boolean(thread?.waitingOn) || projected.working;
  const { rows, cursor } = projected;

  const [prepared, setPrepared] = useState(false);
  const refs = useReferences(id, text, setText, editor);
  const attachments = useAttachments(id);
  const mode = useClaudeMode(thread);
  const owner = rows.findLast((row) => row.role === "user")?.id ?? 0;
  const queue = useQueue(id, owner, online);
  const send = useMutation({
    onError: (error) => {
      if (error.message.includes("Attachment expired")) attachments.expire();
      choice.reject(error);
      if (!id) task.retry();
    },
    mutationFn: (retry?: "compact") => {
      if (retry === "compact" && id) return api.send.mutate({ id, text: "/compact" });
      const signature = JSON.stringify([
        text,
        agent,
        choice.model,
        choice.mode,
        task.target,
        task.name,
        repositories.selected,
        attachments.ids,
      ]);
      let draft: string | undefined;
      if (!id) {
        const saved = JSON.parse(sessionStorage.getItem(submissionKey) ?? "null");
        draft = saved?.signature === signature ? saved.draft : crypto.randomUUID();
        sessionStorage.setItem(submissionKey, JSON.stringify({ draft, signature }));
      }
      return api.send.mutate({
        references: refs.selected.length ? refs.selected.map((s) => s.reference) : undefined,
        attachments: attachments.ids.length ? attachments.ids : undefined,
        id,
        text,
        agent: id ? undefined : agent,
        taskName: id || task.target ? undefined : task.name || undefined,
        task: id ? undefined : task.target,
        draft,
        repositories: id || !repositories.selected.length ? undefined : repositories.selected,
        mode: !id && agent === "claude" ? choice.mode : undefined,
        model: id ? undefined : choice.model || undefined,
      });
    },
    onSuccess: async (thread, retry) => {
      if (retry === "compact") {
        editor.current?.focus();
        await queryClient.invalidateQueries();
        return;
      }
      setText("");
      attachments.clear();
      refs.clear();
      if (!id) {
        task.change("");
        repositories.change([]);
        sessionStorage.removeItem(submissionKey);
        choice.change();
      }
      editor.current?.focus();
      await queryClient.invalidateQueries();
      if (!id) await navigate({ to: `/thread/${thread}` });
    },
  });
  const commands = useCommands(
    id,
    agent,
    text,
    setText,
    editor,
    online && !queue.edit && !queue.pending && !send.isPending && !settled && !thread?.preparation,
    !working &&
      !attachments.ids.length &&
      !refs.selected.length &&
      !queue.state?.held &&
      !events.isError &&
      hasHistory,
    paletteOpen,
  );
  const manual = send.mutate;
  const showCompact = paletteOpen && commands.compact;
  useEffect(() => {
    if (id && showCompact) setCompact({ id, run: () => manual("compact") });
    return () => setCompact(undefined);
  }, [id, showCompact, setCompact, manual]);
  useImperativeHandle(insert, () => (value) => {
    if (
      text ||
      settled ||
      queue.edit ||
      queue.pending ||
      send.isPending ||
      thread?.preparation ||
      attachments.ids.length ||
      attachments.blocked ||
      refs.selected.length
    )
      return false;
    setText(value);
    setPrepared(true);
    return true;
  });
  if (thread?.preparation) {
    const first = events.data?.[0]?.activity;
    return (
      <Preparation
        thread={thread}
        online={online}
        message={first?.kind === "user" ? first.text : undefined}
      />
    );
  }
  const liveModeDisabled = !online || !!stop.stopping;
  const waitingForFiles = working && (attachments.ids.length > 0 || refs.selected.length > 0);
  const allowSteer = working && !waitingForFiles && !attachments.blocked && !events.isError;
  const steerHint =
    allowSteer && !text && queue.steerNumber
      ? `Press Enter again to steer message ${queue.steerNumber} into this turn.`
      : undefined;
  const disabled =
    mode.pending ||
    refs.open ||
    commands.open ||
    waitingForFiles ||
    attachments.blocked ||
    (!id && (!choice.ready || task.blocked)) ||
    !online ||
    events.isError ||
    (queue.state?.held && !queue.state.paused) ||
    stop.stopping ||
    queue.pending ||
    Boolean(queue.edit) ||
    (working && queue.disabled) ||
    send.isPending ||
    !text.trim() ||
    Boolean(id && !hasHistory);
  return (
    <>
      {!id ? (
        <article>
          <StartupNotice focusEditor={() => editor.current?.focus()} />
          <div className="empty">
            <img src="/icon.svg" alt="" width="54" />
            <h1>What are you working on?</h1>
            <p>Send a message to start a thread. You can add repositories later.</p>
          </div>
        </article>
      ) : events.isError && !hasHistory ? (
        <article>
          <p role="alert">Unable to load this conversation.</p>
          <Button variant="outline" onClick={() => events.refetch()}>
            Try again
          </Button>
        </article>
      ) : !hasHistory ? (
        <article>Loading conversation…</article>
      ) : (
        <TranscriptView
          match={match}
          questionAlert={thread?.questionAlert}
          renderSender={(id, title) => (
            <Link to="/thread/$id" params={{ id }}>
              {title}
            </Link>
          )}
          renderAttachments={(files) => <SentAttachments thread={id} files={files} />}
          key={id}
          online={online && !events.isError}
          rows={rows}
          working={working}
          waiting={
            thread?.waitingOn
              ? `Waiting on thread · ${thread.waitingOn}`
              : !thread?.preparation &&
                  ["pending", "interrupted"].includes(thread?.execution?.state ?? "")
                ? `Waiting for a ${names[agent]} slot. Your request is saved.`
                : thread?.execution?.state === "review"
                  ? "Waiting for your review."
                  : thread?.execution?.state === "approval"
                    ? "Waiting for approval."
                    : undefined
          }
          cursor={cursor}
          agent={names[agent]}
          retryCompact={
            online && !settled && !events.isError && !send.isPending && !queue.state?.held
              ? () => send.mutate("compact")
              : undefined
          }
          canRestore={!text}
          restore={(prompt) => {
            setText(prompt);
            editor.current?.focus();
          }}
        >
          {decisions}
          {thread && <Assignments online={online} thread={thread} />}
        </TranscriptView>
      )}
      {thread?.execution?.state === "review" && (
        <Recovery
          key={thread.execution.ticket}
          id={thread.id}
          ticket={thread.execution.ticket}
          canCheck={thread.execution.canCheck}
          focusEditor={() => editor.current?.focus()}
          online={online}
        />
      )}
      {!id && <TaskPicker draft={task} busy={send.isPending} />}
      {!id && <RepositoryPicker draft={repositories} busy={send.isPending} />}
      {id && (
        <ThreadRecap
          cursor={cursor}
          activityAt={thread?.activityAt ?? 0}
          id={id}
          rows={rows}
          working={working || !!thread?.working}
          ready={hasHistory && !events.isFetching}
          failed={events.isError || !online}
          retry={() => void events.refetch()}
        />
      )}
      {settled ? (
        <p className="hint">
          {thread?.archived
            ? "Archived · History and local branches retained."
            : "Settled · Reopen in the inspector to continue."}
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled) return;
            if (working)
              queue.add(text, () => {
                setText("");
                editor.current?.focus();
              });
            else send.mutate();
          }}
        >
          {prepared && text && (
            <Button
              type="button"
              variant="ghost"
              disabled={send.isPending}
              onClick={() => {
                setText("");
                setPrepared(false);
                editor.current?.focus();
              }}
            >
              Cancel draft
            </Button>
          )}
          {refs.menu}
          {refs.tray(send.isPending, send.reset, send.error?.message)}
          {commands.menu}
          {stop.error}
          {thread?.mode && mode.notice}
          <Followups queue={queue} working={working} />
          {attachments.tray(send.isPending)}
          {waitingForFiles && (
            <p role="status">
              Send files or references after this turn finishes, or remove them to queue text.
            </p>
          )}
          <textarea
            data-saved-draft=""
            data-block-reload={attachments.ids.length || queue.edit ? "" : undefined}
            ref={editor}
            readOnly={send.isPending || Boolean(queue.edit) || queue.pending}
            aria-label="Message"
            aria-autocomplete={id || commands.supported ? "list" : undefined}
            aria-controls={refs.open ? "references" : commands.open ? "commands" : undefined}
            aria-activedescendant={refs.active ?? commands.active}
            placeholder={
              steerHint ??
              (working && !waitingForFiles ? "Queue a follow-up…" : "Message Spindle…") +
                (commands.supported ? "   / for commands" : "") +
                (id ? "   @ for references" : "")
            }
            value={text}
            maxLength={32000}
            onChange={(e) => {
              commands.change(e.target.value);
              refs.change(e.target.selectionStart);
            }}
            onClick={() => refs.change(null)}
            onKeyDown={(e) => {
              if (refs.keyDown(e) || commands.keyDown(e)) return;
              if (e.key === "Tab" && !refs.open && !commands.open) {
                if (id && !liveModeDisabled) cycleMode(e, thread?.mode, mode.change);
                if (!id && choice.agent === "claude") cycleMode(e, choice.mode, choice.changeMode);
                return;
              }
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              if (e.repeat) {
                e.preventDefault();
                return;
              }
              const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
              if (plain && allowSteer && queue.enter(!text)) {
                e.preventDefault();
                return;
              }
              if (sendKey === "enter" || (mac ? e.metaKey : e.ctrlKey)) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {!online && <p role="status">Reconnecting. Your draft stays here.</p>}
          {events.isError && hasHistory && (
            <p role="alert">
              Updates paused.{" "}
              <Button variant="outline" onClick={() => events.refetch()}>
                Retry
              </Button>
            </p>
          )}
          <footer>
            {id && attachments.button(send.isPending)}
            {id ? (
              <div className={thread?.mode ? "pickers live-mode" : undefined}>
                <span>
                  {names[agent]}
                  {savedModel && ` · ${agent === "fixture" ? "Fixture" : savedModel}`}
                </span>
                {thread?.mode && (
                  <ModePicker
                    live
                    value={thread.mode}
                    change={mode.change}
                    disabled={liveModeDisabled}
                    pending={mode.pending}
                  />
                )}
              </div>
            ) : (
              <>
                <Pickers
                  busy={send.isPending}
                  choice={choice}
                  choose={(value) => {
                    send.reset();
                    choose(value);
                  }}
                />
                {attachments.button(send.isPending)}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={send.isPending}
                  onClick={() => {
                    setText("");
                    attachments.clear();
                    task.change("");
                    repositories.change([]);
                    sessionStorage.removeItem(submissionKey);
                    choice.change();
                    send.reset();
                    editor.current?.focus();
                  }}
                >
                  Cancel draft
                </Button>
              </>
            )}
            {send.isError && !modelError(send.error) && (
              <span role="alert">Could not send message. {send.error.message}</span>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {working && !waitingForFiles && !stop.stopping && (
                <span className="queue-hint">Queue for next turn</span>
              )}
              {stop.button}
              <Button
                size="icon"
                type="submit"
                disabled={disabled}
                aria-label={working && !waitingForFiles ? "Queue for next turn" : "Send"}
              >
                <ArrowUp />
              </Button>
            </div>
          </footer>
        </form>
      )}
    </>
  );
}
const root = createRootRoute();
const router = createRouter({
  routeTree: root.addChildren(
    ["/", "/thread/$id", "/task/$taskId", "/delivery/$deliveryId"].map((path) =>
      createRoute({ getParentRoute: () => root, path, component: Screen }),
    ),
  ),
});
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/recovery.js").catch(() => {
    // Browser access still works when service workers are disabled.
  });
}
const element = document.getElementById("root");
if (element)
  login()
    .then(() =>
      createRoot(element).render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      ),
    )
    .catch(() => {
      element.textContent = "Launch link expired. Restart the server for a new link.";
    });
